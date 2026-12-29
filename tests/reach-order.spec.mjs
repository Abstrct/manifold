import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

// Use the actual conductor, permission masks and production controller. This
// harness has no signer, transport or timers that can reach a real world.
const day = 86400
let now
const storage = new Map()
const environment = {
  Date: class extends Date {
    static now() {
      return now
    }
  },
  localStorage: { getItem: (key) => storage.get(key) ?? null },
  navigator: { hardwareConcurrency: 8, locks: { request: async (_key, _opt, fn) => fn({}) } },
  setTimeout() {},
  clearTimeout() {},
  fetch() {
    assert.fail('Unexpected request')
  },
}
const modules = {
  react: {},
  './network': {},
  './orders': {},
  './raid-log': {},
  './model': {},
  'cosmjs-types/binary': {},
}
for (const name of [
  'orders/protocol',
  'orders/messages',
  'perception',
  'collective',
  'energy-path',
  'last-ore',
  'conductor-build',
  'energy',
  'strategy',
  'ambush-returns',
  'instinct',
  'campaign',
  'shifts',
  'instinct-watch',
  'conductor',
  'reach-order',
]) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const out = {}
  compileFunction(outputText, ['exports', 'require', ...Object.keys(environment)])(
    out,
    (id) => {
      assert.ok(id in modules, id)
      return modules[id]
    },
    ...Object.values(environment),
  )
  modules['./' + name] = out
  if (name === 'orders/protocol') modules['./protocol'] = out
}
const { CHAIN } = modules['./orders/protocol']
const { captureReach, cancelReach, commitReach } = modules['./reach-order']
const flush = () => new Promise((resolve) => setImmediate(resolve))

function body(n) {
  const work = { online: false, solvedToday: false, progress: 0, required: 3, attempt: '0' }
  return {
    id: '1-' + n,
    planetId: '2-' + n,
    fleetId: '9-' + n,
    fleetStatus: 'onStation',
    fleetLocation: '2-' + n,
    powerVerified: true,
    capacity: 600,
    load: 75,
    charge: 2,
    ore: 0,
    planetOre: 4,
    visitor: '',
    observedAt: now,
    height: 101,
    deadline: 101 * day,
    windowSeconds: day,
    mine: { ...work },
    refine: { ...work, required: 6 },
    structs: [14, 15].map((type, j) => ({
      id: '5-' + (j * 100 + n),
      type,
      built: true,
      hp: 2,
      online: false,
      locationId: '2-' + n,
    })),
  }
}
function activate(p, key = 'mine') {
  const unit = p.structs[key === 'mine' ? 0 : 1]
  unit.online = true
  p.load += 500
  Object.assign(p[key], { online: true, attempt: '1', structId: unit.id })
}
function fixture(count = 1) {
  now = (100 * day + 100) * 1000
  storage.clear()
  const sent = []
  const bodies = Array.from({ length: count }, (_, j) => body(j + 1))
  const [p] = bodies
  const identities = bodies.map((b) => ({ playerId: b.id, address: 'A' + b.id, permissions: '16777215' }))
  const m = {
    identities,
    identity: identities[0],
    own: true,
    preview: false,
    bodies,
    state: {
      time: new Date(now).toISOString(),
      height: p.height,
      chainId: CHAIN,
      player: p,
      bodies: Object.fromEntries(bodies.map((b) => [b.id, b])),
      bodyStatus: Object.fromEntries(bodies.map((b) => [b.id, 'live'])),
    },
    tasks: {},
    assembly: { frames: [] },
    chronicle: { records: [] },
    memories: [],
    campaign: { records: [], fleets: {}, policy: () => modules['./strategy'].defaultRaidPolicy },
    save() {},
    notify() {},
    refresh() {},
    get duties() {
      return duties.view()
    },
    get conductor() {
      return chorus.view(m)
    },
  }
  modules['./network'].readPlayer = async (id) => ({ ...structuredClone(m.state.bodies[id]), observedAt: now })
  modules['./orders/protocol'].lcd = async (path) => {
    const structId = path.split('/').at(-1)
    const b = bodies.find((v) => v.structs.some((u) => u.id === structId))
    const kind = b.structs[0].id === structId ? 1 : 2
    const work = kind === 1 ? b.mine : b.refine
    return {
      window: {
        chainId: CHAIN,
        day: '100',
        height: '101',
        deadline: String(b.deadline),
        version: 1,
        rules: { windowSeconds: day },
      },
      production: {
        ...work,
        kind,
        playerId: b.id,
        planetId: b.planetId,
        structId,
        hasOre: true,
        underRaid: false,
        activationBlocker: '',
        submissionBlocker: work.submissionBlocker ?? '',
        firstLegalHeight: '101',
        job: work.online
          ? { version: 1, challenge: 'test', day: '100', draw: '500000', step: work.progress + 1 }
          : null,
      },
    }
  }
  const duties = new modules['./energy'].EnergyDuties(
    m,
    async (order, _label, id, _signal, stillAuthorized) => {
      if (!stillAuthorized()) throw Error('Duty no longer authorized.')
      sent.push([id, order.kind, order.structId])
      const b = m.state.bodies[id]
      if (order.kind === 'activate') activate(b, order.structId === b.structs[0].id ? 'mine' : 'refine')
      else b[order.kind].solvedToday = true
      return { status: 'confirmed', height: 101 }
    },
    [],
    () => {},
  )
  const chorus = new modules['./conductor'].ConductorController(m, () => {})
  return { m, p, bodies, sent, duties }
}

