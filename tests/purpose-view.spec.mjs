import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'
import { room } from './public-room.mjs'

// A disposable, synthetic profile. Real recorder and controls, with no
// worker, signer or transport. Clock changes only when inserting a Dream.
const fixture = `
import {createRoot} from 'react-dom/client'
import * as recorder from './dream-log'
import {PurposeReturn as ReturnCue} from './purpose-promise'
import {body,dream} from '../tests/purpose-fixture.mjs'
import './style.css'
import './becoming.css'
const root=createRoot(document.getElementById('app'))
const base=Date.UTC(2026,9,1,3,36)
let clock=+(sessionStorage.clock||base)
Date.now=()=>clock
window.heard=[]
window.said=[]
window.fades=0
window.destinations=[]
const later=setTimeout.bind(window)
window.setTimeout=(fn,ms,...args)=>later(fn,(ms>=3900&&ms<=7800)||ms===1440?135:ms,...args)
const previous=dream(recorder,base-86400000,[{mine:true},{refine:true},{}])
let archive=sessionStorage.saved?JSON.parse(sessionStorage.saved):[previous]
window.insert=(kind)=>{
  const cases={
    kept:[{mine:true},{refine:true,low:520},{}],
    mixed:[{mine:true},{refine:true,low:255},{}],
    missed:[{mine:true,low:310},{},{}],
    gap:[{mine:true},{gap:true},{}],
    quiet:[{},{},{}],
  }
  archive=[dream(recorder,clock+900000,cases[kind],{working:kind!=='mixed'}),...archive]
  clock+=910000
  sessionStorage.clock=clock
  sessionStorage.saved=JSON.stringify(archive)
  render()
}
let options={}
function render(patch={}){
  options={...options,...patch}
  const {other=false,forgotten=false,active=false,hide=false}=options
  const bodies=[0,1,2].map(i=>body(i,clock-1000))
  const identities=bodies.map(p=>({playerId:p.id}))
  if(other)identities.reverse()
  const conductor={active:false,options:{reserve:25},rows:bodies.map((p,i)=>({id:p.id,p,phase:'ready',fresh:true,eligible:i===1?'refine':'mine'}))}
  const m={identities,own:true,preview:false,conductor,daylight:{marks:[{hand:'1-1',at:clock-3000,kind:'mine'}]},
    open:(r)=>window.destinations.push([r]),direct:(id,r)=>window.destinations.push([id,r]),
    hearing:{active,mix:{voice:true,pitch:1},enable:()=>render({active:true})}}
  const hands=bodies.map((p,slot)=>({id:p.id,slot,name:p.name,status:'awake',body:p}))
  const b={m,linked:true,self:{purpose:'sanctuary'},adjust(){throw Error('Unexpected change in purpose')},
    hands,now:clock,nights:forgotten?[]:archive,vital:{total:3},choice:{drive:'Endure',plan:{reserve:500,workers:2,patrols:0}}}
  root.render(<div className="becoming" style={{'--drive':'#9acbff'}}>
    <div className="be-top">{options.showReturn&&<output id="return"><ReturnCue being={b}/></output>}</div>
    <div className="be-scroll">{!hide&&<PurposeRoom being={b} quiet/>}</div>
  </div>)
}
window.change=render
render()
`
async function site() {
  const entry = 'src/purpose.tsx'
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'promise',
        enforce: 'pre',
        load(id) {
          if (id.endsWith('/src/hearing.ts'))
            return 'export const cancelAuditions=()=>window.fades++;export const sound={play:(kind,slot,example,volume)=>window.heard.push({kind,slot,example,volume}), say:text=>{window.said.push(text);return true}}'
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + fixture
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      lib: { entry, formats: ['es'] },
      target: 'es2022',
      outDir: '.private/purpose-choice-view',
      write: false,
      copyPublicDir: false,
    },
  })
  return [result].flat().flatMap((r) => r.output)
}

