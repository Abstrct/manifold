import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { readFileSync, existsSync } from 'node:fs'
import { chromium } from '@playwright/test'

const app = `
import {createRoot} from 'react-dom/client'
import {timingFixture} from '../tests/predation-timing-fixture.mjs'
import './style.css'
import './becoming.css'
const root=createRoot(document.querySelector('#root'))
let epoch=0
window.signals=[]
window.readings=[]
window.issued=[]
window.trial=(blocked=true,empty=false)=>{
 const {trial,b,book,board}=timingFixture()
 const m=window.m=b.m
 m.hearing.active=true
 trial.setup(localStorage,b)
 localStorage.setItem('echo.paired.visits.v1',JSON.stringify(book))
 m.campaign.armWar=()=>{window.issued.push('forbidden');throw Error('No orders')}
 m.campaign.warRow=id=>({id,targets:empty?[]:board.hands.find(h=>h.id===id).worlds.map(q=>({
  ...q,observedAt:q.at,ownerId:q.owner,planetId:q.id,guildId:'0-8',cannons:0,away:!blocked,score:q.rank,occupied:false,guarded:blocked,
  partialSurface:blocked,blocked:blocked?'Command Ship on station':''
 }))})
 epoch++
 window.redraw=()=>{
  trial.at()
  root.render(<main className="becoming" style={{'--drive':'#9ff8db'}}><div className="be-scroll"><Predation key={epoch} being={b} quiet={true}/></div></main>)
 }
 redraw()
}
trial()
`
const mock = {
  'battle-view.tsx': 'export default function Battle(){}',
  'challenge-view.tsx': 'export default function Challenge(){}',
  'duel-view.tsx': 'export function DuelView(){}',
  'ambush-watch.ts': 'export function useAmbush(){return {stop(){}}}',
  'ambush-view.tsx': 'export function Ambush(){}',
  'predation-study.tsx': 'export function Study(){}',
  'predation-visit.tsx': 'export default function Visit(){}',
  'hearing.ts': `export const sound={isolated:false,outer:{},play(){},readThought(text){
  window.readings.push(text);return ()=>window.readings.push('release')},ctx:{
 state:'running',createBuffer:(_,n)=>({getChannelData:()=>new Float32Array(n)}),
 createBufferSource:()=>({connect(){},disconnect(){},playbackRate:{},start(){window.signals.push('sound')},stop(){window.signals.push('rest')}})}}`,
  'orders/protocol.ts': `export const CHAIN='inert-pack',lcd=()=>{throw Error('No readings')}`,
  'orders.ts': `export function guildRead(){throw Error('No searches')}`,
  'network.ts': `export function readPlayer(){throw Error('No live readers')}
 export function scoutPlanet(){throw Error('No live readers')}`,
}
async function bundle() {
  const entry = 'src/predation.tsx'
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'isolated remembered crossing',
        enforce: 'pre',
        load(f) {
          if (f.endsWith('/' + entry)) return readFileSync(f, 'utf8') + app
          for (const [key, value] of Object.entries(mock)) if (f.endsWith('/src/' + key)) return value
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      lib: { entry, formats: ['es'] },
      write: false,
      copyPublicDir: false,
      target: 'es2022',
      outDir: '.private/pack-lab/isolated',
    },
  })
  return [result].flat().flatMap((r) => r.output)
}

