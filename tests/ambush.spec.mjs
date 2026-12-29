import test from 'node:test'
import assert from 'node:assert/strict'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

// Exercise the actual thresholds and clock. No browser, signer or transport.
const store = new Map()
const modules = { './raid-log': {}, './strategy': { encounterCycles: 300 } }
for (const name of ['predation-history', 'challenge', 'ambush']) {
  const js = ts.transpileModule(readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const out = {}
  compileFunction(js, ['exports', 'require', 'localStorage'])(
    out,
    (k) => {
      assert.ok(Object.hasOwn(modules, k), k)
      return modules[k]
    },
    { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
  )
  modules['./' + name] = out
}
const a = modules['./ambush']
const now = 1798000000000
const p = {
  id: '1-3',
  planetId: '2-3',
  fleetId: '9-3',
  guildId: '0-1',
  height: 4230,
  structs: [
    { id: '5-31', locationId: '9-3', type: 1 },
    { id: '5-32', locationId: '9-3', type: 8, ambit: 'land' },
  ],
}
const terms = { minOre: 3, risk: 20, reserve: 125 }
const watch = a.bind(p, 'temporary-address', terms, true, now)
const target = (id, extra = {}) => ({
  name: 'Rival ' + id,
  planetId: '2-' + id,
  ownerId: '1-' + id,
  guildId: '0-4',
  guard: { fleet: '9-' + id, ship: '5-' + id, hp: 6, layer: 'land' },
  shield: 25,
  cannons: 0,
  partialSurface: true,
  occupied: false,
  guarded: true,
  away: false,
  escorts: 0,
  observedAt: now,
  blocked: 'Command Ship on station',
  ore: 3,
  risk: 20,
  ...extra,
})
const choose = (items, records = []) =>
  a.options(
    { id: p.id, body: p, targets: items },
    terms,
    now,
    now,
    new Set(['1-3', '1-9']),
    new Set(['0-1', '0-5']),
    records,
  )

test('one five-minute order freezes the flagship, gun, branch, acting hand and tighter limits', () => {
  assert.equal(watch.until, now + 300000)
  assert.ok(a.same(watch, p, 'temporary-address'))
  assert.ok(!a.same(watch, p, 'other-address'))
  for (const v of [
    { id: '1-4' },
    { planetId: '2-4' },
    { fleetId: '9-4' },
    { guildId: '0-4' },
    { substationId: '4-7' },
    { structs: [p.structs[0], { ...p.structs[1], id: '5-34' }] },
    { structs: [{ ...p.structs[0], id: '5-34' }, p.structs[1]] },
  ]) {
    assert.ok(!a.same(watch, { ...p, ...v }, 'temporary-address'))
  }
  assert.deepEqual(
    a.limits({ rule: { risk: 30, minOre: 3, reserveWatts: 85 } }, { risk: 20, minOre: 1, reserve: 125 }),
    terms,
  )
  assert.ok(Object.isFrozen(watch.terms))
  assert.equal(a.bind({ ...p, structs: [] }, 'temporary-address', terms, true, now), undefined)
  for (const patch of [
    { minOre: 2 },
    { minOre: 4.4 },
    { minOre: 1e7 },
    { reserve: 124 },
    { risk: 21 },
    { risk: NaN },
  ]) {
    assert.ok(!a.fits({ ...terms, ...patch }, terms))
  }
})
test('only four searches, current identity and a post-arm shared measurement can qualify', () => {
  const pending = { at: now, tag: 'ambush.specific' }
  const q = { rounds: 1, next: now + 75000, pending }
  const f = { phase: 'idle', searchedAt: now, tag: pending.tag }
  assert.equal(a.nextStep(watch, q, f, now), 'read')
  assert.equal(a.nextStep(watch, q, { ...f, searchedAt: now - 1 }, now), 'cached')
  assert.equal(a.nextStep(watch, q, { ...f, phase: 'scouting' }, now), 'wait')
  assert.equal(a.nextStep(watch, q, f, now - 1), 'expired')
  assert.equal(a.nextStep(watch, q, f, watch.until), 'expired')
  assert.equal(a.nextStep(watch, { ...q, pending: undefined }, f, now + 74999), 'wait')
  assert.equal(a.nextStep(watch, { ...q, pending: undefined }, f, now + 75000), 'ask')
  assert.equal(a.nextStep(watch, { rounds: 4, next: now }, f, now + 225000), 'finished')
  for (const patch of [
    { tag: 'sense.other' },
    { enabled: true },
    { phase: 'stopped' },
    { searchedAt: undefined },
    { searchedAt: now + 100 },
  ])
    assert.equal(a.nextStep(watch, q, { ...f, ...patch }, now), 'changed')
})
test('the richest qualifying guard wins. Every guarded refusal explains the constraint', () => {
  const group = [
    target(5),
    target(4, { ore: 7 }),
    target(7, { ore: 7, risk: 12 }),
    target(6, { ore: 7, risk: 12 }),
    target(8, { ore: 12, guildId: '0-5' }),
  ]
  assert.deepEqual(
    choose(group)
      .filter((v) => !v.why)
      .map((v) => v.target.name),
    ['Rival 6', 'Rival 7', 'Rival 4', 'Rival 5'],
  )
  const flag = target(5).guard
  for (const [extra, reason] of [
    [{ guard: undefined }, /hull/],
    [{ guard: { ...flag, layer: 'air' } }, /reach/],
    [{ guard: { ...flag, hp: 3 } }, /intact/],
    [{ blocked: 'Marked as an ally' }, /ally/],
    [{ guildId: '0-5' }, /guild/],
    [{ guildId: '' }, /guild/],
    [{ ownerId: '1-9' }, /hands/],
    [{ observedAt: now - 1 }, /newer/],
    [{ observedAt: now + 1 }, /faded/],
    [{ shield: 26 }, /25/],
    [{ cannons: 1 }, /cannon/],
    [{ escorts: 1 }, /escorts/],
    [{ blocked: 'An earlier return is unresolved.' }, /unresolved/],
    [{ occupied: true }, /orbit/],
    [{ ore: 2 }, /floor of 3/],
    [{ risk: 21 }, /limit of 20/],
    [{ guard: { ...flag, ship: '5-0' } }, /verify/],
  ]) {
    const line = choose([target(5, extra)])
    assert.match(line[0].why, reason)
    assert.match(a.explain(line), reason)
  }
})
test('a lesson needs a matched terminal reading. Notes can only tighten later decisions', () => {
  store.clear()
  const t = target(6, { ore: 5, risk: 12 })
  const trip = {
    uncertain: false,
    offered: 4,
    exposure: 15,
    shots: 3,
    sent: 4235,
    result: { outcome: 'won', ore: 2, height: 4240 },
  }
  const memory = a.note(watch, t, 4230, trip)
  assert.equal(memory.seen, 4)
  assert.equal(memory.risk, 15)
  assert.equal(memory.outcome, 'won')
  assert.match(a.lesson(memory, terms), /2 ore/)
  assert.match(a.lesson(memory, { ...terms, risk: 14 }), /limit would close/)
  assert.match(a.lesson(memory, { ...terms, minOre: 5 }), /floor would close/)
  for (const patch of [
    { uncertain: true },
    { result: undefined },
    { result: { ...trip.result, height: 4235 } },
    { result: { ...trip.result, outcome: 'lost' } },
    { result: { ...trip.result, ore: NaN } },
  ]) {
    const uncertain = a.note(watch, t, 4230, { ...trip, ...patch })
    assert.equal(uncertain.outcome, 'unknown')
    assert.equal(uncertain.ore, undefined)
    assert.doesNotMatch(a.lesson(uncertain, terms), /would close|fits/)
    a.remember(watch.id, uncertain)
  }
  a.remember(watch.id, memory)
  assert.deepEqual(a.recall(watch.id), [memory])
  assert.deepEqual(a.recall('1-5'), [])
  assert.doesNotMatch([...store.values()].join(''), /temporary-address|9-3|5-31|5-32|until|tag|standing|enabled/)
  assert.match(choose([t], [memory])[0].why, /just visited/)
  assert.equal(choose([t], [{ ...memory, height: p.height - 300 }])[0].why, '')
})
