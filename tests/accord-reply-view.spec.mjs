// Disconnected fixture. All sensor reads are local synthetic objects, every
// order stops at an inert recorder, and the browser cannot reach any service.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'

const local = 'https://reply.invalid'
const name = 'Answer Beryl once · 5 min'
const entry = 'src/accord.tsx'
const fixture = `
 import {createRoot} from 'react-dom/client'
 import {MindContext} from './model'
 import {CHAIN} from './orders/protocol'
 import './style.css'
 import './becoming.css'
 const home='1-16133',other='1-16128'
 const key='echo.accord.hello.1.'+CHAIN+'.'+home
 const identity={playerId:home,address:'fixture',permissions:'1',wallet:'guest',planetId:'2-16133',fleetId:'9-16133',guildId:'0-8'}
 const root=createRoot(document.getElementById('test'))
 const t=window.t={home,other,near:'land',far:'land',height:200,mode:'',audible:false,
   order:[],manual:[],saved:[],prepared:[],sounds:[],notices:[],requests:[]}
 t.known=ok=>localStorage.setItem(key,JSON.stringify({voices:ok?[other]:[]}))
 t.known(true)
 localStorage.setItem('echo.bodyBearings',JSON.stringify([home]))
 const member=(n)=>({name:n==='16133'?'Lumen':'Beryl',id:'1-'+n,guildId:n==='16133'?'0-8':'0-1',planetId:'2-'+n,fleetId:'9-'+n,substationId:'4-'+n})
 window.fetch=async (url,opts)=>{
   const path=new URL(url).pathname
   t.requests.push(path)
   if(opts.credentials!=='omit'||opts.cache!=='no-store'||opts.redirect!=='error'||opts.method||opts.body||opts.headers)throw Error('Unexpected options')
   const [,route,type,id]=path.split('/')
   const n=id?.split('-')[1]
   const json=route==='cosmos'?{block:{header:{height:String(++t.height),chain_id:CHAIN,time:new Date().toISOString()}}}:
   type==='player'?{Player:member(n),gridAttributes:{load:'30000',capacity:'400000',structsLoad:'30000'}}:
   type==='substation'?{Substation:{id},gridAttributes:{connectionCapacity:'100000'}}:
   type==='planet'?{Planet:{id,owner:'1-'+n,locationListStart:''}}:
   type==='fleet'?{Fleet:{id,owner:'1-'+n,locationId:'2-'+n,status:'onStation',commandStruct:'5-'+n}}:
   type==='struct'?{Struct:{id,owner:'1-'+n,type:'1',locationId:'9-'+n,operatingAmbit:n==='16133'?t.near:t.far},
      structAttributes:{isOnline:true,isBuilt:true,isDestroyed:false,health:'4'}}:undefined
   if(!json)throw Error('No such reading')
   return {ok:true,status:200,json:async()=>json}
 }
 // Real game deadlines. Only refresh and practice pauses are shortened.
 const timer=window.setTimeout.bind(window)
 window.setTimeout=(fn,delay,...args)=>timer(fn,delay===3800?460:delay===9400?550:delay===2600?600:delay,...args)
 const show=t.show=()=>{
   const p={...member('16133'),fleetStatus:'onStation',fleetLocation:'2-16133',visitor:'',capacity:500,load:60,
      observedAt:Date.now(),powerVerified:true,structs:[{id:'5-16133',locationId:'9-16133',type:1,ambit:t.near,hp:4,online:true,built:true}]}
   const m={
     identity,identities:[identity],preview:false,own:true,
     state:{time:new Date().toISOString(),bodyStatus:{[home]:'live'},bodies:{[home]:p}},
     tasks:t.mode==='busy'?{[home]:{name:'busy'}}:{},conductor:{active:false,options:{reserve:25}},campaign:{records:[],fleets:{}},
     sortie:{},duties:{plans:{}},chronicle:{records:[]},memories:t.saved,assembly:{frames:[]},
     hearing:{active:t.audible,mix:{pitch:1,width:1,level:.5},enable(){t.audible=true;show()}},
     save:e=>t.saved.push(e),notify:s=>t.notices.push(s),refresh:()=>show(),open:()=>{},
     issue:(order,verb,id)=>{t.manual.push([order,verb,id]);t.near=order.ambit;show()}
   }
   root.render(<MindContext.Provider value={m}><div className="becoming be-still">
     <div className="be-top">MANIFOLD</div><div className="be-scroll"><Accord quiet/></div>
   </div></MindContext.Provider>)
 }
 setInterval(show,1200)
 show()
`
const mock = {
  'conductor.ts': 'export const outstanding=()=>false',
  'orders/keys.ts':
    'export const addressFor=()=>""; export function signText(){throw Error()} export function loadGuest(){throw Error()}',
  'orders/tx.ts': 'export function readOrder(){throw Error()}',
  'network.ts': 'export const LCD="https://reply.invalid";export const readRoster=async()=>[]',
  'hearing.ts': 'export const sound={ctx:{},outer:{}}',
  'other-sound.ts': `export const tide=2.719; export class RemoteVoice {
    play(...args){window.t.sounds.push(args)}rest(){}level(){}close(){}
 }`,
  'orders.ts': `
   export function guildRead(){throw Error()}
   export async function followUnresolved(){}
   export function conductRelay(){throw Error()}
   export async function submitOrderFor(id,order,options){
     const t=window.t
     const allowed=()=>!options.signal.aborted&&options.stillAuthorized()===true
     t.prepared.push([id,order])
     if(!allowed()||!await options.recheckPosition('afterSimulation'))throw Error()
     if(t.mode==='delay')await new Promise(resolve=>{t.release=resolve})
     if(!allowed())throw Error()
     t.order.push([id,order])
     t.near=order.ambit
     t.show()
     if(t.mode==='unknown')return {status:'pending'}
     return {status:'confirmed',height:t.height}
   }
 `,
}
async function open(t) {
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'synthetic-voices',
        enforce: 'pre',
        load(id) {
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + fixture
          for (const [key, value] of Object.entries(mock)) if (id.endsWith('/src/' + key)) return value
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      lib: { entry, formats: ['es'] },
      write: false,
      copyPublicDir: false,
      outDir: '.private/accord-dist/reply',
      target: 'es2022',
    },
  })
  const files = [result].flat().flatMap((r) => r.output)
  const app = files.find((v) => v.isEntry)
  const css = files.find((v) => v.fileName.endsWith('.css'))
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const ctx = await browser.newContext({
    viewport: { width: 320, height: 700 },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  const errors = []
  await ctx.routeWebSocket('**/*', (s) => {
    errors.push('socket')
    s.close()
  })
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin === local && route.request().method() === 'GET') {
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body:
            '<!doctype html><link rel="stylesheet" href="/' +
            css.fileName +
            '"><div id="test"></div><script type="module" src="/' +
            app.fileName +
            '"></script>',
        })
      const file = files.find((v) => '/' + v.fileName === url.pathname)
      if (file)
        return route.fulfill({
          contentType: file.fileName.endsWith('.js') ? 'application/javascript' : 'text/css',
          body: file.code ?? Buffer.from(file.source),
        })
      if (url.pathname === '/art/veil.webp') return route.fulfill({ status: 204 })
    }
    errors.push(url.pathname)
    return route.abort()
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(6000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(local)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const read = async (text) =>
    page
      .getByText(text)
      .first()
      .waitFor()
      .catch(async (e) => {
        throw Error(e.message + ' | ' + (await page.locator('body').innerText()) + ' | ' + errors.join(','))
      })
  const arm = async () => {
    await click(name)
    await read('Ready for Beryl to rise.')
    await button('Stop reply').waitFor()
    assert.equal(await button('Call from air').count(), 0)
  }
  const capture = async (title) => {
    const outside = await page.evaluate(() =>
      [...document.querySelectorAll('.be-scroll,button')]
        .filter((e) => {
          const r = e.getBoundingClientRect()
          return r.width && (r.left < -1 || r.right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 1)
        })
        .map((e) => e.textContent.slice(0, 24)),
    )
    assert.deepEqual(outside, [])
    if (process.env.ACCORD_SCREENSHOTS === '1')
      await page.screenshot({ path: '.private/accord-dist/reply-' + title + '.png' })
  }
  const mutate = (options) =>
    page.evaluate((o) => {
      Object.assign(t, o)
      t.show()
    }, options)
  return { page, click, button, read, capture, errors, mutate, arm }
}