test('a press binds only free hands, prefers a booking and never substitutes another body after capture', async () => {
  const { m, bodies, sent } = fixture(34)
  activate(bodies[8])
  activate(bodies[33])
  const scope = captureReach(m, 'Extract', true)
  assert.deepEqual(scope.ids, ['1-9', '1-1'])
  assert.deepEqual(sent, [])
  assert.equal(m.duties.active, 0)
  activate(bodies[32])
  bodies[0].visitor = '9-22'
  assert.deepEqual(commitReach(m, scope, 'Extract', true).started, ['1-9'])
  assert.deepEqual(commitReach(m, scope, 'Extract', true).started, [])
  await flush()
  assert.deepEqual(sent, [['1-9', 'mine', '5-9']])
  assert.equal(m.duties.plans['1-9'].credits, 1)
})

test('the verified 33rd hand is eligible for its own booking', () => {
  const { m, bodies } = fixture(33)
  activate(bodies[32])
  assert.deepEqual(captureReach(m, 'Extract', true).ids, ['1-33', '1-1'])
})

test('one stroke can activate and verify refining for a single window in two hands', async () => {
  const { m, p, sent, duties } = fixture(32)
  for (const b of m.bodies) b.ore = 3
  assert.deepEqual(captureReach(m, 'Extract', true).ids, [])
  const press = captureReach(m, 'Refine', true)
  assert.deepEqual(commitReach(m, press, 'Refine', true).started, ['1-1', '1-2'])
  assert.equal(m.duties.plans[p.id].until, p.deadline * 1000)
  assert.equal(m.duties.plans[p.id].reserve, 25)
  assert.equal(m.duties.plans[p.id].windows, 1)
  await flush()
  assert.deepEqual(sent, [
    ['1-1', 'activate', '5-101'],
    ['1-2', 'activate', '5-102'],
  ])
  now += 7000
  duties.tick()
  await flush()
  assert.deepEqual(sent.slice(2), [
    ['1-1', 'refine', '5-101'],
    ['1-2', 'refine', '5-102'],
  ])
  assert.equal(m.duties.active, 0)
  assert.equal(m.duties.plans[p.id].credits, 1)
})

test('inactive, copied, canceled, stale, mismatched or consumed gestures are inert', () => {
  const { m } = fixture()
  for (const verb of ['Protect', 'Replicate', 'Raid']) assert.deepEqual(captureReach(m, verb, true).ids, [])
  assert.deepEqual(captureReach(m, 'mine', false).ids, [])
  const press = () => captureReach(m, 'mine', true)
  const release = press()
  assert.deepEqual(commitReach(m, { ...release }, 'mine', true).started, [])
  cancelReach(release)
  assert.deepEqual(commitReach(m, release, 'mine', true).started, [])
  const changed = press()
  assert.deepEqual(commitReach(m, changed, 'refine', true).started, [])
  assert.deepEqual(commitReach(m, changed, 'mine', true).started, [])
  assert.deepEqual(commitReach(m, press(), 'mine', false).started, [])
  const old = press()
  now += 20000
  m.state.time = new Date(now).toISOString()
  assert.deepEqual(commitReach(m, old, 'mine', true).started, [])
  assert.equal(m.duties.active, 0)
})

