import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync(new URL('../src/gesture.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText
const { begin, senses, turn, role, move, opposite, countFor, correct, contributed, dictionary, validSeed } =
  await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
const step = (v, kind, value) => move(v, turn(v), v.revision, { kind, value })

test('Nine starting encounters support three different departures and exchanging senses', () => {
  for (let seed = 0; seed < 9; seed++) {
    let v = begin(seed)
    const departures = new Set(),
      power = new Set(),
      fleet = new Set()
    for (let index = 0; index < 3; index++) {
      const s = senses(v)
      assert.equal(s.depart + s.fleet, s.power)
      assert.ok(s.depart >= 1 && s.depart <= 5)
      assert.equal(v.index, index)
      departures.add(s.depart)
      power.add(s.power)
      fleet.add(s.fleet)
      const first = turn(v)
      assert.equal(first, index === 1 ? 'B' : 'A')
      assert.equal(role(v, first), 'power')
      v = step(v, 'sign', s.power - 3)
      assert.equal(role(v, turn(v)), 'fleet')
      v = step(v, 'sign', s.fleet)
      v = step(v, 'pick', s.depart)
      assert.equal(contributed(v, first), undefined)
      assert.equal(correct(v), false)
      assert.equal(turn(v), first)
      v = step(v, 'pick', s.depart)
      assert.equal(correct(v), true)
      assert.deepEqual(contributed(v, first), { sense: 'power', beats: s.power, pulses: s.power - 3 })
      assert.deepEqual(contributed(v, opposite(first)), { sense: 'fleet', beats: s.fleet, pulses: s.fleet })
      if (index < 2) v = step(v, 'swap')
    }
    assert.equal(departures.size, 3)
    assert.equal(power.size, 3)
    assert.equal(fleet.size, 3)
    assert.equal(step(v, 'next'), v)
  }
})

test('A mistimed departure earns no progress. A retry clears both gestures and both guesses.', () => {
  let v = begin(3)
  v = step(step(v, 'sign', 2), 'sign', 3)
  v = step(step(v, 'pick', 5), 'pick', 5)
  assert.equal(correct(v), false)
  const retry = step(v, 'next')
  assert.equal(retry.index, 0)
  assert.deepEqual(retry.signs, { A: 0, B: 0 })
  assert.deepEqual(retry.picks, { A: 0, B: 0 })
  assert.deepEqual(senses(retry), senses(v))
  assert.equal(move(retry, 'A', 0, { kind: 'sign', value: 1 }), retry)
})

test('One gesture per seat. No text, stale or unexpected moves advance the encounter.', () => {
  const v = begin(1)
  for (const n of ['2', 0, 4, 1.5, NaN, {}, -1]) assert.equal(step(v, 'sign', n), v)
  for (const a of [
    'visit',
    {},
    null,
    { kind: 'pick', value: 2 },
    { kind: 'next' },
    { kind: 'text', value: 'hello' },
  ])
    assert.equal(move(v, 'A', 0, a), v)
  assert.equal(move(v, 'B', 0, { kind: 'sign', value: 1 }), v)
  const one = step(v, 'sign', 1)
  assert.equal(move(one, 'A', 1, { kind: 'sign', value: 2 }), one)
  assert.equal(move(one, 'B', 0, { kind: 'sign', value: 2 }), one)
  const two = step(one, 'sign', 3)
  assert.equal(step(two, 'sign', 1), two)
  for (const n of [0, 6, null]) assert.equal(step(two, 'pick', n), two)
  assert.equal(validSeed('3'), false)
  assert.equal(validSeed(9), false)
  assert.equal(validSeed(-1), false)
  assert.deepEqual([69, 489, 490, 979, 980, 13000].map(countFor), [1, 1, 2, 2, 3, 3])
})

test('Either side can halt mid-turn, independently of turn or revision. A late gesture cannot reopen the link.', () => {
  const v = step(step(step(begin(1), 'sign', 2), 'sign', 3), 'pick', 2)
  for (const who of ['A', 'B']) {
    const stopped = move(v, who, 0, { kind: 'halt' })
    assert.equal(stopped.stage, 'halt')
    assert.deepEqual(stopped.picks, { A: 0, B: 0 })
    assert.deepEqual(stopped.signs, { A: 0, B: 0 })
    assert.equal(step(stopped, 'sign', 1), stopped)
    assert.equal(move(stopped, 'A', 3, { kind: 'pick', value: 1 }), stopped)
    assert.equal(contributed(stopped, 'A'), undefined)
  }
})

test('Only a valid sense, beat and sign survive in the dictionary. A new meaning can be taught.', () => {
  const a = { sense: 'fleet', beats: 1, pulses: 2 }
  const b = { sense: 'power', beats: 5, pulses: 2 }
  const c = { sense: 'fleet', beats: 3, pulses: 2 }
  const d = { sense: 'fleet', beats: 3, pulses: 1 }
  assert.deepEqual(
    dictionary([{ ...a, playerId: 'private' }, b, { ...b, beats: 7 }, { ...a, sense: 'visitor' }, null]),
    [a, b],
  )
  assert.deepEqual(dictionary([a, b, c, d]), [b, d])
  assert.deepEqual(dictionary(null), [])
})
