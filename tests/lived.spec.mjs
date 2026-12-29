import test from 'node:test'
import assert from 'node:assert/strict'
import { observe, rememberDays, mergeLife, readLife, roots, signature, imprintLimit } from '../src/lived.ts'
import { blankTendency } from '../src/will.ts'

const now = 200000
const p = {
  id: '1-2',
  planetId: '2-1',
  deadline: 1000,
  observedAt: now,
  height: 500,
  powerVerified: true,
  capacity: 1500,
  load: 0,
  mine: { solvedToday: false, structId: '5-1' },
  refine: {},
  structs: [{ id: '5-1', type: 14, maxHp: 4, hp: 4, built: true }],
}
const next = {
  ...p,
  height: 501,
  observedAt: now + 3000,
  visitor: '9-1',
  load: 1200,
  mine: { solvedToday: true, structId: '5-1' },
  structs: [{ ...p.structs[0], hp: 2 }],
}

test('one credited cut is remembered once even when a Dream overlaps a daytime reading', () => {
  const marks = observe(next, p, now + 3000)
  const again = observe({ ...next, observedAt: now + 4800 }, next, now + 5000)
  const stored = mergeLife(marks, again)
  assert.equal(stored.length, 4)
  const profile = rememberDays({ '1-2': { ...blankTendency(), mine: 1 } }, stored)
  assert.deepEqual(profile['1-2'], { ...blankTendency(), mine: 1, hull: 1, visits: 1 })
  assert.equal(rememberDays({}, stored)['1-2'], undefined)
})
test('a broken observation or missing chassis cannot be counted as a loss', () => {
  for (const change of [
    { id: '1-100' },
    { planetId: '2-9' },
    { observedAt: now - 89000 },
    { powerVerified: false },
  ])
    assert.deepEqual(
      observe(next, { ...p, ...change }, now + 3000).map((m) => m.kind),
      ['mine'],
    )
  assert.deepEqual(
    observe({ ...next, structs: [] }, p, now + 3000).map((m) => m.kind),
    ['mine', 'visit', 'short'],
  )
  assert.equal(observe({ ...next, deadline: 200 }, p, now + 3000).length, 0)
  assert.equal(observe({ ...next, observedAt: now - 100 }, p, now + 3000).length, 0)
})
test('an observed repair releases that damage. Memory cannot sign orders or contain live data', () => {
  const base = observe(next, p, now + 3000)
  const healed = observe({ ...next, height: 503, observedAt: now + 6000, structs: p.structs }, next, now + 6000)
  const log = mergeLife(base, healed)
  assert.equal(rememberDays({ '1-2': blankTendency() }, log)['1-2'].hull, 0)
  const restored = readLife(
    [
      ...log.map((m) => ({ ...m, send: true, body: p })),
      null,
      0,
      { hand: '1-1' },
      { ...log[0], kind: 'launch' },
      { ...log[0], hand: '__proto__' },
    ],
    now + 6000,
  )
  assert.deepEqual(restored, log)
  const full = mergeLife(
    log,
    Array.from({ length: imprintLimit + 12 }, (_, i) => ({ ...log[0], window: i + 5000, at: now + i })),
  )
  assert.equal(full.length, imprintLimit)
  assert.equal(new Set(full.map(signature)).size, imprintLimit)
})
test('following a family line stops at a missing parent or a cycle', () => {
  const family = new Set(['1-2', '1-3', '1-4'])
  const lineage = { '1-3': { parent: '1-2' }, '1-4': { parent: '1-3' } }
  assert.deepEqual(roots('1-4', lineage, family), ['1-2', '1-3', '1-4'])
  assert.deepEqual(roots('1-4', { ...lineage, '1-2': { parent: '1-3' } }, family), ['1-2', '1-3', '1-4'])
  family.delete('1-3')
  assert.deepEqual(roots('1-4', lineage, family), ['1-4'])
})

test('a visitor’s lost unit stays outside the body. My own loss needs an identified chassis and a report', async () => {
  const { confirmedLoss } = await import('../src/lived.ts')
  const seen = { ...p, fleetLocation: p.planetId, structs: [{ ...p.structs[0], locationId: p.planetId }] }
  const event = {
    via: 'guild',
    label: 'Struct lost',
    playerId: p.id,
    structId: '5-1',
    height: 512,
    planetId: p.planetId,
    time: new Date(now + 5300).toISOString(),
  }
  const mark = confirmedLoss(event, now + 5500, [], seen)
  assert.equal(mark.kind, 'loss')
  assert.equal(confirmedLoss({ ...event, structId: '5-99' }, now + 5500, [], seen), undefined)
  assert.equal(confirmedLoss({ ...event, via: 'personal' }, now + 5500, [mark], seen), undefined)
  assert.equal(confirmedLoss(event, now + 5500, []), undefined)
  const shots = observe(next, p, now + 3000)
  assert.deepEqual(confirmedLoss(event, now + 108000, shots), mark)
  assert.equal(confirmedLoss({ ...event, playerId: '1-9' }, now + 108000, shots), undefined)
  const log = readLife([...shots, mark, { ...mark, window: 514 }], now + 109000)
  assert.equal(rememberDays({ [p.id]: blankTendency() }, log)[p.id].losses, 1)
})
