// Build the real room with a mutable chorus of invented hands and a cue
// recorder. No real profiles, workers, sound output or external traffic.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'

const fixture = `
import {createRoot} from 'react-dom/client'
import './style.css'
import './becoming.css'
window.heard=[]
window.said=[]
window.roles={}
window.back=0
const root=createRoot(document.getElementById('app'))
const clear=CanvasRenderingContext2D.prototype.clearRect
CanvasRenderingContext2D.prototype.clearRect=function(...args) {
  if(this.canvas.matches('.vs-reef canvas:first-child'))window.back++
  return clear.apply(this,args)
}
// Keep the test clock short. Verify ordered calls, not audio timing.
const later=window.setTimeout.bind(window)
window.setTimeout=(fn,n,...args)=>later(fn,n===960||n===1180?90:n,...args)
let options={}
function render(patch={}) {
  options={...options,...patch}
  const {missing=false,visitor=false,moved=false,other=false,active=false,voice=true,swapped=false}=options
  const hands=Array.from({length:options.count||33},(_,slot)=>{
    const id=slot===1&&swapped?'1-99':'1-'+(slot+1)
    const substationId=slot===1&&moved?'4-9':slot<2?'4-1':'4-'+slot
    return {id,slot,name:slot===0?'Ash':slot===1?(swapped?'Cinder':'Tern'):'Hand '+(slot+1),
      task:slot===0?'Mining ore':slot===1?'Refining ore':undefined,free:700,
      body:slot===0&&missing?undefined:{
        id,substationId,structs:[],visitor:slot===1&&visitor?'9-99':undefined
      }}
  })
  const identities=hands.map((h)=>({playerId:h.id}))
  if(other)identities.reverse()
  const m={identities,own:true,preview:false,
    hearing:{active,mix:{voice,pitch:1},enable:()=>render({active:true})}}
  const b={m,hands,linked:true,self:{roles:window.roles},adjust(delta){
    const next=delta({roles:window.roles})
    if(Object.keys(next).join()!=='roles')throw Error('Unexpected change')
    window.roles=next.roles
    render()
  }}
  root.render(<div className="becoming">
    <div className="be-top"></div><div className="be-scroll"><Vast being={b} quiet/></div>
  </div>)
}
window.change=render
render()
`
async function site() {
  const entry = 'src/vast.tsx'
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'constellation',
        enforce: 'pre',
        load(id) {
          if (id.endsWith('/src/hearing.ts'))
            return 'export const sound={play:(kind,slot,example,volume)=>window.heard.push({kind,slot,example,volume}), stop:()=>{},say:text=>window.said.push(text),attend:slots=>window.attended=slots}'
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + fixture
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      lib: { entry, formats: ['es'] },
      target: 'es2022',
      outDir: '.private/vast-constellation-view',
      write: false,
      copyPublicDir: false,
    },
  })
  return [result].flat().flatMap((r) => r.output)
}

