// The real planet, memory, activity, survey and place-memory components.
// Every public reply is synthetic. Only the local gesture reaches the inert recorder.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'
const fixture = `
import {createRoot} from 'react-dom/client'
import {MindContext} from './model'
import {Panel} from './panels'
import {World} from './world'
import {useActivities} from './activities'
import {usePlaces,atlasKey} from './migration-places'
import {CHAIN} from './orders/protocol'
import {home,arrive,readings} from '../tests/migration-fixture.mjs'
import {catalogue} from '../tests/formation-fixture.mjs'
import './style.css'
import './world.css'
const root=createRoot(document.querySelector('#app'))
localStorage.setItem('echo.active','"linked"')
window.events=[]
window.sent=[]
window.playerReads=0
window.fetch=async (url,options)=>{
  if (options.credentials!=='omit'||options.cache!=='no-store')throw Error('Invalid public read')
  const path=new URL(url).pathname.split('/structs/')[1]
  if (path==='struct_type')return Response.json({StructType:catalogue})
  if(!data[path])throw Error('Unexpected read')
  if(path==='player/1-7')playerReads++
  return Response.json(data[path])
}
window.broadcast=async (id,order,options)=>{
  if(!options.stillAuthorized?.())throw Error('Not allowed')
  if(window.pause==='afterSimulation')await new Promise(goal=>window.resume=goal)
  if(!await order.origin.survey())throw Error('Survey held')
  if(window.pause==='send')await new Promise(goal=>window.resume=goal)
  if(!options.stillAuthorized()||options.signal.aborted)throw Error('Held')
  sent.push([id,order.kind,order.origin.planetId])
  return {status:'confirmed',height:232}
}
function Session(){
  const places=usePlaces(m)
  const dialog=useRef(null)
  useLayoutEffect(()=>{if(dialog.current&&!dialog.current.open)dialog.current.showModal()})
  const a=useActivities(m)
  const actor={...m,tasks:a.tasks,task:a.task,chronicle:{records:[],places}}
  actor.issue=(order,title,id,after,permit)=>{
    if(!permit(window.live))throw Error('Lost a hand')
    const promise=a.issue(order,title,id,false,()=>permit(window.live))
    promise.then(r=>after(r.status))
  }
  window.live=actor
  return <MindContext.Provider value={actor}>
    {window.screen==='planet'?<dialog ref={dialog}><section className="popup"><Panel panel={{planet:planet.id}}/></section></dialog>:
      window.screen==='memory'?<World page="Memory"/>:null}
  </MindContext.Provider>
}
window.atlas=()=>JSON.parse(localStorage.getItem(atlasKey)||'[]')
window.render=()=>root.render(<Session/>)
window.setup=(opts={})=>{
  Object.assign(window,home())
  m.state.chainId=CHAIN
  window.pause=opts.pause
  window.data=readings(p,planet,CHAIN)
  window.screen='planet'
  window.arrival=()=>{
    const next=arrive(p,Date.now())
    m.state={...m.state,player:next,time:new Date().toISOString(),height:next.height,bodies:{[p.id]:next}}
    m.bodies=[next]
    render()
  }
  window.cut=()=>{window.screen='';render()}
  window.memory=()=>{window.screen='memory';render()}
  m.notify=s=>events.push(s)
  m.save=e=>m.memories.unshift(e)
  m.direct=(id,panel)=>events.push([id,panel])
  m.open=panel=>events.push(['open',panel])
  m.refresh=()=>events.push('read')
  if(opts.preview)m.preview=true
  if(opts.live===false)m.state.bodyStatus[p.id]='stale'
  render()
}
`
const stub = {
  'orders.ts': `export const submitOrderFor=(id,order,options)=>window.broadcast(id,order,options)
 export function checkOrderFor(){throw Error('No receipts')}
 export function submitAssemblyFor(){throw Error('No automatic work')}
 export const orderError=e=>e.message`,
  'tactics.tsx': 'export function Tactics(){}',
  'Transmissions.tsx': 'export function Transmissions(){}',
  'lives.tsx': 'export function Impulse(){};export function Identities(){}',
  'Recon.tsx': 'export function Recon(){}',
  'senses.tsx': 'export function Core(){};export function Reticle(){};export function Wave(){}',
  'mind.tsx': 'export function CommandBar(){}',
  'hearing.ts': `export const sound={isolated:false}`,
}
async function bundle() {
  const entry = 'src/migration-view.tsx'
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'migration-fixture',
        enforce: 'pre',
        load(path) {
          if (path.endsWith('/' + entry)) return readFileSync(path, 'utf8') + fixture
          for (const [k, v] of Object.entries(stub)) if (path.endsWith('/src/' + k)) return v
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      lib: { entry, formats: ['es'] },
      write: false,
      copyPublicDir: false,
      outDir: '.private/birth-safety/passages',
      target: 'es2022',
    },
  })
  return [result].flat().flatMap((r) => r.output)
}

