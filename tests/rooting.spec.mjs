import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function load(file, deps = {}) {
  const text = readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8')
  const entry = ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(entry.outputText, ['exports', 'require'])(api, (name) => {
    assert.ok(Object.hasOwn(deps, name), 'Unexpected dependency ' + name)
    return deps[name]
  })
  return api
}

const { rootOffer } = load('rooting', {
  './watch-forecast': load('watch-forecast'),
  './will': { openingBounds: { workers: 2, frames: 0, minutes: 30 } },
  './conductor': {
    canInstinct: (m) => m.able,
    projectInstinct: (m, plan) => m.rows.map((row) => ({ ...row, margin: m.spare - plan.reserve })),
  },
})
const id = '1-55'
const now = Date.UTC(2026, 11, 29, 19, 10)
function world() {
  const p = {
    id,
    planetId: '2-16',
    fleetId: '3-1',
    fleetLocation: '2-16',
    fleetStatus: 'onStation',
    observedAt: now,
    deadline: now / 1000 + 8000,
    mine: { progress: 0, solvedToday: false },
    refine: {},
    ore: 0,
    planetOre: 5,
    powerVerified: true,
    structs: [{ type: 1 }],
  }
  const m = {
    able: true,
    own: true,
    identities: [{ playerId: id }],
    spare: 1075,
    state: { bodies: { [id]: p }, bodyStatus: { [id]: 'live' } },
    afterTurn: {},
    conductor: {
      current: () => ({ active: false }),
      outstanding: () => false,
    },
    rows: [{ id, p, fresh: true, phase: 'ready', care: { kind: 'frame', key: 'mine' } }],
  }
  return {
    m,
    p,
    hands: [{ id, body: p }],
    linked: true,
    choice: { plan: { reserve: 150 }, drive: 'Consume' },
    self: { weights: { Multiply: 40, Consume: 20 } },
  }
}
test('rooting preserves a one-rig reserve, honors higher limits and does not start a second frame', () => {
  const b = world()
  const offer = rootOffer(b, now)
  assert.deepEqual(offer.plan, {
    minutes: 90,
    workers: 1,
    frames: 1,
    patrols: 0,
    first: 'mine',
    firstTurn: id,
    roles: { [id]: 'mine' },
    reserve: 575,
    rest: false,
  })
  b.m.spare = 1074.99
  assert.equal(rootOffer(b, now), undefined)
  b.choice.plan.reserve = 800
  b.m.spare = 1300
  b.p.deadline = now / 1000 + 136
  const next = rootOffer(b, now)
  assert.equal(next.plan.reserve, 800)
  assert.equal(next.plan.minutes, 1)
  assert.notEqual(offer.key, next.key)
  b.p.deadline = now / 1000 + 80
  assert.equal(rootOffer(b, now), undefined)
  b.p.deadline = now / 1000 + 9000
  b.p.mine.structId = '5-79'
  assert.equal(rootOffer(b, now), undefined)
  b.m.rows[0].care = undefined
  b.m.rows[0].eligible = 'mine'
  assert.equal(rootOffer(b, now).plan.frames, 0)
})
test('the invitation to root belongs to a single fresh hand with a clear purpose and no pending work', () => {
  for (const change of [
    (b) => (b.linked = false),
    (b) => (b.m.own = false),
    (b) => (b.m.able = false),
    (b) => (b.m.afterTurn.active = true),
    (b) => (b.m.conductor.current = () => ({ active: true })),
    (b) => (b.m.conductor.outstanding = () => true),
    (b) => b.m.identities.push({ playerId: '1-7' }),
    (b) => b.hands.push({ id: '1-7' }),
    (b) => (b.m.state.bodyStatus[id] = 'stale'),
    (b) => (b.p.refine.structId = '5-2'),
    (b) => b.p.structs.push({ type: 8 }),
    (b) => (b.p.mine.progress = 1),
    (b) => (b.p.visitor = true),
    (b) => (b.self.purpose = 'garden'),
    (b) => (b.choice.drive = 'Silence'),
    (b) => (b.choice.observeOnly = true),
    (b) => (b.p.observedAt = now - 85000),
    (b) => (b.p.powerVerified = false),
    (b) => (b.p.ore = 1),
    (b) => (b.p.planetOre = 0),
  ]) {
    const b = world()
    change(b)
    assert.equal(rootOffer(b, now), undefined, String(change))
  }
})
