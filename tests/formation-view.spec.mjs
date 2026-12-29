// The real workshop, price catalogue reader, controller and dispatch vetoes.
// No account, persistent browser, signer, worker or outside route exists.
import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { readFileSync, existsSync } from 'node:fs'
import { chromium } from '@playwright/test'

const local = 'https://formation.test'
const fixture = `
  import {createRoot} from 'react-dom/client'
  import {MindContext} from './model'
  import {useActivities} from './activities'
  import {assemblyGuard} from './formation'
  import {BodySense,intentions} from './intentions'
  import {Guard} from './mending-view'
  import {CHAIN} from './orders/protocol'
  import {scenario,catalogue} from '../tests/formation-fixture.mjs'
  import {generator,generators} from '../tests/formation-generator.mjs'
  import './style.css'
  import './world.css'
  const root=createRoot(document.querySelector('#app'))
  localStorage.setItem('echo.active','"linked"')
  window.events=[]
  window.issued=[]
  window.prices=0
  window.fetch=async url=>{
    if(window.engine && !url.includes('/struct_type?'))return engine.answer(url)
    if(!url.endsWith('/structs/struct_type?pagination.limit=100'))throw Error('Unexpected read')
    prices++
    if(window.unavailable){window.unavailable=false;return new Response('',{status:503})}
    return Response.json({StructType:[...catalogue,...generators].map(t=>window.oneCycle && t.id==='14'?{...t,buildCharge:'1'}:t)})
  }
  window.transport=async(id,order,o)=>{
    if(!o.stillAuthorized?.())throw Error('Initial hold')
    if (window.suspend) {
      await new Promise(resolve=>window.resume=resolve)
      window.resume=null
    }
    const {verifySupply,...message}=order
    if(verifySupply && !await verifySupply())throw Error('Supply hold')
    if (!o.stillAuthorized() || o.signal.aborted) throw Error('Final hold')
    issued.push({id,order:message})
    return {status:'confirmed',height:231}
  }
  window.promise = n=>localStorage.setItem('echo.collective.pledges',JSON.stringify([{...pledge,watts:n}]))
  window.shortcuts=()=>intentions(window.live,new Map(catalogue.map(t=>[t.id,t])))
  function Session() {
    const activity=useActivities(m,frame=>assemblyGuard(frame,()=>window.live))
    const actor={...m,task:activity.task,tasks:{...m.tasks,...activity.tasks}}
    actor.issue=(order,description,id,after,scope)=>{
      if(!scope?.(window.live)) throw Error('Unscoped order')
      events.push('directed '+id)
      if(m.duties.plans[id])m.duties.plans[id].enabled=false
      m.afterTurn.active=undefined
      const result=activity.issue(order,description,id,false,()=>scope(window.live))
      if(after)result.then(r=>after(r.status))
      return result
    }
    window.live=actor
    const focused={...actor,task:actor.tasks[p.id],identity:owner,state:{...actor.state,player:p},scoped:p.id}
    return <MindContext.Provider value={focused}>
      {window.panel && <dialog open><div className="popup">
        {window.panel==='guard'?<Guard id={p.id} b={{m:actor,linked:true,choice:{plan:{reserve:25}}}}/>:
          window.panel==='sense'?<BodySense/>:window.panel==='unit'?<UnitOrders unit={rig}/>:window.panel==='route'?<Route/>:<Build/>}
      </div></dialog>}
    </MindContext.Provider>
  }
  window.render=()=>root.render(<Session/>)
  window.setup=(opts={})=>{
    const s=scenario()
    Object.assign(window,s)
    m.state.chainId=CHAIN
    window.panel=opts.sense?'sense':opts.unit?'unit':opts.route?'route':'build'
    if(opts.detached) Object.assign(p,{planetId:'',fleetId:'',load:25,structs:[]})
    if(opts.low)p.capacity=550
    if(opts.fail)window.unavailable=true
    if(opts.oneCycle){window.oneCycle=true;p.charge=1}
    if(opts.suspend)window.suspend=true
    if(opts.busy) m.tasks[p.id]={name:'Extracting ore',owner:p}
    if(opts.guard){
      window.panel='guard'
      m.chronicle={records:[]}
      m.campaign.records=[]
      owner.wallet='guest'
      p.capacity=100
      p.charge=0
      Object.assign(p.structs[0],{built:false,online:false})
    }
    if(opts.peer) {
      const peer={id:'1-2',name:'Bran',planetId:'2-2'}
      m.tasks[peer.id]={name:'Extracting ore',owner:peer}
      m.distributed=true
      m.identity={...owner,playerId:peer.id,address:'other'}
      m.identities=[m.identity,owner]
      m.state.player=peer
    }
    if(opts.watch) {
      m.afterTurn.active={reserve:200}
      m.duties.plans[p.id]={enabled:true,reserve:110,session:1}
    }
    if(opts.held)promise(opts.held)
    if(opts.generator) {
      window.engine=generator(s,opts.generator)
      if(opts.dormant){
        p.load-=rig.draw
        Object.assign(rig,{online:false,draw:0})
      }
      if(opts.gap)engine.page.pagination.next_key='more'
      if(opts.restricted)owner.permissions='1'
      if(opts.dream)Object.assign(m.conductor,{active:true,dreaming:true})
    }else if(opts.unit){
      if(opts.dormant) Object.assign(rig,{built:true,draw:0})
      if(opts.gun) Object.assign(rig,{type:8,name:'Mobile Artillery',locationId:p.fleetId,draw:60})
      p.structs.push(rig)
      p.load+=rig.draw
      if(opts.queue){
        if(opts.waiting)frame.ready=p.height+90
        m.assembly.here=m.assembly.frames=[frame]
      }
    }
    m.open=route=>{window.panel=null;events.push('opened '+route);render()}
    m.notify=msg=>events.push(msg)
    m.refresh=()=>events.push('refreshed')
    m.save=ev=>events.push(ev.label)
    m.assembly.track=async()=>events.push('tracked')
    m.assembly.pause=id=>{m.assembly.here=m.assembly.frames=[];events.push('paused '+id);render()}
    m.assembly.queue=()=>{}
    m.assembly.clear=()=>{}
    render()
  }
`
const empty = `
 export const guildRead=()=>{throw Error('No scouts in this workshop')}
 export const submitOrderFor=(id,order,o)=>window.transport(id,order,o)
 export const submitAssemblyFor=(id,structId,o)=>window.transport(id,{kind:'completeBuild',structId},o)
 export const checkOrderFor=()=>{throw Error('No pending receipts')}
 export const orderError=e=>e.message
`
async function bundle() {
  const entry = 'src/directives.tsx'
  const output = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'manual-formation-tests',
        enforce: 'pre',
        load(path) {
          if (path.endsWith('/src/orders.ts')) return empty
          if (path.endsWith('/' + entry)) return readFileSync(path, 'utf8') + fixture
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      lib: { entry, formats: ['es'] },
      write: false,
      copyPublicDir: false,
      outDir: '.private/birth-safety/formation',
      target: 'es2022',
    },
  })
  return [output].flat().flatMap((r) => r.output)
}
const button = (p, name) => p.getByRole('button', { name, exact: typeof name === 'string' })
const click = (p, name) => button(p, name).click()
const wait = (p, name) => p.getByText(name).first().waitFor()
const commands = (p) => p.evaluate(() => issued)
const event = (p, text) => p.waitForFunction((text) => events.includes(text), text)
const fits = async (p) =>
  assert.equal(await p.locator('dialog').evaluate((d) => d.scrollWidth <= d.clientWidth + 1), true)

