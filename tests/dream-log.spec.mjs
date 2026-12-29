import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function load(name, perception) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(outputText, ['exports', 'require', 'localStorage'])(api, (path) => {
    assert.equal(path, './perception')
    return perception
  })
  return api
}
const perception = load('perception')
const { beginDream, observeDream, endDream, restoreDream, dreamSummary, dreamVoices, DREAM_GAP_MS } = load(
  'dream-log',
  perception,
)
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
