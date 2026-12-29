// Isolated temporary minds share only the public, synthetic readings below.
// No real accounts, profiles, ordering, clipboard or game connection.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'
import qr from 'qrcode-generator'

const local = 'https://accord.test'
const a = '1-16128',
  b = '1-16133'
const fixture = `
  import { createRoot } from 'react-dom/client'
  import { MindContext } from './model'
  import { publicId, makeVoice } from './orders/keys'
  import { offer as duelOffer } from './duel'
  import { GiveMark as DuelOutput, TakeDuel as DuelInput } from './accord-delivery'
  import './style.css'
  import './becoming.css'
  window.issued=[]
  window.notes=[]
  window.beeps=[]
  window.seats=[]
  window.chorus=[]
  window.notices=[]
  window.copies=[]
  window.withdrawals=[]
  window.signedBy=[]
  window.publicId=publicId
  const id=new URL(location.href).searchParams.get('id')
  const number=id.slice(2),guildId=(id==='1-16133'?'0-8':'0-1'),identity={wallet:'guest',permissions:'1',address:publicId,playerId:id,guildId,
    planetId:'2-'+number,fleetId:'9-'+number}
  const root=createRoot(document.querySelector('#app'))
  const ship={type:1,id:'5-'+number,locationId:'9-'+number,ambit:'land',online:true,built:true,hp:3}
  let second
  window.addVoice=(playerId,name)=>{
    const n=playerId.slice(2)
    const extra={...identity,address:makeVoice(playerId),playerId,guildId:'0-1',planetId:'2-'+n,fleetId:'9-'+n}
    window.changeVoice=mode=>{
      const linked={...extra}
      if(mode==='denied')linked.permissions='0'
      if(mode==='regrouped')linked.guildId='0-55'
      if(mode==='replaced')linked.address=makeVoice(playerId)
      second=mode==='gone'?undefined:{linked,name}
      show()
    }
    window.changeVoice('normal')
    return extra.address
  }
  let audible=false, mode='live',visit='',duel=null,extract=false,field=''
  window.challenge=async guest=>{
    duel=await duelOffer(identity,{
      id,guildId,planetId:identity.planetId,fleetId:identity.fleetId,fleetLocation:identity.planetId,
      fleetStatus:'onStation',visitor:'',mine:{online:false},refine:{online:false},shield:25,ore:0,
      capacity:450,load:80,powerVerified:true,observedAt:Date.now(),
      structs:[{...ship,hp:6,ambit:'land'}]
    },guest)
    show()
    return duel.mark
  }
  window.duelField=()=>field
  function show() {
    const p={id,name:id,guildId,capacity:450,load:80,powerVerified:true,observedAt:Date.now(),fleetStatus:'onStation',
      fleetLocation:'2-'+number,planetId:'2-'+number,fleetId:'9-'+number,visitor:'',structs:[ship]}
    if (visit && visit===p.fleetId) {p.fleetStatus='away';p.fleetLocation='2-16128'}
    if (visit && p.id==='1-16128') p.visitor=visit
    const bodies={[id]:p},bodyStatus={[id]:mode==='stale'?'stale':'live'}
    if(second){
      const i=second.linked
      bodies[i.playerId]={...p,id:i.playerId,name:second.name,guildId:i.guildId,planetId:i.planetId,fleetId:i.fleetId,
        fleetLocation:i.planetId,structs:[{...ship,id:'5-'+i.playerId.slice(2),locationId:i.fleetId}]}
      bodyStatus[i.playerId]='live'
    }
    const m={
      identity,identities:second?[identity,second.linked]:[identity],preview:mode==='preview',own:true,
      conductor:{active:mode==='busy',options:{reserve:25}},
      state:{time:new Date().toISOString(),bodyStatus,bodies},
      tasks:{},campaign:{fleets:{}},duties:{plans:{}},assembly:{frames:[]},sortie:{},hearing:{
        active:audible,mix:{width:1,pitch:1,level:.3},enable(){audible=true;show()}
      },
      notify:s=>window.notices.push(s),open:s=>{window.notices.push(s);if(s==='predation'){extract=true;show()}},issue:(...args)=>window.issued.push(args),
      refresh:()=>show(),memories:window.notes,save:n=>{window.notes=[n,...window.notes.filter(v=>v.id!==n.id)];show()}
    }
    root.render(<MindContext.Provider value={m}><div className="becoming be-still">
      <div className="be-top"><span>MANIFOLD</span><span>Accord</span></div>
      <div className="be-scroll">{duel?<DuelOutput text={duel.mark} until={duel.claim.until}/>:extract?<DuelInput id={id} fill={v=>{field=v}}/>:<Accord quiet/>}</div>
    </div></MindContext.Provider>)
  }
  window.mode=(next)=>{mode=next;show()}
  window.visit=(id)=>{visit=id;show();document.dispatchEvent(new Event('visibilitychange'))}
  window.sense=layer=>{ship.ambit=layer;show();document.dispatchEvent(new Event('visibilitychange'))}
  Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copies.push(text)}})
  window.setInterval(show,2000)
  show()
`
const inventedKeys = `
  import { hex } from '@scure/base'
  import { secp256k1 } from '@noble/curves/secp256k1'
  import { sha256 } from '@noble/hashes/sha2'
  const voices=new Map()
  export const addressFor=key=>'test'+hex.encode(key)
  export function makeVoice(playerId){
    const secret=secp256k1.utils.randomPrivateKey(),pubkey=secp256k1.getPublicKey(secret),address=addressFor(pubkey)
    voices.set(address,{secret,pubkey,playerId})
    return address
  }
  export const publicId=makeVoice(new URL(location.href).searchParams.get('id'))
  export async function loadGuest(address){
    if(window.pauseSigner) await new Promise(resolve=>{window.releaseSigner=resolve})
    const {playerId,pubkey}=voices.get(address)
    return {playerId,pubkey}
  }
  export async function signText(address,message){
    const {playerId,secret}=voices.get(address)
    window.signedBy.push(playerId)
    return hex.encode(secp256k1.sign(sha256(new TextEncoder().encode(message)),secret,{prehash:false,lowS:true}).toCompactRawBytes())
  }
`
const mock = {
  'conductor.ts': 'export const outstanding=()=>true',
  'orders/keys.ts': inventedKeys,
  'network.ts': `export const LCD='https://accord.test'; export async function readRoster(guildId){return ['909'].map(id=>({id:'1-'+id,guildId,name:'Companion '+id}))}`,
  'hearing.ts': `export const sound={ctx:{
     state:'running',
     createBuffer:(channels,n)=>{
       const arrays=Array.from({length:channels},()=>new Float32Array(n))
       return {channels,getChannelData:i=>arrays[i]}
     },
     createStereoPanner:()=>({pan:{},connect(){},disconnect(){}}),
     createBufferSource:()=>({playbackRate:{},connect(p){this.p=p;return p},
       start(){
         if(this.buffer?.channels===2){
           const l=this.buffer.getChannelData(0),r=this.buffer.getChannelData(1)
           this.entry={stereo:l.some((v,i)=>v!==r[i]),pcm:l.some(v=>v!==0)&&r.some(v=>v!==0),seconds:l.length/32000}
           window.chorus.push(this.entry)
           return
         }
         window.seats.push(this.p.pan.value)
       },stop(){if(this.entry)this.entry.cut=true},disconnect(){}})
  },outer:{}}`,
  'other-sound.ts': `export const tide=2.719;export class RemoteVoice {
    play(...args){window.beeps.push(args)} rest(){} close(){} level(){} }`,
  'orders/tx.ts': `export function readOrder(){throw Error('No live transport')}`,
  'orders.ts': `export function conductRelay(){throw Error('No live transport')}
    export async function followUnresolved(){}
    export async function submitOrderFor(id,order,o){
      if(o.signal.aborted||!o.stillAuthorized())throw Error('Cancelled')
      window.withdrawals.push([id,order])
      return {status:'confirmed'}
    }
    export const guildRead=async path=>path==='/provider/market'?[{
    id:'10-99',owner:'1-909',substation_id:'4-909',access_policy:'openMarket',rate_amount:'1',rate_capacity:'1000000',
    rate_denom:'ualpha',capacity_minimum:'2000000',capacity_maximum:'9000000',duration_minimum:'5000',duration_maximum:'50000'
  }]:[]`,
}
async function bundle() {
  const entry = 'src/accord.tsx'
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'two-isolated-hands',
        enforce: 'pre',
        load(id) {
          for (const [name, code] of Object.entries(mock)) if (id.endsWith('/src/' + name)) return code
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
      outDir: '.private/accord-dist/handoff',
    },
  })
  return [result].flat().flatMap((r) => r.output)
}
const button = (p, name) => p.getByRole('button', { name, exact: typeof name === 'string' })
const click = (p, name) => button(p, name).click()
const text = (p, label) => p.getByText(label).first().waitFor()
async function fits(page, label) {
  const layout = await page.evaluate(async () => {
    await document.fonts.ready
    const root = document.querySelector('.be-scroll')
    return [root, ...root.querySelectorAll('button,textarea,select,input')]
      .filter((el) => {
        const rect = el.getBoundingClientRect()
        return (
          rect.width &&
          (rect.left < -1 || rect.right > innerWidth + 1 || (el === root && el.scrollWidth > el.clientWidth + 1))
        )
      })
      .map((el) => el.textContent.slice(0, 36))
  })
  assert.deepEqual(layout, [], label)
}
async function encounter(t) {
  const files = await bundle(),
    entry = files.find((v) => v.isEntry),
    css = files.find((v) => v.fileName.endsWith('.css'))
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const errors = [],
    addresses = new Map(),
    voices = new Map(),
    planes = { [a]: 'land', [b]: 'land' }
  let height = 42000,
    visit = '',
    identityReads = 0,
    pauseVerification
  const capture = async (p, name) => {
    if (process.env.ACCORD_SCREENSHOTS === '1')
      await p.screenshot({ path: '.private/accord-dist/' + name + '.png' })
  }
  async function hand(id, viewport, timed = false) {
    const context = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce', viewport })
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined })
    })
    await context.routeWebSocket('**/*', (s) => {
      errors.push('socket')
      s.close()
    })
    await context.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url())
      if (
        req.method() !== 'GET' ||
        req.headers()['authorization'] ||
        req.postData() ||
        /MANIFOLD\.|Manifold\.1\.|#accord|Duel·/.test(url.href + ' ' + req.headers().referer)
      ) {
        errors.push('Unexpected request ' + url.pathname)
        return route.abort()
      }
      if (url.origin === local) {
        if (url.pathname === '/')
          return route.fulfill({
            contentType: 'text/html',
            body:
              '<!doctype html><link rel="stylesheet" href="/' +
              css.fileName +
              '"><div id="app"></div><script type="module" src="/' +
              entry.fileName +
              '"></script>',
          })
        const f = files.find((x) => '/' + x.fileName === url.pathname)
        if (f)
          return route.fulfill({
            contentType: f.fileName.endsWith('.js') ? 'application/javascript' : 'text/css',
            body: f.code ?? Buffer.from(f.source),
          })
        if (url.pathname === '/art/veil.webp') return route.fulfill({ status: 204 })
      }
      if (url.origin === 'https://public.testnet.structs.network') {
        const [, , type, value] = url.pathname.split('/'),
          n = value?.split('-')[1],
          who = '1-' + n
        if (type === 'address') {
          identityReads++
          await pauseVerification
        }
        const json = url.pathname.endsWith('blocks/latest')
          ? {
              block: {
                header: {
                  chain_id: 'structstestnet-111',
                  time: new Date().toISOString(),
                  height: String(visit ? height : ++height),
                },
              },
            }
          : type === 'work' && value === 'raid'
            ? {
                category: 'raid',
                objectId: visit,
                planetId: '2-16128',
                proofVersion: 1,
                status: 'closed',
                height: String(height),
                firstLegalHeight: '0',
              }
            : type === 'address'
              ? { address: value, permissions: '1', playerId: addresses.get(value) }
              : type === 'player'
                ? {
                    Player: {
                      name: voices.get(who) || (who === a ? 'Vela' : who === b ? 'Iris' : 'Companion'),
                      id: who,
                      planetId: '2-' + n,
                      fleetId: '9-' + n,
                      guildId: who === b ? '0-8' : '0-1',
                      substationId: '4-' + n,
                    },
                    gridAttributes: { load: '80000', structsLoad: '0', capacity: '450000' },
                  }
                : type === 'planet'
                  ? {
                      Planet: {
                        owner: who,
                        id: value,
                        status: 'active',
                        locationListStart: who === a ? visit : '',
                        locationListLast: who === a ? visit : '',
                        locationListCount: who === a && visit ? '1' : '0',
                        locationListExtra: '0',
                      },
                      planetAttributes: { blockRaiderArrived: '41990' },
                    }
                  : type === 'fleet'
                    ? {
                        Fleet: {
                          owner: who,
                          id: value,
                          commandStruct: '5-' + n,
                          locationId: value === visit ? '2-16128' : '2-' + n,
                          status: value === visit ? 'away' : 'onStation',
                          locationListForward: '',
                          locationListBackward: '',
                        },
                      }
                    : type === 'struct'
                      ? {
                          Struct: {
                            id: value,
                            type: '1',
                            locationType: 'fleet',
                            owner: who,
                            locationId: '9-' + n,
                            operatingAmbit: planes[who] ?? 'land',
                          },
                          structAttributes: { isOnline: true, isBuilt: true, isDestroyed: false, health: '3' },
                        }
                      : type === 'substation'
                        ? { Substation: { id: value }, gridAttributes: { connectionCapacity: 0 } }
                        : undefined
        if (json) return route.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json })
      }
      errors.push(url.pathname)
      return route.abort()
    })
    const p = await context.newPage()
    if (timed) await p.clock.install()
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(local + '/?id=' + id)
    await button(p, 'Call from air').waitFor()
    addresses.set(await p.evaluate(() => window.publicId), id)
    return p
  }
  const receive = async (p, link) => {
    const address = new URL(link)
    assert.equal(address.origin, local)
    assert.equal(address.search, '')
    assert.match(address.hash, /^#accord\/Manifold\.1\.[A-Za-z0-9_-]+$/)
    const before = identityReads
    await p.evaluate((hash) => {
      location.hash = hash
    }, address.hash)
    await button(p, 'Discard mark').waitFor()
    assert.equal(await p.evaluate(() => location.hash), '#accord')
    assert.equal(identityReads, before, 'preview cannot check control')
  }
  const send = async (p) => {
    const count = await p.evaluate(() => window.copies.length)
    await click(p, 'Copy private link')
    await p.waitForFunction((n) => window.copies.length > n, count)
    return p.evaluate(() => window.copies.at(-1))
  }

  return {
    hand,
    voices,
    second: async (p, id, name) =>
      addresses.set(await p.evaluate(([i, n]) => window.addVoice(i, n), [id, name]), id),
    receive,
    send,
    capture,
    errors,
    planes,
    reads: () => identityReads,
    pauseReads: (until) => {
      pauseVerification = until
    },
    visitFleet: (id) => {
      visit = id
    },
  }
}
test('two hands signal, share and withdraw a promise and protect a world in a consent-only rehearsal', async (t) => {
  const { hand, receive, send, capture, errors, planes, reads, visitFleet } = await encounter(t)
  const l = await hand(a, { width: 1320, height: 848 }),
    r = await hand(b, { width: 320, height: 730 })
  await fits(r, 'Signal')
  await capture(l, 'wide')
  await capture(r, 'narrow')
  await text(l, 'Live · Unfamiliar')
  await r.setViewportSize({ width: 390, height: 844 })
  await click(l, 'Meet')
  await click(l, 'Prepare introduction')
  const invitation = await send(l)
  await capture(l, 'invitation')
  const [file] = await Promise.all([l.waitForEvent('download'), click(l, 'Save file')])
  const raw = readFileSync(await file.path(), 'utf8')
  assert.equal(raw, new URL(invitation).hash.slice('#accord/'.length))
  const encoded = Buffer.from(raw.slice('Manifold.1.'.length), 'base64url').toString('utf8')
  assert.match(
    encoded,
    /^MANIFOLD\.HELLO\.1\|[a-f0-9-]{36}\|1-16128\|0-1\|-\|\d{13}\|[a-f0-9]{66}\|[a-f0-9]{128}$/,
  )
  assert.doesNotMatch(encoded, /testnet|structstest|guest|Bearer|password|secret|privateKey/i)
  await receive(l, invitation)
  await text(l, 'belongs to one of my own')
  assert.equal(await button(l, 'Check and remember').count(), 0)
  await click(l, 'Discard mark')
  await click(r, 'Meet')
  await fits(r, 'Meet')
  await capture(r, 'meet-mobile')
  await r.getByLabel('Open a Manifold file').setInputFiles(await file.path())
  await text(r, 'A voice reaches out.')
  await fits(r, 'First contact')
  await capture(r, 'introduction-mobile')
  assert.equal(reads(), 0)
  assert.deepEqual(
    await r.evaluate(() => [...window.withdrawals, ...window.issued, ...window.notes, ...window.copies]),
    [],
  )
  await click(r, 'Check and remember')
  await text(r, 'I know how to find you.')
  assert.equal(reads(), 1)
  await click(r, 'Prepare my answer')
  const response = await send(r)
  await fits(r, 'Introduction reply')
  await capture(r, 'answer-mobile')
  await receive(l, response)
  await text(l, 'An answer to my call.')
  await click(l, 'Check and remember')
  await text(l, 'I know how to find you.')
  assert.equal(reads(), 2)
  for (const p of [l, r]) {
    assert.deepEqual(await p.evaluate(() => [...window.withdrawals, ...window.issued, ...window.notes]), [])
    assert.equal(
      await p.evaluate(() => Object.values(localStorage).some((v) => /MANIFOLD\.|Manifold\.1\.|Duel·/.test(v))),
      false,
    )
    await click(p, 'Open Signal together')
    await click(p, 'Circle')
    await button(p, /1-161\d+ · Unfamiliar/).waitFor()
    await click(p, 'Signal')
    await text(p, 'Live · Unfamiliar')
  }
  await receive(l, response)
  await text(l, 'no open invitation')
  assert.equal(await button(l, 'Check and remember').count(), 0)
  await click(l, 'Discard mark')
  await click(l, 'Meet')
  await click(l, 'Prepare introduction')
  await click(l, 'Stop accepting answers')
  await text(l, 'I closed this invitation')
  await click(l, 'Close')
  await receive(
    r,
    local + '/#accord/Manifold.1.' + Buffer.from(encoded.replace('0-1', '0-8')).toString('base64url'),
  )
  await text(r, 'This mark is unreadable')
  await click(r, 'Discard mark')
  assert.equal(reads(), 2)
  await r.setViewportSize({ width: 320, height: 730 })
  await click(l, 'Relief')
  await click(r, 'Relief')
  await click(l, 'Rehearse relief')
  await click(l, 'Watch from home')
  await click(l, 'Check who is still there')
  await click(l, 'Bring it home in rehearsal')
  await text(l, 'The last visitor has gone.')
  await click(l, 'Finish rehearsal')
  assert.deepEqual(await l.evaluate(() => window.withdrawals), [])
  const orbit = async (value) => {
    visitFleet(value)
    await Promise.all([l, r].map((p) => p.evaluate((v) => window.visit(v), value)))
  }
  const readRelief = async (p, mark) => {
    await p.getByLabel('Their relief mark').fill(mark)
    await click(p, 'Read relief mark')
  }
  await orbit('9-16133')
  await click(l, 'Ask and watch · 5 min')
  const request = await l.getByLabel('My request').inputValue()
  assert.ok(!(await l.getByLabel('My request').isVisible()))
  assert.doesNotMatch(request, /testnet|structstest/)
  await click(l, 'Copy mark')
  assert.equal(await l.evaluate(() => window.copies.at(-1)), request)
  assert.match(request, /^MANIFOLD\.RELIEF\.1/)
  await readRelief(r, request.replace('9-16133', '9-16129'))
  await text(r, 'I cannot use this mark')
  await receive(r, await send(l))
  await click(r, 'Place in Relief')
  await text(r, 'Ready to read')
  assert.equal(await button(r, 'Stand watch').count(), 0)
  await click(r, 'Read relief mark')
  await text(r, 'They asked for a witness.')
  assert.equal(await button(r, 'Withdraw my visiting fleet').count(), 0)
  await click(r, 'Stand watch')
  await text(r, 'Shields hold. Ore credit is still blocked.')
  await fits(r, 'Relief')
  await capture(l, 'relief-request')
  await capture(r, 'relief-mobile')
  await click(r, 'Prepare my answer')
  const observation = await r.getByLabel('My observation').inputValue()
  await receive(l, await send(r))
  await click(l, 'Place in Relief')
  await text(l, 'My watch is resting.')
  await click(l, 'Read relief mark')
  await click(l, 'Resume watch')
  await text(l, 'My latest reading agrees.')
  await readRelief(l, observation)
  await text(l, 'I cannot use this mark')
  await r.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await text(r, 'My watch is resting.')
  assert.equal(await button(r, 'Withdraw my visiting fleet').count(), 0)
  await click(r, 'Resume watch')
  await button(r, 'Withdraw my visiting fleet').waitFor()
  await click(r, 'Meet')
  await click(r, 'Close')
  await text(r, 'My watch is resting.')
  assert.equal(await button(r, 'Withdraw my visiting fleet').count(), 0)
  await click(r, 'Resume watch')
  await click(r, 'Withdraw my visiting fleet')
  await text(r, 'My fleet returned.')
  assert.deepEqual(
    await r.evaluate(() => window.withdrawals.map(([id, o]) => [id, o.kind, o.planetId, o.relief.front])),
    [[b, 'move', '2-16133', '9-16133']],
  )
  await click(r, 'Pause here')
  await orbit('')
  await click(r, 'Resume watch')
  await text(r, 'The whole orbit is clear.')
  await click(r, 'Prepare my answer')
  await r.waitForFunction(() => document.querySelector('textarea[readonly]').value.includes('|clear|'))
  await click(l, 'Pause here')
  await click(l, 'Resume watch')
  await text(l, 'The whole orbit is clear.')
  await readRelief(l, await r.getByLabel('My observation').inputValue())
  await text(l, 'Their reading · The whole orbit is clear.')
  await click(l, 'End and prepare farewell')
  await readRelief(r, await l.getByLabel('My farewell').inputValue())
  await text(r, 'This watch has ended.')
  await click(r, 'Leave this watch')
  await readRelief(r, request)
  await text(r, 'I cannot use this mark')
  assert.ok(
    await r.evaluate(() => !localStorage.getItem('echo.accord.relief.structstestnet-111').includes('MANIFOLD.')),
  )
  await click(l, 'Signal')
  await click(r, 'Signal')
  await click(l, 'Rehearse the rhythm')
  await text(l, 'Rehearsal · no ships move')
  await click(l, 'Call from air')
  await button(l, 'Return to land').waitFor()
  await l.waitForFunction(() => window.beeps.some(([k, w]) => k === 'answer' && w > 0))
  assert.deepEqual(await l.evaluate(() => window.issued), [])
  assert.equal(await l.evaluate(() => localStorage.getItem('echo.accord.1')), null)
  await click(l, 'End rehearsal')
  await click(l, 'Call from air')
  assert.deepEqual(await l.evaluate(() => window.issued), [
    [{ kind: 'shift', structId: '5-16128', ambit: 'air' }, 'Call from air', a],
  ])
  planes[a] = 'air'
  await l.evaluate(() => window.sense('air'))
  await r.evaluate(() => window.sense('land'))
  await click(r, 'Answer from water')
  assert.deepEqual(await r.evaluate(() => window.issued), [
    [{ kind: 'shift', structId: '5-16133', ambit: 'water' }, 'Answer from water', b],
  ])
  planes[b] = 'water'
  await r.evaluate(() => window.sense('water'))
  await button(r, 'Return to land').waitFor()
  await click(l, 'Promises')
  await click(r, 'Promises')
  await fits(r, 'Promises')
  await capture(l, 'promises')
  await click(l, 'Keep this promise')
  await click(l, 'Prepare mark')
  const code = await l.getByLabel('My mark').inputValue()
  assert.doesNotMatch(code, /testnet|structstest/)
  await click(l, 'Copy for ' + b)
  assert.equal(await l.evaluate(() => window.copies.at(-1)), code)
  assert.ok(code.startsWith('MANIFOLD.ACCORD.1|'))
  const show = async (mark) => {
    await r.getByLabel('Their mark').fill(mark)
    await click(r, 'Read their mark')
  }
  // A mark prepared by the prior release remains readable.
  await show(code.replace('ACCORD.1|', 'ACCORD.1|structstestnet-111|'))
  await text(r, /Their mark is genuine/)
  assert.equal(await r.evaluate(() => localStorage.getItem('echo.collective.pledges')), null)
  assert.ok(await r.evaluate(() => !localStorage.getItem('echo.accord.1').includes('MANIFOLD.ACCORD')))
  await click(l, 'Release')
  await click(l, 'Prepare release')
  const end = await l.getByLabel('My mark').inputValue()
  assert.notEqual(end, code)
  await receive(r, await send(l))
  await click(r, 'Place in Promises')
  await text(r, 'Ready to read')
  await click(r, 'Read their mark')
  await text(r, /They released a promise/)
  await show(code)
  await text(r, /already hold this mark/)
  await click(r, 'Circle')
  await fits(r, 'Circle')
  await click(r, 'Protect from my raids')
  assert.deepEqual(await r.evaluate(() => window.notes.map((n) => [n.playerId, n.planetId, n.label])), [
    [a, '2-16128', 'World · Ally'],
  ])
  await click(r, 'Release my protection')
  assert.equal(await r.evaluate(() => window.notes[0].label), 'World · Observed')
  await click(r, 'Market')
  await text(r, '0.1 g Alpha')
  await fits(r, 'Market')
  await click(r, 'Find seller')
  await text(r, 'Companion')
  await click(r, /Beyond.*Companion/)
  await fits(r, 'Find a voice')
  await click(r, 'Silence 1-909')
  await text(r, 'I leave this space open.')
  await click(r, 'Find a voice')
  await click(r, 'Unmute 1-909')
  await text(r, 'Companion')
  await r.evaluate(() => window.mode('busy'))
  await text(r, /work in progress/)
  assert.equal(await button(r, 'Return to land').count(), 0)
  await r.evaluate(() => window.mode('preview'))
  await button(r, 'Link a hand').waitFor()
  await click(r, 'Promises')
  assert.ok(await button(r, 'Keep this promise').isDisabled())
  assert.ok(await r.getByLabel('Their mark').isDisabled())
  await r.evaluate(() => window.mode('live'))
  await r.setViewportSize({ width: 390, height: 844 })
  const toOther = await l.evaluate(() => window.challenge('1-701'))
  assert.match(toOther, /^Duel·/)
  await receive(r, await send(l))
  await text(r, 'Only 1-701 can use this mark.')
  assert.equal(await button(r, 'Open Hunt').count(), 0)
  await click(r, 'Discard mark')
  const duel = await l.evaluate((id) => window.challenge(id), b)
  const before = reads()
  await receive(r, await send(l))
  await text(r, 'Duel over an empty world')
  await fits(r, 'Invitation')
  await capture(r, 'duel-mobile')
  await click(r, 'Open Hunt')
  assert.equal(await r.evaluate(() => window.duelField()), '')
  await click(r, 'Insert duel mark')
  assert.equal(await r.evaluate(() => window.duelField()), duel)
  assert.equal(reads(), before)
  assert.equal(
    await r.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith('echo.duel.once.'))),
    false,
  )
  assert.equal(await l.evaluate(() => window.issued.length), 1)
  assert.equal(await r.evaluate(() => window.issued.length), 1)
  assert.deepEqual(errors, [])
})

