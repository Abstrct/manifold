import test from 'node:test'
import assert from 'node:assert/strict'
import { closest, caption, sense } from '../src/cadence.ts'
const now = 1000000
const possible = (id, n, seconds = 1000) => ({
  id,
  owned: false,
  fresh: true,
  phase: 'ready',
  eligible: 'refine',
  p: {
    id,
    planetId: '2-1',
    deadline: 1000 + seconds,
    observedAt: now - 1000,
    powerVerified: true,
    visitor: '',
    ore: 1,
    refine: { progress: 6 - n, required: 6, solvedToday: false },
  },
})
const low = possible('1-1', 4),
  near = possible('1-2', 2),
  closestDeadline = possible('1-3', 2, 700)
const forecast = (p) => ({
  first: 5 - p.refine.progress,
  refinery: true,
  daily: true,
  turns: Array.from({ length: 6 }, () => ({ marks: { refine: '1' } })),
})
test('first turn uses a stocked, current and eligible refinery and leaves existing limits alone', () => {
  const rows = [low, near, closestDeadline]
  const old = structuredClone(rows)
  assert.equal(closest(rows, forecast, now)?.id, closestDeadline.id)
  assert.deepEqual(rows, old)
  for (const change of [{ fresh: false }, { phase: 'held' }, { owned: true }, { eligible: 'mine' }])
    assert.equal(closest([{ ...near, ...change }], forecast, now), undefined)
  for (const change of [
    { id: low.id },
    { powerVerified: false },
    { visitor: '9-9' },
    { ore: 0 },
    { deadline: 999 },
    { observedAt: now - 76000 },
    { refine: { solvedToday: true } },
  ]) {
    assert.equal(closest([{ ...near, p: { ...near.p, ...change } }], forecast, now), undefined)
  }
  assert.equal(
    closest(rows, () => undefined, now),
    undefined,
  )
  assert.equal(
    closest(rows, () => ({ ...forecast(low.p), first: -1 }), now),
    undefined,
  )
})
test('a relay names a verified step, then a turn. Silent, occupied and held readings stay distinct', () => {
  const hands = [
    { id: '1-1', name: 'Tern', body: {} },
    { id: '1-2', name: 'Morrow', body: {} },
  ]
  const grant = { from: '1-1', to: '1-2', credit: 'mine', next: 'refine' }
  assert.equal(caption(grant, hands), 'Tern earned a cut. Morrow took a turn to refine.')
  assert.equal(caption(grant, hands.slice(0, 1)), undefined)
  assert.equal(caption({ ...grant, from: '1-2' }, hands), undefined)
  assert.equal(sense({}, low), 'missing')
  assert.equal(sense({ ...hands[0], status: 'visitor' }, low), 'strained')
  assert.equal(sense(hands[1], { phase: 'refine', owned: true }), 'refine')
  assert.equal(sense(hands[1], { phase: 'held' }), 'quiet')
})
