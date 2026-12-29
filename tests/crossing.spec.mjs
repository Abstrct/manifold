import test from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
function model(name, imports = {}) {
  const { outputText } = ts.transpileModule(
    readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  )
  const exports = {}
  compileFunction(outputText, ['exports', 'require'])(exports, (key) => imports[key])
  return exports
}
const game = model('crossing')
const chair = model('chair', { './crossing': game, './instinct': model('instinct') })
function finish(seed, keep, slow = false, tip = false) {
  const r = game.begin(seed, slow, false, tip)
  for (let i = 0; i < 53 && r.phase !== 'over'; i++) game.advance(r, r.span, keep(game.gate(r), r))
  assert.equal(r.phase, 'over')
  return game.passage(r, 24)
}
test('Crossing waits for both tutorial gestures before there is anything to lose', () => {
  const r = game.begin(1)
  game.advance(r, r.span, false)
  for (let i = 0; i < 8; i++) game.advance(r, r.span, false)
  assert.equal(r.marks.length, 0)
  game.advance(r, 0.01, true)
  game.advance(r, r.span, true)
  game.advance(r, 999, true)
  assert.equal(r.hands, 33)
  assert.deepEqual(r.marks, ['caught'])
  game.advance(r, 0.01, false)
  assert.deepEqual(r.marks, ['caught', 'sheltered'])
})
test('All four fates stay reachable and replayable through slow time and early storm warnings', () => {
  for (let seed = 1; seed < 160; seed++) {
    for (const [action, ending] of [
      [(k) => k !== 'storm', 'together'],
      [(k) => k === 'spark', 'alone'],
      [() => false, 'faded'],
      [() => true, 'lost'],
    ]) {
      const v = finish(seed, action)
      assert.equal(v.ending, ending)
      if (ending === 'together') assert.equal(v.hands, 17)
      assert.deepEqual(game.recall(v), v)
      assert.deepEqual(finish(seed, action, true, true), v)
      assert.equal(game.recall({ ...v, hands: v.hands + 1 }), undefined)
      assert.equal(game.recall({ ...v, marks: [...v.marks, 'sealed'] }), undefined)
    }
  }
})
test('Six sparks suffice, a spark restores one torn hand, 0.7 seconds of warning changes no outcome', () => {
  let injured = false
  const result = finish(745, (k, r) => {
    if (r.phase === 'approach' && k === 'storm' && !injured) {
      injured = true
      return true
    }
    return k === 'spark' && r.sparks < 6
  })
  assert.equal(result.sparks, 6)
  assert.equal(result.hands, 29)
  assert.equal(result.ending, 'alone')
  const times = [true, false].map((early) => {
    const r = game.begin(5, false, false, early)
    for (let i = 0; i < 3; i++) game.advance(r, r.span, true)
    return r.span
  })
  assert.ok(Math.abs(times[0] - times[1] - 0.7) < 0.00001)
})
test('A hearing accepts exactly three distinct selected acts and only my completed work as order evidence', () => {
  const e = {
    id: 'own-1-1-100',
    playerId: '1-1',
    label: 'Order · Complete',
    detail: 'Mining',
    time: '2026-12-10',
  }
  const flight = finish(5, (k) => k !== 'storm')
  const source = chair.evidence(
    flight,
    ['1-1'],
    [e, e, { ...e, id: 'own-1-1-45', label: 'Order · Interrupted' }, { ...e, id: 'own-1-2-5', playerId: '1-2' }],
  )
  assert.equal(source.length, 16)
  assert.equal(source.at(-1).title, 'Mining')
  const v = { acts: source.slice(0, 3), reject: 2, rule: 'stores', time: 21 }
  assert.deepEqual(chair.recallStory(v), v)
  for (const patch of [
    { acts: [source[0]] },
    { acts: Array(3).fill(source[0]) },
    { reject: 3 },
    { rule: 'ordinary' },
  ])
    assert.equal(chair.recallStory({ ...v, ...patch }), undefined)
  const same = Array.from({ length: 33 }, () => ({
    ore: 1,
    refine: { online: true, solvedToday: false, progress: 5, required: 6 },
  }))
  assert.deepEqual(chair.testimony(same, 'ordinary', 'ordinary', 'pair'), { seen: 33, more: 33, less: 0 })
  assert.deepEqual(chair.testimony(same, 'stores', 'pair', 'running'), { seen: 33, more: 0, less: 0 })
})
