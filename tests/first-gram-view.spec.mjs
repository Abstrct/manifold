// Build an in-memory copy of the rooms. A synthetic clock and invented
// hands exercise the normal React hooks. No accounts, workers or transport.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'

const fixture = `
import {createRoot} from 'react-dom/client'
import {CHAIN} from './orders/protocol'
import {useFirstGram} from './first-gram-track'
import {useOreMemory} from './ore-track'
import {MindContext} from './model'
import {reserveSlots} from './perception'
import Dream from './dream'
import {feel} from './will'
import './style.css'
import './becoming.css'
window.heard=[]
window.spoken=[]
window.issued=[]
window.focused=[]
localStorage.setItem('echo.active',JSON.stringify('linked'))
const started=Date.UTC(2026,11,29,12)
const day=86400000
let clock=started
Date.now=()=>clock
const plan={minutes:30,workers:2,reserve:120,patrols:0,frames:0,rest:false,first:'mine'}
const root=createRoot(document.getElementById('app'))
let active=false, options={offset:Number(sessionStorage.clock || 0)}, running, sleeping=false
function render(patch={}) {
  options={...options,...patch}
  if('sound' in patch) active=!!patch.sound
  const {offset=0,credit=false,gone=false,missing=false,visitor=false,show=true,privateMode=true,ready=true}=options
  clock=started+offset
  sessionStorage.clock=String(offset)
  if(credit)running=undefined
  const turn=Math.floor(clock/day),height=201+offset/1000
  const bodies=Array.from({length: options.size || 2}, (_,i)=>i+1).map(i=>{
    const planetId='2-'+i
    const unit=type=>'5-'+(100*i+type)
    const needsFrame=i===1&&options.needsFrame
    const one=(type)=>{
      if(needsFrame&&type===15)return {online:false,required:6,progress:0,structId:'',solvedToday:false,
        hasSolved:false,solvedDay:'0',attempt:'0',activationBlocker:'unbound'}
      if(needsFrame&&type===14)return {online:false,required:3,progress:1,structId:unit(14),
        solvedToday:!options.next,hasSolved:true,solvedDay:String(turn-Number(!!options.next)),attempt:'1'}
      const refining=type===15 && i===2
      const step=refining?credit||options.lapse?0:5:0
      return {online:false,required:type===14?3:6,progress:step,structId:unit(type),solvedToday:refining&&credit,
        solvedDay:refining?String(options.lapse?Math.floor(started/day)-1:turn-(credit?0:1)):'0',hasSolved:refining}
    }
    return {id:'1-'+i,planetId,name:['Ash','Violet'][i-1]||'Echo '+i,guildId:'0-1',fleetId:'9-'+i,
      fleetStatus:'onStation',fleetLocation:planetId,powerVerified:true,capacity:1700,load:100,charge:options.charge??40,
      ore:i===2&&!credit?1:0,planetOre:4,alpha:credit&&i===2?1:0,visitor:visitor?'9-1337':'',
      observedAt:clock,height,inventoryVerified:ready,productionHeight:height,deadline:(turn+1)*86400,
      windowSeconds:86400,mine:one(14),refine:one(15),
      structs:[{id:unit(1),type:1,built:true,hp:5,maxHp:5,online:true,name:'Command',locationId:'9-'+i,
        slot:0,ambit:'space',draw:50},...[14,15].filter(type=>type!==15||!needsFrame).map(type=>({id:unit(type),type,built:true,
          hp:4,maxHp:4,online:false,name:'Rig',locationId:planetId,slot:type-14,ambit:'land',draw:0}))]}
  }).filter(p=>!gone || p.id!=='1-2')
  const linked=bodies.slice()
  if (options.dreamRoom && options.shift) {
    reserveSlots(bodies.map(p=>p.id))
    linked.push(linked.splice(1,1)[0])
  }
  const m={
    bodies,own:privateMode,preview:!privateMode,identities:linked.map(p=>({playerId:p.id,address:'A'+p.id,guildId:p.guildId,permissions:'16777215'})),
    state:{chainId:CHAIN,height,time:new Date(clock).toISOString(),player:bodies[0],status:'live',
      bodyStatus:Object.fromEntries(bodies.map(p=>[p.id,missing?'stale':'live'])),bodies:Object.fromEntries(bodies.map(p=>[p.id,p]))},
    assembly:{frames:[]},tasks:options.cutting?{'1-1':{name:'Extracting ore'}}:{},chronicle:{records:[]},memories:[],sortie:{},campaign:{fleets:{},records:[]},
    hearing:{active,mix:{voice:false,pitch:1,level:0.3},enable(){active=true;render()},stop(){},patch(){active=false;render()}},
    duties:{
      active:Number(!!running),plans:running?{[running.id]:running}:{},
      current(){return {...this,sequence:1}},
      start(id,rule,scope){
        const body=m.state.bodies[id]
        if(!scope.permits(m,body))throw Error('Single-step authority mismatch')
        window.issued.push({id,rule,until:scope.until})
        running={...rule,id,planetId:body.planetId,tag:scope.tag,slots:[{key:rule.mode,id:body[rule.mode].structId}],
          session:1,until:scope.until,credits:0,enabled:true,phase:'checking',reason:'Checking the window.'}
        render()
        return true
      }
    },
    afterTurn:{arm(){throw Error('Unexpected watch')}},conductor:{
      rows:options.dreamRoom?linked.slice(0,33).map(({id})=>({id})):[],active:!!options.watch||sleeping,options:{reserve:85,workers:2},current:()=>({active:!!options.watch,generation:0}),outstanding:()=>false,
      dreaming:sleeping,async startDream(){sleeping=true;render();return true},stopDream(){sleeping=false;render()}
    },
    watchUntil(){},refresh(){},open(room){if(room==='metabolism')render({dreamRoom:false})},direct(id,panel){window.focused.push({id,panel})}
  }
  const b={m,linked:privateMode,choice:{plan,observeOnly:false},hands:bodies.map((p,i)=>feel(p.id,i,missing?undefined:p,'',0,false)),now:clock}
  root.render(<Scene b={b} show={show} night={options.dreamRoom}/>)
}
function Scene({b,show,night}){
  useOreMemory(b.m)
  useFirstGram(b.m)
  if(night)return <MindContext.Provider value={b.m}><Dream quiet muted={!b.m.hearing.active} message=""/></MindContext.Provider>
  return <div className="becoming" style={{'--drive':'#8af8df'}}><div className="be-top"></div><div className="be-scroll">
    {show?<Metabolism being={b} quiet/>:<div>Another room</div>}
  </div></div>
}
window.change=render
render()
`
async function site() {
  const entry = 'src/metabolism.tsx'
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'two-hands',
        enforce: 'pre',
        load(id) {
          if (id.endsWith('/src/hearing.ts'))
            return `export const localVoice=()=>({localService:true}), sound={
              play:(kind,slot,example,volume)=>window.heard.push({kind,slot,example,volume}),
              stop:()=>{},say:()=>false,dream:()=>{},dreamRecall:(slot,kind)=>window.heard.push({slot,kind}),
              nameMemory:(text,done)=>{window.spoken.push(text);queueMicrotask(done);return true},hush:()=>{}}`
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + fixture
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      lib: { entry, formats: ['es'] },
      target: 'es2022',
      outDir: '.private/first-gram-view',
      write: false,
      copyPublicDir: false,
    },
  })
  return [result].flat().flatMap((r) => r.output)
}

