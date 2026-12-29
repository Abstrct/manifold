import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function load(name, modules, globals = {}) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const out = {}
  compileFunction(outputText, ['exports', 'require', ...Object.keys(globals)])(
    out,
    (id) => {
      assert.ok(id in modules, id)
      return modules[id]
    },
    ...Object.values(globals),
  )
  return out
}

function station(id = '4-7') {
  return {
    Substation: { id, owner: '1-7', deletion_pending: false },
    gridAttributes: {
      capacity: '12000000',
      load: '0',
      connectionCount: '10',
      connectionCapacityMaximum: '0',
      connectionCapacity: '1080000',
    },
  }
}

const routes = {
  'substation/4-7': station(),
  'substation/4-8': station('4-8'),
  provider: { Provider: [{ id: '10-7', substationId: '4-8', owner: '1-7', closing: true }] },
  agreement: { Agreement: [{ id: '11-7', allocationId: '6-1', providerId: '10-7', endBlock: '123' }] },
}
for (const [n, destinationId, sourceObjectId, power] of [
  [1, '4-7', '4-8', 6000000],
  [2, '4-7', '4-8', 2500000],
  [3, '4-7', '3-4', 3500000],
  [4, '4-8', '3-5', 12000000],
]) {
  const id = '6-' + n
  const Allocation = { id, destinationId, sourceObjectId, type: 'static' }
  const page = (routes['allocation_by_destination/' + destinationId] ??= { Allocation: [] })
  page.Allocation.push(Allocation)
  routes['allocation/' + id] = { Allocation, gridAttributes: { power: String(power) } }
}
const path = load(
  'energy-path',
  { './network': { LCD: 'offline' } },
  {
    fetch: async (url) => {
      const row = routes[url.replace('offline/structs/', '').split('?')[0]]
      assert.ok(row, url)
      return { ok: true, json: async () => ({ pagination: { next_key: null }, ...row }) }
    },
  },
)

test('a shared source, its upstream substation and an agreement are traced together', async () => {
  const map = await path.powerMap('4-7', new AbortController().signal)
  assert.equal(map.partial, false)
  assert.equal(map.upstream[0].feeds[0].source, '3-5')
  assert.equal(map.providers[0].closing, true)
  assert.equal(map.station.feeds[0].agreement.endBlock, 123)
  assert.deepEqual(path.suppliers(map.station), [
    { id: '4-8', watts: 8500 },
    { id: '3-4', watts: 3500 },
  ])
  assert.equal(path.forecast(map.station, 0, 8500), 315)
})

test('a new connection, outward allocation, cap and total loss resolve in whole milliwatts', () => {
  const node = path.decodeStation('4-7', station())
  assert.equal(path.forecast(node, 0), 1080)
  assert.equal(path.forecast(node, 1), 981.818)
  assert.equal(path.forecast({ ...node, load: 800 }, 0), 1000)
  assert.equal(path.forecast({ ...node, cap: 575 }, 0), 575)
  assert.equal(path.forecast(node, 1, 12000), 0)
  assert.throws(() => path.decodeStation('4-8', station()))
  assert.throws(() => path.decodeStation('4-7', { ...station(), gridAttributes: {} }))
})

const day = 86400,
  base = (day * 100 + 60) * 1000
