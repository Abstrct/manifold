// The actual navigation shell, Inhabit field and Undertone watch. Both the
// existing hand feed and the guild reads are replaced with invented data.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'
import { firstGuildWorld } from './first-guild-fixture.mjs'

const host = 'https://at-home.test'
const fixture = `
import { createRoot } from 'react-dom/client'
import { MindContext } from './model'
import './style.css'
import './inheritance.css'
${firstGuildWorld.toString()}
const root = createRoot(document.getElementById('app'))
window.reads=[]
window.pan=[]
window.denied=0
window.stops=0
const deny=()=>{window.denied++;throw Error('No external actions')}
const o=window.options={room:'inhabit',now:Date.UTC(2026,11,29,12),height:250}
Date.now=()=>o.now
const relayGate={}
window.show=(options={})=>{
  Object.assign(o,options)
  const b=window.being=firstGuildWorld(o),m=b.m
  if(o.lost)m.identities=m.identities.slice(0,1)
  if(o.move){ m.identities[1].guildId=m.state.bodies['1-2'].guildId='0-5' }
  if(o.stale)m.state.bodyStatus['1-2']='stale'
  if(o.rename)b.hands[1].name='An exceptionally long and ornate name'
  m.open=(room)=>window.show({room})
  m.issue=m.refresh=m.stopAll=m.notify=deny
  m.hearing={mix:{level:.5,still:false,captions:true,pitch:1,width:1},active:!!o.audio,scanning:false,relayGate,history:[],
    caption:o.alert?{name:'An arrival',priority:84,detail:'Someone enters orbit.',slot:0}:null,enable:deny,scan:deny}
  b.look=(sense)=>window.show({sense})
  b.fix=(focus)=>window.show({focus})
  b.attention.sense=o.sense||'whole'
  root.render(<MindContext.Provider value={m}>
    <Becoming room={o.room} quiet message="" toggleSound={deny}/>
  </MindContext.Provider>)
}
window.next=options=>window.show({now:o.now+10000,height:o.height+3,...options})
window.show()
`

const mocks = {
  'orders/protocol.ts': "export const CHAIN='trial'",
  'network.ts': "export const LCD='never.invalid'",
  'being.ts': 'export const useBeing=()=>window.being',
  'invitation.ts': 'export const useInvitation=()=>({})',
  'carried-birth.tsx':
    'export function useCarriedBirth(){return window.options.carry?<aside className="in-thread" data-sight="true">One birth · ≤ 4 min · Withdraw</aside>:null}',
  'carried-ear.tsx': 'export function CarriedEar({children}){return children} export function useCalmEar(){}',
  'dream-door.tsx':
    "import {Moon} from 'lucide-react'; export default function Door(){return <button aria-label='Dreaming'><Moon size={17}/></button>}",
  'first-reach.tsx': 'export function useFirstReach(){}',
  'next-hand.ts': 'export function openingFor(){}',
  'named-hand.ts': 'export const useNameCall=()=>({})',
  'inside-ear.ts': 'export class InsideEar{ stop(){} update(){} feel(){} }',
  'hearing.ts': `
    const ctx={state:'running',
      createBuffer:(channels,n)=>({getChannelData:()=>new Float32Array(n)}),
      createBufferSource:()=>({playbackRate:{},connect(p){this.p=p;return p},start(){window.pan.push(this.p.pan.value)},stop(){},disconnect(){}}),
      createStereoPanner:()=>({pan:{},connect(){},disconnect(){}})}
    export const localVoice=()=>false,sound={ctx,outer:{},play(){throw Error("audio")},releaseReach(){},inhabit(){},drift(){}}
  `,
  'reach-model.ts': 'export const liveHands=()=>[]',
  'desire-organ.tsx': 'export function DesireOrgan(){return null}',
  'purpose.tsx': 'export default function Purpose(){return null} export function PurposeReturn(){return null}',
  'will.ts':
    "export const tones={Consume:'#ffc586'},chooseDrive=null,initialWill=null,intent=null,motives=null,promise=null,purposes=null",
  'undertone-read.ts': `
    export async function observe(rule,signal){
      window.reads.push([rule.hand,rule.guild])
      signal.addEventListener('abort',()=>window.stops++)
      const at=Date.now(), kind=window.options.kind==='refine'?'REFINE':'MINE'
      const local={player:'1-2',kind,object:kind==='MINE'?'5-114':'5-115',start:'230'}
      const jobs=[{player:'1-1',object:'5-111',kind,start:'235'},
        {player:'1-12',object:'5-121',kind,start:'242'},{player:'1-12',object:'5-122',kind,start:'243'},
        {player:'1-19',object:'5-191',kind,start:'240'}, {player:'1-27',object:'5-192',kind:'BUILD',start:'240'}]
      const read=jobs=>({jobs,height:250,at,partial:false,waiting:0})
      return {at,hand:rule.hand&&read(kind==='MINE'?[]:[local]),guild:rule.hand&&read(jobs),power:{at,load:250,capacity:575}}
    }
  `,
}
for (const room of [
  'ear-guide',
  'grip',
  'tend-view',
  'second-name',
  'accord',
  'vast',
  'inheritance',
  'predation',
  'temperament',
  'autonomy',
  'metabolism',
  'continuity',
])
  mocks[room + '.tsx'] = 'export default function Elsewhere(){throw Error("wrong room")}'

