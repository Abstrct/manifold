import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const modules = { react: {}, './hearing': {} }
for (const name of ['purpose-nights', 'continuity-lesson', 'continuity-lesson-sound']) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(outputText, ['exports', 'require'])(api, (path) => {
    assert.ok(modules[path], path)
    return modules[path]
  })
  modules['./' + name] = api
}
const {
  answerTo,
  decodeKept,
  decodeLesson,
  dilemmas,
  encodeKept,
  encodeLesson,
  lessonLimit,
  lessonSlot,
  openLesson,
  readLesson,
  sample,
  writeLesson,
} = modules['./continuity-lesson']
const { calls, comparison } = modules['./continuity-lesson-sound']
const { values } = modules['./purpose-nights']
const now = Date.UTC(2026, 11, 29)
const links = ['1-7001', '1-7002']
function night(started = now - 60_000) {
  const last = started + 55_000
  return {
    started,
    last,
    ended: last,
    working: true,
    interrupted: false,
    suspensions: 0,
    public: false,
    hands: links.map((playerId, slot) => {
      const header = { at: started, world: '2-' + (slot + 1), mine: [0, 3], refine: [0, 6], watts: 600 }
      return {
        playerId,
        slot,
        name: 'Private ' + (slot + 1),
        live: true,
        totals: { mine: slot ? 0 : 1, refine: 0, gaps: 0 },
        evidence: {
          first: started,
          powerKnown: true,
          low: { at: started + 5000, watts: 500 },
          covered: last - started,
          opening: header,
          closing: { ...header, at: last, mine: [slot ? 0 : 1, 3] },
        },
      }
    }),
  }
}
const ask = (log) => dilemmas([log], links, now)
const lesson = { origin: 'dream', kept: 'breath', other: 'heat', grade: 'missed', first: 'heat' }
test('the two new endings distinguish local silence from missing readings at the same two bearings', () => {
  const local = {
    started: now,
    origin: 'listening',
    marks: [{ name: 'Private', mine: 0, refine: 0, slot: 17 }],
    interruption: false,
  }
  const quiet = comparison(lesson, local)
  assert.deepEqual(
    quiet.notes.map((n) => [n.slot, n.cue]),
    [
      [0, 'steady'],
      [0, 'ready'],
      [0, 'bearing'],
      [1, 'refine'],
      [1, 'stalled'],
      [1, 'bearing'],
    ],
  )
  assert.deepEqual(
    quiet.rows.map((r) => r.local.title),
    ['Untested', 'Untested'],
  )
  local.interruption = true
  const lost = comparison(lesson, local)
  assert.deepEqual(
    lost.notes.map((n) => n.cue),
    ['steady', 'ready', 'lost', 'refine', 'stalled', 'lost'],
  )
  assert.deepEqual(
    lost.rows.map((r) => r.local.title),
    ['Unclear', 'Unclear'],
  )
  assert.ok(!JSON.stringify(lost).includes('Private'))
  local.interruption = false
  local.marks[0].mine = 1
  assert.deepEqual(
    comparison(lesson, local).rows.map((r) => r.local.title),
    ['Unclear', 'Missed'],
  )
})
test('one private night can leave two different questions without exporting its name, date, slots or measurements', () => {
  const log = night()
  const choices = ask(log)
  assert.equal(choices.length, 2)
  assert.deepEqual(
    choices.map((s) => s.question.other),
    ['heat', 'together'],
  )
  assert.deepEqual(answerTo(choices[0].question, 'heat'), lesson)
  assert.match(choices[0].evidence[0], /Private 1 reached 500 W/)
  assert.ok(!JSON.stringify(choices[0].question).includes('Private'))
  assert.equal(
    encodeLesson({ ...lesson, ...log, ...choices[0] }),
    '["manifold.lesson.1","dream","breath","heat","missed","heat",null]',
  )
  assert.equal(decodeLesson(encodeLesson(lesson)).latest, undefined)
  log.working = false
  assert.deepEqual(ask(log), choices)
  log.hands.pop()
  assert.equal(ask(log).length, 1)
  log.hands[0].evidence.low.watts = 499
  assert.deepEqual(ask(log), [])
})
test('the full retained window can contribute, but gaps, future dates, partial reconnection and crossed worlds cannot', () => {
  const logs = Array.from({ length: 14 }, (_, i) => night(now - (i + 1) * 60_000))
  const all = dilemmas([...logs].reverse().concat(logs), links, now)
  assert.equal(all.length, 28)
  assert.equal(all[0].started, logs[0].started)
  assert.equal(all.at(-1).started, logs.at(-1).started)
  assert.deepEqual(dilemmas(logs, [], now), [])
  assert.deepEqual(dilemmas(logs, links.slice(1), now), [])
  assert.deepEqual(ask(night(now)), [])
  for (const perturb of [
    (l) => (l.public = true),
    (l) => delete l.ended,
    (l) => (l.interrupted = true),
    (l) => l.suspensions++,
    (l) => delete l.hands[0].evidence,
    (l) => delete l.hands[1].evidence.closing,
    (l) => (l.hands[1].live = false),
    (l) => l.hands[0].totals.gaps++,
    (l) => l.hands[1].evidence.first++,
    (l) => l.hands[0].evidence.covered--,
    (l) => (l.hands[0].evidence.closing.world = '2-99'),
    (l) => (l.hands[0].evidence.closing.at = l.started),
    (l) => (l.hands[0].totals.mine = 0),
  ]) {
    const log = night()
    perturb(log)
    assert.deepEqual(ask(log), [], String(perturb))
  }
})
test('unknown power cannot teach Breath, while two measured credits can teach Company', () => {
  const log = night()
  log.hands[1].totals.mine = 1
  delete log.hands[0].evidence.low
  assert.deepEqual(
    ask(log).map((s) => s.question),
    [{ origin: 'dream', kept: 'together', other: 'heat', grade: 'missed' }],
  )
  const split = night()
  split.hands[1].totals.refine = 1
  split.hands[1].evidence.low.watts = -50
  assert.deepEqual(
    ask(split).map((s) => s.question.grade),
    ['mixed', 'mixed'],
  )
  split.hands[1].evidence.low.watts = 510
  assert.deepEqual(ask(split), [])
})
test('a listener can hear both sides without leaking the first recommendation, then give a contrary answer', () => {
  const before = calls(lesson, lesson)
  assert.deepEqual(before, calls(lesson, { ...lesson, first: 'breath' }))
  assert.deepEqual(before.answers, [])
  assert.deepEqual(
    before.sides.map((b) => [b.cue, b.slot]),
    [
      ['steady', 0],
      ['ready', 0],
      ['refine', 1],
      ['stalled', 1],
    ],
  )
  const branch = answerTo(lesson, 'breath', lesson)
  assert.deepEqual(branch, { ...lesson, latest: 'breath' })
  const next = answerTo(branch, 'heat', branch)
  assert.deepEqual(next, { ...lesson, latest: 'heat' })
  assert.deepEqual(
    calls(branch, branch, 'heat').answers.map((b) => b.value),
    ['heat', 'breath', 'heat'],
  )
  assert.equal(answerTo(sample, 'heat', sample).origin, 'rehearsal')
  assert.throws(() => answerTo(lesson, 'together'))
  assert.throws(() => answerTo(lesson, 'breath', sample))
})
test('all possible declarations round trip in bounded ASCII and serialize only the fixed vocabulary', async () => {
  for (const kept of values)
    for (const other of values) {
      if (kept === other) continue
      for (const grade of other === 'breath' ? ['missed', 'mixed'] : ['missed'])
        for (const origin of ['dream', 'rehearsal'])
          for (const first of [kept, other])
            for (const last of [undefined, kept, other]) {
              const item = { origin, kept, other, grade, first, ...(last ? { latest: last } : {}) }
              const raw = encodeLesson({ ...item, private: 'nothing' })
              assert.ok(Buffer.byteLength(raw) <= lessonLimit)
              assert.deepEqual(await openLesson(new Blob([raw])), item)
              const local = encodeKept({ lesson: item, answer: other })
              assert.deepEqual(decodeKept(local), { lesson: item, answer: other })
              assert.equal(decodeLesson(local), undefined)
            }
    }
})
test('padding, dormant commands, hidden bytes, arbitrary data and impossible results stay outside the story', async () => {
  const good = encodeLesson(lesson)
  for (const raw of [
    {},
    '',
    good + ' ',
    ' ' + good,
    good + '\n',
    good.replace('heat', 'he\\u0061t'),
    good.replace('null', '{}'),
    good.replace('null', '"together"'),
    good.replace('null', '"heat","name"'),
    good.replace('missed', 'mixed'),
    good.replace('heat', 'breath'),
    good.replace('breath', '__proto__'),
    good.replace('dream', 'trusted'),
    JSON.stringify({ order: 'mine', question: good }),
    good.replace('null', '["mine"]'),
    good.repeat(4),
  ])
    assert.equal(decodeLesson(raw), undefined)
  for (const prefix of [[0xef, 0xbb, 0xbf], [0], [0xf0, 0x8f]])
    assert.equal(await openLesson(new Blob([Uint8Array.from(prefix), good])), undefined)
  assert.equal(
    await openLesson({ size: 1, arrayBuffer: async () => new TextEncoder().encode(good).buffer }),
    undefined,
  )
  assert.equal(
    await openLesson({
      size: 1,
      arrayBuffer: async () => {
        throw Error('denied')
      },
    }),
    undefined,
  )
})
test('local answer storage cannot replace an unfamiliar or changed copy or write to a promise', () => {
  const data = new Map([
    ['echo.continuity.gift.v1', 'old'],
    ['echo.purpose.promise.1.test.1-7001', 'steady'],
  ])
  const db = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  }
  const a = encodeKept({ lesson, answer: 'heat' })
  const b = encodeKept({ lesson, answer: 'breath' })
  assert.equal(readLesson(db), null)
  assert.equal(writeLesson(null, a, db), true)
  assert.equal(writeLesson(null, b, db), false)
  assert.equal(writeLesson(a, '{}', db), false)
  assert.equal(writeLesson(a, b, db), true)
  assert.equal(writeLesson(a, null, db), false)
  assert.equal(writeLesson(b, null, db), true)
  assert.deepEqual([...data.values()], ['old', 'steady'])
  data.set(lessonSlot, 'corrupt')
  assert.equal(readLesson(db), undefined)
  assert.equal(writeLesson(null, a, db), false)
  assert.equal(writeLesson('corrupt', null, db), false)
  db.getItem = () => {
    throw Error('denied')
  }
  assert.equal(writeLesson(a, null, db), false)
  assert.equal(readLesson(db), undefined)
})
