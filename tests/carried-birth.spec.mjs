// Use the actual browser lock, growth policy, nursery and carried status.
// A fake call records attempts. This page has no path to guest storage or a guild.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { build } from 'vite'
const mount = `
import {createRoot} from 'react-dom/client'
import {flushSync} from 'react-dom'
import { useInvitation } from './invitation'
import { invite } from './growth'
import { openingFor } from './next-hand'
import SecondName from './second-name'
import { CHAIN } from './orders/protocol'
import './inheritance.css'
const root=createRoot(document.getElementById('test'))
const parent='1-7',child='1-98', origin='0-5'
localStorage.setItem('echo.active',JSON.stringify('linked'))
const events=window.log=[]
const players=id=>({id,name:id,guildId:origin,load:id===child?25:575,capacity:3600,powerVerified:true,
  observedAt:Date.now(),personalCapacity:0,substationId:'4-1',planetId:id===parent?'2-1':id===child?'':'2-2',
  structs:id===parent?[{id:window.machine||'5-6',type:14,built:true,online:!window.credit,hp:5,locationId:'2-1'}]:[],
  mine:{progress:window.credit?1:0,solvedToday:!!window.credit,structId:window.machine||'5-6',online:!window.credit},refine:{},deadline:window.deadline})
window.deadline=Math.floor(Date.now()/1000)+86400
window.fetch=async url=>{
 if(url.endsWith('guild/0-5'))return Response.json({Guild:{id:origin,entrySubstationId:'4-1'}})
 if(!url.endsWith('substation/4-1'))throw Error('Unexpected read')
 return Response.json({Substation:{id:'4-1',deletion_pending:false},gridAttributes:{
   capacity:window.family?8000000:4000000,load:0,connectionCount:window.family?2:1,connectionCapacityMaximum:'0',connectionCapacity:3600000}})
}
function View(){
 const [room,go]=useState('inheritance'),[,paint]=useState(0)
 const update=()=>paint(v=>v+1)
 window.redraw=()=>flushSync(update)
 const ids=window.family?[...window.family]:[parent]
 if(window.engaged)ids.push(child)
 const hands=ids.map((id,slot)=>({id,slot,name:id===parent?'Tide':'Sea',body:id===child&&!window.witness?undefined:players(id),free:2800,reserved:0}))
 const m={
  identities:ids.map(playerId=>({playerId,address:'mock',guildId:origin})), own:true,preview:false,
  state:{chainId:CHAIN,bodyStatus:Object.fromEntries(ids.map(id=>[id,'live'])),time:new Date().toISOString(),bodies:Object.fromEntries(hands.map(h=>[h.id,h.body])),height:500},
  duties:{plans:{}},campaign:{fleets:{}},
  tasks:window.credit||window.paused?{}:{[parent]:{owner:{id:parent,planetId:'2-1'},name:'Extracting ore'}},
  conductor:{options:{reserve:100},shift:{},outstanding:()=>false},
  hearing:{active:true,enable(){},relayGate:{interrupt(){}},mix:{}},
  open:window.go=value=>{location.hash=value;go(value)},
  engage(identity){events.push('joined '+identity.playerId);window.engaged=true;update()},
  notify:msg=>events.push(msg),save:e=>events.push(e.label)
 }
 const b={m,hands,linked:true,now:Date.now(),choice:{plan:{reserve:120}},adjust:fn=>events.push(fn({}).roles[child])}
 const nursery=useInvitation(b,room)
 const strip=useCarriedBirth(b,nursery,room)
 const [opening,set]=useState()
 window.imagine=id=>{m.open('inhabit');set(openingFor(b,id))}
 const form=opening&&<SecondName being={b} nursery={nursery} opening={opening} close={()=>set(undefined)} slot={hands.length}/>
 const ask=keep=>nursery.ask(invite({origin,station:'4-1',parent,minimum:575,reserve:120,when:'mine',inherited:'mine',name:'Wander'},hands),keep)
 return <><b id="state">{nursery.rule?'waiting':nursery.answer?'answered':nursery.gate?'ready':'idle'}</b>
 <p>{nursery.note}</p><button onClick={()=>ask(true)}>Carry</button><button onClick={()=>ask(false)}>Stay</button>{strip}{form}</>
}
root.render(<View/>)
`
const orders = `
export const listGuests=async()=>(window.family||['1-7']).map(playerId=>({playerId,name:'older'})),orderError=()=> 'closed'
export async function joinGuest(name,guildId,x,family,guard){
 window.log.push('checked')
 await guard.check()
 if(window.block)await new Promise(done=>window.release=done)
 if(!guard.current())throw Error('Growth interrupted')
 window.log.push('sent')
 return {playerId:'1-98',guildId,name}
}`
async function stage(t) {
  const entry = 'src/carried-birth.tsx'
  const built = await build({
    configFile: false,
    logLevel: 'error',
    build: { lib: { entry, formats: ['es'] }, write: false, copyPublicDir: false },
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [
      {
        name: 'synthetic-nursery',
        enforce: 'pre',
        load(id) {
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + mount
          if (id.endsWith('/src/orders.ts')) return orders
          if (id.endsWith('/src/lineage.ts')) return 'export const entrust=()=>{}'
          if (id.endsWith('/src/hearing.ts'))
            return 'export const sound={call:(n,i)=>{window.log.push(n+i);return ()=>{}},reachEvent:(e,slot)=>window.log.push(e+slot)}'
          if (id.endsWith('/src/collective.ts')) return 'export const readPledges=()=>[],reserveFor=()=>0'
        },
      },
    ],
  })
  const files = [built].flat().flatMap((v) => v.output)
  const script = files.find((v) => v.isEntry).code
  const sheet = files.find((v) => v.fileName.endsWith('.css')).source
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  t.after(() => browser.close())
  const p = await browser.newPage({ viewport: { width: 320, height: 720 }, serviceWorkers: 'block' })
  const errors = []
  p.setDefaultTimeout(7000)
  p.on('pageerror', (e) => errors.push(e.message))
  const url = 'https://nursery.test/'
  await p.route('**/*', (r) => {
    const path = r.request().url()
    if (path === url)
      return r.fulfill({
        contentType: 'text/html',
        body: '<div id="test"></div><script type="module" src="/run.js"></script><style>' + sheet + '</style>',
      })
    if (path === url + 'run.js') return r.fulfill({ contentType: 'text/javascript', body: script })
    errors.push('Unexpected request')
    return r.abort()
  })
  const enter = async (keep) => {
    await p.goto('about:blank')
    await p.goto(url + '#inheritance')
    await p.locator('#state').filter({ hasText: 'ready' }).waitFor()
    await p.getByText(keep ? 'Carry' : 'Stay', { exact: true }).click()
    await p.getByText(/waiting for a new extraction/).waitFor()
    await p.evaluate(() => window.go('inhabit'))
  }
  return { p, enter, errors }
}
test('A carried invitation follows attention and can answer once, only after both credit and a live sighting', async (t) => {
  const { p, enter, errors } = await stage(t)
  await enter(true)
  const dock = p.locator('.in-thread')
  await dock.waitFor()
  assert.ok(await dock.evaluate((el) => el.getBoundingClientRect().right <= innerWidth + 1))
  assert.deepEqual(await p.evaluate(() => window.log), [])
  await p.evaluate(() => {
    window.credit = true
    window.go('autonomy')
  })
  await dock.getByText('Reaching').waitFor()
  assert.deepEqual(await p.evaluate(() => window.log), [
    'checked',
    'sent',
    'joined 1-98',
    'Mind replicated',
    'mine',
  ])
  await p.evaluate(() => {
    window.witness = true
    window.redraw()
  })
  await dock.getByText('Answered').waitFor()
  await p.evaluate(() => window.go('inhabit'))
  await p.waitForTimeout(1450)
  assert.deepEqual(await p.evaluate(() => window.log.slice(5)), ['arrival1'])
  await dock.getByRole('button').click()
  assert.equal(new URL(p.url()).hash, '#inheritance')
  assert.deepEqual(errors, [])
})
test('Leaving a local invitation, hiding a portable one, rest and delayed withdrawal all stop the original call', async (t) => {
  const { p, enter, errors } = await stage(t)
  for (const how of ['local', 'hidden', 'rest', 'dream', 'withdraw']) {
    await enter(how !== 'local')
    if (how !== 'local') {
      await p.evaluate(() => {
        window.block = true
        window.credit = true
        window.redraw()
      })
      await p.waitForFunction(() => !!window.release)
      if (how === 'withdraw') await p.getByRole('button', { name: 'Withdraw invitation' }).click()
      else
        await p.evaluate((mode) => {
          if (mode === 'rest') dispatchEvent(new Event('manifold-rest'))
          if (mode === 'dream') window.go('dream')
          if (mode === 'hidden') {
            Object.defineProperty(document, 'hidden', { value: true, configurable: true })
            document.dispatchEvent(new Event('visibilitychange'))
            delete document.hidden
          }
        }, how)
      await p.evaluate(() => window.release())
    } else
      await p.evaluate(() => {
        window.credit = true
        window.redraw()
      })
    await p.locator('.in-thread').waitFor({ state: 'detached' })
    await p.waitForTimeout(120)
    assert.deepEqual(
      await p.evaluate(() => window.log.filter((v) => v === 'sent' || v.startsWith('joined'))),
      [],
      how,
    )
  }
  assert.deepEqual(errors, [])
})
test('a second name stays local until a deliberate invitation for this exact turn', async (t) => {
  const { p, errors } = await stage(t)
  await p.goto('https://nursery.test/#inheritance')
  await p.locator('#state').filter({ hasText: 'ready' }).waitFor()
  await p.evaluate(() => window.imagine())
  await p.getByLabel('Second name', { exact: true }).fill('Rain')
  const send = p.getByRole('button', { name: 'Invite after this cut' })
  await p.locator('.sn-power').waitFor()
  assert.ok(await send.isEnabled())
  await p.evaluate(() => {
    window.paused = true
    window.redraw()
  })
  assert.ok(await send.isDisabled())
  await p.evaluate(() => {
    window.paused = false
    window.redraw()
  })
  assert.ok(await send.isEnabled())
  await p.evaluate(() => {
    window.credit = true
    window.redraw()
  })
  await p.getByText('This turn changed.', { exact: false }).waitFor()
  assert.ok(await send.isDisabled())
  assert.equal(await p.getByText('Invite one hand now').count(), 0)
  assert.deepEqual(await p.evaluate(() => window.log), [])
  await p.getByRole('button', { name: 'Return' }).click()
  await p.evaluate(() => {
    window.credit = false
    window.redraw()
  })
  await p.evaluate(() => window.imagine())
  await p.getByLabel('Second name', { exact: true }).fill('Rain')
  await send.click()
  const strip = p.getByRole('complementary', { name: 'One birth' })
  await strip.waitFor()
  assert.doesNotMatch(await strip.innerText(), /61 min/)
  await p.evaluate(() => {
    window.machine = '5-88'
    window.credit = true
    window.redraw()
  })
  await strip.waitFor({ state: 'detached' })
  assert.deepEqual(await p.evaluate(() => window.log.filter((x) => x === 'sent')), [])
  assert.deepEqual(errors, [])
})
test('the same hand can invite after a new step or explicitly invite now on an already earned one', async (t) => {
  const { p, errors } = await stage(t)
  for (const paid of [false, true]) {
    await p.goto('about:blank')
    await p.goto('https://nursery.test/#inheritance')
    await p.locator('#state').filter({ hasText: 'ready' }).waitFor()
    await p.evaluate((v) => {
      window.credit = v
      window.redraw()
    }, paid)
    await p.evaluate(() => window.imagine())
    await p.getByLabel('Second name', { exact: true }).fill('Rain')
    await p.getByRole('button', { name: paid ? 'Invite one hand now' : 'Invite after this cut' }).click()
    if (!paid) {
      await p.getByText(/waiting for a new extraction/).waitFor()
      assert.deepEqual(await p.evaluate(() => window.log), [])
      await p.evaluate(() => {
        window.paused = true
        window.redraw()
      })
      assert.equal(await p.locator('#state').textContent(), 'waiting')
      await p.evaluate(() => {
        window.credit = true
        window.redraw()
      })
    }
    await p.getByText('Reaching', { exact: true }).waitFor()
    assert.deepEqual(await p.evaluate(() => window.log.slice(0, 3)), ['checked', 'sent', 'joined 1-98'])
  }
  assert.deepEqual(errors, [])
})
test('I hear a later name from its new direction, keep the parent, and lose the offer if the family shifts', async (t) => {
  const { p, errors } = await stage(t)
  await p.goto('https://nursery.test/#inheritance')
  await p.locator('#state').filter({ hasText: 'ready' }).waitFor()
  await p.evaluate(() => {
    window.credit = true
    window.family = ['1-7', '1-9']
    window.redraw()
  })
  await p.locator('#state').waitFor()
  await p.evaluate(() => window.imagine())
  const panel = p.getByRole('region', { name: 'Imagine hand 03' })
  await panel.waitFor()
  await panel.getByLabel('Next name').fill('Tide')
  const send = panel.getByRole('button', { name: 'Invite one hand now' })
  await panel.getByText(/already carries/).waitFor()
  assert.ok(await send.isDisabled())
  await panel.getByLabel('Next name').fill('Lake')
  await panel.getByRole('button', { name: 'Hear both names' }).click()
  await p.waitForFunction(() => window.log.length === 2)
  assert.deepEqual(await p.evaluate(() => window.log), ['Sea1', 'Lake2'])
  assert.ok(await send.isEnabled())
  await p.evaluate(() => {
    window.family.reverse()
    window.redraw()
  })
  await panel.getByText(/This turn changed/).waitFor()
  assert.ok(await send.isDisabled())
  await panel.getByRole('button', { name: 'Return' }).click()
  await p.evaluate(() => window.imagine('1-9'))
  await panel.getByLabel('Next name').fill('Lake')
  await send.click()
  await p.getByText('Reaching', { exact: true }).waitFor()
  assert.deepEqual(await p.evaluate(() => window.log.slice(2, 5)), ['checked', 'sent', 'joined 1-98'])
  assert.deepEqual(errors, [])
})
