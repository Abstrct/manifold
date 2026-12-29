import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const modules = {
  react: {},
  './network': {},
  './orders': {},
  './orders/protocol': { CHAIN: 'test-only' },
  './model': {},
  './raid-log': {},
}
const Clock = { now: 0 }
const Memory = new Map()
const environment = {
  Date: class extends Date {
    static now() {
      return Clock.now
    }
  },
  localStorage: { getItem: (k) => Memory.get(k) || null },
  navigator: { locks: { request: async (_name, _options, fn) => fn({}) } },
  setTimeout: (f, t) => ({ f, t }),
  clearTimeout: () => {},
}
for (const name of [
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
  'activities',
  'instinct-watch',
  'conductor',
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
}
const { ConductorController, canDream } = modules['./conductor']
function body(n) {
  return {
    id: '1-' + n,
    planetId: '2-' + n,
    fleetId: '9-' + n,
    fleetStatus: 'onStation',
    fleetLocation: '2-' + n,
    substationId: '4-' + ((n % 4) + 1),
    powerVerified: true,
    capacity: 600,
    load: 75,
    charge: 4,
    ore: 0,
    planetOre: 6,
    visitor: '',
    observedAt: Clock.now,
    height: 500,
    deadline: Math.floor(Clock.now / 1000) + 3600,
    windowSeconds: 86400,
    mine: { online: false, solvedToday: false, progress: 0, required: 3 },
    refine: { online: false, solvedToday: false, progress: 0, required: 6 },
    structs: [1, 14, 15].map((type) => ({
      id: '5-' + (n * 100 + type),
      type,
      built: true,
      hp: 6,
      maxHp: 6,
      online: type === 1,
      locationId: type === 1 ? '9-' + n : '2-' + n,
    })),
  }
}
function harness(count = 32) {
  Clock.now = 1_800_000_000_000
  Memory.clear()
  const bodies = Array.from({ length: count }, (_, i) => body(i + 1))
  const fleetLog = [],
    jobLog = [],
    stops = [],
    refreshes = []
  const plans = {},
    fleets = {}
  function stopTagged(data) {
    return (id, tag) => {
      const value = data[id]
      if (value?.tag !== tag || !value.enabled) return
      stops.push({ id, tag })
      Object.assign(value, { enabled: false, phase: 'stopped', reason: 'Stopped' })
    }
  }
  const m = {
    identities: bodies.map((p) => ({ playerId: p.id, address: 'A' + p.id, permissions: '16777215' })),
    state: {
      chainId: 'test-only',
      time: new Date(Clock.now).toISOString(),
      height: 500,
      bodyStatus: Object.fromEntries(bodies.map((p) => [p.id, 'live'])),
      bodies: Object.fromEntries(bodies.map((p) => [p.id, p])),
    },
    preview: false,
    assembly: { frames: [] },
    tasks: {},
    memories: [],
    chronicle: { records: [] },
    refresh: (id) => refreshes.push(id),
    notify() {},
    duties: {
      plans,
      start(id, rule, scope) {
        assert.ok(!fleets[id]?.enabled && !plans[id]?.enabled, 'no two jobs per body')
        assert.equal(rule.windows, 1)
        jobLog.push({ id, ...rule, ...scope })
        plans[id] = { ...rule, ...scope, enabled: true, phase: 'running', reason: 'Working', credits: 0 }
      },
      stopTagged: stopTagged(plans),
    },
    campaign: {
      records: [],
      fleets,
      policy: () => modules['./strategy'].defaultRaidPolicy,
      start(id, scope) {
        assert.ok(!fleets[id]?.enabled && !plans[id]?.enabled)
        fleetLog.push({ id, ...scope })
        fleets[id] = { ...scope, enabled: true, phase: 'holding', reason: 'No world' }
      },
      stopTagged: stopTagged(fleets),
    },
  }
  const c = new ConductorController(m, () => {})
  const active = (data) => Object.keys(data).filter((id) => data[id].enabled)
  const credit = () => {
    for (const id of active(plans)) {
      const plan = plans[id]
      Object.assign(plan, { enabled: false, phase: 'complete', credits: 1 })
      const p = m.state.bodies[id]
      p[plan.mode].solvedToday = true
    }
  }
  const advance = (ms = 3000) => {
    Clock.now += ms
    m.state.time = new Date(Clock.now).toISOString()
    for (const p of bodies) p.observedAt = Clock.now
    c.sync(m)
    c.tick()
    assert.ok(active(plans).length <= 2)
    assert.ok(active(fleets).length <= 4)
  }
  return { m, c, bodies, jobLog, fleetLog, stops, refreshes, plans, fleets, active, advance, credit }
}

test('33 voices rotate through both slots, four branches patrol and the next window reopens', () => {
  const h = harness(35)
  for (const p of h.bodies) p.ore = 2
  const { c, m } = h
  c.view().start()
  assert.equal(c.view().rows.length, 33)
  assert.equal(h.jobLog.length, 2)
  assert.equal(h.jobLog[0].mode, 'refine')
  assert.equal(h.fleetLog.length, 4)
  assert.equal(new Set(h.fleetLog.map((x) => m.state.bodies[x.id].substationId)).size, 4)
  assert.equal(h.jobLog[0].until, Clock.now + 90 * 60000)
  for (let i = 0; i < 90; i++) {
    h.credit()
    h.advance(5000)
  }
  const tokens = h.jobLog.map((x) => x.id + '/' + x.mode)
  assert.equal(new Set(tokens).size, 66)
  assert.ok(tokens.includes('1-33/refine') && tokens.includes('1-33/mine'))
  assert.equal(tokens.length, 66)
  assert.ok(h.fleetLog.length > 4)
  assert.ok(h.jobLog.every((x) => x.reserve === 25 && ['mine', 'refine'].includes(x.mode)))
  for (const p of h.bodies) {
    p.mine.solvedToday = p.refine.solvedToday = false
    p.deadline += 86400
  }
  h.advance(3300000)
  h.advance()
  assert.ok(h.jobLog.length >= 68)
  c.view().stop()
  assert.equal(h.active(h.fleets).length + h.active(h.plans).length, 0)
})

test('a dry refinery never occupies a work slot and an active booking goes first', () => {
  const { c, bodies, jobLog, credit, advance } = harness()
  const p = bodies[31]
  p.mine.online = p.structs[1].online = true
  p.load += 500
  c.view().start({ patrols: 0 })
  assert.equal(jobLog[0].id, p.id)
  for (let i = 0; i < 20; i++) {
    credit()
    advance()
  }
  assert.equal(jobLog.length, 32)
  assert.ok(jobLog.every((x) => x.mode === 'mine'))
  p.ore = 1
  p.mine.online = p.structs[1].online = false
  p.load -= 500
  advance()
  assert.equal(jobLog.at(-1).mode, 'refine')
  c.view().stop()
})

test('zero reserve is permitted, pledges still count and finished assembly joins the queue', () => {
  const { m, c, bodies, advance, jobLog } = harness(3)
  for (const p of bodies) p.capacity = 575
  m.assembly.frames = [{ owner: { id: '1-3' }, name: 'Extractor' }]
  Memory.set(
    'echo.collective.pledges',
    JSON.stringify([
      {
        id: 'P',
        playerId: '1-2',
        guildId: '0-5',
        target: 'other',
        role: 'Stabilize power',
        watts: 1,
        createdAt: Clock.now,
        expiresAt: Clock.now + 60000,
        rehearsal: false,
      },
    ]),
  )
  c.view().configure({ reserve: 0, patrols: 0 })
  c.view().start()
  assert.deepEqual(
    jobLog.map((x) => x.id),
    ['1-1'],
  )
  assert.equal(c.view().rows[1].margin, 499)
  m.assembly.frames = []
  advance()
  assert.deepEqual(
    jobLog.map((x) => x.id),
    ['1-1', '1-3'],
  )
  c.view().stop()
})

test('pending or unknown outcomes, visitors, permissions, old readings and away fleets stay off duty', () => {
  const { c, bodies, m, jobLog, fleetLog } = harness(10)
  Memory.set('structs.echo.pending.A1-1', 'receipt')
  m.chronicle.records = [{ playerId: '1-2', label: 'Outcome unknown' }]
  m.campaign.records = [{ actor: { id: '1-3' }, disposition: 'unknown' }]
  bodies[3].visitor = '9-8'
  bodies[4].fleetStatus = 'away'
  bodies[5].observedAt = Clock.now - 120000
  bodies[6].powerVerified = false
  m.identities[7].permissions = '0'
  m.duties.plans['1-9'] = { enabled: false, phase: 'stopped', reason: 'I cannot verify the result.' }
  m.tasks['1-10'] = { name: 'Moving' }
  c.view().start()
  assert.deepEqual(jobLog, [])
  assert.deepEqual(fleetLog, [])
  c.view().stop()
})

test('stopped or uncertain work never restarts, a release cannot stop an independent replacement', () => {
  const { c, plans, fleets, stops, jobLog, fleetLog, advance } = harness(6)
  c.view().start()
  Object.assign(plans['1-1'], { enabled: false, phase: 'stopped', reason: 'Outcome unknown.' })
  fleets[fleetLog[0].id].tag = 'manual'
  c.view().release('1-2')
  advance(50000)
  advance(60000)
  assert.equal(jobLog.filter((x) => x.id === '1-1' || x.id === '1-2').length, 2)
  c.view().stop()
  assert.equal(fleets[fleetLog[0].id].enabled, true)
  assert.ok(stops.some((x) => x.id === '1-2'))
  const size = jobLog.length + fleetLog.length
  advance()
  assert.equal(jobLog.length + fleetLog.length, size)
})

test('disconnect, scope changes and expiry stop immediately. No authority in preview', () => {
  const { c, m, bodies, stops, advance, jobLog } = harness(2)
  m.preview = true
  c.view().start()
  assert.equal(c.view().active, false)
  m.preview = false
  c.view().start({ workers: 3 })
  assert.equal(c.view().active, false)
  c.view().start({ minutes: 1 })
  m.identities[0].address = 'another'
  bodies[1].planetId = '2-555'
  c.sync(m)
  assert.equal(stops.length, 2)
  advance(61000)
  assert.equal(c.view().active, false)
  assert.equal(jobLog.length, 2)
})

const flush = () => new Promise((r) => setImmediate(r))
function buildHarness(count, options = {}) {
  const h = harness(count)
  const { bodies, m, c } = h
  const orders = []
  for (const [i, p] of bodies.entries()) {
    const type = options.type || 15
    const unit = {
      type,
      id: '5-' + (500 + i),
      locationId: type === 8 ? p.fleetId : p.planetId,
      built: false,
      online: false,
      draw: 75,
      ambit: 'land',
      slot: 1,
      name: 'Frame',
    }
    p.structs = [...p.structs.filter((s) => s.type !== type), unit]
    p.mine.solvedToday = !!options.solved
  }
  modules['./network'].readPlayer = async (id) => structuredClone(m.state.bodies[id])
  modules['./orders/protocol'].lcd = async (path) => {
    const id = path.split('/').at(-1)
    const p = bodies.find((b) => b.structs.some((u) => u.id === id))
    if (!p) throw Error('unknown frame')
    const u = p.structs.find((u) => u.id === id)
    if (path.startsWith('/structs/work/build/')) {
      return {
        objectId: id,
        category: 'build',
        planetId: '',
        proofVersion: 1,
        height: String(p.height),
        status: p.height >= 520 ? 'eligible' : 'waiting',
        firstLegalHeight: options.opening || '520',
        startHeight: '173',
      }
    }
    assert.equal(path, '/structs/struct/' + id)
    if (options.delayed) await options.delayed
    return {
      Struct: {
        ...u,
        operatingAmbit: u.ambit,
        type: String(u.type),
        owner: options.owner ?? p.id,
        locationType: u.type === 8 ? 'fleet' : 'planet',
        buildOpening: { startHeight: '173' },
      },
      structAttributes: { isBuilt: u.built, isDestroyed: false },
    }
  }
  c.sync(m, async (id, structId, signal) => {
    const p = m.state.bodies[id],
      u = p.structs.find((u) => u.id === structId)
    assert.equal(u.built, false)
    assert.ok(!h.plans[id]?.enabled && !h.fleets[id]?.enabled)
    orders.push({ id, structId, signal })
    if (options.pending) return { status: 'pending' }
    if (options.gate) await options.gate
    u.built = true
    return { status: 'confirmed', height: p.height }
  })
  const pace = async (height) => {
    m.state.height = height
    for (const p of bodies) p.height = height
    h.advance()
    await flush()
  }
  return { ...h, orders, pace }
}

test('waiting frames leave work open. At first legal cycle + 30, two may finish before a fresh read', async () => {
  const gate = Promise.withResolvers()
  const h = buildHarness(6, { gate: gate.promise })
  h.c.view().start({ patrols: 0 })
  assert.equal(h.jobLog.length, 2)
  await flush()
  for (let i = 0; i < 3; i++) {
    h.credit()
    await h.pace(549)
  }
  assert.equal(h.jobLog.length, 6)
  assert.equal(h.orders.length, 0)
  await h.pace(550)
  assert.equal(h.orders.length, 2)
  await h.pace(551)
  assert.equal(h.orders.length, 2)
  gate.resolve()
  await flush()
  await h.pace(552)
  await h.pace(553)
  assert.equal(new Set(h.orders.map((x) => x.id)).size, 6)
  assert.equal(h.orders.length, 6)
  h.c.view().stop()
})

test('an idle home patrol yields to a ready escort. An approaching fleet keeps its course', async () => {
  const h = buildHarness(2, { type: 8, solved: true })
  h.c.view().start()
  assert.equal(h.fleetLog.length, 2)
  h.fleets['1-2'].reserved = '2-111'
  await flush()
  await h.pace(550)
  assert.deepEqual(
    h.orders.map((x) => x.id),
    ['1-1'],
  )
  assert.equal(h.fleets['1-2'].enabled, true)
  h.c.view().stop()
})

test('a ready frame waits through quiet hours, then gets exactly one turn on waking', async () => {
  const h = buildHarness(1, { solved: true })
  const { rhythm, atClock } = modules['./shifts']
  const from = atClock(Clock.now)
  h.c.view().shift.setPlan({ ...rhythm, from, to: (from + 1) % 1440, assembly: false })
  h.c.view().start({ patrols: 0 })
  await flush()
  await h.pace(550)
  assert.equal(h.c.view().rows[0].assemblyReady, true)
  assert.equal(h.c.view().shift.active, true)
  h.advance(26000)
  h.advance(28000)
  assert.equal(h.orders.length, 0)
  await h.pace(551)
  assert.equal(h.c.view().shift.active, false)
  await h.pace(552)
  assert.equal(h.orders.length, 1)
  assert.ok(h.c.view().shift.records.some((s) => s.kind === 'credit'))
  h.c.view().stop()
})

test('unverified ownership, unknown receipts and cancellation cannot duplicate assembly', async () => {
  const wrong = buildHarness(1, { owner: '1-66', solved: true })
  wrong.c.view().start({ patrols: 0 })
  await flush()
  await wrong.pace(550)
  assert.equal(wrong.orders.length, 0)
  wrong.c.view().stop()
  const waiting = buildHarness(1, { pending: true, solved: true })
  waiting.c.view().start({ patrols: 0 })
  await flush()
  await waiting.pace(550)
  await waiting.pace(551)
  assert.equal(waiting.orders.length, 1)
  assert.match(waiting.c.view().rows[0].reason, /cannot verify/)
  waiting.c.view().stop()
  const gate = Promise.withResolvers()
  const stopped = buildHarness(1, { delayed: gate.promise, solved: true })
  stopped.c.view().start({ patrols: 0 })
  await flush()
  await stopped.pace(550)
  stopped.c.view().stop()
  gate.resolve()
  await flush()
  assert.equal(stopped.orders.length, 0)
  const running = Promise.withResolvers()
  const interrupted = buildHarness(1, { gate: running.promise, solved: true })
  interrupted.c.view().start({ patrols: 0 })
  await flush()
  await interrupted.pace(550)
  interrupted.c.view().stop()
  assert.equal(interrupted.orders[0].signal.aborted, true)
  running.resolve()
  await flush()
  assert.equal(interrupted.refreshes.length, 0)
})
test('a refinery that receives ore takes the very next turn ahead of 27 booked extractors', () => {
  const h = harness(28)
  for (const p of h.bodies.slice(0, 27)) {
    p.mine.online = p.structs[1].online = true
    p.load += 500
  }
  h.c.view().start({ patrols: 0 })
  assert.equal(h.jobLog.length, 2)
  h.bodies[27].ore = 1
  h.advance()
  assert.equal(h.jobLog.length, 2)
  h.credit()
  h.advance()
  assert.equal(h.jobLog[2].id, '1-28')
  assert.equal(h.jobLog[2].mode, 'refine')
  h.c.view().stop()
})

test('a stocked world at the end of 32 due frames builds its refinery first while both production slots are busy', async () => {
  const h = buildHarness(32)
  for (const p of h.bodies.slice(0, 27)) {
    p.mine.online = p.structs[1].online = true
    p.load += 500
  }
  const mira = h.bodies.at(-1)
  mira.ore = 1
  h.m.campaign.records.push({
    actor: { id: mira.id },
    disposition: 'returned',
    report: { outcome: 'won', ore: 1 },
  })
  h.m.state.height = 560
  for (const p of h.bodies) p.height = 560
  h.c.view().start()
  await flush()
  assert.equal(h.jobLog.length, 2)
  assert.ok(!h.fleets[mira.id])
  await h.pace(561)
  assert.equal(h.orders[0].id, mira.id)
  assert.equal(h.jobLog.length, 2)
  mira.charge = 1
  await h.pace(562)
  assert.ok(!h.fleets[mira.id])
  mira.charge = 2
  h.credit()
  await h.pace(563)
  assert.equal(h.jobLog[2].id, mira.id)
  assert.equal(h.jobLog[2].mode, 'refine')
  h.c.view().stop()
})
test('independent production and assembly already running consume their respective slots', async () => {
  const h = buildHarness(8)
  h.m.tasks = {
    '1-1': { name: 'Extracting ore' },
    '1-2': { name: 'Refining ore' },
    '1-3': { name: 'Finishing Extractor' },
    '1-4': { name: 'Assembling Refinery' },
  }
  h.c.view().start({ patrols: 0 })
  await flush()
  for (let i = 0; i < 4; i++) await h.pace(550 + i)
  assert.equal(h.jobLog.length, 0)
  assert.equal(h.orders.length, 0)
  delete h.m.tasks['1-1']
  delete h.m.tasks['1-3']
  await h.pace(555)
  assert.equal(h.jobLog.length, 1)
  assert.equal(h.orders.length, 1)
  h.c.view().stop()
})

test('a wide machine can admit a refinery without interrupting active extraction and can taper back down', () => {
  const { productionLimit } = modules['./conductor']
  assert.deepEqual([2, 8, 12, 13, 16, 64].map(productionLimit), [2, 2, 2, 3, 4, 4])
  const h = harness()
  const { c, bodies, jobLog, stops, plans, active } = h
  environment.navigator.hardwareConcurrency = 20
  try {
    c.view().start({ patrols: 0 })
    assert.equal(jobLog.length, 2)
    bodies[31].ore = 1
    c.view().configure({ workers: 4 })
    c.tick()
    assert.equal(jobLog.length, 4)
    assert.equal(jobLog[2].mode, 'refine')
    assert.equal(jobLog[2].id, '1-32')
    c.view().configure({ minutes: 89, workers: 1 })
    assert.equal(c.view().options.minutes, 90)
    assert.equal(c.view().options.workers, 4)
    c.view().configure({ workers: 1 })
    c.tick()
    assert.equal(stops.length, 0)
    assert.equal(active(plans).length, 4)
    h.credit()
    h.advance()
    assert.equal(active(plans).length, 1)
  } finally {
    c.view().stop()
    delete environment.navigator.hardwareConcurrency
  }
})

test('the watch leaves a vowed world alone at one ore and can still send its refinery', () => {
  const { bodies, c, jobLog } = harness(3)
  for (const p of bodies) {
    p.planetOre = 1
    Memory.set(modules['./last-ore'].vowKey(p), '1')
  }
  bodies[1].ore = 1
  bodies[2].planetOre = 2
  c.view().start({ patrols: 0 })
  assert.deepEqual(
    jobLog.map((j) => [j.id, j.mode]),
    [
      ['1-2', 'refine'],
      ['1-3', 'mine'],
    ],
  )
})

test('a twelve-hour dream carries 33 hands across a new window without patrols or a restart', async () => {
  const h = harness(34)
  const { c, bodies, jobLog, fleetLog, advance, credit } = h
  const begin = Clock.now
  for (const p of bodies) p.ore = 2
  environment.navigator.hardwareConcurrency = 20
  try {
    c.view().configure({ reserve: 22, workers: 4, patrols: 2, minutes: 30 })
    const before = c.view().options
    assert.equal(await c.view().startDream(720), true)
    assert.equal(c.view().dreaming, true)
    assert.equal(c.view().until, begin + 720 * 60000)
    assert.deepEqual(c.view().options, { reserve: 22, minutes: 720, workers: 2, patrols: 0 })
    c.view().configure({ workers: 4 })
    assert.equal(await c.view().startDream(720), false)
    for (let minute = 1; minute <= 720; minute++) {
      credit()
      if (minute === 60) {
        assert.equal(jobLog.length, 66)
        for (const p of bodies) {
          p.mine.solvedToday = p.refine.solvedToday = false
          p.deadline += 86400
        }
      }
      advance(60000)
      assert.equal(c.view().dreaming, minute < 720)
    }
    for (const day of [jobLog.slice(0, 66), jobLog.slice(66)]) {
      assert.equal(day.length, 66)
      assert.equal(new Set(day.map((j) => j.id + '/' + j.mode)).size, 66)
      assert.ok(day.some((j) => j.id === '1-33'))
      assert.ok(day.every((j) => j.id !== '1-34' && j.windows === 1 && j.reserve === 22 && j.workers === 2))
    }
    assert.equal(c.view().shift.records[0].kind, 'closed')
    assert.deepEqual(fleetLog, [])
    assert.deepEqual(c.view().options, before)
    advance()
    assert.equal(c.view().active, false)
  } finally {
    c.view().stop()
    delete environment.navigator.hardwareConcurrency
  }
})

test('a dream requires a live home, an empty work queue and its own bounded request', async () => {
  const { c, m, bodies, jobLog } = harness(1)
  c.view().start({ minutes: 91 })
  c.view().configure({ minutes: 720 })
  assert.equal(c.view().options.minutes, 90)
  for (const invalid of [undefined, 0, -1, 721, 1.5, '480', NaN]) {
    assert.equal(await c.view().startDream(invalid), false)
    assert.equal(c.view().active, false)
  }
  for (const [object, key, value] of [
    [m, 'preview', true],
    [m, 'identities', []],
    [m, 'tasks', { '1-1': { name: 'Raiding' } }],
    [m.assembly, 'frames', [{ owner: { id: '1-1' } }]],
    [m.duties, 'plans', { '1-1': { enabled: true } }],
    [m.campaign, 'fleets', { '1-1': { enabled: true } }],
    [m.campaign, 'fleets', { '1-1': { phase: 'scouting' } }],
    [bodies[0], 'observedAt', Clock.now - 120000],
    [environment.navigator, 'locks', undefined],
  ]) {
    const previous = object[key]
    object[key] = value
    try {
      assert.equal(canDream(m), false)
      assert.equal(await c.view().startDream(480), false)
      assert.equal(c.view().active, false)
    } finally {
      object[key] = previous
    }
  }
  assert.deepEqual(jobLog, [])
  assert.equal(canDream(m), true)
  assert.equal(await c.view().startDream(1), true)
  assert.equal(jobLog.length, 1)
  c.view().stop()
})

test('a pending lock may be withdrawn, and a refused or late grant offers no work', async () => {
  const { c, m, jobLog } = harness(1)
  const original = environment.navigator.locks.request
  try {
    let grant
    environment.navigator.locks.request = async (name, options, fn) => {
      assert.equal(name, 'echo.chorus')
      assert.equal(options.ifAvailable, true)
      const gate = Promise.withResolvers()
      grant = gate.resolve
      return fn(await gate.promise)
    }
    const waiting = c.view().startDream(60)
    assert.equal(c.view().active, true)
    assert.equal(c.view().dreaming, false)
    c.view().stopDream()
    assert.equal(await waiting, false)
    grant({})
    await flush()
    const refused = c.view().startDream(60)
    grant(null)
    assert.equal(await refused, false)
    const changed = c.view().startDream(60)
    m.tasks['1-1'] = { name: 'Manual order' }
    grant({})
    assert.equal(await changed, false)
    assert.equal(c.view().active, false)
    assert.deepEqual(jobLog, [])
  } finally {
    environment.navigator.locks.request = original
  }
})

test('waking releases a dream without revoking a separately started Chorus', async () => {
  const { c, jobLog, stops } = harness(2)
  c.view().configure({ workers: 1, patrols: 0 })
  assert.equal(await c.view().startDream(480), true)
  assert.equal(jobLog.length, 1)
  c.view().stopDream()
  assert.equal(stops.length, 1)
  c.view().start()
  assert.equal(jobLog.length, 2)
  assert.equal(await c.view().startDream(120), false)
  c.view().stopDream()
  assert.equal(c.view().active, true)
  assert.equal(c.view().dreaming, false)
  assert.equal(stops.length, 1)
  c.view().stop()
})

test('danger or withdrawn control cuts only that hand and cannot authorize a delayed result', async () => {
  const { c, m, bodies, jobLog, stops, advance } = harness(4)
  assert.equal(await c.view().startDream(480), true)
  const [first, second] = jobLog
  const [p, q] = bodies
  assert.equal(first.permits(m, p), true)
  assert.equal(first.permits(m, { ...p, visitor: '9-7' }), false)
  assert.equal(first.permits(m, { ...p, fleetStatus: 'away' }), false)
  assert.equal(first.permits(m, { ...p, deadline: p.deadline + 86400 }), false)
  assert.equal(first.permits(m, { ...p, powerVerified: false }), false)
  p.capacity = p.load + 24
  m.identities[1].permissions = '0'
  c.sync(m)
  assert.deepEqual(
    stops.map((s) => s.id),
    [p.id, q.id],
  )
  p.capacity = 600
  m.identities[1].permissions = '16777215'
  assert.equal(first.permits(m, p), false)
  assert.equal(second.permits(m, q), false)
  advance()
  assert.deepEqual(
    jobLog.slice(2).map((j) => j.id),
    ['1-3', '1-4'],
  )
  Clock.now += 90001
  assert.equal(jobLog[2].permits(m, bodies[2]), false)
  c.tick()
  assert.equal(c.view().active, false)
})

test('idle dreams refresh all 33 hands fairly and publish fewer clock updates', async () => {
  const { m, bodies, refreshes } = harness(33)
  let updates = 0
  const c = new ConductorController(m, () => updates++)
  for (const p of bodies) {
    p.mine.solvedToday = true
    p.observedAt = Clock.now - 90001
  }
  assert.equal(await c.view().startDream(480), true)
  for (let n = 0; n < 16; n++) {
    Clock.now += 2500
    m.state.time = new Date(Clock.now).toISOString()
    c.tick()
  }
  assert.equal(new Set(refreshes).size, 33)
  assert.ok(updates <= 5)
  c.view().stopDream()
})

test('a missed pulse or a page departure withdraws only the dream’s own turns and records a gap', async () => {
  for (const stop of [(h) => h.c.pageHidden(), (h) => h.advance(90001), (h) => h.advance(-1)]) {
    const h = harness(3)
    assert.equal(await h.c.view().startDream(480), true)
    h.advance(90000)
    assert.equal(h.c.view().dreaming, true)
    h.plans['1-1'].tag = 'independent'
    stop(h)
    assert.equal(h.c.view().active, false)
    assert.deepEqual(
      h.stops.map((s) => s.id),
      ['1-2'],
    )
    assert.equal(h.c.view().shift.records[0].kind, 'gap')
    h.advance()
    assert.equal(h.jobLog.length, 2)
  }
})

test('the next day’s solved slot cannot supply a missing credit from the previous day', async () => {
  const { c, plans, bodies, advance, jobLog } = harness(1)
  bodies[0].deadline = Clock.now / 1000 + 60
  assert.equal(await c.view().startDream(480), true)
  Object.assign(plans['1-1'], { enabled: false, phase: 'complete', reason: 'Duty expired.' })
  bodies[0].deadline += 86400
  bodies[0].ore = 1
  bodies[0].mine.solvedToday = true
  advance(60000)
  assert.equal(
    c.view().shift.records.some((e) => e.kind === 'credit'),
    false,
  )
  assert.equal(c.view().rows[0].phase, 'held')
  assert.equal(jobLog.length, 1)
  c.view().stop()
})

test('existing frames and rigs share two sleeping workers under the same quiet restrictions', async () => {
  const gate = Promise.withResolvers()
  const h = buildHarness(4, { gate: gate.promise })
  const { rhythm, atClock } = modules['./shifts']
  const from = atClock(Clock.now)
  h.c.view().shift.setPlan({ ...rhythm, from, to: (from + 1) % 1440, production: false, patrol: true })
  assert.equal(await h.c.view().startDream(480), true)
  await flush()
  await h.pace(550)
  assert.equal(h.orders.length, 2)
  h.advance(60000)
  assert.deepEqual(h.jobLog, [])
  assert.deepEqual(h.fleetLog, [])
  gate.resolve()
  await flush()
  await h.pace(551)
  assert.equal(h.jobLog.length, 2)
  assert.equal(h.orders.length, 2)
  h.c.view().stop()
  assert.ok(h.c.view().shift.plan)
})

const watch = { minutes: 30, workers: 2, patrols: 0, reserve: 25, first: 'nearest', frames: 0, rest: false }
test('Instinct gives each observed worker change one typed relay and retains only this watch’s latest eight', async () => {
  const h = harness(24)
  for (const p of h.bodies) p.ore = 1
  await h.c.view().startInstinct(watch)
  assert.deepEqual(h.c.view().relays, [])
  for (let i = 1; i <= 6; i++) {
    const previous = h.jobLog.slice(-2)
    h.credit()
    h.advance()
    const next = h.jobLog.slice(-2)
    const events = h.c.view().relays
    assert.equal(events.length, Math.min(i * 2, 8))
    assert.ok(Object.isFrozen(events))
    assert.deepEqual(
      events.map((e) => e.id),
      Array.from({ length: events.length }, (_, j) => 2 * i - j),
    )
    for (const e of events.slice(0, 2)) {
      assert.ok(Object.isFrozen(e))
      assert.equal(e.credit, previous.find((job) => job.id === e.from).mode)
      assert.equal(e.next, next.find((job) => job.id === e.to).mode)
      assert.equal(e.creditedAt, Clock.now)
      assert.equal(e.at, Clock.now)
      assert.notEqual(e.from, e.to)
      assert.equal(h.c.view().relayAudible(e), true)
      assert.equal(h.c.view().relayAudible({ ...e }), false)
    }
    h.c.sync(h.m)
    h.c.tick()
    assert.equal(h.c.view().relays, events)
    assert.equal(h.jobLog.length, 2 + 2 * i)
  }
  const old = h.c.view()
  old.stop()
  assert.deepEqual(h.c.view().relays, [])
  assert.equal(old.relayAudible(old.relays[0]), false)
  await h.c.view().startInstinct(watch)
  assert.deepEqual(h.c.view().relays, [])
  h.credit()
  h.advance()
  assert.ok(h.c.view().relays[0].id > old.relays[0].id)
  h.c.pageHidden()
  assert.deepEqual(h.c.view().relays, [])
})

test('a relay requires a fresh, matching post-lock duty. Text, flags alone and mismatched claims cannot sound', async () => {
  for (const mode of ['valid', 'expired', 'denied', 'tag', 'flag', 'stopped', 'fake']) {
    const h = harness(3)
    await h.c.view().startInstinct({ ...watch, workers: 1 })
    const start = h.m.duties.start
    h.m.duties.start = (id, ...args) => {
      start(id, ...args)
      Object.assign(h.plans[id], { phase: 'checking', reason: 'Credit verified. Working.' })
    }
    h.credit()
    const initial = h.plans[h.jobLog[0].id]
    if (mode === 'flag') initial.credits = 0
    if (mode === 'fake') Object.assign(initial, { phase: 'stopped', reason: 'I observed a credited step.' })
    h.advance()
    const offered = h.plans[h.jobLog[1].id]
    assert.deepEqual(h.c.view().relays, [])
    h.advance(mode === 'expired' ? 16_000 : 5000)
    if (mode === 'stopped') h.c.view().stop()
    if (mode === 'tag') offered.tag = 'someone-else'
    if (mode === 'denied') Object.assign(offered, { enabled: false, phase: 'stopped' })
    else offered.phase = 'running'
    h.c.sync(h.m)
    const events = h.c.view().relays
    if (mode === 'valid') {
      assert.equal(events.length, 1)
      assert.equal(events[0].at - events[0].creditedAt, 5000)
      h.c.sync(h.m)
      assert.equal(h.c.view().relays, events)
    } else assert.deepEqual(events, [], mode)
    h.c.view().stop()
  }
})

test('ordinary Chorus, Dream, patrols and a same-hand continuation have no relays', async () => {
  for (const mode of ['dream', 'chorus', 'same', 'patrol']) {
    const h = harness(mode === 'same' ? 1 : 3)
    for (const p of h.bodies) p.ore = mode === 'patrol' ? 0 : 1
    if (mode === 'patrol')
      for (const p of h.bodies.slice(1)) {
        p.visitor = '9-44'
        p.mine.solvedToday = true
      }
    if (mode === 'dream') await h.c.view().startDream(60)
    else if (mode === 'chorus') h.c.view().start({ patrols: 0 })
    else await h.c.view().startInstinct({ ...watch, workers: 1, patrols: mode === 'patrol' ? 2 : 0 })
    h.credit()
    if (mode === 'patrol') {
      assert.equal(h.fleetLog.length, 0)
      for (const p of h.bodies) p.visitor = ''
    }
    h.advance()
    assert.deepEqual(h.c.view().relays, [], mode)
    if (mode === 'patrol') assert.equal(h.fleetLog.length, 2)
    else assert.ok(h.jobLog.length >= 2)
    h.c.view().stop()
  }
})

test('quiet hours keep visual relay evidence while silencing the cue. A lost signal or expired grant vetoes playback', async () => {
  for (const quiet of [false, true]) {
    const h = harness(4)
    if (quiet) {
      const { atClock, rhythm } = modules['./shifts']
      const from = atClock(Clock.now)
      h.c.view().shift.setPlan({ ...rhythm, from, to: (from + 10) % 1440 })
    }
    await h.c.view().startInstinct(watch)
    h.credit()
    h.advance()
    const view = h.c.view(),
      e = view.relays[0]
    assert.ok(e)
    assert.equal(view.relayAudible(e), !quiet)
    h.m.state.bodyStatus[e.from] = 'offline'
    assert.equal(view.relayAudible(e), false)
    h.m.state.bodyStatus[e.from] = 'live'
    Clock.now += 91_000
    assert.equal(view.relayAudible(e), false)
    h.c.tick()
    assert.deepEqual(h.c.view().relays, [])
  }
})

test('verified production can pass to a new frame or reserve repair only after its independent preflight', async () => {
  for (const rest of [false, true])
    for (const interrupted of [false, true]) {
      const gate = Promise.withResolvers()
      const h = careHarness(2, { rest, before: gate.promise })
      Object.assign(h.bodies[0], body(1))
      h.bodies[1].visitor = '9-99'
      await h.start({ workers: 1 })
      assert.equal(h.jobLog[0].id, '1-1')
      delete h.bodies[1].visitor
      h.credit()
      await h.pace()
      assert.deepEqual(h.c.view().relays, [])
      if (interrupted) h.c.view().release('1-2')
      gate.resolve()
      await flush()
      assert.equal(h.commands.length, interrupted ? 0 : 1)
      if (interrupted) assert.deepEqual(h.c.view().relays, [])
      else
        assert.deepEqual(h.c.view().relays, [
          {
            id: 1,
            at: Clock.now,
            creditedAt: Clock.now,
            from: '1-1',
            to: '1-2',
            credit: 'mine',
            next: rest ? 'rest' : 'frame',
          },
        ])
      h.c.view().stop()
    }
})

test('two paired real controllers surface only independently credited production and never reissue to get a relay', async () => {
  for (const status of ['confirmed', 'pending', 'missing']) {
    const h = coupled(6, { booked: true, ore: 0, beforeSend: () => status })
    await h.begin('instinct')
    await h.advance()
    await h.advance()
    await h.advance()
    assert.equal(h.sends.length, 6)
    assert.equal(new Set(h.sends.map((s) => s.id)).size, 6)
    assert.equal(h.c.view().relays.length, status === 'confirmed' ? 4 : 0)
    h.c.view().stop()
  }
})

test('the answer can be an existing assembly, once the opening and actor agree', async () => {
  const h = careHarness(2)
  Object.assign(h.bodies[0], body(1))
  const p = h.bodies[1]
  p.structs.push({ ...body(2).structs[1], name: 'Extractor', built: false, draw: 500, ambit: 'land', slot: 0 })
  p.load += 500
  await h.start({ workers: 1, frames: 0 })
  assert.equal(h.jobLog[0].id, '1-1')
  assert.deepEqual(h.c.view().relays, [])
  h.credit()
  await h.pace(550)
  assert.equal(h.commands[0].order.kind, 'completeBuild')
  const [event] = h.c.view().relays
  assert.equal(event.next, 'assembly')
  assert.equal(event.from, '1-1')
  assert.equal(event.to, '1-2')
  await h.pace(551)
  assert.deepEqual(h.c.view().relays, [event])
  h.c.view().stop()
})

test('Instinct is a separate grant. It rejects invalid bounds, duplicate links, stale authority and missing adapters', async () => {
  const h = harness(2)
  for (const patch of [
    { minutes: 91 },
    { minutes: 0 },
    { workers: 3 },
    { workers: 0 },
    { patrols: 5 },
    { reserve: -1 },
    { first: 'raid' },
    { frames: 9 },
    { frames: 1 },
    { frames: 0.1 },
    { rest: true },
    { rest: 1 },
    { risk: 101 },
    { minOre: 0 },
    { roles: { '1-1': 'raid' } },
    { roles: { '1-0': 'guard' } },
    { prefer: ['1-2', '1-2'] },
    { prefer: ['9-1'] },
  ])
    assert.equal(await h.c.view().startInstinct({ ...watch, ...patch }), false, JSON.stringify(patch))
  for (const [obj, key, value] of [
    [h.m, 'preview', true],
    [h.m.state, 'chainId', 'elsewhere'],
    [h.m.identities[0], 'address', h.m.identities[1].address],
    [h.m.identities[0], 'playerId', h.m.identities[1].playerId],
    [h.m, 'tasks', { '1-1': { name: 'Other work' } }],
  ]) {
    const previous = obj[key]
    obj[key] = value
    assert.equal(await h.c.view().startInstinct(watch), false)
    obj[key] = previous
  }
  assert.deepEqual(h.jobLog, [])
  const plan = { ...watch, prefer: ['1-2'], roles: { '1-2': 'guard' }, workers: 1 }
  assert.equal(await h.c.view().startInstinct(plan), true)
  plan.roles['1-2'] = 'hunt'
  plan.prefer[0] = '1-1'
  h.c.view().configure({ workers: 2 })
  h.c.view().stopDream()
  assert.equal(h.c.view().instinct.workers, 1)
  assert.equal(h.c.view().instinct.roles['1-2'], 'guard')
  assert.deepEqual(h.c.view().instinct.prefer, ['1-2'])
  assert.equal(await h.c.view().startDream(120), false)
  h.m.state.chainId = 'elsewhere'
  h.c.sync(h.m)
  assert.equal(h.c.view().active, false)
  assert.equal(h.c.view().instinct, undefined)
  assert.deepEqual(h.c.view().deferred, ['1-1'])
  assert.equal(h.c.view().options.workers, 2)
})

test('128 seats share two turns at a time. A preference rotates missed hands and new arrivals cannot inherit a turn', async () => {
  const h = harness(130)
  const prefer = ['1-128', '1-34']
  assert.equal(await h.c.view().startInstinct({ ...watch, prefer }), true)
  assert.equal(h.c.view().rows.length, 128)
  assert.deepEqual(
    h.jobLog.map((j) => j.id),
    ['1-34', '1-128'],
  )
  h.m.identities.push({ playerId: '1-131', address: 'A131', permissions: '16777215' })
  h.c.view().stop()
  assert.equal(h.c.view().deferred.length, 126)
  assert.equal(h.c.view().rows.length, 33)
  assert.equal(await h.c.view().startInstinct({ ...watch, prefer: h.c.view().deferred }), true)
  for (let i = 0; i < 64; i++) {
    assert.equal(h.active(h.plans).length, 2)
    h.credit()
    h.advance()
  }
  const ids = h.jobLog.slice(2).map((j) => j.id)
  assert.equal(new Set(ids).size, 128)
  assert.ok(ids.slice(0, 126).every((id) => !prefer.includes(id)))
  assert.equal(ids.includes('1-129'), false)
  assert.equal(h.c.view().rows.length, 128)
  h.c.view().stop()
  assert.deepEqual(h.c.view().deferred, [])
})

test('urgent streaks precede bookings. Equally urgent work spreads over branches and honors role and headroom', async () => {
  const h = harness(7)
  for (const p of h.bodies) p.ore = 2
  const [a, b, c, d, e, f, g] = h.bodies
  c.deadline = Clock.now / 1000 + 120
  c.mine.solvedToday = true
  c.refine.progress = 4
  d.mine.online = true
  d.structs[1].online = true
  d.load += 500
  a.substationId = b.substationId = e.substationId
  f.capacity += 100
  g.refine.progress = 5
  await h.c.view().startInstinct({
    ...watch,
    first: 'mine',
    roles: { '1-1': 'refine', '1-2': 'refine' },
    prefer: [a.id, b.id, f.id],
  })
  assert.deepEqual(
    h.jobLog.map((j) => [j.id, j.mode]),
    [
      [c.id, 'refine'],
      [d.id, 'mine'],
    ],
  )
  h.credit()
  h.advance()
  assert.deepEqual(
    h.jobLog.slice(2).map((j) => [j.id, j.mode]),
    [
      [a.id, 'refine'],
      [f.id, 'mine'],
    ],
  )
  h.c.view().stop()
  const other = harness(2)
  other.bodies[1].ore = 1
  other.bodies[1].refine.progress = 5
  await other.c.view().startInstinct({ ...watch, workers: 1 })
  assert.equal(other.jobLog[0].id, '1-2')
  assert.equal(other.jobLog[0].mode, 'refine')
  other.c.view().stop()
})

test('hunt leads patrols. Guard and explore remain home while risk and yield limits stay with the tag', async () => {
  const h = harness(8)
  const roles = { '1-1': 'guard', '1-2': 'explore', '1-8': 'hunt' }
  await h.c.view().startInstinct({ ...watch, roles, risk: 17, minOre: 4, patrols: 4 })
  assert.equal(h.fleetLog.length, 4)
  assert.equal(h.fleetLog[0].id, '1-8')
  assert.ok(
    h.fleetLog.every((f) => f.risk === 17 && f.minOre === 4 && f.permits() && !['1-1', '1-2'].includes(f.id)),
  )
  assert.ok(h.jobLog.every((f) => ['1-1', '1-2'].includes(f.id)))
  h.c.view().release('1-8')
  assert.equal(h.fleetLog[0].permits(), false)
  assert.equal(h.fleetLog[1].permits(), true)
  h.fleets[h.fleetLog[1].id].tag = 'independent'
  Clock.now += 90_001
  assert.equal(h.fleetLog[1].permits(), false)
  h.c.tick()
  assert.equal(h.c.view().active, false)
  assert.equal(h.fleets[h.fleetLog[1].id].enabled, true)
  assert.equal(h.c.view().shift.records[0].kind, 'gap')
})

// Run the actual order adapter and opening checks. Only the transport, React
// state and game responses are stand-ins. No browser, profile or signer.
function careHarness(count = 1, options = {}) {
  const h = harness(count)
  const { m, bodies, c } = h,
    commands = [],
    tracked = []
  m.state.player = bodies[0]
  for (const p of bodies) {
    p.structs = p.structs.filter((u) => u.type === 1)
    if (options.ore) p.ore = 2
    if (options.rest) {
      const id = '5-' + (Number(p.id.slice(2)) * 100 + 14)
      p.structs.push({
        id,
        type: 14,
        name: 'Extractor',
        online: true,
        built: true,
        hp: 6,
        locationId: p.planetId,
        ambit: 'land',
        slot: 0,
        draw: 500,
      })
      Object.assign(p.mine, { online: true, attempt: '2', structId: id })
      p.load += 500
      p.capacity -= 1
    }
  }
  modules['./network'].readPlayer = async (id) => structuredClone(m.state.bodies[id])
  modules['./orders/protocol'].lcd = async (path) => {
    const id = path.split('/').at(-1)
    const p = bodies.find((p) => p.planetId === id || p.structs.some((u) => u.id === id))
    if (path.startsWith('/structs/planet/')) {
      if (options.before) await options.before
      const land = [0, 1, 2, 3].map((i) => p.structs.find((u) => u.ambit === 'land' && u.slot === i)?.id || '')
      if (options.occupied) land[0] = '5-999'
      return { Planet: { id, owner: options.owner || p.id, status: 'active', land, locationListStart: '' } }
    }
    const u = p.structs.find((u) => u.id === id)
    if (path.startsWith('/structs/production/struct/'))
      return {
        window: {
          chainId: 'test-only',
          deadline: String(p.deadline),
          day: '1',
          version: 1,
          height: String(p.height),
        },
        production: {
          ...p.mine,
          playerId: p.id,
          planetId: p.planetId,
          kind: 1,
          underRaid: false,
          job: { draw: '500000', version: 1, day: '1', step: 1 },
          ...options.booking,
        },
      }
    if (path.startsWith('/structs/work/build/'))
      return {
        objectId: id,
        category: 'build',
        planetId: p.planetId,
        proofVersion: 1,
        height: String(p.height),
        status: p.height >= 520 ? 'eligible' : 'waiting',
        startHeight: options.start || '500',
        firstLegalHeight: '520',
      }
    assert.equal(path, '/structs/struct/' + id)
    return {
      Struct: {
        ...u,
        operatingAmbit: u.ambit,
        type: String(u.type),
        owner: p.id,
        locationType: 'planet',
        buildOpening: { startHeight: '500' },
      },
      structAttributes: { isBuilt: u.built, isDestroyed: false },
    }
  }
  Object.assign(modules.react, {
    useState: () => [
      m.tasks,
      (fn) => {
        m.tasks = fn(m.tasks)
      },
    ],
    useRef: (current) => ({ current }),
    useEffect() {},
  })
  Object.assign(modules['./orders'], {
    orderError: () => 'Interrupted',
    submitOrderFor: async (id, order, { signal, stillAuthorized }) => {
      const active = stillAuthorized()
      commands.push({ id, order, signal, active, stillAuthorized })
      if (!active) throw Error('Authorization lost before signing')
      if (options.boundary) {
        await options.boundary(order)
        if (!stillAuthorized()) throw Error('Authorization lost before send')
      }
      if (options.after) await options.after
      if (options.lost) throw new Error('Lost')
      if (options.rejected) return { status: 'rejected' }
      const p = m.state.bodies[id]
      const u = p.structs.find((u) => u.id === order.structId)
      if (order.kind === 'deactivate' && !options.silent) {
        u.online = false
        u.draw = 0
        p.mine.online = false
        p.load -= 500
      } else if (order.kind === 'build' && !options.silent) {
        p.structs.push({
          id: '5-' + (Number(id.slice(2)) * 100 + order.typeId),
          type: order.typeId,
          ambit: order.ambit,
          slot: order.slot,
          locationId: p.planetId,
          built: false,
          online: false,
          draw: 500,
          hp: 6,
          name: 'New rig',
        })
        p.load += 500
      } else if (order.kind === 'completeBuild') {
        u.built = true
        u.draw = 0
        p.load -= 500
      }
      return { status: 'confirmed', height: p.height }
    },
  })
  Object.assign(m.assembly, {
    track: async () => tracked.push('track'),
    queue: () => tracked.push('queue'),
    pause() {},
  })
  const actions = modules['./activities'].useActivities({
    ...m,
    identity: m.identities[0],
    own: true,
    open() {},
    save: (e) => m.memories.unshift(e),
  })
  c.sync(m, actions.finish, actions.care)
  const pace = async (height = 500) => {
    m.state.height = height
    for (const p of bodies) p.height = height
    h.advance()
    await flush()
  }
  const start = async (patch = {}) => {
    assert.equal(
      await c.view().startInstinct({ ...watch, frames: options.rest ? 0 : 1, rest: !!options.rest, ...patch }),
      true,
    )
    await flush()
  }
  return { ...h, actions, commands, tracked, pace, start }
}

test('new frames bind to one witnessed opening. The same hand finishes on time and gets a rig turn', async () => {
  for (const ore of [false, true]) {
    const h = careHarness(3, { ore })
    await h.start({ first: 'refine' })
    assert.deepEqual(
      h.commands.map((x) => x.order),
      [{ kind: 'build', typeId: ore ? 15 : 14, slot: 0, ambit: 'land' }],
    )
    assert.equal(
      h.c.view().shift.records.some((r) => r.kind === 'credit' && r.after.includes('new frame')),
      true,
    )
    await h.pace(549)
    assert.equal(h.commands.length, 1)
    await h.pace(550)
    assert.equal(h.commands[1]?.order.kind, 'completeBuild')
    await h.pace(551)
    assert.equal(h.jobLog[0].id, '1-1')
    assert.equal(h.jobLog[0].mode, ore ? 'refine' : 'mine')
    assert.equal(h.commands.length, 2)
    assert.deepEqual(h.tracked, [])
    h.c.view().stop()
  }
})

test('reserve repair cancels only the matching uncredited booking. A relieved hand stays at rest', async () => {
  const h = careHarness(1, { rest: true })
  await h.start({ patrols: 4 })
  assert.deepEqual(
    h.commands.map((x) => x.order),
    [{ kind: 'deactivate', structId: '5-114' }],
  )
  assert.equal(h.bodies[0].load, 75)
  assert.match(h.c.view().rows[0].reason, /restored/)
  await h.pace()
  assert.deepEqual(h.jobLog, [])
  assert.deepEqual(h.fleetLog, [])
  assert.equal(h.commands.length, 1)
  h.c.view().stop()
  for (const patch of [
    { attempt: '3' },
    { playerId: '1-999' },
    { underRaid: true },
    { progress: 1 },
    { solvedToday: true },
    { job: undefined },
  ]) {
    const g = careHarness(1, { rest: true, booking: patch })
    await g.start()
    assert.deepEqual(g.commands, [], JSON.stringify(patch))
    g.c.view().stop()
  }
})

test('rest refuses partial progress, a machine with no active draw, or a release too small to restore reserve', async () => {
  for (const mutate of [
    (p) => {
      p.mine.progress = 1
    },
    (p) => {
      p.mine.solvedToday = true
    },
    (p) => {
      p.structs[1].draw = 0
    },
    (p) => {
      p.capacity -= 500
    },
    (p) => {
      p.mine.attempt = ''
    },
    (p) => {
      p.visitor = '9-9'
    },
  ]) {
    const h = careHarness(1, { rest: true })
    mutate(h.bodies[0])
    await h.start()
    assert.deepEqual(h.commands, [], String(mutate))
    h.c.view().stop()
  }
})

test('formation needs free land, matching ownership, permission, protected supply and an unpromised input', async () => {
  for (const mutate of [
    (p, m) => {
      m.identities[0].permissions = '1'
    },
    (p) => {
      p.capacity--
    },
    (p) => {
      p.charge = 0
    },
    (p) => {
      p.planetOre = 0
    },
    (p) => {
      p.planetOre = 1
      Memory.set(modules['./last-ore'].vowKey(p), '1')
    },
    (p) => {
      p.structs[0].online = false
    },
    (p) => {
      p.fleetStatus = 'away'
    },
    (p) => {
      p.powerVerified = false
    },
    (p) => {
      p.visitor = '9-9'
    },
    (p) => {
      p.mine.online = true
    },
    (p) => {
      p.structs.push({ type: 14, locationId: p.planetId, built: false, id: '5-9' })
    },
    (p) => {
      Memory.set('structs.echo.pending.A' + p.id, '1')
    },
    (p) => {
      Memory.set(
        'echo.collective.pledges',
        JSON.stringify([
          {
            id: 'p',
            playerId: p.id,
            guildId: '0-3',
            role: 'Stabilize power',
            watts: 1,
            target: 'home',
            createdAt: Clock.now,
            expiresAt: Clock.now + 10000,
            rehearsal: false,
          },
        ]),
      )
    },
  ]) {
    const h = careHarness()
    mutate(h.bodies[0], h.m)
    await h.start()
    assert.deepEqual(h.commands, [], String(mutate))
    h.c.view().stop()
  }
  for (const options of [{ occupied: true }, { owner: '1-999' }]) {
    const h = careHarness(1, options)
    await h.start()
    assert.deepEqual(h.commands, [])
    h.c.view().stop()
  }
})

test('preflight races, release and page loss close care before it can send', async () => {
  for (const change of [
    (h) => h.c.view().release('1-1'),
    (h) => h.c.pageHidden(),
    (h) => {
      Clock.now += 90_001
    },
    (h) => {
      h.bodies[0].visitor = '9-2'
    },
    (h) => {
      h.bodies[0].capacity--
    },
    (h) => {
      h.m.identities[0].address = 'changed'
    },
    (h) => {
      h.m.tasks['1-1'] = { name: 'Moving' }
    },
    (h) => {
      h.m.chronicle.records.push({ label: 'Outcome unknown', playerId: '1-1' })
    },
  ]) {
    const gate = Promise.withResolvers()
    const h = careHarness(1, { before: gate.promise })
    await h.start()
    change(h)
    gate.resolve()
    await flush()
    assert.deepEqual(h.commands, [], String(change))
    h.c.view().stop()
  }
})

test('no readback, wrong opening or a late receipt consumes the allowance without detached assembly', async () => {
  for (const options of [{ lost: true }, { silent: true }, { rejected: true }, { start: '499' }]) {
    const h = careHarness(3, options)
    await h.start()
    await h.pace(550)
    await h.pace(600)
    assert.equal(h.commands.length, 1)
    assert.deepEqual(h.tracked, [])
    assert.equal(
      h.c.view().shift.records.some((r) => r.kind === 'credit'),
      false,
    )
    h.c.view().stop()
  }
  const gate = Promise.withResolvers()
  const h = careHarness(4, { after: gate.promise })
  await h.start({ frames: 4 })
  assert.equal(h.commands.length, 2)
  h.c.view().stop()
  assert.ok(h.commands.every((x) => x.signal.aborted))
  gate.resolve()
  await h.pace(550)
  assert.deepEqual(h.tracked, [])
  assert.equal(h.commands.length, 2)
})

test('ordinary Chorus ignores smuggled care options and Instinct obeys separate quiet limits', async () => {
  const h = careHarness(3)
  h.c.view().start({ ...watch, frames: 3, rest: true })
  await flush()
  assert.deepEqual(h.commands, [])
  h.c.view().stop()
  const { rhythm, atClock } = modules['./shifts'],
    from = atClock(Clock.now)
  h.c.view().shift.setPlan({ ...rhythm, from, to: (from + 1) % 1440, assembly: false })
  await h.start()
  assert.deepEqual(h.commands, [])
  h.advance(60_000)
  await flush()
  assert.equal(h.commands.length, 1)
  h.c.view().stop()
})

test('save a first turn through assembly, even when every other seat has a booked rig', async () => {
  const h = careHarness(3)
  for (let i = 0; i < 2; i++) {
    const p = h.bodies[i]
    p.structs.push({ ...body(i + 1).structs[1], online: true, draw: 500, ambit: 'land', slot: 0 })
    Object.assign(p.mine, { online: true, attempt: '1', structId: p.structs[1].id })
    p.load += 500
  }
  await h.start({ firstTurn: '1-3' })
  assert.equal(h.commands[0].id, '1-3')
  assert.equal(h.jobLog.length, 1)
  await h.pace(549)
  assert.equal(h.jobLog.length, 1)
  await h.pace(550)
  assert.equal(h.commands[1].order.kind, 'completeBuild')
  await h.pace(551)
  assert.deepEqual(
    h.jobLog.map((j) => j.id),
    ['1-1', '1-3'],
  )
  h.c.view().stop()
})

test('a first turn cannot displace an urgent streak', async () => {
  const h = harness(2)
  const p = h.bodies[0]
  p.deadline = Clock.now / 1000 + 75
  p.mine.progress = 2
  assert.equal(await h.c.view().startInstinct({ ...watch, firstTurn: '1-2', workers: 1 }), true)
  assert.equal(h.jobLog[0].id, '1-1')
  h.c.view().stop()
})

test('a first turn always yields to a near deadline, even for a rig with no booking or streak', async () => {
  for (const pending of [false, true]) {
    const h = pending ? buildHarness(2) : harness(2)
    h.bodies[0].deadline = Clock.now / 1000 + 75
    if (pending) h.bodies[1].mine.solvedToday = true
    assert.equal(await h.c.view().startInstinct({ ...watch, firstTurn: '1-2', workers: 1 }), true)
    assert.equal(h.jobLog[0].id, '1-1')
    h.c.view().stop()
    await flush()
  }
})

test('an unavailable first frame frees the last place for a productive hand', async () => {
  for (const reason of ['external', 'late', 'permission', 'power', 'visitor', 'pending', 'changed']) {
    const h = buildHarness(2, { opening: reason === 'late' ? '1500' : '520' })
    const p = h.bodies[1]
    p.mine.solvedToday = true
    await h.c.view().startInstinct({ ...watch, firstTurn: p.id, workers: 1 })
    await flush()
    assert.equal(h.jobLog.length, 0, 'short opening discovery')
    if (reason === 'external') h.m.tasks[p.id] = { name: 'Separate order' }
    if (reason === 'permission') h.m.identities[1].permissions = '1'
    if (reason === 'power') p.capacity = 75
    if (reason === 'visitor') p.visitor = '9-3'
    if (reason === 'pending') Memory.set('structs.echo.pending.A' + p.id, '1')
    if (reason === 'changed') p.structs.at(-1).slot = 2
    await h.pace(501)
    assert.deepEqual(
      h.jobLog.map((j) => j.id),
      ['1-1'],
      reason,
    )
    assert.equal(h.orders.length, 0)
    h.c.view().stop()
  }
})

test('a one-minute watch cannot spend all its productive time awaiting the preferred frame', async () => {
  const h = buildHarness(2)
  h.bodies[1].mine.solvedToday = true
  await h.c.view().startInstinct({ ...watch, minutes: 1, firstTurn: '1-2', workers: 1 })
  await flush()
  await h.pace(501)
  assert.deepEqual(
    h.jobLog.map((j) => j.id),
    ['1-1'],
  )
  h.c.view().stop()
})

test('one authorized new rig keeps its first turn while its two cycles of charge return', async () => {
  const h = careHarness(2)
  const [older, younger] = h.bodies
  older.structs.push({ ...body(1).structs[1], online: true, draw: 500, ambit: 'land', slot: 0 })
  Object.assign(older.mine, { online: true, attempt: '1', structId: older.structs[1].id })
  older.load += 500
  await h.start({ firstTurn: younger.id, workers: 1 })
  await h.pace(549)
  await h.pace(550)
  younger.charge = 1
  await h.pace(551)
  assert.equal(h.jobLog.length, 0)
  younger.charge = 2
  await h.pace(552)
  assert.deepEqual(
    h.commands.map(({ id, order }) => [id, order.kind]),
    [
      [younger.id, 'build'],
      [younger.id, 'completeBuild'],
    ],
  )
  assert.deepEqual(
    h.jobLog.map(({ id, mode }) => [id, mode]),
    [[younger.id, 'mine']],
  )
  h.c.view().stop()
})

test('sleep, expiry and quiet hours withdraw care and assembly authority before delayed timers run', async () => {
  for (const kind of ['build', 'completeBuild', 'deactivate']) {
    for (const cause of ['gap', 'end', 'quiet', 'release', 'visitor']) {
      const gate = Promise.withResolvers()
      const h = careHarness(1, {
        rest: kind === 'deactivate',
        boundary: (order) => (order.kind === kind ? gate.promise : undefined),
      })
      const { rhythm, atClock } = modules['./shifts']
      if (cause === 'quiet') {
        const from = (atClock(Clock.now) + 1) % 1440
        h.c.view().shift.setPlan({ ...rhythm, from, to: (from + 1) % 1440, production: false, assembly: false })
      }
      await h.start({ minutes: cause === 'end' ? 1 : 30 })
      if (kind === 'completeBuild') await h.pace(550)
      const command = h.commands.at(-1)
      assert.equal(command.order.kind, kind, cause)
      assert.ok(command.active && command.stillAuthorized(), cause)
      if (cause === 'release') h.c.view().release(command.id)
      else if (cause === 'visitor') h.bodies[0].visitor = '9-2'
      else {
        Clock.now += cause === 'gap' ? 90_001 : 60_000
        h.m.state.time = new Date(Clock.now).toISOString()
        h.bodies[0].observedAt = Clock.now
        assert.equal(command.signal.aborted, false)
      }
      assert.equal(command.stillAuthorized(), false, kind + ' ' + cause)
      gate.resolve()
      await flush()
      const rig = h.bodies[0].structs[1]
      if (kind === 'build') assert.equal(rig, undefined)
      if (kind === 'completeBuild') assert.equal(rig.built, false)
      if (kind === 'deactivate') assert.equal(rig.online, true)
      assert.deepEqual(h.tracked, [])
      h.c.view().stop()
    }
  }
})

// Pair the real scheduler and duty engine, with independent, fabricated
// production evidence. Only the clock, observations and order results are fake.
// The sensed profile can lag a verified credit without changing that evidence.
function coupled(count, options = {}) {
  const { m, c, bodies, refreshes } = harness(count)
  const day = 86400
  Clock.now = Date.UTC(2031, 0, 1, 18)
  const lookup = (id) => bodies.find((p) => p.id === id)
  const unit = (p, key) => p.structs.find((s) => s.type === (key === 'mine' ? 14 : 15))
  const slots = ['mine', 'refine']
  const requests = [],
    sends = [],
    reads = [],
    records = []
  const observed = () => {
    m.state.bodies = Object.fromEntries(bodies.map((p) => [p.id, structuredClone(p)]))
  }
  function pulse(ms, refresh) {
    Clock.now += ms
    m.state.time = new Date(Clock.now).toISOString()
    for (const p of bodies) {
      const deadline = (Math.floor(Clock.now / 1000 / day) + 1) * day
      if (p.deadline !== deadline) {
        p.deadline = deadline
        for (const k of slots) p[k].solvedToday = false
      }
      p.observedAt = Clock.now
    }
    if (refresh) observed()
  }
  for (const p of bodies) {
    p.ore = options.ore ?? 1
    for (const k of slots) Object.assign(p[k], { attempt: '0', structId: '' })
    if (options.booked) {
      p.load += 500
      unit(p, 'mine').online = true
      Object.assign(p.mine, { online: true, attempt: '1', structId: unit(p, 'mine').id })
    }
  }
  pulse(0, true)
  m.save = (e) => records.push(e)
  modules['./network'].readPlayer = async (id) => structuredClone(lookup(id))
  modules['./orders/protocol'].lcd = async (path) => {
    const structId = path.split('/').at(-1)
    const p = bodies.find((p) => p.structs.some((u) => u.id === structId))
    const key = unit(p, 'mine').id === structId ? 'mine' : 'refine'
    reads.push(p.id)
    await options.beforeReading?.(p, key)
    const r = p[key],
      today = String(Math.floor(Clock.now / 1000 / day))
    return {
      window: {
        day: today,
        chainId: 'test-only',
        version: 1,
        deadline: String(p.deadline),
        height: String(p.height),
        rules: { windowSeconds: day },
      },
      production: {
        ...r,
        playerId: p.id,
        planetId: p.planetId,
        structId,
        kind: key === 'mine' ? 1 : 2,
        hasOre: true,
        underRaid: false,
        activationBlocker: '',
        submissionBlocker: '',
        firstLegalHeight: '1',
        job: r.online
          ? { day: today, draw: '500000', step: r.progress + 1, version: 1, challenge: 'inert' }
          : null,
      },
    }
  }
  const produce = async (order, name, id, signal, permitted) => {
    const actor = lookup(id),
      key = unit(actor, 'mine').id === order.structId ? 'mine' : 'refine'
    const run = { id, key, kind: order.kind, deadline: actor.deadline, attempt: actor[key].attempt }
    requests.push(run)
    m.tasks[id] = { name }
    try {
      const status = await options.beforeSend?.(run)
      if (signal.aborted || !permitted()) return { status: 'rejected' }
      sends.push(run)
      if (status === 'pending') return { status }
      if (status !== 'missing') {
        const start = order.kind === 'activate'
        const slot = actor[key]
        slot.online = unit(actor, key).online = start
        if (start) slot.attempt = String(Number(slot.attempt) + 1)
        slot.structId = order.structId
        slot.solvedToday = !start
        actor.load += start ? 500 : -500
      }
      return { status: 'confirmed', height: actor.height }
    } finally {
      delete m.tasks[id]
    }
  }
  const duties = new modules['./energy'].EnergyDuties(m, produce, [], () => {})
  Object.defineProperty(m, 'duties', { get: () => duties.view() })
  const begin = async (mode) => {
    const ok = await (mode === 'dream'
      ? c.view().startDream(720)
      : c.view().startInstinct({ ...watch, minutes: 90 }))
    assert.equal(ok, true)
    await flush()
  }
  const advance = async (ms = 3000, refresh = true) => {
    pulse(ms, refresh)
    duties.sync(m, produce, modules['./collective'].readPledges())
    c.sync(m)
    duties.tick()
    c.tick()
    await flush()
    assert.ok(m.duties.active <= 2)
  }
  return { m, c, bodies, requests, sends, reads, records, refreshes, begin, advance }
}

test('a twelve-hour paired Dream credits each of 33 hands on both rigs twice without repeating an attempt', async () => {
  const h = coupled(33)
  await h.begin('dream')
  for (let minute = 1; minute <= 720; minute++) await h.advance(60000)
  const keys = h.sends.map((r) => [r.id, r.key, r.kind, r.deadline].join('/'))
  assert.equal(keys.length, 33 * 2 * 2 * 2)
  assert.equal(new Set(keys).size, keys.length)
  assert.equal(h.records.filter((e) => e.detail.startsWith('Credit verified')).length, 132)
  assert.equal(h.m.duties.active, 0)
  assert.equal(h.c.view().active, false)
})

test('long production keeps the same two workers for 65 minutes and then yields both places on verified credit', async () => {
  const gate = Promise.withResolvers()
  const h = coupled(33, { booked: true, ore: 0, beforeSend: () => gate.promise })
  await h.begin('dream')
  for (let minute = 1; minute <= 65; minute++) await h.advance(60000)
  assert.equal(h.requests.length, 2)
  assert.equal(h.sends.length, 0)
  gate.resolve()
  await flush()
  assert.equal(h.sends.length, 2)
  assert.equal(h.bodies.filter((p) => p.load === 75).length, 2)
  await h.advance()
  assert.equal(new Set(h.requests.map((r) => r.id)).size, 4)
  h.c.view().stop()
})

for (const mode of ['dream', 'instinct']) {
  test(
    mode + ' recovers two interrupted preflight reads only and keeps uncertain or absent credits held',
    async () => {
      const attempts = new Map()
      const h = coupled(33, {
        booked: true,
        ore: 0,
        beforeReading: (p) => {
          const n = attempts.get(p.id) || 0
          attempts.set(p.id, n + 1)
          if (n < 2 || p.id === '1-33') throw Error('interrupted read')
        },
        beforeSend: (r) => (r.id === '1-1' ? 'pending' : r.id === '1-2' ? 'missing' : undefined),
      })
      await h.begin(mode)
      for (let n = 0; n < 120; n++) await h.advance(6000)
      assert.equal(h.reads.length, 33 * 3)
      assert.equal(h.sends.length, 32)
      assert.equal(new Set(h.sends.map((r) => r.id)).size, 32)
      assert.equal(h.records.filter((e) => e.detail.startsWith('Credit verified')).length, 30)
      assert.deepEqual(
        h.c
          .view()
          .rows.filter((r) => r.phase === 'held')
          .map((r) => r.id),
        ['1-1', '1-2', '1-33'],
      )
      h.c.view().stop()
    },
  )
  test(
    mode + ' cannot inherit a changed booking, reactivate a withdrawn one or spend a late reserve pledge',
    async () => {
      const gate = Promise.withResolvers()
      const booked = coupled(2, { booked: true, ore: 0, beforeReading: () => gate.promise })
      await booked.begin(mode)
      booked.bodies[0].mine.attempt = '308'
      const withdrawn = booked.bodies[1]
      withdrawn.mine.online = withdrawn.structs[1].online = false
      withdrawn.load -= 500
      await booked.advance()
      gate.resolve()
      await flush()
      await booked.advance()
      assert.equal(booked.sends.length, 0)
      booked.c.view().stop()
      const h = coupled(2, {
        ore: 0,
        beforeSend: (r) => {
          if (r.id === '1-1')
            Memory.set(
              'echo.collective.pledges',
              JSON.stringify([
                {
                  id: 'P',
                  playerId: r.id,
                  guildId: '0-9',
                  target: 'other',
                  role: 'Stabilize power',
                  watts: 25,
                  createdAt: Clock.now,
                  expiresAt: Clock.now + 60_000,
                  rehearsal: false,
                },
              ]),
            )
        },
      })
      await h.begin(mode)
      assert.deepEqual(
        h.sends.map((r) => r.id),
        ['1-2'],
      )
      h.bodies[1].mine.attempt = '309'
      await h.advance(7000)
      assert.equal(h.sends.length, 1)
      h.c.view().stop()
    },
  )
  test(mode + ' waits through a slow local echo without sending again, then frees the second rig', async () => {
    const h = coupled(1, { booked: true })
    await h.begin(mode)
    await h.advance(2500, false)
    await h.advance(55000, false)
    assert.match(h.c.view().rows[0].reason, /Credit verified/)
    assert.deepEqual(
      h.sends.map((r) => r.kind),
      ['mine'],
    )
    await h.advance()
    await h.advance(7000)
    assert.deepEqual(
      h.sends.map((r) => r.kind),
      ['mine', 'activate', 'refine'],
    )
    h.c.view().stop()
  })
  test(
    mode + ' cannot carry a delayed submission across a disconnect or a closing production window',
    async () => {
      for (const interrupted of [true, false]) {
        const gate = Promise.withResolvers()
        const h = coupled(1, { booked: true, ore: 0, beforeSend: () => gate.promise })
        await h.advance(6 * 3600_000 - 120_000)
        await h.begin(mode)
        assert.equal(h.requests.length, 1)
        if (interrupted) {
          h.m.state.bodyStatus['1-1'] = 'offline'
          await h.advance()
          h.m.state.bodyStatus['1-1'] = 'live'
          await h.advance()
        } else {
          await h.advance(60_000)
          // The timeout callback has not been delivered. The final check
          // must still reject this result at the five-second cutoff.
          await h.advance(55_000)
        }
        gate.resolve()
        await flush()
        await h.advance(60_000)
        await h.advance(60_000)
        assert.equal(h.sends.length, 0)
        assert.equal(h.requests.length, 1)
        assert.equal(
          h.records.some((e) => e.detail.startsWith('Credit verified')),
          false,
        )
        assert.equal(h.c.view().rows[0].phase, 'held')
        h.c.view().stop()
      }
    },
  )
  test(
    mode +
      ' refreshes busy profiles first, throttles offline and missing profiles, and starts only on a fresh reading',
    async () => {
      const h = harness(33)
      const { c, m, bodies } = h
      for (const p of bodies.slice(0, -2)) p.mine.solvedToday = true
      const now = Clock.now
      const queries = new Map()
      let count = 0
      m.refresh = (id) => {
        const previous = queries.get(id)
        if (previous && id !== '1-32' && id !== '1-33') assert.ok(Clock.now - previous >= 60000)
        queries.set(id, Clock.now)
        count++
      }
      for (const p of bodies.slice(-2)) p.observedAt = Clock.now - 80000
      assert.equal(await (mode === 'dream' ? c.view().startDream(60) : c.view().startInstinct(watch)), true)
      assert.equal(h.jobLog.length, 0)
      for (const p of bodies.slice(-2)) p.observedAt = Clock.now - 61000
      c.tick()
      assert.equal(h.jobLog.length, 2)
      for (const [n, p] of bodies.slice(0, -2).entries()) {
        if (n % 2) delete m.state.bodies[p.id]
        else m.state.bodyStatus[p.id] = 'offline'
      }
      function pulse() {
        Clock.now += 2500
        m.state.time = new Date(Clock.now).toISOString()
        count = 0
        c.sync(m)
        c.tick()
        assert.ok(count <= 2)
      }
      pulse()
      assert.deepEqual([...queries.keys()], ['1-32', '1-33'])
      while (Clock.now - now < 180000) {
        for (const p of bodies.slice(-2)) p.observedAt = Clock.now
        pulse()
      }
      assert.equal(queries.size, 33)
      assert.equal(h.jobLog.length, 2)
      c.view().stop()
    },
  )
}

function widerDream({ m, c }, patch = {}) {
  const { reserve, workers } = c.view().options
  return {
    linked: m.identities.length,
    recorded: m.identities.slice(0, 128).map((i) => i.playerId),
    first: '1-34',
    reserve,
    workers: Math.min(2, workers),
    until: Clock.now + 480 * 60000,
    present: () => true,
    checkpoint: () => true,
    ...patch,
  }
}

test('a standard Dream freezes its full tie order at the gesture and lets every fresh hand rotate first', async () => {
  const h = harness(35)
  const { c, m, jobLog, bodies } = h
  const seats = bodies.slice(0, 33).map((p) => p.id)
  const order = seats.slice().reverse()
  const until = Clock.now + 60 * 60000 - 1000
  const original = environment.navigator.locks.request
  const wait = Promise.withResolvers()
  try {
    environment.navigator.locks.request = async (_name, _options, fn) => fn(await wait.promise)
    const pending = c.view().startDream(60, undefined, until, order)
    order.reverse()
    wait.resolve({})
    assert.equal(await pending, true)
  } finally {
    environment.navigator.locks.request = original
  }
  assert.deepEqual(
    jobLog.map((j) => j.id),
    ['1-33', '1-32'],
  )
  assert.deepEqual(
    c.view().rows.map((r) => r.id),
    seats,
  )
  assert.deepEqual(
    m.identities.slice(0, 33).map((i) => i.playerId),
    seats,
  )
  assert.equal(c.view().until, until)
  // Let the first pair reopen with better progress. They must still wait
  // behind unworked peers in the same urgency band.
  h.credit()
  for (const p of bodies.slice(31, 33)) {
    p.deadline += 86400
    p.mine.solvedToday = false
    p.mine.progress = 2
  }
  for (let i = 0; i < 16; i++) {
    h.advance()
    if (i < 15) h.credit()
  }
  assert.deepEqual(
    jobLog.map((j) => j.id),
    [...seats.slice().reverse(), '1-33'],
  )
  assert.ok(jobLog.every((j) => j.workers === 2 && j.reserve === 25 && j.windows === 1 && j.until === until))
  assert.deepEqual(h.fleetLog, [])
  const last = jobLog.at(-1)
  assert.equal(last.permits(m, bodies[32]), true)
  c.view().stopDream()
  assert.equal(last.permits(m, bodies[32]), false)
  assert.equal(h.stops.length, 2)
  for (const p of bodies) {
    p.deadline += 86400
    p.mine.solvedToday = false
    p.mine.progress = 0
  }
  for (const [begin, expected] of [
    [() => c.view().startDream(60), ['1-1', '1-2']],
    [() => c.view().start({ patrols: 0 }), ['1-1', '1-2']],
    [() => c.view().startInstinct(watch), ['1-1', '1-2']],
    [() => c.view().startDream(480, widerDream(h)), ['1-34', '1-35']],
  ]) {
    const from = jobLog.length
    await begin()
    assert.deepEqual(
      jobLog.slice(from).map((j) => j.id),
      expected,
    )
    c.view().stop()
  }
})

test('a two-hand Dream tie passes one worker between booked rigs and waking revokes a delayed send', async () => {
  for (const wake of [true, false]) {
    const gate = Promise.withResolvers()
    const h = coupled(2, { booked: true, ore: 0, beforeSend: () => gate.promise })
    h.c.view().configure({ workers: 1 })
    assert.equal(await h.c.view().startDream(60, undefined, undefined, ['1-2', '1-1']), true)
    await flush()
    assert.deepEqual(
      h.requests.map((r) => r.id),
      ['1-2'],
    )
    if (wake) h.c.view().stopDream()
    gate.resolve()
    await flush()
    await h.advance()
    await h.advance()
    assert.deepEqual(
      h.sends.map((r) => r.id),
      wake ? [] : ['1-2', '1-1'],
    )
    h.c.view().stopDream()
    assert.equal(h.m.duties.active, 0)
  }
})

test('a Dream tie never overrides refineries, bookings, score, control or the reserve', async () => {
  const { m, bodies, c, jobLog, credit, advance } = harness(8)
  const order = bodies.map((p) => p.id).reverse()
  bodies[0].ore = 1
  bodies[1].mine.online = bodies[1].structs[1].online = true
  bodies[1].load += 500
  bodies[2].mine.progress = 1
  bodies[5].capacity--
  bodies[6].visitor = '9-111'
  m.identities[7].permissions = '0'
  assert.equal(await c.view().startDream(60, undefined, undefined, order), true)
  credit()
  advance()
  assert.deepEqual(
    jobLog.map((j) => [j.id, j.mode]),
    [
      ['1-1', 'refine'],
      ['1-2', 'mine'],
      ['1-3', 'mine'],
      ['1-5', 'mine'],
    ],
  )
  c.view().stopDream()
})

test('an incomplete, ambiguous or wider Dream tie order never falls through to ordinary work', async () => {
  const h = harness(34)
  const { c, m } = h
  const ids = m.identities.slice(0, 33).map((i) => i.playerId)
  const rest = ids.slice(1)
  for (const order of [
    null,
    false,
    '1-1',
    { length: 33 },
    [],
    rest,
    new Array(33),
    [...ids, '1-34'],
    [...rest, '1-34'],
    [...rest, '1-2'],
    [...rest, 1],
    [...rest, '1-01'],
  ]) {
    assert.equal(await c.view().startDream(60, undefined, undefined, order), false)
    assert.equal(c.view().active, false)
  }
  assert.equal(await c.view().startDream(480, widerDream(h), undefined, ids), false)
  assert.equal(await c.view().startDream(1, undefined, Clock.now + 30_000, ids), false)
  m.identities[2].address = m.identities[1].address
  assert.equal(await c.view().startDream(60, undefined, undefined, ids), false)
  assert.deepEqual(h.jobLog, [])
  assert.deepEqual(h.refreshes, [])
  assert.equal(await harness(1).c.view().startDream(60, undefined, undefined, ['1-1']), false)
})

test('a pending Dream tie order cannot survive changes to the linked lineup or a wake', async () => {
  const original = environment.navigator.locks.request
  try {
    for (const change of ['swap', 'replace', 'address', 'remove', 'add', 'restore', 'wake']) {
      const { c, m, jobLog } = harness(35)
      const wait = Promise.withResolvers()
      environment.navigator.locks.request = async (_name, _options, fn) => fn(await wait.promise)
      const ids = m.identities
        .slice(0, 33)
        .map((i) => i.playerId)
        .reverse()
      const pending = c.view().startDream(60, undefined, undefined, ids)
      assert.equal(c.view().active, true)
      const links = m.identities
      if (change === 'swap') [links[1], links[2]] = [links[2], links[1]]
      if (change === 'replace') links[1].playerId = '1-99'
      if (change === 'address') links[2].address = 'relinked'
      if (change === 'remove') links.pop()
      if (change === 'add') links.push({ ...links[1], playerId: '1-99', address: 'new' })
      if (change === 'restore') {
        const last = links.pop()
        c.sync(m)
        links.push(last)
      }
      if (change === 'wake') c.view().stopDream()
      wait.resolve({})
      assert.equal(await pending, false, change)
      await flush()
      assert.equal(c.view().active, false)
      assert.deepEqual(jobLog, [])
    }
  } finally {
    environment.navigator.locks.request = original
  }
})

test('a Dream production tie leaves profile refresh and frame turns in the original order', async () => {
  const idle = harness(4)
  const order = ['1-4', '1-3', '1-2', '1-1']
  for (const p of idle.bodies) p.observedAt -= 90001
  assert.equal(await idle.c.view().startDream(60, undefined, undefined, order), true)
  assert.deepEqual(idle.refreshes, ['1-1', '1-2'])
  assert.deepEqual(idle.jobLog, [])
  idle.c.view().stopDream()
  const gate = Promise.withResolvers()
  const h = buildHarness(4, { solved: true, gate: gate.promise })
  assert.equal(await h.c.view().startDream(60, undefined, undefined, order), true)
  await flush()
  await h.pace(550)
  assert.deepEqual(
    h.orders.map((j) => j.id),
    ['1-1', '1-2'],
  )
  h.c.view().stopDream()
  assert.ok(h.orders.every((j) => j.signal.aborted))
  gate.resolve()
  await flush()
})

test('a Dream tie leaves the ordinary frame reservation intact while production is quiet', async () => {
  const gate = Promise.withResolvers()
  const h = buildHarness(2, { type: 8, gate: gate.promise })
  for (const p of h.bodies) p.ore = 1
  const { rhythm, atClock } = modules['./shifts']
  const from = atClock(Clock.now)
  h.c.view().shift.setPlan({ ...rhythm, from, to: (from + 5) % 1440, production: false })
  assert.equal(await h.c.view().startDream(60, undefined, undefined, ['1-2', '1-1']), true)
  await flush()
  await h.pace(550)
  assert.deepEqual(h.jobLog, [])
  assert.deepEqual(
    h.orders.map((j) => j.id),
    ['1-2'],
  )
  h.c.view().stopDream()
  gate.resolve()
  await flush()
})

test('a one-night offer grants only the recorded 128. Two workers return to 33 next time', async () => {
  const h = harness(131)
  const { c, bodies, m, jobLog, fleetLog, advance, credit } = h
  for (const p of bodies) p.ore = 1
  let opens = 0
  const start = Clock.now
  const offer = widerDream(h, {
    first: '1-128',
    checkpoint: () => {
      assert.deepEqual(jobLog, [])
      opens++
      return true
    },
  })
  assert.equal(await c.view().startDream(480, offer), true)
  assert.equal(opens, 1)
  assert.equal(c.view().until, start + 480 * 60000)
  assert.equal(c.view().dreaming, true)
  assert.deepEqual(
    c.view().rows.map((x) => x.id),
    offer.recorded,
  )
  assert.deepEqual(
    jobLog.map((j) => j.id),
    ['1-128', '1-1'],
  )
  offer.first = '1-129'
  offer.recorded[127] = '1-129'
  offer.until = Infinity
  c.view().configure({ reserve: 0, workers: 1 })
  for (let i = 0; i < 128; i++) {
    credit()
    advance()
  }
  const turns = new Set(jobLog.map((j) => j.id + '/' + j.mode))
  assert.equal(jobLog.length, 256)
  assert.equal(turns.size, 256)
  for (const id of m.identities.slice(0, 128).map((i) => i.playerId))
    for (const key of ['mine', 'refine']) assert.ok(turns.has(id + '/' + key))
  assert.ok(
    jobLog.every((j) => j.workers === 2 && j.windows === 1 && j.reserve === 25 && j.until <= start + 480 * 60000),
  )
  assert.deepEqual(fleetLog, [])
  c.view().stopDream()
  assert.equal(c.view().rows.length, 33)
  for (const p of bodies) {
    p.deadline += 86400
    p.mine.solvedToday = p.refine.solvedToday = false
  }
  assert.equal(await c.view().startDream(480), true)
  assert.deepEqual(
    jobLog.slice(256).map((j) => j.id),
    ['1-1', '1-2'],
  )
  assert.equal(c.view().rows.length, 33)
  c.view().stopDream()
})

test('a wider watch will not replace a broken offer with default work or work outside the recording', async () => {
  const h = harness(129),
    { m, c, jobLog } = h
  const { recorded } = widerDream(h)
  for (const edit of [
    { first: '1-33' },
    { first: '1-129' },
    { first: undefined },
    { recorded: [...recorded, '1-129'] },
    { recorded: recorded.slice(0, 127) },
    { recorded: recorded.toReversed() },
    { recorded: recorded.with(125, '1-34') },
    { recorded: recorded.with(127, '1-129') },
    { linked: 128 },
    { reserve: 26 },
    { workers: 1 },
    { workers: 3 },
    { until: Clock.now + 480 * 60000 + 1 },
    { until: Clock.now + 480 * 60000 - 90001 },
    { until: Infinity },
    { until: Date.now() + 0.1 },
    { present: undefined },
    { present: () => false },
    {
      present: () => {
        throw Error('gone')
      },
    },
    { checkpoint: undefined },
    { checkpoint: () => false },
    { checkpoint: async () => true },
    {
      checkpoint: () => {
        throw Error('full')
      },
    },
  ]) {
    assert.equal(await c.view().startDream(480, widerDream(h, edit)), false)
    assert.equal(c.view().active, false)
  }
  for (const [object, key, value] of [
    [m, 'preview', true],
    [m.state, 'chainId', 'other'],
    [m.identities[34], 'address', m.identities[0].address],
    [m.identities[34], 'playerId', m.identities[0].playerId],
    [m.identities[34], 'address', ''],
    [m, 'tasks', { '1-129': { name: 'Listening for a response' } }],
    [m.duties, 'plans', { '1-128': { enabled: true } }],
    [m.campaign, 'fleets', { '1-129': { phase: 'scouting' } }],
    [m.assembly, 'frames', [{ owner: { id: '1-129' } }]],
  ]) {
    const prior = object[key]
    object[key] = value
    assert.equal(canDream(m, Clock.now, true), false)
    assert.equal(await c.view().startDream(480, widerDream(h)), false)
    object[key] = prior
  }
  assert.equal(canDream(m, Clock.now, true), true)
  assert.deepEqual(jobLog, [])
})

test('a silent earlier roster can invite the 34th only with an explicit wider grant', async () => {
  const h = harness(34),
    { m, c, jobLog } = h
  for (const p of h.bodies.slice(0, 33)) m.state.bodyStatus[p.id] = 'stale'
  assert.equal(canDream(m), false)
  assert.equal(canDream(m, Clock.now, true), true)
  assert.equal(await c.view().startDream(480), false)
  assert.equal(await c.view().startDream(480, widerDream(h)), true)
  assert.deepEqual(
    jobLog.map((j) => j.id),
    ['1-34'],
  )
  assert.equal(h.refreshes.length, 2)
  c.view().stopDream()
  assert.deepEqual(
    h.stops.map((j) => j.id),
    ['1-34'],
  )
})

test('a delayed wider grant cannot buy more time, substitute another hand or outlive its recorder', async () => {
  const original = environment.navigator.locks.request
  try {
    for (const change of ['gap', 'short', 'displaced', 'closed', 'slow save', 'revoked', 'denied', 'stopped']) {
      const h = harness(37),
        { c, m, jobLog } = h
      const wait = Promise.withResolvers()
      let checkpoints = 0,
        present = true
      environment.navigator.locks.request = async (name, o, fn) => fn(await wait.promise)
      const minutes = change === 'short' ? 1 : 480
      const offer = widerDream(h, {
        until: Clock.now + minutes * 60000,
        present: () => present,
        checkpoint: () => {
          checkpoints++
          if (change === 'slow save') Clock.now += 90001
          if (change === 'revoked') present = false
          return true
        },
      })
      if (change === 'gap') h.advance(45000)
      const pending = c.view().startDream(minutes, offer)
      assert.equal(c.view().active, true)
      if (change === 'gap') h.advance(45001)
      if (change === 'short') h.advance(30000)
      if (change === 'displaced') m.identities[36] = { ...m.identities[36], address: 'replaced' }
      if (change === 'closed') present = false
      if (change === 'stopped') c.view().stopDream()
      wait.resolve(change === 'denied' ? null : {})
      assert.equal(await pending, false, change)
      assert.equal(checkpoints, Number(['slow save', 'revoked'].includes(change)), change)
      assert.equal(c.view().active, false)
      assert.deepEqual(jobLog, [])
    }
  } finally {
    environment.navigator.locks.request = original
  }
})

test('the chosen late bearing only breaks ties. Power, promises and a changed roster still veto the send', async () => {
  const h = harness(38),
    { c, m, bodies, jobLog } = h
  bodies[0].ore = 1
  bodies[33].capacity--
  Memory.set(
    'echo.collective.pledges',
    JSON.stringify([
      {
        id: 'P',
        playerId: '1-35',
        guildId: '0-5',
        target: 'other',
        role: 'Stabilize power',
        watts: 1,
        createdAt: Clock.now,
        expiresAt: Clock.now + 60000,
        rehearsal: false,
      },
    ]),
  )
  assert.equal(await c.view().startDream(480, widerDream(h)), true)
  assert.deepEqual(
    jobLog.map((j) => [j.id, j.mode]),
    [
      ['1-1', 'refine'],
      ['1-36', 'mine'],
    ],
  )
  const mine = jobLog[1]
  const p = bodies[35]
  assert.equal(mine.permits(m, p, undefined, true), true)
  assert.equal(mine.permits(m, { ...p, visitor: '9-3' }, undefined, true), false)
  assert.equal(mine.permits(m, { ...p, capacity: 599 }, undefined, true), false)
  const reordered = { ...m, identities: m.identities.slice().reverse() }
  assert.equal(mine.permits(reordered, p, undefined, true), false)
  m.identities.pop()
  assert.equal(mine.permits(m, p, undefined, true), false)
  c.sync(m)
  assert.equal(c.view().active, false)
  assert.equal(h.stops.length, 2)
  assert.deepEqual(h.fleetLog, [])
})

test('a wider quiet watch shares its one slot between existing frames and production, and cuts work on exit', async () => {
  const gate = Promise.withResolvers()
  const h = buildHarness(38, { gate: gate.promise })
  const { rhythm, atClock } = modules['./shifts']
  const from = atClock(Clock.now)
  h.c.view().configure({ workers: 1 })
  h.c.view().shift.setPlan({ ...rhythm, from, to: (from + 1) % 1440, production: false, patrol: true })
  assert.equal(await h.c.view().startDream(480, widerDream(h, { first: '1-38' })), true)
  await flush()
  await h.pace(550)
  assert.deepEqual(
    h.orders.map((j) => j.id),
    ['1-38'],
  )
  h.advance(60000)
  assert.deepEqual(h.jobLog, [])
  assert.deepEqual(h.fleetLog, [])
  h.c.pageHidden()
  assert.equal(h.orders[0].signal.aborted, true)
  gate.resolve()
  await flush()
  await h.pace(551)
  assert.equal(h.orders.length, 1)
  assert.deepEqual(h.jobLog, [])
})

test('an expanded watch runs both real controllers and never issues a late command when interrupted', async () => {
  for (const interruption of ['wake', 'gap', 'changed roster', 'lost recorder', 'visitor', 'pledge']) {
    const gate = Promise.withResolvers()
    const h = coupled(129, { ore: 0, beforeSend: () => gate.promise })
    const { c, m } = h
    let open = true
    assert.equal(await c.view().startDream(480, widerDream(h, { first: '1-127', present: () => open })), true)
    await flush()
    assert.deepEqual(
      h.requests.map((r) => r.id),
      ['1-127', '1-128'],
    )
    if (interruption === 'wake') c.view().stopDream()
    if (interruption === 'gap') Clock.now += 90001
    if (interruption === 'changed roster') m.identities[0] = { ...m.identities[0], address: 'another' }
    if (interruption === 'lost recorder') open = false
    if (interruption === 'visitor') for (const id of ['1-127', '1-128']) m.state.bodies[id].visitor = '9-22'
    if (interruption === 'pledge')
      Memory.set(
        'echo.collective.pledges',
        JSON.stringify(
          ['1-127', '1-128'].map((playerId) => ({
            id: 'P' + playerId,
            playerId,
            guildId: '0-5',
            target: 'other',
            role: 'Stabilize power',
            watts: 1,
            createdAt: Clock.now,
            expiresAt: Clock.now + 60000,
            rehearsal: false,
          })),
        ),
      )
    gate.resolve()
    await flush()
    assert.deepEqual(h.sends, [], interruption)
    c.view().stopDream()
    assert.equal(m.duties.active, 0)
  }
})

test('a twelve-hour expanded watch crosses a window with two workers and each recorded attempt only once', async () => {
  const h = coupled(129)
  const { m, c, sends } = h
  assert.ok(await c.view().startDream(720, widerDream(h, { first: '1-111', until: Clock.now + 720 * 60000 })))
  await flush()
  for (let minute = 1; minute <= 720; minute++) await h.advance(60000)
  assert.equal(m.duties.active, 0)
  assert.equal(c.view().active, false)
  assert.deepEqual(
    sends.slice(0, 2).map((r) => r.id),
    ['1-111', '1-112'],
  )
  assert.ok(!sends.some((r) => r.id === '1-129'))
  const attempts = new Set(sends.map((r) => [r.id, r.key, r.kind, r.deadline].join('/')))
  assert.equal(sends.length, 128 * 2 * 2 * 2)
  assert.equal(attempts.size, sends.length)
  assert.equal(h.records.filter((e) => e.detail.startsWith('Credit verified')).length, 512)
})
