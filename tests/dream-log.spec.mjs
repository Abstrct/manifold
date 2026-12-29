import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function load(name, perception, recorder, storage) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(outputText, ['exports', 'require', 'localStorage'])(
    api,
    (path) => {
      if (path === './dream-log') return recorder
      assert.equal(path, './perception')
      return perception
    },
    storage,
  )
  return api
}
const perception = load('perception')
const recorder = load('dream-log', perception)
const { beginDream, observeDream, endDream, restoreDream, dreamSummary, dreamVoices, DREAM_GAP_MS } = recorder
const { summarizeNight, distillNight, passageLimit, morningLimit } = load('dream-memory', perception, recorder)
const [echo] = JSON.parse(readFileSync(new URL('../src/echoes.json', import.meta.url), 'utf8'))
const a = {
  ...echo,
  deadline: 60,
  windowSeconds: 60,
  observedAt: 900,
  mine: { ...echo.mine, structId: '5-9' },
  refine: { ...echo.refine, structId: '5-10' },
}
function mind(players = [a], publicOnly = false) {
  return {
    identities: publicOnly ? [] : players.map((p) => ({ playerId: p.id, address: 'private' })),
    preview: publicOnly,
    bodies: players,
    tasks: {},
    memories: [],
    chronicle: { records: [] },
    state: {
      player: players[0],
      bodies: Object.fromEntries(players.map((p) => [p.id, p])),
      bodyStatus: Object.fromEntries(players.map((p) => [p.id, 'live'])),
    },
  }
}
const start = (m = mind()) => beginDream(m, 1000, 100_000_000, true)
function largeMind(size, workers = 2) {
  const hands = Array.from({ length: size }, (_, i) => ({ ...a, id: '1-' + (i + 71000), name: 'World ' + i }))
  const m = mind(hands)
  m.conductor = { rows: hands.slice(0, 33).map((p) => ({ id: p.id })), options: { workers } }
  return m
}
const kinds = (log) => log.moments.map((e) => e.kind)
const event = (id, label, detail, at = 1500) => ({
  id,
  label,
  detail,
  time: new Date(at).toISOString(),
  height: a.height,
  playerId: a.id,
  planetId: a.planetId,
  structId: '5-9',
})

test('33 stable bearings omit unlinked seats, react to real jobs and keep totals separate', () => {
  perception.reserveSlots(['1-90210', a.id])
  const players = Array.from({ length: 33 }, (_, i) => ({ ...a, id: '1-' + (i + 1) }))
  const m = mind(players)
  perception.reserveSlots(players.map((p) => p.id))
  let log = start(m)
  assert.equal(log.hands.length, 33)
  assert.equal(log.hands[0].slot, 2)
  assert.equal(log.moments.length, 0)
  assert.ok(!JSON.stringify(log).includes('private'))
  const next = mind(players.toReversed().map((p) => ({ ...p, ore: Number(p.id.slice(2)) })))
  next.tasks['1-1'] = { name: 'Extracting ore' }
  next.tasks['1-33'] = { name: 'Refining ore' }
  next.tasks['1-32'] = { name: 'Assembling Command Ship' }
  const voices = dreamVoices(next)
  assert.equal(voices.find((s) => s.slot === 2).state, 'mine')
  assert.equal(voices.filter((s) => s.state === 'refine').length, 1)
  assert.equal(voices.filter((s) => s.state === 'build').length, 1)
  log = observeDream(log, next, 2000)
  assert.equal(log.hands[0].totals.ore, 1)
  assert.equal(log.hands.at(-1).totals.ore, 33)
  assert.equal(dreamSummary(log).ore, 561)
  assert.equal(dreamSummary(log).starts, 3)
  assert.equal(dreamSummary(observeDream(log, next, 3000)).starts, 3)
  assert.equal(dreamSummary(log).mine, 0)
})

test('recorded public bodies cannot become readings or imply permission to work', () => {
  const m = mind([a], true)
  m.state.bodies = {}
  assert.equal(start(m).hands.length, 0)
  assert.equal(dreamVoices(m)[0].state, 'lost')
  const current = mind([a], true)
  const log = start(current)
  assert.ok(log.public && !log.working)
  const next = mind([{ ...a, ore: 2 }], true)
  next.memories = [event('raid.' + a.id + '.' + a.height, 'Raid won', 'Victory')]
  next.chronicle.records = [{ ...event('r', 'Raid signal', 'hostile'), via: 'guild' }]
  const sensed = observeDream(log, next, 2000)
  assert.deepEqual(kinds(sensed), ['signal', 'stores'])
  assert.equal(dreamSummary(sensed).raids, 0)
  assert.equal(dreamSummary(sensed).ore, 2)
})

