// No request can reach a game host. Even a leaked synthetic order is signed
// for a different network. The browser gets temporary per-context keys.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { BinaryReader } from 'cosmjs-types/binary.js'
import { SignDoc, TxRaw, AuthInfo, TxBody } from 'cosmjs-types/cosmos/tx/v1beta1/tx.js'
import { PubKey } from 'cosmjs-types/cosmos/crypto/secp256k1/keys.js'
import { secp256k1 } from '@noble/curves/secp256k1'

const home = 'https://trade.invalid',
  lcd = 'https://sensor.invalid',
  chain = 'isolated-relay-812'
const local = 'echo.accord.trade.' + chain + '.1'
const from = '1-51',
  to = '1-52'
const digest = (b) => createHash('sha256').update(b).digest()
const fixture = `
  import { createRoot } from 'react-dom/client'
  import { MindContext } from './model'
  import { createGuest, updateGuest, listGuests, loadGuest } from './orders/keys'
  import { reconnectBodies, submitOrderFor } from './orders'
  import './style.css'
  import './becoming.css'
  import './accord.css'
  const root = createRoot(document.querySelector('#app'))
  window.setup = async () => {
    const people = await listGuests()
    if (!people.length) {
      for (const id of ['1-51','1-52']) {
        const guest = await createGuest(id, '0-1')
        await updateGuest(guest,{playerId:id,unclaimed:false})
      }
    }
    return Promise.all((await listGuests()).map(async g => [g.address,g.playerId,Array.from((await loadGuest(g.address)).pubkey)]))
  }
  window.order=async (request,yes=true) => {
    try { await conductRelay(request,new AbortController().signal,()=>yes);return 'ok' }
    catch { return 'closed' }
  }
  window.recall=async (destination='2-51')=>{
    const relief={from:'2-58',fleet:'9-51',ship:'5-51',world:'2-58',host:'1-58',
      front:'9-51',arrival:695,expires:Date.now()+240000}
    try {
      const r=await submitOrderFor('1-51',{kind:'move',planetId:destination,relief},
        {stillAuthorized:()=>!window.paused})
      return r.status
    }catch{return 'held'}
  }
  window.knobs={}
  window.startPlay = async () => {
    const persons = await reconnectBodies()
    const now=Date.now()
    function render(){
      const spec=window.knobs
      const bodies=persons.map((p,i)=>({id:p.playerId,name:i?'Mica':'Argus',guildId:p.guildId,capacity:380,load:75,
        powerVerified:true,observedAt:Date.now(),substationId:i?'4-2':'4-1'}))
      const m={identities:persons,identity:persons[0],bodies,preview:!!spec.preview,hearing:{active:false},
        state:{time:new Date().toISOString(),bodyStatus:{'1-51':'live','1-52':'live'},bodies:Object.fromEntries(bodies.map(p=>[p.id,p]))},
        conductor:{options:{reserve:spec.buffer||25},active:!!spec.busy},tasks:{},assembly:{frames:[]},
        campaign:{fleets:{}},sortie:{},duties:{plans:{}},refresh:()=>{},open:()=>{}}
      root.render(<MindContext.Provider value={m}><div className="becoming be-still">
        <div className="be-top">MANIFOLD</div>
        <div className="be-scroll"><section className="ac-room ac-compact">
          <header><h2>Accord</h2><nav><button aria-pressed="true">Trade</button></nav></header>
          <Trade own="1-51" now={Date.now()} quiet foreground={!spec.meet} />
        </section></div></div></MindContext.Provider>)
    }
    window.render=render
    render()
    setInterval(render,700)
  }
`
async function bundle() {
  const entry = 'src/accord-trade.tsx'
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'isolated-relay',
        enforce: 'pre',
        load(id) {
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + fixture
          if (id.endsWith('/src/orders/protocol.ts'))
            return readFileSync(id, 'utf8')
              .replace('structstestnet-111', chain)
              .replace('https://public.testnet.structs.network', lcd)
              .replace('setTimeout(resolve, ms)', 'setTimeout(resolve, 1)')
          if (id.endsWith('/src/hearing.ts')) return 'export const sound={}'
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: { lib: { entry, formats: ['es'] }, target: 'es2022', write: false, copyPublicDir: false },
  })
  return [result].flat().flatMap((r) => r.output)
}
const list = (name, rows = [], key = null) => ({ [name]: rows, pagination: { next_key: key } })
const event = (name, value) => ({
  type: 'structs.structs.Event' + name,
  attributes: [{ key: name.toLowerCase(), value: JSON.stringify(value) }],
})
const invitation = '10-14@' + to
const terms = {
  id: '10-14',
  owner: from,
  substationId: '4-14',
  rate: { amount: '1', denom: 'ualpha' },
  rateCapacity: '100000',
  capacityMinimum: '100000',
  capacityMaximum: '100000',
  durationMinimum: '300',
  durationMaximum: '300',
  providerCancellationPenalty: '0.000000000000000000',
  consumerCancellationPenalty: '0',
  accessPolicy: 'guildMarket',
  closing: false,
  reserveSetAside: false,
}
const names = [
  'AllocationCreate',
  'SubstationCreate',
  'ProviderCreate',
  'PermissionGrantOnObject',
  'AgreementOpen',
  'SubstationAllocationConnect',
  'ProviderUpdateAccessPolicy',
  'ProviderDelete',
  'ProviderRecoverBalance',
  'SubstationDelete',
  'AllocationDelete',
]

