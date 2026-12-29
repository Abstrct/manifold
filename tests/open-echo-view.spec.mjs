// Real Dream page and conductor with an invented hand, inert duty and a
// simulated Mac process. The ordinary launcher and real profiles never run.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { EventEmitter, once } from 'node:events'
import { PassThrough } from 'node:stream'
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { installMacAwake } from '../scripts/open-echo.mjs'
import { attachWindow } from '../scripts/night-window.mjs'

const app = `
import {createRoot} from 'react-dom/client'
import {MindContext} from './model'
import {ConductorController} from './conductor'
const root=createRoot(document.querySelector('#root'))
const now=Date.now()
const player={
  id:'1-1',name:'Fixture',planetId:'2-1',fleetId:'9-1',fleetStatus:'onStation',
  fleetLocation:'2-1',substationId:'4-1',powerVerified:true,capacity:600,load:75,
  charge:4,ore:0,alpha:0,planetOre:6,visitor:'',observedAt:now,height:500,
  deadline:Math.floor(now/1000)+3600,windowSeconds:86400,
  mine:{online:false,solvedToday:false,progress:0,required:3,structId:'5-114'},
  refine:{online:false,solvedToday:false,progress:0,required:6,structId:'5-115'},
  structs:[1,14,15].map(type=>({id:'5-'+(100+type),type,built:true,hp:6,maxHp:6,
    online:type===1,locationId:type===1?'9-1':'2-1'}))
}
const tasks={},plans={}
let starts=0,stops=0
const m={
  identities:[{playerId:'1-1',address:'inert',permissions:'16777215'}],
  state:{chainId:'synthetic',height:500,get time(){return new Date().toISOString()},events:[],player,
    bodies:{'1-1':player},bodyStatus:{'1-1':'live'}},
  bodies:[player],tasks,chronicle:{records:[]},memories:[],assembly:{frames:[]},
  campaign:{records:[],fleets:{},policy:()=>({})},
  hearing:{active:false,mix:{voice:false,pitch:1,level:.2},enable(){},stop(){},patch(){}},
  watchUntil(){},open(){},notify(){},save(){},refresh(){},
  duties:{plans,
    get active(){return Number(!!plans['1-1']?.enabled)},
    start(id,rule,scope){
      if(!scope.permits(m,player,undefined,true))throw Error('No grant')
      starts++
      plans[id]={...scope,enabled:true,phase:'running',credits:0,reason:'working'}
      tasks[id]={name:'Extracting ore'}
    },
    stopTagged(id,tag){
      if(!plans[id]?.enabled||plans[id].tag!==tag)return
      stops++
      plans[id].enabled=false
      delete tasks[id]
    }
  }
}
const controller=new ConductorController(m,render)
function render(){
  m.conductor=controller.view()
  root.render(<MindContext.Provider value={{...m}}><Dream quiet muted message=""/></MindContext.Provider>)
}
window.read=()=>({starts,stops,active:controller.view().active,until:controller.view().until,
  log:JSON.parse(localStorage.getItem('echo.dream.v1.1-1'))})
window.badDeadline=more=>controller.view().startDream(1,undefined,Date.now()+more)
render()
`
const mocks = {
  'hearing.ts': 'export const localVoice=()=>undefined,sound={hush(){},dream(){},dreamRecall(){}}',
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
        name: 'private-held-dream',
        enforce: 'pre',
        load(file) {
          if (file.endsWith('/' + entry)) return readFileSync(file, 'utf8') + app
          for (const [path, body] of Object.entries(mocks)) if (file.endsWith('/src/' + path)) return body
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      lib: { entry, formats: ['es'] },
      write: false,
      copyPublicDir: false,
      target: 'es2022',
      outDir: '.private/open-echo-inert',
    },
  })
  return [result].flat().flatMap((r) => r.output)
}