test('Dream records the linked work rotation independently of hearing order and signal loss', () => {
  // Use a new copy so earlier seats do not set the order of the test.
  const field = load('perception')
  const record = load('dream-log', field)
  const m = largeMind(34, 4)
  const ids = m.identities.map((h) => h.playerId)
  field.reserveSlots(ids.toReversed())
  m.identities.splice(1, 0, m.identities[0])
  m.state.bodyStatus[ids[32]] = 'stale'
  const first = record.beginDream(m, 1000, 50000, true)
  assert.equal(first.hands[0].playerId, ids[33])
  assert.equal(first.hands[1].live, false)
  assert.equal(first.hands[1].name, 'World 32')
  assert.deepEqual(first.rotation, {
    linked: 34,
    workers: 2,
    slots: Array.from({ length: 33 }, (_, i) => 33 - i),
  })
  const reversed = largeMind(34, 1)
  reversed.identities.reverse()
  reversed.conductor.rows = reversed.identities.slice(0, 33).map(({ playerId: id }) => ({ id }))
  const later = record.observeDream(first, reversed, 2000)
  const reopened = record.restoreDream(JSON.parse(JSON.stringify(record.endDream(later, 2000))))
  assert.deepEqual(reopened.rotation, first.rotation)
  assert.equal(reopened.hands[0].playerId, ids[33])
  assert.equal(record.dreamRotation(reversed, later.hands, true).workers, 1)
  assert.equal(record.dreamRotation(reversed, later.hands, true).slots[0], 0)
  const listened = record.beginDream(m, 1000, 50000, false)
  assert.deepEqual(listened.rotation, { linked: 34, workers: 0, slots: [] })
  assert.deepEqual(record.restoreDream(listened).rotation, listened.rotation)
  assert.equal(record.restoreDream({ ...listened, rotation: first.rotation }).rotation, undefined)
  assert.equal(record.beginDream(mind([a], true), 1000, 50000, false).rotation, undefined)
})

test('128 heard hands include all 33 working seats and the original owner, even when linked last in bearing order', () => {
  const field = load('perception')
  const record = load('dream-log', field)
  const m = largeMind(144)
  const ids = m.identities.map((h) => h.playerId)
  field.reserveSlots(ids.toReversed())
  const log = record.beginDream(m, 1000, 50000, true)
  assert.equal(log.hands.length, 128)
  assert.equal(log.hands.at(-1).playerId, ids[0])
  assert.equal(log.hands.at(-1).slot, 143)
  assert.equal(log.hands[0].playerId, ids[127])
  assert.equal(log.rotation.linked, 144)
  assert.deepEqual(
    log.rotation.slots,
    Array.from({ length: 33 }, (_, i) => 143 - i),
  )
  assert.deepEqual(record.restoreDream(log).rotation, log.rotation)
  m.conductor.rows.reverse()
  assert.equal(record.beginDream(m, 1000, 50000, true).rotation, undefined)
})

test('an older or damaged rotation cannot invent coverage or erase the original recording', () => {
  const fresh = endDream(start(largeMind(3)), 2000)
  const { rotation, ...legacy } = fresh
  assert.deepEqual(restoreDream(legacy), legacy)
  assert.deepEqual(restoreDream({ ...fresh, rotation: { ...rotation, extra: 'unknown' } }), fresh)
  for (const change of [
    { linked: 4 },
    { linked: -1 },
    { slots: 0 },
    { slots: [0] },
    { slots: [0, 0, 0] },
    { slots: [...rotation.slots.slice(0, 2), 99999] },
    { workers: 3 },
    { workers: 0 },
  ])
    assert.deepEqual(restoreDream({ ...fresh, rotation: { ...rotation, ...change } }), legacy)
})

test('a public hand sounds a real rig cycle without claiming a credit or replaying its recovered copy', () => {
  const m = mind([a], true)
  const initial = start(m)
  const wire = event(a.planetId + '.1.1970-01-01 00:00:01.500+00', 'Mining cycle', '')
  m.state.events = [wire, { ...wire, id: 'visitor', structId: '5-999' }]
  const heard = observeDream(initial, m, 1600)
  assert.equal(heard.hands[0].state, 'mine')
  m.chronicle.records = [{ ...wire, via: 'guild', id: a.planetId + '.1.1970-01-01T00:00:01.500000Z' }]
  const quiet = observeDream(heard, m, 10_000)
  assert.equal(quiet.hands[0].state, 'ready')
  assert.equal(dreamSummary(quiet).starts, 1)
  assert.equal(dreamSummary(quiet).mine, 0)
})

test('a job, a receipt, independent verification and a later profile make one step', () => {
  const m = mind()
  const run = event('duty.' + a.id + '.1500.running', 'Production duty · running', 'Extracting ore · 12')
  m.tasks[a.id] = { name: 'Extracting ore' }
  m.memories = [run]
  const first = observeDream(start(), m, 2000)
  m.tasks = {}
  m.memories.unshift(event('own-' + a.id + '-2050', 'Order · Complete', 'Extracting ore', 2050))
  const second = observeDream(first, m, 2100)
  assert.equal(dreamSummary(second).mine, 0)
  m.memories.unshift(
    event(
      'duty.' + a.id + '.2200.waiting',
      'Production duty · waiting',
      'Credit verified. Checking the remaining work.',
      2200,
    ),
  )
  const verified = observeDream(second, m, 2300)
  assert.deepEqual(kinds(verified), ['start', 'mine'])
  assert.equal(verified.hands[0].state, 'credit')
  const credited = { ...a, mine: { ...a.mine, solvedToday: true, progress: 1 } }
  const after = observeDream(verified, mind([credited]), 3000)
  assert.deepEqual(kinds(after), ['start', 'mine'])
  assert.equal(observeDream(after, mind([credited]), 9000).hands[0].state, 'rest')
  const later = observeDream(after, mind([{ ...credited, deadline: 360 }]), 300_000)
  assert.equal(dreamSummary(later).mine, 2)
  assert.equal(later.suspensions, 1)
  assert.equal(dreamSummary(first).mine, 0)
})

