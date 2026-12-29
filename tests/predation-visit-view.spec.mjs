import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'

const fixture = `
import {createRoot} from 'react-dom/client'
import {CampaignController} from './campaign'
import {garden} from '../tests/predation-visit-fixture.mjs'
import './style.css'
import './becoming.css'
const root=createRoot(document.querySelector('#root'))
const gardenTrial=window.trial=garden()
window.heard=[]
const records={}
let installation,epoch=0
const record='echo.paired.visits.v1'
window.pick=side=>{
 if(installation)records[installation]=localStorage.getItem(record)
 installation=side
 localStorage.removeItem(record)
 if(records[installation])localStorage.setItem(record,records[installation])
 const b=window.b=side==='guest'?trial.guestMind:trial.hostMind
 const m=window.m=b.m
 trial.setup(localStorage,b)
 trial.at()
 window.controller?.close()
 const agent=window.controller=new CampaignController(m,()=>{throw Error('Unexpected ordinary raid')},()=>{})
 m.campaign=agent.view()
 epoch++
 window.update=()=>root.render(<main className="becoming" style={{'--drive':'#9ff8db'}}><div className="be-scroll"><Predation key={epoch} being={b} quiet={true}/></div></main>)
 update()
}
pick('host')
`
const mock = {
  'battle-view.tsx': 'export default function Battle(){}',
  'challenge-view.tsx': 'export default function Challenge(){}',
  'duel-view.tsx': 'export function DuelView(){}',
  'ambush-watch.ts': 'export function useAmbush(){return {stop(){}}}',
  'ambush-view.tsx': 'export function Ambush(){}',
  'predation-study.tsx': 'export function Study(){}',
  'hearing.ts': `export const sound={isolated:false,outer:{},play(){},ctx:{
 state:'running',createBuffer:(_,n)=>({getChannelData:()=>new Float32Array(n)}),
 createBufferSource:()=>({connect(){},disconnect(){},playbackRate:{},start(){window.heard.push('start')},stop(){window.heard.push('stop')}})}}`,
  'orders.ts': `export function followUnresolved(){}
   export async function guildRead(){throw Error('Unexpected visit search')}
   export const submitOrderFor=(...a)=>window.trial.submit(...a)`,
  'orders/keys.ts': `export const addressFor=(...a)=>window.trial.addressFor(...a),signText=(...a)=>window.trial.signText(...a),loadGuest=(...a)=>window.trial.loadGuest(...a)`,
  'orders/protocol.ts': `export const CHAIN='inert-pack',LCD='https://isolated.invalid',uint=BigInt,id=x=>x,identify=(...a)=>window.trial.identify(...a)
 export function lcd(){throw Error('Unexpected reading')}`,
  'network.ts': `export const readPlayer=(...a)=>window.trial.readPlayer(...a)
 export function scoutPlanet(){throw Error('Unexpected scout')}`,
  'accord-sensor.ts': `export const publicGet=(...a)=>window.trial.get(...a),playerId=x=>/^1-\u005cd+$/.test(x),guildId=x=>/^0-\u005cd+$/.test(x),control=x=>x?.wallet==='guest'&&x.permissions==='8388609'`,
}
async function bundle() {
  const entry = 'src/predation.tsx'
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'paired synthetic hands',
        enforce: 'pre',
        resolveId(id) {
          if (id === '@noble/curves/secp256k1') return 'inert-approvals'
          if (id === '@noble/hashes/sha2') return 'inert-label'
        },
        load(f) {
          if (f === 'inert-approvals') return 'export const secp256k1={verify:(...a)=>window.trial.verify(...a)}'
          if (f === 'inert-label') return 'export const sha256=a=>a'
          if (f.endsWith('/' + entry)) return readFileSync(f, 'utf8') + fixture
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

test('Hunt grants one invited pair on an isolated phone, then recovers and recalls in separate gestures', async (t) => {
  const files = await bundle()
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 1400, height: 920 },
    reducedMotion: 'reduce',
  })
  const errors = [],
    origin = 'https://pair.test'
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
  p.setDefaultTimeout(9000)
  const button = (name) => p.getByRole('button', { name, exact: typeof name === 'string' })
  const click = (name) => button(name).click()
  const text = (s) => p.getByText(s).first().waitFor()
  const fit = async () =>
    assert.ok(await p.evaluate(() => document.querySelector('.be-scroll').scrollWidth <= innerWidth + 1))
  const preview = async (name) => {
    if (process.env.WORKSHOP_PREVIEW === '1') {
      await p.evaluate(() => (document.querySelector('.be-scroll').scrollTop = 0))
      await p.waitForTimeout(175)
      await p.screenshot({ path: '.private/pack-lab/' + name + '.png' })
    }
  }
  const open = async () => {
    await click('Pack')
    await click('Paired visit')
    await p.getByRole('region', { name: 'Paired visit' }).waitFor()
  }
  const movements = () => p.evaluate(() => trial.events.map((e) => [e.id, e.order.kind, e.order.planetId]))
  await p.goto(origin + '/#predation')
  await open()
  for (const [label, value] of [
    ['First visitor', '11'],
    ['Second visitor', '1-12'],
    ['Home guard', '11'],
  ])
    await p.getByLabel(label).fill(value)
  assert.ok(await button('Invite both visitors').isDisabled())
  await p.getByLabel('Home guard').fill('13')
  await fit()
  await preview('paired-host')
  await click('Invite both visitors')
  await text('Both hosts invite them.')
  const mark = await p.getByLabel('My paired invitation').inputValue()
  assert.ok(mark.startsWith('Visit·'))
  assert.deepEqual(await movements(), [])
  await preview('paired-wait')
  await p.setViewportSize({ width: 360, height: 790 })
  await fit()
  await p.evaluate(() => pick('guest'))
  await open()
  await p.getByLabel('Paired invitation', { exact: true }).fill(mark.replace('2-21', '2-26'))
  await click('Read invitation')
  await p.getByRole('alert').waitFor()
  assert.equal(await button('Visit both worlds once').count(), 0)
  const file = p.locator('.pv-file input')
  await file.setInputFiles({ name: 'two.txt', mimeType: 'text/plain', buffer: Buffer.from(mark) })
  await p.waitForFunction((t) => document.querySelector('.pv textarea').value === t, mark)
  await click('Read invitation')
  await text('Five hands match.')
  await fit()
  await preview('paired-mobile')
  await p.evaluate(() => {
    m.hearing.active = true
    update()
  })
  await click('Hear both')
  await p.waitForFunction(() => heard.includes('start'))
  const action = button('Visit both worlds once')
  await action.evaluate((b) => b.click())
  assert.deepEqual(await movements(), [])
  await action.click()
  await p.waitForFunction(() => window.trial.events.length === 2)
  assert.deepEqual((await movements()).sort(), [
    ['1-11', 'move', '2-21'],
    ['1-12', 'move', '2-22'],
  ])
  await p.evaluate(() => {
    trial.move(0)
    trial.move(1)
    update()
  })
  await click('Read both now')
  await text('Both guards hold.')
  assert.ok(await button('Quiet both').isVisible())
  assert.ok(await p.evaluate(() => heard.filter((e) => e === 'start').length > 1))
  await fit()
  await preview('paired-present')
  await p.setViewportSize({ width: 1400, height: 930 })
  await preview('paired-together')
  await p.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await text(/I paused/)
  assert.equal(await p.evaluate(() => heard.at(-1)), 'stop')
  assert.equal(await button('Listen again').count(), 1)
  await p.evaluate(() => pick('guest'))
  await open()
  await text('I remember the overlap.')
  await click('Listen again')
  await text('Both guards hold.')
  assert.equal((await movements()).length, 2)
  await click('Recall Opal')
  await p.waitForFunction(() => trial.events.length === 3)
  await p.evaluate(() => {
    trial.move(0, true)
    update()
  })
  await click('Read both now')
  await text('I feel one visitor.')
  await click('Recall Kestrel')
  await p.waitForFunction(() => trial.events.length === 4)
  await p.evaluate(() => {
    trial.move(1, true)
    update()
  })
  await click('Read both now')
  await text('Both ships came home.')
  assert.equal(await button('Listen again').count(), 0)
  assert.equal(await p.getByText('Manual return').count(), 0)
  await click('Cycle 2002')
  await text(/Cycle 2,002.*Both guards held/)
  await preview('paired-home')
  assert.deepEqual((await movements()).slice(2), [
    ['1-11', 'move', '2-11'],
    ['1-12', 'move', '2-12'],
  ])
  await click('Forget this visit')
  await p.getByLabel('Paired invitation', { exact: true }).fill(mark)
  await click('Read invitation')
  await text('I have already answered this invitation.')
  assert.equal((await movements()).length, 4)
})
