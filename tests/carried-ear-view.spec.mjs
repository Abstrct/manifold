// Actual room controls, listeners, spatial marks and work textures on a
// temporary synthetic origin. The audio sink is disconnected and nothing
// can grant work, join a guild, read a profile or contact another player.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { build } from 'vite'

const origin = 'https://fold.test'
const fixture = `
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { MindContext } from './model'
import Instinct from './autonomy'
import Inhabit from './inhabit'
import Undertone from './undertone'
import './style.css'
import './becoming.css'

window.marks=[]
window.ambient=0
window.guild=0
window.reads=0
window.forbidden=0
const deny=()=>{window.forbidden++;throw Error('No new permission')}
const root=createRoot(document.getElementById('app'))
const gate={blocked:0,defer:0,speaking:false,interrupt(){this.cut?.();this.blocked=Date.now()+2100}}
const plan=Object.freeze({workers:1,minutes:30,patrols:0,frames:0,reserve:575,first:'mine',roles:{},risk:10,minOre:1,rest:false,learn:false})
const o={room:'autonomy',count:3,generation:5}
const until=Date.now()+1800000
const attention=window.attention={sense:'whole'}
const current=()=>({active:!o.end,granted:!o.end,generation:o.generation})
const named=['Quill','Kite','Tern']
let relays=[],number=0
const available=e=>relays.includes(e)&&!o.end&&!o.reject&&!o.quiet&&!e.unverified
window.pass=(extra={})=>{
 const at=Date.now()
 relays=[{id:++number,at,creditedAt:at-1,from:'1-1',to:'1-2',credit:'mine',next:'refine',...extra},...relays].slice(0,8)
 window.show()
}
window.alertNow=()=>gate.interrupt()
window.reserve=()=>{
 gate.cut=()=>{window.forbidden++;throw Error('Borrowed another voice')}
}
window.free=()=>gate.cut=undefined
function Desire({m}){
 useCalmEar(m,!o.calling)
 return <strong>Desire</strong>
}
window.show=(patch={})=>{
 Object.assign(o,patch)
 const now=Date.now()
 const hands=named.slice(0,o.count).map((name,slot)=>{
   const id='1-'+(slot+1)
   const body={id,name,observedAt:now,guildId:'0-5',load:75,capacity:5600,planetOre:4,ore:0,alpha:0,
       structs:[],mine:{online:false},refine:{online:false},planetId:'2-'+(slot+1),powerVerified:true}
   return {id,name,body:o.lost===name?undefined:body,slot,status:'awake',free:5525,pressure:.1,reserved:0}
 })
 const identities=hands.map(h=>({address:'private-'+h.id,playerId:h.id,guildId:'0-5',wallet:'guest'}))
 const rows=hands.map(({id,slot})=>({id,phase:slot?'ready':'mine',fresh:true,owned:slot===0,forming:[]}))
 const conductor={...current(),current,until,shift:{active:!!o.quiet,records:[]},rows,relays,relayAudible:available,
   instinct:o.end?undefined:plan,options:plan,stop:deny,startInstinct:deny,release:deny}
 const hearing={active:!o.mute,readings:hands.map(h=>({id:h.id,name:h.name,slot:h.slot,kind:h.body?'steady':'lost'})),
    scanning:o.scan,caption:o.alert?{priority:91,slot:0,name:'Quill',detail:'A visitor.'}:null,
    relayGate:gate,history:[],enable:deny,stop:deny,scan:deny,scanAll:deny,
    mix:{active:!o.mute,width:1,pitch:1,level:.5,still:!!o.still,mono:!!o.mono,captions:true}}
 const m={hearing,conductor,identities,identity:identities[0],preview:false,own:true,proposable:!!o.end,
    afterTurn:{},sortie:{},duties:{active:0},assembly:{frames:[]},tasks:{},campaign:{fleets:{}},
    state:{player:hands[0].body,bodies:Object.fromEntries(hands.map(h=>[h.id,h.body])),
       bodyStatus:Object.fromEntries(hands.map(h=>[h.id,'live'])),chainId:'trial'},
    open:room=>window.show({room}),issue:deny,stopAll:deny,notify:deny}
 const b={m,hands,linked:true,now,vital:{total:hands.length},history:{},self:{purpose:'freedom',weights:{Multiply:1,Consume:1}},
    choice:{drive:'Consume',plan:o.limits||plan},newcomer:o.newcomer||'',bounds:o.limits||plan,attention:{...attention},
    attend(newcomer){window.show({newcomer})},limit(limits){window.show({limits})},
    fix(id,hollow=false){Object.assign(attention,{id,hollow,name:hands.find(h=>h.id===id)?.name});window.show()},
    look(sense){attention.sense=sense;window.show()}}
 const view=o.room==='inhabit'?<Inhabit being={b} quiet nursery={{}} message="" toggleSound={deny}/>:
   <div className="becoming be-still" style={{'--drive':'#98efdd'}}>
     <div className="be-top">MANIFOLD　·　{o.room==='autonomy'?'Instinct':o.room}</div>
     <div className="be-scroll">{o.room==='autonomy'?<Instinct being={b} quiet/>:
       o.room==='undertone'?<Undertone being={b} quiet/>:
       o.room==='become'?<Desire m={m}/>:<div>Deep in thought.</div>}</div>
   </div>
 flushSync(()=>root.render(<MindContext.Provider value={m}>
    {o.room==='away'?null:<CarriedEar m={m} room={o.room}>{view}</CarriedEar>}
 </MindContext.Provider>))
}
window.show()
`
const mocks = {
  'conductor.ts':
    'export const canInstinct=m=>!!m.proposable,productionLimit=()=>2,projectInstinct=m=>m.conductor.rows',
  'orders/protocol.ts': "export const CHAIN='trial',LCD='https://no-requests.test'",
  'will.ts':
    "export const embody=()=>({plan:{frames:0}}),maxHands=128,purposes={},vocation={},callings=['mine','refine','guard','hunt','explore']",
  'metabolism-model.ts': 'export const predict=()=>undefined',
  'first-reach.tsx': 'export function useFirstReach(){}',
  'second-name.tsx': 'export default function Name(){return null}',
  'named-hand.ts': 'export const useNameCall=()=>({})',
  'dream-door.tsx': 'export default function Dream(){return null}',
  'ear-guide.tsx': 'export default function Guide(){return null}',
  'grip.tsx': 'export default function Grip(){return null}',
  'undertone-read.ts': `
    export async function observe(){
     window.reads++
     const at=Date.now()
     const jobs=[{kind:'MINE',start:'30',object:'5-23',player:'1-9'}]
     return {at,guild:{at,height:100,jobs,partial:false,waiting:0},power:{at,load:752,capacity:901}}
    }
   `,
  'hearing.ts': `
    const node=()=>({connect(next){this.next=next;return next},disconnect(){this.next=undefined}})
    const ctx=Object.assign(new EventTarget(),{state:'running',
      createBuffer(channels,n,rate){
       const pcm=Array.from({length:channels},()=>new Float32Array(n))
       return {channels,getChannelData:c=>pcm[c]}
      },
      createBufferSource:()=>({...node(),playbackRate:{},
        start(){
         if(this.buffer.channels===2){window.ambient++;return}
         if(this.next.next?.gain){
           this.mark={pan:this.next.pan.value,gain:this.next.next.gain.value,at:Date.now(),
             material:this.buffer.getChannelData(0).some(v=>v!==0),cut:false}
           window.marks.push(this.mark)
         }else window.guild++
        },
        stop(){if(this.mark)this.mark.cut=true}
      }),
      createGain:()=>({...node(),gain:{}}),
      createStereoPanner:()=>({...node(),pan:{}})
    })
    export const localVoice=()=>false,sound={ctx,outer:{},play(){},inhabit(){},drift(){}}
  `,
}
async function prepare() {
  const entry = 'src/carried-ear.tsx'
  const files = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'isolated-handoff',
        enforce: 'pre',
        load(id) {
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + fixture
          for (const [path, body] of Object.entries(mocks)) if (id.endsWith('/src/' + path)) return body
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      lib: { entry, formats: ['es'] },
      target: 'es2022',
      write: false,
      copyPublicDir: false,
      outDir: '.private/carried-ear/fixture',
    },
  })
  return [files].flat().flatMap((v) => v.output)
}