test('a running duty published one render before its task only starts once', () => {
  const m = mind()
  m.memories = [event('duty.' + a.id + '.1500.running', 'Production duty · running', 'Extracting ore · 12')]
  const first = observeDream(start(), m, 1500)
  m.tasks[a.id] = { name: 'Extracting ore' }
  const second = observeDream(first, m, 1600)
  assert.deepEqual(kinds(second), ['start'])
  assert.equal(second.hands[0].state, 'mine')
})

test('a home-world report can only establish a lost Struct if the body owned it', () => {
  const m = mind()
  m.chronicle.records = [
    { ...event('r', 'Struct lost', ''), via: 'sensed', structId: a.structs[0].id },
    { ...event('s', 'Struct lost', ''), via: 'guild', structId: '5-999' },
  ]
  const observed = observeDream(start(), m, 2000)
  assert.deepEqual(kinds(observed), ['loss'])
  assert.equal(observed.moments[0].detail, a.structs[0].name)
  assert.equal(dreamSummary(observed).damage, 0)
})

test('stores and power are measured separately from progress, hull damage and assembly', () => {
  const [ship, rig] = a.structs
  const prior = { ...a, ore: 1, alpha: 0.2, structs: [ship, { ...rig, built: false }] }
  const now = {
    ...a,
    alpha: 0.3,
    load: 9000,
    structs: [{ ...ship, hp: ship.hp - 2 }, rig],
    refine: { ...a.refine, solvedToday: true },
  }
  const log = observeDream(start(mind([prior])), mind([now]), 2000)
  assert.equal(log.hands[0].state, 'blocked')
  assert.deepEqual(kinds(log), ['stores', 'power', 'damage', 'build', 'refine'])
  const { damage, builds, refine, alpha, ore } = dreamSummary(log)
  assert.deepEqual(
    { damage, builds, refine, alpha, ore },
    { damage: 2, builds: 1, refine: 1, alpha: 0.1, ore: -1 },
  )
  const noFrames = observeDream(log, mind([{ ...now, structs: [] }]), 3000)
  assert.equal(dreamSummary(noFrames).damage, 2)
})

test('an old report, a visitor and a fleet movement cannot manufacture a raid win', () => {
  const next = mind([{ ...a, visitor: '9-101', fleetStatus: 'away' }])
  const id = 'raid.' + a.id + '.'
  next.memories = [
    { ...event(id + '4', 'Raid won', 'Earlier patrol', 980), height: 4 },
    event('own-' + a.id + '-1300', 'Order · Interrupted', 'Refining ore', 1300),
    event('own-' + a.id + '-1200', 'Order · Complete', 'Completing the raid', 1200),
  ]
  const during = observeDream(start(), next, 2000)
  assert.equal(dreamSummary(during).raids, 0)
  assert.equal(dreamSummary(during).visits, 1)
  assert.equal(dreamSummary(during).interruptions, 1)
  next.memories.push(event(id + a.height, 'Raid lost', 'A patrol returned.', 1800))
  const done = observeDream(observeDream(during, next, 3000), next, 4000)
  assert.equal(dreamSummary(done).raids, 1)
  assert.deepEqual(kinds(done), ['interruption', 'raid', 'visitor', 'fleet'])
  assert.deepEqual(
    done.moments.map((e) => e.at),
    [1300, 1800, 2000, 2000],
  )
})

test('sensor gaps, timer throttling, suspension and an interrupted reload stay distinct', () => {
  const silent = mind([{ ...a, ore: 40 }])
  silent.state.bodyStatus[a.id] = 'stale'
  const once = observeDream(start(), silent, 2000)
  const twice = observeDream(once, silent, 62_000)
  assert.deepEqual(kinds(twice), ['gap'])
  const back = observeDream(twice, mind([{ ...a, ore: 3 }]), 64_000)
  assert.equal(dreamSummary(back).ore, 3)
  const paused = observeDream(back, silent, back.last + DREAM_GAP_MS + 1)
  assert.equal(dreamSummary(paused).gaps, 1)
  assert.equal(paused.suspensions, 1)
  const recovered = restoreDream(JSON.parse(JSON.stringify(paused)))
  assert.equal(observeDream(recovered, mind(), paused.last + 100), recovered)
  const wake = endDream(recovered, paused.last + 500, true)
  assert.ok(wake.interrupted)
  assert.equal(wake.suspensions, 2)
  assert.deepEqual(kinds(wake), ['gap', 'return', 'stores', 'suspension', 'suspension'])
  assert.equal(endDream(wake, 400_000), wake)
})