test('Council needs named hands, explicit reading, a majority and a separate local choice', async (t) => {
  const { hand, receive, send, errors, capture, reads } = await encounter(t)
  const c = '1-952'
  const l = await hand(a, { width: 1320, height: 900 }),
    r = await hand(b, { width: 390, height: 844 }),
    third = await hand(c, { width: 320, height: 745 })
  const place = async (p, mark) => {
    const before = reads()
    if (mark) await receive(p, mark)
    await click(p, 'Place in Council')
    await button(p, 'Read council mark').waitFor()
    assert.equal(reads(), before, 'placing is separate from checking')
    await click(p, 'Read council mark')
  }
  const pledges = async (p) =>
    p.evaluate(() => JSON.parse(localStorage.getItem('echo.collective.pledges') || '[]'))
  await click(l, 'Council')
  await click(r, 'Council')
  await click(third, 'Council')
  await fits(third, 'Small council')
  await capture(r, 'council-mobile')
  assert.equal(await button(l, 'Propose and support').isDisabled(), true)
  const field = l.getByLabel('Public council hand')
  await field.fill(a)
  await text(l, 'That hand is one of mine.')
  assert.ok(await button(l, 'Add seat').isDisabled())
  await click(l, '100 W reserve')
  await text(l, '245 W would remain')
  await click(l, 'Home watch')
  await text(l, '345 W would remain')
  for (const id of [b, c]) {
    await field.fill(id)
    await click(l, 'Add seat')
    await button(l, 'Remove ' + id).waitFor()
  }
  await fits(l, 'Propose')
  await capture(l, 'council-propose')
  assert.equal(reads(), 0)
  await click(l, 'Propose and support')
  const call = await send(l)
  const link = new URL(call)
  const raw = Buffer.from(link.hash.slice('#accord/Manifold.1.'.length), 'base64url').toString('utf8')
  assert.match(raw, /MANIFOLD\.COUNCIL\.1\|.+\|5\|home\|1-16128@0-1,1-16133@0-8,1-952@0-1\|1-16128\|call\|/)
  assert.doesNotMatch(raw, /testnet|structstest|guest|Bearer|password|secret|privateKey|profile|planet/i)
  assert.equal(await button(l, 'Hold my fleet home · 5 min').count(), 0)
  const [file] = await Promise.all([l.waitForEvent('download'), click(l, 'Save file')])
  await r.getByLabel('Open a Manifold file').setInputFiles(await file.path())
  await place(r)
  await button(r, 'Support').waitFor()
  assert.equal(reads(), 1)
  await fits(r, 'Council vote')
  await capture(r, 'council-vote')
  await click(r, 'Support')
  await button(r, 'Hold my fleet home · 5 min').waitFor()
  assert.deepEqual(await pledges(r), [])
  const yes = await send(r)
  await place(third, call)
  await click(third, 'Dissent')
  const no = await send(third)
  await place(l, no)
  await l.getByRole('list', { name: 'Council seats' }).getByText('Dissents').waitFor()
  await place(l, yes)
  await button(l, 'Hold my fleet home · 5 min').waitFor()
  await fits(l, 'Majority')
  await capture(l, 'council-majority')
  await click(l, 'Hear all seats')
  await l.waitForFunction(() => window.seats.length >= 3)
  const pan = await l.evaluate(() => window.seats.splice(0))
  assert.ok(pan[0] < -0.8 && Math.abs(pan[1]) < 0.01 && pan[2] > 0.8)
  await place(third, yes)
  await text(third, 'A majority here')
  assert.equal(await button(third, 'Hold my fleet home · 5 min').count(), 0)
  assert.deepEqual(await pledges(third), [])
  await fits(third, 'Dissenter')
  assert.deepEqual(await pledges(l), [])
  await l.evaluate(() => window.mode('busy'))
  await text(l, 'This hand is busy')
  assert.ok(await button(l, 'Hold my fleet home · 5 min').isDisabled())
  await l.evaluate(() => window.mode('live'))
  // A delayed control check must never finish an interrupted duty.
  let resume
  const waiting = new Promise((resolve) => {
    resume = resolve
  })
  const check = '**/structs/address/*'
  const started = l.waitForRequest(check)
  await l.route(check, async (route) => {
    await waiting
    await route.fallback()
  })
  await click(l, 'Hold my fleet home · 5 min')
  await started
  await l.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  resume()
  await l.unrouteAll({ behavior: 'wait' })
  await l.waitForTimeout(160)
  assert.deepEqual(await pledges(l), [])
  assert.equal(await button(l, 'Release my hold').count(), 0)
  await click(l, 'Hold my fleet home · 5 min')
  await button(l, 'Release my hold').waitFor()
  const holds = await pledges(l)
  assert.equal(holds.length, 1)
  assert.equal(holds[0].playerId, a)
  assert.equal(holds[0].expiresAt - holds[0].createdAt, 300000)
  assert.equal(holds[0].watts, 0)
  assert.equal(holds[0].rehearsal, false)
  await click(l, 'Prepare hold report')
  await button(l, 'Hold report').waitFor()
  const report = await send(l)
  await place(r, report)
  await text(r, 'Reports hold until')
  await fits(r, 'Hold report')
  await click(r, 'Hold my fleet home · 5 min')
  await text(r, 'Possible overlap until')
  await capture(r, 'council-overlap')
  await click(r, 'Hold a common breath')
  await text(r, 'I wait for the second.')
  await text(r, '2 of 2 matched the first reading.')
  assert.deepEqual(await r.evaluate(() => window.chorus), [], 'a silent home reading never enables sound')
  await click(r, 'Release my hold')
  await text(r, 'Listening for holds')
  await text(r, 'I let this breath go.')
  assert.equal(await button(r, 'Keep this breath').count(), 0)
  await click(r, 'Withdraw my vote')
  const gone = await send(r)
  await place(l, gone)
  await text(l, 'Withdrawn')
  await text(l, 'We need 2 of 3')
  await click(l, 'Circle')
  await click(l, 'Council')
  await button(l, 'Release my hold').waitFor()
  await click(l, 'Release my hold')
  await button(l, 'Prepare release report').waitFor()
  assert.ok((await pledges(l))[0].endedAt)
  await click(l, 'Prepare release report')
  await button(l, 'Release report').waitFor()
  await place(r, await send(l))
  await text(r, 'Reports release')
  await click(l, 'Close council')
  const end = await send(l)
  await place(third, end)
  await text(third, 'The chair closed')
  await click(third, 'Forget here')
  await click(third, 'Forget this council')
  await text(third, 'Call a council.')
  await place(third, call)
  await text(third, 'already ended here')
  await click(third, 'Discard mark')
  await third.evaluate(() => window.mode('preview'))
  await text(third, 'Rehearsal · Three imagined hands')
  await click(third, 'Support')
  await text(third, 'Two voices agree')
  assert.deepEqual(await pledges(third), [])
  for (const p of [l, r, third]) {
    assert.deepEqual(await p.evaluate(() => [...window.issued, ...window.withdrawals, ...window.notes]), [])
    assert.doesNotMatch(await p.locator('body').innerText(), /testnet|structstest|privateKey|Bearer/i)
  }
  assert.deepEqual(errors, [])
})

