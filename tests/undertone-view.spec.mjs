// A temporary browser, two invented readings and an audio sink. All routes
// below are intercepted, including fonts, art and anonymous statistics.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'

const host = 'https://undertone.test'
const fixture = `
import {createRoot} from 'react-dom/client'
import {MindContext} from './model'
import {UndertoneDoor as Door} from './undertone-door'
import './style.css'
import './becoming.css'
window.appearances=[]
window.audio=[]
window.closures=[]
window.traffic=[]
window.options={}
const gate={}
const root=createRoot(document.getElementById('app'))
const id='1-12',fixtureGuild='0-5'
const saved=Date.now
Date.now=()=>saved()+(window.options.offset||0)
// Keep the normal watch cadence and cancellation logic, but allow a
// test to release the next scheduled round while advancing local time.
const later=window.setTimeout.bind(window),cancel=window.clearTimeout.bind(window)
let nextRead
window.setTimeout=(f,delay,...args)=>{
  if(window.options.manual&&(delay===20000||delay===45000)){
     if(nextRead)throw Error('overlapping requests')
     nextRead={f,delay}
     return -500
  }
  return later(f,delay,...args)
}
window.clearTimeout=(id)=>{if(id===-500)nextRead=undefined;else cancel(id)}
window.advance=async()=>{
 const {f,delay}=nextRead
 nextRead=undefined
 window.options.offset=(window.options.offset||0)+delay
 window.options.step=(window.options.step||0)+1
 await f()
}
window.scheduled=()=>!!nextRead
let active=false
window.show=(state={})=>{
 Object.assign(window.options,state)
 const o=window.options
 const bodies=[{id,guildId:fixtureGuild,name:'Sable',planetName:'Sable',height:o.done?10008:10000,observedAt:Date.now(),
  mine:{online:true,structId:'5-22'},refine:{online:false},structs:[{id:'5-10',name:'Pursuit Fighter',built:!!o.done,hp:o.done?3:0}]}]
 const identities=o.public?[]:[{playerId:id,guildId:fixtureGuild,wallet:'guest',address:'synthetic'}]
 const m={state:{bodyStatus:{[id]:'live'},bodies:{[id]:bodies[0]},player:bodies[0]},identities,preview:!!o.preview,
 open:where=>{window.appearances.push(where);window.show({door:where!=='undertone'})},
 issue:()=>{throw Error('no orders')},
 hearing:{active,enable(){active=true;window.show()},mix:{still:!!o.still,level:.6,width:1,pitch:1},
 relayGate:gate,scanning:o.scan,caption:o.alert?{priority:91}:undefined}}
 const being={m,now:Date.now(),hands:bodies.map(body=>({id,name:body.name,body})),linked:!o.public&&!o.preview}
 root.render(<MindContext.Provider value={m}>
 <div style={{'--drive':'#90ecdb'}} className="becoming be-still"><div className="be-top"><span>MANIFOLD</span><span>Undertone</span></div>
 <div className="be-scroll">{o.door?<Door/>:<Undertone being={being} quiet={!o.move}/>}</div></div></MindContext.Provider>)
}
window.show()
`
const mock = {
  'hearing.ts': `
  export const sound={ctx:{state:'running',
    createBuffer:(ch,n)=>({getChannelData:()=>new Float32Array(n)}),
    createBufferSource:()=>({playbackRate:{},connect(p){this.p=p;return p},start(){window.audio.push(this.p.pan.value)},stop(){window.closures.push(1)},disconnect(){}}),
    createStereoPanner:()=>({pan:{},connect(){},disconnect(){}})
  },outer:{}}
 `,
  'orders.ts': `
 export async function guildWorkRead(player,guild,scope,signal){
   window.traffic.push([player,guild,scope])
   if(window.options.broken || window.options.noPage && scope==='guild')throw Error('unavailable')
   const row=(object_id,player_id,category)=>({object_id,player_id,category,block_start:'9810',challenge:'do-not-store'})
   const hand=[row('5-10','1-12','BUILD'),row('5-22','1-12','MINE')]
   const opts=window.options
   if(opts.manual){
     const step=opts.step||0
     const ring=(n,k='MINE',start='9800',slot=n)=>({...row('5-'+slot,'1-'+n,k),block_start:String(start)})
     const sequence=[
       [ring(16),ring(17),ring(18),ring(21,'REFINE',9900)],
       [ring(17),ring(18),ring(21,'REFINE',10003),ring(31,'BUILD',10004)],
       [ring(16),ring(18),ring(21,'REFINE',10003),ring(31,'BUILD',10004)],
       [ring(23,'BUILD',10029),ring(24,'BUILD',10029),ring(25,'BUILD',10029)],
       [],[]
     ]
     const view=sequence[step]
     const field=view?[...hand,...view,ring(19,'RAID')].map(v=>v.category==='RAID'?{...v,object_id:'9-19'}:v):
       Array.from({length:100},(_,i)=>ring(2000+i%51,i<91?'BUILD':'MINE',9200+i,3000+i))
     const height=String(10000+10*(step===5?4:step))
     return {data:scope==='hand'?hand:field,meta:{chain_id:'structstestnet-111',data_ready:true,models:{work:{height,ready:true}},required_models:['work'],height,indexed_height:height,observed_tip:height}}
   }
   const rows=scope==='hand'?hand:[...hand,row('5-14','1-16','REFINE'),row('9-55','1-58','RAID'),row('5-15','1-19','BUILD')]
   return {data:rows,meta:{chain_id:'structstestnet-111',data_ready:true,models:{work:{height:'10000',ready:true}},required_models:['work'],height:'10000',indexed_height:'10000',observed_tip:'10001'}}
 }`,
}
async function bundle() {
  const entry = 'src/undertone.tsx'
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'isolated-undertone',
        enforce: 'pre',
        load(id) {
          for (const [name, value] of Object.entries(mock)) if (id.endsWith('/src/' + name)) return value
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + fixture
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      target: 'es2022',
      write: false,
      lib: { entry, formats: ['es'] },
      copyPublicDir: false,
      outDir: '.private/undertone-probe/site',
    },
  })
  return [result].flat().flatMap((r) => r.output)
}
const find = (p, name) => p.getByRole('button', { name, exact: typeof name === 'string' })
const click = (p, name) => find(p, name).click()
const shows = (p, label) => p.getByText(label).first().waitFor()
const state = (p, v) => p.evaluate((v) => window.show(v), v)
async function fits(p, label) {
  const overflow = await p.evaluate(async () => {
    await document.fonts.ready
    const root = document.querySelector('.be-scroll')
    return [root, ...root.querySelectorAll('select,button,article,.un-caption')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return (
          r.width &&
          (r.left < -1 || r.right > innerWidth + 1 || (el === root && el.scrollWidth > el.clientWidth + 1))
        )
      })
      .map((el) => el.textContent.slice(0, 34))
  })
  assert.deepEqual(overflow, [], label)
  if (process.env.UNDERTONE_SCREENSHOTS === '1')
    await p.screenshot({ path: '.private/undertone-probe/' + label + '.png' })
}
async function rehearsal(t) {
  let draw = '125555500'
  const files = await bundle(),
    entry = files.find((v) => v.isEntry),
    css = files.find((v) => v.fileName.endsWith('.css'))
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const errors = [],
    reads = []
  const context = await browser.newContext({
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    viewport: { width: 390, height: 844 },
  })
  await context.routeWebSocket('**/*', (s) => {
    errors.push('socket')
    s.close()
  })
  await context.route('**/*', (route) => {
    const req = route.request(),
      u = new URL(req.url())
    if (req.method() !== 'GET' || req.headers()['authorization'] || req.postData() || req.headers()['cookie']) {
      errors.push('unexpected request ' + u.href)
      return route.abort()
    }
    if (u.origin === host) {
      if (u.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body:
            '<!doctype html><link rel="stylesheet" href="/' +
            css.fileName +
            '"><div id="app"></div><script type="module" src="/' +
            entry.fileName +
            '"></script>',
        })
      const file = files.find((f) => '/' + f.fileName === u.pathname)
      if (file)
        return route.fulfill({
          contentType: file.isEntry ? 'application/javascript' : 'text/css',
          body: file.code ?? file.source,
        })
      if (u.pathname === '/art/veil.webp') return route.fulfill({ status: 204 })
    }
    if (
      u.href === 'https://beta.playstructs.com/api/guild/0-5/power/stats' ||
      u.href === 'https://crew.oh.energy/api/guild/0-1/power/stats'
    ) {
      if (req.headers()['referer']) errors.push('public referrer')
      reads.push(u.pathname)
      return route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        json: {
          success: true,
          data: { guild_id: u.pathname.split('/')[3], total_load_p: draw, total_capacity_p: '225666600' },
        },
      })
    }
    errors.push('unhandled request ' + u.href)
    return route.abort()
  })
  const p = await context.newPage()
  p.setDefaultTimeout(4500)
  p.on('pageerror', (err) => errors.push(err.stack))
  t.after(() => {
    if (errors.length) console.log(errors)
  })
  p.on('console', (c) => {
    if (c.type() === 'error') console.log(c.text())
  })
  await p.goto(host)
  await shows(p, 'Listen for 5 min')
  return {
    p,
    reads,
    errors,
    setDraw: (value) => {
      draw = String(value)
    },
  }
}
test('observe, isolate and release a guild without an order, including missing readings and mobile', async (t) => {
  const { p, reads, errors } = await rehearsal(t)
  await fits(p, 'ready390')
  assert.deepEqual(reads, [])
  assert.deepEqual(await p.evaluate(() => window.traffic), [])
  await p.evaluate(() => localStorage.setItem('echo.voices.1-12.0-5.muted', '["1-19"]'))
  await state(p, { door: true })
  await click(p, /Undertone/)
  await click(p, 'Listen for 5 min')
  await shows(p, /Guild load · 125,555.5 W/)
  await shows(p, /2 other hands/)
  assert.deepEqual((await p.evaluate(() => window.traffic)).sort(), [
    ['1-12', '0-5', 'guild'],
    ['1-12', '0-5', 'hand'],
  ])
  await p.waitForFunction(() => window.audio.includes(0))
  await fits(p, 'live390')
  await click(p, 'Beyond')
  await click(p, /Refining/)
  await p.waitForFunction(() => window.audio.some((x) => x > 0))
  await p.waitForFunction(() => window.closures.length > 0)
  await click(p, 'Within')
  await click(p, /Mining/)
  await p.waitForFunction(() => window.audio.some((x) => x < 0))
  await state(p, { alert: true })
  await shows(p, 'I yield to my hands.')
  const heard = await p.evaluate(() => window.audio.length)
  await p.waitForTimeout(350)
  assert.equal(await p.evaluate(() => window.audio.length), heard)
  await state(p, { alert: false, done: true })
  await shows(p, /I saw the frame/)
  await click(p, /Follow Sable/)
  await shows(p, /My hand has its own complete reading/)
  await click(p, 'Return to the guild sample')
  await click(p, 'Mute watch')
  await click(p, 'Expand field')
  await p.setViewportSize({ width: 320, height: 700 })
  await fits(p, 'wide320')
  await click(p, 'Show details')
  await click(p, 'Together')
  await click(p, /Mining/)
  await p.setViewportSize({ width: 1360, height: 920 })
  await state(p, { move: true })
  await p.evaluate(() => (document.querySelector('.be-scroll').scrollTop = 0))
  await fits(p, 'live1360')
  await click(p, 'End watch')
  await shows(p, 'Watch ended.')
  await state(p, { noPage: true, move: false })
  await click(p, 'Watch silently')
  await shows(p, /Only one hand/)
  await p.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await shows(p, 'Listen for 5 min')
  await state(p, { broken: true })
  await click(p, 'Watch silently')
  await shows(p, /can only count my own/)
  await shows(p, /1 signal/)
  await state(p, { offset: 310000 })
  await shows(p, /five-minute watch has ended/)
  await state(p, { preview: true, broken: false, noPage: false })
  await shows(p, /Only public power/)
  const old = await p.evaluate(() => window.traffic.length)
  await p.getByRole('combobox').selectOption('0-1')
  await click(p, 'Watch silently')
  await shows(p, /Guild load · 125,555.5 W/)
  assert.equal(reads.at(-1), '/api/guild/0-1/power/stats')
  await fits(p, 'public1360')
  assert.equal(await p.evaluate(() => window.traffic.length), old)
  await p.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await shows(p, 'Listen for 5 min')
  assert.equal(
    await p.evaluate(() => Object.values(localStorage).some((v) => /do-not-store|synthetic|10000/.test(v))),
    false,
  )
  assert.deepEqual(errors, [])
})

