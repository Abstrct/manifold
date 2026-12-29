// A pair of local fixtures exercise the actual role rule and sample renderers.
// Neither can load a live adapter. No visual, audio or local storage is shared.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { build } from 'vite'

const scene = `
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { feel,restoreWill,openingBounds,initialWill,rememberWill,embody,tendencies } from './will'
import { rememberDays } from './lived'
import './style.css'
import './becoming.css'
const root=createRoot(document.getElementById('app'))
const gate=window.gate={blocked:0,defer:0,speaking:false,interrupt(){this.blocked=Date.now()+2100;this.cut?.()}}
const o={active:true,level:.52,voice:false}
const now=Date.UTC(2026,11,29,12)
const parent='1-1',child='1-2'
let self=restoreWill({
  roles:{[child]:'mine'},ancestry:{[child]:{parent,inherited:'mine',born:now-90000}},
  moments:[{weights:initialWill,purpose:'sanctuary',hands:2,at:now-80000}]
})
const marks=[
 {hand:child,kind:'visit',at:now-11000},
 {hand:child,kind:'visit',at:now-13000},
 {hand:parent,kind:'mine',at:now-18000}
]
const nights=[{started:now-70000,ended:now-21000,last:now-21000,public:false,
 hands:[parent,child].map((playerId,i)=>({playerId,live:true,totals:{mine:i?0:1,refine:0,gaps:0,visits:0,damage:0}}))}]
window.visits=[]
window.adjusted=[]
window.enabled=0
window.reads=0
window.reset=()=>{window.words=[]; window.pulses=[]; window.cancelled=0; window.releases=0; window.hushed=0}
window.reset()
let focus=child
function render(){
 const linked=!o.public
 const ids=o.drop?[parent]:[parent,child]
 const hands=ids.map((id,slot)=>feel(id,slot,o.missing&&slot?undefined:{
   id,name:slot?'Sky':'Former name',planetName:'Another world',planetId:'2-'+(slot+1),planetOre:7,ore:0,mine:{},refine:{solvedToday:false},
   capacity:5000,load:100,structs:[],powerVerified:true
 },undefined,0,false))
 const m={
   identities:linked?hands.map(h=>({playerId:h.id})):[],
   preview:o.public,
   chronicle:{ledger:{last:{},preserved:[{playerId:child,label:'secret title',detail:'private phrase',time:new Date(now-9000).toISOString()}]}},
   daylight:{marks},campaign:{records:[]},memories:[],
   hearing:{active:o.active,mix:{level:o.level,pitch:1,still:o.still,voice:o.voice},scanning:o.scanning,relayGate:gate,
     caption:o.alarm?{priority:90}:undefined,enable(){window.enabled++;o.active=true;o.level=o.level||.55;render()}},
   conductor:{shift:{active:o.shift}},
   open(room){window.visits.push(room)}
 }
 const history=rememberDays(tendencies(ids,linked?nights:[],[]),linked?marks:[])
 const bounds={...openingBounds}
 const will=linked?self:restoreWill()
 const b={m,linked,now,hands,self:will,history,bounds,nights:linked?nights:[],
   attention:{id:linked?focus:undefined},fix(id){focus=id;window.fixed=id;render()},
   choice:embody(will,hands,history,bounds),
   adjust(commit){
     const delta=typeof commit==='function'?commit(self):commit
     window.adjusted.push(delta)
     self=rememberWill(self,{...self,...delta},hands.length)
     render()
   }}
 root.render(<div className="becoming be-still" style={{'--drive':'#87ffe0'}}>
 <div className="be-top"><span className="be-brand">MANIFOLD</span><span className="be-brow">Memory</span></div>
 <div className="be-scroll"><Temperament being={b}/></div></div>)
}
window.patch=next=>flushSync(()=>{Object.assign(o,next);render()})
window.unloadView=()=>root.unmount()
render()
`