test('changing a reading, pledge, authority or obligation closes the captured hand', () => {
  for (const change of [
    ({ m }) => (m.preview = true),
    ({ m }) => (m.own = false),
    ({ m }) => (m.identity = null),
    ({ m }) => (m.identity.address = 'new'),
    ({ m }) => (m.identity.permissions = '1'),
    ({ m }) => m.identities.push({ ...m.identity }),
    ({ m }) => (m.state.chainId = 'other'),
    ({ m, p }) => (m.state.bodyStatus[p.id] = 'stale'),
    ({ m }) => m.state.height++,
    ({ m }) => (m.state.time = new Date(now - 21000).toISOString()),
    ({ p }) => (p.observedAt -= 105000),
    ({ p }) => (p.visitor = '9-3'),
    ({ p }) => (p.planetId = '2-3'),
    ({ p }) => (p.fleetId = '9-3'),
    ({ p }) => (p.fleetStatus = 'away'),
    ({ p }) => (p.structs[0].id = '5-22'),
    ({ p }) => (p.structs[0].hp = 0),
    ({ p }) => (p.charge = 1),
    ({ p }) => (p.planetOre = 0),
    ({ p }) => (p.powerVerified = false),
    ({ p }) => p.capacity++,
    ({ p }) => p.load++,
    ({ p }) => (p.deadline += day),
    ({ p }) => (p.mine.solvedToday = true),
    ({ p }) => (p.mine.activationBlocker = 'occupied'),
    ({ p }) => activate(p),
    ({ m, p }) => (m.tasks[p.id] = { name: 'Moving' }),
    ({ m, p }) => m.assembly.frames.push({ owner: p, name: 'Building' }),
    ({ m, p }) => (m.campaign.fleets[p.id] = { enabled: true }),
    ({ m, p }) => m.chronicle.records.push({ playerId: p.id, label: 'Outcome unknown' }),
    ({ m }) => storage.set('structs.echo.pending.' + m.identity.address, 'unknown'),
    ({ p }) =>
      storage.set(
        'echo.collective.pledges',
        JSON.stringify([
          {
            id: 'p',
            playerId: p.id,
            guildId: '0-3',
            role: 'Stabilize power',
            watts: 1,
            target: 'home',
            createdAt: now,
            expiresAt: now + 10000,
            rehearsal: false,
          },
        ]),
      ),
  ]) {
    const f = fixture()
    const press = captureReach(f.m, 'mine', true)
    assert.equal(press.ids.length, 1)
    change(f)
    assert.deepEqual(commitReach(f.m, press, 'mine', true).started, [], String(change))
  }
})

test('chorus and manual production consume slots without being displaced', () => {
  const { m, p } = fixture(4)
  m.tasks[p.id] = { name: 'Refining ore' }
  const press = captureReach(m, 'mine', true)
  assert.deepEqual(press.ids, ['1-2'])
  const busy = { ...m, conductor: { ...m.conductor, active: true } }
  assert.deepEqual(captureReach(busy, 'mine', true).ids, [])
  assert.deepEqual(commitReach(busy, press, 'mine', true).started, [])
  assert.equal(m.tasks[p.id].name, 'Refining ore')
})

test('stopping or losing authority during evidence gathering prevents a send', async () => {
  for (const change of [
    ({ m }) => m.duties.stopAll(),
    ({ m }) => (m.identity.permissions = '0'),
    ({ m }) => storage.set('structs.echo.pending.' + m.identity.address, 'unknown'),
  ]) {
    const f = fixture()
    const scope = captureReach(f.m, 'Extract', true)
    assert.deepEqual(commitReach(f.m, scope, 'Extract', true).started, [f.p.id])
    change(f)
    await flush()
    assert.deepEqual(f.sent, [], String(change))
    assert.equal(f.m.duties.active, 0)
  }
})

test('an independent read cannot change the fleet even when the local snapshot is unchanged', async () => {
  const { m, sent, p } = fixture()
  const press = captureReach(m, 'Extract', true)
  modules['./network'].readPlayer = async () => ({ ...p, fleetId: '9-8' })
  assert.deepEqual(commitReach(m, press, 'Extract', true).started, [p.id])
  await flush()
  assert.deepEqual(sent, [])
  assert.equal(m.duties.active, 0)
})