test('light passes rendered introductions, answers and a full council without automatically reading or acting', async (t) => {
  const { hand, capture, reads, errors } = await encounter(t)
  const l = await hand(a, { width: 320, height: 730 }),
    r = await hand(b, { width: 390, height: 785 })
  const dialog = (p) => p.getByRole('dialog')
  const phrase = (p) => dialog(p).getByRole('group').getAttribute('aria-label')
  const check = async (p) => {
    assert.equal(await dialog(p).evaluate((e) => e.scrollWidth <= e.clientWidth), true)
    assert.doesNotMatch(await dialog(p).innerText(), /1-\d+|MANIFOLD\.|Duel·|Manifold\.1\./)
    assert.deepEqual(await p.evaluate(() => [...window.issued, ...window.withdrawals, ...window.copies]), [])
    assert.equal(await p.evaluate(() => location.hash), '')
  }
  const show = async (p, name) => {
    await click(p, 'Show my light')
    const image = dialog(p).locator('canvas')
    await image.waitFor()
    await check(p)
    await capture(p, name)
    const call = await phrase(p)
    assert.match(call, /^[A-Z][a-z]+ · [A-Z][a-z]+ · [A-Z][a-z]+$/)
    const png = await image.screenshot()
    return { call, png }
  }
  const choose = async (p, buffer) =>
    p.getByLabel('Choose a light image').setInputFiles({ name: 'screen.png', mimeType: 'image/png', buffer })
  const keep = async (p, light) => {
    const buttonReady = button(p, 'Keep for review')
    await buttonReady.waitFor().catch(async (e) => {
      throw Error(e.message + ' | ' + (await dialog(p).innerText()) + ' | ' + errors.join(','))
    })
    assert.equal(await phrase(p), light.call)
    await check(p)
    await buttonReady.click()
    await dialog(p).waitFor({ state: 'hidden' })
    await text(p, light.call)
  }
  const fakeCamera = async (p, png) => {
    await p.evaluate(async (data) => {
      const picture = new Image()
      picture.src = 'data:image/png;base64,' + data
      await picture.decode()
      window.cameras = []
      const media = {
        getUserMedia: async (options) => {
          const view = document.createElement('canvas')
          view.width = view.height = 900
          const ctx = view.getContext('2d')
          ctx.imageSmoothingEnabled = false
          const stream = view.captureStream(6)
          const track = stream.getVideoTracks()[0]
          const timer = setInterval(() => {
            if (track.readyState === 'ended') return clearInterval(timer)
            ctx.drawImage(picture, 0, 0, view.width, view.height)
          }, 160)
          window.cameras.push({ options, track })
          return stream
        },
      }
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: media })
    }, png.toString('base64'))
  }
  await click(l, 'Meet')
  await click(l, 'Prepare introduction')
  const call = await show(l, 'light-intro')
  await click(l, 'Hear the pattern')
  await l.waitForFunction(() => window.seats.length === 3)
  assert.deepEqual(await l.evaluate(() => window.seats), [-0.61, 0, 0.61])
  await click(r, 'Meet')
  await click(r, 'Receive light')
  await text(r, 'Camera unavailable here')
  assert.equal(await button(r, 'Use camera').count(), 0)
  await capture(r, 'light-idle')
  await choose(r, call.png)
  await keep(r, call)
  assert.equal(reads(), 0)
  await click(l, 'Hide my light')
  await click(r, 'Check and remember')
  await click(r, 'Prepare my answer')
  const reply = await show(r, 'light-reply')
  await fakeCamera(l, reply.png)
  await click(l, 'Receive light')
  assert.equal(await l.evaluate(() => window.cameras.length), 0)
  await click(l, 'Use camera')
  await button(l, 'Keep for review').waitFor()
  await capture(l, 'light-caught')
  assert.deepEqual(await l.evaluate(() => window.cameras.map((c) => [c.options.audio, c.track.readyState])), [
    [false, 'ended'],
  ])
  await keep(l, reply)
  assert.equal(reads(), 1)
  await click(l, 'Check and remember')
  await text(l, 'I know how to find you.')
  assert.equal(reads(), 2)
  await r.keyboard.press('Escape')
  for (const p of [l, r]) {
    await click(p, 'Open Signal together')
    await click(p, 'Council')
  }
  for (const id of [b, ...[1, 2, 3, 4].map((i) => '1-100000000000000000' + i)]) {
    await l.getByLabel('Public council hand').fill(id)
    await click(l, 'Add seat')
    await button(l, 'Remove ' + id).waitFor()
  }
  await click(l, 'Propose and support')
  const proposal = await show(l, 'light-council')
  await click(r, 'Receive light')
  await choose(r, proposal.png)
  await keep(r, proposal)
  await click(r, 'Place in Council')
  await button(r, 'Read council mark').waitFor()
  assert.equal(reads(), 2)
  assert.equal(
    await r.evaluate(() => Object.values(localStorage).some((v) => /MANIFOLD\.|Manifold\.1\.|Duel·/.test(v))),
    false,
    'reading is required to save a proposal',
  )
  assert.equal(await button(r, 'Support').count(), 0)
  await click(r, 'Read council mark')
  await button(r, 'Support').waitFor()
  assert.equal(reads(), 3)
  await click(l, 'Hide my light')
  await l.setViewportSize({ width: 1130, height: 820 })
  for (const p of [l, r]) await click(p, 'Promises')
  await click(l, 'Keep this promise')
  await click(l, 'Prepare mark')
  const promise = await show(l, 'light-promise-wide')
  const photo = await dialog(l).locator('canvas').screenshot({ type: 'jpeg', quality: 93 })
  await click(r, 'Receive light')
  await r
    .getByLabel('Choose a light image')
    .setInputFiles({ name: 'light.jpg', mimeType: 'image/jpeg', buffer: photo })
  await keep(r, promise)
  await click(r, 'Place in Promises')
  await text(r, 'Ready to read')
  assert.equal(reads(), 3)
  await click(r, 'Read their mark')
  await text(r, 'Their mark is genuine')
  assert.equal(reads(), 4)
  assert.equal(await r.evaluate(() => localStorage.getItem('echo.collective.pledges')), null)
  for (const p of [l, r]) {
    assert.deepEqual(await p.evaluate(() => [...window.issued, ...window.withdrawals, ...window.copies]), [])
    assert.equal(
      await p.evaluate(() =>
        Object.values(localStorage).some((v) => /MANIFOLD\.HELLO|Manifold\.1\.|data:image|Duel·/.test(v)),
      ),
      false,
    )
  }
  assert.deepEqual(errors, [])
})