test('a constellation holds through regrouping, silence and reload and directs only future callings', async (t) => {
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
    hasTouch: true,
    viewport: { width: 320, height: 736 },
  })
  const errors = [],
    origin = 'https://vast-constellation.test'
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
  p.setDefaultTimeout(15000)
  p.on('pageerror', (e) => errors.push(e.message))
  const button = (name) => p.getByRole('button', { name, exact: true })

  const group = p.getByLabel('Focus group', { exact: true })
  const solo = p.getByLabel('Focus hand', { exact: true })
  const by = p.getByLabel('Group by', { exact: true })
  const change = (patch) => p.evaluate((patch) => window.change(patch), patch)
  const saved = () =>
    p.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith('echo.constellation.'))
        .map((k) => JSON.parse(localStorage.getItem(k))),
    )
  const fit = async () =>
    assert.ok(await p.locator('.vs-room').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  const roles = () => p.evaluate(() => window.roles)
  const heard = () => p.evaluate(() => window.heard.map((c) => [c.kind, c.slot]))
  const reset = () =>
    p.evaluate(() => {
      window.heard = []
      window.said = []
    })
  const panel = p.getByRole('region', { name: 'My constellation' })
  await p.goto(origin)
  await button('Constellation').tap()
  await fit()
  assert.equal(await button('Keep selection').isDisabled(), true)
  assert.match(await panel.innerText(), /smaller group/)
  await by.selectOption('supply')
  await group.selectOption('supply/4-1')
  await button('Keep 2 hands').tap()
  await button('Hear then and now').waitFor()
  await button('Bring together').tap()
  await fit()
  assert.equal((await saved())[0].stars.length, 2)
  const key = await p.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith('echo.constellation.')))
  assert.ok(!JSON.stringify(await saved()).includes('Tern'))
  await by.selectOption('work')
  assert.equal(await group.inputValue(), 'constellation')
  assert.equal(await solo.locator('option').count(), 3)
  await change({ moved: true })
  await panel.getByText('Supply changed').waitFor()
  assert.equal(await solo.locator('option').count(), 3)
  await by.selectOption('bearing')
  await button('Next hand').tap()
  assert.equal(await solo.inputValue(), '0')
  const base = await p.evaluate(() => window.back)
  await button('Previous hand').tap()
  assert.equal(await solo.inputValue(), '1')
  await p.keyboard.press('ArrowRight')
  assert.equal(await solo.inputValue(), '0')
  await p.keyboard.press('c')
  await button('Whole field').waitFor()
  assert.equal(await p.evaluate(() => window.back), base)
  assert.deepEqual(await heard(), [])
  await p.reload()
  await button('Constellation · 2').waitFor()
  await p.keyboard.press('c')
  await change({ missing: true, moved: true, visitor: true })
  await button('Find strain · 2').waitFor()
  await panel.locator('[data-dark=true]').waitFor()
  await p.waitForFunction(() => window.attended?.join() === '1')
  await fit()
  await button('Calling').tap()
  await p.getByText(/1 of 2 would change/).waitFor()
  await button('Set for 1 hand').tap()
  await button('No changes').waitFor()
  assert.deepEqual(await roles(), { '1-2': 'mine' })
  await button('Undo').tap()
  await button('Set for 1 hand').waitFor()
  assert.deepEqual(await roles(), {})
  await button('Calling').tap()
  await reset()
  await button('Hear then and now').tap()
  await p.waitForFunction(() => window.heard.length >= 6)
  await button('Hear then and now').waitFor()
  assert.deepEqual(await heard(), [
    ['bearing', 0],
    ['mine', 0],
    ['refine', 1],
    ['bearing', 1],
    ['lost', 0],
    ['visitor', 1],
  ])
  assert.deepEqual(await p.evaluate(() => window.said), ['Then.', 'Now.'])
  assert.ok(await p.evaluate(() => window.heard[1].volume < window.heard[4].volume))
  await p.setViewportSize({ width: 1360, height: 830 })
  await fit()
  await by.selectOption('supply')
  await group.selectOption('supply/4-2')
  await reset()
  await button('Compare here').click()
  await p.waitForFunction(() => window.heard.length >= 5)
  await button('Compare here').waitFor()
  assert.deepEqual(await heard(), [
    ['bearing', 0],
    ['lost', 0],
    ['visitor', 1],
    ['bearing', 1],
    ['steady', 2],
  ])
  assert.deepEqual(await p.evaluate(() => window.said), ['Held.', 'Here.'])
  await p.keyboard.press('p')
  await button('Constellation · 3').waitFor()
  await p.keyboard.press('c')
  await button('Refresh memory').click()
  await panel.getByText(/Refreshed 2 hands/).waitFor()
  assert.deepEqual(
    (await saved())[0].stars.sort((a, b) => a.slot - b.slot).map((s) => s.condition),
    ['active', 'visitor', 'calm'],
  )
  await reset()
  await p.keyboard.press('v')
  await p.waitForFunction(() => window.heard.length >= 1)
  await change({ active: false })
  await button('Hear then and now').waitFor()
  const count = (await heard()).length
  await p.waitForTimeout(225)
  assert.equal((await heard()).length, count)
  await change({ swapped: true })
  await panel.getByText('Outside this field').waitFor()
  await button('Calling').click()
  await p.getByText(/1 of 3 would change/).waitFor()
  await button('Set for 1 hand').click()
  await button('No changes').waitFor()
  assert.deepEqual(await roles(), { '1-3': 'mine' })
  await button('Imagine 128').click()
  assert.equal(await button('Calling').count(), 0)
  assert.equal(await panel.count(), 0)
  await p.keyboard.press('p')
  assert.equal((await saved())[0].stars.length, 3)
  await button('Return to current hands').click()
  await change({ other: true })
  await button('Constellation').waitFor()
  await button('Constellation').click()
  assert.equal(await panel.locator('li').count(), 0)
  await change({ other: false })
  await button('Constellation · 3').click()
  await button('Clear constellation').click()
  await panel.getByText(/Constellation released/).waitFor()
  assert.deepEqual(await roles(), { '1-3': 'mine' })
  assert.deepEqual(await saved(), [])
  await solo.selectOption('1')
  await button('Calling').click()
  await button('Set for 1 hand').waitFor()
  await change({ swapped: false })
  await button('No changes').waitFor()
  assert.equal(await solo.inputValue(), 'absent')
  await change({ count: 130 })
  await solo.selectOption('129')
  await p.getByText(/1 outside the first 128/).waitFor()
  assert.equal(await button('No changes').isDisabled(), true)
  await p.evaluate((key) => {
    localStorage.setItem(key, '{')
    window.dispatchEvent(new StorageEvent('storage', { key }))
  }, key)
  await panel.getByText(/can’t read these places/).waitFor()
  await button('Clear constellation').click()
  await panel.getByText(/Constellation released/).waitFor()
  assert.deepEqual(await saved(), [])
  assert.deepEqual(await roles(), { '1-3': 'mine' })
  assert.deepEqual(errors, [])
})
