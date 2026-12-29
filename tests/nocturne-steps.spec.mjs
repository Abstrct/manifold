import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'

// A local press, including two separate credits at the same second. All
// profiles and observations are invented. No order, audio or speech device.
const app = `
import {createRoot} from 'react-dom/client'
import './style.css'
const started=1000000, last=started+8*3600000
const hands=Array.from({length:33},(_,slot)=>({
 slot,playerId:'1-'+(slot+1),live:true,load:75,capacity:600,state:'mine',
 name:slot===0?'Wren':slot===1?'Rain':'North '+slot,
}))
const moments=Array.from({length:450},(_,i)=>({
 slot:i%33,at:started+i*63000,kind:'power',state:'mine'
}))
for(let i=0;i<14;i++){
 const state=i%2?'refine':'mine'
 moments.push({slot:i,at:started+(i+1)*5000,kind:'start',state})
 if(i<12)moments.push({slot:i,at:started+Math.max(1,i)*2100000,kind:state,state:'credit'})
}
moments.sort((a,b)=>a.at-b.at)
const log={hands,moments,started,last,ended:last,discarded:0,interrupted:false,public:location.search.includes('public')}
function Player(){
 const [album,open]=useState()
 const [muted,setMute]=useState(false)
 return album ? <RecordPlayer album={album} quiet={true} muted={muted}
   toggle={()=>setMute(!muted)} enable={()=>{}} back={()=>open()} pitch={1}/> :
   <Press log={log} open={open} disabled={false}/>
}
createRoot(document.getElementById('app')).render(<Player/>)
`

const hearing = `
import {renderEffect} from './sonify'
window.heard=[]
window.words=[]
export const localVoice=()=>location.search.includes('silent')?undefined:{localService:true}
export const sound={
 stop(){},dream(){},
 recollect(kind,slot){
   const samples=renderEffect(kind,slot)
   if(!samples.some(x=>x)||!samples.every(Number.isFinite))throw Error('Silent tool')
   window.heard.push([kind,slot])
 },
 dreamRecall(slot){window.heard.push(['routine',slot])},
 nameMemory(text,end){
   if(!localVoice())throw Error('No local voice')
   window.words.push(text)
   if(window.hold)window.finishVoice=end
   else queueMicrotask(end)
   return true
 }
}
`

async function room(t) {
  const entry = 'src/nocturne-view.tsx'
  const output = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'isolated-nocturne',
        enforce: 'pre',
        load(id) {
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + app
          if (id.endsWith('/src/hearing.ts')) return hearing
          if (/\/src\/(network|orders|campaign)(\/|\.ts)/.test(id)) throw Error('Unexpected network module')
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: { lib: { entry, formats: ['es'] }, target: 'es2022', write: false, copyPublicDir: false },
  })
  const files = [output].flat().flatMap((item) => item.output)
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  const errors = []
  t.after(async () => {
    await browser.close()
    assert.deepEqual(errors, [])
  })
  const p = await browser.newPage({
    serviceWorkers: 'block',
    viewport: { width: 320, height: 660 },
    reducedMotion: 'reduce',
    hasTouch: true,
  })
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(7000)
  const site = 'https://record.test'
  await p.routeWebSocket('**/*', (s) => {
    errors.push('socket')
    s.close()
  })
  await p.route('**/*', (r) => {
    const url = new URL(r.request().url())
    if (url.origin === site && r.request().method() === 'GET') {
      if (url.pathname === '/')
        return r.fulfill({
          contentType: 'text/html',
          body: '<!DOCTYPE html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/all.css"><div id="app"></div><script type="module" src="/app.js"></script>',
        })
      if (url.pathname === '/all.css')
        return r.fulfill({ contentType: 'text/css', body: files.find((f) => f.fileName.endsWith('.css')).source })
      if (url.pathname === '/app.js')
        return r.fulfill({ contentType: 'application/javascript', body: files.find((f) => f.isEntry).code })
      if (url.pathname === '/mark.svg')
        return r.fulfill({ contentType: 'image/svg+xml', body: readFileSync('public/mark.svg') })
      if (url.pathname === '/favicon.ico') return r.fulfill({ status: 204 })
    }
    errors.push(url.pathname)
    return r.abort()
  })
  await p.clock.install({ time: new Date('2026-01-01T12:00:00Z') })
  await p.clock.pauseAt(new Date('2026-01-01T12:01:00Z'))
  await p.goto(site)
  return p
}

