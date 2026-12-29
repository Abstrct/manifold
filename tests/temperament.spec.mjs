import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const modules = {}
for (const name of ['will', 'lived', 'temper', 'continuity-weave', 'temperament-memory', 'temperament-path']) {
  const file = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const entry = ts.transpileModule(file, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(entry.outputText, ['exports', 'require'])(api, (path) => {
    assert.ok(Object.hasOwn(modules, path), path)
    return modules[path]
  })
  modules['./' + name] = api
}
const { feel, restoreWill, openingBounds, embody, tendencies, maxHands } = modules['./will']
const { rememberDays } = modules['./lived']
const { birth, episodes } = modules['./temperament-memory']
const { traceHand, examplePath, revise } = modules['./temperament-path']
const now = Date.UTC(2026, 11, 29, 12, 0, 0)
const parent = '1-100',
  child = '1-101'
function life() {
  const hands = [parent, child].map((id, slot) =>
    feel(
      id,
      slot,
      {
        id,
        name: slot ? 'Sky' : 'Soil',
        planetId: '2-' + (slot + 1),
        planetOre: 7,
        ore: 0,
        mine: {},
        refine: { solvedToday: false },
        capacity: 5000,
        load: 100,
        structs: [],
        powerVerified: true,
      },
      undefined,
      0,
      false,
    ),
  )
  const self = restoreWill({
    roles: { [child]: 'mine' },
    ancestry: { [child]: { parent, inherited: 'mine', born: now - 9000 } },
  })
  const m = {
    identities: hands.map((h) => ({ playerId: h.id })),
    daylight: { marks: [] },
    campaign: { records: [] },
    chronicle: { ledger: { preserved: [] } },
    memories: [],
    preview: false,
  }
  const history = tendencies([parent, child], [], [])
  return { linked: true, now, hands, self, m, nights: [], history, bounds: { ...openingBounds } }
}
function trace(b) {
  b.choice = embody(b.self, b.hands, b.history, b.bounds)
  return traceHand(b, b.hands[1], episodes(b, child))
}
const titles = (p) => p.stages.map((s) => s.answer)
const notes = (p) => p.stages.flatMap((s) => s.notes)
test('the birth, same-body comparison and future calling can disagree for a measured reason', () => {
  const b = life()
  b.m.daylight.marks = [
    { hand: child, kind: 'visit', at: now - 20 },
    { hand: child, kind: 'visit', at: now - 70 },
  ]
  b.history = rememberDays(b.history, b.m.daylight.marks)
  const before = JSON.stringify(b.self)
  const path = trace(b)
  assert.deepEqual(titles(path), ['Extractor', 'Visits', 'Extractor', 'Guardian', 'Extractor'])
  assert.deepEqual(
    notes(path).map((n) => [n.call || n.effect, n.slot]),
    [
      ['Soil', 0],
      ['Sky', 1],
      ['mine', 1],
      ['visitor', 1],
      ['mine', 1],
      ['charge', 1],
      ['mine', 1],
    ],
  )
  assert.ok(path.changed)
  assert.equal(JSON.stringify(b.self), before)
  b.self.roles = revise(b.self.roles, child, 'mine', undefined)
  assert.equal(titles(trace(b)).at(-1), 'Guardian')
  b.bounds.learn = false
  assert.equal(titles(trace(b)).at(-1), 'Open')
  b.self.roles[child] = 'mine'
  b.hands[1].status = 'visitor'
  assert.equal(trace(b).changed, false)
  assert.equal(titles(trace(b)).at(-1), 'Guardian')
  assert.match(trace(b).after, /protection/)
  b.self.weights.Silence = 100
  assert.equal(titles(trace(b)).at(-1), 'Still')
})
test('ore and present danger are not mistaken for learning, and a decisive memory has the right evidence', () => {
  const b = life()
  b.hands[1].body.ore = 1
  b.history[child].mine = 3
  assert.equal(trace(b).changed, false)
  assert.deepEqual(titles(trace(b)).slice(2, 4), ['Refiner', 'Refiner'])
  b.hands[1].body.ore = 0
  b.history[child].refine = 4
  assert.equal(trace(b).changed, true)
  assert.deepEqual(titles(trace(b)).slice(1, 4), ['Heat', 'Extractor', 'Refiner'])
  b.self.weights.Dominate = 90
  Object.assign(b.history[child], { returning: 2, visits: 2 })
  assert.deepEqual(titles(trace(b)).slice(1, 4), ['Return', 'Extractor', 'Hunter'])
  b.history[child].losses = 1
  assert.deepEqual(titles(trace(b)).slice(1, 4), ['Loss', 'Extractor', 'Guardian'])
})
test('absent hands keep their place, and a circular or future family cannot invent a birth', () => {
  const b = life()
  b.hands[0].body = undefined
  assert.deepEqual(
    notes(trace(b))
      .filter((n) => n.call)
      .map((n) => n.call),
    ['Sky'],
  )
  b.hands[1].body = undefined
  assert.deepEqual(titles(trace(b)).slice(2), ['Unknown', 'Unknown', 'Out of reach'])
  assert.equal(notes(trace(b)).filter((n) => n.call).length, 0)
  b.self.ancestry[parent] = { parent: child, inherited: 'refine', born: now - 11_000 }
  assert.equal(birth(b, b.hands[1]), undefined)
  assert.deepEqual(episodes(b), [])
  delete b.self.ancestry[parent]
  b.self.ancestry[child].born = now + 20000
  assert.equal(birth(b, b.hands[1]), undefined)
  b.self.ancestry[child].born = now - 9000
  b.m.identities = Array.from({ length: maxHands }, () => ({ playerId: parent })).concat({ playerId: child })
  b.hands[1] = life().hands[1]
  assert.equal(titles(trace(b)).at(-1), 'Beyond reach')
})
test('multi-point hull damage leaves one trace and no invented count of blows', () => {
  const b = life()
  b.nights = [
    {
      public: false,
      started: now - 1200,
      ended: now - 100,
      last: now - 100,
      hands: [{ playerId: child, live: false, totals: { mine: 0, refine: 0, visits: 0, gaps: 1, damage: 19 } }],
    },
  ]
  b.history = rememberDays(tendencies([parent, child], b.nights, []), [
    { hand: child, unit: '5-1', kind: 'hurt', at: now - 600 },
  ])
  const path = trace(b)
  assert.equal(path.evidence, 'I remember hull damage.')
  assert.deepEqual(titles(path).slice(1, 4), ['Impact', 'Extractor', 'Guardian'])
  assert.equal(episodes(b)[0].call, 'Dream with gaps')
  assert.equal(episodes(b, child)[0].effect, 'lost')
})
test('a reported return keeps the departure date and the same encounter cannot be counted twice', () => {
  const b = life()
  const raid = {
    id: 'flight-A',
    actor: { id: child },
    time: now - 35,
    disposition: 'returned',
    destination: '2-700',
    report: { outcome: 'won', ore: 1 },
  }
  b.m.campaign.records = [
    { ...raid, disposition: 'unknown' },
    raid,
    { ...raid },
    { ...raid, id: 'another', report: { outcome: 'lost', ore: 2 } },
  ]
  const reports = episodes(b).filter((e) => e.effect?.startsWith('raid'))
  assert.equal(reports.length, 1)
  assert.equal(reports[0].at, raid.time)
  assert.equal(reports[0].slot, 1)
  assert.match(reports[0].detail, /departure/)
  assert.equal(episodes(b, parent).length, 0)
  b.hands.splice(0, 1)
  const born = episodes(b, child).find((e) => e.effect === 'newborn')
  assert.equal(born.detail, 'My first calling · Extractor')
  assert.doesNotMatch(born.spoken, /Soil/)
})
test('a single hand can reach earlier than the whole-mind limit and private text is never a spoken cue', () => {
  const b = life()
  b.m.daylight.marks = Array.from({ length: 90 }, (_, i) => ({ kind: 'mine', hand: parent, at: now - i - 1 }))
  b.m.daylight.marks.push(
    { kind: 'refine', hand: child, at: now - 100 },
    { kind: 'mine', hand: child, at: now + 11_000 },
  )
  b.m.chronicle.ledger.preserved = [
    {
      playerId: child,
      time: new Date(now - 550).toISOString(),
      label: 'Private label',
      detail: 'Secret thought',
    },
  ]
  assert.equal(episodes(b).length, 80)
  const one = episodes(b, child)
  assert.deepEqual(
    one.map((e) => e.effect),
    ['refined', 'bearing', 'newborn'],
  )
  assert.ok(one.every((e) => e.hand === child && e.slot === 1))
  assert.match(one[1].note, /Secret thought/)
  assert.doesNotMatch(
    JSON.stringify(one[1], (k, v) => (k === 'note' ? undefined : v)),
    /Secret thought|Private label/,
  )
  assert.equal(trace(b).stages[1].notes[0].effect, 'refined')
})
test('whole-mind choices and Dreams have no invented hand, private and public records stay distinct', () => {
  const b = life()
  b.self.moments.push({ at: now - 1, purpose: 'sanctuary', hands: 2, weights: b.self.weights })
  const night = {
    public: false,
    ended: now,
    last: now - 3,
    hands: [
      { playerId: child, live: true, totals: { mine: 1, refine: 2 } },
      { playerId: parent, live: true, totals: { mine: 23, refine: 58 } },
    ],
  }
  b.nights = [night, { ...night, public: true }]
  const whole = episodes(b)
  assert.deepEqual(
    whole.map((e) => e.call),
    ['Sanctuary · Longing', 'Dream', undefined],
  )
  assert.equal(whole[0].slot, undefined)
  assert.equal(whole[1].slot, undefined)
  assert.match(whole[1].detail, /24 cuts · 60 refining steps/)
  const single = episodes(b, child)
  assert.equal(single.length, 2)
  assert.match(single[0].detail, /1 cut · 2 refining steps/)
  assert.equal(single[0].slot, 1)
  night.interrupted = true
  assert.equal(episodes(b, child)[0].effect, 'lost')
  b.linked = false
  assert.equal(trace(b), undefined)
  assert.deepEqual(
    episodes(b).map((e) => e.call),
    ['Sanctuary · Longing', 'Public Dream'],
  )
  assert.equal(episodes(b, child).length, 0)
})
test('the two rehearsed answers end differently and role undo cannot overwrite a later local choice', () => {
  const a = examplePath(false),
    b = examplePath(true)
  assert.ok(a.rehearsal && b.rehearsal)
  assert.deepEqual(a.stages.slice(0, 4), b.stages.slice(0, 4))
  assert.equal(titles(a).at(-1), 'Extractor')
  assert.equal(titles(b).at(-1), 'Guardian')
  const fixed = { [child]: 'mine', [parent]: 'guard' }
  const revised = revise(fixed, child, 'mine', 'refine')
  assert.deepEqual(revise(revised, child, 'refine', 'mine'), fixed)
  assert.equal(revise({ ...revised, [child]: 'hunt' }, child, 'refine', 'mine'), undefined)
  const full = Object.fromEntries(Array.from({ length: maxHands }, (_, i) => ['1-' + (i + 1), 'mine']))
  assert.equal(revise(full, '1-2077', undefined, 'mine'), undefined)
  assert.equal(revise({}, '__proto__', undefined, 'mine'), undefined)
})