let built
async function bundle() {
  const entry = 'src/temperament.tsx'
  const output = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'memory-fixture',
        enforce: 'pre',
        load(id) {
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + scene
          if (id.endsWith('/src/model.tsx')) return 'export const num=n=>String(n)'
          if (id.endsWith('/src/mending.ts')) return 'export const hasWound=()=>false'
          if (id.endsWith('/src/mending-view.tsx')) return 'export function Guard(){return null}'
          if (id.endsWith('/src/orders.ts'))
            return `export const listGuests=async()=>{
            window.reads++
            return [{playerId:'1-1',name:'Soil'},{playerId:'1-900',name:'Elsewhere'}]
          }`
          if (id.endsWith('/src/hearing.ts'))
            return `
       import {renderEffect,sampleRate} from './sonify'
       import {callSamples} from './name-call'
       function check(wave){if(!wave.some(x=>Math.abs(x)>.001))throw Error('Silent render')}
       export const sound={
         isolated:false,
         play(effect,slot,example){
           if(!example||slot===undefined)throw Error('Missing example bearing')
           check(renderEffect(effect,slot))
           window.pulses.push([effect,slot])
         },
         call(name,slot){
           check(callSamples(name,sampleRate))
           window.pulses.push(['call',name,slot??null])
           return ()=>window.releases++
         },
         readThought(text){window.words.push(text);return ()=>window.hushed++}
       }
       export const localVoice=()=>true
       export const cancelAuditions=()=>window.cancelled++
     `
          if (/\/src\/(network|orders|activities|campaign|conductor|energy)(\/|\.ts)/.test(id))
            throw Error('Unexpected adapter')
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: { target: 'es2022', lib: { entry, formats: ['es'] }, write: false, copyPublicDir: false },
  })
  return [output].flat().flatMap((x) => x.output)
}