let buildOnce
async function roomFor(t) {
  const files = await (buildOnce ??= site())
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  t.after(() => browser.close())
  const ctx = await browser.newContext({
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    viewport: { width: 1280, height: 815 },
  })
  const errors = [],
    origin = 'https://first-gram.test'
  await ctx.routeWebSocket('**/*', (s) => {
    errors.push('Socket')
    s.close()
  })
  await ctx.route('**/*', (r) => {
    const req = r.request(),
      u = new URL(req.url())
    if (
      req.method() === 'GET' &&
      u.hostname === 'public.testnet.structs.network' &&
      u.pathname === '/structs/struct_type'
    )
      return r.fulfill({
        json: {
          StructType: [1, 14, 15].map((n) => ({
            id: String(n),
            buildDraw: '260000',
            passiveDraw: n === 1 ? '50000' : '500000',
            buildCharge: '4',
            activateCharge: '2',
          })),
        },
      })
    if (u.origin === origin && req.method() === 'GET') {
      if (u.pathname === '/')
        return r.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/style.css"><div id="app"></div><script type="module" src="/view.js"></script>',
        })
      if (u.pathname === '/style.css')
        return r.fulfill({ contentType: 'text/css', body: files.find((f) => f.fileName.endsWith('.css')).source })
      if (u.pathname === '/art/veil.webp')
        return r.fulfill({ contentType: 'image/webp', body: readFileSync('public/art/veil.webp') })
      if (u.pathname === '/mark.svg')
        return r.fulfill({ contentType: 'image/svg+xml', body: readFileSync('public/mark.svg') })
      const f =
        u.pathname === '/view.js'
          ? files.find((f) => f.isEntry)
          : files.find((f) => '/' + f.fileName === u.pathname)
      if (f) return r.fulfill({ contentType: 'application/javascript', body: f.code ?? f.source })
    }
    errors.push(req.url())
    return r.abort()
  })
  const p = await ctx.newPage()
  p.setDefaultTimeout(8500)
  p.on('pageerror', (e) => errors.push(e.message))
  const button = (name) => p.getByRole('button', { name, exact: true })
  const pick = (id) => p.getByLabel('Feel a world').selectOption(id)
  const change = (patch) => p.evaluate((patch) => window.change(patch), patch)
  const heading = (name) => p.getByRole('heading', { name, exact: true }).waitFor()
  const room = p.locator('.mt-room')
  const fits = async () => assert.ok(await room.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  const orders = () => p.evaluate(() => window.issued)
  const path = p.getByRole('region', { name: 'First gram' })
  const memory = () =>
    p.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith('echo.first-gram.'))
        .map((k) => JSON.parse(localStorage.getItem(k))),
    )
  await p.goto(origin)
  return { ctx, p, button, pick, change, heading, fits, orders, path, memory, errors }
}
test('First gram follows a chosen hand across rooms and returns without starting a duty', async (t) => {
  const { ctx, p, button, pick, change, heading, fits, orders, path, memory, errors } = await roomFor(t)
  await button('Remember ore').waitFor()
  await pick('1-1')
  await fits()
  assert.deepEqual(await memory(), [])
  await button('Remember ore').click()
  await heading('3 cuts left.')
  await button('Mine one step').waitFor()
  await fits()
  assert.deepEqual(await orders(), [])
  await button('Mine one step').click()
  await button('Stop this duty').waitFor()
  await button('When this turn ends').waitFor()
  await button('Grow another hand').waitFor()
  assert.deepEqual(await orders(), [
    { id: '1-1', rule: { mode: 'mine', first: 'mine', windows: 1, reserve: 120 }, until: Date.UTC(2026, 11, 30) },
  ])
  await pick('1-2')
  await button('Return to Ash').click()
  assert.equal(await p.getByLabel('Feel a world').inputValue(), '1-1')
  await p.reload()
  await heading('3 cuts left.')
  assert.equal(await button('When this turn ends').count(), 0)
  assert.deepEqual(await orders(), [])
  const other = await ctx.newPage()
  other.setDefaultTimeout(8500)
  other.on('pageerror', (e) => errors.push(e.message))
  await other.goto(p.url())
  await other.getByRole('heading', { name: '3 cuts left.' }).waitFor()
  await other.getByRole('region', { name: 'First gram' }).locator('summary').click()
  await other.getByRole('button', { name: 'Forget this path' }).click()
  await button('Remember ore').waitFor()
  await other.close()
  await p.bringToFront()
  await pick('1-2')
  await change({ ready: false })
  await path.getByText(/need a current reading/).waitFor()
  assert.equal(await button('Remember a gram').isDisabled(), true)
  await change({ ready: true })
  await button('Remember a gram').click()
  await heading('1 step left.')
  await button('Refine one step').waitFor()
  await change({ visitor: true, offset: 5000 })
  await p.getByText(/visitor blocks production/).waitFor()
  assert.equal(await button('Refine one step').isDisabled(), true)
  await change({ visitor: false, offset: 10000 })
  await button('Refine one step').click()
  await button('When this turn ends').waitFor()
  assert.equal(await button('Grow another hand').count(), 0)
  assert.deepEqual(await orders(), [
    {
      id: '1-2',
      rule: { mode: 'refine', first: 'refine', windows: 1, reserve: 120 },
      until: Date.UTC(2026, 11, 30),
    },
  ])
  await change({ show: false })
  await p.getByText('Another room').waitFor()
  await change({ credit: true, offset: 20000 })
  await p.waitForFunction(() =>
    Object.keys(localStorage).some(
      (k) =>
        k.startsWith('echo.first-gram.') && JSON.parse(localStorage.getItem(k)).notes.at(-1).micro === 1000000,
    ),
  )
  await change({ show: true })
  await heading('One gram.')
  await button('Enable sound & hear').click()
  await p.waitForFunction(() => window.heard.some((b) => b.kind === 'done'))
  const sounds = await p.evaluate(() => window.heard.filter((b) => b.example))
  assert.deepEqual(
    sounds.map((s) => s.kind),
    ['visitor', 'refined', 'done'],
  )
  assert.ok(sounds.every((s) => s.slot === 1))
  await button('Hear first hope').click()
  await p.waitForFunction(() => window.heard.some((b) => b.kind === 'refine' && b.example))
  const imagined = await p.evaluate(() => window.heard.filter((b) => b.example).slice(-2))
  assert.deepEqual(
    imagined.map((b) => b.kind),
    ['ready', 'refine'],
  )
  assert.ok(imagined.every((b) => b.volume < sounds[0].volume))
  assert.equal(await button('Refine one step').isDisabled(), true)
  await path.locator('summary').click()
  await path.getByText(/one new gram/).waitFor()
  await p.setViewportSize({ width: 320, height: 725 })
  await fits()
  await change({ offset: 0 })
  await p.getByText(/ahead of this clock/).waitFor()
  await change({ offset: 20000 })
  await heading('One gram.')
  await change({ gone: true })
  await button('Forget this path').waitFor()
  await fits()
  await p.reload()
  await heading('One gram.')
  assert.deepEqual(await orders(), [])
  await path.locator('summary').click()
  await button('Forget this path').click()
  await button('Remember a gram').waitFor()
  assert.deepEqual(await memory(), [])
  await button('Remember a gram').click()
  await change({ missing: true })
  await heading('I remember.')
  await fits()
  assert.equal(await button('Refine one step').isDisabled(), true)
  await change({ offset: 172800000, lapse: true, missing: false })
  await heading('6 steps left.')
  await path.getByText(/5 steps lost/).waitFor()
  await path.getByText(/7 days later/).waitFor()
  await path.locator('summary').click()
  await path
    .locator('li')
    .filter({ hasText: /No reading/ })
    .waitFor()
  await fits()
  await p.keyboard.press('ArrowRight')
  await button('Return to now').waitFor()
  assert.equal(await path.count(), 0)
  assert.equal(await button('Refine one step').count(), 0)
  await button('Return to now').click()
  await heading('6 steps left.')
  await change({ privateMode: false })
  await button('Awaken').waitFor()
  assert.equal(await path.count(), 0)
  assert.deepEqual(await orders(), [])
  assert.deepEqual(await p.evaluate(() => window.focused), [])
  assert.deepEqual(errors, [])
})