test('a named voice can rehearse, answer a newly observed call once, and hear the same caller settle', async (t) => {
  const { page, click, button, read, capture, errors, mutate, arm } = await open(t)
  await button(name).waitFor()
  await button(name).scrollIntoViewIfNeeded()
  await capture('entry')
  await click('Try one reply')
  await read('Rehearsal · no ships move')
  await read('Beryl rises into air.')
  await capture('demo')
  await read('One imagined reply.')
  assert.deepEqual(await page.evaluate(() => [...t.prepared, ...t.order, ...t.manual, ...t.saved]), [])
  await click('Return to the living pair')
  await read('Live · Unfamiliar')
  await page.evaluate(() => (t.sounds = []))
  await arm()
  await capture('listening')
  await mutate({ far: 'air' })
  await read('For a moment, our rhythms touch.')
  await capture('together')
  await page.setViewportSize({ width: 1260, height: 805 })
  await capture('wide')
  await mutate({ far: 'land' })
  await read('I answered Beryl once.')
  await capture('done')
  assert.deepEqual(await page.evaluate(() => t.order), [
    ['1-16133', { kind: 'shift', structId: '5-16133', ambit: 'water' }],
    ['1-16133', { kind: 'shift', structId: '5-16133', ambit: 'land' }],
  ])
  assert.equal(await page.evaluate(() => t.saved.length), 2)
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('echo.accord.1')).met.length), 1)
  const pulses = await page.evaluate(() =>
    t.sounds.filter(([kind]) => ['call', 'answer', 'clear'].includes(kind)),
  )
  assert.deepEqual(
    pulses.map(([k]) => k),
    ['call', 'answer', 'clear', 'clear'],
  )
  assert.ok(pulses[0][1] < 0 && pulses[1][1] < 0 && pulses[2][1] > 0 && pulses[3][1] < 0)
  await mutate({ far: 'air' })
  await button('Answer from water').waitFor()
  assert.equal(await page.evaluate(() => t.prepared.length), 2)
  assert.equal(await page.evaluate(() => t.manual.length), 0)
  assert.deepEqual(errors, [])
})

