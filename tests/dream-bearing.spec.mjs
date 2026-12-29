import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const modules = {}
const felt = []
const records = new Map()
for (const name of [
  'sonify',
  'perception',
  'dream-log',
  'dream-tides',
  'dream-archive',
  'dream-return',
  'dream-memory',
  'dream-sound',
  'contact',
  'ore-memory',
  'dream-bearing',
]) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(outputText, ['exports', 'require', 'navigator', 'localStorage'])(
    api,
    (path) => {
      assert.ok(modules[path], path)
      return modules[path]
    },
    { vibrate: (pattern) => felt.push(pattern) },
    {
      getItem: (k) => records.get(k) ?? null,
      setItem: (k, v) => records.set(k, v),
      removeItem: (k) => records.delete(k),
    },
  )
  modules['./' + name] = api
}
const { sampleRate, taps, bearing } = modules['./sonify']
const { NightField, tuneNight, usualNight, dreamPCM, memoryTouch } = modules['./dream-sound']
const { beginDream, observeDream, endDream, restoreDream } = modules['./dream-log']
const { nightLibrary, readNights, saveNight, forgetNights } = modules['./dream-archive']
const {
  returningNights,
  dreamLock,
  ageOf,
  heard,
  forgetHearing,
  unread,
  askForMorning,
  requestedMorning,
  morningGains,
} = modules['./dream-return']
const { answers, handMemory, morningPhrases, heldSteady } = modules['./dream-bearing']
const [base] = JSON.parse(readFileSync(new URL('../src/echoes.json', import.meta.url), 'utf8'))
const hands = Array.from({ length: 33 }, (_, i) => ({
  ...base,
  id: '1-' + (i + 1),
  planetId: '2-' + (i + 1),
  planetName: i === 2 ? 'Hearth' : 'Hand ' + (i + 1),
  powerVerified: true,
  ore: 2,
  observedAt: 98000,
  refine: { ...base.refine, progress: 1, required: 6, structId: '5-33' },
}))
const later = () => hands.map((p) => ({ ...p, height: p.height + 1, observedAt: 124900 }))
const read = (players, absent = []) => ({
  identities: players.map(({ id }) => ({ playerId: id })),
  bodies: players,
  preview: false,
  memories: [],
  tasks: {},
  chronicle: { records: [] },
  state: {
    player: players[0],
    bodies: Object.fromEntries(players.map((p) => [p.id, p])),
    bodyStatus: Object.fromEntries(players.map((p) => [p.id, absent.includes(p.id) ? 'stale' : 'live'])),
  },
})
const start = () => beginDream(read(hands), 100000, 180000, false)
const close = (after, absent) => endDream(observeDream(start(), read(after, absent), 125000), 125000)