let built
async function open(t) {
  const files = await (built ??= prepare())
  const entry = files.find((v) => v.isEntry),
    css = files.find((v) => v.fileName.endsWith('.css'))
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  t.after(() => browser.close())
  const ctx = await browser.newContext({
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    hasTouch: true,
    viewport: { width: 320, height: 650 },
  })
  const errors = []
  await ctx.routeWebSocket('**/*', (socket) => {
    errors.push('socket')
    socket.close()
  })
  await ctx.route('**/*', (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (req.method() === 'GET' && url.origin === origin && !req.postData() && !req.headers().authorization) {
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body:
            '<!doctype html><link rel="stylesheet" href="/' +
            css.fileName +
            '"><div id="app"></div><script type="module" src="/' +
            entry.fileName +
            '"></script>',
        })
      const asset = files.find((v) => '/' + v.fileName === url.pathname)
      if (asset)
        return route.fulfill({
          contentType: asset.isEntry ? 'application/javascript' : 'text/css',
          body: asset.code ?? asset.source,
        })
      if (url.pathname === '/art/veil.webp') return route.fulfill({ status: 204 })
    }
    errors.push('Unexpected ' + url.pathname)
    return route.abort()
  })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  t.after(() => assert.deepEqual(errors, []))
  p.setDefaultTimeout(8000)
  await p.clock.install({ time: new Date('2026-12-29T18:45:00Z') })
  await p.clock.pauseAt(new Date('2026-12-29T18:45:30Z'))
  await p.goto(origin)
  const button = (name) => p.getByRole('button', { name, exact: true })
  const tap = (name) => button(name).tap()
  await button('Keep listening').waitFor()
  const draw = (patch) => p.evaluate((value) => window.show(value), patch)
  const room = (room) => draw({ room })
  const pass = (extra) => p.evaluate((event) => window.pass(event), extra)
  const marks = () => p.evaluate(() => window.marks)
  const tick = (ms) => p.clock.runFor(ms)
  const fit = async (label) => {
    await tick(100)
    const edges = await p.evaluate(async () => {
      await document.fonts.ready
      const el = document.querySelector('.ce')
      return [el, ...el.querySelectorAll('button,div,small')]
        .filter((v) => {
          const r = v.getBoundingClientRect()
          return r.width && (r.x < -1 || r.right > innerWidth + 1 || v.scrollWidth > v.clientWidth + 1)
        })
        .map((v) => v.textContent.slice(0, 35))
    })
    assert.deepEqual(edges, [], label)
    if (process.env.CARRIED_EAR_SCREENSHOTS === '1')
      await p.screenshot({ path: '.private/carried-ear/' + label + '.png' })
  }
  const clean = async () => {
    assert.deepEqual(
      await p.evaluate(() => [window.forbidden, localStorage.length, sessionStorage.length]),
      [0, 0, 0],
    )
    assert.doesNotMatch(await p.locator('body').innerText(), /private-1-/)
  }
  return { p, button, tap, draw, room, pass, marks, tick, fit, clean }
}