test('Find a gram hears a missed turn, inspects the missing refinery and stages only the chosen step', async (t) => {
  const { p, button, change, heading, fits, orders, memory, errors } = await roomFor(t)
  const options = p.getByLabel('Compare hands')
  const guide = p.getByRole('region', { name: 'Find a gram' })
  await change({ needsFrame: true })
  await button('Find a gram').click()
  await heading('One step left.')
  await fits()
  assert.equal(await options.inputValue(), '1-2')
  await guide.getByText(/Missing this turn could cost 6 days/).waitFor()
  assert.equal(await button('Refine one step').count(), 0)
  assert.deepEqual(await p.evaluate(() => window.heard), [])
  await button('Enable sound & hear both').click()
  await p.waitForFunction(() => window.heard.length === 2)
  const sounds = await p.evaluate(() => window.heard)
  assert.deepEqual(
    sounds.map((s) => s.kind),
    ['refine', 'stalled'],
  )
  assert.ok(sounds.every((s) => s.example && s.slot === 1))
  await change({ sound: false })
  await button('Enable sound & hear both').waitFor()
  await button('Needs a refinery').click()
  await heading('2 cuts left.')
  await guide.getByText(/My next cut opens/).waitFor()
  await guide.getByText(/Rehearsal/).waitFor()
  await guide.getByText(/Refinery frame · 4 charge · 260 W/).waitFor()
  await button('What if my refinery is late?').click()
  await guide.getByText(/third cut gets no answer/).waitFor()
  assert.equal(await guide.locator('[data-lane="now"] [data-note="paired"]').count(), 1)
  assert.equal(await guide.locator('[data-lane="later"] [data-note="paired"]').count(), 0)
  await button('Miss a cut instead').click()
  assert.equal(await button('Prepare one step').count(), 0)
  await button('Plan refinery').click()
  assert.deepEqual(await p.evaluate(() => window.focused), [{ id: '1-1', panel: { build: 15 } }])
  assert.deepEqual(await orders(), [])
  await p.setViewportSize({ width: 320, height: 710 })
  await fits()
  await change({ watch: true })
  await guide.getByText(/watch already has my attention/).waitFor()
  assert.equal(await button('Plan refinery').count(), 0)
  await options.selectOption('1-2')
  assert.equal(await button('Prepare one step').count(), 0)
  await change({ watch: false, charge: 1 })
  await guide.getByText(/two cycles/).waitFor()
  await change({ charge: 2 })
  await button('Prepare one step').click()
  await button('Refine one step').waitFor()
  await fits()
  assert.equal(await p.getByLabel('Duty length').count(), 0)
  assert.deepEqual(await memory(), [])
  assert.deepEqual(await orders(), [])
  await change({ visitor: true })
  await p
    .locator('.mt-tell')
    .filter({ hasText: /visitor blocks production/ })
    .waitFor()
  assert.equal(await button('Refine one step').isDisabled(), true)
  await change({ visitor: false, credit: true, offset: 5000 })
  await p.locator('.mt-rig').getByText('Credited').waitFor()
  assert.equal(await button('Refine one step').isDisabled(), true)
  await button('All duties').click()
  await change({ offset: 86400000, credit: false, next: true, charge: 20 })
  await button('Find a gram').click()
  await button('Needs a refinery').click()
  await heading('2 cuts left.')
  await button('Prepare one step').click()
  await button('Mine one step').waitFor()
  assert.deepEqual(await orders(), [])
  await button('Mine one step').click()
  await button('Stop this duty').waitFor()
  assert.deepEqual(await orders(), [
    { id: '1-1', rule: { mode: 'mine', first: 'mine', windows: 1, reserve: 120 }, until: Date.UTC(2026, 11, 31) },
  ])
  assert.deepEqual(await memory(), [])
  await p.reload()
  await button('Find a gram').waitFor()
  assert.equal(await button('Mine one step').count(), 0)
  await change({ privateMode: false })
  await button('Awaken').waitFor()
  assert.equal(await button('Find a gram').count(), 0)
  assert.deepEqual(errors, [])
})

