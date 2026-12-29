// The real campaign controller, ranking, rule history and Hunt view run against
// in-memory fixtures. The only documents loaded are this isolated Vite build.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'
const mock = {
  'hearing.ts': `export function cancelAuditions(){}; export const sound={play:(...args)=>window.chimes.push(args),say:text=>window.words.push(text)}`,
  'orders.ts': `
    export async function guildRead(path,id){
      if(window.trial && path.includes('category=raid_status'))return window.trial.returns()
      if(!path.startsWith('/player/raid/search?'))throw Error('Unexpected operation')
      window.looks.push([path,id])
      if(path.includes('count_only')){
        if(window.pending)await new Promise(resolve=>window.resume=resolve)
        return [{count:'5'}]
      }
      if(path.includes('fleet_away_only'))return []
      return [51,52,53,54,55,56].map(n=>({id:'1-'+n,planet_id:'2-'+n,ore:n+2,under_attack:'0'}))
    }
    export async function followUnresolved(){return false}
    export async function submitOrderFor(...args){return window.trial.issue(...args)}`,
  'network.ts': `
    export const LCD='https://isolated-hunt.invalid'
    export async function readTypes(){return new Map()}
    export async function readPlayer(id){if(window.trial)return window.trial.read(id);throw Error('No physical movement')}
    export async function scoutPlanet(id){
      if(window.trial)return window.trial.world(id)
      const n=Number(id.slice(2))
      return {id,owner:'1-'+n,name:['Erebus','Juno','Ara','Lea','Zeta','Moss'][n-51],status:'active',visitor:'',
        shield:25+(n-51)*26,ore:52,structs:n===52?[{type:19,online:true,built:true}]:[]}
    }`,
  'orders/protocol.ts': `
    export const CHAIN='isolated-hunt-317'
    export const LCD='https://isolated-hunt.invalid'
    export const uint=v=>BigInt(v)
    export function id(value,type){
      if(!value.startsWith(type+'-') || !/^[0-9]-[1-9][0-9]{0,19}$/.test(value))throw Error('Invalid identifier')
      return value
    }
    export async function identify(){throw Error('No live identities')}
    export async function delay(){}
    export async function lcd(path){
      if(window.trial)return window.trial.lcd(path)
      const [,,type,id]=path.split('/'),i=Number(id.slice(2))
      if(type==='player')return {Player:{id,planetId:'2-'+i,guildId:'0-5',fleetId:'9-'+i},gridAttributes:{ore:i+2}}
      if(type==='fleet')return {Fleet:{id,owner:'1-'+i,commandStruct:'5-'+i,locationId:'2-'+(i===54?i:123),
        status:i===54?'onStation':'away',space:[],land:[],air:[],water:[]}}
      if(type==='struct')return {Struct:{id,owner:'1-'+i,locationId:'9-'+i,type:'1'},structAttributes:{isBuilt:true,isOnline:true,isDestroyed:false}}
      if(type==='planet')return {Planet:{id,name:'Lea',status:'active',owner:'1-'+i,locationListStart:''},planetAttributes:{planetaryShield:60},gridAttributes:{ore:18}}
      throw Error('Unexpected public read')
    }`,
}
const fixture = `
 import {createRoot} from 'react-dom/client'
 import {useSortie} from './sortie-view'
 import {CampaignController} from './campaign'
 import {capture,review} from './raid-log'
 import {rankTargets,defaultRaidPolicy} from './strategy'
 import './style.css'
 import './becoming.css'
 const root=createRoot(document.getElementById('app'))
 const history=(p,index,lost)=>{
   const at=Date.now()-900000+index*90000
   const height=15000+index*100
   const home={...p,observedAt:at,height}
   const policy=defaultRaidPolicy
   const options=rankTargets(home,[{planetId:'2-77',ownerId:'1-77',name:'Orion',guildId:'0-5',
     ore:lost?40:8,away:true,occupied:false,guarded:false,cannons:0,escorts:0,shield:lost?155:25,observedAt:at-1000}],
     {policy,bodies:[],memories:[],identities:[],lessons:[],avoid:[],now:at})
   const f=capture(home,options,{id:'original',time:at,policy,playerId:p.id},height,'departed','A route',undefined,'2-77',at)
   f.departureHeight=height+1
   return review(f,{...home,height:height+20},{height:height+20,ore:lost?0:8,outcome:lost?'lost':'won'})
 }
 const bodies=Array.from({length:33},(_,k)=>{
   const n=k+1,world='2-'+n,fleet='9-'+n
   return {id:'1-'+n,name:'Hand '+n,planetName:k===0?'Vela':'Star '+n,guildId:'0-1',planetId:world,fleetId:fleet,
    ore:0,planetOre:15,visitor:'',fleetLocation:world,fleetStatus:'onStation',shield:55,charge:14,
    load:500,capacity:1420,powerVerified:true,height:16000,observedAt:Date.now(),supplyShare:1000,
    structs:[{id:'5-'+n,type:1,locationId:fleet,built:true,online:true,hp:5,maxHp:5}],
    mine:{online:true,required:3,progress:1},refine:{online:false,required:3,progress:0}}
 })
 localStorage.setItem('echo.raidRecords',JSON.stringify([history(bodies[0],3,true),history(bodies[0],2,false),history(bodies[0],1,true)]))
 const identities=bodies.map(p=>({playerId:p.id,guildId:p.guildId,address:'temporary-'+p.id,wallet:'guest',permissions:'8388609'}))
 const hands=bodies.map((body,slot)=>({body,id:body.id,slot,name:body.name,reserved:0}))
 window.sent=[];window.notices=[];window.chimes=[];window.looks=[];window.words=[]
 const m={
   state:{player:bodies[0],time:new Date().toISOString(),height:16000,bodies:Object.fromEntries(bodies.map(p=>[p.id,p])),
     bodyStatus:Object.fromEntries(bodies.map(p=>[p.id,'live']))},
   identities,tasks:{},assembly:{frames:[]},duties:{plans:{}},sortie:{},bodies,own:true,preview:false,memories:[],
   conductor:{active:false},refresh:()=>{},hearing:{active:true},open:v=>window.notices.push(v),
   notify:v=>window.notices.push(v),save:()=>{},issue:()=>window.sent.push('manual')
 }
 const c=new CampaignController(m,async()=>{window.sent.push('ordered');return {status:'rejected'}},()=>queueMicrotask(draw))
 window.current=()=>c.view().fleets
 window.rules=()=>c.view().policy('1-1')
 let mounted=true
 function Room(){
   const flight=useSortie({...m,tasks:{},protection:()=>m.memories})
   m.sortie=flight
   m.tasks=flight.tasks
   const choice=window.trial?{plan:{risk:35,minOre:1,reserve:100},observeOnly:window.silent}:undefined
   const self={purpose:window.purpose,roles:{'1-1':window.calling}}
   window.rethink=draw
   return <Predation being={{m,hands,self,choice,linked:!m.preview,now:Date.now()}} quiet/>
 }
 function draw(){
   m.state.time=new Date(Date.now()).toISOString()
   m.campaign=c.view()
   root.render(mounted?<div className="becoming"><div className="be-top"><span>MANIFOLD</span></div>
     <div className="be-scroll"><Room/></div></div>:null)
 }
 window.leave=()=>{mounted=false;draw()}
 window.mirror=()=>{m.preview=true;m.own=false;draw()}
 window.setInterval(draw,2000)
 if(location.search==='?ambush')setup()
 draw()
`
const approach = `
 function setup(){
   const h=bodies[0], gun={type:8,id:'5-701',locationId:h.fleetId,built:true,online:true,hp:3,ambit:'land'}
   h.mine.online=false
   h.structs[0].hp=h.structs[0].maxHp=6
   h.structs.push(gun)
   m.chronicle={records:[]}
   m.identity=identities[0]
   identities[1].guildId=bodies[1].guildId='0-2'
   m.hearing.mix={voice:true}
   let hull=6, destination='',height=h.height
   const rival=i=>({...h,name:'Star '+i,planetName:'Star '+i,id:'1-'+i,planetId:'2-'+i,
     guildId:i===56?'0-2':'0-5',fleetId:'9-'+i,fleetLocation:'2-'+i,shield:25,ore:i-50,height,
     structs:hull?[{type:1,id:'5-'+i,locationId:'9-'+i,ambit:'land',built:true,online:true,hp:hull,maxHp:6}]:[]})
   window.trial={
     again(){ draw() },
     after(ms){
       const clock=Date.now
       Date.now=()=>clock()+ms
       h.observedAt=Date.now()
       draw()
     },
     protect(){ m.memories.push({id:'recon',label:'World · Ally',playerId:'1-55',planetId:'2-55'});draw() },
     update(patch){c.view().configure(h.id,patch);draw()},
     read(id){
       const p=id===h.id?{...h,height,fleetLocation:destination||h.planetId,fleetStatus:destination?'away':'onStation'}:rival(Number(id.slice(2)))
       return structuredClone(p)
     },
     world(id){
       const s=rival(Number(id.slice(2)))
       return {id,name:s.name,owner:s.id,status:'active',shield:25,ore:30,visitor:destination?h.fleetId:'',structs:[]}
     },
     lcd(path){
       const [,,type,id]=path.split('/'), n=Number(id.slice(2)), p=rival(n)
       if(type==='work')return {objectId:h.fleetId,planetId:destination,category:'raid',status:'eligible',proofVersion:1,work:'125',height,firstLegalHeight:120}
       if(type==='player')return {Player:p,gridAttributes:{ore:p.ore}}
       if(type==='planet')return {Planet:{id,owner:p.id,name:p.name,status:'active',locationListStart:destination?h.fleetId:''},planetAttributes:{planetaryShield:'25'},gridAttributes:{ore:'30'}}
       if(type==='fleet'){
         const b=window.trial.read('1-'+n)
         return {Fleet:{id,owner:b.id,commandStruct:'5-'+n,space:[],air:[],land:[],water:[],
           status:b.fleetStatus,locationId:b.fleetLocation,locationListForward:''}}
       }
       if(type==='struct')return {Struct:{id,owner:p.id,type:'1',operatingAmbit:'land',locationId:p.fleetId},
         structAttributes:{isBuilt:true,isOnline:true,isDestroyed:false,health:'6'}}
       throw Error('Unexpected read')
     },
     returns(){return [{category:'raid_status',planet_id:'2-55',block_height:height,
       detail_json:{planet_id:'2-55',fleet_id:h.fleetId,status:'raidSuccessful',seized_ore:'2'}}]},
     async issue(id,cmd,g){
       if(id!==h.id||g.signal.aborted||!g.stillAuthorized())throw Error('Not authorized')
       if(window.freeze)await new Promise(resolve=>window.release=resolve)
       if(cmd.kind==='completeRaid')await g.recheckPosition('afterWork')
       await g.recheckPosition('afterSimulation')
       if(g.signal.aborted||!g.stillAuthorized())throw Error('Stopped')
       window.sent.push(cmd)
       if(cmd.kind==='move')destination=cmd.planetId===h.planetId?'':cmd.planetId
       if(cmd.kind==='attack')hull-=2
       if(cmd.kind==='completeRaid')destination=''
       return {status:'confirmed',height:++height}
     },
   }
 }
`
async function bundle() {
  const entry = 'src/predation.tsx'
  const output = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'isolated-stores',
        enforce: 'pre',
        load(id) {
          for (const [file, value] of Object.entries(mock)) if (id.endsWith('/src/' + file)) return value
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + fixture + approach
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: { target: 'es2022', lib: { entry, formats: ['es'] }, write: false, copyPublicDir: false },
  })
  return [output].flat().flatMap((r) => r.output)
}
async function open(t) {
  const files = await bundle()
  const css = files.find((f) => f.fileName.endsWith('.css')),
    script = files.find((f) => f.isEntry)
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const origin = 'https://hunt.test'
  const errors = []
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 1410, height: 910 },
    reducedMotion: 'reduce',
  })
  await context.routeWebSocket('**/*', (s) => {
    errors.push('socket')
    s.close()
  })
  await context.route('**/*', (route) => {
    const q = route.request(),
      url = new URL(q.url())
    if (url.origin === origin && q.method() === 'GET') {
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body:
            '<!doctype html><link rel="stylesheet" href="/' +
            css.fileName +
            '"><div id="app"></div><script type="module" src="/' +
            script.fileName +
            '"></script>',
        })
      if (url.pathname === '/art/veil.webp') return route.fulfill({ status: 204 })
      const f = files.find((x) => '/' + x.fileName === url.pathname)
      if (f)
        return route.fulfill({
          contentType: f.type === 'chunk' ? 'application/javascript' : 'text/css',
          body: f.code ?? f.source,
        })
    }
    errors.push(url.href)
    return route.abort()
  })
  const p = await context.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(7500)
  const button = (name) => p.getByRole('button', { name, exact: typeof name === 'string' })
  const click = (name) => button(name).click()
  async function screen(name) {
    await p.evaluate(() => {
      document.querySelector('.be-scroll').scrollTop = 0
    })
    if (process.env.HUNT_SCREENSHOTS === '1')
      await p.screenshot({ path: '.private/accord-dist/' + name + '.png' })
    assert.deepEqual(
      await p.evaluate(async () => {
        await document.fonts.ready
        const el = document.querySelector('.be-scroll')
        return [...el.querySelectorAll('button,select,input')]
          .filter(
            (e) =>
              !e.closest('.pr-table') &&
              (e.getBoundingClientRect().left < -1 || e.getBoundingClientRect().right > innerWidth + 1),
          )
          .map((e) => e.textContent)
          .concat(el.scrollWidth > el.clientWidth + 1 ? ['too wide'] : [])
      }),
      [],
      name,
    )
  }
  return { p, origin, button, click, screen, errors }
}
test('Hunt shares scouts, cancels its own listeners, compares replies and adopts only the explicit tighter rule', async (t) => {
  const { p, origin, button, click, screen, errors } = await open(t)
  await p.goto(origin)
  await button('Sweep once').waitFor()
  await screen('hunt-empty')
  await p.evaluate(() => (window.pending = true))
  await p.getByLabel('Smaller stores first').check()
  await click('Watch 5 min')
  await p.waitForFunction(() => !!window.resume)
  await button('Stop sensing').waitFor()
  await p.evaluate(() => {
    window.dispatchEvent(new Event('manifold-rest'))
    window.resume()
  })
  await button('Sweep once').waitFor()
  assert.ok(await p.evaluate(() => Object.values(window.current()).every((v) => v.phase === 'stopped')))
  await p.getByLabel('Smaller stores first').uncheck()
  await click('Sweep once')
  await button('Consider Erebus').waitFor()
  await button('Sweep once').waitFor()
  assert.equal(await p.evaluate(() => window.looks.length), 3)
  assert.equal(await p.locator('.pr-table tbody tr').count(), 3)
  assert.equal(await p.evaluate(() => window.sent.length), 0)
  await screen('hunt-field')
  await click('Consider Lea')
  await p.getByText('Command Ship on station', { exact: true }).waitFor()
  await click('Replies')
  assert.equal(await p.locator('.pr-variant').count(), 6)
  await p.locator('.pr-variant').filter({ hasText: 'Surface unverified' }).waitFor()
  await p.setViewportSize({ width: 320, height: 735 })
  await screen('hunt-mobile')
  await click('Openings')
  await screen('hunt-table')
  await click('Lessons')
  await screen('hunt-lessons')
  await p.setViewportSize({ width: 1280, height: 900 })
  await screen('hunt-lessons-wide')
  const before = await p.evaluate(() => window.rules().risk)
  await click('Tighten for Vela')
  await p.waitForFunction((r) => window.rules().risk < r, before)
  assert.equal(await p.evaluate(() => window.current()['1-1'].enabled), false)
  assert.equal(await p.evaluate(() => window.sent.length), 0)
  await click('Openings')
  await click('Set patrol limits')
  await click('Coordinate fleets')
  assert.deepEqual(await p.evaluate(() => window.notices), ['autonomy', 'war'])
  await p.evaluate(() => window.mirror())
  await p
    .getByText(/Public observation ·/)
    .first()
    .waitFor()
  assert.equal(await button('Sweep once').count(), 0)
  assert.ok(await button('Lessons').isDisabled())
  await p.evaluate(() => window.leave())
  assert.deepEqual(errors, [])
})

