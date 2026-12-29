// A linked watch on invented samples. The real state machine, room, player
// and comparisons run here. All network routes are intercepted and audio is
// measured in a disconnected sink inside an isolated browser profile.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'

const origin = 'https://guild-memory.test'
const entry = 'src/undertone.tsx'
const fixture = `
import {createRoot} from 'react-dom/client'
import './style.css'
import './becoming.css'
const root=createRoot(document.getElementById('app'))
const o=window.o={n:0,height:500}
window.reads=[]
window.sink=[]
window.denied=0
const reject=()=>{window.denied++;throw Error('Unexpected move')}
const gate={speaking:false}
window.show=(patch={})=>{
  Object.assign(o,patch)
  const id='1-123'
  const guildId=o.move?'0-1':'0-5'
  const body={id,guildId,observedAt:Date.now(),mine:{online:false},refine:{online:false},structs:[]}
  const identity={playerId:id,guildId,address:'test-device-'+(o.changed?'B':'A'),wallet:'guest'}
  const hearing={active:true,enable:reject,mix:{level:.7,pitch:1,width:1,mono:!!o.mono,still:!!o.still},relayGate:gate,scanning:!!o.scan}
  const m={hearing,identities:[identity],own:true,preview:!!o.preview,issue:reject,refresh:reject,notify:reject,open:reject,
     state:{chainId:'trial',player:body,bodies:{[id]:body},bodyStatus:{[id]:'live'}}}
  const being={linked:!o.preview,m,hands:[{name:'Thorn',id,body}],now:Date.now()}
  root.render(<div className="becoming be-still" style={{'--drive':'#8aebcb'}}>
    <div className="be-top">Manifold</div>
    <div className="be-scroll"><Undertone being={being} quiet/></div>
  </div>)
}
window.show()
`
const mocks = {
  'orders/protocol.ts': "export const CHAIN='trial'",
  'carried-ear.tsx': 'export function useCalmEar(){}',
  'undertone-read.ts': `
    export async function observe(rule,signal){
      const o=window.o
      const at=Date.now(),height=o.height
      window.reads.push({at,hand:rule.hand,guild:rule.guild})
      const row=(player,kind='MINE',i=player)=>({player:'1-'+player,kind,object:'5-'+i,start:'150',secret:'never keep'})
      const pages=[
        [row(601),row(602,'BUILD'),row(603),row(604,'REFINE'),row(123),row(607)],
        [row(603,'BUILD'),row(602),row(602,'MINE',16802),row(605),row(606,'REFINE'),row(123),row(607)],
        [row(602),row(604),row(605),row(608,'REFINE')],
        Array.from({length:100},(_,i)=>row(600+(i%55),['BUILD','MINE','REFINE','RAID'][i%4],2000+i)),
        []
      ]
      const jobs=pages[o.n]
      const page={at,height,jobs,partial:jobs.length===100,waiting:0}
      return {at,power:{at,load:300,capacity:1200},guild:!o.missing&&rule.hand?page:undefined}
    }
  `,
  'hearing.ts': `
    const ctx={state:'running',
      createBuffer:(channels,n,rate)=>{
        const data=Array.from({length:channels},()=>new Float32Array(n))
        return {channels,data,getChannelData:i=>data[i]}
      },
      createBufferSource:()=>({playbackRate:{},connect(p){return p},disconnect(){},
        start(){
          const b=this.buffer
          const energy=x=>x.reduce((a,v)=>a+v*v,0)
          this.row={at:Date.now(),channels:b.channels,rx:b.data.map(x=>[energy(x.slice(0,x.length/2)),energy(x.slice(x.length/2))]),stopped:false}
          window.sink.push(this.row)
        },
        stop(){this.row.stopped=true}
      }),
      createStereoPanner:()=>({pan:{},connect(){},disconnect(){}})}
    export const sound={ctx,outer:{}}
  `,
}
async function bundle() {
  const files = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'isolated-kin',
        enforce: 'pre',
        load(id) {
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + fixture
          for (const [key, body] of Object.entries(mocks)) if (id.endsWith('/src/' + key)) return body
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      target: 'es2022',
      write: false,
      lib: { entry, formats: ['es'] },
      copyPublicDir: false,
      outDir: '.private/undertone-kin/stage',
    },
  })
  return [files].flat().flatMap((f) => f.output)
}

