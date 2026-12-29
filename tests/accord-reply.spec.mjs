// Synthetic clocks, players, receipts and public observations. No browser,
// private player, transport, credentials or game service is involved.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const compiled = new Map()
const own = '1-123',
  peer = '1-456'
const flush = () => new Promise((resolve) => setImmediate(resolve))
function fixture() {
  const s = {
    time: 1798000000000,
    mono: 10,
    height: 1000,
    known: true,
    held: false,
    pending: false,
    storage: new Map(),
    locked: false,
    seen: [],
    sent: [],
    requested: [],
    notes: [],
    statuses: [],
    before: async () => {},
    after: async () => {},
    look: (pair) => pair,
  }
  const deps = {
    react: {},
    './accord-intro': { introductions: (id) => ({ voices: s.known && id === own ? [peer] : [] }) },
    './accord-inbox': { latestParcel: () => s.parcel },
    './accord-seal': {},
    './dream-log': {},
    './conductor': { outstanding: () => s.held },
  }
  const env = {
    document: { hidden: false },
    performance: { now: () => s.mono },
    localStorage: { getItem: (key) => s.storage.get(key) ?? null },
    window: {
      setTimeout(fn) {
        s.timeOut = fn
        return 1
      },
      clearTimeout() {},
      setInterval(fn) {
        s.poll = fn
        return 2
      },
      clearInterval() {},
    },
    navigator: {
      locks: {
        async request(id, options, fn) {
          assert.equal(id, 'manifold.accord.reply.' + own)
          assert.equal(options.ifAvailable, true)
          if (s.locked) return fn(null)
          s.locked = true
          try {
            return await fn({})
          } finally {
            s.locked = false
          }
        },
      },
    },
    Date: class extends Date {
      static now() {
        return s.time
      }
    },
    fetch: () => {
      throw Error('No connections in this test')
    },
  }
  function load(id) {
    if (!compiled.has(id))
      compiled.set(
        id,
        ts.transpileModule(readFileSync(new URL('../src/' + id + '.ts', import.meta.url), 'utf8'), {
          compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
        }).outputText,
      )
    const out = {}
    compileFunction(compiled.get(id), ['exports', 'require', ...Object.keys(env)])(
      out,
      (key) => {
        if (!(key in deps)) throw Error('Unexpected ' + key)
        return deps[key]
      },
      ...Object.values(env),
    )
    return (deps['./' + id] = out)
  }
  load('orders/protocol')
  load('collective')
  load('contact')
  load('will')
  load('dream-archive')
  const sensor = load('accord-sensor')
  const { advance } = load('accord-memory')
  const { Reply, readiness } = load('accord-reply')
  const authority = {
    wallet: 'guest',
    permissions: '1',
    address: 'invented here',
    playerId: own,
    planetId: '2-123',
    fleetId: '9-123',
    guildId: '0-1',
  }
  const unit = { id: '5-123', locationId: '9-123', ambit: 'land', type: 1, hp: 3, built: true, online: true }
  const local = {
    id: own,
    planetId: '2-123',
    fleetId: '9-123',
    fleetStatus: 'onStation',
    fleetLocation: '2-123',
    guildId: '0-1',
    structs: [unit],
    visitor: '',
    powerVerified: true,
    capacity: 450,
    load: 50,
  }
  const m = {
    preview: false,
    own: true,
    identity: authority,
    identities: [authority],
    hearing: { active: true, mix: { still: false, level: 0.55 } },
    assembly: { frames: [] },
    tasks: {},
    sortie: {},
    duties: { plans: {} },
    campaign: { fleets: {}, records: [] },
    chronicle: { records: [] },
    memories: [],
    conductor: { active: false, options: { reserve: 25 } },
    state: { bodyStatus: { [own]: 'live' }, bodies: { [own]: local } },
    save: (e) => s.notes.push(e),
    refresh: (id) => assert.equal(id, own),
  }
  const scene = { m, own, peer, local: [own], frame: null, enabled: true, audible: true }
  function elapse(ms) {
    s.time += ms
    s.mono += ms
    m.state.time = new Date(s.time).toISOString()
    local.observedAt = s.time
  }
  function pair(left = 'land', right = 'land', ms = 4100, steps = 2) {
    elapse(ms)
    s.height += steps
    const side = (id, layer) => {
      const n = id.slice(2)
      const end = {
        id,
        guild: id === own ? '0-1' : '0-8',
        world: '2-' + n,
        ship: '5-' + n,
        fleet: '9-' + n,
        station: '4-' + n,
        name: id === own ? 'Aria' : 'Cress',
        visitor: false,
        fleetHome: true,
        margin: 400,
      }
      return {
        ...end,
        contact: {
          layer,
          at: s.time,
          height: s.height,
          ship: end.ship,
          fleet: end.fleet,
          position: end.world,
          owner: id,
          there: false,
        },
      }
    }
    unit.ambit = left
    const reading = { at: s.time, height: s.height, near: side(own, left), far: side(peer, right) }
    scene.frame = advance(scene.frame, reading)
    return reading
  }
  pair()
  sensor.observe = async (id, other, roster, signal) => {
    assert.equal(signal.aborted, false)
    assert.equal(id, own)
    assert.equal(other, peer)
    assert.deepEqual(roster, [own])
    s.seen.push(other)
    return s.look(structuredClone(scene.frame.pair))
  }
  deps['./orders'] = {
    followUnresolved: async () => s.pending,
    submitOrderFor: async (id, order, opt) => {
      const ok = () => !opt.signal.aborted && opt.stillAuthorized() === true
      assert.equal(id, own)
      s.requested.push(order)
      if (!ok()) throw Error('No permission')
      await s.before(order)
      if (!ok() || !(await opt.recheckPosition('afterSimulation'))) throw Error('Veto')
      await s.after(order)
      if (!ok()) throw Error('Veto')
      s.sent.push(order)
      const sent = { status: 'confirmed', height: s.height + 1 }
      return s.receipt ? s.receipt(order, sent) : sent
    },
  }
  const { replyOnce } = load('accord-reply-run')
  const start = () =>
    replyOnce(
      scene,
      () => scene,
      (v) => s.statuses.push(v),
    )
  const run = async () => {
    const session = start()
    await flush()
    pair()
    session.update()
    assert.equal(s.statuses.at(-1).stage, 'armed')
    return async (...args) => {
      if (args.length) pair(...args)
      session.update()
      await flush()
      return s.statuses.at(-1)
    }
  }
  return { s, env, scene, m, unit, local, pair, elapse, start, run, Reply, readiness, authority }
}
const water = { kind: 'shift', structId: '5-123', ambit: 'water' }
const land = { ...water, ambit: 'land' }