test('stale or repeated profiles never reverse balances or credit a step twice', () => {
  const yes = { ...a, ore: 1, observedAt: 1200, mine: { ...a.mine, solvedToday: true } }
  const advanced = observeDream(start(), mind([yes]), 1500)
  const older = observeDream(advanced, mind(), 2000)
  assert.deepEqual(kinds(older), kinds(advanced))
  const repeated = observeDream(older, mind([yes]), 3000)
  assert.equal(dreamSummary(repeated).ore, 1)
  assert.equal(dreamSummary(repeated).mine, 1)
  const change = observeDream(
    repeated,
    mind([{ ...yes, planetId: '2-999', mine: { ...yes.mine, progress: 2 } }]),
    4000,
  )
  assert.equal(dreamSummary(change).mine, 1)
})

test('bounded overnight detail rolls over without dropping per-hand totals', () => {
  let log = start()
  for (let i = 1; i <= 960; i++) {
    log = observeDream(log, mind([{ ...a, ore: i }]), 1000 + i * 30_000)
  }
  const restored = restoreDream(JSON.parse(JSON.stringify(endDream(log, log.last))))
  assert.ok(restored.discarded > 0)
  assert.equal(restored.moments.length + restored.discarded, 960)
  assert.equal(restored.hands[0].totals.ore, 960)
  assert.equal(dreamSummary(restored).ore, 960)
  assert.equal(restored.suspensions, 0)
})

test('invalid storage cannot become a voice or an executable session', () => {
  const saved = endDream(observeDream(start(), mind([{ ...a, ore: 1 }]), 2000), 3000)
  const extra = structuredClone(saved)
  extra.secret = extra.hands[0].secret = extra.moments[0].secret = 'omit'
  assert.deepEqual(restoreDream(extra), saved)
  for (const edit of [
    (s) => s.hands.push(s.hands[0]),
    (s) => (s.hands[0].totals.mine = -1),
    (s) => (s.hands[0].load = NaN),
    (s) => (s.moments[0].at = s.last + 1),
    (s) => (s.moments[0].state = 'unknown'),
    (s) => (s.moments[0].detail = 'x'.repeat(201)),
    (s) => (s.moments[0].slot = -1),
    (s) => (s.moments = Array(10_000).fill(s.moments[0])),
  ]) {
    const corrupted = structuredClone(saved)
    edit(corrupted)
    assert.equal(restoreDream(corrupted), null)
  }
})

test('coverage excludes both sides of a gap and power pressure only considers known readings', () => {
  const absent = { ...a, id: '1-423' }
  const both = (one = a, status = 'live') => {
    const m = mind([one, absent])
    m.state.bodyStatus[absent.id] = status
    return m
  }
  const first = start(both({ ...a, powerVerified: false, load: 99999 }, 'stale'))
  const heard = observeDream(first, both({ ...a, capacity: 560 }, 'stale'), 2000)
  assert.equal(summarizeNight(heard).coverage, 0.5)
  assert.equal(summarizeNight(heard).unheard, 1)
  const back = observeDream(heard, both(), 3000)
  const full = observeDream(back, both(), 4000)
  assert.equal(summarizeNight(full).coverage, 4 / 6)
  const gap = observeDream(full, both(a, 'stale'), 5000)
  const last = observeDream(gap, both(), 6000)
  const saved = restoreDream(JSON.parse(JSON.stringify(endDream(last, 6000))))
  const s = summarizeNight(saved)
  assert.equal(s.coverage, 0.6)
  assert.equal(s.unheard, 0)
  assert.equal(s.live, 2)
  assert.equal(s.gaps, 1)
  assert.equal(s.overloaded, 1)
  assert.equal(s.tight, 1)
  assert.equal(s.closest.watts, -15)
  assert.equal(s.closest.at, 2000)
  assert.equal(s.closest.slot, saved.hands[0].slot)
  assert.equal(s.elapsed, 5000)
  const unverified = start(mind([{ ...a, powerVerified: false }]))
  assert.equal(summarizeNight(unverified).closest, undefined)
  assert.equal(summarizeNight(unverified).coverage, undefined)
})