test('an ore path can carry the first cut into Alpha without hiding it or starting a duty', async (t) => {
  const { p, button, pick, heading, change, path, memory, orders, errors } = await roomFor(t)
  await pick('1-1')
  await button('Remember ore').click()
  await heading('3 cuts left.')
  assert.equal(await button('Keep going to Alpha').count(), 0)
  await change({ needsFrame: true, offset: 5000 })
  await heading('2 cuts left.')
  await button('Keep going to Alpha').click()
  await path.getByText('One gram of Alpha').waitFor()
  const [goal] = await memory()
  assert.equal(goal.kind, 'refine')
  assert.equal(goal.alphaAt, goal.notes[1].at)
  assert.equal(goal.notes[0].mine.step, 0)
  assert.equal(goal.notes[1].mine.step, 1)
  await path.locator('summary').click()
  await path.getByText(/I chose Alpha/).waitFor()
  await button('Find a gram').click()
  await button('Prepare one step').click()
  await button('Refine one step').waitFor()
  assert.deepEqual(await memory(), [goal])
  assert.deepEqual(await orders(), [])
  await button('Return to Ash').click()
  await path.getByText('One gram of Alpha').waitFor()
  assert.equal(await button('Refine one step').count(), 0)
  assert.deepEqual(await orders(), [])
  assert.deepEqual(errors, [])
})