test('one fresh call, one acknowledged water reply and one return to the same home', async () => {
  const { s, run } = fixture()
  const tick = await run()
  assert.equal((await tick('land', 'air')).stage, 'seeking')
  await tick()
  await tick('land', 'air')
  assert.equal((await tick('water', 'air')).stage, 'together')
  await tick('water', 'air')
  assert.equal((await tick('water', 'land')).stage, 'returning')
  assert.equal((await tick('land', 'land')).stage, 'complete')
  await tick('land', 'air')
  assert.deepEqual(s.sent, [water, land])
  assert.deepEqual(s.seen, [peer, peer])
  assert.equal(s.notes.length, 2)
  assert.equal(s.locked, false)
  assert.ok(s.notes.every((n) => n.playerId === own && !JSON.stringify(n).includes('invented here')))
})

test('a current introduction, two clear homes, authority and idle power headroom are required', () => {
  const cases = [
    (x) => (x.s.known = false),
    (x) => (x.s.parcel = {}),
    (x) => (x.scene.enabled = false),
    (x) => x.scene.local.push(peer),
    (x) => x.s.storage.set('echo.bodyBearings', JSON.stringify([peer])),
    (x) => x.s.storage.set('echo.voices.' + own + '.0-1.muted', JSON.stringify([peer])),
    (x) => x.s.storage.set('echo.collective.pledges', '[{}]'),
    (x) =>
      x.s.storage.set(
        'echo.collective.pledges',
        JSON.stringify([
          {
            id: 'd',
            playerId: own,
            guildId: '0-1',
            target: 'hold',
            role: 'Watch the flank',
            watts: 0,
            createdAt: x.s.time,
            expiresAt: x.s.time + 5000,
            rehearsal: false,
          },
        ]),
      ),
    (x) => x.pair('land', 'air'),
    (x) => x.pair('water', 'land'),
    (x) => x.pair('air', 'land'),
    (x) => (x.scene.frame.pair.far.contact = null),
    (x) => (x.scene.frame.pair.near.visitor = true),
    (x) => (x.scene.frame.pair.far.fleetHome = false),
    (x) => (x.scene.frame.pair.far.margin = null),
    (x) => (x.scene.frame.pair.far.contact.position = '2-300'),
    (x) => (x.scene.frame.pair.near.margin = 24),
    (x) => (x.scene.frame.pair.far.guild = ''),
    (x) => (x.authority.permissions = '2'),
    (x) => (x.authority.fleetId = '9-122'),
    (x) => x.m.identities.push({ ...x.authority, playerId: peer }),
    (x) => (x.m.preview = true),
    (x) => (x.m.state.bodyStatus[own] = 'stale'),
    (x) => (x.local.load = 426),
    (x) => (x.local.visitor = '9-44'),
    (x) => (x.local.powerVerified = false),
    (x) => (x.local.observedAt -= 110000),
    (x) => (x.m.hearing.mix.still = true),
    (x) => x.m.assembly.frames.push({ owner: { id: own } }),
    (x) => (x.m.campaign.fleets[own] = { enabled: true }),
    (x) => (x.m.campaign.war = { active: true }),
    (x) => (x.m.tasks[own] = {}),
    (x) => (x.m.conductor.active = true),
    (x) => (x.m.duties.plans[own] = { enabled: true }),
    (x) => (x.m.sortie.activeId = own),
    (x) => (x.m.afterTurn = { active: true }),
    (x) => (x.s.held = true),
    (x) => (x.unit.hp = 0),
    (x) => (x.env.document.hidden = true),
    (x) => x.elapse(16000),
  ]
  for (const invalidate of cases) {
    const x = fixture()
    assert.equal(x.readiness(x.scene, x.s.time), '')
    invalidate(x)
    assert.ok(x.readiness(x.scene, x.s.time), invalidate.toString())
    assert.throws(() => new x.Reply(x.scene), invalidate.toString())
  }
})