// The test harness starts with all real capture APIs removed. Even late
// permission grants below are simulated with silent canvas video tracks.
test('light refuses unrelated images and stale marks, and releases capture on cancellation or interruption', async (t) => {
  const { hand, reads, errors, receive, send } = await encounter(t)
  const l = await hand(a, { width: 320, height: 640 })
  const r = await hand(b, { width: 320, height: 640 })
  await click(l, 'Meet')
  await click(l, 'Prepare introduction')
  const link = await send(l)
  await click(l, 'Show my light')
  const light = await l.getByRole('dialog').locator('canvas').screenshot()
  const screenshot = await l.screenshot()
  const close = async (p) => p.getByRole('dialog').waitFor({ state: 'hidden' })
  await l.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await close(l)
  assert.equal(await l.getByRole('dialog').count(), 0)
  await click(r, 'Meet')
  await r.evaluate(() => {
    window.modeForCamera = 'denied'
    window.streams = []
    let attempts = 0
    const camera = {
      getUserMedia: async (options) => {
        attempts++
        if (options.audio !== false) throw Error('No audio here')
        if (window.modeForCamera === 'denied') throw new DOMException('', 'NotAllowedError')
        if (window.modeForCamera === 'absent') throw new DOMException('', 'NotFoundError')
        const view = document.createElement('canvas')
        view.width = view.height = 260
        const ctx = view.getContext('2d')
        const stream = view.captureStream(4)
        window.streams.push(stream)
        if (window.modeForCamera === 'pending')
          await new Promise((resolve) => {
            window.grant = resolve
          })
        const timer = setInterval(() => {
          if (!stream.active) return clearInterval(timer)
          ctx.fillRect(0, 0, 260, 260)
        }, 200)
        return stream
      },
    }
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: camera })
    window.attempts = () => attempts
  })
  const file = async (buffer) =>
    r.getByLabel('Choose a light image').setInputFiles({ name: 'mark.png', mimeType: 'image/png', buffer })
  await click(r, 'Receive light')
  assert.equal(await r.evaluate(() => window.attempts()), 0)
  await click(r, 'Use camera')
  await text(r, 'camera stayed closed')
  await r.evaluate(() => {
    window.modeForCamera = 'absent'
  })
  await click(r, 'Use camera')
  await text(r, 'found no camera')
  await file(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://never.invalid"/></svg>'))
  await text(r, 'Choose a PNG')
  assert.equal(await button(r, 'Keep for review').count(), 0)
  const alien = qr(0, 'M')
  alien.addData('https://never.invalid/unknown', 'Byte')
  alien.make()
  const png = await r.evaluate(async (uri) => {
    const image = new Image()
    image.src = uri
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = image.width
    canvas.getContext('2d').drawImage(image, 0, 0)
    return canvas.toDataURL().split(',')[1]
  }, alien.createDataURL(7))
  await file(Buffer.from(png, 'base64'))
  await text(r, 'recognize a current light')
  assert.equal(await button(r, 'Keep for review').count(), 0)
  assert.equal(await r.evaluate(() => document.body.textContent.includes('never.invalid')), false)
  await r.evaluate(() => {
    window.modeForCamera = 'pending'
  })
  await click(r, 'Use camera')
  await r.waitForFunction(() => !!window.grant)
  await click(r, 'Close light')
  await close(r)
  await r.evaluate(() => window.grant())
  const stopped = () =>
    r.waitForFunction(
      () =>
        window.streams.length &&
        window.streams.every((s) => s.getTracks().every((t) => t.readyState === 'ended')),
    )
  await stopped()
  await r.evaluate(() => {
    window.modeForCamera = 'blank'
  })
  for (const end of ['Stop camera', 'manifold-rest', 'pagehide', 'hidden', 'Escape']) {
    await click(r, 'Receive light')
    await click(r, 'Use camera')
    await r.waitForFunction(() => document.querySelector('dialog video')?.srcObject?.active)
    if (end === 'Stop camera') {
      await click(r, 'Stop camera')
      await button(r, 'Use camera').waitFor()
      await click(r, 'Close light')
    } else if (end === 'Escape') {
      await r.keyboard.press(end)
    } else if (end === 'hidden') {
      await r.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true })
        document.dispatchEvent(new Event('visibilitychange'))
        delete document.hidden
      })
    } else await r.evaluate((name) => window.dispatchEvent(new Event(name)), end)
    await close(r)
    await stopped()
  }
  assert.equal(await r.evaluate(() => window.streams.length), 6)
  await click(r, 'Receive light')
  await file(screenshot)
  await button(r, 'Keep for review').waitFor()
  await click(r, 'Discard')
  await close(r)
  assert.equal(await button(r, 'Check and remember').count(), 0)
  await click(r, 'Receive light')
  await file(light)
  await button(r, 'Keep for review').waitFor()
  await receive(r, link)
  await close(r)
  assert.equal(await button(r, 'Keep for review').count(), 0)
  await click(r, 'Discard mark')
  await click(r, 'Meet')
  await click(r, 'Receive light')
  await file(light)
  await button(r, 'Keep for review').waitFor()
  await r.evaluate(() => {
    const real = Date.now.bind(Date)
    Date.now = () => real() + 61000
  })
  await close(r)
  assert.equal(await button(r, 'Check and remember').count(), 0)
  await r.evaluate(() => {
    const real = Date.now.bind(Date)
    Date.now = () => real() + 610000
  })
  await click(r, 'Receive light')
  await file(light)
  await text(r, 'recognize a current light')
  assert.equal(await button(r, 'Keep for review').count(), 0)
  assert.equal(reads(), 0)
  assert.deepEqual(
    await r.evaluate(() => [...window.issued, ...window.withdrawals, ...window.copies, ...window.notes]),
    [],
  )
  assert.deepEqual(errors, [])
})