test('Hunt hears a witnessed stagger and tries a shorter approach. No contact, clock or remembered command may move a fleet', async (t) => {
  const files = await bundle()
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 940 },
    reducedMotion: 'reduce',
  })
  const errors = [],
    origin = 'https://timing.test'
  t.after(async () => {
    await browser.close()
    assert.deepEqual(errors, [])
  })
  await context.routeWebSocket('**/*', (s) => {
    errors.push('socket')
    s.close()
  })
  await context.route('**/*', (route) => {
    const u = new URL(route.request().url())
    if (u.origin === origin && route.request().method() === 'GET') {
      const entry = files.find((f) => f.isEntry)
      const style = files.find((f) => f.fileName.endsWith('.css'))
      if (u.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body:
            '<!doctype html><meta name="viewport" content="width=device-width"><link href="/' +
            style.fileName +
            '" rel="stylesheet"><div id="root"></div><script type="module" src="/' +
            entry.fileName +
            '"></script>',
        })
      const item = files.find((f) => '/' + f.fileName === u.pathname)
      if (item)
        return route.fulfill({
          contentType: item.type === 'chunk' ? 'application/javascript' : 'text/css',
          body: item.code ?? item.source,
        })
      if (u.pathname.startsWith('/art/')) return route.fulfill({ status: 204 })
    }
    errors.push(u.href)
    return route.abort()
  })
  const p = await context.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(10500)
  const button = (name) => p.getByRole('button', { name, exact: typeof name === 'string' })
  const click = (name) => button(name).click()
  const text = (s) => p.getByText(s).first().waitFor()
  const fit = async () =>
    assert.ok(await p.evaluate(() => document.querySelector('.be-scroll').scrollWidth <= innerWidth + 1))
  const preview = async (name) => {
    if (process.env.WORKSHOP_PREVIEW === '1') {
      await p.evaluate(() => (document.querySelector('.be-scroll').scrollTop = 0))
      await p.waitForTimeout(75)
      await p.screenshot({ path: '.private/pack-lab/' + name + '.png' })
    }
  }
  const book = () => p.evaluate(() => JSON.stringify(Object.entries(localStorage)))
  await p.goto(origin + '/#predation')
  await text(/Kestrel arrived 1 cycle later/)
  const before = await book()
  await click('Test my timing')
  await text(/No legal opening/)
  await text(/Only one hand fits/)
  await text(/Kestrel · Command Ship on station/)
  assert.equal(await button(/Send .* once/).count(), 0)
  await fit()
  await preview('timing-guard')
  await click('One cycle later')
  await text(/Either hand could fit/)
  await text(/No legal opening/)
  await click('Hear the difference')
  await p.waitForFunction(() => signals.length >= 1)
  await p.evaluate(() => {
    m.hearing.caption = { priority: 90 }
    redraw()
  })
  await p.waitForFunction(() => signals.at(-1) === 'rest')
  await p.evaluate(() => {
    m.hearing.caption = { priority: 0 }
    m.hearing.mix.voice = true
    redraw()
  })
  await click('Imagined worlds')
  await text(/The fork at Kite/)
  await click('Hear the difference')
  await p.waitForFunction(() => readings.length && signals.filter((v) => v === 'sound').length >= 5)
  assert.match(
    await p.evaluate(() => readings.at(-1)),
    /Kestrel arrived 1 cycle later.*Opal fits. Kestrel is too late/,
  )
  await click('Stop')
  assert.equal(await p.evaluate(() => readings.at(-1)), 'release')
  await click('Next opening')
  await text(/^I can keep my plan\./)
  const previous = await p.evaluate(() => {
    m.hearing.mix.still = true
    redraw()
    return signals.length
  })
  await click('Trace the difference')
  await text('I remember both departures.')
  await click('One cycle earlier')
  await button('Trace the difference').waitFor()
  assert.equal(await p.evaluate(() => signals.length), previous)
  assert.equal(await book(), before)
  await p.setViewportSize({ width: 360, height: 750 })
  await fit()
  await preview('timing-mobile')
  await p.evaluate(() => trial(false))
  await click('Pack')
  await click('Timing')
  await click('One cycle earlier')
  await text(/^I would hold back/)
  await fit()
  await p.setViewportSize({ width: 1280, height: 850 })
  await preview('timing-open')
  await p.evaluate(() => trial(false, true))
  await click('Test my timing')
  await text(/I have no shared sightings/)
  await p.evaluate(() => {
    localStorage.removeItem('echo.paired.visits.v1')
    redraw()
  })
  await text(/Rehearsal · imagined worlds/)
  assert.equal(await button('Timing').count(), 0)
  assert.deepEqual(await p.evaluate(() => issued), [])
})