async function bundle() {
  const entry = 'src/becoming.tsx'
  const files = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'first-guild-only',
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
      outDir: '.private/first-guild/rehearsal',
    },
  })
  return [files].flat().flatMap((f) => f.output)
}

test('one working hand carries a reading to the guild. Listen and all authority stay separate.', async (t) => {
  const files = await bundle()
  const entry = files.find((f) => f.isEntry),
    css = files.find((f) => f.fileName.endsWith('.css'))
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
    viewport: { width: 320, height: 568 },
    locale: 'en-US',
    timezoneId: 'UTC',
  })
  const errors = []
  await ctx.routeWebSocket('**/*', (s) => {
    errors.push('socket')
    s.close()
  })
  await ctx.route('**/*', (r) => {
    const req = r.request(),
      u = new URL(req.url())
    if (req.method() === 'GET' && u.origin === host && !req.postData() && !req.headers().authorization) {
      if (u.pathname === '/')
        return r.fulfill({
          contentType: 'text/html',
          body:
            '<!doctype html><link rel="stylesheet" href="/' +
            css.fileName +
            '"><div id="app"></div><script type="module" src="/' +
            entry.fileName +
            '"></script>',
        })
      const file = files.find((v) => '/' + v.fileName === u.pathname)
      if (file)
        return r.fulfill({
          contentType: file.isEntry ? 'application/javascript' : 'text/css',
          body: file.code ?? file.source,
        })
      if (u.pathname === '/art/veil.webp') return r.fulfill({ status: 204 })
    }
    errors.push('Unexpected ' + u.pathname)
    return r.abort()
  })
  const p = await ctx.newPage()
  p.setDefaultTimeout(5000)
  p.on('pageerror', (e) => errors.push(e.message))
  t.after(() => assert.deepEqual(errors, []))
  await p.goto(host)
  const button = (name) => p.getByRole('button', { name, exact: true })
  const tap = (name) => button(name).tap()
  const show = (opts) => p.evaluate((o) => window.show(o), opts)
  const next = (opts) => p.evaluate((o) => window.next(o), opts)
  const text = async (words) => p.getByText(words).first().waitFor()
  const reads = () => p.evaluate(() => window.reads)
  const select = p.getByRole('combobox')
  const invite = p.getByRole('button', { name: /Visit my guild/ })
  const home = p.getByRole('complementary', { name: 'Work at home' })
  async function fits(name) {
    const problems = await p.evaluate(async () => {
      await document.fonts.ready
      const errors = []
      const rect = (q) => document.querySelector(q)?.getBoundingClientRect()
      const overlaps = (a, b) =>
        a &&
        b &&
        Math.max(a.left, b.left) < Math.min(a.right, b.right) &&
        Math.max(a.top, b.top) < Math.min(a.bottom, b.bottom)
      for (const other of ['.inc-core', '.inc-tools', '.inc-mark', '.inc-present', '.in-thread']) {
        if (overlaps(rect('.fg-away'), rect(other))) errors.push(other)
      }
      for (const q of [
        '.fg-away',
        '.fg-home',
        '.fg-home button',
        '.un-room',
        '.un-source select',
        '.un-controls',
      ]) {
        const el = document.querySelector(q)
        if (!el) continue
        const r = el.getBoundingClientRect()
        const clipped = el.tagName === 'SELECT' && getComputedStyle(el).textOverflow === 'ellipsis'
        if (r.x < 0 || r.right > window.innerWidth + 0.5 || (!clipped && el.scrollWidth > el.clientWidth + 1))
          errors.push(q + ' ' + el.scrollWidth + '/' + el.clientWidth)
      }
      return errors
    })
    assert.deepEqual(problems, [], name)
    if (process.env.FIRST_GUILD_ART) await p.screenshot({ path: '.private/first-guild/' + name + '.png' })
  }
  await invite.waitFor()
  await fits('home320')
  assert.match(await invite.textContent(), /Thorn · mining/)
  await show({ focus: '1-1' })
  await invite.waitFor({ state: 'hidden' })
  await show({ focus: undefined, alert: true })
  await invite.waitFor({ state: 'hidden' })
  await show({ alert: false, count: 6 })
  await invite.waitFor()
  await fits('six320')
  await p.setViewportSize({ width: 568, height: 320 })
  await p.waitForTimeout(150)
  await fits('sixland')
  await p.setViewportSize({ width: 390, height: 844 })
  await show({ count: 2, carry: true })
  await p.waitForTimeout(150)
  await fits('birth390')
  await show({ carry: false, focus: '1-2' })
  await invite.waitFor()
  await fits('home390')
  await p.evaluate(() => localStorage.setItem('echo.voices.1-2.0-1.muted', '["1-19"]'))
  await invite.focus()
  await p.keyboard.press('Enter')
  await home.waitFor()
  await text('Can I hear another cutter?')
  assert.equal(await select.inputValue(), '1-2')
  assert.match(await home.innerText(), /Thorn · Cut 1 of 3/)
  await fits('trip390')
  assert.deepEqual(await reads(), [])
  await tap('Watch silently')
  await text('Mining · 1 other hand in this sample.')
  await tap('Isolate cuts')
  await text('Stone answers stone.')
  await text('Thorn’s local turn below. Guild tasks above.')
  await text('Thorn · 0 listed tasks')
  assert.equal(await p.locator('.un-within b').textContent(), '1 turn')
  assert.equal(await p.locator('.un-beyond b').textContent(), '2 tasks')
  assert.doesNotMatch(await p.locator('.un-room').innerText(), /5-114|1-12|1-19|never-copy-this/)
  assert.equal(await button('Full sample').getAttribute('aria-pressed'), 'true')
  assert.equal(
    await p.getByRole('button', { name: /Mining · Within 1 · Beyond 2/ }).getAttribute('aria-pressed'),
    'true',
  )
  await p.setViewportSize({ width: 320, height: 568 })
  await fits('active320')
  await next({ wait: true })
  await text(/Waiting for a reading. No credit confirmed./)
  await text('My side falls quiet.')
  assert.equal(await p.locator('.un-within b').textContent(), '0 turns')
  await next({ stale: true, credit: true })
  await text(/lost the reading/)
  assert.equal(await p.locator('.un-within b').textContent(), '—')
  await next({ stale: false })
  await text('Credit seen at 12:00 PM')
  await text('My cut landed.')
  assert.deepEqual(await reads(), [['1-2', '0-1']])
  await fits('earned320')
  await tap('Inhabit')
  await p.locator('.inc').waitFor()
  assert.equal(await p.evaluate(() => window.stops), 1)
  await invite.waitFor({ state: 'hidden' })
  await show({ room: 'undertone' })
  await select.waitFor()
  assert.equal(await select.inputValue(), '1-1')
  assert.equal(await home.count(), 0)
  await show({ room: 'inhabit', kind: 'refine', step: 5, wait: false, credit: false, rename: true })
  await invite.tap()
  await text('Can I hear another refinery?')
  await fits('heat320')
  await show({ move: true })
  await text(/lost this voice/)
  assert.equal(await select.inputValue(), '')
  assert.ok(await button('Listen for 5 min').isDisabled())
  assert.ok(await button('Watch silently').isDisabled())
  await show({ lost: true, move: false })
  assert.equal(await select.inputValue(), '')
  await select.selectOption('0-1')
  assert.ok(await button('Watch silently').isEnabled())
  await next({ lost: false, credit: true })
  await text(/trail ends here/)
  assert.doesNotMatch(await home.innerText(), /Alpha gained/)
  await tap('Inhabit')
  await next({ credit: false, rename: false })
  await invite.tap()
  await next({ credit: true })
  await text(/1 g of Alpha gained/)
  await fits('passive320')
  assert.deepEqual(await reads(), [['1-2', '0-1']])
  await tap('Inhabit')
  await next({ credit: false, audio: true })
  await p.setViewportSize({ width: 1360, height: 830 })
  await invite.tap()
  await text('Can I hear another refinery?')
  await p.waitForTimeout(240)
  assert.deepEqual(await p.evaluate(() => window.pan), [])
  await tap('Listen for 5 min')
  await tap('Isolate heat')
  await text('Steam answers steam.')
  await text(/Steam · one breath · 1 turn/)
  await p.evaluate(() => {
    window.options.now += 1100
  })
  await text(/Steam · two breaths · 2 tasks/)
  await fits('pair1360')
  assert.deepEqual(await p.evaluate(() => window.pan.slice(-2)), [-0.72, 0.8])
  await next({ credit: true })
  await text('My refining step landed.')
  assert.equal(await p.locator('.un-within b').textContent(), '0 turns')
  await text('Thorn · 1 listed task')
  await p.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await text('Listen for 5 min')
  await text(/Thorn · Heat 6 of 6/)
  assert.equal(await p.evaluate(() => window.stops), 2)
  assert.deepEqual(await reads(), [
    ['1-2', '0-1'],
    ['1-2', '0-1'],
  ])
  assert.deepEqual(await p.evaluate(() => Object.keys(localStorage)), ['echo.voices.1-2.0-1.muted'])
  assert.equal(await p.evaluate(() => window.denied), 0)
})
