import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

// Deterministic clock, in-memory exercise totals, no application network, no
// signing or service code. Source identities are fictional in this suite.
const source = readFileSync(new URL('../src/baseline.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const load = compileFunction(outputText, ['exports', 'require', 'performance', 'Date', 'document'])
const a = { id: '1-1', name: 'private A', planetId: '2-33', structs: [{ id: '5-44' }] }
const b = { id: '1-2', name: 'private B', planetId: '2-34', structs: [{ id: '5-45' }] }
function scene(bodies = [a, b], own = false) {
  const api = {},
    local = {},
    calls = []
  let t = 0
  const now = () => t
  const mind = {
    bodies,
    distributed: bodies.length > 1,
    identity: own ? { playerId: a.id } : null,
    state: { player: a, events: [{ id: 'prior', playerId: a.id }] },
    issue: (...args) => calls.push(args),
    open: (panel) => calls.push(panel),
    direct: (...args) => calls.push(args),
    notify: () => {},
  }
  const hooks = {
    useEffect(fn) {
      fn()
    },
    useSyncExternalStore(_, read) {
      return read()
    },
  }
  load(
    api,
    (id) => {
      assert.ok(['react', './model'].includes(id))
      return id === 'react' ? hooks : { read: (key, initial) => local[key] ?? initial }
    },
    { now },
    { now },
    { hidden: false, addEventListener() {} },
  )
  return {
    api,
    mind,
    local,
    calls,
    tick(ms) {
      t += ms
    },
  }
}

test('study starts only by choice, tracks per-source attempts and forwards every original order unchanged', () => {
  const { api, mind, calls, tick } = scene([a, b], true)
  assert.equal(api.useStudy(mind), mind)
  api.startStudy(mind)
  const tracked = api.useStudy(mind)
  tick(110)
  tracked.direct(b.id, 'body')
  tracked.direct(b.id, 'body')
  tracked.open({ unit: a.structs[0] })
  const order = { kind: 'mine', structId: b.structs[0].id }
  tracked.issue(order, 'private directive', b.id)
  assert.deepEqual(calls.at(-1), [order, 'private directive', b.id])
  assert.equal(calls.length, 4)
  api.stopStudy()
  assert.equal(api.useStudy(mind), mind)
  const { run } = api.useSession()
  assert.equal(run.firstMs, 110)
  assert.deepEqual(run.sources, [
    { inspections: 1, repeats: 0, orders: 0 },
    { inspections: 2, repeats: 1, orders: 1 },
  ])
  assert.equal(run.corrections, null)
  assert.equal(run.stillness, null)
  assert.equal(run.calm, null)
  api.discardStudy()
  assert.equal(api.useSession().phase, 'idle')
})

test('bursts match the right body once, free observation pauses on hide and unrelated events are excluded', () => {
  const { api, mind, tick } = scene()
  const run = new api.Observation(mind)
  mind.state.events.unshift(
    { id: 'one', planetId: b.planetId },
    { id: 'two', playerId: b.id },
    { id: 'elsewhere', playerId: '1-99' },
    { id: 'scan.entry', playerId: a.id },
  )
  run.hear(mind)
  tick(530)
  run.inspect(mind, 'vitals', a.id)
  assert.equal(run.summary().answers, 0)
  tick(70)
  run.inspect(mind, { planet: b.planetId })
  run.hear(mind)
  run.inspect(mind, { planet: b.planetId })
  run.hide(true)
  tick(90_000)
  run.inspect(mind, 'body', b.id)
  mind.state.events.unshift({ id: 'while-hidden', playerId: a.id })
  run.hear(mind)
  run.hide(false)
  run.inspect(mind, { planet: b.planetId })
  mind.state.events.unshift({ id: 'three', playerId: b.id })
  run.hear(mind)
  tick(30_001)
  run.inspect(mind, { planet: b.planetId })
  const result = run.summary()
  assert.equal(result.visibleMs, 30_601)
  assert.equal(result.meanResponseMs, 600)
  assert.equal(result.signals, 2)
  assert.equal(result.answers, 1)
  assert.deepEqual(result.sources[1], { inspections: 4, repeats: 1, orders: 0 })
  assert.equal(result.stillness, null)
})
test('source change ends a run and before/after pairs stay separate by body count and playing mode', () => {
  const { api, mind } = scene([])
  api.startStudy(mind)
  const multiple = { ...mind, bodies: [a, b] }
  api.useStudy(multiple)
  assert.equal(api.useSession().changed, true)
  const single = api.useSession().run
  const double = new api.Observation(multiple).summary()
  assert.equal(single.bodies, 1)
  assert.equal(single.firstMs, null)
  let pairs = api.pairRun([], single)
  pairs = api.pairRun(pairs, double)
  pairs = api.pairRun(pairs, { ...single, player: true })
  assert.equal(pairs.length, 3)
  pairs = api.pairRun(pairs, { ...single, corrections: 0, stillness: 2 })
  assert.equal(pairs.length, 3)
  assert.equal(pairs[0].before, single)
  assert.equal(pairs[0].after.stillness, 2)
  assert.equal(pairs[0].after.corrections, 0)
  assert.equal(pairs[1].after, undefined)
  assert.equal(pairs[2].after, undefined)
})

test('listening aggregates are weighted by cue, and shadow decisions remain separate and anonymous', () => {
  const { api, mind, tick, local } = scene()
  tick(10)
  const run = new api.Observation(mind)
  const trial = { bodies: 2, time: 11, mode: 'sound', count: 3, correct: 2, ms: 800 }
  local.listeningTrials = [
    trial,
    { ...trial, count: 1, correct: 1, ms: 400 },
    { ...trial, bodies: 1 },
    { ...trial, time: 9 },
    { ...trial, mode: 'silent' },
    { ...trial, time: 99 },
  ]
  local.shadow = [
    { source: 'live', at: 11, decision: 'accept', decidedAt: 21 },
    { source: 'rehearsal', at: 13, decision: 'amend', decidedAt: 14, amendment: 'private text' },
    { source: 'live', at: 12, decision: 'decline', decidedAt: 13 },
    { source: 'rehearsal', at: 2, decision: 'accept', decidedAt: 3 },
  ]
  tick(10)
  const result = run.summary()
  assert.deepEqual(result.sound, { cues: 4, correct: 3, meanMs: 700 })
  assert.deepEqual(result.silent, { cues: 3, correct: 2, meanMs: 800 })
  assert.deepEqual(result.shadow.live, { accept: 0, decline: 1, amend: 0, pending: 1 })
  assert.deepEqual(result.shadow.rehearsal, { accept: 0, decline: 0, amend: 1, pending: 0 })
  const clean = api.report([{ before: result }])
  assert.doesNotMatch(clean, /private|1-1|1-2|2-33|2-34|decidedAt|planetId/)
  result.name = 'private string'
  result.sources[0].key = 'private string'
  local.studyPairs = [{ before: result, comment: 'private string' }]
  assert.equal(api.report(api.savedPairs()), clean)
})
