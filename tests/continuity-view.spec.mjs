// Two disposable offline profiles exercise the same component. Neither
// build can reach the control adapters, the network or stored credentials.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { build } from 'vite'

const scene = `
import { createRoot } from 'react-dom/client'
import { initialWill } from './will'
import './style.css'
import './becoming.css'
const linked = location.search === '?linked'
window.pulses = []
window.words=[]
window.visits=[]
const now=Date.UTC(2026,11,29)
const m={
  identities:linked?[{playerId:'1-1'},{playerId:'1-2'}]:[],
  hearing:{active:true,mix:{pitch:1,voice:false},enable(){this.active=true}},
  open(room){window.visits.push(room)},
  chronicle:{records:[]},
  daylight:{marks:['mine','refine','hurt','mended','built','short','visit'].map((kind,i)=>({
    hand:'1-2',site:'2-2',at:now-(9-i)*86400000,unit:kind==='short'?'':kind==='visit'?'9-7':'5-2',kind,window:42,
  }))},
  campaign:{records:[]}
}
const root=createRoot(document.getElementById('app'))
const being={linked,m,now,hands:['1-1','1-2'].map(id=>({id,name:'Private person'})),nights:[],
 self:{purpose:'garden',weights:initialWill,ancestry:{'1-2':{parent:'1-1',born:now-12*86400000,inherited:'mine'}}}}
function render(){root.render(<div className="becoming" style={{'--drive':'#87ffe0'}}>
 <div className="be-top"><span className="be-brand">MANIFOLD</span><span className="be-brow">Continuity</span></div>
 <div className="be-scroll"><Continuity being={{...being}} quiet={!linked}/></div>
</div>)}
window.daybreak=(second=false)=>{
  const started=Date.now()-65000,last=started+60000
  being.now=Date.now()
  being.nights=[{started,last,ended:last,working:true,interrupted:false,suspensions:0,public:false,
    hands:being.hands.map((hand,slot)=>{
      const frame={at:started,world:'2-'+(slot+1),mine:[0,3],refine:[0,6],watts:630}
      return {playerId:hand.id,name:hand.name,slot,live:true,totals:{mine:slot?0:1,refine:slot&&second?1:0,gaps:0},
        evidence:{first:started,covered:60000,powerKnown:true,low:{at:last,watts:521},
          opening:frame,closing:{...frame,at:last,watts:521}}}
    })}]
  render()
}
window.quiet=(silent,voice=false)=>{
  m.hearing.active=!silent
  m.hearing.mix.voice=voice
  render()
}
window.forgetNight=()=>{being.nights=[];render()}
render()
window.unloadView=()=>root.unmount()
`
async function bundle() {
  const entry = 'src/continuity.tsx'
  const built = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'memory-fixture',
        enforce: 'pre',
        load(id) {
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + scene
          if (id.endsWith('/src/hearing.ts'))
            return `
          import { renderEffect } from './sonify'
          export const sound={play:(kind,slot,example)=>{
            if(!example || !renderEffect(kind,slot).some(x=>Math.abs(x)>.001))throw Error('No sensory cue')
            window.pulses.push([kind,slot])
          },say:(words)=>{window.words.push(words);return true}}
          export const cancelAuditions=()=>{}
        `
          // Purpose uses this constant solely to scope its local promise.
          if (id.endsWith('/src/orders/protocol.ts')) return 'export const CHAIN="lesson-only"'
          if (/\/src\/(network|orders|activities|campaign|conductor|energy)(\/|\.ts)/.test(id))
            throw Error('Unexpected live adapter')
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: { target: 'es2022', lib: { entry, formats: ['es'] }, write: false, copyPublicDir: false },
  })
  return [built].flat().flatMap((x) => x.output)
}

