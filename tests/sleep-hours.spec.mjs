import assert from 'node:assert/strict'
import { test } from 'node:test'
import { firstSleep, overhang, windowEdge } from '../src/sleep-hours.ts'

const now = 1_798_578_600_000,
  hour = 3600000,
  deadline = (now + 4 * hour) / 1000
const p = {
  planetId: '2-1',
  observedAt: now,
  fleetStatus: 'onStation',
  fleetLocation: '2-1',
  deadline,
  powerVerified: true,
  inventoryVerified: true,
  structs: [],
  ore: 0,
  planetOre: 5,
  mine: { solvedToday: true },
  refine: { solvedToday: false },
}
const rig = { type: 14, locationId: p.planetId, built: true, hp: 3 }
const peek = (mods = {}, duration = hour) => firstSleep({ ...p, ...mods }, now + duration, now)
test('A first watch names a missing rig, honors a waiting frame and compares the real opening with my chosen wake', () => {
  assert.match(peek(), /no rig/)
  assert.match(peek({ planetId: '' }), /world/)
  assert.equal(peek({ structs: [{ ...rig, built: false }] }), undefined)
  assert.match(peek({ structs: [rig] }), /ends before/)
  assert.match(peek({ structs: [rig] }, 8 * hour), /check for another/)
  assert.match(peek({ structs: [rig], planetOre: 0, ore: 1 }), /refinery/)
  assert.equal(peek({ structs: [rig, { ...rig, type: 15 }], ore: 1 }), undefined)
  assert.equal(peek({ structs: [rig], mine: { solvedToday: false } }), undefined)
  for (const patch of [
    { powerVerified: false },
    { visitor: '9-1' },
    { observedAt: now - 110000 },
    { deadline: now / 1000 },
    { fleetStatus: 'away' },
  ])
    assert.equal(peek(patch), undefined)
})
test('A listening night cannot lend its time to a shorter work watch', () => {
  const message = overhang(true, now + hour, now)
  assert.match(message, /work watch runs until/)
  assert.match(message, /does not extend/)
  for (const [on, end] of [
    [false, now + hour],
    [true, undefined],
    [true, now - 1],
  ])
    assert.doesNotMatch(overhang(on, end, now), /runs until/)
})

const roster = [
  { slot: 12, playerId: '1-1', live: true },
  { slot: 7, playerId: '1-2', live: true },
  { slot: 4, playerId: '1-3', live: true },
]
const middle = Date.UTC(2026, 11, 29, 22, 25, 23)
const ready = (n, changes = {}, at = middle) => ({
  ...p,
  id: '1-' + n,
  deadline: Date.UTC(2026, 11, 30) / 1000,
  observedAt: at,
  windowSeconds: 86400,
  structs: [rig, { ...rig, type: 15 }],
  ...changes,
})
test('the next turn counts distinct credited hands with ore in the right place and only in this rotation', () => {
  const bodies = { '1-1': ready(1, { ore: 1, refine: { solvedToday: true } }), '1-2': ready(2), '1-3': ready(3) }
  const out = windowEdge(roster, [7, 12], bodies, middle, 60)
  assert.equal(out.total, 2)
  assert.deepEqual(out.mine, [12, 7])
  assert.deepEqual(out.refine, [12])
  assert.equal(out.opening, Date.UTC(2026, 11, 30))
  assert.equal(out.toEdge, 5677000)
  assert.equal(out.fit, 155)
  assert.equal(out.after, -2077000)
  const fit = windowEdge(roster, [7, 12], bodies, middle, out.fit)
  assert.equal(fit.after, hour + 23000)
  assert.equal(windowEdge(roster, [4], bodies, middle, 60), undefined)
  assert.equal(windowEdge(roster, [1, 12], bodies, middle, 60), undefined)
  assert.equal(windowEdge(roster, [7, 7], bodies, middle, 60), undefined)
  const rest = windowEdge(
    roster,
    [7, 4],
    { ...bodies, '1-2': ready(2, { planetOre: 0, ore: 1, refine: { solvedToday: true } }) },
    middle,
    60,
  )
  assert.deepEqual(rest.mine, [4])
  assert.deepEqual(rest.refine, [7])
})
test('partial, future and stale readings or an implausible clock cannot offer a longer Dream', () => {
  const read = (patch = {}, at = middle) => windowEdge(roster, [7, 12], { '1-1': ready(1, patch, at) }, at, 15)
  for (const patch of [
    { id: '1-2' },
    { observedAt: middle + 1 },
    { observedAt: middle - 105000 },
    { inventoryVerified: false },
    { mine: { solvedToday: false } },
    { mine: { solvedToday: 1 } },
    { planetOre: 0, ore: 3 },
    { structs: [{ ...rig, built: false }] },
    { structs: [{ ...rig, hp: 0 }] },
    { structs: [{ ...rig, locationId: '2-9' }] },
    { deadline: 1 },
    { windowSeconds: 90000 },
    { windowSeconds: Infinity },
    { windowSeconds: Infinity, deadline: Infinity },
  ])
    assert.equal(read(patch), undefined, JSON.stringify(patch))
  const midnight = Date.UTC(2026, 11, 30)
  assert.equal(read({}, midnight), undefined)
  assert.equal(read({}, midnight - 11 * hour).fit, 720)
  assert.equal(read({}, midnight - 11 * hour - 1).fit, undefined)
  assert.equal(read({}, midnight - 60000).fit, 61)
  assert.equal(read({}, midnight - 900000).after, 0)
})
