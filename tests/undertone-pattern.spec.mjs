// Invented public work windows only. No transport, signer, storage or game.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'
const deps = { react: {}, './hearing': {}, './orders/protocol': { CHAIN: 'synthetic' } }
function use(name) {
  const emitted = ts.transpileModule(readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const out = {}
  compileFunction(emitted, ['exports', 'require', 'fetch', 'localStorage'])(
    out,
    (path) => {
      assert.ok(path in deps, 'unavailable dependency ' + path)
      return deps[path]
    },
    () => {
      throw Error('no network')
    },
    null,
  )
  deps['./' + name] = out
  return out
}
use('undertone-model')
const {
  accentSource,
  empty,
  remember,
  sight,
  chorus,
  grid,
  voice,
  task,
  measure,
  notable,
  options,
  keyFor,
  census,
  comparable,
} = use('undertone-pattern')
const { question, predict, judge, calibration, resultLine } = use('undertone-anticipate')
const { sampleRate } = use('sonify')
use('undertone-sound')
const { taps, comparison, renderAccent, bearing } = use('undertone-accent')
const start = 1798000000000
const t = (i) => start + (i - 1) * 20000
const family = new Set(['1-701', '1-702']),
  muted = new Set(['1-710'])
const job = (n, unit = n, kind = 'MINE', cycle = 89) => ({
  player: '1-' + n,
  kind,
  object: '5-' + unit,
  start: String(cycle),
  secret: 'must stay outside',
})
const rows = [job(701), job(702), job(710), job(723), job(723, 1400), job(724), job(725)]
function add(before, id, jobs, settings = {}) {
  const started = settings.started ?? t(id),
    at = started + 400,
    height = settings.height ?? 100 + id
  const guild = jobs && { at, height, waiting: 0, jobs, partial: jobs.length === 100 }
  const power = settings.off ? undefined : { at, capacity: 500000, load: settings.draw ?? 75000.4 }
  const round = { guild, power, id, started, due: id === 15 ? undefined : at + 20000 }
  return remember(before ?? empty(), round, family, muted, settings.now ?? at)
}

test('private seats exclude known and silenced hands and give each visible hand a stable short number', () => {
  const a = add(null, 1, rows)
  assert.equal(a.voices.size, 3)
  assert.equal(a.units.size, 4)
  const page = a.history[0]
  assert.equal(measure(page, chorus), 3)
  assert.equal(measure(page, voice(1)), 2)
  assert.equal(measure(page, task(page.page.points[0])), 1)
  assert.deepEqual(census(a.history).joined, [{ mode: 'wave', kind: 'MINE', voices: [1, 2, 3], start: 89 }])
  for (const v of [a.history, options(a.history, chorus), notable(a.history)])
    assert.doesNotMatch(JSON.stringify(v), /must stay|1-7\d\d|5-7\d\d|player|object/)
  const b = add(a, 2, rows.slice().reverse())
  assert.deepEqual([...a.voices], [...b.voices])
  assert.equal(measure(b.history[1], voice(1)), 2)
  assert.equal(sight(b.history, chorus).turn, 'same')
  assert.equal(sight(b.history, voice(1)).turn, 'same')
  assert.equal(sight(b.history, task(page.page.points[0])).turn, 'same')
  assert.equal(add(a, 1, rows), a)
  assert.equal(add(a, 16, rows), a)
})

test('an entrance is page evidence, a newly listed start needs its own cycle and a wave needs three distinct callers', () => {
  const a = add(null, 1, [job(723), job(723, 1400), job(724), job(725, 725, 'BUILD'), job(726, 726, 'MINE', 88)])
  assert.equal(census(a.history).joined.length, 0)
  const b = add(a, 2, [job(723), job(729, 729, 'MINE', 50), job(710), job(730, 730, 'BUILD', 102)])
  assert.equal(sight(b.history, chorus).turn, 'enter')
  assert.deepEqual(census(b.history).entered, [5, 6])
  assert.deepEqual(
    census(b.history).starts.map((p) => p.voice),
    [6],
  )
  assert.deepEqual(census(b.history).absent, [2, 3, 4])
  const c = add(b, 3, [
    job(723),
    job(730, 730, 'MINE', 103),
    job(736, 736, 'MINE', 103),
    job(740, 740, 'MINE', 103),
    job(740, 741, 'MINE', 103),
  ])
  const wave = census(c.history).currentWaves[0]
  assert.deepEqual(wave.voices, [6, 7, 8])
  assert.equal(sight(c.history, chorus).turn, 'wave')
  assert.deepEqual(accentSource(c.history, 'wave'), { kind: 'MINE' })
  assert.equal(measure(c.history[2], wave), 3)
  const d = add(c, 4, [job(740, 741, 'MINE', 103), job(740, 740, 'MINE', 103), job(749, 749, 'MINE', 103)])
  assert.equal(measure(d.history[3], wave), 1, 'a different late member cannot join a pinned wave')
  assert.equal(census(d.history).joined.length, 0)
  assert.deepEqual(options(d.history, wave).wave, [wave])
  assert.match(notable(c.history)[0].message, /3 voices/)
  assert.doesNotMatch(JSON.stringify(notable(c.history)), /completed|won|online|cooperat/i)
})

test('one counted voice can leave, return and show a changed task while its earlier task stays absent', () => {
  const a = add(null, 1, [job(723)])
  const original = task(a.history[0].page.points[0])
  const b = add(a, 2, [])
  assert.equal(sight(b.history, chorus).turn, 'away')
  assert.equal(sight(b.history, voice(1)).turn, 'away')
  const c = add(b, 3, [])
  assert.equal(sight(c.history, chorus).turn, 'quiet')
  const d = add(c, 4, [job(723, 723, 'MINE', 101)])
  assert.equal(sight(d.history, chorus).turn, 'return')
  assert.equal(sight(d.history, voice(1)).turn, 'return')
  assert.deepEqual(census(d.history).returned, [1])
  assert.equal(measure(d.history[3], original), 0)
  assert.match(sight(d.history, original).detail, /same machine/)
  assert.notEqual(keyFor(original), keyFor(task(d.history[3].page.points[0])))
  const e = add(d, 5, [job(723)])
  assert.equal(sight(e.history, original).turn, 'return')
})

test('a repeated cycle, reversal, missing page and stale observations cut comparisons and never prove silence', () => {
  const a = add(null, 1, [job(723)])
  for (const b of [
    add(a, 2, [], { height: 101 }),
    add(a, 2, [], { height: 90 }),
    add(a, 2, undefined),
    add(a, 2, [], { now: t(2) + 55000 }),
  ]) {
    assert.equal(sight(b.history, voice(1)).turn, 'unknown')
    assert.equal(sight(b.history, chorus).quantity, undefined)
    assert.equal(comparable(...b.history, chorus), false)
    const c = add(b, 3, [job(723)])
    assert.equal(sight(c.history, voice(1)).turn, 'begin')
    assert.deepEqual(census(c.history).returned, [])
  }
  const delayed = add(a, 2, [], { started: t(1) + 51000 })
  assert.equal(sight(delayed.history, chorus).turn, 'quiet')
  assert.equal(comparable(...delayed.history, chorus), false)
  const skipped = add(a, 3, [])
  assert.equal(comparable(...skipped.history, chorus), false)
})

test('the full 15-round budget can hold 1,500 anonymous callers without placing them in any record of predictions', () => {
  let m = empty()
  for (let i = 1; i <= 15; i++)
    m = add(
      m,
      i,
      Array.from({ length: 100 }, (_, j) => job(3000 + i * 100 + j)),
    )
  assert.equal(m.voices.size, 1500)
  assert.equal(m.history.length, 15)
  assert.equal(new Set(Array.from({ length: 1500 }, (_, i) => taps(i + 1).join('/'))).size, 1500)
  assert.ok(taps(1499).at(-1) < 1000)
  assert.equal(predict(m.history.at(-1), chorus, true, 75, t(15) + 700), undefined)
  assert.equal(add(m, 16, [job(770)]), m)
})

test('a prediction is bound before the next request, grades only that adjacent sample and never substitutes an easier one', () => {
  const a = add(null, 1, rows)
  const first = a.history[0]
  const b = add(a, 2, [job(723), job(724), job(777, 777, 'REFINE', 102)])
  for (const at of [first.due, first.due + 1, first.started, NaN])
    assert.equal(predict(first, voice(1), true, 75, at), undefined)
  assert.equal(predict(first, grid, true, 100, t(1) + 900), undefined)
  const at = t(1) + 10000
  const checks = [
    [voice(1), true, true],
    [voice(3), true, false],
    [chorus, true, true],
    [grid, true, false],
    [task(first.page.points[1]), false, true],
    [census(a.history).joined[0], false, false],
  ]
  for (const [target, answer, match] of checks) {
    const belief = predict(first, target, answer, 95, at)
    assert.ok(belief)
    const out = judge(b.history, belief)
    assert.equal(out.match, match)
    assert.equal(out.expectation, question(first, target)[answer ? 'yes' : 'no'])
    assert.doesNotMatch(JSON.stringify(out), /1-7\d\d|5-7\d\d|must stay/)
    assert.equal(judge(add(b, 3, rows).history, belief).match, undefined)
    assert.equal(judge(add(a, 2, rows, { started: at }).history, belief).match, undefined)
    assert.equal(judge(add(a, 2, rows, { started: t(1) + 51000 }).history, belief).match, undefined)
  }
  const missing = add(a, 2, undefined, { draw: 80000.5 })
  assert.equal(judge(missing.history, predict(first, voice(1), false, 95, at)).match, undefined)
  assert.ok(judge(missing.history, predict(first, grid, true, 75, at)).match)
  assert.equal(sight(missing.history, grid).turn, 'higher')
  const lower = add(missing, 3, undefined, { draw: 0 })
  assert.equal(sight(lower.history, grid).turn, 'lower')
  const same = add(lower, 4, undefined, { draw: 0 })
  assert.equal(sight(same.history, grid).turn, 'same')
  assert.equal(measure(same.history.at(-1), grid), 0)
  assert.equal(measure(same.history.at(-1), chorus), undefined)
})

test('measured matches, confidence and surprise retain no identity or information about missing outcomes', () => {
  const rows = [{ confidence: 95, match: false }, { confidence: 55, match: true }, { confidence: 95 }]
  assert.deepEqual(calibration(rows), { total: 2, expected: 1.5, matches: 1, lost: 1, error: 55.3 })
  assert.equal(resultLine(calibration(rows)), '1 of 2 matched. I expected 1.5. 1 guess set aside.')
  assert.match(resultLine(calibration([{}, {}])), /2 guesses set aside/)
  assert.equal(calibration([]).error, undefined)
  assert.ok(
    calibration([{ confidence: 95, match: false }]).error > calibration([{ confidence: 55, match: false }]).error,
  )
})

test('the anonymous signature, one or two intakes, wave, missing evidence and outcome taps survive one speaker', () => {
  const raw = (turn, voice, kind, match) => renderAccent({ turn, voice, kind, match, grid: false })
  const level = (pcm, a, b) =>
    pcm.slice(Math.round(a * sampleRate), Math.round(b * sampleRate)).reduce((m, v) => m + Math.abs(v), 0)
  const a = raw('same', 1, 'MINE')
  const reply = raw('return', 1, 'MINE'),
    enter = raw('enter', 1, 'MINE')
  const wave = raw('wave', undefined, 'BUILD')
  const silence = raw('quiet'),
    lost = raw('unknown')
  const yes = raw('same', 1, 'MINE', true),
    no = raw('same', 1, 'MINE', false)
  for (const v of [a, reply, enter, wave, silence, lost, yes, no])
    assert.ok(v.every((n) => Number.isFinite(n) && Math.abs(n) <= 1))
  assert.equal(level(a, 0.95, 1.1), 0)
  assert.ok(level(reply, 0.95, 1.1) > 0)
  assert.equal(level(enter, 0.95, 1.1), 0)
  assert.ok(level(enter, 1.16, 1.33) > 0)
  assert.equal(level(a, 2.2, 2.7), 0)
  assert.ok(level(yes, 2.2, 2.42) > 0)
  assert.equal(level(yes, 2.43, 2.7), 0)
  assert.ok(level(no, 2.43, 2.7) > 0)
  assert.ok(level(lost, 0.15, 0.4) > 0)
  assert.equal(level(lost, 0.4, 2.7), 0)
  assert.ok(level(silence, 0.45, 1) > 0)
  assert.ok(bearing({ voice: 1 }) > 0)
  assert.equal(bearing({ grid: true }), 0)
  assert.notEqual(bearing({ voice: 1 }), bearing({ voice: 2 }))
})

test('ear practice can replay only one of two distinct observed aliases, in the center and without task cues', () => {
  assert.equal(comparison([4, 4], 4, 0.23), undefined)
  assert.equal(comparison([4, 5], 4, 1), undefined)
  for (const seed of [0, 0.18, 0.4, 0.55, 0.71, 0.955]) {
    const q = comparison([1, 2, 2, 3, 4], 2, seed)
    assert.equal(q.first, 2)
    assert.ok([1, 3, 4].includes(q.second))
    assert.ok([1, 2].includes(q.echo))
    assert.equal(bearing({ practice: q, voice: 5 }), 0)
    const data = renderAccent({ practice: q, turn: 'same', grid: false })
    const part = (n) =>
      data.slice(Math.round((0.06 + n * 1.44) * sampleRate), Math.round((1.06 + n * 1.44) * sampleRate))
    assert.notDeepEqual(part(0), part(1))
    assert.deepEqual(part(2), part(q.echo - 1))
    const feedback = renderAccent({ practice: q, match: true, turn: 'same', grid: false })
    assert.ok(feedback.length < sampleRate)
  }
})
