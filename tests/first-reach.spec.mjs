// Exercise the real Inhabit, opening, First gram, Tend and frame projection
// together. A throwaway world replaces the network and every order adapter.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { build } from 'vite'

const scene = `
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { feel, restoreWill, openingBounds, embody, hunger } from './will'
import './style.css'
import './becoming.css'
window.moves = []
window.readings = []
window.grants = []
window.denied = 0
const deny = () => {window.denied++;throw Error('No real actions here')}
const root = createRoot(document.getElementById('app'))
const clock = Date.now()
const day = Math.floor(clock/86400000)
const deadline = (day+1)*86400
const attention = {sense:'whole'}
const gate={speaking:false}
window.put=(o={})=>{
  const tasks=o.job?{'1-1':{name:o.job,owner:{id:o.owner||'1-1',planetId:o.world||'2-1'}}}:{}
  const plans=o.duty?{'1-1':{enabled:true,planetId:'2-1',slots:[{key:'mine',id:o.duty}],until:o.ended?clock:deadline*1000}}:{}
  const hands=['Vale','Ibis'].slice(0,o.child?2:1).map((name,i)=>{
    const index=i+1,id='1-'+index,world='2-'+index,fleet='9-'+index
    const mined=!i&&!o.open
    const stored=i?(o.childHeat?1:0):o.ore||0
    const cut=i?0:o.cut??2
    const hot=!i&&!!o.heat
    const hull={type:1,id:'5-'+index,built:true,hp:5,online:true,locationId:fleet}
    const structs=[hull]
    if(!i) structs.push({type:14,id:'5-20',locationId:world,ambit:'land',slot:0,built:true,online:!!o.open&&!o.shut,hp:5,draw:500})
    if(hot) structs.push({type:15,id:'5-21',locationId:world,ambit:'land',slot:1,built:true,online:false,hp:5,draw:500})
    const p={
      id,name,planetName:world,planetId:world,fleetId:fleet,fleetLocation:world,fleetStatus:'onStation',guildId:'0-5',
      ore:stored,planetOre:i?(o.childHeat?0:5):(o.ground??9),alpha:0,powerVerified:true,inventoryVerified:!o.unverified,
      capacity:i?(o.capacity??1750):1750,load:!i&&o.open?575:75,charge:i?(o.charge??10):20,structs,
      height:456,productionHeight:456,observedAt:clock-(o.stale?106000:0),deadline:o.expired?Math.floor(clock/1000):deadline,windowSeconds:86400,
      mine:{required:3,progress:cut,solvedToday:mined,hasSolved:!!(cut||mined),solvedDay:i?'0':String(day-(mined?0:1)),
        structId:i?'':'5-20',online:!i&&!!o.open},
      refine:{required:6,progress:hot?o.heat:0,solvedToday:hot,hasSolved:hot,solvedDay:hot?String(day):'0',structId:hot?'5-21':'',online:false}
    }
    if(o.unbound)Object.assign(p,{planetId:'',planetName:'',fleetId:'',fleetLocation:'',structs:[],planetOre:0,
      load:0,mine:{required:3,progress:0,solvedToday:false,structId:'',online:false}})
    return feel(id,i,p,tasks[id]?.name,0,false)
  })
  const self=restoreWill({purpose:o.garden?'garden':'freedom'})
  const bounds=openingBounds
  const identities=hands.map((h,i)=>({address:'demo-'+i,playerId:h.id,guildId:'0-5',
    permissions:i&&o.lock?'1':'7340033'}))
  const current=()=>({active:false})
  const conductor={active:false,current,options:bounds,shift:{active:false},rows:o.step?[{id:'1-1',fresh:true}]:[],deferred:[],outstanding:()=>false,
    startInstinct:async(plan)=>{window.grants.push(plan);return true},stop:deny}
  const hearing={active:true,history:[],scanning:false,relayGate:gate,mix:{level:.4,captions:true,width:1,pitch:1},
    enable:deny,stop:deny,scanAll:deny}
  const m={identities,conductor,hearing,own:true,bodies:hands.map(h=>h.body),preview:false,assembly:{frames:[]},
    afterTurn:{},sortie:{},tasks,duties:{active:o.duty?1:0,plans,start:deny},campaign:{fleets:{},records:[],policy:()=>({})},
    state:{time:new Date(clock).toISOString(),height:456,chainId:'trial',
      bodies:Object.fromEntries(hands.map(h=>[h.id,h.body])),bodyStatus:Object.fromEntries(hands.map(h=>[h.id,'live']))},
    chronicle:{records:[]},memories:[],refresh:id=>window.moves.push('refresh '+id),issue:deny,stopAll:deny,notify:deny,
    open:room=>window.moves.push(room)}
  const being={m,hands,linked:true,self,history:{},bounds,now:clock,choice:embody(self,hands,{},bounds),attention,vital:hunger(hands),
    look(sense){attention.sense=sense},fix(id,hollow){Object.assign(attention,{id,hollow})}}
  const nursery={pick:g=>window.moves.push('imagine '+g),rule:o.waiting?{name:'Ibis'}:undefined}
  flushSync(()=>root.render(<Inhabit being={being} nursery={nursery} quiet message="" toggleSound={deny}/>))
}
window.put()
`
const stubs = {
  'network.ts': "export const LCD='',readPlayer=()=>{throw Error('readPlayer')}",
  'orders/protocol.ts': "export const LCD='',CHAIN='trial',lcd=()=>{throw Error('lcd')}",
  'model.tsx': "export const num=n=>String(n),read=key=>key==='active'?'linked':undefined",
  'campaign.ts': 'export const canPatrol=()=>false',
  'strategy.ts': 'export const raidHold=()=>true',
  'formation.ts': `export const useDesigns=()=>({}), directive=(_m,_id,order)=>{
    if(order.kind==='explore'&&!_m.bodies[0].planetId) return {disabled:false,view:{after:1675},issue:()=>{throw Error('unexpected order')}}
    if(order.kind!=='mine'||order.structId!=='5-20')throw Error('unexpected directive')
    return {disabled:false,view:{reserve:0,pending:0}}
  }`,
  'invitation.ts': 'export const growthReserve=()=>575',
  'foundry.ts': "export const nextStep=()=>{throw Error('nextStep')}",
  'inside-ear.ts': 'export class InsideEar{ stop(){} update(){} feel(){} }',
  'hearing.ts':
    'export const localVoice=()=>true,sound={play(){},inhabit(){},drift(){},readThought(text){window.readings.push(text);return ()=>{}}}',
  'listener.ts': 'export function useInstinctRelay(){}',
  'carried-ear.tsx': 'export function KeepListening(){return null} export function useCalmEar(){}',
  'named-hand.ts': 'export const useNameCall=()=>({})',
  'dream-door.tsx': 'export default function Door(){return null}',
  'ear-guide.tsx': 'export default function Guide(){return null}',
  'grip.tsx': 'export default function Grip(){return null}',
  'undertone-door.tsx': 'export function UndertoneDoor(){return null}',
  'second-name.tsx':
    'export default function Name({opening,close}){return <button style={{position:"absolute",zIndex:80}} onClick={close}>Imagine {opening.when}</button>}',
}