test('unconfirmed turns require an attempted rig spanning consecutive observed windows without credit', () => {
  const working = mind()
  working.tasks[a.id] = { name: 'Extracting ore' }
  const tried = observeDream(start(), working, 2000)
  const later = mind([{ ...a, deadline: 120 }])
  later.conductor = { dreaming: true, rows: [{ id: a.id, fresh: true, phase: 'ready', eligible: 'mine' }] }
  const turn = observeDream(tried, later, 61000)
  const s = summarizeNight(turn)
  assert.equal(s.unanswered, 1)
  assert.equal(s.waiting, 1)
  assert.equal(s.mine, 0)
  assert.deepEqual(kinds(turn), ['start', 'expiry'])
  assert.equal(summarizeNight(observeDream(turn, later, 62000)).unanswered, 1)
  const silent = mind()
  silent.state.bodyStatus[a.id] = 'stale'
  const broken = observeDream(observeDream(tried, silent, 4000), mind(), 8000)
  const verified = observeDream(tried, mind([{ ...a, mine: { ...a.mine, solvedToday: true } }]), 15000)
  for (const watch of [start(), broken, verified]) {
    assert.equal(summarizeNight(observeDream(watch, later, 61000)).unanswered, 0)
  }
  for (const change of [
    { deadline: 180 },
    { planetId: '2-9999' },
    { mine: { ...a.mine, structId: '5-80' } },
    { mine: { ...a.mine, structId: undefined } },
    { mine: { ...a.mine, progress: 1 } },
    { mine: { ...a.mine, solvedToday: true } },
  ]) {
    const sample = mind([{ ...a, deadline: 120, ...change }])
    assert.equal(summarizeNight(observeDream(tried, sample, 61000)).unanswered, 0)
  }
  for (const row of [{ fresh: false }, { phase: 'busy' }, { eligible: undefined }]) {
    const m = { ...later, conductor: { dreaming: true, rows: [{ ...later.conductor.rows[0], ...row }] } }
    assert.equal(summarizeNight(observeDream(tried, m, 61000)).waiting, 0)
  }
})

test('under a minute carries credited work, pressure, unanswered orders, visitors, losses and the final chord', () => {
  const [ship] = a.structs
  const next = mind([
    {
      ...a,
      mine: { ...a.mine, solvedToday: true },
      refine: { ...a.refine, solvedToday: true },
      ore: 1,
      alpha: 20,
      load: a.capacity + 25,
      visitor: '9-1003',
      structs: [{ ...ship, hp: ship.hp - 2 }],
    },
  ])
  next.memories = [
    event('duty.' + a.id + '.1450.stopped', 'Production duty · stopped', 'Window closing.', 1450),
    event('duty.' + a.id + '.1470.stopped', 'Production duty · stopped', 'Duty withdrawn.', 1470),
    event('own-' + a.id + '-1500', 'Order · Interrupted', 'Refining ore'),
    ...['Raid won', 'Raid lost', 'Fleet withdrawn'].map((name, i) => ({
      ...event('raid.' + a.id + '.' + (a.height + i), name, '', 1510 + i),
      height: a.height + i,
    })),
  ]
  next.state.events = [{ ...event('s', 'Struct lost', '', 1600), structId: ship.id }]
  const saved = endDream(observeDream(start(), next, 2000), 2500, true)
  const trimmed = restoreDream({ ...saved, discarded: saved.moments.length, moments: [] })
  const s = summarizeNight(trimmed)
  assert.deepEqual(
    [s.won, s.lost, s.withdrawn, s.raids, s.losses, s.damage, s.holds, s.interruptions],
    [1, 1, 1, 3, 1, 2, 1, 1],
  )
  const brief = distillNight(trimmed)
  assert.equal(brief.length, 9)
  assert.ok(brief.length * passageLimit + 3900 <= morningLimit && morningLimit < 60000)
  assert.deepEqual(
    brief.map((b) => b.lead?.state),
    ['mine', 'refine', 'credit', 'blocked', 'blocked', 'visitor', 'blocked', undefined, undefined],
  )
  const spoken = brief.map((b) => b.spoken).join(' ')
  for (const text of [
    '1 mining step',
    '1 refining step',
    'Ore up',
    '25 watts short',
    'order interrupted',
    '1 arrival',
    '1 won',
    '1 lost',
    '1 withdrawn',
    '1 Struct lost',
    'broke off',
    '1 of 1',
  ])
    assert.ok(spoken.includes(text), spoken)
  assert.deepEqual(brief.at(-2).voices, [])
  assert.equal(brief.at(-1).voices.length, 1)
  assert.equal(brief.at(-1).voices[0].state, 'visitor')
  assert.equal(JSON.stringify(brief).includes('private'), false)
  for (const patch of [
    { first: 3000 },
    { covered: 2000 },
    { losses: -1 },
    { holds: 0.5 },
    { won: 900 },
    { low: { at: 0, watts: 0 } },
    { waiting: 'fight' },
  ]) {
    const invalid = structuredClone(saved)
    Object.assign(invalid.hands[0].evidence, patch)
    assert.equal(restoreDream(invalid), null)
  }
})

function archive(limit = Infinity) {
  const raw = new Map()
  const storage = {
    getItem: (k) => raw.get(k) ?? null,
    setItem(k, data) {
      if (k.includes('.archive.') && data.length > limit) throw new Error('Full')
      raw.set(k, data)
    },
    removeItem: (k) => raw.delete(k),
  }
  return { raw, ...load('dream-archive', perception, recorder, storage) }
}

