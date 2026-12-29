// The schedule is a restriction on explicit Chorus runs. No browser, network,
// identities, signed messages or game worker participate in this fixture.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const when = (hour, min = 0, sec = 0) => new Date(2026, 0, 8, hour, min, sec).getTime()
let now = when(22)
const notes = new Map()
const globals = {
  Date: class extends Date {
    static now() {
      return now
    }
  },
  navigator: { locks: { request: (_k, _o, callback) => callback({}) } },
  localStorage: { getItem: () => null },
  sessionStorage: { getItem: (k) => notes.get(k) ?? null, setItem: (k, v) => notes.set(k, v) },
  setTimeout: () => undefined,
  clearTimeout: () => {},
}
function load(name, deps = {}) {
  const { outputText } = ts.transpileModule(
    readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  )
  const exports = {}
  compileFunction(outputText, ['exports', 'require', ...Object.keys(globals)])(
    exports,
    (id) => {
      assert.ok(id in deps, id)
      return deps[id]
    },
    ...Object.values(globals),
  )
  return exports
}
const api = load('shifts')
const { rhythm, clock, atClock, inside, validPlan, boundary, limitsAt, interrupt, price, closest, restoreShift } =
  api
const { ConductorController } = load('conductor', {
  react: {},
  './shifts': api,
  './instinct-watch': {},
  './orders/protocol': {},
  './campaign': { canPatrol: () => true },
  './strategy': { raidHold: () => '' },
  './energy': { condition: (_p, k) => (k === 'refine' ? 'Dry' : '') },
  './energy-path': { rig: (p, k) => p[k].unit },
  './collective': { readPledges: () => [], reserveFor: () => 0, dutyFor: () => undefined },
  './conductor-build': { unfinished: () => [], frameText: () => [] },
})
function fixture(begin = when(22)) {
  now = begin
  notes.clear()
  const id = '1-5'
  const rig = (key) => ({
    progress: 0,
    required: key === 'mine' ? 3 : 6,
    online: false,
    solvedToday: false,
    unit: { id: key, built: true, hp: 2, online: false },
  })
  const actor = {
    id,
    planetName: 'Reef',
    planetId: '2-6',
    fleetId: '9-3',
    fleetLocation: '2-6',
    fleetStatus: 'onStation',
    mine: rig('mine'),
    refine: rig('refine'),
    ore: 0,
    powerVerified: true,
    capacity: 800,
    load: 25,
    deadline: Math.floor(now / 1000) + 3600,
    windowSeconds: 86400,
    observedAt: now,
    height: 88,
  }
  const starts = [],
    stopped = [],
    notifications = []
  const plans = {},
    fleets = {}
  function stop(db) {
    return (id, tag) => {
      if (db[id]?.tag === tag && db[id].enabled) {
        db[id].enabled = false
        stopped.push(id)
      }
    }
  }
  const m = {
    identities: [{ playerId: id, address: 'ident', permissions: '16777215' }],
    preview: false,
    state: {
      bodies: { [id]: actor },
      height: 88,
      time: new Date(now).toISOString(),
      bodyStatus: { [id]: 'live' },
    },
    duties: {
      plans,
      start(id, options, scope) {
        starts.push({ id, kind: options.mode, ...scope })
        plans[id] = { ...scope, enabled: true, phase: 'running', reason: 'running' }
      },
      stopTagged: stop(plans),
    },
    campaign: {
      records: [],
      fleets,
      policy: () => ({}),
      start(id, scope) {
        starts.push({ id, kind: 'patrol', ...scope })
        fleets[id] = { ...scope, enabled: true, phase: 'holding' }
      },
      stopTagged: stop(fleets),
    },
    tasks: {},
    memories: [],
    assembly: { frames: [] },
    chronicle: { records: [] },
    notify: (msg) => notifications.push(msg),
  }
  const c = new ConductorController(m, () => {})
  const advance = (ms = 2500) => {
    now += ms
    actor.observedAt = now
    m.state.time = new Date(now).toISOString()
    c.sync(m)
    c.tick()
  }
  return { c, m, starts, stopped, actor, id, advance, notifications }
}
test('the local clock includes the first minute and handles midnight, exact seams and invalid schedules', () => {
  assert.equal(clock(atClock(when(0, 7))), '00:07')
  assert.equal(validPlan(rhythm), true)
  assert.equal(validPlan({ ...rhythm, to: rhythm.from }), false)
  assert.equal(validPlan({ ...rhythm, to: -1 }), false)
  assert.equal(validPlan({ ...rhythm, patrol: 'true' }), false)
  assert.equal(inside(rhythm, when(21, 59, 59)), false)
  assert.equal(inside(rhythm, when(22)), true)
  assert.equal(inside(rhythm, when(0)), true)
  assert.equal(inside(rhythm, when(7)), false)
  assert.equal(boundary(rhythm, when(21, 51, 49), when(22, 40)), when(22))
  const limits = limitsAt(rhythm, when(21, 51, 49), when(22, 40))
  assert.equal(limits.production, when(22, 40))
  assert.equal(limits.assembly, when(22, 40))
  assert.equal(limits.patrol, when(22))
  assert.equal(limitsAt(undefined, when(21, 40), when(22, 40)).patrol, when(22, 40))
})
test('quiet prices count only visible legal choices whose deadline is exposed', () => {
  const now = when(22)
  const row = {
    id: '1-1',
    fresh: true,
    phase: 'ready',
    p: { deadline: (now + 100000) / 1000 },
    raid: true,
    eligible: 'mine',
    assemblyReady: true,
  }
  const estimate = price(
    { ...rhythm, production: false },
    [row, { ...row, fresh: false }, { ...row, owned: true }, { ...row, phase: 'held' }],
    now,
    now + 200000,
  )
  assert.deepEqual(estimate.opportunities, { production: 1, assembly: 1, patrol: 1 })
  assert.equal(estimate.atRisk, 1)
  assert.equal(price(rhythm, [row], now, now + 200000).atRisk, 0)
  assert.equal(price({ ...rhythm, production: false }, [row], now, now + 80000).atRisk, 0)
})
test('a saved preference never initiates work and an unlinked rehearsal never schedules it', () => {
  const { m, c, starts, advance } = fixture()
  c.view().shift.setPlan({ ...rhythm, production: false })
  advance()
  assert.equal(c.view().active, false)
  assert.equal(starts.length, 0)
  c.view().start()
  assert.equal(c.view().shift.active, true)
  assert.equal(starts.length, 0)
  assert.ok(c.view().shift.records.some((r) => r.kind === 'held'))
  c.view().shift.setPlan({ ...rhythm, patrol: true })
  advance()
  assert.equal(starts.length, 0)
  c.view().shift.revoke()
  assert.equal(c.view().active, false)
  assert.equal(c.view().shift.plan, undefined)
  m.preview = true
  c.sync(m)
  c.view().shift.setPlan(rhythm)
  c.view().start()
  assert.equal(c.view().active, false)
  assert.equal(c.view().shift.plan, undefined)
})
test('a close boundary keeps a patrol home, and ongoing work is bound to that local edge', () => {
  const plan = { ...rhythm, production: false }
  const h = fixture(when(21, 59, 35))
  h.c.view().shift.setPlan(plan)
  h.c.view().start()
  assert.equal(h.starts.length, 0)
  h.advance(26000)
  assert.equal(h.starts.length, 0)
  h.c.view().stop()
  const j = fixture(when(21, 59, 27))
  j.c.view().shift.setPlan(plan)
  j.c.view().start()
  assert.equal(j.starts[0].until, when(22))
  j.advance(20000)
  j.advance(14000)
  assert.deepEqual(j.stopped, [j.id])
  assert.equal(j.starts.length, 1)
  assert.ok(j.c.view().rows[0].reason.includes('interrupted'))
  j.c.view().stop()
})
test('a lost heartbeat during a handoff revokes its lease and records unknowns exactly once', () => {
  const { c, m, starts, stopped, id, advance } = fixture()
  c.view().shift.setPlan(rhythm)
  c.view().start()
  m.tasks[id] = { name: 'Extracting ore' }
  advance()
  assert.equal(starts.length, 1)
  assert.ok(c.view().shift.records.some((r) => r.kind === 'observed'))
  advance(30001)
  advance()
  assert.equal(c.view().active, false)
  assert.deepEqual(stopped, [id])
  const log = c.view().shift.records
  assert.equal(log[0].kind, 'gap')
  assert.match(log[0].after, /unknown/)
  assert.equal(log[closest(log)].kind, 'gap')
  assert.equal(starts.length, 1)
  const next = new ConductorController(m, () => {})
  assert.equal(next.view().shift.plan, undefined)
  assert.equal(next.view().active, false)
  assert.deepEqual(next.view().shift.records, log)
  assert.deepEqual(restoreShift('1-8', now).records, [])
})
test('revocation never stops a hand already reassigned and cannot restore an old grant', () => {
  const { c, m, id, stopped, advance, starts } = fixture()
  c.view().shift.setPlan(rhythm)
  c.view().start()
  const recovered = restoreShift(id, now + 1000)
  assert.equal(recovered.records[0].kind, 'gap')
  assert.equal(recovered.last, undefined)
  m.duties.plans[id].tag = 'another'
  c.view().shift.revoke()
  advance()
  assert.equal(stopped.length, 0)
  assert.equal(starts.length, 1)
  assert.equal(c.view().shift.plan, undefined)
  assert.equal(c.view().active, false)
})
test('the first selected fresh conflict wakes hearing once without expanding work limits', () => {
  const { actor, c, notifications, starts, advance } = fixture()
  actor.capacity = 35
  const row = { fresh: true, p: actor, id: actor.id, margin: -15 }
  assert.equal(interrupt(rhythm, [{ ...row, fresh: false }], now), undefined)
  assert.equal(interrupt({ ...rhythm, wakeReserve: false }, [row], now), undefined)
  c.view().shift.setPlan({ ...rhythm, production: false })
  c.view().start()
  advance()
  assert.equal(notifications.length, 1)
  assert.match(notifications[0], /reserve/)
  assert.equal(c.view().shift.active, false)
  actor.capacity = 850
  advance()
  assert.equal(starts.length, 0)
  assert.equal(c.view().active, true)
  c.view().stop()
  c.view().shift.revoke()
  c.view().start()
  assert.equal(c.view().shift.wake, undefined)
  assert.equal(starts.length, 1)
  c.view().stop()
})
test('quiet patrol choice is independent from production and a hidden page closes the watch', () => {
  const { c, starts, stopped, id } = fixture()
  c.view().shift.setPlan({ ...rhythm, production: false, patrol: true })
  c.view().start()
  assert.equal(starts[0].kind, 'patrol')
  c.pageHidden()
  assert.equal(c.view().active, false)
  assert.deepEqual(stopped, [id])
  assert.equal(c.view().shift.records[0].kind, 'gap')
})
