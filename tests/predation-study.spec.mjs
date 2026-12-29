import test from 'node:test'
import assert from 'node:assert/strict'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { scenario } from './predation-pack-fixture.mjs'

const deps = { './network': {}, './orders': {}, './orders/protocol': {} }
for (const name of ['strategy', 'raid-log', 'predation-history', 'predation-study-holds']) {
  const { outputText } = ts.transpileModule(
    readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  )
  const target = (deps['./' + name] = {})
  compileFunction(outputText, ['exports', 'require', 'fetch'])(
    target,
    (k) => {
      assert.ok(deps[k], k)
      return deps[k]
    },
    () => {
      throw Error('No network')
    },
  )
}
const { rankTargets, defaultRaidPolicy } = deps['./strategy']
const { capture } = deps['./raid-log']
const h = deps['./predation-study-holds']
const at = 1798560000000
const { b, bodies, targets } = scenario(at)
function scan({
  i = 0,
  policy = {},
  home = {},
  target = {},
  obligations = { watts: 0 },
  time = at + 5000,
  disposition = 'scan',
  extra = {},
  more = [],
} = {}) {
  const rule = { ...defaultRaidPolicy, ...policy }
  const body = { ...bodies[i], ...home }
  const readings = [{ ...targets[0], guarded: true, partialSurface: true, away: false, ...target }, ...more]
  const context = {
    policy: rule,
    obligations,
    bodies: [],
    lessons: [],
    memories: [],
    identities: [],
    avoid: [],
    now: time,
    ...extra,
  }
  const options = rankTargets(body, readings, context)
  const f = capture(
    body,
    options,
    { id: 'rule', time: at, policy: rule, playerId: body.id },
    body.height,
    disposition,
    options[0].blocked ?? 'Observation',
    obligations,
    undefined,
    time,
  )
  return { f, t: f.options[0] }
}
test('the same saved sweep counts once and only for its own hand. Mixed and departed sweeps stay outside', () => {
  const { f } = scan()
  const records = [scan({ i: 1 }).f, scan({ disposition: 'hold', time: at + 58000 }).f, f]
  assert.deepEqual(h.holds(records, '1-11', at + 80000), [f])
  assert.equal(h.holds(records, '1-12', at + 80000).length, 1)
  assert.equal(h.holds(records, '1-13', at + 80000).length, 0)
  assert.equal(h.holds(records, '1-11', at + 100).length, 0)
  const mixed = scan({ more: [{ ...targets[1], partialSurface: false }] }).f
  assert.equal(h.holds([mixed], '1-11', at + 6000).length, 0)
  const waiting = scan({ disposition: 'hold', target: { ore: 2 } }).f
  assert.deepEqual(h.holds([waiting], '1-11', at + 6000), [waiting])
  for (const mutate of [
    (f) => (f.height = 0),
    (f) => (f.actor.powerVerified = false),
    (f) => (f.actor.observedAt = f.time - 90001),
    (f) => (f.actor.fleetId = '9-13'),
    (f) => (f.actor.load = -1),
    (f) => (f.policy.minOre = 0),
    (f) => (f.obligations.watts = Infinity),
    (f) => (f.disposition = 'unknown'),
    (f) => (f.report = {}),
    (f) => (f.destination = '2-311'),
    (f) => (f.departureHeight = 500),
    (f) => (f.options = []),
    (f) => f.options.push(f.options[0]),
    (f) => f.options[0].risk++,
    (f) => (f.options[0].shield = -1),
    (f) => (f.options[0].observedAt = f.time + 500),
    (f) => (f.options[0].observedAt = f.time - 90001),
    (f) => (f.options[0].partialSurface = undefined),
    (f) => (f.options[0].guarded = false),
    (f) => (f.options[0].cannons = 1),
    (f) => (f.options[0].blocked = 'A different observation'),
    (f) => (f.options[0].learned.count = -1),
  ]) {
    const bad = structuredClone(f)
    mutate(bad)
    assert.deepEqual(h.holds([bad], '1-11', at + 6000), [], String(mutate))
  }
})
test('only linked witnesses with the same complete measurement and time join the exercise', () => {
  const a = scan(),
    second = scan({ i: 1, policy: { risk: 0 } }),
    third = scan({ i: 2 })
  const rows = (others) => h.witnesses([a.f, ...others], b.hands, a, at + 90000).map((q) => q.slot)
  assert.deepEqual(rows([second.f, third.f, second.f]), [0, 1, 2])
  assert.deepEqual(rows([scan({ i: 1, time: at + 8000 }).f]), [0])
  assert.deepEqual(rows([scan({ i: 1, target: { observedAt: at + 1 } }).f]), [0])
  assert.deepEqual(rows([scan({ i: 1, target: { ore: 12 } }).f]), [0])
  assert.deepEqual(rows([scan({ i: 1, target: { ownerId: '1-78' } }).f]), [0])
  assert.deepEqual(rows([scan({ i: 1, home: { guildId: '0-3' } }).f]), [0])
  assert.deepEqual(h.witnesses([a.f], b.hands.slice(1), a, at + 90000), [])
})
test('the next observation requires the same hand, world, owner and a later measurement. No cached or unrelated substitutes', () => {
  const a = scan(),
    same = scan({ time: at + 20000 }),
    later = {
      time: at + 81000,
      target: { observedAt: at + 80000, ore: 6, away: true, guarded: false, partialSurface: false },
    }
  const unrelated = [
    same.f,
    scan({ ...later, i: 1 }).f,
    scan({ ...later, target: { ...later.target, ownerId: '1-77' } }).f,
  ]
  assert.equal(h.after(unrelated, a, at + 90000), undefined)
  const opening = scan(later)
  assert.equal(h.after([opening.f, ...unrelated], a, at + 90000), opening.t)
  assert.equal(h.after([opening.f], a, at + 70000), undefined)
  assert.equal(opening.t.blocked, undefined)
})
test('a disappearing guard reveals only a missing reading. A visitor, stores and risk each give a second reason to hold', () => {
  const s = scan({ policy: { risk: 10, minOre: 5 }, target: { ore: 2, occupied: true } })
  const before = structuredClone(s)
  const which = (patch) => h.test(s, patch, 5)
  assert.equal(which({}).reason, 'Another fleet is here')
  assert.equal(which({ visitor: true }).reason, 'Command Ship on station')
  assert.equal(which({ visitor: true, guard: true }).bare, 'Below ore minimum')
  assert.equal(which({ visitor: true, guard: true, stores: 'floor' }).bare, 'Above risk limit')
  const best = h.smallest(s)
  assert.deepEqual(best.move, { guard: true, visitor: true, stores: 'floor', risk: 18 })
  assert.equal(best.count, 4)
  assert.equal(best.reading.state, 'hidden')
  assert.equal(best.reading.bare, undefined)
  assert.equal(which({ ...best.move, risk: 100 }).state, 'hidden')
  assert.deepEqual(which({ ...best.move, lost: true }), { reason: 'I lost contact.', state: 'lost' })
  assert.deepEqual(s, before)
  assert.equal(JSON.stringify(best).includes('planetId'), false)
})
test('the risk threshold includes measured earlier lessons and is a question only when the full surface was measured', () => {
  const s = scan({
    policy: { risk: 5 },
    target: { guarded: false, partialSurface: false, away: true },
    extra: { lessons: [{ height: 1, target: { ...targets[0] }, outcome: 'lost', ore: 0 }] },
  })
  assert.ok(s.t.learned.change > 0)
  const best = h.smallest(s)
  assert.equal(best.reading.state, 'ask')
  assert.deepEqual(best.move, { risk: s.t.risk })
  assert.equal(h.test(s, { risk: s.t.risk - 1 }, 1).reason, 'Above risk limit')
  assert.equal(h.test(s, { risk: s.t.risk, stores: 'empty' }, 1).reason, 'Below ore minimum')
  assert.equal(h.test(s, { risk: 100, guard: true }, 1).reason, 'Command Ship on station')
  assert.equal(h.test(s, { risk: 100, visitor: true }, 1).reason, 'Another fleet is here')
  assert.equal(h.test(s, { risk: 100 }, 1, 'Protected now').reason, 'Protected now')
  assert.equal(h.smallest(s, 'Protected now'), undefined)
})
test('no world or policy experiment breaks a home commitment, a protected route or an opaque veto', () => {
  for (const s of [
    scan({ obligations: { watts: 0, duty: 'Guard' } }),
    scan({ obligations: { watts: 1100 } }),
    scan({ policy: { reserveWatts: 1100 } }),
    scan({ home: { ore: 1 }, policy: { maxHomeOre: 0 } }),
    scan({ home: { visitor: '9-78' } }),
    scan({ home: { ore: 1, refine: { required: 3, progress: 2, online: true, solvedToday: false } } }),
    scan({ target: { shield: 24 } }),
    scan({ target: { guildId: '0-1' } }),
    scan({ extra: { avoid: ['2-71'] } }),
    scan({ extra: { unavailable: 'No authority' } }),
    scan({ extra: { memories: [{ id: 'x', label: 'World · Ally', playerId: '1-71' }] } }),
  ]) {
    assert.equal(h.smallest(s), undefined, s.t.blocked)
    assert.notEqual(h.test(s, { guard: true, stores: 'floor', risk: 100 }, 1).state, 'ask')
  }
})
test('a shortest line agrees with exhaustive combinations and does not alter the rules or imply a result', () => {
  for (const occupied of [true, false])
    for (const partialSurface of [true, false])
      for (const minOre of [2, 20])
        for (const risk of [0, 14, 50]) {
          const s = scan({ target: { occupied, partialSurface }, policy: { risk, minOre } })
          const saved = JSON.stringify(s)
          let min = Infinity
          for (const guard of [true, false])
            for (const visitor of [true, false])
              for (const stores of [undefined, 'empty', 'floor'])
                for (let limit = 0; limit <= 101; limit++) {
                  const move = { guard, visitor, stores, risk: limit === 101 ? undefined : limit }
                  const result = h.test(s, move, minOre)
                  if (result.state === 'ask' || (result.state === 'hidden' && !result.bare))
                    min = Math.min(
                      min,
                      Number(guard) + Number(visitor) + Number(!!stores) + Number(limit !== 101),
                    )
                }
          assert.equal(h.smallest(s)?.count ?? Infinity, min)
          assert.equal(JSON.stringify(s), saved)
        }
})