test('Meet keeps the chosen second hand through Light, signs from it, and routes an addressed answer to its original hand', async (t) => {
  const { hand, second, errors, reads, send, receive, capture } = await encounter(t)
  const l = await hand(a, { width: 1050, height: 780 })
  const r = await hand(b, { width: 320, height: 720 })
  const picked = '1-770',
    other = '1-771'
  const selection = (p) => p.getByRole('combobox', { name: 'My voice' })
  const voices = (p, id) =>
    p.evaluate(
      (id) =>
        JSON.parse(localStorage.getItem('echo.accord.hello.1.structstestnet-111.' + id) || '{}').voices ?? [],
      id,
    )
  await second(l, other, 'Haven')
  await second(r, picked, 'Briar')
  await click(l, 'Meet')
  await click(r, 'Meet')
  await selection(r).selectOption({ label: 'Briar' })
  assert.equal(await selection(r).inputValue(), picked)
  await click(l, 'Prepare introduction')
  await click(l, 'Show my light')
  const png = await l.getByRole('dialog').locator('canvas').screenshot()
  await click(r, 'Receive light')
  await r
    .getByLabel('Choose a light image')
    .setInputFiles({ name: 'light.png', mimeType: 'image/png', buffer: png })
  await click(r, 'Keep for review')
  await button(r, 'Check and remember').waitFor()
  assert.equal(await selection(r).inputValue(), picked)
  assert.equal(reads(), 0)
  await fits(r, 'Second hand at review')
  await capture(r, 'meet-multiple-voice')
  await click(r, 'Check and remember')
  await text(r, 'My voice · Briar')
  assert.deepEqual(await voices(r, b), [])
  assert.deepEqual(await voices(r, picked), [a])
  await click(r, 'Prepare my answer')
  const answer = await send(r)
  const decoded = Buffer.from(new URL(answer).hash.split('Manifold.1.')[1], 'base64url').toString()
  assert.equal(decoded.split('|')[2], picked)
  assert.equal(decoded.split('|')[4], a)
  assert.deepEqual(await r.evaluate(() => window.signedBy), [picked])
  await click(l, 'Hide my light')
  await selection(l).selectOption({ label: 'Haven' })
  await receive(l, answer)
  assert.equal(await selection(l).count(), 0, 'the addressed answer has one destination')
  await click(l, 'Check and remember')
  await text(l, 'I know how to find you.')
  assert.deepEqual(await voices(l, a), [picked])
  assert.deepEqual(await voices(l, other), [])
  assert.deepEqual(await l.evaluate(() => window.signedBy), [a])
  await click(r, 'Open Signal together')
  await text(r, 'Within · ' + picked)
  await text(r, 'Beyond · ' + a)
  assert.equal(reads(), 2)
  for (const p of [l, r]) assert.deepEqual(await p.evaluate(() => [...window.issued, ...window.withdrawals]), [])
  assert.deepEqual(errors, [])
})