test('one hand speaks first at dawn, while all thirty-three keep their location and actual readings', () => {
  const people = later()
  people[0].visitor = '9-778'
  people[1].refine = { ...people[1].refine, progress: 2, solvedToday: true }
  people[2].structs = people[2].structs.map((s, i) => (i ? s : { ...s, hp: s.hp - 1 }))
  people[2].capacity = 600
  people[2].ore = 3
  const saved = close(people)
  const stored = restoreDream(JSON.parse(JSON.stringify(saved)))
  assert.deepEqual(saved, stored)
  const rows = answers(stored)
  assert.equal(rows.length, 33)
  assert.deepEqual(
    rows.slice(0, 3).map((r) => [r.hand.slot, r.state, r.emphasis]),
    [
      [2, 'impact', 3],
      [0, 'visitor', 2],
      [1, 'refine', 1],
    ],
  )
  const focus = handMemory(stored, rows[0])
  assert.deepEqual(
    focus.map((c) => c.kind),
    ['reading', 'change', 'reading'],
  )
  assert.deepEqual(
    focus.map((c) => c.emphasis),
    [0, 3, 0],
  )
  assert.ok(focus.every((c) => c.slot === 2))
  assert.match(focus[0].detail, /2 stored/)
  assert.match(focus[1].title, /hull damage/)
  assert.match(focus[2].detail, /3 stored.*25 W free/)
  assert.match(focus[2].spoken, /3 ore stored.*25 watts free/)
  assert.match(handMemory(stored, rows[2]).at(-1).spoken, /Refining, 2 of 6/)
  assert.equal(focus[0].at, 98000)
  assert.equal(focus[2].at, 124900)
  const report = morningPhrases(stored, rows)
  assert.equal(report[0].emphasis, 3)
  assert.equal(report[0].voices.length, 33)
  assert.equal(report[0].voices.find((v) => v.slot === 2).capacity, hands[2].capacity)
  assert.equal(report.at(-1).voices.find((v) => v.slot === 2).capacity, 600)
  assert.match(report[0].spoken, /Hearth.*3 taps.*damage/)
  assert.equal(report.at(-1).voices.length, 33)
  assert.equal(heldSteady(stored, rows), false)
})
test('a quiet night needs two readings at every bearing, complete contact and no unseen reports', () => {
  const saved = close(later())
  assert.equal(heldSteady(saved, answers(saved)), true)
  const summary = morningPhrases(saved, answers(saved))
  assert.equal(summary[0].title, 'The quiet held')
  assert.equal(summary[0].voices.length, 33)
  const once = close(hands)
  assert.equal(heldSteady(once, answers(once)), false)
  const broken = close(later(), ['1-1'])
  assert.equal(heldSteady(broken, answers(broken)), false)
  const fading = handMemory(broken, answers(broken)[0])
  assert.deepEqual(
    fading.map((c) => c.kind),
    ['reading', 'change'],
  )
  assert.equal(fading.at(-1).state, 'lost')
  for (const patch of [{ discarded: 1 }, { interrupted: true }, { suspensions: 1 }])
    assert.equal(heldSteady({ ...saved, ...patch }, answers(saved)), false)
})
test('old nights stay readable without inventing endpoints, and unverified power leaves a blank', () => {
  const next = later()
  next[0].powerVerified = false
  next[0].load = 9e8
  const saved = close(next)
  assert.equal(saved.hands[0].evidence.closing.watts, undefined)
  const legacy = structuredClone(saved)
  for (const h of legacy.hands) {
    delete h.evidence.opening
    delete h.evidence.closing
  }
  const restored = restoreDream(legacy)
  assert.deepEqual(restored, legacy)
  assert.equal(heldSteady(restored, answers(restored)), false)
  assert.ok(answers(restored).every((row) => handMemory(restored, row).every((c) => c.kind !== 'reading')))
  for (const patch of [
    { world: 'wrong' },
    { state: 'lost' },
    { at: 130000 },
    { alpha: -1 },
    { ore: 2.5 },
    { watts: Infinity },
    { refine: [7, 6] },
  ]) {
    const corrupted = structuredClone(saved)
    Object.assign(corrupted.hands[0].evidence.closing, patch)
    assert.equal(restoreDream(corrupted), null)
  }
  const raw = structuredClone(saved)
  raw.hands[0].evidence.closing.secret = 'untrusted'
  assert.deepEqual(restoreDream(raw), saved)
})

test('severity is counted after the bearing with bounded sound, even in mono', () => {
  const energy = (pcm, a, b) =>
    pcm.slice(Math.round(a * sampleRate), Math.round(b * sampleRate)).reduce((n, v) => n + v * v, 0)
  for (const [state, n] of [
    ['mine', 1],
    ['interruption', 2],
    ['impact', 3],
    ['lost', 3],
  ]) {
    const pcm = dreamPCM(state, 3, n)
    const ordinary = dreamPCM(state, 3)
    const prefix = Math.round(0.51 * sampleRate)
    assert.deepEqual(pcm.slice(0, prefix), ordinary.slice(0, prefix))
    assert.ok(pcm.every((sample) => Math.abs(sample) < 0.34))
    assert.equal(energy(pcm, 0.52, 0.64), 0)
    for (let i = 0; i < n; i++) {
      const start = 0.65 + (i * 0.9) / n
      const mid = start + 0.45 / n
      assert.ok(energy(pcm, mid - 0.025, mid + 0.025) > 0.15)
      assert.ok(energy(pcm, start - 0.005, start + 0.005) < 0.001)
    }
    assert.equal(energy(pcm, 1.55, 1.65), 0)
    for (const slot of [0, 1, 2, 32]) {
      const tactile = memoryTouch(slot, n).filter((_, i) => i % 2 === 0)
      assert.equal(tactile.filter((v) => v === 22).length, taps(slot))
      assert.equal(tactile.filter((v) => v === 132).length, n)
    }
  }
})