function body() {
  return {
    id: '1-7',
    planetId: '2-7',
    height: 101,
    deadline: day * 101,
    windowSeconds: day,
    observedAt: base,
    load: 75,
    capacity: 590,
    charge: 2,
    powerVerified: true,
    ore: 0,
    planetOre: 5,
    visitor: '',
    mine: { required: 3, progress: 0, solvedToday: false, online: false, attempt: '0', structId: '' },
    refine: { required: 6, progress: 0, solvedToday: false, online: false },
    structs: [{ name: 'Extractor', type: 14, id: '5-7', hp: 2, built: true, online: false, locationId: '2-7' }],
  }
}
test('a cold start can refine in window eight, a missed extraction or visitor breaks the unfinished streak', () => {
  const p = body()
  const first = (days) => days.findIndex((d) => d.earned > 0) + 1
  assert.equal(first(path.producerPath(p)), 8)
  assert.equal(first(path.producerPath(p, 1, 'mine')), 10)
  assert.deepEqual(path.producerPath(p, 4)[4].marks, { mine: 'miss', refine: 'miss' })
  p.mine.solvedToday = true
  assert.deepEqual(path.producerPath(p, 0)[0].marks, { mine: 'kept', refine: 'miss' })
})
function reading(p) {
  return {
    window: {
      height: '101',
      chainId: 'test',
      day: '100',
      version: 1,
      deadline: String(p.deadline),
      rules: { windowSeconds: day },
    },
    production: {
      ...p.mine,
      structId: '5-7',
      playerId: p.id,
      planetId: p.planetId,
      kind: 1,
      hasOre: true,
      underRaid: false,
      activationBlocker: p.mine.online ? 'active' : '',
      submissionBlocker: p.mine.online ? '' : 'inactive',
      firstLegalHeight: '101',
      job: p.mine.online ? { version: 1, challenge: 'sample', day: '100', draw: '500000', step: 1 } : null,
    },
  }
}
const flush = () => new Promise((resolve) => setImmediate(resolve))
function activate(p) {
  p.structs[0].online = true
  p.load += 500
  Object.assign(p.mine, { online: true, attempt: '1', structId: '5-7' })
}
function setup(extra = {}) {
  let now = base
  const p = body()
  const vows = new Map()
  const vow = load(
    'last-ore',
    { './orders/protocol': { CHAIN: 'test' } },
    {
      localStorage: { getItem: (key) => vows.get(key) ?? null },
    },
  )
  const m = {
    state: {
      height: p.height,
      bodies: { [p.id]: p },
      bodyStatus: { [p.id]: 'live' },
      time: new Date(now).toISOString(),
      player: p,
    },
    identities: [{ playerId: p.id, address: 'A' }],
    tasks: {},
    assembly: { frames: [] },
    campaign: { fleets: {} },
    preview: false,
    save() {},
    notify() {},
    refresh() {},
  }
  const api = load(
    'energy',
    {
      react: {},
      './network': { readPlayer: async () => (extra.read ? extra.read(p) : structuredClone(p)) },
      './energy-path': path,
      './last-ore': vow,
      './collective': {
        readPledges: () => extra.persisted ?? [],
        reserveFor: (pledges) => pledges[0]?.watts ?? extra.pledged ?? 0,
      },
      './orders/protocol': { CHAIN: 'test', lcd: async () => reading(p) },
    },
    {
      Date: class extends Date {
        static now() {
          return now
        }
      },
      navigator: { locks: { request: async (_k, _o, fn) => fn({}) } },
    },
  )
  const sent = []
  async function produce(order, _description, id, signal) {
    sent.push({ order, id, signal })
    if (extra.result) return extra.result
    if (order.kind === 'activate') activate(p)
    else Object.assign(p.mine, { solvedToday: true, online: false })
    return { status: 'confirmed', height: 101 }
  }
  const c = new api.EnergyDuties(m, produce, [], () => {})
  const start = (patch = {}) => c.view().start(p.id, { ...api.defaultRule, mode: 'mine', ...patch })
  const advance = async (ms = 7000) => {
    now += ms
    m.state.time = new Date(now).toISOString()
    c.tick()
    await flush()
  }
  return {
    api,
    m,
    p,
    c,
    sent,
    start,
    advance,
    produce,
    plan: () => c.view().plans[p.id],
    keep: () => vows.set(vow.vowKey(p), '1'),
  }
}
test('a bounded duty activates a single rig once and requires observed credit', async () => {
  const { start, sent, advance, c, plan } = setup()
  start()
  start()
  await flush()
  assert.equal(sent.length, 1)
  await advance()
  assert.deepEqual(
    sent.map((x) => x.order),
    [
      { kind: 'activate', structId: '5-7' },
      { kind: 'mine', structId: '5-7' },
    ],
  )
  assert.equal(plan().phase, 'complete')
  assert.equal(plan().credits, 1)
  assert.equal(c.view().active, 0)
})
test('incomplete evidence, wrong rig, booking attempt, window or eligibility cannot authorize a step', () => {
  const { api, p } = setup()
  const slot = { key: 'mine', id: '5-7' }
  assert.equal(api.assess(p, slot, reading(p), 15), 'activate')
  for (const patch of [{ powerVerified: false }, { visitor: '9-4' }, { charge: 1 }, { capacity: 589 }]) {
    assert.equal(api.assess({ ...p, ...patch }, slot, reading(p), 15), null)
  }
  activate(p)
  assert.equal(api.assess(p, slot, reading(p), 15), 'mine')
  for (const patch of [
    { attempt: '2' },
    { structId: '5-8' },
    { hasOre: false },
    { firstLegalHeight: '102' },
    { underRaid: true },
    { submissionBlocker: 'inactive' },
    { job: null },
  ]) {
    const r = reading(p)
    Object.assign(r.production, patch)
    assert.equal(api.assess(p, slot, r, 15), null)
  }
  const r = reading(p)
  r.window.day = '99'
  assert.equal(api.assess(p, slot, r, 15), null)
})
test('pledges and patrols take priority, losing a body revokes authority', async () => {
  const { m, p, c, produce, start, advance, plan, sent } = setup({ pledged: 12 })
  start({ reserve: 5 })
  await flush()
  assert.match(plan().reason, /reserve/)
  p.capacity = 800
  m.campaign.fleets[p.id] = { enabled: true }
  await advance(13000)
  assert.match(plan().reason, /patrol/)
  m.identities = []
  c.sync(m, produce, [])
  assert.equal(plan().enabled, false)
  assert.deepEqual(sent, [])
})
test('the last send check honors both newly stored and still visible pledges, including the booking draw', async () => {
  for (const booked of [false, true]) {
    const options = {}
    const { m, p, c, start, plan } = setup(options)
    if (booked) activate(p)
    const checks = []
    c.sync(
      m,
      async (_order, _name, _id, _signal, permits) => {
        checks.push(permits())
        options.persisted = [{ watts: 1 }]
        checks.push(permits())
        options.persisted = []
        options.pledged = 1
        checks.push(permits())
        return { status: 'rejected' }
      },
      [],
    )
    start({ reserve: 15 })
    await flush()
    assert.deepEqual(checks, [true, false, false])
    assert.equal(plan().phase, 'stopped')
  }
})
test('stop during evidence gathering or work prevents a late send or follow-up', async () => {
  const read = Promise.withResolvers()
  const first = setup({ read: () => read.promise })
  first.start()
  first.c.view().stopAll()
  read.resolve(first.p)
  await flush()
  assert.deepEqual(first.sent, [])
  const work = Promise.withResolvers()
  const second = setup({ result: work.promise })
  second.start()
  await flush()
  second.c.view().stopAll()
  assert.equal(second.sent[0].signal.aborted, true)
  work.resolve({ status: 'confirmed', height: 101 })
  await second.advance()
  assert.equal(second.sent.length, 1)
  assert.equal(second.plan().credits, 0)
})
test('unknown outcomes and missing postconditions stop without retry', async () => {
  for (const status of ['confirmed', 'rejected', 'pending']) {
    const { start, sent, advance, plan } = setup({ result: { status, height: 101 } })
    start()
    await flush()
    await advance(30000)
    assert.equal(sent.length, 1)
    assert.equal(plan().phase, 'stopped')
    assert.equal(plan().credits, 0)
  }
})
test('all active jobs can be stopped before dispatch and late build results never requeue', async () => {
  for (const kind of ['build', 'completeBuild']) {
    const pending = Promise.withResolvers()
    const tracked = []
    let signal,
      tasks = {}
    const react = {
      useState: () => [
        tasks,
        (fn) => {
          tasks = fn(tasks)
        },
      ],
      useRef: (current) => ({ current }),
      useEffect: () => {},
    }
    const orders = {
      submitOrderFor: (_id, _order, options) => {
        signal = options.signal
        return pending.promise
      },
    }
    const api = load('activities', { react, './orders': orders })
    const { m, p } = setup()
    const activities = api.useActivities({
      ...m,
      identity: {},
      own: true,
      open() {},
      assembly: { frames: [], pause() {}, track: async () => tracked.push(1), queue: () => tracked.push(1) },
    })
    const job = activities.issue({ kind, structId: '5-7' }, 'Form frame', p.id)
    assert.equal(typeof tasks[p.id].cancel, 'function')
    activities.stopAll()
    assert.equal(signal.aborted, true)
    if (kind === 'build') pending.resolve({ status: 'confirmed', height: 102 })
    else pending.reject(Error('Task opens in 3 cycles'))
    await job
    assert.deepEqual(tracked, [])
  }
})

test('a vow during independent rig checks cancels queued activation and queued extraction', async () => {
  for (const booked of [false, true]) {
    const gate = Promise.withResolvers()
    const { sent, start, p, plan, keep } = setup({ read: () => gate.promise })
    p.planetOre = 1
    if (booked) activate(p)
    start()
    await flush()
    assert.equal(plan().phase, 'checking')
    keep()
    gate.resolve(structuredClone(p))
    await flush()
    assert.deepEqual(sent, [])
    assert.equal(plan().phase, 'stopped')
    assert.match(plan().reason, /last ore/i)
  }
})