test('an elected Mac hold precedes all Dream work and its loss ends only that watch', async (t) => {
  const files = await bundle()
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' })
  const errors = [],
    refusals = []
  t.after(async () => {
    await browser.close()
    assert.deepEqual(errors, [])
  })
  const origin = 'http://127.0.0.1:5173'
  await ctx.routeWebSocket('**/*', (s) => {
    errors.push('socket')
    s.close()
  })
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin && route.request().method() === 'GET') {
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body:
            '<!doctype html><div id="root"></div><script type="module" src="/' +
            files.find((f) => f.isEntry).fileName +
            '"></script>',
        })
      if (url.pathname === '/mark.svg')
        return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' })
      const file = files.find((f) => '/' + f.fileName === url.pathname)
      if (file) return route.fulfill({ contentType: 'application/javascript', body: file.code })
    }
    errors.push('unexpected request')
    return route.abort()
  })
  let trial = 'denied'
  const children = []
  const launches = new EventEmitter()
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(20000)
  let disconnect = false
  const bridge = {
    mainFrame: () => page.mainFrame(),
    on: (event, listener) => page.on(event, listener),
    exposeBinding: (name, fn) => page.exposeBinding(name, fn),
    evaluate: (fn, detail) => (disconnect ? Promise.reject(Error('lost IPC')) : page.evaluate(fn, detail)),
  }
  await installMacAwake(bridge, ctx, {
    warn: (text) => refusals.push(text),
    launch() {
      const child = Object.assign(new EventEmitter(), {
        exitCode: null,
        signalCode: null,
        killed: false,
        kill() {
          this.killed = true
          this.signalCode = 'SIGTERM'
          this.emit('exit', null, 'SIGTERM')
        },
        deny() {
          this.exitCode = 1
          this.emit('exit', 1)
        },
      })
      children.push(child)
      launches.emit('created')
      if (trial !== 'pending') queueMicrotask(() => child.emit('spawn'))
      if (trial === 'denied') setTimeout(() => child.deny(), 6)
      return child
    },
  })
  const pipe = new PassThrough()
  const projection = []
  pipe.on('data', (line) => projection.push(JSON.parse(line)))
  const mirror = attachWindow(page, pipe, { interval: 0 })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const phase = (name) => page.locator('.dream[data-phase="' + name + '"]').waitFor()
  const read = () => page.evaluate(() => window.read())
  await page.goto(origin + '/#dream')
  await phase('evening')
  assert.equal(await page.evaluate(() => window.badDeadline(120000)), false)
  assert.equal(await page.evaluate(() => window.badDeadline(5000)), false)
  const keep = page.getByLabel('Keep Mac awake')
  assert.equal(await keep.isChecked(), false)
  await keep.check()
  await page.getByLabel('Dream duration').selectOption('1')
  await click('Work & dream')
  await page.getByText(/No Dream began/).waitFor()
  assert.deepEqual(await read(), { starts: 0, stops: 0, active: false, until: undefined, log: null })
  await mirror.sample()
  assert.deepEqual(projection.at(-1), { signal: 'clear' })
  assert.equal(children.length, 1)
  trial = 'pending'
  const created = once(launches, 'created', { signal: AbortSignal.timeout(15000) })
  await click('Listen only')
  await created
  await page.getByText(/Checking whether this Mac/).waitFor()
  await click('Cancel')
  await phase('evening')
  await keep.uncheck()
  await click('Work & dream')
  await phase('night')
  assert.equal(children.length, 2)
  assert.equal(children[1].killed, true)
  children[1].emit('spawn')
  assert.equal((await read()).starts, 1)
  await click('Wake now')
  await phase('dawn')
  assert.equal((await read()).stops, 1)
  await click('Dream again')
  trial = 'held'
  await keep.check()
  await click('Work & dream')
  await page.getByText(/Keeping this Mac awake/).waitFor()
  const watch = await read()
  assert.equal(watch.until, watch.log.until)
  assert.equal(watch.log.until - watch.log.started, 60000)
  assert.equal(watch.starts, 2)
  await mirror.sample()
  assert.equal(projection.at(-1).mode, 'work')
  await click('Go dark')
  children[2].deny()
  await page.waitForFunction(() => window.read().log?.interrupted)
  assert.equal((await read()).active, false)
  assert.equal((await read()).stops, 2)
  await mirror.sample()
  assert.equal(projection.at(-1).state, 'interrupted')
  await click('Reveal Dreaming')
  await page.getByText(/This Dream ended early/).waitFor()
  await click('Dream again')
  await click('Listen only')
  await page.getByText(/Keeping this Mac awake/).waitFor()
  assert.equal((await read()).starts, 2)
  await click('Wake now')
  await phase('dawn')
  assert.equal(children[3].killed, true)
  assert.equal(refusals.length, 2)
  assert.equal((await read()).log.interrupted, false)

  // Even if the one-way event never reaches the hook, the next probe must
  // see the missing assertion and end this watch without replacing it.
  await click('Dream again')
  await page.clock.install()
  await click('Listen only')
  await page.getByText(/Keeping this Mac awake/).waitFor()
  disconnect = true
  children[4].deny()
  assert.equal((await read()).log.interrupted, false)
  await page.clock.fastForward(16000)
  await page.getByText(/Listening ended early/).waitFor()
  assert.equal((await read()).log.interrupted, true)
  assert.equal(children.length, 5)
  assert.equal((await read()).starts, 2)
  await page.close()
  assert.ok(pipe.writableEnded)
})