test('forming a machine or hull on one hand while others work', async (t) => {
  const files = await bundle()
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  async function open(t, opts = {}) {
    const p = await browser.newPage({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block' })
    p.setDefaultTimeout(10000)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    t.after(async () => {
      await p.close()
      assert.deepEqual(errors, [])
    })
    await p.context().route('**/*', (r) => {
      const url = new URL(r.request().url())
      if (url.origin !== local) {
        errors.push(url.origin)
        return r.abort()
      }
      if (url.pathname === '/')
        return r.fulfill({
          contentType: 'text/html',
          body: '<!DOCTYPE html><meta name="viewport" content="width=device-width"><link href="/controls.css" rel="stylesheet"><div id="app"></div><script type="module" src="/view.js"></script>',
        })
      if (url.pathname === '/controls.css')
        return r.fulfill({ contentType: 'text/css', body: files.find((f) => f.fileName.endsWith('.css')).source })
      if (url.pathname === '/view.js')
        return r.fulfill({ contentType: 'application/javascript', body: files.find((f) => f.isEntry).code })
      const asset = files.find((f) => '/' + f.fileName === url.pathname)
      if (asset) return r.fulfill({ contentType: 'application/javascript', body: asset.code ?? asset.source })
      return r.abort()
    })
    await p.goto(local)
    await p.evaluate((opts) => setup(opts), opts)
    return p
  }
  await t.test(
    'a scoped frame keeps the other hand audible and dispatches exactly once at the stated margin',
    async (t) => {
      const p = await open(t, { peer: true, held: 45, watch: true })
      await wait(p, /200 W reserve.*45 W promised/)
      await wait(p, /gentle watch.*production duty/)
      await wait(p, /Elsewhere.*Bran.*Extracting ore/)
      await fits(p)
      const rows = await p.locator('.formation-line b').allTextContents()
      assert.deepEqual(rows, ['500 W', '0 W', '500 W', '0 W'])
      if (process.env.WORKSHOP_PREVIEW === '1') {
        await p.evaluate(async () => {
          await Promise.all(
            document
              .querySelector('dialog')
              .getAnimations({ subtree: true })
              .filter((a) => a.effect.getTiming().iterations === 1)
              .map((a) => a.finished.catch(() => {})),
          )
        })
        await p.screenshot({ path: '.private/birth-safety/frame.png' })
      }
      await click(p, 'Build Ore Extractor')
      await event(p, 'tracked')
      assert.deepEqual(await commands(p), [
        { id: '1-7', order: { kind: 'build', typeId: 14, slot: 0, ambit: 'land' } },
      ])
    },
  )
  await t.test('A new promise after the dialog closes can still veto the build', async (t) => {
    const p = await open(t, { held: 45, watch: true, suspend: true })
    await click(p, 'Build Ore Extractor')
    await p.waitForFunction(() => !!window.resume)
    await p.locator('dialog').waitFor({ state: 'hidden' })
    await p.evaluate(() => {
      promise(46)
      resume()
    })
    await event(p, 'Final hold')
    assert.deepEqual(await commands(p), [])
    assert.equal(await p.evaluate(() => events.includes('tracked')), false)
  })
  await t.test('the named design selector follows the one-cycle extractor price', async (t) => {
    const p = await open(t, { oneCycle: true })
    assert.equal(await p.getByRole('combobox', { name: 'Design' }).inputValue(), '14')
    await wait(p, '500 W frame · 1 cycle of charge ready')
    assert.ok(await button(p, 'Build Ore Extractor').isEnabled())
  })
  await t.test(
    'catalogue failure is recoverable and a future hull is priced separately from its frame',
    async (t) => {
      const p = await open(t, { fail: true })
      await click(p, 'Listen again')
      await wait(p, 'While forming')
      await p.evaluate(() => {
        p.capacity = 140
        render()
      })
      await p.getByLabel('Design').selectOption('8')
      await wait(p, '-10 W')
      assert.ok(await button(p, 'Build Mobile Artillery').isDisabled())
      await p.evaluate(() => {
        p.capacity = 150
        p.charge = 2
        render()
      })
      await wait(p, /1 more cycle/)
      await p.evaluate(() => {
        p.charge = 3
        render()
      })
      await click(p, 'Build Mobile Artillery')
      await event(p, 'tracked')
      assert.equal((await commands(p))[0].order.typeId, 8)
    },
  )
  await t.test('a bounded first duty leads to a second hand without releasing the busy one', async (t) => {
    const p = await open(t, { busy: true })
    await wait(p, /already working/)
    assert.ok(await button(p, 'Build Ore Extractor').isDisabled())
    await click(p, /Grow a second hand/)
    await event(p, 'opened replicate')
    assert.deepEqual(await commands(p), [])
  })
  await t.test('the first world includes the guard’s draw and can be felt through fleet orders', async (t) => {
    const p = await open(t, { route: true, detached: true })
    await wait(p, 'With a Command Ship')
    assert.equal(await p.locator('.formation-line b').last().textContent(), '745 W')
    await click(p, 'Explore a world')
    await event(p, 'Order · Complete')
    assert.deepEqual(await commands(p), [{ id: '1-7', order: { kind: 'explore' } }])
  })
  await t.test('Mending resumes the charged frame with zero spare watts and keeps the guard name', async (t) => {
    const p = await open(t, { guard: true })
    await wait(p, /My Command Ship is forming.*0 W spare/)
    await click(p, 'Resume assembly')
    await event(p, 'Order · Complete')
    assert.deepEqual(await commands(p), [{ id: '1-7', order: { kind: 'completeBuild', structId: '5-7' } }])
  })
  await t.test('a dormant rig cannot wake on the strength of its zero current draw', async (t) => {
    const p = await open(t, { unit: true, dormant: true, low: true })
    await wait(p, '-25 W')
    assert.ok(await button(p, /^Activate/).isDisabled())
    await p.evaluate(() => {
      p.capacity = 575
      render()
    })
    await click(p, /^Activate/)
    await event(p, 'Order · Complete')
    assert.deepEqual(await commands(p), [{ id: '1-7', order: { kind: 'activate', structId: '5-19' } }])
  })
  await t.test('a named hand sees its promises and the cost of breaking a watch in BodySense', async (t) => {
    const p = await open(t, { sense: true, unit: true, dormant: true, peer: true, watch: true, held: 46 })
    await wait(p, /power .*reserve|cannot spare/)
    assert.ok(await button(p, /Activate Ore Extractor/).isDisabled())
    await p.evaluate(() => {
      promise(45)
      render()
    })
    await wait(p, /gentle watch.*production duty.*0 W spare/)
    await fits(p)
    await click(p, /Activate Ore Extractor/)
    await event(p, 'Order · Complete')
    assert.deepEqual(await commands(p), [{ id: '1-7', order: { kind: 'activate', structId: '5-19' } }])
  })
  await t.test('one collective shortcut leaves the working body and a newly promised world alone', async (t) => {
    const p = await open(t, { sense: true, detached: true })
    await wait(p, /745 W spare/)
    const labels = await p.evaluate(() => {
      m.distributed = true
      for (const n of [8, 9, 10]) {
        const id = '1-' + n
        const body = { ...p, id, name: 'Body ' + n }
        m.bodies.push(body)
        m.identities.push({ ...owner, playerId: id, address: 'inert' + n })
        m.state.bodies[id] = body
        m.state.bodyStatus[id] = 'live'
      }
      m.duties.plans['1-10'] = { enabled: true, session: 2, reserve: 25 }
      const collective = shortcuts().find(([label]) => label.includes('All'))
      promise(745)
      collective[2]()
      return [collective[0], collective[3]]
    })
    assert.equal(labels[0], 'Explore a world · All 3')
    assert.match(labels[1], /production duty/)
    await p.waitForFunction(() => issued.length === 2)
    assert.deepEqual((await commands(p)).map((v) => v.id).sort(), ['1-8', '1-9'])
    assert.ok(await p.evaluate(() => m.duties.plans['1-10'].enabled))
  })
  await t.test(
    'a due tracked frame finishes independently of its dialog, bound to the original hand',
    async (t) => {
      const p = await open(t, { unit: true, queue: true, peer: true })
      await event(p, 'Order · Complete')
      assert.deepEqual(await commands(p), [{ id: '1-7', order: { kind: 'completeBuild', structId: '5-19' } }])
      assert.equal(await p.evaluate(() => prices), 1)
    },
  )
  await t.test('a delayed hull completion does not spend power newly promised to another mind', async (t) => {
    const p = await open(t, { unit: true, gun: true, queue: true, suspend: true })
    await p.waitForFunction(() => !!window.resume)
    await p.evaluate(() => {
      promise(646)
      resume()
    })
    await event(p, 'Final hold')
    assert.deepEqual(await commands(p), [])
  })
  await t.test('a Field Generator stays online and paid when its frame finishes', async (t) => {
    const p = await open(t, { peer: true })
    await p.getByLabel('Design').selectOption('20')
    await wait(p, /Starting resets my charge/)
    assert.deepEqual(await p.locator('.formation-line b').allTextContents(), ['745 W', '245 W', '245 W'])
    await fits(p)
    await click(p, 'Build Field Generator')
    await event(p, 'tracked')
    assert.deepEqual(await commands(p), [
      { id: '1-7', order: { kind: 'build', typeId: 20, slot: 0, ambit: 'land' } },
    ])
  })
  await t.test(
    'a terminal empty reading enables rest for the intended hand, a partial page never does',
    async (t) => {
      const p = await open(t, { unit: true, peer: true, generator: { fuels: [] }, gap: true })
      await wait(p, /can’t tell how much power/)
      assert.ok(await button(p, /^Deactivate/).isDisabled())
      assert.equal(await p.locator('.formation-line').count(), 0)
      await p.evaluate(() => {
        engine.page.pagination.next_key = null
      })
      await click(p, 'Listen again')
      await wait(p, /frees 500 W.*removes 0 W/)
      assert.deepEqual(await p.locator('.formation-line b').allTextContents(), ['0 W', '500 W'])
      await fits(p)
      await click(p, /^Deactivate/)
      await event(p, 'Order · Complete')
      assert.deepEqual(await commands(p), [{ id: '1-7', order: { kind: 'deactivate', structId: '5-19' } }])
    },
  )
  await t.test(
    'an active generator cannot strand a promise or override its hand’s Alpha permission',
    async (t) => {
      const p = await open(t, { unit: true, generator: { share: 144.999 }, held: 45, restricted: true })
      await wait(p, /I need that generator/)
      await wait(p, /can’t use this hand’s Alpha/)
      assert.equal(await p.locator('.formation-line b').last().textContent(), '-0.001 W')
      assert.ok(await button(p, /^Deactivate/).isDisabled())
      await p.getByLabel('Alpha to burn in grams').fill('0.25')
      assert.ok(await button(p, /Burn 0.25 g/).isDisabled())
      await fits(p)
      assert.deepEqual(await commands(p), [])
    },
  )
  await t.test(
    'fuel previews only additional output and discloses the watch before a deliberate burn',
    async (t) => {
      const p = await open(t, { unit: true, peer: true, generator: { share: 200 }, dream: true })
      await wait(p, /frees 500 W.*removes 2,000 W/)
      await wait(p, /need another 400 W to wake/)
      await p.getByLabel('Alpha to burn in grams').fill('0.000001')
      await wait(p, '0.002 W')
      await p.getByLabel('Alpha to burn in grams').fill('0.25')
      await wait(p, '500 W')
      assert.match(await p.locator('.formation-effect').last().textContent(), /leaves Dream/)
      assert.deepEqual(await commands(p), [])
      await click(p, /Burn 0.25 g/)
      await event(p, 'Order · Complete')
      assert.deepEqual(await commands(p), [
        { id: '1-7', order: { kind: 'infuse', structId: '5-19', microAlpha: '250000' } },
      ])
    },
  )
  await t.test('a change after closing the inspector can veto the prepared instruction', async (t) => {
    const p = await open(t, { unit: true, generator: {}, suspend: true })
    await wait(p, /frees 500 W.*removes 2,000 W/)
    await click(p, /^Deactivate/)
    await p.waitForFunction(() => !!window.resume)
    await p.evaluate(() => {
      engine.station.gridAttributes.connectionCapacity = '0'
      resume()
    })
    await event(p, 'Supply hold')
    await event(p, 'I lost a clear reading of my supply. I held the order to rest.')
    assert.deepEqual(await commands(p), [])
  })
  await t.test('waking a generator requires its entire draw up front and two cycles of charge', async (t) => {
    const p = await open(t, { unit: true, generator: { fuels: [] }, dormant: true, oneCycle: true })
    await wait(p, /1 more cycle of charge/)
    assert.ok(await button(p, /^Activate/).isDisabled())
    assert.equal(await p.getByLabel('Alpha to burn in grams').count(), 0)
    await p.evaluate(() => {
      p.charge = 2
      p.capacity = 574
      render()
    })
    await wait(p, '-1 W')
    assert.ok(await button(p, /^Activate/).isDisabled())
    await p.evaluate(() => {
      p.capacity = 575
      render()
    })
    await wait(p, '0 W')
    await fits(p)
    await click(p, /^Activate/)
    await event(p, 'Order · Complete')
    assert.deepEqual(await commands(p), [{ id: '1-7', order: { kind: 'activate', structId: '5-19' } }])
  })
  await t.test(
    'a lower current rate can consume the increase from a small burn, and a changed payer holds the next one',
    async (t) => {
      const p = await open(t, { unit: true, generator: { rates: [3, 2] }, suspend: true })
      await wait(p, /frees 500 W.*removes 2,250 W/)
      await wait(p, /250 W less/)
      const input = p.getByLabel('Alpha to burn in grams')
      await input.fill('0.125')
      await wait(p, /without a clear gain/)
      assert.ok(await button(p, /Burn 0.125 g/).isDisabled())
      await input.fill('0.25')
      await wait(p, 'Net change')
      await fits(p)
      await click(p, /Burn 0.25 g/)
      await p.waitForFunction(() => !!window.resume)
      await p.evaluate(() => {
        engine.vault.address = engine.page.Infusion[1].address
        resume()
      })
      await event(p, 'My fuel reading changed. I held the burn.')
      assert.deepEqual(await commands(p), [])
    },
  )
})