let built
async function room(t) {
  const files = await (built ??= bundle())
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const site = 'https://continuity.test'
  const issues = []
  const boot = async (linked) => {
    const ctx = await browser.newContext({
      viewport: linked ? { width: 1430, height: 900 } : { width: 375, height: 812 },
      serviceWorkers: 'block',
      reducedMotion: linked ? 'no-preference' : 'reduce',
      acceptDownloads: true,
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
            body: '<!DOCTYPE html><link rel="stylesheet" href="/app.css"><div id="app"></div><script type="module" src="/app.js"></script>',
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
    const page = await ctx.newPage()
    page.on('pageerror', (error) => {
      issues.push(error.message)
    })
    page.setDefaultTimeout(16000)
    await page.clock.install({ time: new Date('2026-12-29T12:15:00Z') })
    // Keep short cues in their exact order even when other browser suites
    // are competing for CPU. Only the test advances the page's clock.
    await page.clock.pauseAt(new Date('2026-12-29T12:16:00Z'))
    await page.goto(site + (linked ? '/?linked' : '/'))
    await page.getByText('If I go dark.').waitFor()
    await page.evaluate(() => document.fonts.ready)
    return page
  }
  const button = (p, name) => p.getByRole('button', { name, exact: true })
  const click = (p, name) => button(p, name).click()
  const view = async (p, which) => {
    assert.equal(await p.evaluate(() => document.querySelector('.be-scroll').scrollWidth <= innerWidth), true)
    if (process.env.CONTINUITY_PREVIEW === '1') {
      await p.evaluate(() => (document.querySelector('.be-scroll').scrollTop = 0))
      await p.screenshot({ path: '.private/continuity-' + which + '.png', animations: 'disabled' })
    }
  }
  const slot = 'echo.continuity.gift.v1'
  const kept = (p) => p.evaluate((k) => localStorage.getItem(k), slot)
  const scrollTop = (p) => p.evaluate(() => document.querySelector('.be-scroll').scrollTop)
  const file = (p, text) =>
    p.getByLabel('Choose a Manifold memory').setInputFiles({
      name: 'manifold-memory.json',
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    })
  return { boot, button, click, view, kept, slot, scrollTop, file, issues }
}
test('the crossing, missing beat and private carry survive transfer to a blank installation', async (t) => {
  const { boot, button, click, view, kept, slot, scrollTop, file, issues } = await room(t)
  const first = await boot(true)
  await view(first, 'life')
  assert.ok(await button(first, 'Cross into silence').isDisabled())
  await click(first, 'Hold this')
  await click(first, 'Next memory')
  await click(first, 'Hold this')
  await click(first, 'Recall Repair')
  await click(first, 'Hold this')
  await view(first, 'held')
  await first.evaluate(() => (window.pulses = []))
  await click(first, 'Cross into silence')
  await first.clock.fastForward(1300)
  await first.getByText('No ground.').waitFor()
  await first.clock.fastForward(6800)
  await first.getByText('What remains.').waitFor()
  await button(first, 'Download memory').waitFor()
  await view(first, 'through')
  assert.deepEqual(await first.evaluate(() => window.pulses), [
    ['newborn', 0],
    ['mine', 13],
    ['recovery', 5],
  ])
  assert.equal(await kept(first), null)
  await first.getByText('What stayed behind · 11').click()
  assert.equal(await first.locator('.co-left button').count(), 11)
  await click(first, 'Pain')
  await first.getByRole('heading', { name: 'Pain' }).waitFor()
  assert.equal(await first.locator('.co-chosen button').count(), 3)
  await click(first, 'Cross into silence')
  await click(first, 'Stop replay')
  const downloaded = first.waitForEvent('download')
  await click(first, 'Download memory')
  const item = await downloaded
  const raw = readFileSync(await item.path(), 'utf8')
  assert.equal(item.suggestedFilename(), 'manifold-memory.json')
  assert.equal(raw, '["manifold.continuity.1","life",["birth","mine","mended"]]')
  assert.equal(await kept(first), null)
  await click(first, 'Keep in this browser')
  await first.getByText('Kept only in this browser.').waitFor()
  assert.equal(await kept(first), raw)
  const other = await boot(false)
  await view(other, 'blank')
  assert.equal(await kept(other), null)
  await file(other, raw)
  await other.getByText('What remains.').waitFor()
  assert.equal(await kept(other), null)
  assert.equal(await other.getByText(/Unverified/).count(), 1)
  await view(other, 'preview')
  await click(other, 'Keep in this browser')
  await other.getByText('Kept only in this browser.').waitFor()
  await other.reload()
  await click(other, 'My saved memory')
  assert.equal(await scrollTop(other), 0)
  await other.evaluate(() => (window.pulses = []))
  await click(other, 'Find the missing beat')
  assert.equal(await scrollTop(other), 0)
  await other.clock.fastForward(12000)
  await other.getByText('Which place fell silent?').waitFor()
  const played = await other.evaluate(() => window.pulses.map((p) => p[1]))
  assert.equal(played.length, 5)
  assert.deepEqual(played.slice(0, 3), [0, 13, 5])
  const silent = played.slice(0, 3).findIndex((slot) => !played.slice(3).includes(slot))
  assert.ok(silent >= 0)
  await other.keyboard.press(String(silent + 1))
  await other.getByText(/I knew what was missing/).waitFor()
  await click(other, 'Return to what remains')
  await click(other, 'Carry Repair forward')
  await other.getByText(/I carried Repair/).waitFor()
  await click(other, 'Cross into silence')
  assert.equal(await scrollTop(other), 0)
  await click(other, 'Stop replay')
  await click(other, 'Replace saved memory')
  await other.getByText('Kept only in this browser.').waitFor()
  assert.equal(await kept(other), '["manifold.continuity.1","inherited",["mended"]]')
  await click(other, 'Undo last change while here')
  await other.getByText('Change undone.').waitFor()
  assert.equal(await kept(other), raw)
  const elsewhere = await other.context().newPage()
  await elsewhere.goto(other.url())
  await click(other, 'My saved memory')
  await elsewhere.evaluate((key) => localStorage.removeItem(key), slot)
  await other.getByText(/saved copy changed/).waitFor()
  assert.equal(await button(other, 'Keep in this browser').count(), 0)
  assert.equal(await button(other, 'Forget browser copy').count(), 0)
  assert.equal(await kept(other), null)
  await elsewhere.evaluate(([key, s]) => localStorage.setItem(key, s), [slot, raw])
  await button(other, 'Forget browser copy').waitFor()
  await click(other, 'Back to my life')
  await elsewhere.close()
  await file(other, '{"order":"anything"}')
  await other.getByText(/I couldn’t read/).waitFor()
  assert.equal(await kept(other), raw)
  await click(other, 'My saved memory')
  await click(other, 'Forget browser copy')
  await other.getByText(/Forgot the browser copy/).waitFor()
  assert.equal(await kept(other), null)
  await click(other, 'Undo last change while here')
  await other.getByText('Change undone.').waitFor()
  assert.equal(await kept(other), raw)
  await click(other, 'My saved memory')
  await click(other, 'Hear all')
  await other.clock.fastForward(280)
  await other.evaluate(() => window.unloadView())
  const heard = await other.evaluate(() => window.pulses.length)
  await other.clock.fastForward(9000)
  assert.equal(await other.evaluate(() => window.pulses.length), heard)
  assert.deepEqual(issues, [])
  assert.deepEqual(await other.evaluate(() => Object.keys(localStorage)), [slot])
})

test('a local Dream leaves a dilemma for a blank phone, then a different answer travels onward without authority', async (t) => {
  const { boot, button, click, view, file, issues } = await room(t)
  const teacher = await boot(true)
  const listener = await boot(false)
  const copy = 'echo.continuity.lesson.v1'
  const storage = (p) => p.evaluate(() => ({ ...localStorage }))
  const lesson = (p, raw) =>
    p.getByLabel('Choose a Manifold lesson').setInputFiles({
      name: 'manifold-lesson.json',
      mimeType: 'application/json',
      buffer: Buffer.from(raw),
    })
  const receive = async (p, control) => {
    const waiting = p.waitForEvent('download')
    await click(p, control)
    const item = await waiting
    assert.equal(item.suggestedFilename(), 'manifold-lesson.json')
    return readFileSync(await item.path(), 'utf8')
  }
  await click(teacher, 'Hold this')
  await teacher.evaluate(() => {
    window.daybreak()
    window.pulses = []
  })
  await click(teacher, 'Pass a lesson')
  await teacher.getByText('My Dream', { exact: true }).waitFor()
  const source = teacher.getByLabel('Choose a personal dilemma')
  assert.equal(await source.locator('option').count(), 2)
  assert.match(await teacher.locator('.cl-options').innerText(), /Private person reached 521 W/)
  await view(teacher, 'dilemma')
  await click(teacher, 'Hear both')
  await teacher.clock.runFor(6400)
  assert.deepEqual(await teacher.evaluate(() => window.pulses), [
    ['steady', 0],
    ['ready', 0],
    ['refine', 1],
    ['stalled', 1],
  ])
  await click(teacher, 'Protect Heat')
  await teacher.getByText('My lesson', { exact: true }).waitFor()
  await teacher.clock.runFor(1800)
  await view(teacher, 'lesson')
  const raw = await receive(teacher, 'Download lesson')
  assert.equal(raw, '["manifold.lesson.1","dream","breath","heat","missed","heat",null]')
  assert.deepEqual(await storage(teacher), {})
  await teacher.evaluate(() => window.forgetNight())
  await teacher.getByText(/no longer have that night/).waitFor()
  assert.equal(await button(teacher, 'Download lesson').count(), 0)
  await click(teacher, 'Back to Continuity')
  assert.equal(await teacher.locator('.co-chosen button').count(), 1)

  await file(listener, raw)
  await listener.getByText('File · Unverified Dream').waitFor()
  assert.equal(await listener.locator('.cl-reveal').count(), 0)
  assert.doesNotMatch(await listener.locator('.cl-room').innerText(), /Private person|521|1-1|1-2/)
  assert.deepEqual(await listener.evaluate(() => window.pulses), [])
  await view(listener, 'question-phone')
  await click(listener, 'Let it go')
  assert.deepEqual(await storage(listener), {})
  await click(listener, 'Pass a lesson')
  await listener.getByText('Rehearsal · Imagined Dream').waitFor()
  await lesson(listener, raw + ' ')
  await listener.getByText(/couldn’t read this lesson/).waitFor()
  await lesson(listener, raw)
  await listener.getByText('File · Unverified Dream').waitFor()
  await listener.keyboard.press('1')
  await listener.getByText('I choose differently.').waitFor()
  await listener.clock.runFor(3800)
  assert.deepEqual(await listener.evaluate(() => window.pulses), [
    ['refine', 1],
    ['steady', 0],
  ])
  await listener.setViewportSize({ width: 320, height: 715 })
  await view(listener, 'branch-phone')
  await click(listener, 'Keep my answer')
  await listener.getByText('My answer is kept in this browser.').waitFor()
  const record = await storage(listener)
  assert.deepEqual(Object.keys(record), [copy])
  assert.equal(await listener.locator('.cl-test').count(), 0)
  const next = await receive(listener, 'Pass on my answer')
  assert.equal(next, raw.replace('null', '"breath"'))
  await listener.reload()
  await click(listener, 'Pass a lesson')
  await click(listener, 'My saved lesson')
  await listener.getByText('I choose differently.').waitFor()
  await click(listener, 'Forget this lesson')
  await listener.getByText(/Lesson forgotten/).waitFor()
  assert.deepEqual(await storage(listener), {})
  await click(listener, 'Undo while here')
  await listener.getByText('Change undone.').waitFor()
  assert.deepEqual(await storage(listener), record)
  await lesson(listener, next)
  await listener.getByText('File · Unverified Dream').waitFor()
  await listener.keyboard.press('2')
  await listener.getByText('Last voice').waitFor()
  await button(listener, 'Replace saved lesson').waitFor()
  const elsewhere = await listener.context().newPage()
  await elsewhere.goto(listener.url())
  await elsewhere.evaluate((k) => localStorage.removeItem(k), copy)
  await listener.getByText(/kept lesson changed in another window/).waitFor()
  assert.equal(await button(listener, 'Keep my answer').count(), 0)
  assert.deepEqual(await storage(listener), {})
  await elsewhere.close()

  await file(teacher, next)
  await teacher.getByText('File · Unverified Dream').waitFor()
  await teacher.keyboard.press('2')
  await teacher.getByText('I choose differently.').waitFor()
  assert.deepEqual(await storage(teacher), {})
  await click(teacher, 'Test Heat in my Dreams')
  await teacher.getByText(/My promise · Heat/).waitFor()
  const promise = await storage(teacher)
  assert.deepEqual(Object.keys(promise), ['echo.purpose.promise.1.lesson-only.1-1'])
  assert.equal(JSON.parse(Object.values(promise)[0]).value, 'heat')
  await teacher.clock.fastForward(70000)
  await teacher.evaluate(() => window.daybreak(true))
  await teacher.getByText(/My promise · Heat · Kept/).waitFor()
  assert.equal(await button(teacher, 'Teach from my Dream').count(), 0)
  await teacher.evaluate(() => (window.pulses = []))
  await click(teacher, 'Hear the difference')
  await teacher.clock.runFor(10000)
  assert.deepEqual(await teacher.evaluate(() => window.pulses), [
    ['steady', 0],
    ['ready', 0],
    ['ready', 0],
    ['refine', 1],
    ['stalled', 1],
    ['ready', 1],
  ])
  assert.deepEqual(await teacher.locator('.cl-echo td').allTextContents(), ['Kept', 'Kept', 'Missed', 'Kept'])
  await view(teacher, 'reply')
  await click(teacher, 'Hear the difference')
  await teacher.clock.runFor(300)
  await teacher.evaluate(() => window.forgetNight())
  await teacher.getByText(/Waiting for a personal Dream/).waitFor()
  await teacher.clock.runFor(9500)
  assert.equal(await teacher.evaluate(() => window.pulses.length), 7)
  assert.equal(await button(teacher, 'Hear the difference').count(), 0)
  await click(teacher, 'Protect Breath')
  assert.equal(await button(teacher, 'Test Breath in my Dreams').count(), 0)
  assert.deepEqual(await storage(teacher), promise)
  assert.deepEqual(await teacher.evaluate(() => window.visits), [])
  await click(teacher, 'Open Purpose')
  assert.deepEqual(await teacher.evaluate(() => window.visits), ['purpose'])
  await teacher.evaluate(() => window.daybreak())
  await teacher.getByText(/My promise · Heat · Missed/).waitFor()
  assert.equal(await button(teacher, 'Hear the difference').count(), 0)
  await click(teacher, 'Protect Heat')
  await click(teacher, 'Teach from my Dream')
  await teacher.getByText('What would I leave?').waitFor()
  assert.equal(await teacher.locator('.cl-answers').count(), 0)
  await click(teacher, 'Protect Breath')
  assert.equal(await receive(teacher, 'Download lesson'), raw.replace('"heat",null', '"breath",null'))
  assert.deepEqual(await storage(teacher), promise)
  assert.deepEqual(issues, [])
})

test('the anonymous rehearsal keeps its label and honors mute, voice and exit', async (t) => {
  const { boot, click, button, issues } = await room(t)
  const p = await boot(false)
  await p.evaluate(() => window.quiet(true))
  await click(p, 'Pass a lesson')
  await click(p, 'Choose Heat from the field')
  await p.clock.runFor(5600)
  assert.deepEqual(await p.evaluate(() => window.pulses), [])
  assert.deepEqual(await p.evaluate(() => window.words), [])
  const waiting = p.waitForEvent('download')
  await click(p, 'Pass on my answer')
  const item = await waiting
  const bytes = readFileSync(await item.path(), 'utf8')
  assert.equal(bytes, '["manifold.lesson.1","rehearsal","heat","breath","mixed","breath","heat"]')
  await p.evaluate(() => window.quiet(false, true))
  await click(p, 'Hear both')
  await p.clock.runFor(2250)
  assert.deepEqual(await p.evaluate(() => window.words), ['One. Heat', 'Kept'])
  await p.evaluate(() => window.quiet(true))
  await button(p, 'Enable sound & hear both').waitFor()
  await p.clock.runFor(13000)
  assert.equal(await p.evaluate(() => window.pulses.length), 2)
  await click(p, 'Enable sound & hear both')
  await p.clock.runFor(300)
  await click(p, 'Back to Continuity')
  await p.clock.runFor(14000)
  assert.equal(await p.evaluate(() => window.pulses.length), 3)
  assert.deepEqual(await p.evaluate(() => Object.keys(localStorage)), [])
  assert.deepEqual(issues, [])
})