async function bundle() {
  const entry = 'src/inhabit.tsx'
  const files = await build({
    logLevel: 'error',
    configFile: false,
    plugins: [
      {
        name: 'first-landing',
        enforce: 'pre',
        load(id) {
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + scene
          for (const [key, body] of Object.entries(stubs)) if (id.endsWith('/src/' + key)) return body
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: { lib: { entry, formats: ['es'] }, target: 'es2022', write: false, copyPublicDir: false },
  })
  return [files].flat()[0].output
}

test('the second cut, ore and a new landing keep a next choice without automatically granting a frame', async (t) => {
  const files = await bundle()
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  t.after(async () => browser.close())
  const ctx = await browser.newContext({
    viewport: { width: 380, height: 780 },
    locale: 'en-US',
    timezoneId: 'America/New_York',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    hasTouch: true,
  })
  const p = await ctx.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(7500)
  await ctx.routeWebSocket('**/*', (s) => {
    errors.push('socket')
    s.close()
  })
  const origin = 'https://within.test'
  await ctx.route('**/*', (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (req.method() === 'GET' && url.origin === origin) {
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><div id="app"></div><script type="module" src="/app.js"></script>',
        })
      if (url.pathname === '/app.css')
        return route.fulfill({
          contentType: 'text/css',
          body: files.find((f) => f.fileName.endsWith('css')).source,
        })
      if (url.pathname === '/app.js')
        return route.fulfill({ contentType: 'application/javascript', body: files.find((f) => f.isEntry).code })
      if (url.pathname === '/art/veil.webp')
        return route.fulfill({ contentType: 'image/webp', body: readFileSync('public/art/veil.webp') })
      if (url.pathname === '/favicon.ico') return route.fulfill({ status: 204 })
    }
    errors.push(url.pathname)
    return route.abort()
  })
  await p.clock.install({ time: new Date('2026-12-29T12:15:00Z') })
  await p.clock.pauseAt(new Date('2026-12-29T12:16:00Z'))
  await p.goto(origin)
  const button = (name) => p.getByRole('button', { name, exact: true })
  const show = (o) => p.evaluate((o) => window.put(o), o)
  const moves = () => p.evaluate(() => window.moves)
  const proposed = () => p.evaluate(() => window.grants)
  const image = async (name) => {
    await p.clock.runFor(100)
    if (process.env.FIRST_REACH_PREVIEW) await p.screenshot({ path: '.private/first-reach-' + name + '.png' })
  }
  const health = () => assert.deepEqual(errors, [])
  health()
  const caption = p.locator('.inc-present p')
  const grow = button('Imagine a second hand')
  await show({ unbound: true, step: true })
  await button('Find my world').waitFor()
  assert.equal(await button('Drift').count(), 0)
  assert.equal(await grow.count(), 0)
  await image('world')
  await show({})
  await grow.waitFor()
  await button('More senses').waitFor()
  assert.equal(await button('Drift').count(), 0)
  assert.equal(await button('Every hand').count(), 0)
  assert.equal(await button('Power').count(), 0)
  assert.match(await caption.innerText(), /Cut 2 of 3 · next opening Tue.*7:00\s?PM local/)
  await image('cut')
  await p.keyboard.press('v')
  assert.match(await p.evaluate(() => window.readings.at(-1)), /Cut 2 of 3.*Imagine a second hand/)
  await p.keyboard.press('v')
  await show({ open: true, job: 'Extracting ore' })
  await grow.waitFor()
  assert.doesNotMatch(await caption.innerText(), /next opening/)
  // A watch has ended or the window has turned. The booking still costs
  // 500 W, but a new invitation could otherwise be waiting on nobody.
  await show({ open: true })
  await button('Find a gram').waitFor()
  assert.equal(await grow.count(), 0)
  const nextCut = { open: true, cut: 1, step: true }
  await show(nextCut)
  await button('Mine one step').waitFor()
  assert.match(await caption.innerText(), /Cut 2 of 3/)
  const working = { ...nextCut, job: 'Extracting ore' }
  await show({ ...working, duty: '5-20' })
  await grow.waitFor()
  for (const changed of [
    { job: 'Refining ore' },
    { owner: '1-2' },
    { world: '2-2' },
    { shut: true },
    { expired: true },
    { duty: '5-99' },
    { duty: '5-20', ended: true },
    { job: 'Listening for a response' },
  ]) {
    await show({ ...working, ...changed })
    assert.equal(await grow.count(), 0)
  }
  await show(working)
  await grow.waitFor()
  await show(nextCut)
  await button('Mine one step').waitFor()
  assert.deepEqual(await moves(), [])
  assert.deepEqual(await proposed(), [])
  await show({ waiting: true })
  await button('Find a gram').tap()
  assert.deepEqual(await moves(), ['metabolism'])
  await show({ cut: 0, ore: 1 })
  await p.getByRole('heading', { name: 'Ore is here.' }).waitFor()
  assert.match(await caption.innerText(), /1 stored.*refinery/)
  await button('Find a gram').tap()
  await show({ cut: 0, ore: 1, heat: 3 })
  assert.match(await caption.innerText(), /heat 3 of 6.*next opening/)
  await show({ ore: 1, heat: 3 })
  await grow.waitFor()
  assert.match(await caption.innerText(), /heat 3 of 6.*next opening/)
  await show({ ground: 0, cut: 0 })
  await button('Find a gram').waitFor()
  assert.doesNotMatch(await caption.innerText(), /next opening|cut credited/i)
  await show({ cut: 0, ore: 1, heat: 3, unverified: true })
  await button('Listen again').click()
  assert.doesNotMatch(await caption.innerText(), /stored|heat 3|next opening/)
  await show({ stale: true })
  assert.equal(await grow.count(), 0)
  await show({ cut: 1 })
  await p.getByRole('heading', { name: 'My first cut is here.' }).waitFor()
  await show({})
  await grow.tap()
  await p.getByText('Imagine power').waitFor()
  assert.deepEqual(await moves(), ['metabolism', 'metabolism', 'refresh 1-1', 'imagine 0-5'])
  assert.deepEqual(await proposed(), [])
  await button('Imagine power').click()
  health()

  await show({ child: true })
  health()
  await button('Power').waitFor()
  await button('Drift').waitFor()
  assert.equal(await button('More senses').count(), 0)
  await show({})
  await button('More senses').tap()
  await button('Drift').waitFor()
  await button('Power').waitFor()
  await grow.waitFor()
  await show({ child: true })
  await button('Tend').tap()
  const frame = button('Allow one frame'),
    hold = button('Hold to tend')
  await frame.waitFor()
  assert.equal(await frame.getAttribute('aria-pressed'), 'false')
  assert.ok(await hold.isDisabled())
  assert.match(await p.locator('.td-scene').innerText(), /Ibis could start an extractor/)
  await image('landed')
  for (const [width, height] of [
    [320, 580],
    [844, 390],
    [1440, 900],
    [380, 780],
  ]) {
    await p.setViewportSize({ width, height })
    await p.locator('canvas[width="' + width + '"]').waitFor()
    await image('tend-' + width)
    assert.ok(
      await p
        .locator('.td-scene')
        .evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth &&
            [...el.querySelectorAll('button')].every((k) => k.getBoundingClientRect().right <= innerWidth + 1),
        ),
    )
  }
  await p.keyboard.press('v')
  assert.match(await p.evaluate(() => window.readings.at(-1)), /Ibis could start an extractor.*Allow one frame/i)
  await p.keyboard.press('v')
  await frame.tap()
  await show({ child: true, garden: true })
  assert.equal(await frame.count(), 0)
  await show({ child: true })
  assert.equal(await frame.getAttribute('aria-pressed'), 'false')
  assert.deepEqual(await proposed(), [])
  for (const limit of [{ lock: true }, { charge: 1 }, { capacity: 1149 }, { garden: true }, { stale: true }]) {
    await show({ child: true, ...limit })
    assert.doesNotMatch(await p.locator('.td-scene').innerText(), /could start/)
    assert.ok(await hold.isDisabled())
  }
  await show({ child: true, childHeat: true })
  assert.match(await p.locator('.td-scene').innerText(), /Ibis could start a refinery/)
  await frame.tap()
  assert.equal(await frame.getAttribute('aria-pressed'), 'true')
  assert.ok(await hold.isEnabled())
  assert.match(await p.locator('.td-scene').innerText(), /One shared frame./)
  assert.deepEqual(await proposed(), [])
  await p.keyboard.down('Space')
  await p.clock.runFor(1000)
  await show({ child: true })
  await p.clock.runFor(3000)
  await p.keyboard.up('Space')
  assert.deepEqual(await proposed(), [])
  await image('allowed')
  await p.keyboard.down('Space')
  await p.clock.runFor(3400)
  await p.keyboard.up('Space')
  assert.deepEqual(
    await proposed().then((grants) =>
      grants.map(({ workers, reserve, frames, patrols, rest, minutes }) => ({
        workers,
        reserve,
        frames,
        patrols,
        rest,
        minutes,
      })),
    ),
    [{ workers: 2, reserve: 575, frames: 1, patrols: 0, rest: false, minutes: 30 }],
  )
  assert.equal(await frame.getAttribute('aria-pressed'), 'false')
  assert.equal(await p.evaluate(() => window.denied), 0)
  assert.deepEqual(await p.evaluate(() => Object.keys(localStorage)), [])
  health()
})