test('Ambush hears one choice, protects a sibling guild, and remembers a single measured visit on a phone', async (t) => {
  const { p, origin, button, click, errors } = await open(t)
  await p.setViewportSize({ width: 390, height: 844 })
  const url = origin + '/?ambush#predation'
  await p.goto(url)
  const name = 'Ambush once with Vela'
  await click('Challenge or ambush')
  await button(name).waitFor()
  await p.getByLabel('Ore floor').fill('0')
  assert.ok(await button(name).isDisabled())
  await p.getByLabel('Ore floor').fill('4')
  if (process.env.AMBUSH_SCREENSHOTS === '1')
    await p.locator('.am').screenshot({ path: '.private/accord-dist/ambush-empty.png' })
  const within = () =>
    p
      .locator('.am')
      .evaluate(
        (el) =>
          [...el.querySelectorAll('input,button')].every(
            (n) => n.getBoundingClientRect().right <= innerWidth + 1 && n.getBoundingClientRect().left >= 0,
          ) && el.scrollWidth <= el.clientWidth + 1,
      )
  assert.ok(await within())
  assert.deepEqual(await p.evaluate(() => [window.sent.length, window.looks.length]), [0, 0])
  await click(name)
  await p.locator('.am-past').waitFor()
  const evidence = await p.evaluate(() => ({
    words: window.words,
    orders: window.sent,
    looks: window.looks,
    stored: localStorage.getItem('echo.ambush.v1.1-1'),
  }))
  assert.deepEqual(
    evidence.orders.map((v) => v.kind),
    ['move', 'attack', 'attack', 'attack', 'completeRaid'],
  )
  assert.equal(evidence.orders[0].planetId, '2-55')
  assert.equal(evidence.orders[1].targetId, '5-55')
  assert.equal(evidence.looks.length, 2)
  assert.match(evidence.words.join(' '), /Checking Star 55. 5 ore at exposure/)
  assert.doesNotMatch(evidence.stored, /temporary|address|until|enabled|ship|gun/)
  assert.equal(JSON.parse(evidence.stored)[0].ore, 2)
  await p
    .locator('.am-options')
    .getByText(/hand in their guild/)
    .waitFor()
  await p
    .locator('.am-options')
    .getByText(/floor of 4/)
    .first()
    .waitFor()
  await p.getByLabel('Ore floor').fill('6')
  await p
    .locator('.am-past')
    .getByText(/floor would close/)
    .waitFor()
  if (process.env.AMBUSH_SCREENSHOTS === '1') {
    await p.locator('.am').screenshot({ path: '.private/accord-dist/ambush-lesson.png' })
    await p.setViewportSize({ width: 1360, height: 900 })
    await p.locator('.am').screenshot({ path: '.private/accord-dist/ambush-desktop.png' })
  }
  assert.ok(await within())
  await p.reload()
  await p
    .locator('.am-past')
    .getByText(/returned with 2 ore/)
    .waitFor()
  assert.deepEqual(await p.evaluate(() => [window.sent.length, window.looks.length]), [0, 0])
  assert.equal(await button('Stop ambush').count(), 0)
  assert.deepEqual(errors, [])
})
test('an automatic ambush respects silence, a homebound purpose and an explicitly assigned guardian', async (t) => {
  const { p, origin, button, click, errors } = await open(t)
  await p.goto(origin + '/?ambush#predation')
  await click('Challenge or ambush')
  const ambush = button('Ambush once with Vela')
  for (const [prop, value, match] of [
    ['silent', true, /desire for silence/],
    ['purpose', 'sanctuary', /purpose keeps/],
    ['calling', 'guard', /quieter calling/],
  ]) {
    await p.evaluate(
      ([key, value]) => {
        window.silent = false
        window.purpose = 'freedom'
        window.calling = 'hunt'
        window[key] = value
        window.rethink()
      },
      [prop, value],
    )
    await p.locator('.am').getByText(match).waitFor()
    assert.ok(await ambush.isDisabled())
  }
  assert.deepEqual(await p.evaluate(() => [window.looks, window.sent]), [[], []])
  assert.deepEqual(errors, [])
})
test('a late protection, changed policy or hidden tab can each veto a pending ambush without substitutions', async (t) => {
  const { p, origin, click, button, errors } = await open(t)
  for (const mode of ['ally', 'policy', 'stop', 'hidden', 'leave']) {
    await p.goto(origin + '/?ambush#predation')
    await p.evaluate(() => {
      localStorage.removeItem('echo.ambush.v1.1-1')
      localStorage.removeItem('echo.raidPolicy')
      window.freeze = true
    })
    await click('Ambush once with Vela')
    await p.waitForFunction(() => !!window.release)
    await p.evaluate((mode) => {
      if (mode === 'stop') window.dispatchEvent(new Event('manifold-rest'))
      if (mode === 'ally') window.trial.protect()
      if (mode === 'policy') window.trial.update({ risk: 0 })
      if (mode === 'hidden') {
        Object.defineProperty(document, 'hidden', { value: true, configurable: true })
        document.dispatchEvent(new Event('visibilitychange'))
        delete document.hidden
      }
      if (mode === 'leave') window.leave()
    }, mode)
    if (mode === 'leave') await button('Stop ambush').waitFor({ state: 'detached' })
    await p.evaluate(() => window.release())
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('echo.ambush.v1.1-1'))?.[0]?.outcome === 'held')
    assert.deepEqual(await p.evaluate(() => [window.sent.length, window.looks.length]), [0, 2], mode)
    await p.evaluate(() => localStorage.removeItem('echo.raidPolicy'))
    await p.goto('about:blank')
  }
  assert.deepEqual(errors, [])
})