const departure = (p) => p.getByRole('button', { name: 'Leave Ardent permanently and explore a new world' })
const press = async (p) => departure(p).press('Space', { delay: 1780 })
const wait = (p, name) => p.getByText(name).first().waitFor()
const count = (p) => p.evaluate(() => sent.length)
const url = 'https://migration.test'
test('a depleted hand is one journey, every archive and replay is inert', async (t) => {
  const files = await bundle()
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  t.after(() => browser.close())
  async function open(t, opts = {}) {
    const p = await browser.newPage({
      viewport: { width: 360, height: 780 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    p.setDefaultTimeout(12000)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    t.after(async () => {
      await p.close()
      assert.deepEqual(errors, [])
    })
    await p.context().route('**/*', (route) => {
      const u = new URL(route.request().url())
      if (u.origin !== url) {
        errors.push(u.origin)
        return route.abort()
      }
      const reply = (contentType, body) => route.fulfill({ contentType, body })
      if (u.pathname === '/')
        return reply(
          'text/html',
          '<!DOCTYPE html><meta name="viewport" content="width=device-width"><link href="/controls.css" rel="stylesheet"><div id="app"></div><script type="module" src="/view.js"></script>',
        )
      if (u.pathname === '/controls.css')
        return reply('text/css', files.find((f) => f.fileName.endsWith('.css')).source)
      if (u.pathname === '/view.js') return reply('application/javascript', files.find((f) => f.isEntry).code)
      const file = files.find((f) => '/' + f.fileName === u.pathname)
      return file ? reply('application/javascript', file.code ?? file.source) : route.abort()
    })
    await p.goto(url)
    await p.evaluate((opts) => setup(opts), opts)
    await wait(p, 'The last survey')
    return p
  }
  await t.test(
    'a short hold and a scripted click do nothing. A full hold retains one precise view and one observed arrival',
    async (t) => {
      const p = await open(t)
      const button = departure(p)
      await wait(p, /permanently dismantles all 2/)
      await p.getByRole('button', { name: 'Plan to refine here' }).click()
      assert.deepEqual(await p.evaluate(() => events.at(-1)), ['1-7', 'energy'])
      await button.click({ delay: 126 })
      await button.press('Enter', { delay: 66 })
      await button.evaluate((b) => b.click())
      await wait(p, /I let go/)
      assert.equal(await p.evaluate(() => playerReads), 0)
      await p.locator('dialog').evaluate((d) => (d.scrollTop = 0))
      if (process.env.WORKSHOP_PREVIEW === '1') await p.screenshot({ path: '.private/birth-safety/survey.png' })
      await press(p)
      await wait(p, /My fleet has left/)
      assert.equal(await p.evaluate(() => playerReads), 2)
      assert.deepEqual(await p.evaluate(() => sent), [['1-7', 'explore', '2-7']])
      assert.equal(await p.evaluate(() => atlas()[0].to), undefined)
      await p.evaluate(() => arrival())
      await wait(p, 'I feel the ground again.')
      await wait(p, /5 ore below|free at first sight/)
      assert.equal(await p.evaluate(() => atlas()[0].to.id), '2-99')
      assert.equal(await p.evaluate(() => JSON.stringify(atlas()).includes(owner.address)), false)
      assert.ok(await p.locator('dialog').evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
      if (process.env.WORKSHOP_PREVIEW === '1') await p.screenshot({ path: '.private/birth-safety/arrival.png' })
      await p.getByRole('button', { name: 'Plan my refinery' }).click()
      assert.deepEqual(await p.evaluate(() => events.at(-1)), ['1-7', { build: 15 }])
      await p.reload()
      await p.evaluate(() => {
        setup()
        arrival()
        memory()
      })
      await p.getByRole('button', { name: 'Worlds' }).click()
      await wait(p, 'Two skies, one hand')
      assert.equal(await departure(p).count(), 0)
      await p.getByRole('button', { name: 'Next sensation' }).click()
      await wait(p, /The old ground/)
      await p.getByRole('button', { name: 'Trace in silence' }).click()
      await p.getByRole('button', { name: 'Stop', exact: true }).click()
      await p.setViewportSize({ width: 1230, height: 858 })
      if (process.env.WORKSHOP_PREVIEW === '1') await p.screenshot({ path: '.private/birth-safety/atlas.png' })
      await p.getByRole('button', { name: 'First sight of Morrow' }).click()
      await wait(p, /free at first sight/)
      await p.getByRole('button', { name: 'Last look at Ardent' }).click()
      await wait(p, /My last look at sector/)
      await p.getByText(/History of this hand/).click()
      await p.getByRole('button', { name: 'Forget this view' }).click()
      await wait(p, 'Every sky I leave')
      assert.equal(await p.evaluate(() => atlas().length), 0)
      assert.equal(await count(p), 0)
    },
  )
  await t.test(
    'a visitor queue, even if partially updated only in the final survey, prevents departure',
    async (t) => {
      const p = await open(t, { pause: 'afterSimulation' })
      await press(p)
      await p.waitForFunction(() => !!window.resume)
      await p.evaluate(() => {
        data['planet/2-7'].Planet.locationListCount = '1'
        resume()
      })
      await wait(p, /held this crossing/)
      assert.equal(await count(p), 0)
      assert.equal(await p.evaluate(() => atlas().length), 0)
    },
  )
  await t.test('a pledge made at the last moment prevents any send or claimed arrival', async (t) => {
    const p = await open(t, { pause: 'send' })
    await press(p)
    await p.waitForFunction(() => !!window.resume)
    await p.evaluate(() => {
      localStorage.setItem('echo.collective.pledges', JSON.stringify([pledge]))
      resume()
    })
    await wait(p, /settle my promises/)
    assert.equal(await count(p), 0)
    assert.equal(await p.evaluate(() => atlas()[0]?.to), undefined)
  })
  await t.test('leaving the panel while awaiting another reading cancels the unsent command', async (t) => {
    const p = await open(t, { pause: 'afterSimulation' })
    await press(p)
    await p.waitForFunction(() => !!window.resume)
    await p.evaluate(() => cut())
    await p.locator('dialog').waitFor({ state: 'hidden' })
    await p.evaluate(() => resume())
    await p.waitForFunction(() => events.includes('Survey held'))
    assert.equal(await count(p), 0)
  })
  await t.test(
    'a freeze during a verification permanently cancels that gesture even if this page resumes',
    async (t) => {
      const p = await open(t, { pause: 'afterSimulation' })
      await departure(p).click({ delay: 1800 })
      await p.waitForFunction(() => !!window.resume)
      await p.evaluate(() => {
        document.dispatchEvent(new Event('freeze'))
        resume()
      })
      await wait(p, /held this crossing/)
      assert.equal(await count(p), 0)
      assert.equal(await p.evaluate(() => atlas().length), 0)
    },
  )
  await t.test(
    'a partial ore reading is neither depletion nor arrival, and a rehearsal cannot depart',
    async (t) => {
      const p = await open(t, { preview: true })
      assert.equal(await departure(p).count(), 0)
      await p.evaluate(() => {
        m.preview = false
        delete data['planet/2-7'].gridAttributes.ore
        render()
      })
      await press(p)
      await wait(p, /last survey was unclear/)
      assert.equal(await count(p), 0)
      assert.equal(await p.evaluate(() => atlas().length), 0)
    },
  )
})