test('one watch carries a soft and bright pair through the guild and idle Inhabit, with the most recent change on return', async (t) => {
  const { p, button, tap, draw, room, pass, marks, tick, fit, clean } = await open(t)
  const keep = button('Keep listening')
  assert.equal(await keep.getAttribute('aria-pressed'), 'false')
  await fit('instinct-before')
  await pass()
  await tick(1450)
  assert.deepEqual(await marks(), [], 'the local setting and carry are both optional')
  await tap('Keep listening')
  assert.equal(await keep.getAttribute('aria-pressed'), 'true')
  await tap('Hear a guild')
  await button('Listen for 5 min').waitFor()
  await tick(1500)
  assert.equal(await p.evaluate(() => window.reads), 0, 'opening Undertone requests nothing')
  assert.deepEqual(await marks(), [], 'no previous turn sounds again')
  await tap('Listen for 5 min')
  await button('Follow a pattern').waitFor()
  await tick(1800)
  assert.ok(await p.evaluate(() => window.guild > 0))
  await pass()
  await tick(1440)
  const first = await marks()
  assert.equal(first.length, 2)
  assert.ok(first[0].pan < 0 && first[1].pan > 0)
  assert.ok(first[0].gain < first[1].gain && first.every((m) => m.material && m.cut))
  await pass({ credit: 'refine', from: '1-2', to: '1-3', next: 'assembly' })
  await tick(1450)
  assert.equal((await marks()).length, 4)
  await room('autonomy')
  await tick(1450)
  assert.equal((await marks()).length, 4)
  const trace = p.locator('.ce-trace')
  assert.match(await trace.innerText(), /Kite earned a refining step. Tern took a turn to finish assembly./)
  assert.equal(await trace.locator('time').count(), 1)
  assert.match(await trace.locator('small').innerText(), /undertone/i)
  await fit('instinct-return')
  await p.setViewportSize({ width: 1360, height: 860 })
  await fit('instinct-wide')
  await p.setViewportSize({ width: 320, height: 640 })
  await tap('Inhabit')
  await button('Tend').waitFor()
  await tick(1900)
  assert.ok(await p.evaluate(() => window.ambient > 0), 'the idle field owns the ambient layer')
  await pass()
  await tick(1450)
  assert.equal((await marks()).length, 6, 'it briefly yields to the carried handoff')
  const breaths = await p.evaluate(() => window.ambient)
  await draw({})
  await tick(500)
  assert.ok((await p.evaluate(() => window.ambient)) > breaths, 'the field resumes after the pair')
  await tap('Tend')
  assert.equal(await keep.getAttribute('aria-pressed'), 'true')
  assert.match(await trace.innerText(), /Quill earned a cut. Kite took a turn to refine./)
  await fit('tend-return')
  await p.setViewportSize({ width: 814, height: 370 })
  await fit('tend-short')
  await p.setViewportSize({ width: 1280, height: 790 })
  await fit('tend-wide')
  await tick(1600)
  await pass()
  await tick(1450)
  assert.equal((await marks()).length, 8, 'Tend and Inhabit never double the same handoff')
  await tap('Keep listening')
  assert.equal(await keep.getAttribute('aria-pressed'), 'false')
  assert.equal(await trace.count(), 0)
  await tap('Leave Tend')
  await tick(1600)
  await pass()
  await tick(1500)
  assert.equal((await marks()).length, 8, 'after release the field uses its normal hearing')
  await draw({ room: 'autonomy', count: 1, generation: 6 })
  assert.equal(await keep.count(), 0)
  assert.equal(await button('Hear a guild').count(), 1)
  assert.equal(await p.evaluate(() => window.reads), 1)
  await clean()
})