test('silence, navigation, hidden pages, stop all, reload and late changes cannot cause an automatic answer', async (t) => {
  const { page, click, button, read, capture, errors, mutate, arm } = await open(t)
  await arm()
  await click('Stop listening')
  await click('Dismiss reply')
  await arm()
  await click('Circle')
  await click('Signal')
  await click('Dismiss reply')
  await arm()
  await page.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await click('Dismiss reply')
  await arm()
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await click('Dismiss reply')
  await arm()
  await page.reload()
  await button(name).waitFor()
  assert.equal(await button('Stop reply').count(), 0)
  await mutate({ far: 'air' })
  await button('Answer from water').waitFor()
  assert.equal(await button(name).isDisabled(), true)
  await mutate({ far: 'land' })
  await arm()
  await mutate({ mode: 'delay', far: 'air' })
  await page.waitForFunction(() => !!t.release)
  await click('Stop reply')
  await page.evaluate(() => t.release())
  await click('Dismiss reply')
  assert.deepEqual(await page.evaluate(() => t.order), [])
  await mutate({ mode: '', far: 'land' })
  await arm()
  await mutate({ mode: 'busy' })
  await read('This hand has other work.')
  await click('Dismiss reply')
  await mutate({ mode: '' })
  await arm()
  await page.evaluate(() => {
    t.known(false)
    t.show()
  })
  await button('Dismiss reply').waitFor()
  assert.deepEqual(await page.evaluate(() => t.order), [])
  await click('Dismiss reply')
  await button('Meet first').waitFor()
  await page.evaluate(() => {
    t.known(true)
    t.show()
  })
  await arm()
  await mutate({ mode: 'unknown', far: 'air' })
  await read('My movement is uncertain.')
  await read('My ship is still in water.')
  await capture('uncertain')
  await mutate({ mode: '', far: 'land' })
  await read('Return to land')
  await click('Return to land')
  assert.equal(await page.evaluate(() => t.order.length), 1)
  assert.deepEqual(await page.evaluate(() => t.manual), [
    [{ kind: 'shift', structId: '5-16133', ambit: 'land' }, 'Return to land', '1-16133'],
  ])
  assert.deepEqual(errors, [])
})