test('tuning never restarts a live hand, raises its gain above the original, or vibrates during sleep', () => {
  assert.deepEqual(tuneNight(null), usualNight)
  assert.deepEqual(tuneNight({ seconds: 1, depth: 1, work: -5, rest: Infinity }), {
    seconds: 5,
    depth: 0.35,
    work: 0.1,
    rest: 1,
  })
  const param = () => ({
    value: 0,
    ramps: [],
    setTargetAtTime(value, _, duration) {
      this.value = value
      this.ramps.push({ value, duration })
    },
  })
  const node = (fields = {}) => ({
    connect(target) {
      return (this.target = target)
    },
    disconnect() {},
    start() {},
    stop() {},
    ...fields,
  })
  const ctx = {
    currentTime: 1,
    sources: [],
    oscillators: [],
    createBuffer: (_, n) => ({ getChannelData: () => new Float32Array(n) }),
    createGain: () => node({ gain: param() }),
    createStereoPanner: () => node({ pan: param() }),
    createBufferSource() {
      const source = node({ playbackRate: param() })
      this.sources.push(source)
      return source
    },
    createOscillator() {
      const source = node({ frequency: param() })
      this.oscillators.push(source)
      return source
    },
  }
  const field = new NightField(ctx, node())
  const settings = { warmth: 1, width: 1, pitch: 1, active: true, haptics: true, level: 0.5, ambience: 0.6 }
  const voices = hands.map((p, slot) => ({
    slot,
    load: p.load,
    capacity: p.capacity,
    state: slot % 2 ? 'mine' : 'rest',
  }))
  field.update(voices, settings)
  const original = ctx.sources.map((s) => s.target.gain.value)
  const tuning = { seconds: 11, depth: 0.3, work: 0.5, rest: 0.22 }
  for (let i = 0; i < 300; i++)
    field.update(
      voices.map((v) => ({ ...v, tuning })),
      settings,
    )
  assert.equal(ctx.sources.length, 33)
  assert.equal(ctx.oscillators.length, 1)
  assert.equal(ctx.oscillators[0].frequency.value, 1 / 11)
  assert.equal(ctx.oscillators[0].frequency.ramps.length, 1)
  for (const [i, s] of ctx.sources.entries()) {
    assert.equal(s.target.target.pan.value, bearing(i))
    assert.equal(s.target.gain.value, original[i] * (i % 2 ? 0.5 : 0.22))
    assert.equal(s.target.gain.ramps.length, 2)
    assert.ok(s.target.gain.ramps.every((r) => r.duration > 0.45))
  }
  assert.equal(ctx.sources[0].target.target.target.gain.value + ctx.oscillators[0].target.gain.value, 1)
  field.update([], settings)
  field.recall(2, 'mine', settings)
  field.recall(2, 'interruption', { ...settings, haptics: false }, 2)
  assert.deepEqual(felt, [])
  field.recall(2, 'impact', settings, 3)
  assert.deepEqual(felt, [memoryTouch(2, 3)])
  const start = ctx.sources.length
  field.tide(voices.map((v) => v.slot).reverse(), settings)
  const spread = ctx.sources.slice(start)
  assert.equal(spread.length, 8)
  assert.ok(spread.every((s) => !s.loop && s.target.gain.value < 0.18))
  const pan = spread.map((s) => s.target.target.pan.value)
  assert.deepEqual(
    pan,
    [...pan].sort((a, b) => a - b),
  )
  assert.ok(pan[0] < -0.7 && pan.at(-1) > 0.7)
  field.update(null, settings)
  assert.ok(spread.every((s) => s.target.gain.value === 0))
  assert.deepEqual(felt, [memoryTouch(2, 3)])

  // The larger work queue uses the same field. No second voice appears
  // when a later hand is admitted, and unchanged readings queue no ramps.
  const wide = Array.from({ length: 128 }, (_, slot) => ({ ...voices[slot % 33], slot }))
  const offset = ctx.sources.length
  for (let i = 0; i < 120; i++) field.update(wide, settings)
  const motors = ctx.sources.slice(offset)
  assert.equal(motors.length, 128)
  assert.ok(motors.every((v, i) => v.target.target.pan.value === bearing(i) && v.target.gain.ramps.length === 1))
  const last = motors.at(-1)
  field.update(wide.with(127, { ...wide.at(-1), state: 'refine' }), settings)
  assert.equal(ctx.sources.length, offset + 129)
  assert.equal(last.target.gain.value, 0)
  assert.equal(ctx.sources.at(-1).target.target.pan.value, bearing(127))
  field.update(null, settings)
  assert.ok(ctx.sources.slice(offset).every((v) => v.target.gain.value === 0))
  assert.deepEqual(felt, [memoryTouch(2, 3)])
})