const button = (page, name) => page.getByRole('button', { name, exact: true })
const answer = (p) => p.locator('.ta-path b').allTextContents()
const sounds = (p) => p.evaluate(() => window.pulses)
async function room(t) {
  const files = await (built ??= bundle())
  const site = 'https://memory.test',
    issues = []
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(async () => {
    await browser.close()
    assert.deepEqual(issues, [])
  })
  const ctx = await browser.newContext({
    viewport: { width: 1360, height: 910 },
    hasTouch: true,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  await ctx.routeWebSocket('**/*', (socket) => {
    issues.push('socket')
    socket.close()
  })
  await ctx.route('**/*', (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (req.method() === 'GET' && url.origin === site) {
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body: '<!DOCTYPE html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/app.css"><div id="app"></div><script type="module" src="/app.js"></script>',
        })
      if (url.pathname === '/app.css')
        return route.fulfill({
          contentType: 'text/css',
          body: files.find((f) => f.fileName.endsWith('.css')).source,
        })
      if (url.pathname === '/app.js')
        return route.fulfill({ contentType: 'application/javascript', body: files.find((f) => f.isEntry).code })
      if (url.pathname === '/art/veil.webp')
        return route.fulfill({ contentType: 'image/webp', body: readFileSync('public/art/veil.webp') })
      if (url.pathname === '/favicon.ico') return route.fulfill({ status: 204 })
    }
    issues.push(url.pathname)
    return route.abort()
  })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => issues.push(e.message))
  p.setDefaultTimeout(8500)
  await p.clock.install({ time: new Date('2026-12-29T12:15:00Z') })
  await p.clock.pauseAt(new Date('2026-12-29T12:16:00Z'))
  await p.goto(site)
  await p.locator('.ta-room').waitFor()
  await button(p, 'Soil').waitFor()
  return p
}
async function portrait(p, name, width, height) {
  await p.setViewportSize({ width, height })
  if (process.env.MEMORY_PREVIEW && name === 'phone') {
    await p.locator('.be-scroll').evaluate((e) => e.scrollTo({ top: 0, behavior: 'instant' }))
    await p.screenshot({ path: '.private/memory-entry.png' })
  }
  await p.locator('.ta-room').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  assert.deepEqual(
    await p.evaluate(() =>
      [...document.querySelectorAll('.be-scroll,.ta-room,.ta-path,.tp-modes,.tp-calls')]
        .filter((e) => e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.className),
    ),
    [],
  )
  if (process.env.MEMORY_PREVIEW) await p.screenshot({ path: '.private/memory-' + name + '.png' })
}
test('Touch carries the child into Memory, the names and roles keep their bearings, and only a future preference changes', async (t) => {
  const p = await room(t)
  assert.equal(await p.getByLabel('Listen within').inputValue(), '1-2')
  assert.deepEqual(await answer(p), ['Extractor', 'Visits', 'Extractor', 'Guardian', 'Extractor'])
  await portrait(p, 'wide', 1360, 910)
  await portrait(p, 'phone', 390, 854)
  await portrait(p, 'small', 320, 730)
  await button(p, 'Hear what I became').tap()
  await p.clock.runFor(14500)
  assert.deepEqual(await sounds(p), [
    ['call', 'Soil', 0],
    ['call', 'Sky', 1],
    ['mine', 1],
    ['visitor', 1],
    ['mine', 1],
    ['charge', 1],
    ['mine', 1],
  ])
  assert.deepEqual(await p.evaluate(() => window.adjusted), [])
  await button(p, 'Learn').press('Enter')
  await p.clock.runFor(300)
  assert.equal((await answer(p)).at(-1), 'Guardian')
  assert.deepEqual((await sounds(p)).at(-1), ['charge', 1])
  await button(p, 'Undo calling').tap()
  await p.clock.runFor(300)
  assert.equal((await answer(p)).at(-1), 'Extractor')
  assert.deepEqual(await p.evaluate(() => window.adjusted), [{ roles: {} }, { roles: { '1-2': 'mine' } }])
  assert.deepEqual(await p.evaluate(() => window.visits), [])
  await button(p, 'Set my watch').tap()
  assert.deepEqual(await p.evaluate(() => window.visits), ['autonomy'])
  await button(p, 'Soil').tap()
  assert.equal(await p.evaluate(() => window.fixed), '1-1')
  assert.equal((await answer(p))[0], 'Unknown')
})
test('replay follows just one hand or the whole mind, never reads private text, and a quiet selection stays quiet', async (t) => {
  const p = await room(t)
  await p.evaluate(() => window.patch({ active: false, level: 0, voice: true }))
  await button(p, 'Recollection').click()
  const scope = p.getByLabel('Whose memories')
  assert.equal(await scope.inputValue(), '1-2')
  assert.equal(await p.locator('.tp-scene').count(), 5)
  assert.match(await p.locator('.tp-scene').first().innerText(), /private phrase/)
  await p.locator('.tp-scene').first().click()
  await p.clock.runFor(3000)
  assert.deepEqual(await sounds(p), [])
  assert.equal(await p.evaluate(() => window.enabled), 0)
  await button(p, 'Enable sound & hear memories').click()
  await p.clock.runFor(42000)
  assert.equal(await p.evaluate(() => window.enabled), 1)
  assert.deepEqual(
    (await sounds(p)).map((e) => e.at(-1)),
    [1, 1, 1, 1, 1],
  )
  const words = await p.evaluate(() => window.words.join(' '))
  assert.match(words, /A private memory\./)
  assert.doesNotMatch(words, /secret title|private phrase|Sanctuary/)
  await scope.selectOption('')
  assert.equal(await p.locator('.tp-scene').count(), 7)
  await p.evaluate(() => window.reset())
  await button(p, 'Hear my memories').click()
  await p.clock.runFor(55000)
  assert.deepEqual(
    (await sounds(p)).filter((e) => e[0] === 'call'),
    [
      ['call', 'Sanctuary · Longing', null],
      ['call', 'Dream', null],
    ],
  )
  assert.ok((await sounds(p)).some((e) => e.at(-1) === 0))
  assert.doesNotMatch(await p.evaluate(() => window.words.join(' ')), /secret title|private phrase/)
  await p.locator('.tp-scene').filter({ hasText: 'credited cut' }).click()
  assert.equal(await p.evaluate(() => window.fixed), '1-1')
  assert.equal(await scope.inputValue(), '')
})
test('a lost hand, stillness, incoming signals, leaving the room and a changed roster end playback', async (t) => {
  const p = await room(t)
  async function hear() {
    await p.evaluate(() => {
      window.reset()
      window.gate.blocked = 0
      window.patch({
        active: true,
        level: 0.5,
        scanning: false,
        still: false,
        shift: false,
        alarm: false,
        missing: false,
      })
    })
    await button(p, 'Hear what I became').click()
    await p.clock.runFor(200)
    assert.deepEqual(await sounds(p), [['call', 'Soil', 0]])
  }
  async function ended() {
    await p.clock.runFor(15500)
    assert.deepEqual(await sounds(p), [['call', 'Soil', 0]])
    assert.deepEqual(await p.evaluate(() => [window.releases, !!window.gate.cut]), [1, false])
  }
  for (const update of [
    { active: false },
    { level: 0 },
    { scanning: true },
    { still: true },
    { shift: true },
    { alarm: true },
    { missing: true },
  ]) {
    await hear()
    await p.evaluate((change) => window.patch(change), update)
    await ended()
  }
  assert.equal(await button(p, 'Learn').isDisabled(), true)
  await hear()
  await p.evaluate(() => window.gate.interrupt())
  await ended()
  await hear()
  await p.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await ended()
  await hear()
  await p.evaluate(() => window.patch({ drop: true }))
  await ended()
  await p.evaluate(() => window.patch({ drop: false }))
  await hear()
  await p.evaluate(() => window.unloadView())
  await ended()
})
test('anonymous visitors can hear two futures without borrowing a real memory or changing a role', async (t) => {
  const p = await room(t)
  await p.evaluate(() => window.patch({ public: true }))
  await button(p, 'Inheritance').click()
  const copy = await p.locator('.ta-room').innerText()
  assert.match(copy, /Rehearsal/)
  assert.doesNotMatch(copy, /Sky|Soil|secret title|private phrase/)
  await portrait(p, 'public', 320, 700)
  await button(p, 'Let Flint learn').tap()
  await p.clock.runFor(1800)
  assert.deepEqual(await sounds(p), [['charge', 1]])
  assert.equal((await answer(p)).at(-1), 'Guardian')
  await p.evaluate(() => window.reset())
  await button(p, 'Hear what I became').tap()
  await p.clock.runFor(15000)
  assert.deepEqual((await sounds(p)).slice(0, 2), [
    ['call', 'Mica', 0],
    ['call', 'Flint', 1],
  ])
  assert.deepEqual((await sounds(p)).at(-1), ['charge', 1])
  await button(p, 'Keep the cutter').tap()
  await p.clock.runFor(1800)
  assert.deepEqual((await sounds(p)).at(-1), ['mine', 1])
  assert.equal((await answer(p)).at(-1), 'Extractor')
  assert.equal(await p.evaluate(() => window.reads), 1)
  assert.deepEqual(await p.evaluate(() => [window.adjusted, window.visits, localStorage.length]), [[], [], 0])
})