test('Meet refuses fallback after a missing, changed or replaced voice, including during public verification', async (t) => {
  const { hand, second, send, receive, errors, reads, pauseReads } = await encounter(t)
  const l = await hand(a, { width: 950, height: 700 }),
    r = await hand(b, { width: 320, height: 690 })
  const id = '1-801'
  await second(r, id, 'Orchid')
  await click(l, 'Meet')
  await click(l, 'Prepare introduction')
  const invite = await send(l)
  const wire = new URL(invite).hash.slice('#accord/'.length)
  await click(r, 'Meet')
  const selection = r.getByRole('combobox', { name: 'My voice' })
  await selection.selectOption({ label: 'Orchid' })
  const file = { name: 'friend.txt', mimeType: 'text/plain', buffer: Buffer.from(wire) }
  await r.getByLabel('Open a Manifold file').setInputFiles(file)
  await button(r, 'Check and remember').waitFor()
  assert.equal(await selection.inputValue(), id)
  await receive(r, invite)
  assert.equal(await selection.inputValue(), id)
  const alter = (mode) => r.evaluate((mode) => window.changeVoice(mode), mode)
  for (const mode of ['gone', 'denied', 'regrouped', 'replaced']) {
    await alter(mode)
    await text(r, 'My chosen voice changed')
    assert.equal(await selection.inputValue(), '')
    assert.equal(await button(r, 'Check and remember').count(), 0)
    assert.equal(await button(r, 'Prepare my answer').count(), 0)
    await fits(r, 'No fallback ' + mode)
  }
  assert.equal(reads(), 0)
  await alter('normal')
  await button(r, 'Check and remember').waitFor()
  assert.equal(await selection.inputValue(), id)
  let release
  const started = r.waitForRequest('**/structs/address/**', { timeout: 8000 })
  const wait = new Promise((resolve) => {
    release = resolve
  })
  pauseReads(wait)
  await click(r, 'Check and remember')
  await started
  await alter('gone')
  await text(r, 'My chosen voice changed')
  release()
  await r.waitForFunction(() => document.querySelector('select')?.disabled === false)
  assert.deepEqual(
    await r.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('echo.accord.hello.'))),
    [],
  )
  assert.deepEqual(await r.evaluate(() => window.signedBy), [])
  await selection.selectOption(b)
  await click(r, 'Check and remember')
  await button(r, 'Prepare my answer').waitFor()
  await click(r, 'Prepare my answer')
  await button(r, 'Show my light').waitFor()
  assert.deepEqual(await r.evaluate(() => window.signedBy), [b])
  assert.deepEqual(errors, [])
})