test('a different attempt cannot inherit verified activation', async () => {
  const { m, p, duties, sent } = fixture()
  const press = captureReach(m, 'Extract', true)
  commitReach(m, press, 'Extract', true)
  await flush()
  p.mine.attempt = '2'
  now += 7000
  duties.tick()
  await flush()
  assert.deepEqual(sent, [[p.id, 'activate', '5-1']])
  assert.equal(m.duties.active, 0)
})

test('a verified activation can wait for its first legal cycle without another booking', async () => {
  const { m, p, duties, sent } = fixture()
  const press = captureReach(m, 'Extract', true)
  commitReach(m, press, 'Extract', true)
  await flush()
  p.mine.submissionBlocker = 'waiting'
  now += 7000
  duties.tick()
  await flush()
  assert.deepEqual(sent, [[p.id, 'activate', '5-1']])
  assert.equal(m.duties.active, 1)
  p.mine.submissionBlocker = ''
  now += 21000
  m.state.time = new Date(now).toISOString()
  duties.tick()
  await flush()
  assert.deepEqual(sent, [
    [p.id, 'activate', '5-1'],
    [p.id, 'mine', '5-1'],
  ])
  assert.equal(m.duties.plans[p.id].credits, 1)
})

test('Both binds a cutter and a different stocked furnace to one gesture and expires after one release', async () => {
  const { m, bodies, duties, sent } = fixture(33)
  bodies[32].ore = 1
  activate(bodies[32], 'refine')
  activate(bodies[17], 'mine')
  const press = captureReach(m, 'both', true, { workers: 2, reserve: 25 })
  assert.deepEqual(press.ids, ['1-18', '1-33'])
  assert.deepEqual(sent, [])
  assert.equal(m.duties.active, 0)
  assert.deepEqual(commitReach(m, press, 'both', true).started, ['1-18', '1-33'])
  assert.deepEqual(commitReach(m, press, 'both', true).started, [])
  await flush()
  assert.deepEqual(sent, [
    ['1-18', 'mine', '5-18'],
    ['1-33', 'refine', '5-133'],
  ])
  assert.equal(duties.view().plans['1-33'].credits, 1)
  assert.equal(duties.view().plans['1-18'].credits, 1)
})

test('a lost bearing keeps its place without admitting a hidden extra hand', () => {
  const { m, bodies } = fixture(33)
  modules['./perception'].reserveSlots(['1-99', ...bodies.map((b) => b.id)])
  activate(bodies[32])
  assert.deepEqual(captureReach(m, 'Extract', true).ids, ['1-1', '1-2'])
})

test('a vow between press and release holds the final ore but storage can still be refined', async () => {
  const { m, p, sent } = fixture()
  p.planetOre = 1
  const press = captureReach(m, 'Extract', true)
  assert.deepEqual(press.ids, [p.id])
  storage.set(modules['./last-ore'].vowKey(p), '1')
  assert.deepEqual(commitReach(m, press, 'Extract', true).started, [])
  assert.deepEqual(captureReach(m, 'Extract', true).ids, [])
  p.ore = 1
  activate(p, 'refine')
  commitReach(m, captureReach(m, 'Refine', true), 'Refine', true)
  await flush()
  assert.deepEqual(sent, [[p.id, 'refine', '5-101']])
})

test('a last-moment veto narrows a combined duty to its original refinery only', async () => {
  const { m, p, duties, sent } = fixture()
  p.planetOre = p.ore = 1
  p.capacity = 1400
  activate(p, 'mine')
  activate(p, 'refine')
  const intercepted = Promise.withResolvers()
  duties.sync(
    m,
    async (order) => {
      if (order.kind === 'mine') return intercepted.promise
      sent.push(order)
      p.refine.solvedToday = true
      return { status: 'confirmed', height: 101 }
    },
    [],
  )
  m.duties.start(p.id, { mode: 'both', first: 'mine', reserve: 25, windows: 1 })
  await flush()
  assert.equal(m.duties.plans[p.id].phase, 'running')
  const vow = modules['./last-ore']
  storage.set(vow.vowKey(p), '1')
  intercepted.resolve({ status: 'rejected', message: vow.vowHeld })
  await flush()
  assert.equal(m.duties.plans[p.id].mode, 'refine')
  now += 7000
  duties.tick()
  await flush()
  assert.deepEqual(sent, [{ kind: 'refine', structId: '5-101' }])
  assert.equal(m.duties.plans[p.id].credits, 1)
})

