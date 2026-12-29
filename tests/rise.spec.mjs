import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bringToLight, inDaylight, gatherMorning } from '../src/rise.ts'

function hand(slot, changes = {}, evidence = {}, state = 'rest') {
  return {
    name: 'Echo ' + slot,
    slot,
    playerId: '1-' + (slot + 1),
    live: state !== 'lost',
    load: 25,
    capacity: 1500,
    state,
    evidence: { powerKnown: true, losses: 0, ...evidence },
    totals: { mine: 0, refine: 0, builds: 0, visits: 0, interruptions: 0, damage: 0, gaps: 0, ...changes },
  }
}
const night = {
  started: 1,
  ended: 1000,
  working: true,
  discarded: 8,
  moments: [],
  hands: [
    hand(0, { mine: 1, refine: 1, visits: 2 }, { waiting: 'refine' }),
    hand(1, { gaps: 1, interruptions: 1 }, { waiting: 'mine' }, 'lost'),
    hand(2, { damage: 3 }, { losses: 1 }, 'ready'),
    hand(3, { builds: 1 }, {}, 'mine'),
    { ...hand(4, {}, {}), evidence: undefined },
  ],
}
test('A body can carry a scar, a step and a waiting rig into the same morning without counting starts as cuts', () => {
  const [earned, reached, hungry, all] = gatherMorning(night)
  const places = (w) => w.traces.map((t) => t.hand.slot)
  assert.deepEqual(places(earned), [0, 3])
  assert.equal(earned.words, '1 cut · 1 refining step · 1 assembly')
  assert.deepEqual(places(reached), [0, 1, 2])
  assert.equal(reached.words, '2 visits · 3 hull lost · 1 gap · 1 Struct lost · 1 interruption')
  assert.deepEqual(places(hungry), [0, 3])
  assert.equal(hungry.words, '1 working · 1 ready at the last reading.')
  assert.deepEqual(places(all), [0, 2, 3, 4])
  assert.doesNotMatch(all.traces.at(-1).words, /drawn/)
  assert.equal(all.words, '4 of 5 in reach at the end · 1 missing.')
  assert.equal(gatherMorning({ ...night, working: false })[2].traces.length, 1)
  assert.deepEqual(gatherMorning({ ...night, ended: undefined }), [])
})
test('A held name returns once by identity after reordering, never by an old position or to another family', () => {
  const h = gatherMorning(night)[1].traces[1]
  const roots = ['1-1', '1-2', '1-3']
  const start = () => bringToLight(roots, h, 1000)
  const recall = (when = 1001) => inDaylight([...roots].reverse(), ['1-2', '1-3'], when)
  start()
  assert.deepEqual(recall(), { id: '1-2', sense: 'touch' })
  assert.equal(recall(), undefined)
  for (const expiry of [999, 17000]) {
    start()
    assert.equal(recall(expiry), undefined)
  }
  start()
  assert.equal(inDaylight(['1-2'], ['1-2'], 1001), undefined)
  assert.equal(recall(), undefined)
  start()
  assert.equal(inDaylight(roots, ['1-1'], 1001), undefined)
  start()
  bringToLight(roots, undefined)
  assert.equal(recall(), undefined)
})
test('Only fresh work and evidence occupy a layer even at 128 bearings', () => {
  const all = Array.from({ length: 128 }, (_, i) => hand(i, { starts: 3 }, {}, 'ready'))
  const [a, b, c, d] = gatherMorning({ ...night, hands: all })
  assert.equal(a.traces.length + b.traces.length + c.traces.length, 0)
  assert.equal(d.traces.length, 128)
})