test('First light remembers the 34th voice as listen-only and carries a later gram without claiming it overnight', async (t) => {
  const { p, button, pick, heading, change, memory, orders, errors } = await roomFor(t)
  const rotation = p.locator('.dm-rotation')
  const summary = rotation.locator('summary')
  const cue = p.getByRole('region', { name: 'My saved path now' })
  const record = () => p.evaluate(() => JSON.parse(localStorage.getItem('echo.dream.v1.1-1')))
  await pick('1-2')
  await button('Remember a gram').click()
  await heading('1 step left.')
  await p.setViewportSize({ width: 320, height: 730 })
  await change({ dreamRoom: true, size: 34, shift: true })
  await summary.waitFor()
  assert.match(await summary.innerText(), /33 in rotation · Listening only · Violet/)
  await p.getByText(/can’t work on my path with Violet/).waitFor()
  await button('Check Metabolism').click()
  await heading('1 step left.')
  assert.equal(await p.getByLabel('Feel a world').inputValue(), '1-2')
  await change({ dreamRoom: true })
  await summary.press('Space')
  await rotation.getByRole('region', { name: 'Listening only' }).getByText('Violet').waitFor()
  assert.equal(await rotation.locator('li').count(), 34)
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await summary.click()
  await button('Work & dream').click()
  await button('Wake now').waitFor()
  assert.match(await summary.innerText(), /Violet/)
  await change({ offset: 2000, cutting: true })
  await p.waitForFunction(
    () => JSON.parse(localStorage.getItem('echo.dream.v1.1-1')).hands[0].totals.starts === 1,
  )
  await change({ offset: 8000, cutting: false })
  await button('Wake now').click()
  await cue.getByText(/Violet · 5\/6 refined/).waitFor()
  await cue.getByText(/Refining step 6 due/).waitFor()
  const night = await record()
  assert.equal(night.hands.length, 34)
  assert.ok(!night.rotation.slots.includes(1))
  assert.equal(night.rotation.slots.length, 33)
  await summary.click()
  await rotation.getByText(/1 hand began work · No production credits heard/).waitFor()
  await button('Replay Violet · hand 2').click()
  await p.getByText(/outside the work rotation/).waitFor()
  assert.deepEqual(await p.evaluate(() => window.heard), [])
  assert.deepEqual(await p.evaluate(() => window.spoken), [])
  await button('All hands').click()
  await button('Sound').click()
  await p.getByLabel('Speak names and changes during replay').check()
  await button('This hand’s night').click()
  await p.waitForFunction(() => window.heard.some((s) => s.slot === 1))
  await p.waitForFunction(() => window.spoken.some((text) => text.includes('My saved path at')))
  const read = await p.evaluate(() => window.spoken.join(' '))
  assert.match(read, /Listening only. outside the work rotation/)
  assert.match(read, /5 of 6 refined. Refining step 6 due/)
  await button('All hands').click()
  await change({ offset: 16000, credit: true })
  await cue.getByText(/Violet · One gram matched/).waitFor()
  assert.deepEqual(await record(), night)
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  const [saved] = await memory()
  await button('Open Metabolism').click()
  await heading('One gram.')
  assert.equal(await p.getByLabel('Feel a world').inputValue(), '1-2')
  assert.deepEqual(await memory(), [saved])
  await change({ dreamRoom: true, shift: false })
  await p.locator('.dm-last').click()
  assert.match(await summary.innerText(), /Listening only · Violet/)
  await button('Dream again').click()
  assert.match(await summary.innerText(), /Listening only · Echo 34/)
  assert.equal(await button('Check Metabolism').count(), 0)
  assert.deepEqual(await orders(), [])
  assert.deepEqual(errors, [])
})