test('legacy v1 survives rotation, abandoned checkpoints break off, and open watches stay out of readNights', () => {
  const { raw, readNights, saveNight, unfinishedNight } = archive()
  const m = mind()
  const key = 'echo.dream.v1.' + a.id
  const old = endDream(observeDream(start(), m, 2000), 2000)
  delete old.hands[0].evidence
  raw.set(key, JSON.stringify(old))
  const legacy = summarizeNight(readNights(m)[0])
  for (const field of ['closest', 'tight', 'coverage', 'unheard', 'unanswered', 'waiting', 'holds', 'lost'])
    assert.equal(legacy[field], undefined)
  const first = beginDream(m, 3000, 9000, true)
  assert.ok(saveNight(a.id, first, true))
  assert.deepEqual(readNights(m), [old])
  assert.equal(unfinishedNight(m).last, 3000)
  assert.equal(unfinishedNight(m).interrupted, true)
  assert.equal(JSON.parse(raw.get(key)).ended, undefined)
  const second = endDream(beginDream(m, 5000, 9000, false), 5000)
  assert.ok(saveNight(a.id, second, true))
  assert.deepEqual(
    readNights(m).map((n) => [n.started, n.interrupted]),
    [
      [5000, false],
      [3000, true],
      [1000, false],
    ],
  )
  assert.equal(unfinishedNight(m), null)
  assert.ok(saveNight(a.id, second, true))
  assert.equal(readNights(m).length, 3)
})

test('bounded local history isolates public and linked rosters and only forgets visible nights', () => {
  const { raw, readNights, saveNight, forgetNights, nightLimit } = archive()
  const linked = mind()
  const both = mind([a, { ...a, id: '1-221' }])
  const open = mind([a], true)
  const record = (m, i) => endDream(beginDream(m, 1000 * i, 1000 * i + 10000, true), 1000 * i)
  for (let i = 1; i <= 20; i++) assert.ok(saveNight(a.id, record(linked, i), true))
  assert.equal(readNights(linked).length, nightLimit)
  assert.equal(readNights(linked)[0].started, 20000)
  assert.ok(saveNight('public', record(open, 1), true))
  assert.equal(saveNight('public', record(both, 10), true), false)
  assert.ok(saveNight(a.id, record(both, 21), true))
  assert.equal(readNights(linked).length, nightLimit - 1)
  assert.equal(readNights(both).length, nightLimit)
  assert.equal(readNights(open).length, 1)
  assert.deepEqual(readNights({ ...open, preview: false }), [])
  assert.ok(forgetNights(linked, 20000))
  assert.equal(readNights(linked)[0].started, 19000)
  assert.ok(forgetNights(linked))
  assert.deepEqual(readNights(linked), [])
  assert.equal(readNights(both).length, 1)
  assert.equal(readNights(open).length, 1)
  assert.ok(forgetNights(both, 21000))
  assert.ok(forgetNights(open))
  assert.equal(raw.size, 0)
})

test('history storage sheds the oldest details before losing totals and refuses to overwrite the last watch on quota failure', () => {
  let changing = start()
  for (let i = 1; i <= 120; i++) changing = observeDream(changing, mind([{ ...a, ore: i }]), 1000 + i * 1000)
  const prior = endDream(changing, changing.last)
  const later = beginDream(mind(), 150000, 250000, true)
  const compact = archive(8000)
  assert.ok(compact.saveNight(a.id, prior, true))
  assert.ok(compact.saveNight(a.id, later, true))
  const [retained] = compact.readNights(mind())
  assert.equal(retained.moments.length, 24)
  assert.equal(retained.discarded, 96)
  assert.equal(summarizeNight(retained).ore, 120)
  const full = archive(1)
  assert.ok(full.saveNight(a.id, prior, true))
  assert.equal(full.saveNight(a.id, later, true), false)
  assert.deepEqual(full.readNights(mind()), [prior])
  full.raw.set('echo.dream.archive.v1.' + a.id, '[null,{},{"bad":"entry"}]')
  assert.deepEqual(full.readNights(mind()), [prior])
  full.raw.set('echo.dream.v1.' + a.id, 'not a record')
  assert.deepEqual(full.readNights(mind()), [])
})

test('a long run of power readings preserves actual credit, danger and the newest readings within the same limit', () => {
  const yes = { ...a, mine: { ...a.mine, progress: 1, solvedToday: true } }
  let log = observeDream(start(), mind([yes]), 2000)
  log = observeDream(log, mind([{ ...yes, capacity: 0 }]), 3000)
  for (let i = 1; i <= 850; i++) log = observeDream(log, mind([{ ...yes, capacity: 1000 + i }]), 3000 + i * 10000)
  const restored = restoreDream(JSON.parse(JSON.stringify(endDream(log, log.last))))
  assert.equal(restored.moments.length, 768)
  assert.ok(restored.discarded > 0)
  assert.ok(restored.moments.some((m) => m.kind === 'power' && m.state === 'blocked' && m.at === 3000))
  assert.ok(restored.moments.some((m) => m.kind === 'mine'))
  assert.equal(restored.moments.at(-1).at, log.last)
})