test('the turntable isolates twelve answers over 450 shifts, speaks by choice and keeps local names private', async (t) => {
  const p = await room(t)
  const button = (name) => p.getByRole('button', { name, exact: true })
  const heard = () => p.evaluate(() => window.heard)
  const words = () => p.evaluate(() => window.words)
  const step = (n) =>
    p
      .locator('.nc-spoken')
      .filter({ hasText: 'Step ' + n + ' of 12' })
      .waitFor({ state: 'attached' })
  const fits = async () =>
    assert.ok(
      await p.evaluate(() =>
        [...document.querySelectorAll('.nc article, .nc-options, .nc button, .nc select')].every((el) => {
          const r = el.getBoundingClientRect()
          return r.left >= -1 && r.right <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
        }),
      ),
    )
  await button('Press this night').tap()
  await button('Hear 12 steps').waitFor()
  assert.deepEqual(await heard(), [])
  await fits()
  await p.keyboard.press('e')
  await step(1)
  await fits()
  if (process.env.NOCTURNE_PREVIEW)
    await p.screenshot({ path: process.env.NOCTURNE_PREVIEW + '/steps.png', fullPage: true })
  assert.equal(await p.getByLabel('Trace credited steps').getAttribute('max'), '11')
  assert.match(await p.locator('.nc-time').innerText(), /Wren · Left · 1 tap/)
  assert.equal(await button('Speak names').getAttribute('aria-pressed'), 'false')
  const expected = []
  for (let i = 0; i < 12; i++) {
    await step(i + 1)
    const key = i % 2 ? 'refine' : 'mine'
    expected.push([key, i])
    await p.clock.runFor(1400)
    expected.push([key + 'd', i])
    await p.clock.runFor(1800)
  }
  await button('Play again').waitFor()
  assert.deepEqual(await heard(), expected)
  assert.deepEqual(await words(), [])
  await p.evaluate(() => (window.hold = true))
  await p.keyboard.press('n')
  assert.equal(await button('Speak names').getAttribute('aria-pressed'), 'true')
  await button('Play again').tap()
  await step(1)
  assert.deepEqual(await words(), ['Wren.'])
  await p.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await button('Continue').waitFor()
  await p.evaluate(() => {
    window.finishVoice()
    window.hold = false
  })
  await p.clock.runFor(5000)
  assert.deepEqual(await heard(), expected)
  await button('Continue').tap()
  await button('Next step').tap()
  await step(2)
  assert.equal((await words()).at(-1), 'Rain.')
  await p.keyboard.press('m')
  await p.locator('[aria-label="Sound"][aria-pressed=false]').waitFor()
  const muted = await heard()
  await p.clock.runFor(5000)
  assert.deepEqual(await heard(), muted)
  const [picture] = await Promise.all([p.waitForEvent('download'), button('Save playable picture').tap()])
  const file = readFileSync(await picture.path(), 'utf8')
  assert.doesNotMatch(file, /Wren|Rain|North|1-33/)
  await p.keyboard.press('Escape')
  await p.getByLabel('Choose a Nocturne').setInputFiles({
    name: 'night.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(file.replace('</svg>', '<title>Unknown sender</title></svg>')),
  })
  await button('Sound').tap()
  await button('Hear 12 steps').tap()
  await step(1)
  await button('Speak hand numbers').tap()
  assert.equal((await words()).at(-1), 'Hand 1.')
  await fits()
  await button('All changes').tap()
  assert.ok(Number(await p.getByLabel('Trace the night').getAttribute('max')) > 12)
  await p.getByLabel('Choose a bearing').selectOption('1')
  await button('Hear 1 step').tap()
  assert.match(await p.locator('.nc-time').innerText(), /Hand 2/)
  await p.keyboard.press('Space')
  await button('Continue').waitFor()
  const paused = await heard()
  await p.clock.runFor(4000)
  assert.deepEqual(await heard(), paused)
  await p.getByLabel('Choose a bearing').selectOption('32')
  assert.equal(await p.locator('.nc-steps').count(), 0)
  assert.doesNotMatch(await p.locator('.nc').innerText(), /Unknown sender|Wren|Rain|North/)
  await p.setViewportSize({ width: 1300, height: 840 })
  await p.goto('https://record.test/?public&silent')
  await button('Press this night').tap()
  await button('Hear 12 steps').tap()
  await step(1)
  assert.equal(await p.locator('.nc-options button[aria-pressed]').count(), 0)
  assert.match(await p.locator('.nc-time').innerText(), /Hand 1/)
  assert.deepEqual(await heard(), [['mine', 0]])
  await fits()
  if (process.env.NOCTURNE_PREVIEW)
    await p.screenshot({ path: process.env.NOCTURNE_PREVIEW + '/steps-wide.png', fullPage: true })
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await button('Continue').waitFor()
  await p.clock.runFor(4000)
  assert.deepEqual(await heard(), [['mine', 0]])
  await p.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await button('Continue').tap()
  assert.deepEqual(await heard(), [
    ['mine', 0],
    ['mine', 0],
  ])
  await p.keyboard.press('Escape')
  await p.clock.runFor(6000)
  assert.deepEqual(await heard(), [
    ['mine', 0],
    ['mine', 0],
  ])
  assert.equal(await p.evaluate(() => localStorage.length), 0)
})