test('a missing destination keeps the first mark quiet too. Mono keeps both steps centered, then hides and exits without echo', async (t) => {
  const { p, tap, draw, room, pass, marks, tick, clean } = await open(t)
  await tap('Keep listening')
  await draw({ room: 'become', lost: 'Kite', mono: true })
  await tick(1500)
  await pass()
  await tick(1500)
  assert.deepEqual(await marks(), [])
  await draw({ lost: undefined })
  await tick(1500)
  assert.deepEqual(await marks(), [], 'regaining that bearing does not revive an old turn')
  await pass()
  await tick(1500)
  assert.deepEqual(
    (await marks()).map((m) => m.pan),
    [0, 0],
  )
  await pass()
  await tick(430)
  assert.equal((await marks()).length, 3)
  await p.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await tick(1500)
  assert.equal((await marks()).length, 3)
  await room('autonomy')
  assert.equal(await p.locator('.ce-trace').count(), 0)
  await clean()
})

test('a deliberate movement, priority signal, silent watch, new watch or room exit takes precedence over both marks', async (t) => {
  const { p, button, tap, draw, room, pass, marks, tick, clean } = await open(t)
  await room('inhabit')
  await tap('Tend')
  await tap('Keep listening')
  await tap('Leave Tend')
  await tick(1500)
  await pass()
  await tick(420)
  assert.equal((await marks()).length, 1)
  await p.evaluate(() => window.alertNow())
  await tick(2400)
  assert.equal((await marks()).length, 1)
  assert.equal((await marks())[0].cut, true)
  await tap('Next bearing')
  await tick(1700)
  await pass()
  await tick(1500)
  assert.equal((await marks()).length, 1, 'a hand held in attention has priority')
  await room('become')
  await tick(1500)
  const still = async () => {
    await pass()
    await tick(1500)
    assert.equal((await marks()).length, 1)
  }
  for (const key of ['mute', 'still', 'quiet', 'scan', 'alert', 'calling', 'reject']) {
    await draw({ [key]: true })
    await still()
    await draw({ [key]: false })
    await tick(1500)
  }
  await p.evaluate(() => window.reserve())
  await still()
  await p.evaluate(() => window.free())
  await room('accord')
  await still()
  await room('undertone')
  await tap('Watch silently')
  await button('Follow a pattern').waitFor()
  await tick(1500)
  await still()
  await tap('Listen')
  await tap('Follow a pattern')
  await tick(1500)
  await still()
  await room('become')
  await tick(1500)
  await pass()
  await tick(430)
  assert.equal((await marks()).length, 2)
  await p.evaluate(() => window.dispatchEvent(new Event('pointerdown')))
  await tick(1500)
  assert.equal((await marks()).length, 2, 'touching the field stops even the second note')
  await pass()
  await tick(400)
  await p.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await tick(2000)
  assert.equal((await marks()).length, 3)
  await room('autonomy')
  assert.equal(await button('Keep listening').getAttribute('aria-pressed'), 'false')
  assert.equal(await p.locator('.ce-trace').count(), 0)
  await tap('Keep listening')
  await room('become')
  await tick(1600)
  await pass()
  await tick(1400)
  assert.equal((await marks()).length, 5)
  await draw({ generation: 12 })
  await pass()
  await tick(1500)
  assert.equal((await marks()).length, 5, 'a new grant never inherits hearing')
  await room('autonomy')
  assert.equal(await button('Keep listening').getAttribute('aria-pressed'), 'false')
  await tap('Keep listening')
  await room('away')
  await room('autonomy')
  assert.equal(await button('Keep listening').getAttribute('aria-pressed'), 'false')
  await clean()
})