test('keep, return and compare across visits with stereo, silence, changing source and complete erasure', async (t) => {
  const assets = await bundle()
  const page = assets.find((a) => a.isEntry),
    css = assets.find((a) => a.fileName.endsWith('.css'))
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  t.after(() => browser.close())
  const ctx = await browser.newContext({
    hasTouch: true,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    timezoneId: 'UTC',
    locale: 'en-US',
    viewport: { width: 390, height: 820 },
  })
  const errors = []
  await ctx.routeWebSocket('**/*', (s) => {
    errors.push('socket')
    s.close()
  })
  await ctx.route('**/*', (route) => {
    const req = route.request(),
      u = new URL(req.url())
    if (req.method() === 'GET' && u.origin === origin && !req.postData() && !req.headers().authorization) {
      if (u.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body:
            '<!doctype html><link rel="stylesheet" href="/' +
            css.fileName +
            '"><div id="app"></div><script type="module" src="/' +
            page.fileName +
            '"></script>',
        })
      const file = assets.find((a) => '/' + a.fileName === u.pathname)
      if (file)
        return route.fulfill({
          contentType: file.isEntry ? 'application/javascript' : 'text/css',
          body: file.code ?? file.source,
        })
      if (u.pathname === '/art/veil.webp') return route.fulfill({ status: 204 })
    }
    errors.push('Unexpected ' + u.pathname)
    return route.abort()
  })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  t.after(() => assert.deepEqual(errors, []))
  p.setDefaultTimeout(6000)
  await p.clock.install({ time: new Date('2026-12-29T06:00:00Z') })
  await p.clock.pauseAt(new Date('2026-12-29T06:00:10Z'))
  const tick = (ms) => p.clock.runFor(ms)
  const role = (name) => p.getByRole('button', { name, exact: true })
  const tap = (name) => role(name).tap()
  const names = async (regex) => p.getByText(regex).first().waitFor()
  const fold = p.getByRole('button', { name: /Guild memory/ })
  const panel = p.locator('.uk-memory')
  const open = async () => {
    await fold.waitFor()
    if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.tap()
  }
  const show = (opts) => p.evaluate((o) => window.show(o), opts)
  const calls = () => p.evaluate(() => window.reads.length)
  const sink = () => p.evaluate(() => window.sink)
  const saved = () =>
    p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('echo.guild-memory.')))
  const fits = async (label) => {
    await tick(80)
    const issues = await p.evaluate(async () => {
      await document.fonts.ready
      const panel = document.querySelector('.uk-memory')
      const scroll = document.querySelector('.be-scroll')
      scroll.scrollTop =
        scroll.scrollTop + panel.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 7
      return [panel, ...panel.querySelectorAll('button,select,div,svg')].flatMap((el) => {
        const r = el.getBoundingClientRect()
        return r.width &&
          (r.left < 0 ||
            r.right > window.innerWidth + 0.5 ||
            (el.tagName !== 'SELECT' && el.scrollWidth > el.clientWidth + 2))
          ? [el.className + ' ' + r.left + ' ' + r.right + ' ' + el.scrollWidth + '/' + el.clientWidth]
          : []
      })
    })
    assert.deepEqual(issues, [], label)
    assert.doesNotMatch(await panel.innerHTML(), /1-601|1-602|1-123|5-16802|never keep|test-device|[a-f0-9]{32}/)
    if (process.env.KIN_ART) await p.screenshot({ path: '.private/undertone-kin/' + label + '.png' })
  }
  await p.goto(origin)
  await role('Watch silently').waitFor()
  assert.deepEqual(await saved(), [])
  assert.equal(await panel.count(), 0)
  await p.evaluate(() => localStorage.setItem('echo.voices.1-123.0-5.muted', '["1-607"]'))
  await show({})
  await tap('Watch silently')
  await open()
  await names(/I can keep 4 voices/)
  await fits('first390')
  assert.deepEqual(await saved(), [])
  await tap('Keep this reading')
  await names('Reading kept on this device.')
  const [record] = await saved()
  assert.equal(JSON.parse(record[1]).pages[0].voices.length, 4)
  assert.doesNotMatch(record.join(''), /test-device|1-123|0-5|1-60[1-7]|5-16802|Thorn|never keep/)
  assert.equal(await role('Keep this reading').count(), 0)
  await show({ n: 1, height: 501 })
  await tick(20100)
  assert.equal(await calls(), 2)
  assert.deepEqual(await saved(), [record])
  assert.equal(await p.locator('.uk-echo').count(), 0)
  assert.deepEqual(await sink(), [])
  await tap('End watch')
  await tick(100)
  await p.reload()
  await names(/Last kept/)
  await show({ changed: true })
  await fold.waitFor({ state: 'hidden' })
  await show({ changed: false, move: true })
  await fold.waitFor({ state: 'hidden' })
  await show({ move: false, preview: true })
  await fold.waitFor({ state: 'hidden' })
  await show({ preview: false, n: 1, height: 500 })
  await open()
  await tap('Watch silently')
  await names(/newer reading to compare/)
  assert.equal(await p.locator('.uk-echo').count(), 0)
  await tap('End watch')
  await tick(995)
  await show({ height: 502, missing: true })
  await tap('Watch silently')
  await names(/Power alone/)
  assert.equal(await p.locator('.uk-echo').count(), 0)
  await tap('End watch')
  await tick(1000)
  await show({ missing: false })
  await tap('Watch silently')
  await open()
  await tap('Again 2')
  await fits('again390')
  const first = await p.locator('.uk-person span').innerText()
  await tap('Next voice')
  assert.notEqual(await p.locator('.uk-person span').innerText(), first)
  await tap('Previous voice')
  assert.equal(await p.locator('.uk-person span').innerText(), first)
  await tap('Unheard 2')
  await names('Unheard on this page')
  await tap('Trace then and now')
  await tick(3100)
  assert.equal(await p.locator('.uk-echo').getAttribute('data-phase'), 'now')
  await tap('Stop echo')
  assert.deepEqual(await sink(), [])
  await tap('Now only 2')
  await fits('new390')
  await tap('All')
  await p.locator('.uk-weave').scrollIntoViewIfNeeded()
  const target = await p
    .locator('.uk-weave g[stroke="#aeedf5"] path')
    .first()
    .evaluate((path) => {
      const point = path.getPointAtLength(path.getTotalLength() * 0.03).matrixTransform(path.getScreenCTM())
      return { x: point.x, y: point.y }
    })
  await p.touchscreen.tap(target.x, target.y)
  await p.locator('.uk-weave .uk-focus').waitFor()
  assert.equal(await role('Again 2').getAttribute('aria-pressed'), 'true')
  await tap('All')
  await tap('Keep this reading')
  await names('Reading kept on this device.')
  await tap('End watch')
  await tick(800)
  await show({ n: 2, height: 503 })
  await tap('Listen for 5 min')
  await open()
  await tick(150)
  await p.setViewportSize({ width: 320, height: 568 })
  await p.getByRole('combobox', { name: 'Earlier reading' }).selectOption({ index: 0 })
  await tap('Again 2')
  await fits('again320')
  await tap('Hear then and now')
  await tick(280)
  const initial = await sink()
  const stereo = initial.at(-1)
  assert.equal(stereo.channels, 2)
  assert.ok(stereo.rx[0][0] > 4 * stereo.rx[1][0] && stereo.rx[1][1] > 4 * stereo.rx[0][1])
  assert.ok(initial.slice(0, -1).every((row) => row.stopped))
  await tick(1800)
  assert.equal((await sink()).length, initial.length)
  await show({ scan: true })
  await tick(120)
  await role('Hear then and now').waitFor()
  assert.equal((await sink()).at(-1).stopped, true)
  await show({ scan: false, mono: true })
  await tap('Unheard 2')
  await tap('Hear then and now')
  await tick(160)
  const mono = (await sink()).at(-1)
  assert.equal(mono.channels, 2)
  assert.deepEqual(mono.rx[0], mono.rx[1])
  await tap('Stop echo')
  await p.getByText('Guild memory · then and now').waitFor({ state: 'hidden' })
  await tick(160)
  assert.equal((await sink()).at(-1).channels, 1)
  await tap('All')
  await tap('Hear then and now')
  await tick(4200)
  await role('Hear then and now').waitFor()
  await p.getByText('Guild memory · then and now').waitFor({ state: 'hidden' })
  await tick(160)
  assert.equal((await sink()).at(-1).channels, 1)
  await tap('Hear then and now')
  await tick(100)
  await p.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await role('Listen for 5 min').waitFor()
  assert.equal((await sink()).at(-1).stopped, true)
  assert.equal(await p.locator('.uk-echo').count(), 0)
  assert.equal(await calls(), 4)
  await show({ height: 504, n: 3 })
  await tick(1000)
  await tap('Watch silently')
  await open()
  await p.setViewportSize({ width: 1440, height: 930 })
  await fits('many1440')
  await tap('Keep this reading')
  await names('Reading kept on this device.')
  await tap('End watch')
  await tick(1000)
  await show({ height: 505, n: 3 })
  await tap('Watch silently')
  await open()
  await tap('Again 54')
  await p.getByRole('combobox', { name: 'Follow a local voice' }).selectOption({ index: 49 })
  const carried = await p.locator('.uk-person span').innerText()
  await fits('familiar1440')
  await p.setViewportSize({ width: 320, height: 650 })
  await fits('familiar320')
  const prior = await saved()
  await show({ height: 506, n: 4 })
  await tick(20100)
  await role('Unheard 54').waitFor()
  assert.equal(await role('Unheard 54').getAttribute('aria-pressed'), 'true')
  assert.equal(await p.locator('.uk-person span').innerText(), carried)
  assert.deepEqual(await saved(), prior)
  assert.equal(await calls(), 7)
  // A different local controller of the same public hand does not inherit
  // an open comparison, a previous watch, or access to its saved pages.
  await show({ changed: true })
  await role('Listen for 5 min').waitFor()
  assert.equal(await panel.count(), 0)
  assert.deepEqual(await saved(), prior)
  await show({ changed: false })
  await open()
  await role('Forget these visits').focus()
  await p.keyboard.press('Enter')
  await names('Forgotten on this device.')
  assert.deepEqual(await saved(), [])
  assert.equal(await p.evaluate(() => window.denied), 0)
})
