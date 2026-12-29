// All outbound behavior terminates in a local recording callback. Templates
// and memories are deliberately incapable of constructing a fleet order.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function load(name, modules = {}, globals = {}) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const result = {}
  compileFunction(outputText, ['exports', 'require', ...Object.keys(globals)])(
    result,
    (key) => {
      assert.ok(Object.hasOwn(modules, key), 'Unexpected import ' + key)
      return modules[key]
    },
    ...Object.values(globals),
  )
  return result
}
const instinct = load('instinct')
const { comparisons, challenges, explain, rules, stops, pressure, rehearsal, instinctHold } = instinct
const sample = {
  ordinary: ['neither', 'neither', 'neither'],
  last: ['second', 'neither', 'neither'],
  pair: ['second', 'neither', 'second'],
  running: ['both', 'neither', 'both'],
  stores: ['both', 'both', 'both'],
  cache: ['neither', 'second', 'neither'],
}
test('three minimal contrasts isolate each rule and predict five distinct unseen homes', () => {
  assert.deepEqual(Object.keys(sample), Object.keys(rules))
  for (const [a, b] of comparisons) assert.equal(Object.keys(a).filter((k) => a[k] !== b[k]).length, 1)
  assert.equal(challenges.length, 5)
  assert.equal(new Set([...comparisons.flat(), ...challenges].map((v) => JSON.stringify(v))).size, 11)
  for (const [rule, answers] of Object.entries(sample)) assert.equal(explain(answers), rule)
  assert.deepEqual(
    challenges.map((c) => stops('pair', c)),
    [false, true, false, false, true],
  )
  assert.deepEqual(
    challenges.map((c) => stops('cache', c)),
    [true, true, false, true, true],
  )
  assert.equal(explain(['neither', 'neither']), undefined)
  assert.equal(explain(['first', 'both', 'neither']), undefined)
  assert.equal(explain(['second', 'neither', 'both']), undefined)
  assert.deepEqual(instinct.readSafeguards({ rule: ['pair'], limit: -1 }), { rule: 'ordinary', limit: null })
  assert.equal(instinctHold('ordinary', {}), undefined)
  assert.match(instinctHold('running', { ore: 1, refine: { online: true } }), /verify/)
  assert.equal(
    instinctHold('running', { ore: 1, refine: { online: true, required: 6, progress: 5, solvedToday: true } }),
    undefined,
  )
})
test('one missing or contradictory report stops all eight departures, independently of source count', () => {
  const { plans, before, reports } = rehearsal(1, false)
  assert.equal(before.evidence, 1)
  assert.equal(before.available, 1)
  assert.equal(plans.filter((p) => p.exposed).length, 1)
  assert.equal(pressure('Aster', reports, [...plans, ...plans], 1).exposed, 1)
  assert.equal(pressure('Aster', reports, [...plans, ...plans], 1).available, 0)
  assert.equal(pressure('Aster', [...reports, { ...reports[0], share: 651 }], [], 8).available, 0)
  assert.equal(pressure('Aster', [...reports, { ...reports[0], fresh: false }], [], 8).available, 0)
  assert.equal(
    pressure('Aster', [...reports, { ...reports[0], branch: 'Boreal', fresh: false }], [], 8).available,
    8,
  )
  assert.ok(!rehearsal(8, true).plans.some((p) => p.exposed))
  assert.ok(!rehearsal(0, false).plans.some((p) => p.exposed))
  assert.ok(!rehearsal(9, false).plans.some((p) => p.exposed))
})
const flush = () => new Promise((resolve) => setImmediate(resolve))
function patrol(t) {
  const tab = new Map(),
    commands = [],
    rows = Array.from({ length: 8 }, (_, i) => ({
      id: '1-' + (i + 1),
      name: 'Home ' + (i + 1),
      fleetId: '9-' + (i + 1),
      fleetStatus: 'onStation',
      planetId: '2-' + (i + 1),
      fleetLocation: '2-' + (i + 1),
      ore: 1,
      observedAt: Date.now(),
      powerVerified: true,
      height: 430,
      guildId: '0-1',
      structs: [],
      substationId: '4-1',
      supplyShare: 1000,
      supplyCount: 8,
      refine: { online: true, progress: 4, required: 6, solvedToday: false },
    }))
  const worlds = rows.map((_, i) => ({
    name: 'World ' + i,
    planetId: '2-' + (i + 40),
    ownerId: '1-' + (i + 40),
    ore: 3,
    score: 20,
    risk: 2,
  }))
  const timing = [],
    checks = { update: (p) => p }
  const strategy = {
    encounterCycles: 300,
    defaultRaidPolicy: { risk: 45, minOre: 1, yieldBias: 40 },
    raidHold: (p) => (p.visitor ? 'A fleet is visiting.' : null),
    rankTargets: (_, targets, ctx) =>
      targets.map((t) => ({ ...t, blocked: ctx.avoid.includes(t.planetId) ? 'Taken' : undefined })),
    findTargets: async () => worlds,
    recheckTarget: async (_, target) => target,
  }
  const { CampaignController } = load(
    'campaign',
    {
      './ambush-returns': load('ambush-returns', { './strategy': strategy }),
      './instinct': instinct,
      './model': { read: (key, fallback) => tab.get(key) ?? fallback, write: (key, v) => tab.set(key, v) },
      './strategy': strategy,
      './collective': { readPledges: () => [], dutyFor: () => undefined, reserveFor: () => 0 },
      './network': { readPlayer: async (id) => checks.update(rows.find((p) => p.id === id)) },
      './raid-log': load('raid-log', { './strategy': strategy }),
      react: {},
    },
    {
      navigator: { locks: { request: async (_, __, f) => f({}) } },
      setTimeout: (fn, ms) => {
        const timer = { fn, ms }
        timing.push(timer)
        return timer
      },
      clearTimeout: (timer) => {
        timer.done = true
      },
    },
  )
  const mind = {
    state: {
      bodies: Object.fromEntries(rows.map((p) => [p.id, p])),
      bodyStatus: Object.fromEntries(rows.map((p) => [p.id, 'live'])),
      height: 430,
    },
    bodies: rows,
    identities: rows.map((p) => ({ playerId: p.id, address: 'guest-' + p.id, guildId: p.guildId })),
    tasks: {},
    assembly: { frames: [] },
    memories: [],
    notify() {},
    refresh() {},
    save() {},
  }
  const c = new CampaignController(
    mind,
    async (order, _, id) => {
      commands.push({ order, id })
      return { status: 'confirmed', height: 431 }
    },
    () => {},
  )
  t.after(() => c.close())
  const view = () => c.view()
  const advance = async () => {
    await flush()
    for (let i = 0; i < 6; i++) {
      for (const wake of [...timing])
        if (!wake.done && wake.ms === 500) {
          wake.done = true
          wake.fn()
        }
      await flush()
    }
  }
  return { view, mind, rows, commands, checks, advance, tab }
}
test('automatic patrols apply a shared limit synchronously across all fresh departures and keep uncertain claims', async (t) => {
  const { view, rows, commands, advance } = patrol(t)
  view().limitBranch(1)
  for (const row of rows) view().start(row.id)
  await advance()
  assert.equal(commands.length, 1)
  assert.equal(view().belief('4-1', 1).exposed, 1)
  assert.equal(view().records.filter((r) => r.disposition === 'hold').length, 7)
  view().stop(commands[0].id)
  assert.equal(view().belief('4-1', 1).available, 0)
  view().undoLimit()
  assert.equal(view().safeguards.limit, null)
})
test('a changed independent branch reading revokes an opening without changing authority', async (t) => {
  const { view, rows, commands, advance, checks } = patrol(t)
  view().limitBranch(2)
  checks.update = (p) => ({ ...p, supplyShare: 600 })
  view().start(rows[0].id)
  await advance()
  assert.equal(commands.length, 0)
  assert.match(view().fleets[rows[0].id].reason, /disagree/)
})
test('a missing hand closes the opening while a known stale hand on another branch does not', async (t) => {
  const { view, rows, mind, commands, advance } = patrol(t)
  const missing = rows.at(-1)
  delete mind.state.bodies[missing.id]
  view().limitBranch(1)
  view().start(rows[0].id)
  await advance()
  assert.equal(commands.length, 0)
  assert.match(view().fleets[rows[0].id].reason, /lost a supply/)
  mind.state.bodies[missing.id] = { ...missing, substationId: '4-2', observedAt: 1 }
  assert.equal(view().belief('4-1', 1).available, 1)
  assert.equal(view().belief('4-2', 1).available, 0)
  view().start(rows[1].id)
  await advance()
  assert.equal(commands.length, 1)
})
test('adopting an instinct adds only a veto, disagreement does nothing and undo restores the earlier state', async (t) => {
  const { view, rows, commands, advance, tab } = patrol(t)
  const before = view().policy(rows[0].id)
  view().adopt(sample.last)
  view().limitBranch(2)
  const previous = structuredClone(view().safeguards)
  view().adopt(sample.pair)
  view().adopt(['first', 'neither', 'neither'])
  assert.equal(view().safeguards.rule, 'pair')
  view().start(rows[0].id)
  await advance()
  assert.equal(commands.length, 0)
  assert.match(view().fleets[rows[0].id].reason, /Instinct/)
  view().undoLesson()
  assert.deepEqual(tab.get('instinct'), previous)
  assert.deepEqual(view().policy(rows[0].id), before)
  assert.equal(commands.length, 0)
})
test('one catch interrupts a real proposal exactly once before commitment and never starts a patrol', async (t) => {
  const { view, rows, commands, advance } = patrol(t)
  view().catchNext(true)
  await advance()
  assert.deepEqual(view().fleets, {})
  view().start(rows[0].id)
  await advance()
  assert.equal(view().catching, false)
  assert.equal(view().caught.home, 'Home 1')
  assert.deepEqual(view().caught.snapshot, { ore: 1, progress: 4, required: 6, active: true })
  assert.equal(view().fleets[rows[0].id].enabled, false)
  assert.equal(view().records[0].disposition, 'hold')
  assert.equal(commands.length, 0)
  view().start(rows[1].id)
  await advance()
  assert.equal(commands.length, 1)
  assert.equal(commands[0].id, rows[1].id)
  view().catchNext(true)
  view().stopAll()
  assert.equal(view().catching, false)
})

