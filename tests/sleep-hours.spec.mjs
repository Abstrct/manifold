import assert from 'node:assert/strict'
import { test } from 'node:test'
import { firstSleep, overhang } from '../src/sleep-hours.ts'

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
