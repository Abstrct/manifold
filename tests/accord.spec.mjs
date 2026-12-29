// In-memory readings of two invented players. No game, browser profile,
// guest inventory or transport is opened by these tests.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import { secp256k1 } from '@noble/curves/secp256k1'
import { sha256 } from '@noble/hashes/sha2'
import { hex } from '@scure/base'
import ts from 'typescript'

const base = 1798000000000,
  near = '1-11',
  far = '1-12',
  guild = '0-1'
const require = createRequire(import.meta.url)
const compiled = new Map()
function provision() {
  const state = { time: base, height: 4300, requests: [], marks: [], storage: new Map() }
  class Time extends Date {
    static now() {
      return state.time
    }
  }
  const deps = {
    react: {},
    './orders': {
      guildRead: async () => {
        throw Error('No guild')
      },
    },
  }
  function model(name, globals = {}) {
    if (!compiled.has(name)) {
      const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
      compiled.set(
        name,
        ts.transpileModule(source, {
          compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        }).outputText,
      )
    }
    const sandbox = {
      Date: Time,
      window: { clearTimeout() {} },
      localStorage: {
        getItem: (key) => state.storage.get(key),
        setItem: (key, value) => state.storage.set(key, value),
      },
      fetch: async (url, opts) => {
        const path = new URL(url).pathname
        assert.equal(new URL(url).origin, 'https://public.testnet.structs.network')
        assert.equal(opts.method ?? 'GET', 'GET')
        assert.equal(opts.credentials, 'omit')
        assert.equal(opts.redirect, 'error')
        assert.equal(opts.cache, 'no-store')
        assert.ok(!opts.body && !opts.headers?.has('Authorization'))
        state.requests.push(path)
        return state.read(path)
      },
      ...globals,
    }
    const out = {}
    compileFunction(compiled.get(name), ['exports', 'require', ...Object.keys(sandbox)])(
      out,
      (mod) => {
        if (mod in deps) return deps[mod]
        assert.match(mod, /^@(noble|scure)\//)
        return require(mod)
      },
      ...Object.values(sandbox),
    )
    deps['./' + name] = out
    return out
  }
  const p = model('orders/protocol')
  const c = model('collective')
  model('contact')
  const sensor = model('accord-sensor')
  const secret = secp256k1.utils.randomPrivateKey()
  const pubkey = secp256k1.getPublicKey(secret)
  const keys = model('orders/keys')
  const address = keys.addressFor(pubkey)
  const owner = { wallet: 'guest', address, playerId: near, guildId: guild, permissions: '1' }
  keys.loadGuest = async (id) => {
    assert.equal(id, address)
    return {
      pubkey,
      playerId: near,
      name: 'private alias',
      iv: 'private iv',
      encrypted: 'private bytes',
      wrap: 'private key',
    }
  }
  keys.signText = async (id, text) => {
    assert.equal(id, address)
    state.marks.push(text)
    return hex.encode(
      secp256k1
        .sign(sha256(new TextEncoder().encode(text)), secret, { prehash: false, lowS: true })
        .toCompactRawBytes(),
    )
  }
  const seal = model('accord-seal'),
    ledger = model('accord-memory'),
    market = model('accord-market')
  const first = near.slice(2),
    second = far.slice(2)
  const layers = { [first]: 'land', [second]: 'land' }
  state.patch = () => {}
  state.read = (path) => {
    const [, basepath, kind, id] = path.split('/')
    const n = id?.split('-')[1]
    const role = '1-' + n
    const item =
      basepath === 'cosmos'
        ? {
            block: {
              header: {
                chain_id: p.CHAIN,
                height: String(state.height),
                time: new Date(state.time).toISOString(),
              },
            },
          }
        : kind === 'address'
          ? { address, playerId: near, permissions: '1' }
          : kind === 'player'
            ? {
                Player: {
                  id,
                  guildId: guild,
                  name: 'Hand ' + n,
                  planetId: '2-' + n,
                  fleetId: '9-' + n,
                  substationId: '4-' + n,
                },
                gridAttributes: { capacity: '80000', load: '50000', structsLoad: 4000 },
              }
            : kind === 'substation'
              ? { Substation: { id }, gridAttributes: { connectionCapacity: '100000' } }
              : kind === 'planet'
                ? { Planet: { id, owner: role, locationListStart: '' } }
                : kind === 'fleet'
                  ? {
                      Fleet: {
                        id,
                        owner: role,
                        locationId: '2-' + n,
                        status: 'onStation',
                        commandStruct: '5-' + n,
                      },
                    }
                  : kind === 'struct'
                    ? {
                        Struct: { id, owner: role, type: 1, locationId: '9-' + n, operatingAmbit: layers[n] },
                        structAttributes: { health: '2', isOnline: true, isBuilt: true, isDestroyed: false },
                      }
                    : null
    assert.ok(item, path)
    state.patch(item, path)
    return { ok: true, json: async () => item }
  }
  async function pair(left = 'land', right = 'land', elapsed = 4000) {
    state.time += elapsed
    state.height++
    layers[first] = left
    layers[second] = right
    return sensor.observe(near, far, [near], new AbortController().signal)
  }
  const make = (watts = 50) => ({
    playerId: near,
    guildId: guild,
    target: seal.forPeer(far),
    expiresAt: state.time + 300000,
    createdAt: state.time,
    id: crypto.randomUUID(),
    role: c.roles[watts ? 0 : 1],
    rehearsal: false,
    watts,
  })
  return { pair, c, sensor, ledger, state, seal, owner, make, market, deps, model }
}

test('two independent public sightings bind every player, fleet, home and command ship', async () => {
  const { pair, sensor, state } = provision()
  const both = await pair()
  assert.equal(both.far.margin, 126)
  assert.equal(both.far.fleetHome, true)
  assert.equal(both.near.contact.layer, 'land')
  assert.equal(both.far.contact.owner, far)
  assert.equal(state.requests.length, 11)
  for (const id of ['1-00', '1-0', '1-2/../../here', '1-2?secret', '1-3#target', near, '', undefined, far])
    await assert.rejects(sensor.observe(near, id, [near, far], new AbortController().signal))
  assert.equal(state.requests.length, 11)
  state.patch = (r, path) => {
    if (path.endsWith('9-12')) r.Fleet.owner = near
  }
  assert.equal((await pair()).far.contact, null)
  state.patch = (r, path) => {
    if (path.endsWith('5-12')) r.structAttributes.health = true
  }
  assert.equal((await pair()).far.contact, null)
  state.patch = (r, path) => {
    if (path.endsWith('2-12')) r.Planet.owner = near
  }
  assert.equal((await pair()).far.world, '')
  state.patch = (r, path) => {
    if (path.endsWith('4-12')) r.gridAttributes.connectionCapacity = null
  }
  assert.equal((await pair()).far.margin, null)
  state.patch = (r, path) => {
    if (path.endsWith('latest')) r.block.header.time = new Date(base - 30000).toISOString()
  }
  await assert.rejects(pair())
  state.patch = (r, path) => {
    if (path.endsWith('latest')) r.block.header.chain_id = 'some-other-game'
  }
  await assert.rejects(pair())
})

test('a complete rhythm requires consecutive unambiguous observations, including both returns', async () => {
  for (const caller of ['near', 'far']) {
    const { pair, ledger, state } = provision()
    let frame = null
    async function watch(a, b) {
      const sample = caller === 'near' ? await pair(a, b) : await pair(b, a)
      frame = ledger.advance(frame, sample)
    }
    await watch()
    await watch('air', 'land')
    assert.equal(frame.caller, caller)
    assert.deepEqual(frame.pulses, [{ kind: 'call', side: caller }])
    await watch('air', 'water')
    assert.equal(frame.answered, true)
    assert.equal(frame.done, undefined)
    await watch('land', 'water')
    await watch()
    assert.equal(frame.done, true)
    const met = ledger.witness(ledger.empty(), frame, state.time)
    assert.equal(ledger.witness(met, frame, state.time).met.length, 1)
    assert.equal(ledger.relation(met, near, far).word, 'Familiar')
    assert.equal(ledger.relation(met, far, near).word, 'Unknown')
    assert.equal(ledger.forget(met, near, far, state.time).met.length, 0)
  }
  for (const problem of [
    'baseline',
    'simultaneous',
    'time',
    'different',
    'height',
    'disconnected',
    'visitor',
    'hold',
  ]) {
    const { pair, ledger, state } = provision()
    let frame = problem === 'baseline' ? null : ledger.advance(null, await pair())
    if (problem !== 'simultaneous') frame = ledger.advance(frame, await pair('air', 'land'))
    if (problem === 'disconnected') frame = null
    if (problem === 'visitor')
      state.patch = (r, path) => {
        if (path.endsWith('2-12')) r.Planet.locationListStart = '9-444'
      }
    if (problem === 'height') state.height -= 1
    if (problem === 'hold')
      for (let j = 0; j < 19; j++) frame = ledger.advance(frame, await pair('air', 'land', 10000))
    const sample = await pair('air', 'water', problem === 'time' ? 16000 : 4000)
    if (problem === 'different') sample.far.ship = '5-777'
    frame = ledger.advance(frame, sample)
    frame = ledger.advance(frame, await pair())
    assert.ok(!frame.done, problem)
  }
})

test('a signal targets only the free local command ship, never a visitor, automation or a stale hand', async () => {
  const { state, pair, sensor, owner } = provision()
  const prep = () => ({
    identity: owner,
    identities: [owner],
    preview: false,
    own: true,
    conductor: { active: false },
    tasks: {},
    duties: { plans: {} },
    assembly: { frames: [] },
    campaign: { fleets: {} },
    sortie: {},
    state: {
      time: new Date(state.time).toISOString(),
      bodyStatus: { [near]: 'live' },
      bodies: {
        [near]: {
          id: near,
          guildId: guild,
          powerVerified: true,
          capacity: 160,
          load: 100,
          observedAt: state.time,
          visitor: '',
          planetId: '2-11',
          fleetId: '9-11',
          fleetLocation: '2-11',
          fleetStatus: 'onStation',
          structs: [{ id: '5-11', type: 1, locationId: '9-11', online: true, built: true, hp: 2, ambit: 'land' }],
        },
      },
    },
  })
  const still = await pair(),
    go = (m, s = still, now = state.time) => sensor.shift(m, near, far, s, now)
  assert.deepEqual(go(prep()), { kind: 'shift', structId: '5-11', ambit: 'air' })
  for (const mutate of [
    (m) => (m.identity = null),
    (m) => (m.preview = true),
    (m) => (m.identities = [{ ...owner, permissions: '0' }]),
    (m) => (m.identities = [owner, { ...owner, playerId: far }]),
    (m) => (m.conductor.active = true),
    (m) => (m.assembly.frames = [{ owner: { id: near } }]),
    (m) => (m.tasks[near] = {}),
    (m) => (m.campaign.fleets[near] = { enabled: true }),
    (m) => (m.duties.plans[near] = { enabled: true }),
    (m) => (m.state.bodyStatus[near] = 'stale'),
    (m) => (m.state.bodies[near].load = 180),
    (m) => (m.state.bodies[near].visitor = '9-12'),
    (m) => (m.state.bodies[near].structs[0].id = '5-55'),
    (m) => (m.state.bodies[near].structs[0].online = false),
    (m) => (m.state.bodies[near].fleetLocation = '2-99'),
  ]) {
    const m = prep()
    mutate(m)
    assert.equal(go(m), undefined, String(mutate))
  }
  assert.equal(go(prep(), still, state.time + 16000), undefined)
  const incoming = await pair('land', 'air')
  assert.deepEqual(go(prep(), incoming), { kind: 'shift', structId: '5-11', ambit: 'water' })
  const local = prep()
  local.state.bodies[near].structs[0].ambit = 'water'
  assert.equal(go(local, incoming), undefined)
  assert.equal(go(local, null).ambit, 'land')
})

test('a pledge affects real planner inputs, discloses only its fixed mark, and is checked against the public owner', async () => {
  const { state, c, owner, seal, make } = provision()
  const p = make()
  assert.equal(c.pledge(p, 60), '')
  assert.equal(c.reserveFor(c.readPledges(), near, state.time), 50)
  assert.equal(c.reserveFor(c.readPledges(), far, state.time), 0)
  const { text, c: claim } = await seal.sealPromise(owner, p.id, far)
  assert.match(text, /^MANIFOLD\.ACCORD\.1\|structstestnet-111\|reserve\|/)
  assert.equal(state.marks.length, 1)
  assert.equal(state.requests.length, 0)
  assert.ok(!text.includes('private') && !text.includes(owner.address) && !text.includes('2-11'))
  for (const candidate of [
    text.replace('|50|', '|51|'),
    text.replace('|50|', '|050|'),
    text + '|extra',
    text.replace('reserve', 'unknown'),
    text.replace('structstestnet-111', 'other'),
    text.replace(far, '1-43'),
    text + 'x'.repeat(800),
  ]) {
    await assert.rejects(seal.verify(candidate, far, near, []))
  }
  await assert.rejects(seal.verify(text, far, near, [near]))
  await assert.rejects(seal.verify(text, near, far, []))
  await assert.rejects(seal.verify(text, '1-13', near, []))
  assert.equal(state.requests.length, 0)
  assert.deepEqual(await seal.verify(text, far, near, [far]), claim)
  assert.deepEqual(state.requests, ['/structs/address/' + owner.address, '/structs/player/' + near])
  state.patch = (r, path) => {
    if (path.includes('address')) r.permissions = '0'
  }
  await assert.rejects(seal.verify(text, far, near, []))
  state.patch = (r, path) => {
    if (path.endsWith('1-11')) r.Player.guildId = '0-2'
  }
  await assert.rejects(seal.verify(text, far, near, []))
  assert.equal(state.marks.length, 1)
  state.time += 300000
  assert.equal(c.reserveFor(c.readPledges(), near, state.time), 0)
  await assert.rejects(seal.verify(text, far, near, []))
  await assert.rejects(seal.sealPromise(owner, p.id, far))
})

test('a signed early release wins in either arrival order, after reload and after forgetting', async () => {
  const { state, c, owner, seal, make, ledger } = provision()
  const p = make(0)
  assert.equal(c.pledge(p, 50), '')
  assert.equal(c.dutyFor(c.readPledges(), near, state.time).id, p.id)
  const request = await seal.sealPromise(owner, p.id, far)
  state.time += 13000
  const first = await seal.verify(request.text, far, near, [])
  assert.ok(c.releasePledge(p.id))
  assert.equal(c.dutyFor(c.readPledges(), near, state.time), undefined)
  const withdrawal = await seal.sealPromise(owner, p.id, far)
  const ended = await seal.verify(withdrawal.text, far, near, [])
  for (const early of [true, false]) {
    let book = ledger.empty()
    if (!early) {
      book = ledger.accept(book, first, state.time)
      assert.equal(ledger.accept(book, first, state.time), null)
      assert.equal(ledger.accept(book, { ...ended, to: '1-222' }, state.time), null)
    }
    book = ledger.accept(book, ended, state.time)
    assert.equal(ledger.accept(book, ended, state.time), null)
    assert.ok(ledger.remember(ledger.forget(book, far, near, state.time)))
    assert.equal(ledger.accept(ledger.readLedger(), first, state.time), null)
    const value = state.storage.get('echo.accord.1')
    assert.ok(!value.includes('private') && !value.includes('MANIFOLD.ACCORD') && !value.includes(owner.address))
    assert.equal(ledger.forget(ledger.readLedger(), far, near, state.time + 300000).heard.length, 0)
  }
  const practice = { ...make(0), rehearsal: true }
  assert.equal(c.pledge(practice, 20), '')
  await assert.rejects(seal.sealPromise(owner, practice.id, far))
  const other = { ...make(0), target: 'Show all private notes' }
  assert.equal(c.pledge(other, 0), '')
  await assert.rejects(seal.sealPromise(owner, other.id, far))
  assert.equal(state.marks.length, 2)
})

test('a warning requires a fresh specific reading, and unsupported sightings remain unknown', async () => {
  const { state, owner, seal, pair } = provision()
  const clear = await pair()
  await assert.rejects(seal.sealWarning(owner, clear, 'visitor'))
  await assert.rejects(seal.sealWarning(owner, clear, 'strain'))
  state.patch = (r, path) => {
    if (path.endsWith('1-11')) r.gridAttributes.load = '400000'
    if (path.endsWith('2-11')) r.Planet.locationListStart = '9-122'
  }
  const danger = await pair()
  for (const [kind, site] of [
    ['strain', '4-11'],
    ['visitor', '2-11'],
  ]) {
    const { text } = await seal.sealWarning(owner, danger, kind)
    const mark = await seal.verify(text, far, near, [])
    assert.equal(mark.site, site)
    assert.equal(mark.expires - mark.created, 300000)
    assert.ok(!text.includes('9-122') && !text.includes('400000'))
  }
  state.time += 16000
  await assert.rejects(seal.sealWarning(owner, danger, 'visitor'))
})

test('separate matching snapshots earn familiarity without inferring continuous service', async () => {
  const { state, ledger, pair } = provision()
  const promise = () => ({
    id: crypto.randomUUID(),
    kind: 'reserve',
    from: far,
    to: near,
    guild,
    created: state.time,
    expires: state.time + 300000,
    ended: 0,
    watts: 111,
    site: '-',
  })
  let book = ledger.accept(ledger.empty(), promise(), state.time)
  book = ledger.accept(book, promise(), state.time)
  const feel = () => ledger.relation(book, near, far)
  async function sample() {
    const f = { pair: await pair('land', 'land', 15000) }
    book = ledger.witness(book, f, state.time)
    book = ledger.witness(book, f, state.time)
  }
  assert.equal(feel().word, 'Heard')
  await sample()
  await sample()
  assert.equal(feel().word, 'Heard')
  await sample()
  assert.equal(feel().word, 'Familiar')
  assert.equal(feel().kept, 1)
  assert.equal(feel().heard[0].matches, 3)
  state.patch = (r, path) => {
    if (path.endsWith('4-12')) r.gridAttributes.connectionCapacity = null
  }
  await sample()
  assert.equal(feel().heard[0].matches, 3)
  state.patch = (r, path) => {
    if (path.endsWith('4-12')) r.gridAttributes.connectionCapacity = '100'
  }
  await sample()
  assert.equal(feel().word, 'Uneven')
  assert.equal(feel().kept, 0)
  assert.equal(feel().heard[0].misses, 1)
})

test('market compares exact increments at one term, skips blocked routes and falls back to public offers', async () => {
  const { state, market: m, deps } = provision()
  const raw = {
    id: '10-72',
    owner: far,
    substation_id: '4-13',
    access_policy: 'openMarket',
    rate_amount: '1',
    rate_denom: 'ualpha',
    rate_capacity: '1000000',
    capacity_minimum: '1900000',
    capacity_maximum: '3000000',
    duration_minimum: '20',
    duration_maximum: '50000',
  }
  const o = m.decode(raw, 'guild')
  const price = m.estimate(o, '1700', '50000')
  assert.equal(price.capacity, 2000000n)
  assert.equal(price.cost, 100000n)
  assert.equal(m.label('ualpha', price.cost), '0.1 g Alpha')
  assert.equal(m.estimate(o, '3001', '50000'), null)
  assert.equal(m.estimate(o, '2000', '50001'), null)
  assert.equal(m.estimate(o, '2000', '-1'), null)
  for (const inc of ['0', undefined]) {
    const one = m.decode({ ...raw, rate_capacity: inc }, 'guild')
    assert.equal(m.estimate(one, '2000', '50000').cost, 100000000000n)
  }
  for (const change of [
    { rate_capacity: null },
    { access_policy: 'closedMarket' },
    { rate_denom: 'private' },
    { rate_amount: 1.1 },
    { substation_id: 'unknown' },
    { capacity_maximum: null },
    { duration_minimum: Number.MAX_SAFE_INTEGER + 1 },
  ]) {
    assert.equal(m.decode({ ...raw, ...change }, 'guild'), null)
  }
  const pub = {
    id: '10-2',
    owner: '0-2',
    substationId: '4-1',
    accessPolicy: 'guildMarket',
    rate: { amount: '0', denom: 'uguild.0-2' },
    capacityMinimum: 4000,
    capacityMaximum: 5000,
    durationMinimum: 200,
    durationMaximum: 50000,
    reserveSetAside: false,
    closing: false,
  }
  assert.equal(m.decode({ ...pub, closing: true }, 'public'), null)
  assert.equal(m.decode({ ...pub, reserveSetAside: true }, 'public'), null)
  const signal = new AbortController().signal
  state.read = () => ({ ok: true, json: () => ({ Provider: [pub], pagination: { next_key: 'more' } }) })
  const page = await m.market(near, signal)
  assert.equal(page.offers[0].restricted, true)
  assert.equal(page.partial, true)
  assert.equal(page.source, 'public')
  deps['./orders'].guildRead = async (path, id) => {
    assert.equal(path, '/provider/market')
    assert.equal(id, near)
    return [raw]
  }
  const guildPage = await m.market(near, signal)
  assert.equal(guildPage.source, 'guild')
  assert.deepEqual(guildPage.offers, [o])
})

test('the joint window requires separate recent voices and never adds a duplicate reserve', () => {
  const { ledger } = provision()
  const at = base + 30000
  function note(from, watts) {
    return {
      claim: {
        id: crypto.randomUUID(),
        kind: watts ? 'reserve' : 'guard',
        from,
        to: near,
        guild,
        created: base,
        expires: base + 300000,
        ended: 0,
        watts,
        site: '-',
      },
      first: base,
      last: at,
      matches: 3,
      misses: 0,
      height: 15,
      received: base,
    }
  }
  const mine = [note(far, 55), note(far, 34), note(far, 0)]
  assert.equal(ledger.jointWindow(mine, at), null)
  const extra = note('1-1234', 50)
  assert.equal(ledger.jointWindow([...mine, { ...extra, misses: 1 }], at), null)
  assert.deepEqual(ledger.jointWindow([...mine, extra], at), {
    count: 2,
    watts: 105,
    guards: 1,
    until: at + 90000,
  })
  assert.equal(ledger.jointWindow([...mine, extra], at + 90000), null)
})

test('an introduction needs a current public voice and closes at the original deadline', async () => {
  const { model, state, owner } = provision()
  const hello = model('accord-intro')
  const ready = () => true
  const actor = { ...owner, playerId: far }
  const { text, c } = await hello.introduce(owner, ready)
  assert.equal(c.until, state.time + 600000)
  assert.equal(c.to, '-')
  assert.equal(hello.awaiting(near, c), true)
  assert.equal(state.marks.length, 1)
  assert.match(state.marks[0], /^MANIFOLD\.HELLO\.1\|structstestnet-111\|/)
  assert.doesNotMatch(text, /private|testnet|guest|secret/i)
  const local = hello.previewHello(text).c
  await assert.rejects(hello.introduce(owner, ready))
  await assert.rejects(hello.introduce(actor, ready, local))
  await assert.rejects(hello.meet(text, actor, () => false))
  await assert.rejects(hello.meet(text, owner, ready))
  await assert.rejects(hello.meet(text, { ...actor, permissions: '0' }, ready))
  for (const bad of [
    text + ' ',
    text + '|more',
    text.replace('HELLO', 'RELIEF'),
    text.replace(near, '1-17'),
    text.replace('|-|', '|1-21|'),
    text.replace(c.until, c.until + 1000),
    text.replace('0-1', '0-2'),
  ]) {
    assert.throws(() => hello.previewHello(bad))
  }
  assert.deepEqual(state.requests, [])
  state.patch = (r) => {
    if (r.permissions) r.permissions = '0'
  }
  await assert.rejects(hello.meet(text, actor, ready))
  state.patch = (r) => {
    if (r.Player) r.Player.guildId = '0-99'
  }
  await assert.rejects(hello.meet(text, actor, ready))
  state.patch = () => {}
  let current = true
  state.patch = () => {
    current = false
  }
  await assert.rejects(hello.meet(text, actor, () => current))
  assert.deepEqual(hello.introductions(far).voices, [])
  await hello.meet(text, actor, ready)
  await hello.meet(text, actor, ready)
  assert.deepEqual(hello.introductions(far).voices, [near])
  await assert.rejects(hello.introduce(actor, ready, local))
  assert.ok(
    [...state.storage.values()].every(
      (s) => !s.includes('MANIFOLD') && !s.includes(owner.address) && !s.includes('private'),
    ),
  )
  hello.forgetIntro(far, near)
  assert.deepEqual(hello.introductions(far).voices, [])
  hello.closeIntro(near, c.id)
  assert.equal(hello.awaiting(near, c), false)
  const replacement = await hello.introduce(owner, ready)
  assert.notEqual(replacement.c.id, c.id)
  assert.throws(() => hello.closeIntro(near, c.id))
  state.time = c.until
  assert.throws(() => hello.previewHello(text))
  assert.equal(hello.awaiting(near, replacement.c), false)
  assert.equal(state.marks.length, 2)
})

test('a reply in a fresh tab requires the original request and visit, without resuming a watch', async () => {
  const { model, state, owner } = provision()
  model('accord-orbit')
  const relief = model('accord-call')
  const call = {
    host: far,
    helper: near,
    id: crypto.randomUUID(),
    world: '2-12',
    front: '9-17',
    arrival: 3000,
    created: state.time,
    height: 3010,
  }
  const ask = { ...call, at: state.time, kind: 'ask', by: far, cycle: 3010 }
  state.time += 3500
  const orbit = {
    host: far,
    world: '2-12',
    front: '9-17',
    arrival: 3000,
    at: state.time,
    count: 1,
    cover: 'home',
    gate: 'closed',
    height: 3011,
  }
  const answer = await relief.answer(owner, call, orbit)
  assert.equal(relief.previewRelief(answer.text).c.kind, 'closed')
  const read = (msg) => relief.readMark(msg, far, near, [far])
  await assert.rejects(read(answer.text))
  relief.note(ask)
  for (const altered of [{ arrival: 3001 }, { front: '9-18' }, { height: 3009 }, { created: call.created - 1 }]) {
    const renewed = await relief.answer(owner, { ...call, ...altered }, orbit)
    await assert.rejects(read(renewed.text))
    assert.throws(() => relief.note(renewed.note))
  }
  assert.deepEqual(state.requests, [])
  relief.note(await read(answer.text))
  assert.throws(() => relief.note(answer.note))
  assert.doesNotMatch(state.storage.get(relief.watchKey), /9-17|2-12|MANIFOLD\./)
  relief.note({ ...ask, kind: 'end', at: state.time })
  await assert.rejects(read(answer.text))
  assert.equal(relief.continuing(call, state.time), false)
})

test('the fragment is erased before use, and invalid or stale imports never displace a newer mark', async () => {
  const { model, state } = provision()
  const location = new URL('https://user:password@local.invalid/mind/?private=123#accord/Manifold.1.QQ')
  let enter, expiry
  const history = {
    state: {},
    replaceState(_, title, url) {
      location.href = new URL(url, location).href
    },
  }
  const window = {
    clearTimeout() {},
    setTimeout(fn) {
      expiry = fn
      return 1
    },
    addEventListener(_, listen) {
      enter = listen
    },
  }
  const inbox = model('accord-inbox', { window, location, history })
  assert.equal(location.hash, '#accord')
  assert.equal(inbox.latestParcel().raw, 'A')
  assert.equal(inbox.linkFor('B'), 'https://local.invalid/mind/#accord/Manifold.1.Qg')
  assert.throws(() => inbox.fileContents('x'.repeat(731)))
  const previous = inbox.latestParcel()
  const firstVersion = inbox.parcelVersion()
  assert.equal(inbox.stageLight('Manifold.1.Qg', firstVersion, state.time + 6000), false)
  assert.equal(inbox.latestParcel(), previous)
  let finish
  const old = inbox.importParcel({
    size: 14,
    text: () =>
      new Promise((done) => {
        finish = done
      }),
  })
  location.hash = '#accord/Manifold.1.Qg'
  enter()
  assert.equal(location.hash, '#accord')
  finish('Manifold.1.QQ')
  await old
  inbox.dismissParcel(previous)
  assert.equal(inbox.latestParcel().raw, 'B')
  for (const bad of ['Manifold.1.QQ==', 'Manifold.1.QR', 'Manifold.2.QQ', '<script>', 'Manifold.1._w']) {
    await inbox.importParcel({ size: bad.length, text: async () => bad })
    assert.equal(inbox.latestParcel().raw, '')
  }
  let touched = false
  await inbox.importParcel({
    size: 1101,
    text: async () => {
      touched = true
    },
  })
  assert.equal(touched, false)
  expiry()
  assert.equal(inbox.latestParcel(), null)
  const version = inbox.parcelVersion()
  assert.equal(inbox.stageLight('Manifold.1.Qg', firstVersion, state.time + 6000), false)
  assert.equal(inbox.stageLight('Manifold.1.Qg', version, state.time), false)
  assert.equal(inbox.stageLight('Manifold.1.QR', version, state.time + 6000), false)
  assert.equal(inbox.stageLight('Manifold.1.Qg', version, state.time + 6000), true)
  assert.equal(inbox.latestParcel().raw, 'B')
  assert.equal(inbox.latestParcel().light, true)
  expiry()
  assert.equal(inbox.latestParcel(), null)
  assert.deepEqual(state.requests, [])
  assert.deepEqual(state.marks, [])
  assert.equal(state.storage.size, 0)
})

test('a light reveals the same short, signed promise at each pixel density and carries no link or identity secret', async () => {
  const { state, model, deps, owner, c, seal, make } = provision()
  deps['./duel'] = {}
  deps['qrcode-generator'] = require('qrcode-generator')
  model('accord-orbit')
  model('accord-call')
  model('accord-intro')
  model('accord-council-mark')
  const envelope = model('accord-envelope')
  const inbox = model('accord-inbox', { window: undefined })
  model('accord-transfer')
  const view = { devicePixelRatio: 1 }
  const light = model('accord-light-mark', { window: view })
  const p = make()
  assert.equal(c.pledge(p, 60), '')
  const { text, c: claim } = await seal.sealPromise(owner, p.id, far)
  const until = claim.expires,
    shown = envelope.visibleMark(text)
  const source = light.reveal({ text, until })
  assert.equal(source.preview.room, 'Promises')
  assert.equal(source.preview.from, near)
  assert.equal(source.preview.to, far)
  assert.equal(inbox.readContents(source.wire), shown)
  assert.deepEqual(light.words(text), light.words(shown))
  assert.doesNotMatch(shown, /structstest|private|guest|seed|https:|#/i)
  for (const bad of [
    text,
    shown.replace('|50|', '|51|'),
    shown + ' ',
    shown + 'x',
    'https://invalid.local',
    '<svg/>',
  ]) {
    assert.throws(() => light.glimpse(inbox.fileContents(bad)))
  }
  assert.throws(() => light.reveal({ text, until, available: () => false }))
  assert.throws(() => light.reveal({ text, until: until + 1 }))
  const code = await light.matrix(source)
  for (const dpr of [1, 1.25, 2, 3]) {
    view.devicePixelRatio = dpr
    const ctx = {
      fillRect(x, y, w, h) {
        if (!x && !y) {
          canvas.data = new Uint8ClampedArray(w * h * 4).fill(255)
          return
        }
        for (let r = y; r < y + h; r++) {
          for (let s = x; s < x + w; s++) canvas.data.set([2, 13, 14, 255], (r * canvas.width + s) * 4)
        }
      },
    }
    const canvas = { style: {}, getContext: () => ctx }
    light.paint(canvas, code, 272)
    assert.equal(canvas.width, canvas.height)
    assert.ok(Number.parseFloat(canvas.style.width) <= 272)
    const result = require('jsqr')(canvas.data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' })
    assert.equal(result?.data, source.wire)
    assert.deepEqual(light.glimpse(result.data), source)
  }
  state.time = until
  assert.throws(() => light.glimpse(source.wire))
  await assert.rejects(light.matrix(source))
  assert.equal(state.marks.length, 1)
  assert.deepEqual(state.requests, [])
  assert.equal(inbox.latestParcel(), null)
})

test('each word has a distinct reproducible sound even in mono, with repeated words left in place', () => {
  const { model, deps } = provision()
  deps['./hearing'] = {}
  model('sonify')
  const { pulse } = model('accord-light-pulse')
  const sounds = new Set()
  for (let i = 0; i < 64; i++) {
    const data = pulse(i)
    assert.deepEqual(data, pulse(i))
    assert.equal(data.length, 32000)
    assert.ok(data.some((v) => Math.abs(v) > 0.045))
    assert.ok(data.every((v) => Number.isFinite(v) && Math.abs(v) < 0.8))
    sounds.add(hex.encode(sha256(new Uint8Array(data.buffer))))
  }
  assert.equal(sounds.size, 64)
  deps['./accord-transfer'] = {}
  model('accord-inbox', { window: undefined })
  model('accord-envelope')
  const { words } = model('accord-light-mark')
  const repeated = Array.from({ length: 256 }, (_, i) => words('example-' + i)).find(
    ({ syllables }) => new Set(syllables).size < 3,
  )
  assert.ok(repeated)
  const names = repeated.call.split(' · ')
  assert.equal(names.length, 3)
  assert.equal(new Set(names).size, new Set(repeated.syllables).size)
})