test('arming needs a later shared land baseline, positive time and new game evidence for the call', () => {
  for (const fault of [
    'immediate',
    'same height',
    'gap',
    'wrong caller',
    'changed ship',
    'changed guild',
    'same time',
    'one pulse missing',
  ]) {
    const x = fixture(),
      p = new x.Reply(x.scene)
    if (fault !== 'immediate') {
      x.pair()
      p.next(x.scene)
      assert.equal(p.stage, 'armed')
    }
    const b = x.pair(
      'land',
      'air',
      fault === 'gap' ? 16000 : fault === 'same time' ? 0 : 4000,
      fault === 'same height' ? 0 : 2,
    )
    if (fault === 'wrong caller') x.scene.frame.caller = 'near'
    if (fault === 'changed ship') b.far.ship = b.far.contact.ship = '5-933'
    if (fault === 'changed guild') b.far.guild = '0-6'
    if (fault === 'one pulse missing') x.scene.frame.pulses = []
    assert.throws(() => p.next(x.scene), fault)
  }
})

test('after simulation a changed address, ship, room, listener, power, activity or contact vetoes the final send', async () => {
  const cases = [
    (x) => (x.authority.address = 'changed'),
    (x) => (x.authority.permissions = '0'),
    (x) => (x.m.tasks[own] = {}),
    (x) => (x.local.load = 440),
    (x) => (x.env.document.hidden = true),
    (x) => (x.m.hearing.active = false),
    (x) => (x.m.hearing.mix.level = 0),
    (x) => (x.scene.enabled = false),
    (x) => (x.scene.audible = false),
    (x) => (x.s.parcel = {}),
    (x) => (x.s.known = false),
    (x) => (x.s.held = true),
    (x) => (x.scene.frame.pair.far.visitor = null),
    (x) => (x.scene.frame.pair.near.contact = null),
    (x) => (x.scene.frame.pair.far.guild = '0-42'),
    (x) => x.s.storage.set('echo.voices.' + own + '.0-1.muted', JSON.stringify([peer])),
    (x) => x.pair('land', 'land'),
    (x) => x.elapse(10000),
    (x) => (x.s.mono += 6000),
    (x) => x.elapse(300000),
  ]
  for (const fault of cases) {
    const x = fixture(),
      tick = await x.run()
    x.s.after = () => fault(x)
    const state = await tick('land', 'air')
    assert.equal(state.stage, 'ended', fault.toString())
    assert.deepEqual(x.s.requested, [water])
    assert.deepEqual(x.s.sent, [], fault.toString())
    assert.deepEqual(x.s.seen, [peer])
  }
  for (const changed of [
    (p) => (p.far.guild = '0-1'),
    (p) => (p.near.visitor = true),
    (p) => (p.far.contact.layer = 'land'),
    (p) => (p.far.contact.owner = '1-987'),
    (p) => (p.far.ship = p.far.contact.ship = '5-999'),
    (p) => p.height--,
    (p) => (p.at -= 10000),
    () => {
      throw Error('out of reach')
    },
  ]) {
    const x = fixture(),
      tick = await x.run()
    x.s.look = (p) => {
      changed(p)
      return p
    }
    assert.equal((await tick('land', 'air')).stage, 'ended')
    assert.deepEqual(x.s.sent, [])
  }
})

