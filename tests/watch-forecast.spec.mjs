import { test } from 'node:test'
import assert from 'node:assert/strict'
import { firstDuty, forecast } from '../src/watch-forecast.ts'
const now = Date.UTC(2026, 11, 29, 17, 20)
const bounds = {
  minutes: 30,
  workers: 2,
  frames: 0,
  rest: true,
  patrols: 1,
  reserve: 575,
  learn: true,
  risk: 39,
  minOre: 2,
}
const body = {
  id: '1-1',
  observedAt: now - 1000,
  planetId: '2-9',
  fleetLocation: '2-9',
  fleetStatus: 'onStation',
  powerVerified: true,
  ore: 0,
  planetOre: 5,
  structs: [],
  mine: { online: false, solvedToday: false },
  refine: { online: false },
  deadline: now / 1000 + 12000,
}
const fresh = {
  p: body,
  id: body.id,
  fresh: true,
  phase: 'ready',
  care: { kind: 'frame', key: 'mine' },
  margin: 550,
}
test('A first duty prepares one extractor while honoring the full reserve and leaving other bounds untouched', () => {
  const result = firstDuty([fresh], bounds, now)
  assert.deepEqual(result.bounds, { ...bounds, minutes: 90, workers: 1, frames: 1, patrols: 0, rest: false })
  assert.equal(bounds.frames, 0)
  assert.match(result.detail, /one extractor/)
  assert.equal(firstDuty([fresh], result.bounds, now), undefined)
  assert.equal(firstDuty([fresh, fresh], bounds, now), undefined)
  assert.equal(firstDuty([{ ...fresh, margin: 499 }], bounds, now), undefined)
  assert.equal(firstDuty([{ ...fresh, care: { kind: 'frame', key: 'refine' } }], bounds, now), undefined)
  const running = { ...fresh, care: undefined, eligible: 'mine' }
  assert.equal(firstDuty([running], bounds, now).bounds.frames, 0)
  const frame = {
    ...fresh,
    phase: 'quiet',
    care: undefined,
    assemblyReady: true,
    p: { ...body, mine: { structId: '5-4' }, structs: [] },
  }
  assert.equal(firstDuty([frame], bounds, now), undefined)
  frame.p.structs.push({ id: '5-4', locationId: '2-9', type: 14, built: false })
  assert.match(firstDuty([frame], bounds, now).detail, /Finish assembly/)
})
test('An interrupted, untrusted or occupied turn never represents an opening', () => {
  for (const p of [
    { observedAt: now - 75000 },
    { observedAt: now + 1 },
    { visitor: '9-888' },
    { powerVerified: false },
    { id: '1-8' },
    { deadline: now / 1000 },
    { fleetLocation: '2-88' },
    { fleetStatus: 'away' },
  ]) {
    const rows = [{ ...fresh, p: { ...body, ...p } }]
    assert.equal(firstDuty(rows, bounds, now), undefined)
    assert.equal(forecast(rows, bounds, now).possible, 0)
  }
  for (const patch of [{ fresh: false }, { phase: 'held' }, { phase: 'external' }, { owned: true }]) {
    const rows = [{ ...fresh, ...patch }]
    assert.equal(firstDuty(rows, bounds, now), undefined)
    assert.equal(forecast(rows, bounds, now).possible, 0)
  }
})
test('The horizon distinguishes steps, a booked draw, a new frame and a future opening', () => {
  const frame = forecast([fresh], bounds, now)
  assert.equal(frame.end, '17:50 UTC')
  assert.match(frame.opening, /form one extractor/)
  const credit = {
    ...fresh,
    phase: 'quiet',
    care: undefined,
    p: { ...body, mine: { solvedToday: true, structId: '5-5' } },
  }
  assert.match(forecast([credit], bounds, now).timing, /beyond this watch/)
  const cut = {
    ...credit,
    phase: 'ready',
    eligible: 'mine',
    p: { ...body, deadline: now / 1000 + 300, mine: { online: true, solvedToday: false, structId: '5-5' } },
  }
  const ready = forecast([cut], bounds, now)
  assert.match(ready.opening, /power booked/)
  assert.match(ready.timing, /17:25 UTC/)
  assert.doesNotMatch(ready.opening, /earned|ore stored|paid/)
})