test('an earlier permitted payout that leaves exactly one ore still gets its credit', async () => {
  const { m, p, duties } = fixture()
  p.planetOre = 2
  activate(p, 'mine')
  storage.set(modules['./last-ore'].vowKey(p), '1')
  duties.sync(m, async () => {
    p.planetOre = 1
    p.mine.solvedToday = true
    return { status: 'confirmed', height: 101 }
  }, [])
  m.duties.start(p.id, { mode: 'mine', first: 'mine', reserve: 25, windows: 1 })
  await flush()
  assert.equal(m.duties.plans[p.id].credits, 1)
})

const instinctPlan = { first: 'mine', frames: 0, rest: false, minutes: 30, reserve: 25, workers: 2, patrols: 0 }
test('a late activation or cut must still belong to a live watch at the send boundary', async () => {
  for (const booked of [false, true]) {
    for (const cause of ['gap', 'expiry', 'disconnect', 'release', 'power', 'chain', 'stop']) {
      const { m, p, duties } = fixture()
      if (booked) activate(p)
      const gate = Promise.withResolvers()
      let permit, signal
      duties.sync(
        m,
        async (_order, _label, _id, abort, stillAuthorized) => {
          permit = stillAuthorized
          signal = abort
          m.tasks[p.id] = { name: 'Own activity' }
          await gate.promise
          return { status: 'rejected' }
        },
        [],
      )
      await m.conductor.startInstinct({ ...instinctPlan, minutes: cause === 'expiry' ? 1 : 30 })
      await flush()
      assert.ok(permit(), cause)
      if (cause === 'release') m.conductor.release(p.id)
      if (cause === 'stop') m.conductor.stop()
      if (cause === 'disconnect') m.identities = []
      if (cause === 'power') p.capacity--
      if (cause === 'chain') m.state.chainId = 'other'
      if (cause === 'gap' || cause === 'expiry') {
        now += cause === 'gap' ? 90_001 : 60_000
        p.observedAt = now
        m.state.time = new Date(now).toISOString()
        assert.equal(signal.aborted, false)
      }
      assert.equal(permit(), false, cause)
      gate.resolve()
      await flush()
      m.conductor.stop()
    }
  }
})

test('an in-flight reach order can see its own job and still honors a withdrawal', async () => {
  const { m, p, duties } = fixture()
  activate(p)
  const gate = Promise.withResolvers()
  let permit
  duties.sync(
    m,
    async (_order, _label, _id, _abort, stillAuthorized) => {
      permit = stillAuthorized
      m.tasks[p.id] = { name: 'Extracting ore' }
      await gate.promise
      return { status: 'rejected' }
    },
    [],
  )
  const press = captureReach(m, 'Extract', true)
  assert.deepEqual(commitReach(m, press, 'Extract', true).started, [p.id])
  await flush()
  assert.equal(permit(), true)
  m.duties.stop(p.id)
  assert.equal(permit(), false)
  gate.resolve()
  await flush()
})

test('Instinct takes two roles through activation, verification and one actual duty credit each', async () => {
  const { m, bodies, sent, duties } = fixture(2)
  bodies[1].ore = 2
  assert.equal(await m.conductor.startInstinct({ ...instinctPlan, roles: { '1-2': 'refine' } }), true)
  await flush()
  assert.deepEqual([...sent].sort(), [
    ['1-1', 'activate', '5-1'],
    ['1-2', 'activate', '5-102'],
  ])
  now += 7000
  duties.tick()
  await flush()
  assert.deepEqual(sent.slice(2).sort(), [
    ['1-1', 'mine', '5-1'],
    ['1-2', 'refine', '5-102'],
  ])
  assert.equal(m.duties.active, 0)
  for (const p of bodies) assert.equal(m.duties.plans[p.id].credits, 1)
  m.conductor.stop()
})