test('silence in the last instant or an unresolved earlier order stops the opportunity', async () => {
  const x = fixture(),
    one = x.start()
  await flush()
  x.pair()
  one.update()
  x.s.after = () => one.stop()
  x.pair('land', 'air')
  one.update()
  await flush()
  assert.deepEqual(x.s.sent, [])
  assert.equal(x.s.statuses.at(-1).stage, 'ended')
  for (const state of ['locked', 'pending']) {
    const y = fixture()
    y.s[state] = true
    y.start()
    await flush()
    assert.equal(y.s.statuses.at(-1).stage, 'ended')
    assert.deepEqual(y.s.requested, [])
  }
})

test('uncertain, missing, stale, or rejected outcomes never authorize a retry or an inferred return', async () => {
  for (const receipt of [
    () => ({ status: 'pending' }),
    () => ({ status: 'rejected' }),
    () => ({ status: 'confirmed' }),
    () => ({ status: 'confirmed', height: 1 }),
    () => {
      throw Error('missing')
    },
  ]) {
    const { s, run } = fixture()
    s.receipt = receipt
    const tick = await run()
    assert.equal((await tick('land', 'air')).stage, 'ended')
    await tick('water', 'air')
    await tick('water', 'land')
    await tick('land', 'land')
    await tick('land', 'air')
    assert.deepEqual(s.sent, [water])
    assert.deepEqual(s.notes, [])
  }
})

test('return requires the original air/water overlap, a clear far edge and its own last check', async () => {
  for (const change of [
    'missed overlap',
    'different call',
    'different guild',
    'ambiguous',
    'too early',
    'changed during return',
    'new call before return',
    'late veto',
  ]) {
    const { s, scene, run, pair } = fixture()
    const tick = await run()
    if (change === 'too early') s.receipt = (_, r) => ({ ...r, height: r.height + 30 })
    await tick('land', 'air')
    if (change !== 'missed overlap') await tick('water', 'air')
    pair('water', 'land')
    if (change === 'different call') scene.frame.began++
    if (change === 'different guild') scene.frame.pair.far.guild = '0-1'
    if (change === 'ambiguous') scene.frame.pulses = []
    if (change === 'changed during return')
      s.look = (p) => {
        p.far.contact.layer = 'air'
        return p
      }
    if (change === 'new call before return') pair('water', 'air')
    if (change === 'late veto')
      s.after = () => {
        scene.enabled = false
      }
    const ended = await tick()
    assert.equal(ended.stage, 'ended', change)
    assert.match(ended.note, /water/)
    assert.deepEqual(s.sent, [water])
  }
})

test('a slow receipt may confirm an already witnessed overlap, but cancellation, expiry or another call cannot revive it', async () => {
  for (const variation of ['valid', 'muted', 'expired', 'another call']) {
    const x = fixture()
    let finish
    x.s.receipt = (order, r) =>
      order.ambit === 'water'
        ? new Promise((resolve) => {
            finish = () => resolve(r)
          })
        : r
    const tick = await x.run()
    await tick('land', 'air')
    await tick('water', 'air')
    await tick('water', 'land')
    assert.deepEqual(x.s.sent, [water])
    if (variation === 'muted') x.scene.audible = false
    if (variation === 'expired') x.elapse(15500)
    if (variation === 'another call') await tick('water', 'air')
    finish()
    await flush()
    assert.deepEqual(x.s.sent, variation === 'valid' ? [water, land] : [water])
  }
})

test('both the local five minute promise and the shorter exchange deadline apply without a timer tick', async () => {
  const x = fixture(),
    p = new x.Reply(x.scene)
  for (let i = 0; i < 29; i++) {
    x.pair('land', 'land', 10000)
    p.next(x.scene)
  }
  x.pair('land', 'air')
  assert.throws(() => p.next(x.scene))
  const y = fixture(),
    q = new y.Reply(y.scene)
  y.pair()
  q.next(y.scene)
  y.pair('land', 'air')
  assert.equal(q.next(y.scene), 'water')
  q.confirm('water', { status: 'confirmed', height: y.s.height })
  for (let i = 0; i < 17; i++) {
    y.pair('water', 'air', 10000)
    q.next(y.scene)
  }
  y.pair('water', 'land', 10000)
  assert.throws(() => q.next(y.scene))
})
