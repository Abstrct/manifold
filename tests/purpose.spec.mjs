import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'
import { body, dream } from './purpose-fixture.mjs'

const modules = {}
for (const file of ['perception', 'dream-log', 'purpose-nights', 'purpose-rehearsal', 'purpose-direction']) {
  const source = readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(outputText, ['exports', 'require', 'localStorage'])(
    api,
    (p) => {
      assert.ok(modules[p], p)
      return modules[p]
    },
    {},
  )
  modules['./' + file] = api
}
const recorder = modules['./dream-log']
const { remembered, weigh, decodeOath, values, reflection, question, spokenResult } = modules['./purpose-nights']
const { rehearse } = modules['./purpose-rehearsal']
const { nextChoice } = modules['./purpose-direction']
const base = Date.UTC(2026, 10, 7, 4),
  later = base + 7 * 86400000
const book = (marks, options, when = base) => dream(recorder, when, marks, options)
const one = (log) =>
  remembered(
    [log],
    log.hands.map((h) => h.playerId),
    base - 1,
    later,
  )[0]
const judge = (marks, value = 'breath', options) => weigh(one(book(marks, options)), value).grade

test('promises bind one value to a time and profile, never to permissions, a duty or imported results', () => {
  const raw = { v: 1, owner: '1-5', since: base, value: 'heat' }
  assert.deepEqual(
    decodeOath({ ...raw, permissions: 'all', results: ['kept'], orders: [] }, raw.owner, base),
    raw,
  )
  for (const patch of [
    { owner: 'public' },
    { owner: '1-1' },
    { v: 3 },
    { value: 'mine' },
    { value: 'constructor' },
    { since: base + 1 },
    { since: -1 },
    { since: NaN },
  ])
    assert.equal(decodeOath({ ...raw, ...patch }, raw.owner, base), undefined)
  assert.equal(decodeOath({ ...raw, owner: 'public' }, 'public', base), undefined)
})

test('the latest three retained Dreams count in date order, excluding old, open, future and foreign records', () => {
  const logs = Array.from({ length: 5 }, (_, i) => book([{ mine: true }, {}], {}, base + i * 86400000))
  const source = logs[0]
  const read = (list, since = base - 1, ids = ['1-1', '1-2']) =>
    remembered(list, ids, since, later).map((n) => n.started)
  assert.deepEqual(
    read([logs[4], ...logs.toReversed(), logs[2]]),
    logs.slice(2).map((n) => n.started),
  )
  assert.deepEqual(read(logs, logs[3].started), [logs[4].started])
  assert.deepEqual(read([source], source.started + 100), [])
  assert.deepEqual(read([source], 0, ['1-1']), [])
  assert.deepEqual(read([source], 0, ['1-3', '1-1', '1-2']), [])
  for (const patch of [
    { public: true },
    { ended: undefined },
    { ended: later + 1 },
    { ended: base - 1 },
    { hands: [] },
    { hands: [source.hands[0], source.hands[0]] },
  ])
    assert.deepEqual(read([{ ...source, ...patch }]), [])
  assert.deepEqual(read([source], 0, ['1-2', '1-1']), [base])
  assert.deepEqual(read([]), [])
})

test('the 500 W floor belongs to each credited hand, including an opening low brought into a quiet watch', () => {
  assert.equal(judge([{ mine: true, low: 500 }, { low: -220 }]), 'kept')
  assert.equal(
    judge([
      { mine: true, low: 499.999 },
      { refine: true, low: 500 },
    ]),
    'mixed',
  )
  assert.equal(
    judge([
      { mine: true, low: -1 },
      { refine: true, low: 490 },
    ]),
    'missed',
  )
  assert.equal(judge([{ mine: true, unknown: true }]), 'unknown')
  const source = book([{ mine: true, low: 770 }], { working: false })
  const e = source.hands[0].evidence
  e.opening.watts = e.low.watts = 120
  const result = weigh(one(source), 'breath')
  assert.equal(result.grade, 'missed')
  assert.equal(result.night.origin, 'listening')
  assert.match(result.reason, /120 W/)
  e.low.watts = 900
  assert.equal(weigh(one(source), 'breath').grade, 'unknown')
})

test('a stored reward, movement or attempt cannot count as a production step', () => {
  const source = book([{ ore: 100, alpha: 80 }, { low: 120 }], { task: true })
  assert.equal(source.hands[0].totals.starts, 1)
  assert.equal(source.hands[0].totals.alpha, 80)
  assert.ok(source.hands[0].totals.ore > 0)
  for (const value of values) assert.equal(weigh(one(source), value).grade, 'quiet')
})

