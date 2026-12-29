// The actual Identities, growth and guest coordinator, with inert identities
// instead of keys. All lookups, guild services and redirects stay in this page.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'

const local = 'https://birth.test'
const fixture = `
  import {createRoot} from 'react-dom/client'
  import {MindContext} from './model'
  import './style.css'
  import './world.css'
  const root = createRoot(document.querySelector('#app'))
  const node = (id, capacity) => ({id, capacity, count:1})
  window.lines = {'0-1':node('4-1',4000),'0-5':node('4-5',2000)}
  window.records = []
  window.answers = {}
  window.issued = []
  window.saved = []
  window.entered = []
  window.pause = (key) => { window.pending=key }
  window.wait = async key => {
    if (window.pending===key) {
      window.pending=''
      await new Promise(ok=>{window.resume=ok})
      window.resume=null
    }
  }
  window.flush = () => navigator.locks.request('structs.echo.join',()=>{})
  window.fetch = async url => {
    const [kind,id]=url.split('/').slice(-2)
    if (kind==='guild' && lines[id]) return Response.json({ Guild:{id,entrySubstationId:lines[id].id} })
    if (kind!=='substation') throw Error('Unscripted reading')
    await wait('line')
    const s=Object.values(lines).find(l=>l.id===id)
    if (!s || s.unknown) return new Response('',{status:503})
    return Response.json({
      Substation:{id,deletion_pending:false},
      gridAttributes:{capacity:s.capacity*1000,load:0,connectionCount:s.count,
        connectionCapacityMaximum:'0',connectionCapacity:Math.floor(s.capacity*900/s.count)}
    })
  }
  const toBody = ({playerId:id,guildId}) => ({
    id, guildId, name:'Estuary', powerVerified:true, capacity:1800, load:575, personalCapacity:0,
    observedAt:Date.now(), substationId:'4-5', mine:{ online:true }, refine:{ online:false }, structs:[]
  })
  window.add = (i) => {
    const member={playerId:'1-'+i,address:'test'+i,guildId:'0-5',name:'Estuary'+i}
    records.push(member)
    answers[member.address]=member
  }
  window.pledge = watts => {
    const createdAt=Date.now()
    localStorage.setItem('echo.collective.pledges', JSON.stringify([{
      id:'mock',playerId:'1-1',guildId:'0-5',watts,role:'Stabilize power',target:'4-5',createdAt,expiresAt:createdAt+60000,rehearsal:false
    }]))
  }
  window.setup = async ({linked=false, weak=false, unknown=false, held=0}={})=>{
    if(linked) {
      add(1)
      localStorage.setItem('echo.active','"linked"')
    }
    if (weak) lines['0-5'].capacity=400
    if (unknown) lines['0-5'].unknown=true
    if (held) pledge(held)
    const identities=await reconnectBodies()
    const bodies=identities.map(toBody)
    window.m={
      identities,identity:identities[0],bodies, own:!!identities.length, preview:false,
      state:{chainId:'isolated',height:10,time:new Date().toISOString(),bodyStatus:{'1-1':'live'},
        bodies:Object.fromEntries(bodies.map(p=>[p.id,p]))},
      conductor:{options:{reserve:25},outstanding:()=>false},
      duties:{plans:{'1-1':{enabled:true,reserve:200}}},
      campaign:{fleets:{}},tasks:{'1-1':{name:'Extracting ore'}},assembly:{frames:[]},
      refresh(){},notify(){},direct(){},open(){},
      save(m){saved.push(m)},engage(who){entered.push(who)}
    }
    window.show=()=>root.render(<MindContext.Provider value={window.m}><dialog open><div className="popup">
      <Identities replicate={linked}/>
    </div></dialog></MindContext.Provider>)
    window.hide=()=>root.render(null)
    show()
  }
`