test('a wide rotation saves the later hand’s true bearing alongside earlier work and the untouched older night', () => {
  const field = load('perception'),
    record = load('dream-log', field)
  const m = largeMind(144, 4)
  const ids = m.identities.map((h) => h.playerId)
  // The 128th link owns the very first audible bearing.
  field.reserveSlots(ids.slice(0, 128).reverse())
  const last = ids[127],
    first = ids[0]
  const { raw, readNights, saveNight, unfinishedNight } = archive()
  const earlier = record.endDream(record.beginDream(m, 500, 60000, true), 800)
  assert.ok(saveNight(first, earlier, true))
  let log = record.beginDream(m, 1000, 61000, true, last)
  assert.deepEqual(log.rotation, {
    linked: 144,
    slots: Array.from({ length: 128 }, (_, i) => 127 - i),
    workers: 2,
    extraFirst: 0,
  })
  assert.deepEqual(
    log.hands.map((h) => h.playerId),
    ids.slice(0, 128).reverse(),
  )
  assert.ok(saveNight(first, log, true))
  const asked = new Set()
  assert.deepEqual(record.shortDreamChecks(log, asked, 15999), [])
  assert.deepEqual(record.shortDreamChecks(log, asked, 16000), [last, first])
  assert.deepEqual(record.shortDreamChecks(log, asked, 16000), [])
  assert.deepEqual(record.shortDreamChecks(log, asked, 18000), ids.slice(1, 3))
  assert.deepEqual(record.shortDreamChecks(unfinishedNight(m), new Set(), 20000), [])
  assert.deepEqual(unfinishedNight(m).rotation, log.rotation)
  assert.deepEqual(readNights(m), [earlier])
  m.tasks[last] = { name: 'Extracting ore' }
  m.tasks[ids[128]] = { name: 'Refining ore' }
  m.conductor.dreaming = true
  m.conductor.rows = ids.slice(0, 128).map((id) => ({ id, phase: 'ready', eligible: 'mine', fresh: true }))
  assert.deepEqual(record.dreamRotation(m, log.hands, true, last), log.rotation)
  log = record.observeDream(log, m, 2000)
  assert.equal(dreamSummary(log).starts, 1)
  assert.equal(log.hands[0].totals.starts, 1)
  assert.equal(log.hands.at(-1).evidence.waiting, 'mine')
  assert.ok(saveNight(first, log))
  const p = m.state.bodies[last]
  delete m.tasks[last]
  m.state.bodies[last] = { ...p, observedAt: 2500, mine: { ...p.mine, progress: 1, solvedToday: true } }
  const ended = record.endDream(record.observeDream(log, m, 3000), 3000)
  assert.ok(saveNight(first, ended))
  assert.equal(dreamSummary(ended).mine, 1)
  const serialized = raw.get('echo.dream.v1.' + first)
  assert.ok(!serialized.includes('private') && !serialized.includes(ids[128]))
  m.identities.reverse()
  assert.deepEqual(readNights(m), [ended, earlier])
  assert.equal(readNights(m)[0].hands[0].playerId, last)
  assert.deepEqual(record.shortDreamChecks(readNights(m)[0], new Set(), 20000), [])
  assert.deepEqual(record.restoreDream(JSON.parse(serialized)), ended)
})

test('expanded evidence requires an explicit later bearing, exact bounds and an intact roster', () => {
  const m = largeMind(129),
    ids = m.identities.map((i) => i.playerId)
  for (const first of [ids[32], ids[128], '', null])
    assert.equal(beginDream(m, 1000, 61000, true, first).rotation, undefined)
  const listened = beginDream(m, 1000, 61000, false, ids[33])
  assert.deepEqual(listened.rotation, { linked: 129, slots: [], workers: 0 })
  const ended = endDream(beginDream(m, 1000, 61000, true, ids[33]), 2000)
  const { rotation, ...rest } = ended
  assert.ok(rotation)
  assert.equal(rotation.extraFirst, rotation.slots[33])
  for (const patch of [
    { extraFirst: undefined },
    { extraFirst: rotation.slots[0] },
    { extraFirst: rotation.slots[32] },
    { extraFirst: String(rotation.extraFirst) },
    { extraFirst: null },
    { extraFirst: 999999 },
    { workers: 3 },
    { linked: 127 },
    { slots: rotation.slots.slice(0, 33) },
    { slots: rotation.slots.slice(0, 127) },
    { slots: [...rotation.slots, 8000] },
    { slots: rotation.slots.with(126, rotation.extraFirst) },
  ])
    assert.deepEqual(restoreDream({ ...ended, rotation: { ...rotation, ...patch } }), rest)
  m.identities.push(m.identities[0])
  assert.equal(beginDream(m, 1000, 61000, true, ids[33]).rotation, undefined)
  assert.deepEqual(restoreDream(ended), ended)
})

