import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { readFileSync, existsSync } from 'node:fs'
import { chromium } from '@playwright/test'

// The usual campaign and the real Hunt component, running with no outside
// services. Two intercepted sweeps give us two instants of one world.
const app = `
import {createRoot} from 'react-dom/client'
import {CampaignController} from './campaign'
import {scenario} from '../tests/predation-pack-fixture.mjs'
import './style.css'
import './becoming.css'
const root=createRoot(document.querySelector('#root'))
const {b,m,bodies,targets}=scenario()
const clock=Date.now
let later=0
Date.now=()=>clock()+later
Object.assign(window,{b,m,bodies,targets,signals:[],readings:[],requests:[],issued:[]})
m.identity=m.identities[0]
m.hearing.active=true
m.hearing.mix.voice=true
m.protection=()=>m.memories
localStorage.setItem('echo.active',JSON.stringify('linked'))
localStorage.setItem('echo.bodyBearings',JSON.stringify(bodies.map(p=>p.id)))
window.redraw=()=>{
 m.state.time=new Date(Date.now()).toISOString()
 m.campaign=controller.view()
 root.render(<main className="becoming" style={{'--drive':'#9ff8db'}}><div className="be-scroll"><Predation being={b} quiet={true}/></div></main>)
}
window.again=()=>{
 later+=125000
 for (const p of bodies) {p.height+=50;p.observedAt=Date.now()}
 m.state.height+=50
 targets[0].ore=13
 redraw()
}
window.controller=new CampaignController(m,async()=>{issued.push('forbidden');throw Error('No orders')},()=>queueMicrotask(redraw))
controller.view().configure('1-12',{risk:5,minOre:12})
window.radar=async path=>{
 requests.push(path)
 const [,,kind,id]=path.split('/'),n=Number(id.slice(2))
 const q=targets.find(t=>t.ownerId==='1-'+n)
 if(!q)throw Error('No target')
 if(kind==='player')return {Player:{id,planetId:q.planetId,fleetId:'9-'+n,guildId:q.guildId},gridAttributes:{ore:q.ore}}
 const away=later&&n===71
 if(kind==='fleet')return {Fleet:{id,owner:q.ownerId,commandStruct:'5-'+n,status:away?'away':'onStation',locationId:away?'2-883':q.planetId,space:[],air:[],water:[],land:[]}}
 if(kind==='planet')return {Planet:{id,owner:q.ownerId,name:q.name,status:'active',locationListStart:''},planetAttributes:{planetaryShield:'25'},gridAttributes:{ore:5}}
 if(kind==='struct')return {Struct:{id,owner:q.ownerId,locationId:'9-'+n,type:'1'},structAttributes:{isBuilt:true,isOnline:true,isDestroyed:false}}
 throw Error('Unexpected reading')
}
redraw()
`
const mock = {
  'battle-view.tsx': 'export default function Battle(){}',
  'challenge-view.tsx': 'export default function Challenge(){}',
  'duel-view.tsx': 'export function DuelView(){}',
  'ambush-watch.ts': 'export function useAmbush(){return {stop(){}}}',
  'ambush-view.tsx': 'export function Ambush(){}',
  'predation-visit.tsx': 'export default function Visit(){}',
  'predation-timing-view.tsx': 'export default function Timing(){}',
  'hearing.ts': `export const sound={isolated:false,outer:{},play(){},readThought(text){
   window.readings.push(text);return ()=>window.readings.push('release')},ctx:{
   state:'running',createBuffer:(_,n)=>({getChannelData:()=>new Float32Array(n)}),
   createBufferSource:()=>({connect(){},disconnect(){},playbackRate:{},start(){window.signals.push('sound')},stop(){window.signals.push('rest')}})}}`,
  'orders/protocol.ts': `export const CHAIN='inert-pack',lcd=path=>window.radar(path)`,
  'orders.ts': `export async function guildRead(path){
   if(!path.startsWith('/player/raid/search?'))throw Error('Unexpected read')
   window.requests.push(path)
   return window.targets.map(t=>({id:t.ownerId,planet_id:t.planetId,ore:t.ore,under_attack:0}))
  }`,
  'network.ts': `export function readPlayer(){throw Error('No live readers')}
   export function scoutPlanet(id){
    const t=window.targets.find(q=>q.planetId===id)
    window.requests.push(id)
    return {id,owner:t.ownerId,name:t.name,status:'active',visitor:'',shield:t.shield,ore:5,structs:[]}
   }`,
}
async function bundle() {
  const entry = 'src/predation.tsx'
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'isolated held sweep',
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

test('A shared held sweep becomes an audible question. A second reading answers it without changing a rule', async (t) => {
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
    origin = 'https://held.test'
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
  await click('Sweep once')
  await p.waitForFunction(() => m.campaign.records.length === 3)
  await p.getByLabel('Observed world details').selectOption('2-71')
  await click('Study this hold')
  await text('Why did I stay?')
  await text('3 hands saw no opening')
  const before = await book()
  const requests = await p.evaluate(() => window.requests.length)
  assert.equal(await p.getByLabel('World in memory').inputValue(), '2-71')
  await click('Hear the hold')
  await p.waitForFunction(() => readings.length > 0)
  assert.match(await p.evaluate(() => readings[0]), /Weft as seen. Command Ship on station/)
  await click('Guard leaves')
  await text(/Even bare · 18 risk/)
  await p.waitForFunction(() => readings.at(-1) === 'release')
  await fit()
  await preview('study-three')
  await click('Hear both answers')
  await p.waitForFunction(() => readings.some((line) => line.includes('Suppose. Guard leaves.')))
  assert.match(await p.evaluate(() => readings.at(-1)), /Kestrel.*Below ore minimum/)
  await p.evaluate(() => {
    m.hearing.caption = { priority: 80 }
    redraw()
  })
  await p.waitForFunction(() => signals.at(-1) === 'rest')
  await p.evaluate(() => {
    document.dispatchEvent(new Event('freeze'))
    m.hearing.caption = undefined
    m.hearing.mix.still = true
    redraw()
  })
  await click('Trace both answers')
  await text('Weft as seen. Command Ship on station.')
  await click('Contact fades')
  await text('I lost contact')
  await click('Smallest change')
  await text(/One change for Opal/)
  await p.getByLabel('Imagined stores').selectOption('empty')
  await text(/Below ore minimum/)
  await click('Reset')
  await p.getByLabel('World in memory').selectOption('2-72')
  await text('Fane · 4 ore')
  await p.getByLabel('Imagined risk ceiling').press('Home')
  assert.equal(await p.getByLabel('Imagined risk ceiling').inputValue(), '0')
  await click('Guard leaves')
  await text(/Above risk limit/)
  await p.evaluate(() => {
    m.memories = [{ id: 'test', label: 'World · Ally', playerId: '1-72' }]
    redraw()
  })
  await text('I protect this world now')
  await click('Smallest change')
  await text(/None of these changes/)
  await p.evaluate(() => {
    m.memories = []
    redraw()
  })
  assert.equal(await book(), before)
  assert.equal(await p.evaluate(() => window.requests.length), requests)
  await p.setViewportSize({ width: 360, height: 780 })
  await fit()
  await preview('study-mobile')
  await p.locator('.ph-lines').scrollIntoViewIfNeeded()
  if (process.env.WORKSHOP_PREVIEW === '1') await p.screenshot({ path: '.private/pack-lab/study-lanes.png' })
  await click('Openings')
  await p.evaluate(() => again())
  await click('Sweep once')
  await p.waitForFunction(() => m.campaign.records.length === 6)
  await click('Lessons')
  await p.getByLabel('World in memory').selectOption('2-71')
  await click('Reveal the next reading')
  await text(/No active guard · 13 ore/)
  await button('Trace the sequence').waitFor()
  assert.deepEqual(await p.evaluate(() => issued), [])
  await fit()
  await p.reload()
  await click('Lessons')
  await text('3 hands saw no opening')
  await p.getByLabel('World in memory').selectOption('2-71')
  assert.equal(await button('Reveal the next reading').count(), 0)
  await p.evaluate(() => again())
  await click('Reveal the next reading')
  await text(/No active guard · 13 ore/)
  await click('Hear the sequence')
  await p.waitForFunction(() => readings.some((line) => line.includes('My next sighting.')))
  assert.match(await p.evaluate(() => readings.at(-1)), /No active guard.*13 ore/)
  await p.evaluate(() => {
    b.linked = false
    m.preview = true
    redraw()
  })
  await p.getByLabel('Held sweep').waitFor({ state: 'hidden' })
  assert.ok(await button('Lessons').isDisabled())
  assert.deepEqual(await p.evaluate(() => issued), [])
  assert.deepEqual(errors, [])
})
