import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

// Only a private in-memory journal is available. No profile or order adapter.
const source = readFileSync(new URL('../src/lineage.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
function start(store = new Map()) {
  const out = {}
  const local = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  }
  compileFunction(compiled.outputText, ['exports', 'localStorage'])(out, local)
  return out
}

test('Three generations can trace a winning disagreement to the exact pulse and both outcomes', () => {
  const { dream, answer, trace, remember, recall } = start()
  const first = dream()
  assert.equal(answer(first, 2, 'refine'), first)
  const b = ['mine', 'refine', 'refine'].reduce((branch, choice, i) => answer(branch, i, choice), first)
  assert.ok(remember(b))
  const journal = trace(recall('echo'))
  assert.deepEqual(
    journal.map((day) => day.inherited),
    ['refine', 'mine', 'refine'],
  )
  assert.deepEqual(
    journal.map((day) => day.advantage),
    [1, 1, 0],
  )
  const origin = journal.find((day) => day.changed && day.advantage > 0)
  assert.equal(origin.age, 0)
  assert.deepEqual(origin.elder.moves, ['refine', 'refine', 'refine'])
  assert.equal(origin.elder.remaining, 1)
  assert.deepEqual(origin.younger.moves, ['mine', 'mine', 'refine'])
  assert.equal(origin.younger.completed, true)
  assert.equal(journal[2].elder.completed, true)
  assert.equal(journal[2].younger.completed, true)
  assert.equal(answer(b, 0, 'mine'), b)
  assert.deepEqual(answer(b, 0, 'refine').answers, ['refine'])
  assert.equal(answer(b, 0, 'protectNothing'), b)
  assert.equal(first.answers.length, 0)
})

test('All eight paths keep one finite pulse budget and never acquire authority', () => {
  const { answer, trace, dream } = start()
  for (let path = 0; path < 8; path++) {
    const b = [0, 1, 2].reduce(
      (state, age) => answer(state, age, (path >> age) & 1 ? 'mine' : 'refine'),
      dream('mine'),
    )
    for (const day of trace(b)) {
      assert.notEqual(day.elder.moves[0], day.younger.moves[0])
      for (const alternative of [day.elder, day.younger]) {
        assert.equal(alternative.moves.length, day.night.pulses)
        assert.ok(alternative.moves.every((value) => value === 'mine' || value === 'refine'))
        assert.equal(alternative.completed, alternative.remaining === 0)
      }
    }
  }
  assert.doesNotMatch(
    compiled.outputText,
    /require\(|\bfetch\(|\.issue\(|submitOrder|permissions|campaign|reflex|conductor/,
  )
})

test('Named births inherit only a question, trace the parent’s first answer, and release only their own story', () => {
  const memory = new Map([
    ['echo.safe', 'keep this'],
    ['echo.active', 'observing'],
  ])
  const { entrust, recall, remember, ancestry, answer, forget } = start(memory)
  const ids = ['1-1', '1-2', '1-3', '1-4']
  for (let i = 1; i < ids.length; i++) {
    const question = { parent: ids[i - 1], inherited: 'refine', order: 'never save this' }
    if (i > 1) question.inherited = 'mine'
    assert.ok(entrust(question, ids[i], ids.slice(0, i)))
    assert.equal(entrust(question, ids[i], ids.slice(0, i)), false)
    assert.ok(remember(answer(recall(ids[i], ids), 0, 'mine'), ids))
  }
  const branches = ids.slice(1).map((id) => recall(id, ids))
  assert.deepEqual(ancestry(branches[2], branches), branches.slice(0, 2))
  assert.equal(recall('1-4', ['1-4']), null)
  assert.equal(entrust({ parent: '1-1', inherited: 'mine' }, '1-1', ids), false)
  assert.equal(entrust({ parent: '1-5', inherited: 'mine' }, '1-6', ids), false)
  assert.equal(remember({ ...branches[0], allowed: true }, ids), false)
  assert.doesNotMatch(JSON.stringify([...memory]), /never save this/)
  const revised = answer(branches[1], 0, 'refine')
  assert.deepEqual(ancestry(branches[2], [branches[0], revised]), [])
  assert.ok(forget('1-3', ids))
  assert.deepEqual(recall('1-4', ids), branches[2])
  assert.deepEqual(recall('1-2', ids), branches[0])
  assert.equal(recall('1-3', ids), null)
  assert.equal(memory.get('echo.safe'), 'keep this')
  assert.equal(memory.get('echo.active'), 'observing')
})

test('Blocked storage, malformed stories and cycles never grant a new premise', () => {
  const memory = new Map()
  const { recall, dream, ancestry } = start(memory)
  for (const item of [
    '{',
    '',
    null,
    42,
    { ...dream(), answers: ['mine', 'order'] },
    { ...dream(), answers: Array(4).fill('mine') },
    { ...dream(), authority: true },
    { ...dream(), child: '1-3' },
  ]) {
    memory.set('echo.lineage.v1.echo', JSON.stringify(item))
    assert.equal(recall('echo'), null)
  }
  const a = { parent: '1-2', child: '1-1', source: 'refine', inherited: 'refine', answers: ['refine'] }
  const b = { ...a, child: a.parent, parent: a.child }
  assert.deepEqual(ancestry(a, [a, b]), [b])
  const offline = start(null)
  assert.equal(offline.recall('echo'), null)
  assert.equal(offline.remember(dream()), false)
  assert.equal(offline.entrust({ parent: '1-1', inherited: 'mine' }, '1-2', ['1-1']), false)
})