test('a refused expanded checkpoint preserves older history and never overwrites an absent or replaced recording', () => {
  const m = largeMind(35),
    owner = m.identities[0].playerId,
    last = m.identities.at(-1).playerId
  const primary = 'echo.dream.v1.' + owner,
    past = 'echo.dream.archive.v1.' + owner
  const raw = new Map()
  let refuse = false
  const { saveNight, readNights } = load('dream-archive', perception, recorder, {
    getItem: (key) => raw.get(key) ?? null,
    setItem(key, value) {
      if (key === primary && refuse) throw Error('No room')
      raw.set(key, value)
    },
    removeItem: (key) => raw.delete(key),
  })
  const one = endDream(beginDream(m, 1000, 61000, true), 3000)
  const two = endDream(beginDream(m, 5000, 65000, true), 7000)
  const current = beginDream(m, 9000, 69000, true, last)
  assert.ok(saveNight(owner, one, true))
  assert.ok(saveNight(owner, two, true))
  const before = new Map(raw)
  assert.ok(raw.has(past))
  refuse = true
  assert.equal(saveNight(owner, current, true), false)
  assert.deepEqual(raw, before)
  assert.deepEqual(readNights(m), [two, one])
  refuse = false
  for (const patch of [
    { started: one.started },
    { started: two.started },
    { rotation: { ...current.rotation, slots: current.rotation.slots.slice(0, 34) } },
  ]) {
    assert.equal(saveNight(owner, { ...current, ...patch }, true), false)
    assert.deepEqual(raw, before)
  }
  assert.ok(saveNight(owner, current, true))
  const head = raw.get(primary)
  raw.delete(primary)
  assert.equal(saveNight(owner, current), false)
  assert.equal(raw.has(primary), false)
  raw.set(primary, before.get(primary))
  assert.equal(saveNight(owner, current), false)
  assert.equal(raw.get(primary), before.get(primary))
  raw.set(primary, head)
  assert.ok(saveNight(owner, endDream(current, 10000)))
  assert.equal(saveNight(owner, current), false)
  assert.equal(readNights(m)[0].ended, 10000)
})

const { quietOrder } = load('dream-quiet', perception, recorder)
test('a Dream inherits only observed production steps by hand from three recent complete watches', () => {
  const m = largeMind(4)
  const ids = m.identities.map((i) => i.playerId)
  const night = (at, i, key) => {
    const log = endDream(observeDream(beginDream(m, at, 100000, true), m, at + 200), at + 201)
    const hand = log.hands.find((h) => h.playerId === ids[i])
    hand.totals[key] = 1
    hand.totals.starts = 5
    hand.totals.ore = 2
    hand.totals.alpha = 1
    hand.name = 'a former name'
    log.hands.reverse()
    return log
  }
  const first = night(1000, 1, 'mine')
  const second = night(2000, 2, 'refine')
  const third = night(3000, 1, 'refine')
  const latest = night(4000, 1, 'mine')
  const answer = quietOrder(ids, [second, third, first, latest, third], 5000)
  assert.equal(answer.nights, 3)
  assert.deepEqual(answer.order, [ids[0], ids[3], ids[2], ids[1]])
  assert.deepEqual(answer.low, { value: 0, ids: [ids[0], ids[3]] })
  assert.deepEqual(answer.high, { value: 2, ids: [ids[1]] })
  const swapped = quietOrder([...ids].reverse(), [second, third, latest], 5000)
  assert.deepEqual(swapped.order, [ids[3], ids[0], ids[2], ids[1]])
  assert.notEqual(swapped.key, answer.key)
  delete first.rotation
  first.hands.forEach((h) => delete h.evidence)
  assert.equal(quietOrder(ids, [first], 5000).high.value, 1)
  assert.equal(quietOrder(ids, [night(1000, 0, 'starts')], 5000), undefined)
})
test('no tie lesson from missing voices, old gaps, public watches, changed or wider rosters', () => {
  const m = largeMind(33)
  const ids = m.identities.map((i) => i.playerId)
  const n = endDream(observeDream(start(m), m, 2000), 2100)
  n.hands[0].totals.mine = 1
  assert.ok(quietOrder(ids, [n], 3000))
  for (const patch of [
    (v) => {
      v.ended = undefined
    },
    (v) => {
      v.working = false
    },
    (v) => {
      v.public = true
    },
    (v) => {
      v.interrupted = true
    },
    (v) => {
      v.suspensions++
    },
    (v) => {
      v.hands[2].live = false
    },
    (v) => {
      v.hands[2].totals.gaps++
    },
    (v) => {
      v.hands[3].evidence.first++
    },
    (v) => {
      v.hands[2].totals.refine = NaN
    },
    (v) => {
      v.hands[1].totals.mine = -2
    },
    (v) => {
      v.rotation.slots.pop()
    },
    (v) => {
      v.rotation.linked++
    },
    (v) => {
      v.hands[0] = v.hands[1]
    },
    (v) => {
      v.hands.forEach((h) => (h.totals.mine = 1))
    },
  ]) {
    const altered = structuredClone(n)
    patch(altered)
    assert.equal(quietOrder(ids, [altered], 3000), undefined, String(patch))
  }
  for (const other of [
    ids.slice(1),
    ids.slice(0, 1),
    [...ids, '1-91'],
    [...ids.slice(1), '1-31'],
    [...ids.slice(1), ids[1]],
  ])
    assert.equal(quietOrder(other, [n], 3000), undefined)
  assert.equal(quietOrder(ids, [n], 2101 + 7 * 86400000), undefined)
  assert.equal(quietOrder(ids, [n], 2099), undefined)
})
