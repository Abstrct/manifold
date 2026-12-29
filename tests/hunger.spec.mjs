import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const source = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
const sample = JSON.parse(source('first-duty.json'))
const module = ts.transpileModule(source('hunger-model.ts'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, esModuleInterop: false, module: ts.ModuleKind.CommonJS },
}).outputText
const play = (changes) => {
  const out = {}
  compileFunction(module, ['exports', 'require'])(out, (k) => {
    assert.equal(k, './first-duty.json')
    return { default: { ...sample, changes } }
  })
  return out
}
test('Vela has a place before she works. A booking, work and a credit are separate sensations', () => {
  const { pointInDuty, dutyAt, credited } = play(sample.changes)
  assert.equal(sample.prior.length, 33)
  const start = dutyAt(0)
  const booked = dutyAt(pointInDuty(3.84))
  const cutting = dutyAt(pointInDuty(7.68))
  const end = dutyAt(pointInDuty(23))
  assert.equal(start.watts, 15050)
  assert.equal(start.hands[32].name, 'Vela')
  assert.equal(booked.watts, 15550)
  assert.equal(booked.extractors, start.extractors + 1)
  assert.equal(booked.hands[32].state, 'waiting')
  assert.equal(cutting.hands[32].state, 'working')
  assert.equal(cutting.credits, 5)
  assert.deepEqual(cutting.hands.slice(0, 32), start.hands.slice(0, 32))
  assert.equal(credited, true)
  assert.equal(end.hands[32].state, 'credited')
  assert.equal(end.hands[32].watts, 8375.912)
  assert.equal(end.watts, 15050)
  assert.equal(end.credits, 6)
  assert.ok(cutting.hands.every((h) => h.drop === 0))
  assert.equal(end.hands.filter((h) => h.drop === 0.791).length, 17)
  assert.equal(end.hands[32].drop, 0.791)
  const short = play(sample.changes.slice(0, 2))
  assert.equal(short.credited, false)
  assert.equal(short.pointInDuty(400), 2)
  const fictitious = { ...sample.changes[1], at: sample.changes[1].at + 1000, step: 'after' }
  const invalid = play([...sample.changes.slice(0, 2), fictitious])
  assert.equal(invalid.pointInDuty(23), 2)
  assert.equal(invalid.dutyAt(3).hands[32].state, 'working')
  assert.ok(!invalid.narration(3).includes('kept'))
})
test('the sensory imprint carries only public readings. Its clock runs forward for every hand', () => {
  let at = sample.at
  function check(row) {
    assert.deepEqual(Object.keys(row).sort(), [
      'away',
      'extracted',
      'load',
      'mine',
      'name',
      'progress',
      'refine',
      'refined',
      'watts',
    ])
    assert.ok(Number.isFinite(row.watts))
  }
  sample.prior.forEach(check)
  for (const { states, at: when } of sample.changes) {
    assert.ok(when > at)
    at = when
    assert.equal(new Set(states.map((r) => r.slot)).size, states.length)
    for (const { slot, ...row } of states) {
      check(row)
      assert.equal(row.name, sample.prior[slot].name)
    }
  }
})
