// A private in-memory build of Dream, the real conductor and recording.
// Invented home readings, inert duty admissions and intercepted assets only.
import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { readFileSync, existsSync } from 'node:fs'
import { chromium } from '@playwright/test'

const app = `
import {createRoot} from 'react-dom/client'
import {MindContext} from './model'
import {ConductorController} from './conductor'
import {reserveSlots} from './perception'
import './style.css'
const root=createRoot(document.querySelector('#root'))
const flags=new URLSearchParams(location.search)
if(!flags.has('keep'))localStorage.clear()
const count=Number(flags.get('count')||129)
const preview=flags.has('public')
if(flags.has('edge')) Date.now=()=>Date.UTC(2026,11,29,22,25,23)
const now=Date.now()
const primary='echo.dream.v1.1-1'
window.head=()=>JSON.parse(localStorage.getItem(primary))
window.starts=[]
window.stops=[]
window.heard=[]
window.calls=[]
window.resume=null
const request=navigator.locks.request.bind(navigator.locks)
navigator.locks.request=async (key,args,fn)=>{
 if(window.delay===key)await new Promise(resolve=>window.resume=()=>{window.resume=null;resolve()})
 return request(key,args,fn)
}
const write=Storage.prototype.setItem
Storage.prototype.setItem=function(key,value){
 if(key===primary&&window.full) throw Error('full')
 return write.call(this,key,value)
}
const list=Array.from({length:count},(_,i)=>{
 const n=i+1
 return {
  id:'1-'+n,planetId:'2-'+n,name:n===34?'Sable':n===128?'Jade':'Ember '+n,
  fleetId:'9-'+n,fleetStatus:'onStation',fleetLocation:'2-'+n,substationId:'4-1',
  powerVerified:true,capacity:600,load:75,charge:4,ore:0,alpha:0,planetOre:6,visitor:'',
  observedAt:now,height:500,deadline:Math.floor(now/1000)+3600,windowSeconds:86400,
  mine:{online:false,solvedToday:false,progress:0,required:3,structId:'5-'+(n*100+14)},
  refine:{online:false,solvedToday:false,progress:0,required:6,structId:'5-'+(n*100+15)},
  structs:[1,14,15].map(type=>({
   id:'5-'+(n*100+type),type,built:true,hp:6,maxHp:6,online:type===1,locationId:type===1?'9-'+n:'2-'+n
  }))
 }
})
if(flags.has('edge')){
  for (const h of list){
    h.deadline=Date.UTC(2026,11,30)/1000
    h.inventoryVerified=true
    h.mine.solvedToday=true
  }
  list[1].ore=1
  list[1].refine.solvedToday=true
}
const identities=preview?[]:list.map(p=>({playerId:p.id,address:'inert-'+p.id,permissions:'16777215'}))
if(!preview)reserveSlots(identities.slice(0,128).map(h=>h.playerId).reverse())
if(flags.has('reversed'))identities.reverse()
const state={chainId:'synthetic',height:500,get time(){return new Date().toISOString()},events:[],
 player:list[0],bodies:Object.fromEntries(list.map(p=>[p.id,p])),
 bodyStatus:Object.fromEntries(list.map(p=>[p.id,'live']))}
if(flags.has('silent'))state.bodyStatus['1-34']='stale'
const tasks={},plans={}
const m=window.m={
 identities,preview,state,bodies:list,tasks,chronicle:{records:[]},memories:[],
 assembly:{frames:[]},campaign:{records:[],fleets:{},policy:()=>({}),start(){throw Error('Unexpected patrol')}},
 hearing:{active:true,mix:{voice:false,pitch:1,level:.21},enable(){},stop(){},patch(){}},
 watchUntil:at=>window.until=at,open(){},notify(){},save(){},refresh(){},
 stopAll(){window.halted=true;c.view().stop()},
 duties:{
  plans,get active(){return Object.values(plans).filter(r=>r.enabled).length},
  start(id,rule,scope){
   const start={id,workers:scope.workers,recorded:window.head()?.rotation.slots.length}
   if(!scope.permits(m,state.bodies[id],undefined,true))throw Error('Unauthorized admission')
   window.starts.push(start)
   window.calls.push(()=>scope.permits(m,state.bodies[id],undefined,true))
   plans[id]={...scope,enabled:true,phase:'running',credits:0,reason:'working'}
   tasks[id]={name:'Extracting ore'}
  },
  stopTagged(id,tag){
   if(!plans[id]?.enabled||plans[id].tag!==tag)return
   plans[id].enabled=false
   delete tasks[id]
   window.stops.push(id)
  }
 }
}
let mounted=true
const c=window.controller=new ConductorController(m,render)
function render(){
 if(!mounted)return
 m.conductor=c.view()
 root.render(<MindContext.Provider value={{...m}}><Dream quiet muted={flags.has('muted')} message=""/></MindContext.Provider>)
}
window.credit=id=>{
 const p=state.bodies[id]
 state.bodies[id]={...p,observedAt:Date.now(),mine:{...p.mine,solvedToday:true,progress:1}}
 delete tasks[id]
 Object.assign(plans[id],{enabled:false,credits:1,phase:'complete'})
 m.memories=[]
 render()
}
window.changeHome=id=>{state.bodies[id]={...state.bodies[id],planetId:'2-999'};render()}
window.leave=()=>{mounted=false;root.unmount()}
render()
`
const mock = {
  'hearing.ts': `export const localVoice=()=>undefined,sound={hush(){},dream(v){if(v?.length)window.heard.push(v.length)},
 dreamRecall(slot,state){window.heard.push([slot,state])}}`,
  'nocturne-view.tsx': 'export function Press(){} export function RecordPlayer(){}',
  'campaign.ts': 'export function canPatrol(){return false}',
  'orders/protocol.ts': "export const CHAIN='synthetic',lcd=()=>{throw Error('No wire')}",
  'orders.ts': "export function guildRead(){throw Error('No guild')}",
  'network.ts':
    "export const LCD='/blocked'; export function readPlayer(){throw Error('No network')} export function scoutPlanet(){throw Error('No network')}",
}
async function bundle() {
  const entry = 'src/dream.tsx'
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'isolated-wide-dream',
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
      outDir: '.private/pack-lab/inert',
    },
  })
  return [result].flat().flatMap((r) => r.output)
}