test('old observations, including a repeated guild search, cannot arm a move and four rounds really end', async (t) => {
  const { p, origin, click, button, errors } = await open(t)
  await p.goto(origin + '/?ambush#predation')
  await click('Sweep once')
  await button('Sweep once').waitFor()
  await p.waitForFunction(() => window.looks.length === 2)
  await click('Ambush once with Vela')
  await p
    .locator('.am-heard')
    .filter({ hasText: /sweep began too early/ })
    .waitFor()
  assert.deepEqual(await p.evaluate(() => window.sent), [])
  await click('Stop ambush')
  await p.getByLabel('Ore floor').fill('6')
  await p.evaluate(() => window.trial.after(75000))
  await click('Ambush once with Vela')
  await p.waitForFunction(() => window.words.some((s) => s.includes('hand in their guild')))
  for (let round = 2; round <= 4; round++) {
    await p.evaluate(() => window.trial.after(75000))
    await p.waitForFunction(
      (n) => window.words.filter((s) => s.includes('hand in their guild')).length === n,
      round,
    )
  }
  await p
    .locator('.am-heard')
    .filter({ hasText: /Four sweeps ended/ })
    .waitFor()
  assert.equal(await button('Stop ambush').count(), 0)
  assert.deepEqual(await p.evaluate(() => [window.sent.length, window.looks.length]), [0, 10])
  assert.deepEqual(errors, [])
})