const mocks = {
  'ear-guide.tsx': 'export default function EarGuide(){return null}',
  'network.ts': 'export const LCD="https://birth.test"',
  'orders/tx.ts':
    'export function submit(){};export function checkOrder(){};export function reconcile(){};export function submitRelay(){}',
  'orders/keys.ts': `
    export const signText=async()=> 'inert'
    export const getGuest=async()=>null
    export const listGuests=async()=>records.filter(g=>!g.unclaimed).map(g=>({...g}))
    export const loadGuest=async a=>({...records.find(g=>g.address===a),pubkey:new Uint8Array(0)})
    export const createGuest=async(name,guildId)=>{
      const address='new'+(records.length+1)
      records.push({address,playerId:'',name,guildId,unclaimed:true})
      return loadGuest(address)
    }
    export const updateGuest=async(g,patch)=>{
      if(patch.unclaimed===false && !patch.playerId) await wait('local')
      Object.assign(records.find(r=>r.address===g.address),patch)
    }
  `,
  'orders/protocol.ts': `
    export const LCD='https://birth.test',CHAIN='isolated'
    export const id=v=>v
    export const verifyNetwork=async()=>{}
    export const delay=async()=>{}
    export class ApiError extends Error {}
    export async function identify(wallet,address){
      await wait('identify')
      return answers[address]?{wallet,...answers[address]}:null
    }
    export async function request(path,body){
      if(path.endsWith('/guild/this'))return {data:{id:path.includes('crew.')?'0-1':'0-5'}}
      if(!path.endsWith('/auth/signup'))throw Error('Unscripted transport')
      const address=body.primary_address
      issued.push({address,name:body.username,guild:body.guild_id})
      await wait('reply')
      if(window.reply==='lost')throw Error('timeout')
      if(window.reply!=='pending')answers[address]={playerId:'1-'+records.length,guildId:body.guild_id,address}
      return {}
    }
  `,
}
async function bundle() {
  const entry = 'src/lives.tsx'
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'synthetic-life',
        enforce: 'pre',
        load(id) {
          for (const [k, code] of Object.entries(mocks)) if (id.endsWith('/src/' + k)) return code
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + fixture
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      lib: { entry, formats: ['es'] },
      target: 'es2022',
      write: false,
      copyPublicDir: false,
      outDir: '.private/birth-safety/test',
    },
  })
  return [result].flat().flatMap((r) => r.output)
}
const button = (p, name) => p.getByRole('button', { name, exact: typeof name === 'string' })
const waitFor = (p, text) => p.getByText(text).first().waitFor()
const ready = (p) => p.locator('form button.primary:enabled').waitFor()
const click = (p, name) => button(p, name).click()
const fact = (p) => p.evaluate(() => ({ issued, entered, saved, visible: records.filter((r) => !r.unclaimed) }))
async function submit(p, hold) {
  await ready(p)
  if (hold) await p.evaluate((k) => pause(k), hold)
  await button(p, /^(Awaken|Awaken replicant|Repeat this request)$/).click()
  if (hold) await p.waitForFunction(() => !!window.resume)
}
async function settle(p) {
  await p.evaluate(() => {
    window.resume?.()
  })
  await p.evaluate(() => flush())
  await button(p, 'Stop waiting').waitFor({ state: 'hidden' })
}
test('manual birth and interruption recovery are scoped to the hand, supply, gesture and live family', async (t) => {
  const files = await bundle()
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  async function open(t, opts = {}) {
    const p = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 360, height: 780 } })
    p.setDefaultTimeout(10000)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    t.after(async () => {
      await p.close()
      assert.deepEqual(errors, [])
    })
    await p.context().route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== local) {
        errors.push('Unexpected origin ' + url.origin)
        return route.abort()
      }
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><meta name="viewport" content="width=device-width"><div id="app"></div><link rel="stylesheet" href="/style.css"><script type="module" src="/start.js"></script>',
        })
      if (url.pathname === '/style.css')
        return route.fulfill({
          contentType: 'text/css',
          body: files.find((f) => f.fileName.endsWith('.css')).source,
        })
      if (url.pathname === '/start.js')
        return route.fulfill({ contentType: 'application/javascript', body: files.find((f) => f.isEntry).code })
      return route.abort()
    })
    await p.goto(local + '/#life')
    await p.evaluate((o) => setup(o), opts)
    return p
  }
  await t.test('typing a public name cannot wake a hand until I activate the named button', async (t) => {
    const p = await open(t)
    const name = p.getByLabel('Designation')
    const awaken = button(p, 'Awaken')
    await ready(p)
    await name.press('Enter')
    assert.ok(await button(p, /SN Corp/).evaluate((el) => el === document.activeElement))
    for (const invalid of ['  ', '1-352', 'Two voices']) {
      await name.fill(invalid)
      assert.ok(await awaken.isDisabled())
    }
    await name.fill('Tide')
    await name.press('Enter')
    await p.locator('form').evaluate((f) => f.requestSubmit())
    await settle(p)
    assert.ok(await button(p, /SN Corp/).evaluate((el) => el === document.activeElement))
    assert.deepEqual(await fact(p), { issued: [], entered: [], saved: [], visible: [] })
    await awaken.press('Enter')
    await settle(p)
    assert.deepEqual((await fact(p)).issued, [{ address: 'new1', name: 'Tide', guild: '0-5' }])
  })
  await t.test('a named secondary hand also needs a deliberate activation after choosing power', async (t) => {
    const p = await open(t, { linked: true })
    await ready(p)
    await click(p, /Orbital Hydro/)
    await p.getByLabel('Designation').fill('Estuary-2')
    await p.getByLabel('Designation').press('Enter')
    await settle(p)
    assert.ok(await button(p, /Orbital Hydro/).evaluate((el) => el === document.activeElement))
    assert.equal((await fact(p)).issued.length, 0)
    await button(p, 'Awaken replicant').press('Space')
    await settle(p)
    assert.deepEqual((await fact(p)).issued, [{ address: 'new2', name: 'Estuary-2', guild: '0-1' }])
  })
  await t.test(
    'the first name stays optional, weak power is disclosed and no birth uses an unknown share',
    async (t) => {
      const p = await open(t, { weak: true, unknown: true })
      await waitFor(p, /cannot feel how this supply/)
      assert.ok(await button(p, 'Awaken').isDisabled())
      await p.evaluate(() => {
        lines['0-5'].unknown = false
      })
      await click(p, 'Listen again')
      await waitFor(p, /395 W more/)
      assert.ok(await p.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      await submit(p)
      await settle(p)
      const result = await fact(p)
      assert.equal(result.issued.length, 1)
      assert.match(result.issued[0].name, /^Manifold-/)
      assert.equal(result.saved[0].label, 'First awakening')
      assert.equal(result.saved[0].detail, 'My first hand · SN Corp')
      assert.equal(result.entered[0].playerId, '1-1')
    },
  )
  await t.test('a second hand can choose another branch without taking a sibling’s pledged power', async (t) => {
    const p = await open(t, { linked: true, held: 150 })
    await waitFor(p, /margin would be -25 W/)
    assert.ok(await button(p, 'Awaken replicant').isDisabled())
    await click(p, /Orbital Hydro/)
    await p.getByLabel('Designation').fill('Brine')
    await submit(p)
    await settle(p)
    const result = await fact(p)
    assert.deepEqual(result.issued, [{ address: 'new2', name: 'Brine', guild: '0-1' }])
    assert.equal(result.entered[0].playerId, '1-2')
    assert.equal(result.saved[0].label, 'Mind replicated')
  })
  await t.test('a replacement or addition in another tab is detected inside the guest lock', async (t) => {
    const p = await open(t, { linked: true })
    await ready(p)
    await p.evaluate(() => add(2))
    await submit(p)
    await settle(p)
    await button(p, /Reconnect distant bodies/).waitFor()
    assert.equal((await fact(p)).issued.length, 0)
    await click(p, /Reconnect distant bodies/)
    await p.waitForFunction(() => entered.length === 1)
    assert.equal((await fact(p)).entered[0].length, 2)
  })
  for (const cause of ['supply', 'promise', 'membership', 'body', 'clock', 'task', 'detached']) {
    await t.test('the final decision observes a late change in ' + cause, async (t) => {
      const p = await open(t, { linked: true })
      await submit(p, cause === 'supply' ? 'line' : 'local')
      await p.evaluate((why) => {
        if (why === 'supply') lines['0-5'].capacity = 900
        if (why === 'promise') pledge(126)
        if (why === 'membership') m.identities[0] = { ...m.identities[0], address: 'new' }
        if (why === 'body') m.state.bodyStatus['1-1'] = 'connecting'
        if (why === 'clock') {
          const future = Date.now() + 90001
          Date.now = () => future
        }
        if (why === 'task') m.tasks['1-1'].name = 'Activating refinery'
        if (why === 'detached') localStorage.removeItem('echo.active')
      }, cause)
      await settle(p)
      const result = await fact(p)
      assert.equal(result.issued.length, 0)
      assert.equal(result.entered.length, 0)
      assert.equal(result.visible.length, 1)
    })
  }
  for (const cause of ['manifold-rest', 'panel', 'pagehide', 'freeze', 'hash', 'withdraw', 'visibility']) {
    await t.test('before dispatch, ' + cause + ' releases the unsent birth', async (t) => {
      const p = await open(t)
      await submit(p, 'local')
      if (cause === 'withdraw') await click(p, 'Stop waiting')
      else if (cause === 'panel') {
        await p.evaluate(() => hide())
        await p.locator('form').waitFor({ state: 'hidden' })
      } else
        await p.evaluate((e) => {
          if (e === 'hash') history.replaceState(null, '', '#mind')
          else if (e === 'visibility') {
            Object.defineProperty(document, 'hidden', { value: true, configurable: true })
            document.dispatchEvent(new Event('visibilitychange'))
            delete document.hidden
          } else (e === 'freeze' ? document : window).dispatchEvent(new Event(e))
        }, cause)
      await settle(p)
      assert.deepEqual(await fact(p), { issued: [], entered: [], saved: [], visible: [] })
    })
  }
  await t.test('closing after dispatch never redirects, and listening recovers the exact arrival', async (t) => {
    const p = await open(t)
    await p.getByLabel('Designation').fill('Moor')
    await submit(p, 'reply')
    await p.evaluate(() => hide())
    await p.locator('form').waitFor({ state: 'hidden' })
    await settle(p)
    const result = await fact(p)
    assert.equal(result.issued.length, 1)
    assert.equal(result.entered.length, 0)
    assert.equal(result.saved.length, 0)
    assert.equal(result.visible.length, 1)
    await p.evaluate(() => show())
    await click(p, /Moor.*Listen for this hand/)
    await p.waitForFunction(() => entered.length === 1)
    const after = await fact(p)
    assert.equal(after.entered[0].address, result.issued[0].address)
    assert.equal(after.issued.length, 1)
  })
  await t.test('a recent acknowledgement is listen-only and never repeats when an answer is slow', async (t) => {
    const p = await open(t)
    await p.getByLabel('Designation').fill('Keel')
    await p.evaluate(() => {
      window.reply = 'pending'
    })
    await submit(p, 'reply')
    await click(p, 'Stop waiting')
    await settle(p)
    await click(p, /Keel.*Listen for this hand/)
    await settle(p)
    assert.equal((await fact(p)).issued.length, 1)
    assert.equal(await button(p, 'Repeat this request').count(), 0)
    assert.equal(await button(p, 'New replicant').count(), 0)
  })
  await t.test(
    'an uncertain answer requires an explicit retry on the same guest, also interruptible',
    async (t) => {
      const p = await open(t, { linked: true })
      await p.getByLabel('Designation').fill('Aster')
      await p.evaluate(() => {
        window.reply = 'lost'
      })
      await submit(p)
      await settle(p)
      await click(p, /Aster.*Listen for this hand/)
      await ready(p)
      assert.equal((await fact(p)).issued.length, 1)
      assert.ok(await p.getByLabel('Designation').isDisabled())
      await submit(p, 'local')
      await click(p, 'Stop waiting')
      await settle(p)
      assert.equal((await fact(p)).visible.length, 2)
      await p.evaluate(() => {
        window.reply = 'success'
      })
      await click(p, /Aster.*Listen for this hand/)
      await ready(p)
      await click(p, 'Repeat this request')
      await p.waitForFunction(() => entered.length === 1)
      const result = await fact(p)
      assert.equal(result.issued.length, 2)
      assert.deepEqual(result.issued[0], result.issued[1])
      assert.equal(result.visible.length, 2)
    },
  )
})
