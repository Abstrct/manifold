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
const now=Date.UTC(2026,11,29)
const m={
  identities:linked?[{playerId:'1-1'},{playerId:'1-2'}]:[],
  hearing:{active:true,mix:{pitch:1},enable(){this.active=true}},
  chronicle:{records:[]},
  daylight:{marks:['mine','refine','hurt','mended','built','short','visit'].map((kind,i)=>({
    hand:'1-2',site:'2-2',at:now-(9-i)*86400000,unit:kind==='short'?'':kind==='visit'?'9-7':'5-2',kind,window:42,
  }))},
  campaign:{records:[]}
}
const root=createRoot(document.getElementById('app'))
const being={linked,m,now,hands:['1-1','1-2'].map(id=>({id,name:'Private person'})),nights:[],
 self:{purpose:'garden',weights:initialWill,ancestry:{'1-2':{parent:'1-1',born:now-12*86400000,inherited:'mine'}}}}
root.render(<div className="becoming" style={{'--drive':'#87ffe0'}}>
 <div className="be-top"><span className="be-brand">MANIFOLD</span><span className="be-brow">Continuity</span></div>
 <div className="be-scroll"><Continuity being={being} quiet={!linked}/></div>
</div>)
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
          }}
          export const cancelAuditions=()=>{}
        `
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

test('the crossing, missing beat and private carry survive transfer to a blank installation', async (t) => {
  const files = await bundle()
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
  await elsewhere.goto(site)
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