test('one hand can answer heat, but only a second credited identity can answer company', () => {
  const both = { mine: true, refine: true }
  assert.equal(judge([both, {}], 'heat'), 'kept')
  assert.equal(judge([both, {}], 'together'), 'missed')
  assert.equal(judge([both], 'together'), 'quiet')
  assert.equal(judge([{ refine: true }, {}], 'heat'), 'quiet')
  assert.equal(judge([{ mine: true }, {}], 'heat'), 'missed')
  for (const value of ['heat', 'together']) {
    const result = weigh(
      one(book([{ mine: true }, { refine: true }, ...Array.from({ length: 31 }, () => ({}))])),
      value,
    )
    assert.equal(result.grade, 'kept')
    assert.equal(result.witness.slot, 1)
    assert.equal(result.credited.length, 2)
  }
})

test('unrelated gaps cannot disprove a witnessed pair or turn silence into a missed choice', () => {
  for (const value of ['heat', 'together']) {
    assert.equal(judge([{ mine: true }, { gap: true }], value), 'unknown')
    const result = weigh(one(book([{ mine: true }, { refine: true }, { gap: true }])), value)
    assert.equal(result.grade, 'kept')
    assert.equal(result.gaps, 1)
    assert.equal(judge([{ refine: true }, { gap: true }], value), 'unknown')
  }
  for (const value of values)
    assert.equal(judge([{ mine: true }, { refine: true }], value, { interrupt: true }), 'unknown')
})

test('Only a live one-minute Dream asks for missing second readings, in small batches', () => {
  const bodies = Array.from({ length: 33 }, (_, i) => body(i, base - 20))
  const m = {
    identities: bodies.map((p) => ({ playerId: p.id })),
    bodies,
    preview: false,
    memories: [],
    tasks: {},
    chronicle: { records: [] },
    state: {
      player: bodies[0],
      bodies: Object.fromEntries(bodies.map((p) => [p.id, p])),
      bodyStatus: Object.fromEntries(bodies.map((p) => [p.id, 'live'])),
    },
  }
  const live = recorder.beginDream(m, base, base + 60000, false)
  const checked = new Set()
  const ask = (log, offset) => recorder.shortDreamChecks(log, checked, base + offset)
  assert.deepEqual(ask({ ...live, public: true }, 18000), [])
  assert.deepEqual(ask({ ...live, until: base + 900000 }, 18000), [])
  assert.deepEqual(ask(live, 14000), [])
  assert.deepEqual(ask(JSON.parse(JSON.stringify(live)), 17000), [])
  assert.deepEqual(ask(recorder.endDream(live, base + 12000), 18000), [])
  m.state.bodies['1-1'] = body(0, base + 15000)
  const seen = recorder.observeDream(live, m, base + 15500)
  assert.deepEqual(ask(seen, 16000), ['1-2'])
  for (let i = 18000; i <= 50000; i += 2000) assert.ok(ask(seen, i).length <= 2)
  assert.equal(checked.size, 32)
  assert.ok(!checked.has('1-1'))
  assert.equal(recorder.shortDreamChecks(seen, new Set(), base + 55000).length, 0)
  assert.deepEqual(ask(seen, 52000), [])
})
test('A single fresh profile cannot prove a broken connection or a judgment', () => {
  const record = book([{}])
  const e = record.hands[0].evidence
  e.closing = e.opening
  const result = weigh(one(record), 'breath')
  assert.equal(result.grade, 'unknown')
  assert.match(result.reason, /fresh reading/)
  assert.match(spokenResult(result, 'breath'), /newer reading/)
  record.hands[0].totals.gaps = 1
  assert.match(weigh(one(record), 'breath').reason, /lost contact/)
})
test('old, interrupted and contradictory endpoints never earn a verdict', () => {
  const source = book([{ mine: true }, { refine: true }])
  const graded = (n) => values.map((v) => weigh(one(n), v).grade)
  assert.deepEqual(graded({ ...source, moments: [], discarded: 4 }), ['kept', 'kept', 'kept'])
  for (const change of [
    (n) => delete n.hands[1].evidence,
    (n) => delete n.hands[1].evidence.opening,
    (n) => n.hands[0].evidence.covered--,
    (n) => n.hands[0].totals.gaps++,
    (n) => (n.hands[0].evidence.opening.at = base - 105000),
    (n) => (n.hands[1].evidence.closing.at = base),
    (n) => (n.hands[1].evidence.closing.world = '2-34'),
    (n) => {
      delete n.hands[0].evidence.opening.mine
      delete n.hands[0].evidence.closing.mine
    },
    (n) => n.suspensions++,
    (n) => (n.ended += 91000),
  ]) {
    const record = structuredClone(source)
    change(record)
    assert.deepEqual(graded(record), ['unknown', 'unknown', 'unknown'])
  }
})