test('Instinct recovers two interrupted preflight reads at most and does not resend after a lost outcome', async () => {
  for (const failures of [2, 3, 'after']) {
    const { m, p, sent, duties } = fixture()
    const read = modules['./network'].readPlayer
    let tries = 0
    modules['./network'].readPlayer = async (id) => {
      tries++
      if (failures === 'after' ? sent.length > 0 : tries <= failures) throw new Error('Interrupted')
      return read(id)
    }
    await m.conductor.startInstinct(instinctPlan)
    await flush()
    for (const delta of [6_000, 12_000, 6_000, 20_000]) {
      now += delta
      m.state.time = new Date(now).toISOString()
      duties.tick()
      await flush()
    }
    if (failures === 2) {
      assert.deepEqual(sent, [
        [p.id, 'activate', '5-1'],
        [p.id, 'mine', '5-1'],
      ])
      assert.equal(m.duties.plans[p.id].credits, 1)
    } else {
      assert.equal(tries, failures === 'after' ? 2 : 3)
      assert.equal(m.duties.plans[p.id].phase, 'stopped')
      assert.equal(sent.length, failures === 'after' ? 1 : 0)
    }
    m.conductor.stop()
  }
})

test('the independent production check cannot inherit another booking or override new reserve obligations', async () => {
  for (const change of ['booking', 'pledge', 'sleep', 'chain', 'stop']) {
    const { m, p, sent } = fixture()
    if (change === 'booking') activate(p)
    const gate = Promise.withResolvers()
    modules['./network'].readPlayer = async () => gate.promise
    assert.equal(await m.conductor.startInstinct(instinctPlan), true)
    const actor = structuredClone(p)
    if (change === 'booking') actor.mine.attempt = '2'
    if (change === 'pledge')
      storage.set(
        'echo.collective.pledges',
        JSON.stringify([
          {
            id: 'p',
            playerId: p.id,
            guildId: '0-3',
            role: 'Stabilize power',
            watts: 1,
            target: 'home',
            createdAt: now,
            expiresAt: now + 10000,
            rehearsal: false,
          },
        ]),
      )
    if (change === 'chain') m.state.chainId = 'other'
    if (change === 'sleep') now += 90_001
    if (change === 'stop') m.conductor.stop()
    gate.resolve(actor)
    await flush()
    assert.deepEqual(sent, [], change)
    assert.equal(m.duties.active, 0)
    m.conductor.stop()
  }
})

test('a canceled booking cannot silently authorize another activation', async () => {
  const { m, p, sent } = fixture()
  activate(p)
  const actor = structuredClone(p)
  const raw = modules['./orders/protocol'].lcd
  modules['./network'].readPlayer = async () => actor
  modules['./orders/protocol'].lcd = async (path) => {
    const report = await raw(path)
    Object.assign(report.production, { online: false, job: null })
    return report
  }
  actor.mine.online = false
  actor.structs[0].online = false
  actor.load -= 500
  assert.equal(await m.conductor.startInstinct(instinctPlan), true)
  await flush()
  assert.deepEqual(sent, [])
  assert.equal(m.duties.active, 0)
  m.conductor.stop()
})

test('a grip on one hand binds it alone, can only tighten reserves and never spills into siblings', async () => {
  const { m, bodies, sent, duties } = fixture(3)
  const lens = { workers: 1, id: '1-3', reserve: 25 }
  const press = () => captureReach(m, 'mine', true, lens)
  assert.deepEqual(press().ids, ['1-3'])
  assert.deepEqual(captureReach(m, 'mine', true, { ...lens, reserve: 26 }).ids, [])
  assert.deepEqual(captureReach(m, 'mine', true, { ...lens, id: '1-77' }).ids, [])
  assert.deepEqual(captureReach(m, 'mine', true, { ...lens, workers: Infinity }).ids, [])
  const held = press()
  bodies[2].capacity -= 1
  assert.deepEqual(commitReach(m, held, 'mine', true).started, [])
  bodies[2].capacity += 1
  const changed = press()
  m.afterTurn = { active: true }
  assert.deepEqual(commitReach(m, changed, 'mine', true).started, [])
  m.afterTurn.active = false
  assert.deepEqual(commitReach(m, press(), 'mine', true).started, ['1-3'])
  await flush()
  assert.deepEqual(sent, [['1-3', 'activate', '5-3']])
  now += 7000
  duties.tick()
  await flush()
  assert.deepEqual(sent.slice(1), [['1-3', 'mine', '5-3']])
  assert.equal(m.duties.plans['1-3'].credits, 1)
})

