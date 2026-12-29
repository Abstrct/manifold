import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('../src/reach-expect.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const api = {}
compileFunction(outputText, ['exports'])(api)
const { Watch } = api
const time = (seconds) => 1200000 + seconds * 1000
const away = { fleetStatus: 'away', fleetLocation: '2-99' }
const arrival = { id: '1-1', kind: 'arrival', detail: 'My fleet is home.', priority: 57 }
const mining = { id: '1-1', kind: 'work', tone: 'mine', detail: 'Extracting ore', priority: 38 }
const mine = { name: 'Extracting ore' }
const refine = { name: 'Refining ore' }
function place(n, seconds, patch = {}) {
  const id = '1-' + n
  const player = {
    id,
    height: 1000 + seconds,
    observedAt: time(seconds),
    deadline: 86400,
    fleetId: '9-' + n,
    fleetStatus: 'onStation',
    fleetLocation: '2-' + n,
    planetId: '2-' + n,
    ore: 1,
    planetOre: 3,
    mine: { structId: '5-' + n, required: 3, progress: 2, solvedToday: false },
    refine: { structId: '5-' + (n + 100), required: 6, progress: 1, solvedToday: false },
    ...patch,
  }
  return { id, slot: n - 1, name: 'Hand ' + n, live: true, player }
}
const sample = (watch, second, patch = {}, now = second) =>
  watch.observe([place(1, second, patch)], {}, time(now)).map((e) => e.kind)

// Two complete 30-second trips and the start of a third.
function flying() {
  const watch = new Watch()
  for (const t of [0, 1, 31, 32, 62, 63]) {
    assert.deepEqual(sample(watch, t, [1, 32, 63].includes(t) ? away : {}), [])
    if (t === 31 || t === 62) assert.equal(watch.foreground(arrival, true), true)
  }
  return watch
}

test('initial observations, reconnects and old records cannot announce a credit or a handoff', () => {
  const w = new Watch()
  const first = place(1, 0)
  first.player.mine.solvedToday = true
  assert.deepEqual(w.observe([first], { '1-1': mine }, time(0)), [])
  assert.deepEqual(w.observe([first, place(2, 1)], { '1-2': mine }, time(1)), [])
  assert.deepEqual(w.observe([], {}, time(2)), [])
  assert.deepEqual(w.observe([first, place(2, 3)], { '1-1': mine }, time(3)), [])
  assert.deepEqual(w.history, [])
})

test('two measured journeys teach a routine return. A fresh reading alone can establish lateness', () => {
  const familiar = flying()
  assert.deepEqual(sample(familiar, 93), [])
  assert.equal(familiar.foreground({ ...arrival, priority: 98 }, true), true)
  assert.equal(familiar.foreground({ ...arrival, detail: 'I reached a new world.' }, true), true)
  assert.equal(familiar.foreground(arrival, true), false)
  assert.equal(familiar.foreground(arrival, true), true)
  assert.equal(familiar.settled, 1)
  const late = flying()
  assert.deepEqual(sample(late, 63, away, 104), [])
  assert.deepEqual(sample(late, 104, away), ['late'])
  assert.deepEqual(sample(late, 108, away), [])
  assert.deepEqual(sample(late, 110), ['recovery'])
  assert.equal(late.foreground(arrival, true), true)
  assert.deepEqual(
    late.history.map((e) => e.kind),
    ['recovery', 'late'],
  )
  assert.match(late.history[1].detail, /30 s/)
  const early = flying()
  assert.deepEqual(sample(early, 78), ['surprise'])
  assert.equal(early.foreground(arrival, true), true)
})

test('no missed signal, absent body, changed course or replaced fleet can generate a late warning', () => {
  for (const gap of [
    (w) => w.observe([], {}, time(64)),
    (w) => w.observe([{ ...place(1, 64, away), live: false }], {}, time(64)),
    (w) => sample(w, 64, { ...away, id: '1-9' }),
    (w) => sample(w, 64, { ...away, fleetId: '9-8' }),
    (w) => sample(w, 64, { ...away, planetId: '2-8' }),
    (w) => sample(w, 64, { ...away, fleetLocation: '2-6' }),
    (w) => sample(w, 64, { ...away, observedAt: undefined }),
  ]) {
    const watch = flying()
    assert.deepEqual(gap(watch), [])
    assert.deepEqual(sample(watch, 110, away), [], String(gap))
    assert.deepEqual(sample(watch, 115), [])
    assert.equal(watch.foreground(arrival, true), true)
  }
  assert.deepEqual(sample(flying(), 168, away), [])
  assert.deepEqual(sample(flying(), 104, away, 209), [])
  assert.deepEqual(sample(flying(), 104, away, 103), [])
  assert.deepEqual(sample(flying(), 104, { ...away, height: 900 }), [])
  assert.deepEqual(sample(flying(), 104, { ...away, height: 1063 }), [])
})

test('a final cut needs the same rig, a new credit and exactly one ore moved from vein to store', () => {
  const { mine, refine } = place(1, 0).player
  const cut = { mine: { ...mine, progress: 0, solvedToday: true }, ore: 2, planetOre: 2 }
  function observe(change) {
    const w = new Watch()
    sample(w, 0)
    const patch = { ...cut, ...change }
    const kinds = sample(w, 1, patch)
    assert.deepEqual(sample(w, 2, patch), [])
    return kinds
  }
  assert.deepEqual(observe({}), ['payout'])
  for (const inventory of [{ ore: 1 }, { ore: 3 }, { planetOre: 3 }, { planetOre: 0 }])
    assert.deepEqual(observe(inventory), ['credit'])
  for (const change of [
    { mine },
    { deadline: 86401 },
    { height: 1000 },
    { mine: { ...cut.mine, structId: '5-99' } },
    { mine: { ...cut.mine, required: 4 } },
    { mine: { ...cut.mine, progress: 1 } },
    { mine: { ...mine, progress: 3 } },
    { mine: { ...cut.mine, solvedToday: false } },
  ])
    assert.deepEqual(observe(change), [])
  assert.deepEqual(observe({ mine, refine: { ...refine, progress: 2, solvedToday: true } }), ['credit'])
  const w = new Watch()
  sample(w, 0, { mine: { ...mine, progress: 0 } })
  assert.deepEqual(sample(w, 1, { ...cut, mine: { ...mine, progress: 1, solvedToday: true } }), ['credit'])
})

test('handoffs follow matching local work across continuous hands once, including simultaneous releases', () => {
  const places = Array.from({ length: 32 }, (_, i) => place(i + 1, 0))
  const w = new Watch()
  assert.deepEqual(w.observe(places, { '1-1': mine, '1-2': refine }, time(0)), [])
  const movement = w.observe(places, { '1-31': refine, '1-32': mine }, time(1))
  assert.deepEqual(
    movement.map((e) => [e.kind, e.slot]),
    [
      ['handoff', 30],
      ['handoff', 31],
    ],
  )
  assert.match(movement[0].detail, /Hand 2 released/)
  assert.match(movement[1].detail, /Hand 1 released/)
  assert.deepEqual(w.observe(places, { '1-31': refine, '1-32': mine }, time(2)), [])
  w.observe(places, {}, time(3))
  assert.deepEqual(w.observe(places, { '1-8': mine }, time(12)), [])
  assert.deepEqual(w.observe(places, { '1-7': refine }, time(13)), [])
  assert.deepEqual(w.observe(places, { '1-6': mine }, time(14)), [
    {
      id: '1-6',
      name: 'Hand 6',
      slot: 5,
      kind: 'handoff',
      detail: 'Extracting ore after Hand 8 released a turn.',
    },
  ])
  const lost = places.map((x) => (x.slot === 5 ? { ...x, live: false } : x))
  assert.deepEqual(w.observe(lost, { '1-2': mine }, time(15)), [])
})

test('only exact learned routines recede. Urgent and uncertain cues always pass, and forgetting is local', () => {
  const w = new Watch()
  const places = [place(1, 0), place(2, 0)]
  w.observe(places, {}, time(0))
  const other = { ...mining, id: '1-2' }
  const departure = { ...arrival, kind: 'fleet', detail: 'My fleet has departed.', priority: 53 }
  for (const cue of [mining, other, departure]) {
    assert.deepEqual(
      [1, 2, 3].map(() => w.foreground(cue, true)),
      [true, true, false],
    )
    assert.equal(w.foreground(cue, false), true)
    assert.equal(w.foreground({ ...cue, priority: 70 }, true), true)
  }
  for (const cue of [
    { ...mining, tone: 'stalled' },
    { ...mining, detail: 'Extracting ore. Awaiting a response.' },
    { ...mining, detail: 'Order interrupted.' },
    { ...departure, tone: 'stalled' },
    { ...departure, detail: 'My fleet changed course.' },
    ...['visitor', 'damage', 'power', 'charge', 'lost', 'linked', 'raidLost', 'stalled'].map((kind) => ({
      ...mining,
      kind,
    })),
  ])
    for (let i = 0; i < 4; i++) assert.equal(w.foreground(cue, true), true)
  assert.equal(w.settled, 3)
  w.observe(places.slice(1), {}, time(1))
  w.observe(places, {}, time(2))
  assert.equal(w.foreground(mining, true), true)
  assert.equal(w.foreground(other, true), false)
  w.reset()
  assert.equal(w.settled, 0)
  assert.equal(w.foreground(other, true), true)
})

test('history stays bounded when 32 hands receive a step in the same reading', () => {
  const w = new Watch()
  const places = Array.from({ length: 32 }, (_, i) => place(i + 1, 0))
  w.observe(places, {}, time(0))
  const next = places.map(({ slot, player }) =>
    place(slot + 1, 1, { mine: { ...player.mine, solvedToday: true, progress: 0 } }),
  )
  const events = w.observe(next, {}, time(1))
  assert.equal(events.length, 32)
  assert.equal(w.history.length, 12)
  assert.equal(
    events.every((e) => e.kind === 'credit'),
    true,
  )
  w.reset()
  assert.deepEqual(w.history, [])
  assert.deepEqual(w.observe(next, {}, time(2)), [])
})