test('the night gathers only neighboring ordinary power readings, keeps each interruption and leaves the recording untouched', () => {
  const { tides } = modules['./dream-tides']
  const step = (slot, at, state = 'rest', kind = 'power') => ({
    slot,
    at,
    state,
    kind,
    playerId: '1-' + slot,
    title: 'Power',
    detail: '',
  })
  const group = [step(1, 1000), step(2, 1000), step(3, 61000), step(3, 61000)]
  const once = [step(1, 0), step(1, 1), step(2, 1)]
  assert.deepEqual(tides(once), once)
  const separated = [step(1, 0), step(2, 60000), step(3, 60001)]
  assert.deepEqual(tides(separated), separated)
  const next = [step(2, 62000), step(3, 64000), step(5, 64000)]
  for (const special of [
    step(5, 61000, 'blocked'),
    step(4, 61000, 'credit', 'mine'),
    step(3, 61000, 'visitor'),
    step(-1, 61000, 'lost', 'gap'),
    step(3, 61000, 'rest', 'stores'),
  ]) {
    const input = [...group, special, ...next]
    const saved = structuredClone(input)
    const result = tides(input)
    assert.deepEqual(input, saved)
    assert.equal(result.length, 3)
    assert.equal(result[1], special)
    assert.equal(result[0].readings, 4)
    assert.deepEqual(result[0].tide, [1, 2, 3])
    assert.deepEqual(result[2].tide, [2, 3, 5])
    assert.equal(result[2].at, 62000)
  }
})

test('reordered hands find the same memory and a missing hand keeps the entire recording private', () => {
  records.clear()
  const reverse = read([...hands].reverse())
  const partial = read(hands.slice(0, 32))
  const legacy = close(later())
  for (const h of legacy.hands) delete h.evidence
  const newer = endDream(beginDream(reverse, 133000, 201000, false), 133000)
  assert.ok(saveNight(hands[0].id, legacy, true))
  assert.ok(saveNight(hands.at(-1).id, newer, true))
  assert.deepEqual(readNights(reverse), [newer, legacy])
  assert.deepEqual(readNights(read(hands)), [newer, legacy])
  assert.deepEqual(readNights({ preview: true, identities: [] }), [])
  assert.deepEqual(readNights({ ...reverse, preview: true }), [])
  assert.deepEqual(readNights(partial), [])
  assert.equal(nightLibrary(partial).incomplete, true)
  assert.ok(forgetNights(partial))
  assert.deepEqual(readNights(reverse), [newer, legacy])
  assert.ok(forgetNights(reverse, legacy.started))
  assert.deepEqual(readNights(reverse), [newer])
  assert.ok(forgetNights(read(hands)))
  assert.equal(records.size, 0)
})