function parse(bytes, world) {
  const tx = TxRaw.decode(bytes)
  const { messages, timeoutHeight } = TxBody.decode(tx.bodyBytes)
  assert.equal(timeoutHeight, BigInt(world.height + 60))
  assert.equal(messages.length, 1)
  const msg = messages[0]
  assert.match(msg.typeUrl, /^\/structs\.structs\.Msg/)
  const action = msg.typeUrl.slice('/structs.structs.Msg'.length)
  const reader = new BinaryReader(msg.value)
  function fields(r) {
    const values = {}
    while (r.pos < r.len) {
      const tag = r.uint32(),
        type = tag & 7,
        id = tag >> 3
      assert.ok(!(id in values))
      assert.ok([0, 2].includes(type))
      values[id] =
        type === 0
          ? Number(r.uint64())
          : action === 'ProviderCreate' && id === 3
            ? fields(new BinaryReader(r.bytes()))
            : r.string()
    }
    return values
  }
  const value = fields(reader)
  const { signerInfos, fee } = AuthInfo.decode(tx.authInfoBytes)
  assert.equal(signerInfos.length, 1)
  assert.equal(fee.amount[0].denom, 'ualpha')
  assert.equal(fee.amount[0].amount, '0')
  const key = PubKey.decode(signerInfos[0].publicKey.value).key
  const guest = world.people.get(value[1])
  assert.deepEqual(Array.from(key), guest.key)
  const doc = SignDoc.encode({
    bodyBytes: tx.bodyBytes,
    authInfoBytes: tx.authInfoBytes,
    accountNumber: 7n,
    chainId: chain,
  }).finish()
  assert.ok(secp256k1.verify(tx.signatures[0], digest(doc), key))
  const buyer = ['AgreementOpen', 'AgreementClose', 'SubstationAllocationConnect'].includes(action)
  assert.equal(guest.id, buyer ? to : from)
  const expected = {
    AllocationCreate: { 2: from, 3: from, 4: 1, 5: 120000 },
    SubstationCreate: { 2: from, 3: '6-14' },
    ProviderCreate: {
      2: '4-14',
      3: { 1: 'ualpha', 2: '1' },
      4: 1,
      5: '0',
      6: '0',
      7: 100000,
      8: 100000,
      9: 300,
      10: 300,
      12: 100000,
    },
    PermissionGrantOnObject: { 2: '10-14', 3: to, 4: 262144 },
    AgreementOpen: { 2: '10-14', 3: 300, 4: 100000 },
    AgreementClose: { 2: '11-15' },
    SubstationAllocationConnect: { 2: '6-15', 3: '4-2' },
    ProviderUpdateAccessPolicy: { 2: '10-14', 3: 2 },
    ProviderDelete: { 2: '10-14', 3: 1 },
    ProviderRecoverBalance: { 2: '10-14' },
    SubstationDelete: { 2: '4-14' },
    AllocationDelete: { 2: '6-14' },
    FleetMove: { 2: '9-51', 3: '2-51' },
  }
  assert.ok(action in expected)
  delete value[1]
  assert.deepEqual(value, expected[action])
  return action
}
function apply(s, command) {
  s.height++
  switch (command) {
    case 'AllocationCreate':
      s.source = true
      return [event('Allocation', { id: '6-14' })]
    case 'SubstationCreate':
      s.relay = true
      return [event('Substation', { id: '4-14' })]
    case 'ProviderCreate':
      s.listing = { ...terms }
      return [event('Provider', s.listing)]
    case 'PermissionGrantOnObject':
      s.invite = true
      break
    case 'AgreementOpen':
      s.funds -= 300
      assert.ok(s.funds >= 0)
      s.deal = {
        id: '11-15',
        owner: to,
        providerId: '10-14',
        allocationId: '6-15',
        capacity: '100000',
        startBlock: String(s.height),
        endBlock: String(s.height + 300),
      }
      return [event('Agreement', s.deal), event('Allocation', { id: '6-15' })]
    case 'AgreementClose':
      s.funds += Number(s.deal.endBlock) - s.height
      delete s.deal
      break
    case 'SubstationAllocationConnect':
      s.attached = true
      break
    case 'ProviderUpdateAccessPolicy':
      s.listing.accessPolicy = 'closedMarket'
      break
    case 'ProviderDelete':
      delete s.listing
      s.recovery = true
      break
    case 'ProviderRecoverBalance':
      s.recovery = false
      break
    case 'SubstationDelete':
      s.relay = false
      break
    case 'AllocationDelete':
      s.source = false
      break
  }
  return []
}
async function setup(browser, files, t) {
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1240, height: 885 } })
  page.setDefaultTimeout(8000)
  t.after(() => page.close())
  const s = {
    height: 701,
    primary: 220000,
    funds: 300,
    people: new Map(),
    sent: [],
    facts: new Map(),
    observed: new Set(),
    simulations: [],
    errors: [],
    version: '0.24.0',
    rights: '33554431',
    count: 1,
    owner: to,
    cap: 0,
    extra: 0,
    draw: 75000,
    outsider: false,
  }
  page.on('pageerror', (e) => s.errors.push(e.message))
  const css = files.find((v) => v.fileName.endsWith('.css'))
  const entry = files.find((v) => v.isEntry)
  const block = '/cosmos/base/tendermint/v1beta1/blocks/',
    tx = '/cosmos/tx/v1beta1/txs'
  await page.route('**/*', async (route) => {
    try {
      const request = route.request(),
        url = new URL(request.url()),
        path = url.pathname,
        id = path.split('/').at(-1)
      if (url.origin === home) {
        if (path === '/')
          return route.fulfill({
            contentType: 'text/html',
            body:
              '<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/index.css"><div id="app"></div><script type="module" src="/' +
              entry.fileName +
              '"></script>',
          })
        if (path === '/index.css') return route.fulfill({ contentType: 'text/css', body: css.source })
        const file = files.find((f) => '/' + f.fileName === path)
        if (file) return route.fulfill({ contentType: 'application/javascript', body: file.code })
        return route.abort()
      }
      assert.equal(url.origin, lcd)
      assert.equal(request.headers().authorization, undefined)
      const send = (json, status = 200) =>
        route.fulfill({
          json,
          status,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-methods': 'GET, POST',
            'access-control-allow-headers': 'Content-Type',
          },
        })
      const missing = () => send({ message: 'object not found' }, 500)
      if (request.method() === 'OPTIONS') return send({})
      if (request.method() === 'POST') {
        const d = request.postDataJSON(),
          encoded = d.tx_bytes
        const bytes = Buffer.from(encoded, 'base64')
        const command = parse(bytes, s)
        if (path.endsWith('/simulate')) {
          s.observed.add(encoded)
          s.simulations.push(command)
          if (s.afterSimulation) await s.afterSimulation(command)
          return send({ gas_info: { gas_used: '90000' } })
        }
        assert.equal(path, tx)
        assert.ok(s.observed.delete(encoded))
        s.sent.push(command)
        const hash = digest(bytes).toString('hex').toUpperCase()
        if (s.refuse) return send({ tx_response: { txhash: hash, code: 1, raw_log: 'refused' } })
        const events = apply(s, command)
        s.facts.set(hash, { height: String(s.height), events, encoded })
        if (s.lose === command) return route.abort()
        return send({ tx_response: { txhash: hash, code: 0 } })
      }
      assert.equal(request.method(), 'GET')
      if (path.startsWith(block))
        return send({
          block: {
            header: {
              chain_id: chain,
              height: id === 'latest' ? String(s.height) : id,
              time: new Date().toISOString(),
            },
            data: {
              txs: [...s.facts.values()].filter((f) => f.height === id && !s.hideBlock).map((f) => f.encoded),
            },
          },
        })
      if (path.endsWith('/node_info'))
        return send({ default_node_info: { network: chain }, application_version: { version: s.version } })
      if (path.startsWith(tx + '/')) {
        const item = s.facts.get(id)
        if (!item || s.hideResult) return missing()
        return send({ tx_response: { txhash: id, height: item.height, code: 0, events: item.events } })
      }
      if (path.startsWith('/cosmos/auth/'))
        return send({ account: { address: id, account_number: '7', sequence: String(s.sent.length + 1) } })
      if (path.startsWith('/structs/address/'))
        return send({ address: id, playerId: s.people.get(id).id, permissions: s.rights })
      if (path.startsWith('/structs/player/')) {
        const giving = id === from
        assert.ok(giving || id === to)
        const index = giving ? 51 : 52
        return send({
          Player: {
            id,
            guildId: '0-1',
            substationId: giving ? '4-1' : s.moved ? '4-3' : '4-2',
            fleetId: '9-' + index,
            planetId: '2-' + index,
          },
          gridAttributes: {
            capacity: String(giving ? s.primary : 200000),
            load: String(giving ? (s.source ? 120000 : 0) + s.extra : 0),
            structsLoad: String(s.draw),
          },
          playerInventory: { rocks: { denom: s.currency || 'ualpha', amount: String(giving ? 0 : s.funds) } },
        })
      }
      const active = s.deal && s.height < Number(s.deal.endBlock)
      if (path.startsWith('/structs/substation/')) {
        if (id === '4-14' && !s.relay) return missing()
        const own = id === '4-2'
        const capacity = own ? 200000 + (active && s.attached ? 100000 : 0) : 120000
        const amount = own ? Math.min(Math.floor((capacity * 0.9) / s.count), s.cap || Infinity) : 0
        return send({
          Substation: { id, owner: own ? s.owner : from, deletionPending: !!s.closing },
          gridAttributes: {
            capacity: String(capacity),
            load: String(own ? 0 : active ? 100000 : 0),
            connectionCount: String(own ? s.count : s.customer ? 1 : 0),
            connectionCapacity: String(amount),
            connectionCapacityMaximum: String(own ? s.cap : 0),
          },
        })
      }
      if (path.startsWith('/structs/planet/')) {
        const front = s.front || '9-51'
        return send({
          Planet: {
            id,
            status: 'active',
            owner: '1-' + id.slice(2),
            locationListStart: front,
            locationListLast: front,
            locationListCount: '1',
            locationListExtra: '0',
          },
          planetAttributes: { blockRaiderArrived: s.arrived || '695' },
        })
      }
      if (path === '/structs/fleet/9-51')
        return send({
          Fleet: {
            id,
            owner: from,
            status: 'away',
            locationId: '2-58',
            commandStruct: s.ship || '5-51',
            locationListForward: '',
          },
        })
      if (path === '/structs/struct/5-51')
        return send({
          Struct: { id, owner: from, type: '1', locationId: '9-51', locationType: 'fleet' },
          structAttributes: { isBuilt: true, isDestroyed: false, isOnline: true },
        })
      if (path.startsWith('/structs/permission/object/')) {
        const grants = id === '10-14' && s.invite ? [{ permissionId: invitation, value: '262144' }] : []
        if (s.outsider && id === '4-2') grants.push({ permissionId: '4-2@1-33', value: '1024' })
        if (s.extraGrant && id === '10-14') grants.push({ permissionId: '10-14@1-33', value: '262144' })
        return send(list('permissionRecords', grants, s.more ? 'other-page' : null))
      }
      if (path.startsWith('/structs/guild_rank_permission/')) return send(list('guild_rank_permission_records'))
      if (path === '/structs/provider') return send(list('Provider', s.otherOffer ? [terms] : []))
      if (path.startsWith('/structs/provider/')) return s.listing ? send({ Provider: s.listing }) : missing()
      if (path.startsWith('/structs/agreement_by_provider/'))
        return send(list('Agreement', active ? [s.deal] : []))
      if (path.startsWith('/structs/provider-recovery/'))
        return s.recovery
          ? send({ recovery: { providerId: '10-14', ownerId: from, rateDenom: 'ualpha' } })
          : missing()
      if (path.startsWith('/structs/allocation/')) {
        if (id === '6-14' && s.source)
          return send({
            Allocation: {
              id,
              type: 'dynamic',
              sourceObjectId: from,
              controller: from,
              destinationId: s.relay ? '4-14' : '',
            },
            gridAttributes: { power: '120000' },
          })
        if (id === '6-15' && active)
          return send({
            Allocation: {
              id,
              type: 'providerAgreement',
              sourceObjectId: '4-14',
              controller: to,
              destinationId: s.attached ? '4-2' : '',
            },
            gridAttributes: { power: '100000' },
          })
        return missing()
      }
      throw Error('Unexpected path ' + path)
    } catch (error) {
      s.errors.push(String(error))
      return route.abort()
    }
  })
  async function boot() {
    await page.goto(home)
    const rows = await page.evaluate(() => window.setup())
    for (const [address, id, key] of rows) s.people.set(address, { id, key })
    await page.evaluate(() => window.startPlay())
  }
  const button = (name) => page.getByRole('button', { name, exact: true })
  const find = async (value) => page.getByText(value).first().waitFor()
  const click = async (name) => button(name).click()
  const action = async (step, at = '') =>
    page.evaluate(
      async ([step, head]) =>
        window.order({
          seller: '1-51',
          buyer: '1-52',
          guild: '0-1',
          destination: '4-2',
          step,
          head,
          buffer: 25,
        }),
      [step, at],
    )
  return { s, boot, page, button, click, find, action }
}
const shots = async (page, name) => {
  if (process.env.ACCORD_SCREENSHOTS)
    await page.screenshot({ path: '.private/accord-dist/trade-' + name + '.png' })
}
const reserve = 'Set aside 120 W',
  offer = 'Offer 100 W',
  invite = 'Invite the receiver',
  buy = 'Buy and connect · 0.0003 g'