test('a kept cut at dawn follows real window changes, pauses on missing readings and never backfills an older roster', async (t) => {
  const { p, button, heading, change, pick, orders, errors } = await roomFor(t)
  const cue = p.getByRole('region', { name: 'My saved path now' })
  await change({ needsFrame: true })
  await pick('1-1')
  await button('Remember ore').click()
  await heading('2 cuts left.')
  await change({ dreamRoom: true })
  await button('Work & dream').click()
  await button('Wake now').click()
  await cue.getByText(/Ash · 1\/3 mined/).waitFor()
  await cue.getByText(/Credited. The next cut opens/).waitFor()
  await change({ missing: true, offset: 8000 })
  await cue.getByText(/Waiting for both rigs/).waitFor()
  assert.doesNotMatch(await cue.innerText(), /next cut opens/)
  await change({ missing: false, next: true, offset: 86400000 })
  await cue.getByText(/Cut 2 due/).waitFor()
  await button('Dream again').click()
  await p.evaluate(() => {
    const key = 'echo.dream.v1.1-1'
    const log = JSON.parse(localStorage.getItem(key))
    delete log.rotation
    localStorage.setItem(key, JSON.stringify(log))
    window.dispatchEvent(new Event('focus'))
  })
  await p.locator('.dm-last').click()
  await p.getByText(/no work roster for this night/).waitFor()
  assert.equal(await p.locator('.dm-rotation').count(), 0)
  await button('Dream again').click()
  await change({ size: 130 })
  const summary = p.locator('.dm-rotation summary')
  await summary.getByText(/2 outside this dream/).waitFor()
  await summary.click()
  await p.locator('.dm-rotation li').last().waitFor({ state: 'attached' })
  assert.equal(await p.locator('.dm-rotation li').count(), 128)
  assert.match(await summary.innerText(), /Listening only · 95/)
  await summary.click()
  await button('Listen only').click()
  await button('Wake now').click()
  await cue.getByText(/Cut 2 due/).waitFor()
  assert.doesNotMatch(await summary.innerText(), /in rotation/)
  await change({ privateMode: false })
  await cue.waitFor({ state: 'detached' })
  assert.deepEqual(await orders(), [])
  assert.deepEqual(errors, [])
})