test('Meet cannot switch senders during signing or lose an addressed reply to a replacement control identity', async (t) => {
  const { hand, second, send, receive, errors, reads } = await encounter(t)
  const l = await hand(a, { width: 320, height: 790 })
  const r = await hand(b, { width: 980, height: 800 })
  const id = '1-802'
  await second(l, id, 'Iris')
  await click(l, 'Meet')
  const select = l.getByRole('combobox', { name: 'My voice' })
  await select.selectOption({ label: 'Iris' })
  await l.evaluate(() => {
    window.pauseSigner = true
  })
  await click(l, 'Prepare introduction')
  await l.waitForFunction(() => !!window.releaseSigner)
  await l.evaluate(() => window.changeVoice('gone'))
  await text(l, 'My chosen voice changed')
  await l.evaluate(() => {
    window.pauseSigner = false
    window.releaseSigner()
  })
  await l.waitForFunction(() => document.querySelector('select')?.disabled === false)
  assert.deepEqual(await l.evaluate(() => window.signedBy), [])
  assert.equal(await button(l, 'Prepare introduction').count(), 0)
  await l.evaluate(() => window.changeVoice('normal'))
  await click(l, 'Prepare introduction')
  await receive(r, await send(l))
  await click(r, 'Check and remember')
  await click(r, 'Prepare my answer')
  const answer = await send(r)
  await l.evaluate(() => window.changeVoice('replaced'))
  await text(l, 'My chosen voice changed')
  await receive(l, answer)
  await text(l, 'This hand has changed')
  assert.equal(await button(l, 'Check and remember').count(), 0)
  assert.equal(reads(), 1)
  assert.deepEqual(await l.evaluate(() => window.signedBy), [id])
  await l.evaluate(() => window.changeVoice('normal'))
  await click(l, 'Check and remember')
  await text(l, 'My voice · Iris')
  await text(l, 'I know how to find you.')
  assert.equal(reads(), 2)
  assert.deepEqual(errors, [])
})

