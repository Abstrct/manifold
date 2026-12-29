import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

// Offline fixtures use the same station forecast as the live observation.
function load(name, imports = {}) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const out = {}
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  })
  compileFunction(outputText, ['exports', 'require'])(out, (name) => {
    assert.ok(Object.hasOwn(imports, name))
    return imports[name]
  })
  return out
}
const power = load('energy-path', { './network': { LCD: 'offline' } })
const { winter, summer, readOffer, validOffer, observeBranch, compare } = load('weather', {
  './energy-path': power,
})
const now = Date.UTC(2026, 11, 29, 4, 30)
const range = { range: [575, 625], expires: now + 60000 }
const trial = (path, raise = 0) => compare(winter, summer, range, path, raise, 125, now, true)

test('Weather exposes a lost overlap and three ways to restore both promises', () => {
  const cut = trial('now')
  assert.equal(cut.inside, 'enough')
  assert.equal(cut.outside, 'short')
  assert.equal(cut.incoming, 1350)
  assert.equal(cut.change, -168.75)
  assert.deepEqual(cut.room, [406.25, 456.25])
  const elsewhere = trial('elsewhere')
  assert.equal(elsewhere.change, 0)
  assert.deepEqual(elsewhere.room, range.range)
  assert.equal(elsewhere.incoming, 1305)
  assert.equal(elsewhere.outside, 'enough')
  assert.equal(trial('later').outside, 'enough')
  assert.deepEqual(trial('later').room, [906.25, 956.25])
  assert.equal(trial('feed', 1000).outside, 'enough')
  assert.equal(compare(winter, summer, range, 'later', 0, 125, now).outside, 'unclear')
})

test('A shared band guarantees overlap only if the lower edge clears the exact threshold', () => {
  assert.equal(trial('feed', 437.499).outside, 'short')
  assert.equal(trial('feed', 437.5).outside, 'unclear')
  assert.equal(trial('feed', 937.499).outside, 'unclear')
  assert.equal(trial('feed', 937.5).outside, 'enough')
  const capped = { ...winter, cap: 1125, share: 1125 }
  const result = compare(capped, summer, range, 'feed', 100000, 125, now)
  assert.equal(result.inside, 'short')
  assert.equal(result.outside, 'enough')
  assert.equal(result.change, 0)
})

test('An absent source or missing allocation cannot clear either party. An expired range closes the seam immediately', () => {
  for (const branch of [
    undefined,
    { ...winter, capacity: undefined },
    { ...winter, share: 1518.751 },
    { ...winter, count: 0 },
    { ...winter, cap: NaN },
  ]) {
    for (const path of ['now', 'elsewhere', 'feed', 'later']) {
      const r = compare(branch, summer, range, path, 9999, 25, now, true)
      assert.equal(r.inside, 'unclear')
      assert.equal(r.outside, 'unclear')
      assert.equal(r.room, undefined)
    }
  }
  for (const o of [undefined, range]) {
    const r = compare(winter, summer, o, 'elsewhere', 0, 25, range.expires)
    assert.equal(r.inside, 'enough')
    assert.equal(r.outside, 'unclear')
    assert.equal(r.room, undefined)
  }
  assert.equal(compare(winter, undefined, range, 'elsewhere', 0, 25, now).inside, 'unclear')
})

test('Offers accept only two finite watt limits and a short expiry. Reject extra fields, stale files and exact disclosures', () => {
  assert.deepEqual(readOffer(JSON.stringify(range), now), range)
  assert.equal(validOffer(range, range.expires - 1), true)
  assert.equal(validOffer(range, range.expires), false)
  for (const row of [
    null,
    { ...range, player: 'Vela' },
    { ...range, order: 'depart' },
    { ...range, expires: now + 16 * 60000 },
    { ...range, expires: now },
    ...[[0, 0], [50, 10], [-1, 1], [1], [1, 2, 3], [1.0003, 2], [10, '14'], ['10', '20'], [null, 40]].map(
      (v) => ({ ...range, range: v }),
    ),
  ]) {
    assert.equal(readOffer(JSON.stringify(row), now), undefined)
  }
  assert.equal(readOffer('{', now), undefined)
  assert.equal(readOffer(' '.repeat(250) + JSON.stringify(range), now), undefined)
})

test('A live branch must have current readings that reproduce the reported share', () => {
  const p = {
    substationId: '4-81',
    observedAt: now,
    height: 18,
    powerVerified: true,
    supplyLimits: { capacity: 13500, load: 0, cap: 0 },
    supplyCount: 8,
    supplyShare: 1518.75,
  }
  const check = (patch, live = true, lag = 0) =>
    observeBranch({ ...p, ...patch }, live, new Date(now - lag).toISOString(), 18, now)
  assert.deepEqual(check({}), winter)
  assert.equal(check({}, false), undefined)
  assert.equal(check({}, true, 20001), undefined)
  for (const patch of [
    { supplyShare: 50 },
    { supplyLimits: undefined },
    { supplyCount: 0 },
    { powerVerified: false },
    { height: 16 },
    { observedAt: now - 105000 },
    { substationId: '' },
  ]) {
    assert.equal(check(patch), undefined)
  }
})