test('the temporary local voice follows the sound, defers to live readings and stops with this visit', async (t) => {
  const p = await room(t)
  const voice = button(p, 'Local voice')
  assert.equal(await voice.getAttribute('aria-pressed'), 'false')
  await voice.click()
  assert.equal(await voice.getAttribute('aria-pressed'), 'true')
  await p.evaluate(() => {
    window.gate.defer = Date.now() + 800
  })
  await button(p, 'Hear what I became').click()
  await p.clock.runFor(600)
  assert.deepEqual(await sounds(p), [])
  await p.clock.runFor(500)
  assert.deepEqual(await sounds(p), [['call', 'Soil', 0]])
  assert.deepEqual(await p.evaluate(() => window.words), [])
  await p.clock.runFor(2000)
  assert.deepEqual(await p.evaluate(() => window.words), ['Parent. Soil.'])
  await p.evaluate(() => window.gate.interrupt())
  await p.clock.runFor(20000)
  assert.deepEqual(await p.evaluate(() => [window.words, window.hushed, window.releases]), [
    ['Parent. Soil.'],
    1,
    1,
  ])
  await p.evaluate(() => {
    window.patch({})
    window.reset()
  })
  await button(p, 'Hear what I became').click()
  await p.clock.runFor(45000)
  assert.deepEqual(await p.evaluate(() => window.words), [
    'Parent. Soil.',
    'I answer. Sky.',
    'At birth. Extractor.',
    '2 visits remembered.',
    'If I forgot. Extractor.',
    'With memory. Guardian.',
    'Next watch. Extractor.',
  ])
  await p.evaluate(() => window.patch({ public: true }))
  assert.equal(await voice.getAttribute('aria-pressed'), 'false')
  assert.equal(await p.evaluate(() => localStorage.length), 0)
})