test('the public exercise can change its answer without supplying a time, identity or real Dream', () => {
  const first = rehearse([0, 0, 0]),
    alternate = rehearse([1, 1, 1])
  assert.ok(
    first.every((n) => n.started === 0 && n.origin === 'rehearsal' && n.marks.every((m) => !m.id && !m.playerId)),
  )
  const grade = (list, value) => list.map((n) => weigh(n, value).grade)
  assert.deepEqual(grade(first, 'breath'), ['kept', 'mixed', 'missed'])
  assert.deepEqual(grade(alternate, 'breath'), ['kept', 'kept', 'quiet'])
  assert.deepEqual(grade(first, 'heat'), ['missed', 'kept', 'missed'])
  assert.deepEqual(grade(alternate, 'heat'), ['kept', 'missed', 'quiet'])
  assert.deepEqual(grade(alternate, 'together'), ['kept', 'missed', 'quiet'])
  assert.match(reflection(first.map((n) => weigh(n, 'heat'))), /two minds/)
})

test('the next question comes from a real difference in the same night, never from silence', () => {
  const gap = one(book([{ mine: true }, { gap: true }]))
  const held = one(book([{ mine: true }, { refine: true }]))
  const conflict = one(book([{ mine: true }, { refine: true, low: -15 }]))
  const quiet = one(book([{}, {}]))
  const reading = (n) => weigh(n, 'breath')
  assert.equal(question('breath', [gap, held, quiet].map(reading)), undefined)
  const next = question('breath', [held, conflict, gap].map(reading))
  assert.equal(next.value, 'heat')
  assert.equal(next.index, 1)
  assert.equal(spokenResult(reading(conflict), 'breath'), 'Kite. 15 watts short.')
  assert.equal(spokenResult(weigh(conflict, 'heat'), 'heat'), '1 extraction step. 1 refining step.')
  assert.equal(spokenResult(weigh(held, 'together'), 'together'), '2 hands earned steps.')
  assert.match(spokenResult(weigh(quiet, 'heat'), 'heat'), /No production/)
  assert.match(spokenResult(weigh(gap, 'together'), 'together'), /clear reading/)
})

test('advice opens existing controls, prefers a quieter eligible hand, ignores stale supply and never changes policy', () => {
  const bodies = Array.from({ length: 3 }, (_, i) => body(i, base))
  const b = {
    linked: true,
    hands: bodies.map((p, slot) => ({ slot, body: p, name: p.name, id: p.id })),
    now: base,
    m: {
      preview: false,
      identities: bodies.map((p) => ({ playerId: p.id })),
      daylight: {
        marks: [
          { kind: 'mine', at: base - 1000, hand: '1-1' },
          { kind: 'refine', at: base + 1500, hand: '1-2' },
          { kind: 'mine', at: base - 8 * 86400000, hand: '1-2' },
          { kind: 'visit', at: base - 500, hand: '1-2' },
        ],
      },
      conductor: {
        options: { reserve: 25 },
        rows: bodies.map((p, slot) => ({
          id: p.id,
          p,
          phase: 'ready',
          fresh: true,
          eligible: slot === 2 ? 'refine' : 'mine',
        })),
      },
    },
  }
  const before = structuredClone(b)
  assert.equal(nextChoice(b, 'breath').place, 'chorus')
  assert.match(nextChoice(b, 'breath').text, /25 W/)
  assert.equal(nextChoice(b, 'together').hand, '1-2')
  assert.equal(nextChoice(b, 'together', weigh(one(book([{}, { mine: true }, {}])), 'together')).hand, '1-3')
  const busy = structuredClone(b)
  busy.m.conductor.active = true
  assert.doesNotMatch(nextChoice(busy, 'breath').text, /25 W/)
  assert.equal(nextChoice(b, 'heat').hand, '1-3')
  assert.equal(nextChoice(b, 'heat').place, 'energy')
  assert.deepEqual(b, before)
  for (const patch of [
    { ore: 0 },
    { powerVerified: false },
    { visitor: '9-8' },
    { deadline: base / 1000 },
    { observedAt: base - 75000 },
    { inventoryVerified: false },
    { refine: { ...bodies[2].refine, solvedToday: true } },
  ]) {
    const copy = structuredClone(b)
    Object.assign(copy.hands[2].body, patch)
    assert.equal(nextChoice(copy, 'heat').place, 'metabolism')
  }
  assert.equal(nextChoice({ ...b, now: base + 150000 }, 'together').hand, undefined)
  assert.equal(nextChoice({ ...b, hands: b.hands.slice(0, 1) }, 'together').place, 'inheritance')
  assert.equal(nextChoice({ ...b, linked: false }, 'together').place, 'identity')
})