const deliver = 'Connect the paid stream',
  read = 'Read path',
  shape = 'Form an empty relay'
const seal = 'Seal the invitation',
  settle = 'Close the offer',
  release = 'Return 120 W'

test('a bounded, isolated trade between two controlled hands', async (t) => {
  const files = await bundle()
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  await t.test('a relief recall can only go home and rechecks the visit after simulation', async (sub) => {
    const { s, boot, page } = await setup(browser, files, sub)
    await boot()
    assert.equal(await page.evaluate(() => window.recall('2-58')), 'held')
    assert.equal(await page.evaluate(() => window.recall('2-33')), 'held')
    assert.deepEqual(s.simulations, [])
    for (const [key, replacement] of [
      ['front', '9-67'],
      ['ship', '5-79'],
      ['arrived', '700'],
    ]) {
      s.afterSimulation = async () => {
        s[key] = replacement
      }
      assert.equal(await page.evaluate(() => window.recall()), 'held')
      delete s[key]
    }
    s.afterSimulation = async () => page.evaluate(() => (window.paused = true))
    assert.equal(await page.evaluate(() => window.recall()), 'held')
    assert.deepEqual(s.sent, [])
    await page.evaluate(() => (window.paused = false))
    s.afterSimulation = null
    assert.equal(await page.evaluate(() => window.recall()), 'confirmed')
    assert.deepEqual(s.sent, ['FleetMove'])
    assert.deepEqual(s.errors, [])
  })
  await t.test('a locked route is an exact what-if with no dispatch', async (sub) => {
    const { s, boot, page, button, find, click, action } = await setup(browser, files, sub)
    s.primary = 0
    s.funds = 0
    s.count = 6
    s.owner = '0-1'
    await boot()
    await find('220 W more needed')
    await find('If connected, each could gain 15 W.')
    assert.equal(await button(reserve).count(), 0)
    assert.equal(await action('reserve'), 'closed')
    assert.equal(await action('invite'), 'closed')
    assert.equal(await action('buy'), 'closed')
    assert.equal(await action('unknown'), 'closed')
    assert.equal(
      await page.evaluate(() =>
        window.order({
          seller: '1-51',
          buyer: '1-999',
          guild: '0-1',
          destination: '4-2',
          step: 'reserve',
          head: '',
          buffer: 25,
        }),
      ),
      'closed',
    )
    await shots(page, 'locked')
    await page.setViewportSize({ width: 360, height: 820 })
    assert.equal(await page.evaluate(() => document.querySelector('.be-scroll').scrollWidth <= innerWidth), true)
    await shots(page, 'mobile')
    s.primary = 220000
    s.owner = to
    s.count = 1
    s.funds = 300
    for (const [k, v] of Object.entries({
      primary: 219999,
      funds: 299,
      currency: 'uguild.0-1',
      owner: from,
      count: 2,
      outsider: true,
      extra: 1,
      cap: 220000,
      more: true,
      moved: true,
      rights: '33554429',
      version: '0.23.0',
      closing: true,
    })) {
      const old = s[k]
      s[k] = v
      assert.equal(await action('reserve'), 'closed', k)
      s[k] = old
    }
    await click(read)
    await button(reserve).waitFor()
    await page.evaluate(() => {
      window.knobs.busy = true
      window.render()
    })
    await find('Rest both hands')
    assert.equal(await button(reserve).isDisabled(), true)
    assert.deepEqual(s.sent, [])
    assert.deepEqual(s.simulations, [])
    assert.deepEqual(s.errors, [])
  })
  await t.test('the restricted term delivers once, expires and releases only its own power', async (sub) => {
    const { s, boot, page, button, find, click, action } = await setup(browser, files, sub)
    await boot()
    await button(reserve).waitFor()
    await shots(page, 'ready')
    s.afterSimulation = async () => {
      s.outsider = true
    }
    assert.equal(await action('reserve'), 'closed')
    assert.deepEqual(s.sent, [])
    s.outsider = false
    s.afterSimulation = async () => page.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
    await click(reserve)
    await find('I stopped.')
    assert.deepEqual(s.sent, [])
    s.afterSimulation = async () =>
      page.evaluate(async () => {
        window.knobs.meet = true
        window.render()
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      })
    await click(reserve)
    await page.waitForFunction(
      () =>
        window.knobs.meet &&
        !Array.from(document.querySelectorAll('button')).some((e) => e.textContent.includes('Set aside')),
    )
    await find('I stopped.')
    assert.deepEqual(s.sent, [])
    await page.evaluate(() => {
      window.knobs.meet = false
      window.render()
    })
    s.afterSimulation = null
    await click(reserve)
    await button(shape).waitFor()
    assert.equal(await action('reserve'), 'closed')
    await click(shape)
    await click(offer)
    await click(invite)
    await button(buy).waitFor()
    const head = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).steps.at(-1).hash, local)
    for (const [key, v] of Object.entries({
      rate: { amount: '2', denom: 'ualpha' },
      rateCapacity: '1',
      capacityMinimum: '1',
      durationMaximum: '301',
      accessPolicy: 'openMarket',
      consumerCancellationPenalty: '0.01',
      reserveSetAside: true,
      owner: '1-55',
      substationId: '4-31',
    })) {
      const old = s.listing[key]
      s.listing[key] = v
      assert.equal(await action('buy', head), 'closed', key)
      s.listing[key] = old
    }
    s.extraGrant = true
    assert.equal(await action('buy', head), 'closed')
    s.extraGrant = false
    s.afterSimulation = async () => {
      s.funds = 299
    }
    assert.equal(await action('buy', head), 'closed')
    assert.deepEqual(s.sent, names.slice(0, 4))
    s.afterSimulation = null
    s.funds = 300
    await click(buy)
    await find('I feel both ends.')
    await find('This stream contributes 90 W.')
    await shots(page, 'paid')
    assert.equal(s.funds, 0)
    assert.equal(await action('buy', head), 'closed')
    assert.deepEqual(s.sent, names.slice(0, 6))
    await click(seal)
    await find('I feel both ends.')
    assert.equal(await button(settle).count(), 0)
    s.height = Number(s.deal.endBlock)
    await click(read)
    await click(settle)
    await click('Collect remaining Alpha')
    await button('Dissolve the empty relay').waitFor()
    s.otherOffer = true
    await click('Dissolve the empty relay')
    await find('I cannot rule out')
    assert.equal(s.relay, true)
    s.otherOffer = false
    await click(read)
    await click('Dissolve the empty relay')
    await click(release)
    await find('The stream has returned.')
    assert.deepEqual(s.sent, names)
    assert.equal(s.source, false)
    assert.equal(s.relay, false)
    await boot()
    await find('The stream has returned.')
    assert.equal(await button(buy).count(), 0)
    assert.equal(await button(reserve).count(), 0)
    const body = await page.locator('body').innerText()
    assert.doesNotMatch(body, /chain|transaction|block|address|hash|ualpha|testnet|server|https:|signature/i)
    assert.deepEqual(s.errors, [])
  })
  await t.test(
    'opening Meet between purchase and connection leaves delivery for an explicit choice',
    async (sub) => {
      const { s, boot, page, button, find, click } = await setup(browser, files, sub)
      await boot()
      for (const name of [reserve, shape, offer, invite]) await click(name)
      s.afterSimulation = async (command) => {
        if (command !== 'SubstationAllocationConnect') return
        await page.evaluate(async () => {
          window.knobs.meet = true
          window.render()
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        })
      }
      await click(buy)
      await find('I stopped.')
      assert.deepEqual(s.sent, names.slice(0, 5))
      assert.equal(s.attached, undefined)
      s.afterSimulation = null
      await page.evaluate(() => {
        window.knobs.meet = false
        window.render()
      })
      await button(deliver).waitFor()
      assert.equal(await button(buy).count(), 0)
      assert.deepEqual(s.sent, names.slice(0, 5))
      await click(deliver)
      await find('I feel both ends.')
      assert.deepEqual(s.sent, names.slice(0, 6))
      assert.deepEqual(s.errors, [])
    },
  )
  await t.test('a lost purchase is recovered only by a witnessed result, never purchased again', async (sub) => {
    const { s, boot, page, button, find, click } = await setup(browser, files, sub)
    await boot()
    for (const name of [reserve, shape, offer, invite]) await click(name)
    await button(buy).waitFor()
    s.lose = 'AgreementOpen'
    s.hideResult = true
    await click(buy)
    await find('Read again to recover it.')
    assert.deepEqual(s.sent, names.slice(0, 5))
    s.hideResult = false
    s.hideBlock = true
    await boot()
    await find('Read again to recover it.')
    assert.equal(await button(deliver).count(), 0)
    s.hideBlock = false
    await click(read)
    await button(deliver).waitFor()
    assert.equal(await button(buy).count(), 0)
    s.afterSimulation = async () => {
      s.count = 2
    }
    await click(deliver)
    await find('The receiver needs a relay')
    assert.deepEqual(s.sent, names.slice(0, 5))
    s.afterSimulation = null
    await click('End the unused term')
    await find('The unused term has ended.')
    assert.equal(s.attached, undefined)
    assert.equal(s.funds, 299)
    const state = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), local)
    assert.deepEqual(Object.keys(state).sort(), ['buyer', 'destination', 'guild', 'seller', 'steps'])
    assert.ok(state.steps.every((r) => Object.keys(r).sort().join(',') === 'hash,step'))
    assert.deepEqual(s.sent, [...names.slice(0, 5), 'AgreementClose'])
    assert.deepEqual(s.errors, [])
  })
  await t.test('origin evidence cannot be replaced by a guessed object or unrelated message', async (sub) => {
    const { s, boot, page, find, click, button } = await setup(browser, files, sub)
    await boot()
    s.refuse = true
    await click(reserve)
    await find('The change was refused.')
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), local), null)
    s.refuse = false
    await click(reserve)
    await click(shape)
    await button(offer).waitFor()
    const good = await page.evaluate((k) => localStorage.getItem(k), local)
    const bad = JSON.parse(good)
    bad.steps.reverse()
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [local, JSON.stringify(bad)])
    await boot()
    await find('I lost part of this exchange.')
    assert.equal(await button(offer).count(), 0)
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [local, good])
    s.customer = true
    await boot()
    await find('The giving relay is no longer isolated')
    assert.equal(await button('Dissolve the empty relay').count(), 0)
    assert.deepEqual(s.sent, [names[0], names[0], names[1]])
    assert.deepEqual(s.errors, [])
  })
})