test('a Council principle is a separate, revocable refusal and grants no authority', async (t) => {
  const { view, mind, rows, commands, advance, tab } = patrol(t)
  const identities = mind.identities
  mind.identities = []
  assert.equal(view().principle, 'ordinary')
  assert.equal(view().principleAt, 0)
  assert.equal(view().setPrinciple('stores'), false)
  mind.identities = identities
  for (const invalid of ['ordinary', 'cache', 'last', ['pair'], null, 'constructor']) {
    assert.equal(view().setPrinciple(invalid), false)
  }
  view().adopt(sample.last)
  const before = structuredClone(view().safeguards)
  const policy = structuredClone(view().policy(rows[0].id))
  assert.equal(view().setPrinciple('pair'), true)
  assert.ok(view().principleAt > 0)
  assert.deepEqual(tab.get('council.v1'), { rule: 'pair', at: view().principleAt })
  assert.deepEqual(view().fleets, {})
  view().start(rows[0].id)
  await advance()
  assert.equal(commands.length, 0)
  assert.match(view().fleets[rows[0].id].reason, /Principle/)
  assert.equal(view().setPrinciple('ordinary'), true)
  assert.equal(view().principleAt, 0)
  assert.deepEqual(view().safeguards, before)
  assert.deepEqual(view().policy(rows[0].id), policy)
  rows[1].refine.progress = 5
  view().start(rows[1].id)
  await advance()
  assert.equal(commands.length, 0)
  assert.match(view().fleets[rows[1].id].reason, /Instinct/)
})

test('a new principle during the approach gates both readings, leaving unrelated fleets free', async (t) => {
  const { view, rows, commands, advance, checks, tab } = patrol(t)
  for (const row of rows) row.ore = 0
  checks.update = (p) => {
    // Another view changes the preference while this patrol waits for a read.
    tab.set('council.v1', { rule: 'running', at: Date.now() })
    if (p.id === rows[0].id) return { ...p, ore: 1 }
    if (p.id === rows[1].id) {
      p.ore = 1
      return { ...p, ore: 0 }
    }
    return p
  }
  for (const row of rows.slice(0, 3)) {
    view().start(row.id)
    await advance()
  }
  assert.equal(view().principle, 'running')
  for (const row of rows.slice(0, 2)) assert.match(view().fleets[row.id].reason, /Principle/)
  assert.deepEqual(
    commands.map((c) => c.id),
    [rows[2].id],
  )
  assert.equal(view().setPrinciple('stores'), true)
  rows[3].ore = 1
  rows[3].refine.online = false
  view().start(rows[3].id)
  await advance()
  assert.equal(commands.length, 1)
  assert.match(view().fleets[rows[3].id].reason, /Principle/)
})
