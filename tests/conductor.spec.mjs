import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const modules = {
  react: {},
  './network': {},
  './orders': {},
  './orders/protocol': {},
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
  'instinct',
  'campaign',
  'shifts',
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
        firstLegalHeight: '520',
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