test('a whole field grip stays within the smaller number of workers', () => {
  const { m } = fixture(5)
  const scope = captureReach(m, 'mine', true, { workers: 1, reserve: 25 })
  assert.equal(scope.ids.length, 1)
  assert.equal(commitReach(m, scope, 'mine', true).started.length, 1)
  assert.equal(captureReach(m, 'mine', true, { workers: 1, reserve: 25 }).ids.length, 0)
})

test('a first booking can start from the empty player slot only after the chosen machine agrees', async () => {
  const empty = { activationBlocker: 'unbound', structId: '', attempt: '0', submissionBlocker: 'inactive' }
  for (const changes of [
    { structId: '5-991' },
    { structId: '5-1' },
    { attempt: '1' },
    { attempt: undefined },
    { activationBlocker: 'locked' },
  ]) {
    const { m, p } = fixture()
    Object.assign(p.mine, empty, changes)
    assert.deepEqual(captureReach(m, 'mine', true).ids, [])
  }
  for (const blocked of [false, true]) {
    const { m, p, sent } = fixture()
    Object.assign(p.mine, empty)
    const scope = captureReach(m, 'mine', true)
    assert.deepEqual(scope.ids, [p.id])
    if (blocked) {
      const current = modules['./orders/protocol'].lcd
      modules['./orders/protocol'].lcd = async (path) => {
        const r = await current(path)
        r.production.activationBlocker = 'locked'
        return r
      }
    }
    assert.deepEqual(commitReach(m, scope, 'mine', true).started, [p.id])
    await flush()
    assert.deepEqual(sent, blocked ? [] : [[p.id, 'activate', '5-1']])
  }
})

test('Both needs room for two tools and can never broaden one focused hand or cross the 33rd link', () => {
  const { m, bodies } = fixture(34)
  const room = { reserve: 25, workers: 2 }
  const press = (scope = room) => captureReach(m, 'both', true, scope)
  bodies[33].ore = 1
  assert.deepEqual(press().ids, [])
  bodies[1].ore = 1
  assert.deepEqual(press().ids, ['1-1', '1-2'])
  assert.deepEqual(press({ ...room, workers: 1 }).ids, [])
  assert.deepEqual(press({ ...room, id: '1-2' }).ids, [])
  assert.deepEqual(press({ ...room, reserve: 26 }).ids, [])
  assert.deepEqual(captureReach(m, 'both', true).ids, [])
  assert.deepEqual(captureReach(m, 'both', false, room).ids, [])
  assert.deepEqual(commitReach(m, press(), 'mine', true).started, [])
  assert.deepEqual(commitReach(m, captureReach(m, 'mine', true, room), 'both', true).started, [])
  cancelReach(press())
  assert.equal(m.duties.active, 0)
})

test('a change to either bound hand before release withdraws both. No sibling substitutes', async () => {
  for (const change of [
    ({ p }) => (p.visitor = '9-9'),
    ({ bodies }) => (bodies[1].visitor = '9-9'),
    ({ bodies }) => bodies[1].capacity--,
    ({ bodies }) => (bodies[1].ore = 0),
    ({ m }) => (m.identities[1].permissions = '0'),
    ({ m }) => (m.tasks['1-4'] = { name: 'Extracting ore' }),
    ({ m }) => (m.state.bodyStatus['1-1'] = 'stale'),
  ]) {
    const f = fixture(4)
    f.bodies[1].ore = f.bodies[2].ore = 1
    const press = captureReach(f.m, 'both', true, { workers: 2, reserve: 25 })
    assert.deepEqual(press.ids, ['1-1', '1-2'])
    change(f)
    assert.deepEqual(commitReach(f.m, press, 'both', true).started, [], String(change))
    await flush()
    assert.deepEqual(f.sent, [])
  }
})

test('both requests recheck their own home after release and a failed furnace leaves the other free to work', async () => {
  const { m, bodies, sent } = fixture(4)
  bodies[1].ore = bodies[2].ore = 1
  const press = captureReach(m, 'both', true, { workers: 2, reserve: 25 })
  modules['./network'].readPlayer = async (id) => ({
    ...structuredClone(m.state.bodies[id]),
    visitor: id === '1-2' ? '9-21' : '',
  })
  assert.deepEqual(commitReach(m, press, 'both', true).started, ['1-1', '1-2'])
  await flush()
  assert.deepEqual(sent, [['1-1', 'activate', '5-1']])
})