test('only a released stable writer can yield an interrupted memory, never by writing it back', async () => {
  records.clear()
  const reverse = read([...hands].reverse())
  const active = start()
  const root = hands[0].id
  assert.ok(saveNight(root, active, true))
  const before = [...records]
  assert.deepEqual(readNights(reverse), [])
  for (const writer of ['pending', 'held']) {
    const locked = await returningNights(reverse, {
      query: () => ({ held: [], [writer]: [{ name: dreamLock(root) }] }),
    })
    assert.equal(locked.status.watching, true)
    assert.deepEqual(locked.nights, [])
  }
  for (const locks of [
    undefined,
    {},
    {
      query() {
        throw new Error('Denied')
      },
    },
  ]) {
    const unknown = await returningNights(reverse, locks)
    assert.equal(unknown.status.unconfirmed, true)
    assert.deepEqual(unknown.nights, [])
  }
  const free = await returningNights(reverse, { query: async () => ({ held: [], pending: [] }) })
  assert.deepEqual(free.nights, [endDream(restoreDream(JSON.parse(before[0][1])), active.last, true)])
  assert.equal(free.nights[0].last, active.last)
  assert.deepEqual([...records], before)
  const progress = observeDream(active, read(later()), 125000)
  const changed = await returningNights(reverse, {
    query: () => {
      saveNight(root, progress)
      return { held: [], pending: [] }
    },
  })
  assert.equal(changed.status.watching, true)
  assert.deepEqual(changed.nights, [])
  const finished = endDream(progress, 125000)
  const closing = await returningNights(reverse, {
    query: () => {
      saveNight(root, finished)
      return { held: [{ name: dreamLock(root) }], pending: [] }
    },
  })
  assert.deepEqual(closing.nights, [finished])
})

test('one-shot recall is roster-bound and stale or future watches stay out of the new morning cue', () => {
  records.clear()
  const m = read(hands)
  const reverse = read([...hands].reverse())
  const now = Date.now()
  const log = { ...close(later()), started: now - 40000, last: now - 10000, ended: now - 10000 }
  assert.equal(ageOf(log, log.last - 5001), 'future')
  assert.equal(ageOf(log, log.last + 86399999), 'recent')
  assert.equal(ageOf(log, log.last + 86400000), 'older')
  assert.equal(unread(log, log.last + 86400000), false)
  assert.equal(unread(log, log.last - 5001), false)
  assert.equal(unread(log), true)
  askForMorning(m, log)
  assert.equal(requestedMorning(read(hands.slice(1)), [log]), undefined)
  assert.equal(requestedMorning(m, [log]), undefined)
  askForMorning(m, log)
  assert.equal(requestedMorning(reverse, [log]), log)
  assert.equal(requestedMorning(reverse, [log]), undefined)
  heard(log)
  assert.equal(unread(log), false)
  assert.equal(unread({ ...log, public: true }), true)
  assert.equal(unread({ ...log, started: log.started + 1 }), true)
  assert.equal(unread({ ...log, ended: undefined }), false)
  forgetHearing({ ...log, started: log.started - 1 })
  assert.equal(unread(log), false)
  forgetHearing(log)
  assert.equal(records.size, 0)
})

test('credit and net balance stay separate in the morning cue and older nights keep unknown fields', () => {
  records.clear()
  const m = read(hands)
  const first = close(later())
  assert.match(morningGains(first), /No production step/)
  Object.assign(first.hands[1].totals, { mine: 1, refine: 2, ore: -1, alpha: 0.2 })
  assert.equal(morningGains(first), '1 mining step · 2 refining steps · Net stores -1 ore · +0.2 g Alpha')
  const root = hands[0].id
  const primary = 'echo.dream.v1.' + root
  const history = 'echo.dream.archive.v1.' + root
  const broken = '{future-v2'
  records.set(primary, broken)
  assert.equal(nightLibrary(m).unreadable, true)
  assert.equal(saveNight(root, start(), true), false)
  assert.equal(records.get(primary), broken)
  records.set(primary, JSON.stringify(first))
  const second = endDream(beginDream(m, 131000, 150000, false), 131000)
  const unknown = { revision: 42, unparsed: 'keep' }
  records.set(history, JSON.stringify([unknown, { ...first, priorField: 'also keep' }, second]))
  assert.equal(saveNight(root, second, true), false)
  assert.equal(JSON.parse(records.get(primary)).started, first.started)
  assert.ok(forgetNights(m, second.started))
  assert.deepEqual(JSON.parse(records.get(history)), [unknown, { ...first, priorField: 'also keep' }])
})