test('a named wider Dream is voluntary for one night only. Recorded work, replay, cancellations and quota failures stay in scope', async (t) => {
  const files = await bundle()
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 1400, height: 1030 },
    reducedMotion: 'reduce',
  })
  const errors = [],
    origin = 'https://night.test'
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
      if (u.pathname === '/') {
        const css = files.find((f) => f.fileName.endsWith('.css'))
        const entry = files.find((f) => f.isEntry)
        return route.fulfill({
          contentType: 'text/html',
          body:
            '<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/' +
            css.fileName +
            '"><div id="root"></div><script type="module" src="/' +
            entry.fileName +
            '"></script>',
        })
      }
      if (u.pathname === '/mark.svg')
        return route.fulfill({
          contentType: 'image/svg+xml',
          body: readFileSync(new URL('../public/mark.svg', import.meta.url)),
        })
      const item = files.find((f) => '/' + f.fileName === u.pathname)
      if (item)
        return route.fulfill({
          contentType: item.type === 'chunk' ? 'application/javascript' : 'text/css',
          body: item.code ?? item.source,
        })
    }
    errors.push(u.href)
    return route.abort()
  })
  const p = await context.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(15000)
  const button = (name) => p.getByRole('button', { name, exact: typeof name === 'string' })
  const click = (name) => button(name).click()
  const phase = (at) => p.locator('.dream[data-phase="' + at + '"]').waitFor()
  const toggle = p.getByRole('checkbox', { name: 'Include later hands tonight' })
  const select = p.getByLabel('First hand at equal priority')
  const summary = p.locator('.dm-rotation summary')
  const head = () => p.evaluate(() => window.head())
  const starts = () => p.evaluate(() => window.starts)
  const fit = async () =>
    assert.ok(await p.evaluate(() => document.querySelector('.dm-controls').scrollWidth <= innerWidth + 1))
  const preview = async (id) => {
    if (process.env.WORKSHOP_PREVIEW === '1') {
      await p.evaluate(() => scrollTo(0, 0))
      await p.screenshot({ path: '.private/pack-lab/' + id + '.png', fullPage: true })
    }
  }
  let trial = 0
  const open = async (query = '') => {
    await p.goto(origin + '/?trial=' + ++trial + '&' + query + '#dream')
    await phase('evening')
  }
  await open()
  assert.ok(await button('Work & dream').isEnabled())
  assert.ok(!(await toggle.isChecked()))
  assert.match(await summary.innerText(), /33 in rotation · Listening only · 95 · 1 outside this dream/)
  await toggle.check()
  assert.ok((await p.locator('.dm-later').innerText()).includes('Sable and 94 more'))
  assert.equal(await select.inputValue(), '1-34')
  assert.equal(await select.locator('option').count(), 95)
  await select.selectOption('1-128')
  await click('Hear Jade')
  assert.deepEqual(await p.evaluate(() => window.heard.splice(0)), [[0, 'rest']])
  assert.match(await summary.innerText(), /128 in rotation · 95 later hands · 1 outside this dream/)
  assert.equal(await button('Work & dream').count(), 0)
  assert.deepEqual(await starts(), [])
  assert.equal(await head(), null)
  await preview('wide-dream')
  await p.setViewportSize({ width: 340, height: 730 })
  await fit()
  await preview('wide-dream-mobile')
  await click('Work & dream · 128 hands')
  await phase('night')
  await p.waitForFunction(() => window.head()?.hands[0]?.totals.starts === 1)
  assert.deepEqual(await starts(), [
    { id: '1-128', workers: 2, recorded: 128 },
    { id: '1-1', workers: 2, recorded: 128 },
  ])
  const openNight = await head()
  assert.equal(openNight.rotation.extraFirst, 0)
  assert.equal(openNight.rotation.linked, 129)
  assert.equal(openNight.hands.length, 128)
  assert.equal(openNight.hands[0].playerId, '1-128')
  assert.equal(openNight.until - openNight.started, 480 * 60000)
  assert.ok(!JSON.stringify(openNight).includes('inert-'))
  assert.ok(await p.evaluate(() => window.heard.includes(128)))
  await p.evaluate(() => window.credit('1-128'))
  await p.waitForFunction(() => window.head()?.hands[0]?.totals.mine === 1)
  await click('Wake now')
  await phase('dawn')
  assert.ok((await head()).ended)
  assert.deepEqual(await p.evaluate(() => [window.stops, window.until, window.calls.map((grants) => grants())]), [
    ['1-1'],
    0,
    [false, false],
  ])
  await summary.click()
  const added = p.getByRole('region', { name: 'Later hands in rotation' })
  await added.getByText('Jade').waitFor()
  assert.equal(await added.getByRole('button').count(), 95)
  assert.equal(await p.getByRole('region', { name: 'Original rotation' }).getByRole('button').count(), 33)
  await fit()
  await click('Replay Jade · hand 1')
  await p
    .locator('.dm-hand')
    .getByText(/In rotation · 1 start heard · first at equal priority/)
    .waitFor()
  await p.waitForFunction(() => window.heard.some((v) => Array.isArray(v) && v[0] === 0))
  await fit()
  await click('Dream again')
  await phase('evening')
  assert.ok(!(await toggle.isChecked()))
  assert.equal((await starts()).length, 2)
  await open('keep&reversed')
  await click(/Last dream/)
  await phase('dawn')
  await summary.click()
  await button('Replay Jade · hand 1').waitFor()
  assert.deepEqual(await starts(), [])

  await open('count=34')
  assert.equal(await select.count(), 0)
  await click('Work & dream')
  await phase('night')
  assert.deepEqual(
    (await starts()).map((j) => j.id),
    ['1-1', '1-2'],
  )
  assert.equal((await head()).rotation.slots.length, 33)
  await click('Wake now')
  await click('Dream again')
  await toggle.check()
  assert.equal(await select.count(), 0)
  await click('Listen only')
  await phase('night')
  assert.equal((await head()).rotation.workers, 0)
  assert.equal((await starts()).length, 2)
  await click('Wake now')
  await click('Dream again')
  assert.ok(!(await toggle.isChecked()))
  await toggle.check()
  await click('Work & dream · 34 hands')
  await phase('night')
  assert.deepEqual(
    (await starts()).slice(-2).map((j) => j.id),
    ['1-34', '1-1'],
  )
  await p.evaluate(() => document.dispatchEvent(new Event('freeze')))
  await phase('dawn')
  assert.equal((await head()).interrupted, true)
  assert.ok(await p.evaluate(() => !window.calls.some((grants) => grants())))
  await open('count=33')
  assert.equal(await toggle.count(), 0)
  assert.ok(await button('Work & dream').isEnabled())
  await open('public')
  assert.equal(await toggle.count(), 0)
  assert.equal(await button(/Work & dream/).count(), 0)
  assert.ok(await button('Listen only').isEnabled())

  for (const condition of ['silent', 'muted']) {
    await open('count=34&' + condition)
    await toggle.check()
    assert.equal(await button('Hear Sable').count(), 0)
    assert.deepEqual(await p.evaluate(() => window.heard), [])
    assert.match(
      await p.locator('#dm-first-bearing').innerText(),
      condition === 'silent' ? /Out of reach/ : /At rest/,
    )
  }

  await open('count=34')
  await p.evaluate(() => (window.delay = 'manifold.dream.1-1'))
  await toggle.check()
  await click('Work & dream · 34 hands')
  await p.waitForFunction(() => !!window.resume)
  await p.evaluate(() => {
    window.changeHome('1-34')
    window.resume()
  })
  await p.getByText(/couldn’t gather my hands/).waitFor()
  assert.deepEqual(await starts(), [])
  assert.equal(await head(), null)
  await open('count=34')
  await p.evaluate(() => (window.delay = 'echo.chorus'))
  await toggle.check()
  await click('Work & dream · 34 hands')
  await p.waitForFunction(() => !!window.resume)
  await click('Cancel')
  await p.evaluate(() => window.resume())
  await button('Work & dream').waitFor()
  assert.deepEqual(await starts(), [])
  assert.equal(await head(), null)

  await open('count=34')
  await p.evaluate(() => (window.full = true))
  await toggle.check()
  await click('Work & dream · 34 hands')
  await p.getByText(/couldn’t save the full rotation/).waitFor()
  assert.deepEqual(await starts(), [])
  assert.equal(await head(), null)
  await p.evaluate(() => (window.full = false))
  await toggle.check()
  await click('Work & dream · 34 hands')
  await phase('night')
  await p.waitForFunction(() => window.head()?.hands[0]?.totals.starts === 1)
  await p.evaluate(() => {
    window.full = true
    window.credit('1-34')
  })
  await phase('dawn')
  await p.getByText(/lost room for this memory/).waitFor()
  assert.ok(await p.evaluate(() => !window.calls.some((grants) => grants()) && window.until === 0))
  assert.deepEqual(await p.evaluate(() => window.stops), ['1-1'])

  await open('count=34')
  await toggle.check()
  await click('Work & dream · 34 hands')
  await phase('night')
  await p.evaluate(() => {
    const key = 'echo.dream.v1.1-1'
    localStorage.removeItem(key)
    window.dispatchEvent(new StorageEvent('storage', { key, storageArea: localStorage }))
  })
  await phase('dawn')
  assert.equal(await head(), null)
  assert.ok(await p.evaluate(() => !window.calls.some((grants) => grants()) && window.until === 0))
  await p.getByText(/changed elsewhere/).waitFor()

  await open('count=34')
  await toggle.check()
  await click('Work & dream · 34 hands')
  await phase('night')
  await click('Go dark')
  await p.keyboard.press('Shift+X')
  await phase('dawn')
  assert.ok(
    await p.evaluate(() => window.halted && !window.calls.some((grants) => grants()) && window.until === 0),
  )

  await open('count=34')
  await toggle.check()
  await click('Work & dream · 34 hands')
  await phase('night')
  await p.evaluate(() => {
    const previous = Date.now
    Date.now = () => previous() + 91000
    window.credit('1-34')
  })
  await phase('dawn')
  const broken = await head()
  assert.ok(broken.interrupted)
  assert.equal(broken.hands[0].totals.mine, 0)
  assert.ok(await p.evaluate(() => !window.calls.some((grants) => grants()) && window.until === 0))

  await open('count=34')
  await toggle.check()
  await click('Work & dream · 34 hands')
  await phase('night')
  await p.evaluate(() => window.leave())
  assert.deepEqual(await p.evaluate(() => [window.calls.map((grants) => grants()), window.until]), [
    [false, false],
    0,
  ])
  assert.equal((await head()).interrupted, true)

  await open('count=34&edge')
  const edge = p.locator('.dm-edge')
  await edge.locator('summary').click()
  await button('Hear 33 cutters').waitFor()
  await click('Hear 1 refinery')
  assert.ok(await p.evaluate(() => window.heard.some((v) => Array.isArray(v) && v[1] === 'refine')))
  await toggle.check()
  await button('Hear 34 cutters').waitFor()
  await p.getByLabel('Dream duration').selectOption('60')
  await edge.getByText(/before it opens/).waitFor()
  await click('Set duration · 1 hour past the turn')
  await edge.getByText(/I wake 1 hour after it opens/).waitFor()
  assert.equal(await p.getByLabel('Dream duration').inputValue(), '155')
  assert.deepEqual(await starts(), [])
  assert.equal(await head(), null)
  await fit()
  await open('count=4&edge&muted')
  await edge.locator('summary').click()
  assert.equal(await button('Hear 4 cutters').count(), 0)
  await edge.getByText('4 cutters').waitFor()
  await fit()
  await open('count=4&edge&public')
  assert.equal(await edge.count(), 0)
  const quiet = p.getByRole('checkbox', { name: 'Quieter hands first on ties' })
  await open('count=4')
  assert.equal(await quiet.count(), 0)
  await click('Work & dream')
  await phase('night')
  await p.waitForFunction(() => window.starts.length === 2)
  assert.deepEqual(
    (await starts()).map((i) => i.id),
    ['1-1', '1-2'],
  )
  await p.evaluate(() => window.credit('1-1'))
  await p.waitForFunction(() => window.head()?.hands.some((h) => h.totals.mine === 1))
  await click('Wake now')
  await phase('dawn')
  await open('count=4&keep')
  await quiet.waitFor()
  assert.ok(!(await quiet.isChecked()))
  await click('Hear Ember 1 · 1 step')
  assert.ok(await p.evaluate(() => window.heard.some((v) => Array.isArray(v) && v[0] === 3)))
  await fit()
  await quiet.check()
  await p.evaluate(() => (window.delay = 'manifold.dream.1-1'))
  await click('Work & dream')
  await p.waitForFunction(() => !!window.resume)
  await p.evaluate(() => {
    window.m.identities[1].address = 'changed'
    window.resume()
  })
  await p.getByText(/The hands changed/).waitFor()
  assert.deepEqual(await starts(), [])
  await open('count=4&keep&muted')
  await quiet.check()
  assert.equal(await p.locator('.dm-quiet button').count(), 0)
  await click('Work & dream')
  await phase('night')
  await p.waitForFunction(() => window.starts.length === 2)
  assert.deepEqual(
    (await starts()).map((i) => i.id),
    ['1-2', '1-3'],
  )
  await click('Wake now')
  await phase('dawn')
  await click('Dream again')
  await phase('evening')
  await quiet.waitFor()
  assert.ok(!(await quiet.isChecked()))
})
