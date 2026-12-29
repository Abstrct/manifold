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
test('observe, isolate and release a guild without an order, including missing readings and mobile', async (t) => {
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
          data: { guild_id: u.pathname.split('/')[3], total_load_p: '125555500', total_capacity_p: '225666600' },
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
