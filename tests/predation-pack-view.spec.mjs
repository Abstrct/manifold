import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'

// Exercise Hunt itself, the assignment graph, campaign locks and the real
// permission callback. All readings and the command recorder are inert.
const fixture = `
import {createRoot} from 'react-dom/client'
import {CampaignController} from './campaign'
import {scenario,seed} from '../tests/predation-pack-fixture.mjs'
import './style.css'
import './becoming.css'
const root=createRoot(document.querySelector('#root'))
let epoch=0
window.setup=(linked=true,empty=false)=>{
 epoch++
 const {b,m,bodies,targets,pledge}=scenario()
 Object.assign(window,{b,m,bodies,targets,pledge,calls:[],readings:[],crossings:[],notices:[],waits:[]})
 window.behavior='hold'
 window.controller?.close()
 localStorage.setItem('echo.active',JSON.stringify(linked?'linked':'public'))
 localStorage.setItem('echo.bodyBearings',JSON.stringify(bodies.map(p=>p.id)))
 localStorage.removeItem('echo.collective.pledges')
 if(!linked){b.linked=m.own=false;m.identities=[];b.hands=[];m.state.status='live'}
 const run=async (order,text,id,signal,permits)=>{
   calls.push({id,order})
   if(behavior==='wait')await new Promise(r=>waits.push(r))
   if(!signal.aborted&&permits())crossings.push([id,order.kind,order.planetId])
   return {status:'busy'}
 }
 const update=()=>{
   m.campaign=controller.view()
   root.render(<main className="becoming" style={{'--drive':'#9ff8db'}}><div className='be-scroll'><Predation key={epoch} being={b} quiet={true}/></div></main>)
 }
 m.open=v=>notices.push(v)
 window.controller=new CampaignController(m,run,update)
 if(linked&&!empty)seed(controller,targets)
 window.update=update
 update()
}
window.radar=async path=>{
 readings.push(path)
 const [,,kind,id]=path.split('/'),n=Number(id.slice(2))
 const q=targets.find(t=>t.ownerId==='1-'+n)
 if(!q)throw Error('No target')
 if(kind==='player')return {Player:{id,planetId:q.planetId,fleetId:'9-'+n,guildId:q.guildId},gridAttributes:{ore:q.ore}}
 if(kind==='fleet')return {Fleet:{id,owner:q.ownerId,commandStruct:'5-'+n,status:'away',locationId:'2-822',space:[],air:[],water:[],land:[]}}
 throw Error('Unexpected reading')
}
setup(false)
`
const mock = {
  'predation-visit.tsx': 'export default function Visit(){}',
  'predation-timing-view.tsx': 'export default function Timing(){}',
  'battle-view.tsx': 'export default function Battle(){}',
  'challenge-view.tsx': 'export default function Challenge(){}',
  'ambush-watch.ts': 'export function useAmbush(){return {stop(){}}}',
  'ambush-view.tsx': 'export function Ambush(){}',
  'duel-view.tsx': 'export function DuelView(){}',
  'predation-study.tsx': 'export function Study(){}',
  'hearing.ts': 'export const sound={isolated:false,play(){}}',
  'orders/protocol.ts': "export const CHAIN='inert-pack';export const lcd=path=>window.radar(path)",
  'orders.ts': `
 export async function guildRead(path){
 if(!path.startsWith('/player/raid/search?'))throw Error('Unexpected query')
 window.readings.push(path)
 return window.targets.map(t=>({id:t.ownerId,planet_id:t.planetId,ore:t.ore,under_attack:0}))
 }`,
  'network.ts': `
 export async function scoutPlanet(id){
 const t=window.targets.find(q=>q.planetId===id)
 if(!t)throw Error('Unexpected planet')
 return {id,owner:t.ownerId,name:t.name,status:'active',visitor:'',shield:t.shield,ore:5,structs:[]}
 }
 export async function readPlayer(id,o){
 if(!o?.requireKnownOre)throw Error('Missing verification')
 return structuredClone(m.state.bodies[id])
 }`,
}
async function bundle() {
  const entry = 'src/predation.tsx'
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'synthetic hunt',
        enforce: 'pre',
        load(f) {
          if (f.endsWith('/' + entry)) return readFileSync(f, 'utf8') + fixture
          for (const [key, body] of Object.entries(mock)) if (f.endsWith('/src/' + key)) return body
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      lib: { entry, formats: ['es'] },
      write: false,
      copyPublicDir: false,
      target: 'es2022',
      outDir: '.private/pack-lab/isolated',
    },
  })
  return [result].flat().flatMap((r) => r.output)
}
test('Hunt explores many routes, grants one pair of named destinations and keeps practice inert', async (t) => {
  const files = await bundle()
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 1440, height: 910 },
    reducedMotion: 'reduce',
  })
  const errors = [],
    url = 'https://pack.test'
  t.after(async () => {
    await browser.close()
    assert.deepEqual(errors, [])
  })
  await context.routeWebSocket('**/*', (s) => {
    errors.push('socket')
    s.close()
  })
  await context.route('**/*', (route) => {
    const path = new URL(route.request().url())
    const send = (contentType, body) => route.fulfill({ contentType, body })
    if (path.origin === url && route.request().method() === 'GET') {
      if (path.pathname === '/')
        return send(
          'text/html',
          '<!doctype html><meta name="viewport" content="width=device-width"><link href="/style.css" rel="stylesheet"><div id="root"></div><script type="module" src="/app.js"></script>',
        )
      if (path.pathname === '/app.js') return send('application/javascript', files.find((f) => f.isEntry).code)
      if (path.pathname === '/style.css')
        return send('text/css', files.find((f) => f.fileName.endsWith('.css')).source)
      if (path.pathname.startsWith('/art/')) return route.fulfill({ status: 204 })
    }
    errors.push(path.href)
    return route.abort()
  })
  const p = await context.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(10000)
  const button = (name) => p.getByRole('button', { name, exact: typeof name === 'string' })
  const click = (name) => button(name).click()
  const text = (name) => p.getByText(name).first().waitFor()
  const fit = async () =>
    assert.ok(await p.evaluate(() => document.querySelector('.be-scroll').scrollWidth <= innerWidth + 1))
  const preview = async (name) => {
    if (process.env.WORKSHOP_PREVIEW === '1') {
      await p.evaluate(() => {
        document.querySelector('.be-scroll').scrollTop = 0
      })
      await p.waitForTimeout(200)
      await p.screenshot({ path: '.private/pack-lab/' + name + '.png' })
    }
  }
  const linked = async (empty = false) => {
    await p.evaluate((e) => setup(true, e), empty)
    await click('Pack')
    await click('My fleets')
  }
  const command = 'Send Opal and Kestrel once'
  await p.goto(url + '/#predation')
  await click('Pack')
  await text(/Rehearsal · imagined worlds/)
  await t.test('a visitor can play the fork, hear the comparison in captions and obstruct a route', async () => {
    assert.equal(await button('My fleets').count(), 0)
    await text('+6 ore in sight')
    await fit()
    await preview('pack')
    await click('Trace the pack')
    await text(/Choosing one at a time/)
    await click('Stop')
    await click('Read Leto · Promised a relief window')
    await click('Feel Leto')
    await text('Leto. Promised a relief window')
    await click('Stop')
    await click('Read Vela · to Ash')
    await click('Inspect Kite · 10 ore')
    await click('Fix this route')
    await text('Fixed to this world')
    await click('A guard returns')
    await text(/A fixed route cannot fit/)
    await click('Clear reply')
    await click('Release route')
    await click('Lose this relay')
    await text(/One supply branch goes dark/)
    await click('Reset formation')

    await click('Their strongest reply')
    await text(/Strongest reply · Their guard returns to Grove/)
    await text('3 of 4 replies covered.')
    const risk = p.getByLabel('Pack risk ceiling')
    for (let i = 0; i < 10; i++) await risk.press('ArrowRight')
    await text('Four routes survive every reply.')
    await preview('replies')
    await click(/Guard Kite.*4 routes/)
    await text(/If · Their guard returns to Kite/)
    await click('128 hands')
    await p.getByLabel('Simultaneous routes').press('End')
    await text('12 routes')
    await click('Later hands')
    await text('9 – 16 of 128')
    assert.deepEqual(await p.evaluate(() => [calls.length, readings.length, crossings.length]), [0, 0, 0])
    await p.setViewportSize({ width: 360, height: 790 })
    await fit()
    await click('8 hands')
    await preview('phone')
    await fit()
  })
  await t.test('a linked rehearsal also stays inert. A hypothetical branch has no command', async () => {
    await p.evaluate(() => setup())
    await click('Pack')
    await click('33 hands')
    await click('A guard returns')
    assert.equal(await button(command).count(), 0)
    await click('My fleets')
    await button(command).waitFor()
    await fit()
    await click('Threat at home')
    await text(/reply is imagined/)
    assert.equal(await button(command).count(), 0)
    await click('Clear reply')
    await p.setViewportSize({ width: 1440, height: 910 })
    await preview('linked')
    await button(command).evaluate((b) => b.click())
    assert.deepEqual(await p.evaluate(() => [calls.length, crossings.length]), [0, 0])
    await click(command)
    await button('Study another formation').waitFor()
    assert.deepEqual(await p.evaluate(() => crossings.sort()), [
      ['1-11', 'move', '2-72'],
      ['1-12', 'move', '2-71'],
    ])
  })
  await t.test('the actual one-sweep control observes once and never sends', async () => {
    await linked(true)
    await click('Sweep once')
    await button(command).waitFor()
    assert.ok(await p.evaluate(() => readings.length > 0))
    assert.equal(await p.evaluate(() => calls.length), 0)
  })
  await t.test('a freeze or a late promise holds both unsent lines even across resume', async () => {
    for (const fault of ['freeze', 'pledge']) {
      await linked()
      await p.evaluate(() => (window.behavior = 'wait'))
      await click(command)
      await p.waitForFunction(() => waits.length === 2)
      if (fault === 'freeze') await preview('flight')
      await p.evaluate((mode) => {
        if (mode === 'freeze') document.dispatchEvent(new Event('freeze'))
        else localStorage.setItem('echo.collective.pledges', JSON.stringify([{ ...pledge, playerId: '1-13' }]))
        waits.forEach((f) => f())
      }, fault)
      await button('Study another formation').waitFor()
      assert.equal(await p.evaluate(() => crossings.length), 0)
    }
  })
  await t.test('leaving Hunt withdraws the current token and cannot start a new patrol', async () => {
    await linked()
    await p.evaluate(() => (window.behavior = 'wait'))
    await click(command)
    await p.waitForFunction(() => waits.length === 2)
    await click('Openings')
    await p.evaluate(() => waits.forEach((f) => f()))
    await p.waitForFunction(() => !m.campaign.war.active)
    assert.equal(await p.evaluate(() => crossings.length), 0)
  })
})