test('a common breath needs my actual duty and a reported one. Two observations can become one optional local memory', async (t) => {
  const { hand, send, receive, errors, reads, capture, voices } = await encounter(t)
  const l = await hand(a, { width: 320, height: 706 }, true)
  const r = await hand(b, { width: 390, height: 774 })
  const take = async (p, mark) => {
    await receive(p, mark)
    await click(p, 'Place in Council')
    await click(p, 'Read council mark')
  }
  for (const p of [l, r]) await click(p, 'Council')
  await click(l, '100 W reserve')
  for (const id of [b, '1-952']) {
    await l.getByLabel('Public council hand').fill(id)
    await click(l, 'Add seat')
    await button(l, 'Remove ' + id).waitFor()
  }
  await click(l, 'Propose and support')
  await take(r, await send(l))
  await click(r, 'Support')
  await take(l, await send(r))
  const hold = 'Reserve 100 W · 5 min',
    join = 'Hold a common breath'
  await button(l, hold).waitFor()
  assert.equal(await button(l, join).count(), 0)
  await click(l, hold)
  await text(l, 'Read 1 more hold report')
  await click(r, hold)
  await click(r, 'Prepare hold report')
  await button(r, 'Hold report').waitFor()
  await take(l, await send(r))
  await button(l, join).waitFor()
  const signatures = await l.evaluate(() => window.signedBy.length)
  const before = reads()
  await click(l, 'Hear all seats')
  await button(l, 'Stop listening').waitFor()
  await click(l, 'Stop listening')
  await fits(l, 'Common breath terms')
  assert.equal(reads(), before)
  let cycle = 48000
  await l.route('**/blocks/latest', async (route) => {
    const time = await l.evaluate(() => new Date().toISOString())
    return route.fulfill({
      json: { block: { header: { chain_id: 'structstestnet-111', height: String(++cycle), time } } },
      headers: { 'Access-Control-Allow-Origin': '*' },
    })
  })
  const paths = []
  l.on('request', (req) => paths.push(new URL(req.url()).pathname))
  await l.clock.pauseAt(new Date(await l.evaluate(() => Date.now() + 1800)))
  voices.set(b, 'Vela')
  await click(l, join)
  await text(l, 'I wait for the second.')
  await l.clock.runFor(350)
  await text(l, 'Vela · seat 1')
  await text(l, 'Vela · seat 2')
  voices.delete(b)
  await l.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await text(l, 'I let this breath go')
  assert.equal(await button(l, 'Keep this breath').count(), 0)
  assert.equal(await button(l, 'Release my hold').count(), 1)
  const sound = () => l.evaluate(() => window.chorus)
  assert.equal((await sound())[0]?.cut, true)
  const spent = reads()
  await l.clock.fastForward(36000)
  assert.equal(reads(), spent, 'the second look was cancelled')
  await click(l, join)
  await text(l, 'I wait for the second.')
  await l.clock.runFor(320)
  await text(l, 'Vela')
  await text(l, 'Iris')
  await fits(l, 'First moment at 320')
  await capture(l, 'common-first')
  assert.ok(await button(l, 'Hear all seats').isDisabled())
  await l.clock.runFor(29400)
  assert.equal(reads(), spent + 2)
  await l.clock.runFor(800)
  await text(l, '2 hands with 100 W spare twice.')
  await l.clock.runFor(320)
  assert.equal(reads(), spent + 4)
  const group = await sound()
  assert.equal(group.length, 3)
  assert.ok(group.every((s) => s.stereo && s.pcm))
  assert.ok(group[2].seconds > group[1].seconds, 'the same majority has a closing sound')
  assert.ok(paths.every((p) => !p.endsWith('-952') && !p.includes('MANIFOLD')))
  assert.equal(paths.filter((p) => p.includes('/structs/substation/')).length, 6)
  await fits(l, 'Common breath at 320')
  await capture(l, 'common-return')
  const recall = () =>
    l.evaluate(() => Object.entries(localStorage).find(([k]) => k.startsWith('echo.accord.breath.'))?.[1])
  assert.equal(await recall(), undefined)
  await click(l, 'Keep this breath')
  await button(l, 'Erase memory').waitFor()
  const raw = await recall()
  assert.equal(JSON.parse(raw).first.signs, '++.')
  assert.doesNotMatch(raw, /1-161|Iris|Vela|952|guild|mark|MANIFOLD|address|[A-Za-z0-9]{24}/)
  await l.clock.runFor(4000)
  await l.setViewportSize({ width: 1240, height: 935 })
  await fits(l, 'Common breath wide')
  await capture(l, 'common-wide')
  await click(l, 'Hear both moments')
  await l.clock.runFor(200)
  assert.equal((await sound()).length, 4)
  await click(l, 'Stop sound')
  assert.equal((await sound()).at(-1).cut, true)
  assert.equal(await l.evaluate(() => window.signedBy.length), signatures)
  await click(l, 'Release my hold')
  await button(l, 'Prepare release report').waitFor()
  assert.equal(await button(l, 'Read the hands again').count(), 0)
  await text(l, 'I have since released my hold.')
  await l.clock.fastForward(16 * 60_000)
  await text(l, 'Call a council.')
  await button(l, 'Hear memory').waitFor()
  await l.reload()
  await click(l, 'Council')
  await button(l, 'Hear memory').waitFor()
  assert.equal(await button(l, 'Release my hold').count(), 0)
  const cost = reads()
  await click(l, 'Hear memory')
  await l.clock.runFor(350)
  const heard = await sound()
  assert.equal(heard.length, 1)
  assert.ok(heard[0].seconds > group[2].seconds && heard[0].stereo && heard[0].pcm)
  await capture(l, 'common-memory')
  await click(l, 'Erase memory')
  assert.equal(await recall(), undefined)
  assert.equal((await sound())[0].cut, true)
  assert.equal(reads(), cost)
  assert.equal(await button(l, 'Hear memory').count(), 0)
  for (const p of [l, r]) assert.deepEqual(await p.evaluate(() => [window.issued, window.withdrawals]), [[], []])
  assert.deepEqual(errors, [])
})