test('the guild pattern game follows a voice, a task, a wave and public draw using the ordinary watch alone', async (t) => {
  const { p, reads, errors, setDraw } = await rehearsal(t)
  const noSecrets = async () => {
    const text = await p.locator('.un-focus').innerText()
    assert.doesNotMatch(text, /1-16|1-17|1-18|5-21|do-not-store|synthetic|structstestnet|credential|transaction/i)
  }
  const advance = async () => {
    const old = reads.length
    await p.evaluate(() => window.advance())
    assert.equal(reads.length, old + 1)
  }
  const privateReads = () => p.evaluate(() => window.traffic.length)
  await p.evaluate(() => localStorage.setItem('echo.voices.1-12.0-5.muted', '["1-19"]'))
  await state(p, { manual: true })
  await click(p, 'Watch silently')
  await shows(p, '4 other hands')
  await click(p, 'Follow a pattern')
  await shows(p, 'A field of strangers.')
  await shows(p, '3 voices · Mining · one cycle')
  await noSecrets()
  await fits(p, 'pattern390')
  assert.deepEqual(await p.evaluate(() => window.audio), [])
  await click(p, 'Voice')
  await shows(p, 'Voice 1 comes through.')
  await click(p, 'Listen')
  await p.waitForFunction(() => window.audio.some((n) => n > 0 && n < 0.86))
  await shows(p, 'Five taps · Voice 1 · Stone')
  await click(p, '55%')
  await click(p, 'Out of view')
  await shows(p, 'Voice 1 · Out of view · 55%')
  await click(p, 'Compare by ear')
  await shows(p, 'Which one repeats?')
  assert.ok(await find(p, 'First · Voice 1').isDisabled())
  await fits(p, 'practice390')
  await p.waitForFunction(() => !document.querySelector('.un-pairs button')?.disabled, undefined, {
    timeout: 8000,
  })
  await p.keyboard.press('ArrowRight')
  await shows(p, 'of 1 recognized')
  await click(p, 'Another pair')
  await shows(p, 'Which one repeats?')
  await click(p, 'End practice')
  await shows(p, 'Voice 1 · Out of view · 55%')
  await click(p, 'Wave')
  await shows(p, 'A shared start.')
  await click(p, 'Task')
  await click(p, 'Draw')
  assert.equal(reads.length, 1)
  assert.equal(await privateReads(), 2)
  await advance()
  await shows(p, 'Voice 1 is out of view.')
  await shows(p, 'I heard it coming.')
  await shows(p, '1 of 1 matched.')
  await click(p, '95%')
  await click(p, 'In view')
  await advance()
  await shows(p, 'Voice 1 returns.')
  await shows(p, '2 of 2 matched.')
  await noSecrets()
  await fits(p, 'return390')
  await click(p, 'Task')
  await shows(p, 'The same task returns.')
  await click(p, 'In view')
  await advance()
  await shows(p, 'The task faded.')
  await shows(p, 'I was surprised.')
  await click(p, 'Wave')
  await shows(p, 'A shared start.')
  await p.setViewportSize({ width: 1370, height: 945 })
  await p.evaluate(() => (document.querySelector('.be-scroll').scrollTop = 0))
  await fits(p, 'pattern1370')
  await click(p, 'At least half')
  await advance()
  await shows(p, 'The wave faded.')
  await click(p, 'Chorus')
  await shows(p, 'No other voices in view.')
  await click(p, 'No entrance')
  await advance()
  await shows(p, 'The trace breaks.')
  await shows(p, '1 guess set aside.')
  await advance()
  await shows(p, '51 voices · 100 tasks')
  await noSecrets()
  await state(p, { move: true })
  await fits(p, 'full1370')
  const shell = p.locator('.un-shell canvas')
  await p.waitForFunction(() => {
    const c = document.querySelector('.un-shell canvas')
    return (
      c &&
      c
        .getContext('2d')
        .getImageData(0, 0, c.width, c.height)
        .data.some((v) => v > 0)
    )
  })
  const center = await shell.evaluate((c) => {
    const angle = Math.PI * 2 * ((9 * 0.61803398875) % 1) - Math.PI / 2
    return {
      x: c.clientWidth * (0.5 + (Math.cos(angle) * 205) / 566),
      y: c.clientHeight * (0.5 + (Math.sin(angle) * 205) / 502),
    }
  })
  await shell.click({ position: center })
  await shows(p, 'Voice 9 comes through.')
  await p.setViewportSize({ width: 320, height: 700 })
  await fits(p, 'full320')
  await click(p, 'Hear again')
  await p.waitForTimeout(150)
  await state(p, { alert: true })
  await p.waitForTimeout(250)
  const early = await p.evaluate(() => window.audio.length)
  await p.waitForTimeout(300)
  assert.equal(await p.evaluate(() => window.audio.length), early)
  await state(p, { alert: false, move: false })
  await click(p, 'Return to field')
  await shows(p, 'Last exercise')
  await click(p, 'Follow a pattern')
  await shows(p, 'A field of strangers.')
  assert.equal(await p.getByText('1 guess set aside.').count(), 0)
  assert.equal(reads.length, 7)
  assert.equal(await privateReads(), 14)
  await p.evaluate(() => {
    localStorage.setItem('echo.voices.1-12.0-5.muted', '["1-19","1-20"]')
    window.dispatchEvent(new StorageEvent('storage', { key: 'echo.voices.1-12.0-5.muted' }))
  })
  await shows(p, 'Listen for 5 min')
  assert.equal(await p.evaluate(() => window.scheduled()), false)
  await state(p, { preview: true })
  await click(p, 'Watch silently')
  await click(p, 'Follow a pattern')
  await shows(p, 'Below every hand.')
  assert.equal(await find(p, 'Chorus').count(), 0)
  await click(p, 'More')
  setDraw(125558500)
  await advance()
  await shows(p, 'More pull.')
  await shows(p, '3 W more')
  await shows(p, 'I heard it coming.')
  await click(p, 'Same or less')
  await advance()
  await shows(p, 'The draw holds.')
  assert.equal(await privateReads(), 14)
  assert.equal(reads.length, 10)
  await fits(p, 'publicPattern320')
  await p.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await shows(p, 'Listen for 5 min')
  assert.equal(await p.evaluate(() => window.scheduled()), false)
  assert.deepEqual(await p.evaluate(() => Object.keys(localStorage)), ['echo.voices.1-12.0-5.muted'])
  assert.deepEqual(await p.evaluate(() => Object.keys(sessionStorage)), [])
  assert.deepEqual(errors, [])
})