test('a personal promise looks forward, opens a real review, survives reload and keeps evidence tied to its source', async (t) => {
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
    origin = 'https://purpose-choice.test'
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

  const page = p.locator('.be-scroll')
  const fit = async () => assert.ok(await page.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  const panel = p.getByRole('region', { name: 'A promise across Dreams' })
  const change = (patch) => p.evaluate((patch) => window.change(patch), patch)
  const insert = (kind) => p.evaluate((kind) => window.insert(kind), kind)
  const memory = () =>
    p.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith('echo.purpose.promise.'))
        .map((k) => JSON.parse(localStorage.getItem(k))),
    )
  // Desire remounts its label when the player returns to it.
  const returnCue = async () => {
    await change({ showReturn: true })
    const node = p.locator('#return')
    await node.waitFor({ state: 'attached' })
    const label = await node.textContent()
    await change({ showReturn: false })
    await node.waitFor({ state: 'detached' })
    return label
  }
  await p.goto(origin)
  await button('Make a promise').tap()
  await fit()
  await panel.getByText(/Rehearsal · earlier personal Dreams/).waitFor()
  await button('Dream 1 · Kept').waitFor()
  assert.deepEqual(await memory(), [])
  assert.equal(await returnCue(), '')
  await button('Keep this promise').tap()
  await panel.getByText(/No completed personal Dream/).waitFor()
  assert.equal(await button('Dream 1 · Waiting').isDisabled(), true)
  const [oath] = await memory()
  assert.deepEqual(oath, { v: 1, owner: '1-1', value: 'breath', since: Date.UTC(2026, 9, 1, 3, 36) })
  await panel.getByText(/25 W per hand/).waitFor()
  await button('Review Chorus reserve').tap()
  await button('Open Dream').tap()
  assert.deepEqual(await p.evaluate(() => window.destinations), [['chorus'], ['dream']])
  await insert('kept')
  await button('Dream 1 · Kept').waitFor()
  await insert('mixed')
  await button('Dream 2 · Divided').waitFor()
  await insert('missed')
  await button('Dream 3 · Missed').waitFor()
  assert.match(await returnCue(), /Breath · Missed/)
  await fit()
  await p.reload()
  await button('Breath · Last Dream missed').tap()
  await button('Dream 2 · Divided').tap()
  await panel.getByText(/Listening only/).waitFor()
  await panel.getByText(/255 W/).first().waitFor()
  await panel.locator('summary').tap()
  await fit()
  assert.equal(await panel.locator('li').count(), 3)
  await p.setViewportSize({ width: 1360, height: 825 })
  await fit()
  await button('Hear my promise').click()
  await p.waitForFunction(() => window.heard.length >= 3)
  await button('Hear my promise').waitFor()
  assert.deepEqual(await p.evaluate(() => window.heard.map((v) => [v.kind, v.slot, v.example])), [
    ['ready', 1, true],
    ['work', 1, true],
    ['stalled', 0, true],
  ])
  assert.deepEqual(await p.evaluate(() => window.said), [
    'Dream 1. Kept. Kite. 520 watts spare.',
    'Dream 2. Divided. Kite. 255 watts spare.',
    'Dream 3. Missed. Aster. 310 watts spare.',
  ])
  await button('Hear my promise').click()
  await p.waitForFunction(() => window.heard.length > 3)
  await change({ active: false })
  await button('Hear my promise').waitFor()
  const count = await p.evaluate(() => window.heard.length)
  await p.waitForTimeout(280)
  assert.equal(await p.evaluate(() => window.heard.length), count)
  await button('Would I have kept Heat in Dream 2?').click()
  assert.equal(await button('Dream 2 · Kept').getAttribute('aria-pressed'), 'true')
  await button('Replace promise').waitFor()
  assert.deepEqual(await memory(), [oath])
  assert.match(await returnCue(), /Breath · Missed/)
  await button('Review Kite’s duties').click()
  assert.deepEqual(await p.evaluate(() => window.destinations.at(-1)), ['1-2', 'energy'])
  await button('Back to Breath').click()
  await button('Company').click()
  await button('Replace promise').click()
  await button('Dream 1 · Waiting').waitFor()
  assert.deepEqual(
    (await memory()).map((v) => v.value),
    ['together'],
  )
  assert.equal(await returnCue(), '')
  await insert('gap')
  await button('Dream 1 · Unclear').waitFor()
  await insert('quiet')
  await button('Dream 2 · Untested').waitFor()
  await change({ forgotten: true })
  await button('Dream 1 · Waiting').waitFor()
  assert.equal(await returnCue(), '')
  await change({ other: true, forgotten: false })
  await button('Make a promise').waitFor()
  assert.equal(await panel.count(), 0)
  await change({ other: false })
  await button('Company · Last Dream untested').click()
  await p.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('echo.purpose.promise.'))
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), value: 'heat' }))
  })
  await button('Release promise').click()
  await panel.getByText(/changed elsewhere/).waitFor()
  assert.equal((await memory())[0].value, 'heat')
  await button('Release promise').click()
  await panel.getByText(/Promise released/).waitFor()
  assert.deepEqual(await memory(), [])
  assert.equal(await p.evaluate(() => localStorage.getItem('echo.will.v1.1-1')), null)
  assert.deepEqual(errors, [])
})

test('a visitor rehearses a real tradeoff without saving a promise, then mutes the audible comparison', async (t) => {
  const { p, errors } = await room(t)
  const button = (name) => p.getByRole('button', { name, exact: true })
  const panel = p.getByRole('region', { name: 'A promise across Dreams' })
  await p
    .getByRole('navigation', { name: 'Becoming' })
    .getByRole('button', { name: 'Purpose', exact: true })
    .click()
  await button('Rehearse a promise').tap()
  await panel.getByText(/three invented Dreams/).waitFor()
  await button('Breath').tap()
  await button('Dream 2 · Divided').tap()
  await button('Rest the refinery').tap()
  await button('Dream 2 · Kept').waitFor()
  await button('Heat').tap()
  await button('Dream 2 · Missed').waitFor()
  await button('Let Dusk refine').tap()
  await button('Dream 2 · Kept').waitFor()
  await button('Dream 3 · Missed').tap()
  await button('Leave the seam alone').tap()
  await button('Dream 3 · Untested').waitFor()
  await button('Begin my own life').waitFor()
  assert.equal(await button('Keep this promise').count(), 0)
  assert.ok(await p.locator('.be-scroll').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await button('Hear the rehearsal').tap()
  await p.waitForFunction(() => window.played > 0 && window.taps.length > 0)
  await button('Stop listening').waitFor()
  await p.keyboard.press('m')
  await button('Hear the rehearsal').waitFor()
  assert.equal(
    await p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('echo.purpose.promise.'))),
    false,
  )
  await button('Back to portrait').tap()
  await panel.waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
})
