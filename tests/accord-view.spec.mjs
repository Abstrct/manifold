// Two isolated temporary minds share only the public, synthetic readings below.
// No real accounts, profiles, ordering, clipboard or game connection.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'

const local = 'https://accord.test'
const a = '1-16128',
  b = '1-16133'
const fixture = `
  import { createRoot } from 'react-dom/client'
  import { MindContext } from './model'
  import { publicId } from './orders/keys'
  import { offer as duelOffer } from './duel'
  import { GiveMark as DuelOutput, TakeDuel as DuelInput } from './accord-delivery'
  import './style.css'
  import './becoming.css'
  window.issued=[]
  window.notes=[]
  window.beeps=[]
  window.notices=[]
  window.copies=[]
  window.withdrawals=[]
  window.publicId=publicId
  const id=new URL(location.href).searchParams.get('id')
  const number=id.slice(2),guildId=(id==='1-16133'?'0-8':'0-1'),identity={wallet:'guest',permissions:'1',address:publicId,playerId:id,guildId,
    planetId:'2-'+number,fleetId:'9-'+number}
  const root=createRoot(document.querySelector('#app'))
  const ship={type:1,id:'5-'+number,locationId:'9-'+number,ambit:'land',online:true,built:true,hp:3}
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
    const m={
      identity,identities:[identity],preview:mode==='preview',own:true,
      conductor:{active:mode==='busy',options:{reserve:25}},
      state:{time:new Date().toISOString(),bodyStatus:{[id]:mode==='stale'?'stale':'live'},bodies:{[id]:p}},
      tasks:{},campaign:{fleets:{}},duties:{plans:{}},assembly:{frames:[]},sortie:{},hearing:{
        active:audible,mix:{width:1},enable(){audible=true;show()}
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
  const secret=secp256k1.utils.randomPrivateKey()
  const pubkey=secp256k1.getPublicKey(secret)
  export const addressFor=key=>'test'+hex.encode(key)
  export const publicId=addressFor(pubkey)
  export async function loadGuest(){return {playerId:new URL(location.href).searchParams.get('id'),pubkey}}
  export async function signText(_,message){
    return hex.encode(secp256k1.sign(sha256(new TextEncoder().encode(message)),secret,{prehash:false,lowS:true}).toCompactRawBytes())
  }
`
const mock = {
  'orders/keys.ts': inventedKeys,
  'network.ts': `export const LCD='https://accord.test'; export async function readRoster(guildId){return ['909'].map(id=>({id:'1-'+id,guildId,name:'Companion '+id}))}`,
  'hearing.ts': `export const sound={ctx:{},outer:{}}`,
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
test('two hands signal, share and withdraw a promise and protect a world in a consent-only rehearsal', async (t) => {
  const files = await bundle(),
    entry = files.find((v) => v.isEntry),
    css = files.find((v) => v.fileName.endsWith('.css'))
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const errors = [],
    addresses = new Map(),
    planes = { [a]: 'land', [b]: 'land' }
  let height = 42000,
    visit = '',
    identityReads = 0
  const capture = async (p, name) => {
    if (process.env.ACCORD_SCREENSHOTS === '1')
      await p.screenshot({ path: '.private/accord-dist/' + name + '.png' })
  }
  async function hand(id, viewport) {
    const context = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce', viewport })
    await context.routeWebSocket('**/*', (s) => {
      errors.push('socket')
      s.close()
    })
    await context.route('**/*', (route) => {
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
            contentType: f.isEntry ? 'application/javascript' : 'text/css',
            body: f.code ?? f.source,
          })
        if (url.pathname === '/art/veil.webp') return route.fulfill({ status: 204 })
      }
      if (url.origin === 'https://public.testnet.structs.network') {
        const [, , type, value] = url.pathname.split('/'),
          n = value?.split('-')[1],
          who = '1-' + n
        if (type === 'address') identityReads++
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
                      name: who === a ? 'Vela' : who === b ? 'Iris' : 'Companion',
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
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(local + '/?id=' + id)
    await button(p, 'Call from air').waitFor()
    addresses.set(await p.evaluate(() => window.publicId), id)
    return p
  }
  const l = await hand(a, { width: 1320, height: 848 }),
    r = await hand(b, { width: 320, height: 730 })
  await fits(r, 'Signal')
  await capture(l, 'wide')
  await capture(r, 'narrow')
  await text(l, 'Live · Unfamiliar')
  await r.setViewportSize({ width: 390, height: 844 })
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
  assert.equal(identityReads, 0)
  assert.deepEqual(
    await r.evaluate(() => [...window.withdrawals, ...window.issued, ...window.notes, ...window.copies]),
    [],
  )
  await click(r, 'Check and remember')
  await text(r, 'I know how to find you.')
  assert.equal(identityReads, 1)
  await click(r, 'Prepare my answer')
  const response = await send(r)
  await fits(r, 'Introduction reply')
  await capture(r, 'answer-mobile')
  await receive(l, response)
  await text(l, 'An answer to my call.')
  await click(l, 'Check and remember')
  await text(l, 'I know how to find you.')
  assert.equal(identityReads, 2)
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
  assert.equal(identityReads, 2)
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
    visit = value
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
  const before = identityReads
  await receive(r, await send(l))
  await text(r, 'Duel over an empty world')
  await fits(r, 'Invitation')
  await capture(r, 'duel-mobile')
  await click(r, 'Open Hunt')
  assert.equal(await r.evaluate(() => window.duelField()), '')
  await click(r, 'Insert duel mark')
  assert.equal(await r.evaluate(() => window.duelField()), duel)
  assert.equal(identityReads, before)
  assert.equal(
    await r.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith('echo.duel.once.'))),
    false,
  )
  assert.equal(await l.evaluate(() => window.issued.length), 1)
  assert.equal(await r.evaluate(() => window.issued.length), 1)
  assert.deepEqual(errors, [])
})
