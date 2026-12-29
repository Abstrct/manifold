import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const { outputText } = ts.transpileModule(readFileSync(new URL('../src/weave.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const model = {}
compileFunction(outputText, ['exports'])(model)
const { span, empty, join, leave, coverage, rehearsal, parse, ownSight, track, perimeter } = model
const at = Date.UTC(2026, 11, 29, 4, 30)
const packet = (n, ids = [n], time = span) => ({
  field: 'dbf21625-42cd-4a17-95ad-' + String(n).padStart(12, '0'),
  sector: 11,
  planets: ids.map((id) => '2-' + id),
  expires: at + time,
})

test('Three people see twelve distinct worlds, with three seams. B’s withdrawal closes only B’s coverage.', () => {
  const view = rehearsal(at),
    before = coverage(view, at)
  assert.equal(before.distinct, 12)
  assert.equal(before.overlap, 3)
  assert.equal(before.extra, 7)
  assert.deepEqual(before.map.get('2-7'), [1, 2])
  const reduced = coverage(leave(view, view.strands[1].field), at)
  assert.equal(reduced.distinct, 9)
  assert.equal(reduced.overlap, 1)
  assert.equal(reduced.extra, 4)
  assert.deepEqual(reduced.map.get('2-7'), [2])
  assert.equal(reduced.map.has('2-6'), false)
  assert.equal(coverage(view, at + span).distinct, 0)
})

test('Identical sightings do not create an edge, triple overlap counts once, and expiry dissolves it', () => {
  let view = join(empty(), packet(1, [1, 2]), at, true)
  view = join(view, packet(2, [2]), at)
  view = join(view, packet(3, [2], 100), at)
  const together = coverage(view, at)
  assert.equal(together.distinct, 2)
  assert.equal(together.overlap, 1)
  assert.equal(together.extra, 0)
  assert.deepEqual(together.map.get('2-2'), [0, 1, 2])
  assert.equal(join(view, packet(4), at), view)
  assert.equal(coverage(view, at + 100).strands.length, 2)
  assert.equal(coverage(join(view, packet(4), at + 100), at + 100).extra, 1)
})
test('A second local offer, another sector and replayed or withdrawn fields are rejected', () => {
  const first = packet(1)
  const view = join(empty(), first, at, true)
  assert.equal(join(view, first, at), view)
  assert.equal(join(view, packet(3), at, true), view)
  assert.equal(join(view, { ...packet(3), sector: 12 }, at), view)
  const reduced = join(view, { withdraw: first.field }, at)
  assert.equal(reduced.strands.length, 0)
  assert.equal(join(reduced, first, at), reduced)
  const ahead = join(empty(), { withdraw: first.field }, at)
  assert.equal(join(ahead, first, at), ahead)
})
test('Only a fresh selected linked planet can enter a local sketch. A packet cannot carry authority or private state', () => {
  const p = { id: '1-123', planetId: '2-8', sector: 7, height: 80, observedAt: at, ore: 42 }
  const check = (diff = {}, mine = true, live = true) =>
    ownSight({ ...p, ...diff }, mine, live, at, new Date(at).toISOString(), 80)
  assert.deepEqual(check(), { sector: 7, id: '2-8' })
  assert.equal(check({}, false), undefined)
  assert.equal(check({}, true, false), undefined)
  for (const change of [{ observedAt: at - 105000 }, { height: 77 }, { sector: 0 }, { planetId: '1-57' }])
    assert.equal(check(change), undefined)
  const valid = packet(7)
  assert.deepEqual(parse(JSON.stringify(valid), at), valid)
  for (const item of [
    null,
    { ...valid, order: 'raid' },
    { ...valid, playerId: p.id },
    { ...valid, ore: 1 },
    { ...valid, mine: true },
    { ...valid, token: 'abc' },
    { ...valid, expires: at },
    { ...valid, expires: at + span + 1 },
    { ...valid, sector: 0 },
    { ...valid, field: 'invalid' },
    { ...valid, planets: [p.id] },
    packet(7, []),
    packet(7, [1, 1]),
    packet(7, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
    { withdraw: valid.field, planets: ['2-1'] },
  ]) {
    assert.equal(parse(JSON.stringify(item), at), undefined)
  }
  assert.equal(parse(' '.repeat(900) + JSON.stringify(valid), at), undefined)
})
test('Withdrawal leaves a pending local expedition visible. A later dispatch is excluded and only its own later report closes it.', () => {
  const event = { id: 'flight-7', departureHeight: 99, actor: { planetId: '2-6' }, disposition: 'departed' }
  const active = track([], [event], ['2-6'])
  assert.deepEqual(active, [{ id: event.id, status: 'Awaiting return' }])
  const clear = { ...event, disposition: 'returned', report: { height: 105, outcome: 'won' } }
  const after = track(
    active,
    [
      { ...event, id: 'flight-8' },
      { ...clear, id: 'other' },
      { ...clear, report: { height: 99, outcome: 'won' } },
    ],
    [],
  )
  assert.deepEqual(after, active)
  assert.deepEqual(track(after, [], []), active)
  assert.deepEqual(track(after, [clear], []), [{ id: event.id, status: 'Returned · won' }])
})
test('The contour omits an interior world without changing the coverage set', () => {
  const points = [
    [0, 0],
    [9, 0],
    [4, 4],
    [9, 9],
    [0, 9],
  ].map(([x, y]) => ({ x, y }))
  const edge = perimeter(points)
  assert.equal(edge.length, 4)
  assert.equal(edge.includes(points[2]), false)
  assert.equal(points.length, 5)
})
