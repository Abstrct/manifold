import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  blankTendency,
  calling,
  chooseDrive,
  embody,
  feel,
  hunger,
  initialWill,
  mainDrive,
  motives,
  openingBounds,
  rememberWill,
  restoreWill,
  tendencies,
} from '../src/will.ts'

const p = {
  id: '1-2',
  name: 'Lake',
  planetId: '2-9',
  ore: 0,
  planetOre: 2,
  load: 550,
  capacity: 1700,
  alpha: 0.15,
  structs: [],
  mine: { structId: '5-8', online: true },
  refine: {},
  deadline: 123,
}
const hand = feel('1-2', 7, p, undefined, 150, false)
const open = restoreWill(null)
const lost = feel('1-3', 3, p, undefined, 0, false)
const self = (dominant) => ({ ...open, weights: chooseDrive(open.weights, dominant) })

test('desires become a bounded watch, never a persistent grant', () => {
  for (const d of motives) {
    const forecast = embody(self(d), [hand], {}, openingBounds)
    assert.equal(forecast.drive, d)
    assert.equal(forecast.observeOnly, d === 'Silence')
    assert.equal(forecast.plan.patrols, 0)
    assert.equal(forecast.plan.frames, 0)
    assert.equal(forecast.plan.first, d === 'Multiply' ? 'refine' : d === 'Consume' ? 'mine' : 'nearest')
    assert.ok(forecast.plan.reserve >= openingBounds.reserve)
    assert.ok(forecast.plan.workers <= openingBounds.workers)
    assert.ok(forecast.plan.risk <= openingBounds.risk)
    assert.equal(forecast.curious, d === 'Understand')
  }
  assert.equal(mainDrive(Object.fromEntries(motives.map((k) => [k, 0]))), 'Silence')
  const bounds = { ...openingBounds, workers: 4, frames: 7, patrols: 2 }
  const profile = self('Dominate')
  assert.equal(embody(profile, [hand], {}, bounds).plan.patrols, 2)
  for (const purpose of ['sanctuary', 'kinship', 'wonder']) {
    const { plan } = embody({ ...profile, purpose }, [hand], {}, bounds)
    assert.equal(plan.patrols, 0)
    if (purpose === 'wonder') assert.equal(plan.workers, 1)
    else assert.ok(plan.reserve >= 500)
  }
  assert.equal(embody({ ...profile, purpose: 'garden' }, [hand], {}, bounds).plan.frames, 0)
  const stash = restoreWill({ ...profile, bounds, watch: true, permit: true, active: true })
  assert.deepEqual(stash, profile)
})

test('the mind remembers its changes, caps old choices and rejects deformed inheritances', () => {
  const memory = rememberWill(open, self('Endure'), 2, 10000)
  const twice = rememberWill(memory, self('Multiply'), 2, 11000)
  assert.equal(twice.moments.length, 1)
  assert.equal(twice.moments[0].weights.Multiply, 100)
  const vow = rememberWill(twice, { ...twice, purpose: 'garden' }, 3, 11100)
  assert.equal(vow.moments.length, 2)
  const clean = restoreWill({
    ...vow,
    roles: { invalid: 'mine', '1-2': 'lead', '1-3': 'guard' },
    ancestry: { '1-3': { parent: '1-3', born: 20, inherited: 'hunt' } },
    weights: { ...initialWill, Consume: 101 },
    moments: Array(500).fill(vow.moments[0]),
  })
  assert.deepEqual(clean.roles, { '1-3': 'guard' })
  assert.deepEqual(clean.ancestry, {})
  assert.deepEqual(clean.weights, initialWill)
  assert.equal(clean.moments.length, 48)
  assert.equal(rememberWill(open, self('Consume'), 0).moments.length, 0)
})

test('sensation distinguishes an unknown body, a live one and a power claim', () => {
  assert.equal(lost.status, 'missing')
  assert.equal(hand.free, 1000)
  const mystery = feel(p.id, 1, { ...p, powerVerified: false }, undefined, 0, false)
  assert.equal(mystery.free, undefined)
  assert.equal(mystery.status, 'strained')
  assert.deepEqual(hunger([hand, lost, mystery]), {
    free: 1000,
    load: 550,
    known: 1,
    total: 2,
    stressed: 0,
    working: 0,
    visitors: 0,
    stored: 0,
    alpha: 0.3,
    due: 2,
    mined: 0,
    refined: 0,
  })
})

test('only confirmed, personal outcomes and distinct nights shape a specialty', () => {
  const n = {
    started: 1,
    ended: 3,
    hands: [{ playerId: p.id, totals: { mine: 2, refine: 1, visits: 0, damage: 0, gaps: 1 } }],
  }
  const raid = {
    actor: p,
    id: 'won',
    disposition: 'returned',
    destination: '2-8',
    report: { outcome: 'won', ore: 4 },
  }
  const t = tendencies(
    [p.id],
    [n, n, { ...n, public: true, started: 2 }, { ...n, ended: 0, started: 3 }],
    [
      raid,
      raid,
      { ...raid, id: 'unknown', disposition: 'unknown' },
      { ...raid, id: 'scan', destination: undefined },
    ],
    [{ playerId: p.id, label: 'Struct lost', via: 'local' }],
  )[p.id]
  assert.deepEqual(t, { ...blankTendency(), mine: 2, refine: 1, returning: 1, ore: 4, gaps: 1 })
  assert.equal(calling(hand, t, self('Dominate').weights).role, 'hunt')
  assert.equal(calling(hand, { ...t, losses: 1 }, self('Dominate').weights).role, 'guard')
  const threatened = feel(p.id, 7, { ...p, visitor: '1-4' }, undefined, 0, false)
  const { plan } = embody({ ...open, roles: { [p.id]: 'hunt' } }, [threatened], {}, openingBounds, [
    '1-100',
    p.id,
  ])
  assert.equal(plan.roles[p.id], 'guard')
  assert.deepEqual(plan.prefer, [p.id])
})

test('full silence wins ties and a large family projects only its first 128 seats', () => {
  const weights = { ...initialWill, Silence: 100, Consume: 100, Dominate: 100 }
  const many = Array.from({ length: 200 }, (_, i) => ({ ...hand, id: '1-' + (i + 1), slot: i }))
  const { plan, observeOnly } = embody(
    { ...open, weights },
    many,
    {},
    openingBounds,
    many.map((h) => h.id),
  )
  assert.equal(observeOnly, true)
  assert.equal(plan.patrols, 0)
  assert.equal(Object.keys(plan.roles).length, 128)
  assert.equal(plan.prefer.length, 128)
  assert.equal(plan.prefer.at(-1), '1-128')
})