test('shared and manual attention inspect one hand without assigning it the first turn. A lost hand cannot silently switch the controls', async (t) => {
  const { p, button, tap, draw, room, clean } = await open(t)
  const detail = p.locator('.au-detail h3')
  const turn = button('Follow instinct')
  const pick = (name) => p.getByRole('button', { name: new RegExp('^Hear ' + name + ' ·') }).tap()
  const held = () => p.evaluate(() => window.attention.name)
  await tap('Inhabit')
  await tap('Next bearing')
  await tap('Next bearing')
  const bearing = await held()
  assert.ok(['Tern', 'Kite'].includes(bearing), String(bearing))
  await tap('Feel instinct')
  assert.equal(await detail.innerText(), bearing)
  await pick('Quill')
  assert.equal(await held(), 'Quill')
  await pick('Kite')
  assert.equal(await held(), 'Kite')
  assert.equal(await detail.innerText(), 'Kite')
  await tap('Inhabit')
  assert.match(await p.locator('body').innerText(), /Kite/i)
  await draw({ end: true })
  await tap('Shape instinct')
  assert.equal(await detail.innerText(), 'Kite')
  assert.equal(await button('Give first turn').getAttribute('aria-pressed'), 'false')
  assert.equal(await turn.isEnabled(), true)
  await tap('Find Kite')
  assert.equal(
    await detail.evaluate((el) => {
      const pos = el.getBoundingClientRect()
      return document.activeElement === el && pos.y >= 0 && pos.bottom <= innerHeight
    }),
    true,
  )
  assert.equal(await button('Give first turn').getAttribute('aria-pressed'), 'false')
  await tap('Give first turn')
  await pick('Tern')
  assert.equal(await detail.innerText(), 'Tern')
  assert.match(await p.locator('.au-plan').innerText(), /Kite has first turn/)
  await draw({ count: 2 })
  assert.match(await p.locator('.au-first').innerText(), /I cannot feel Tern/)
  assert.equal(await button('Find Tern').count(), 0)
  assert.equal(await detail.count(), 0)
  assert.equal(await button('Give first turn').count(), 0)
  assert.equal(await turn.isEnabled(), false)
  const reserve = p.getByRole('slider', { name: 'Keep per hand' })
  await reserve.fill('875')
  assert.equal(await reserve.inputValue(), '875')
  assert.match(await p.locator('.au-plan').innerText(), /875 W held per hand/)
  await tap('Release attention')
  assert.equal(await held(), undefined)
  assert.equal(await turn.isEnabled(), true)
  assert.match(await p.locator('.au-plan').innerText(), /Kite has first turn/)
  await draw({ count: 1 })
  assert.match(await p.locator('.au-first').innerText(), /first turn is out of reach/)
  assert.equal(await turn.isEnabled(), false)
  await tap('Release first turn')
  assert.equal(await turn.isEnabled(), true)
  assert.equal(await reserve.inputValue(), '875')
  await draw({ count: 3, end: false })
  await pick('Tern')
  assert.equal(await button('Rest this hand').isEnabled(), true)
  await draw({ lost: 'Tern' })
  assert.equal(await button('Rest this hand').count(), 0)
  assert.equal(await detail.count(), 0)
  assert.equal(await button('End watch').isEnabled(), true)
  await pick('Quill')
  assert.equal(await detail.innerText(), 'Quill')
  await room('inhabit')
  await p.evaluate(() => {
    Object.assign(window.attention, { id: undefined, hollow: true })
    window.show({ room: 'autonomy', end: true })
  })
  assert.equal(await detail.count(), 0)
  assert.equal(await turn.isEnabled(), false)
  await tap('Release attention')
  assert.equal(await turn.isEnabled(), true)
  await clean()
})
