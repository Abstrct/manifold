// Build an in-memory copy of the room. A synthetic clock and two invented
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
import {feel} from './will'
import './style.css'
import './becoming.css'
window.heard=[]
window.issued=[]
const started=Date.UTC(2026,11,29,12)
const day=86400000
let clock=started
Date.now=()=>clock
const plan={minutes:30,workers:2,reserve:120,patrols:0,frames:0,rest:false,first:'mine'}
const root=createRoot(document.getElementById('app'))
let active=false, options={offset:Number(sessionStorage.clock || 0)}, running
function render(patch={}) {
  options={...options,...patch}
  const {offset=0,credit=false,gone=false,missing=false,visitor=false,show=true,privateMode=true,ready=true}=options
  clock=started+offset
  sessionStorage.clock=String(offset)
  if(credit)running=undefined
  const turn=Math.floor(clock/day),height=201+offset/1000
  const bodies=[1,2].map(i=>{
    const planetId='2-'+i
    const unit=type=>'5-'+(100*i+type)
    const one=(type)=>{
      const refining=type===15 && i===2
      const step=refining?credit||options.lapse?0:5:0
      return {online:false,required:type===14?3:6,progress:step,structId:unit(type),solvedToday:refining&&credit,
        solvedDay:refining?String(options.lapse?Math.floor(started/day)-1:turn-(credit?0:1)):'0',hasSolved:refining}
    }
    return {id:'1-'+i,planetId,name:['Ash','Violet'][i-1],guildId:'0-1',fleetId:'9-'+i,
      fleetStatus:'onStation',fleetLocation:planetId,powerVerified:true,capacity:1700,load:100,charge:40,
      ore:i===2&&!credit?1:0,planetOre:4,alpha:credit&&i===2?1:0,visitor:visitor?'9-1337':'',
      observedAt:clock,height,inventoryVerified:ready,productionHeight:height,deadline:(turn+1)*86400,
      windowSeconds:86400,mine:one(14),refine:one(15),
      structs:[14,15].map(type=>({id:unit(type),type,built:true,hp:4,maxHp:4,online:false,name:'Rig',locationId:planetId}))}
  }).filter(p=>!gone || p.id!=='1-2')
  const m={
    bodies,own:privateMode,preview:!privateMode,identities:bodies.map(p=>({playerId:p.id,address:'A'+p.id,guildId:p.guildId,permissions:'16777215'})),
    state:{chainId:CHAIN,height,time:new Date(clock).toISOString(),player:bodies[0],status:'live',
      bodyStatus:Object.fromEntries(bodies.map(p=>[p.id,missing?'stale':'live'])),bodies:Object.fromEntries(bodies.map(p=>[p.id,p]))},
    assembly:{frames:[]},tasks:{},chronicle:{records:[]},memories:[],sortie:{},campaign:{fleets:{},records:[]},
    hearing:{active,mix:{voice:false,pitch:1},enable(){active=true;render()}},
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
      options:{reserve:85,workers:2},current:()=>({active:false,generation:0}),outstanding:()=>false
    },
    open(){},direct(){throw Error('Unexpected build')}
  }
  const b={m,linked:privateMode,choice:{plan,observeOnly:false},hands:bodies.map((p,i)=>feel(p.id,i,missing?undefined:p,'',0,false)),now:clock}
  root.render(<Scene b={b} show={show}/>)
}
function Scene({b,show}){
  useOreMemory(b.m)
  useFirstGram(b.m)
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
            return 'export const sound={play:(kind,slot,example,volume)=>window.heard.push({kind,slot,example,volume}), stop:()=>{},say:()=>false}'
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

test('First gram follows a chosen hand across rooms and returns without starting a duty', async (t) => {
  const files = await site()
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
  await other.goto(origin)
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
  assert.deepEqual(errors, [])
})
