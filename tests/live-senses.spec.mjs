// The production detector, cohort scheduler and drive mappings, with no game
// session. Use a fake source profile only to model concurrent state changes.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const memory = new Map()
function load(name, inputs = {}) {
  const src = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const module = {}
  compileFunction(outputText, ['exports', 'require', 'localStorage'])(
    module,
    (id) => {
      assert.ok(id in inputs, 'Unexpected dependency ' + id)
      return inputs[id]
    },
    { getItem: (key) => memory.get(key) ?? null },
  )
  return module
}
const sense = load('perception')
const cues = load('sensory')
const vows = load('last-ore', { './orders/protocol': { CHAIN: 'test' } })
const { drives, readings, chorus } = load('listener', {
  react: {},
  './hearing': {},
  './sonify': {},
  './perception': sense,
  './sensory': cues,
  './last-ore': vows,
})
const [example] = JSON.parse(readFileSync(new URL('../src/echoes.json', import.meta.url), 'utf8'))
function world() {
  const bodies = Array.from({ length: 32 }, (_, i) => ({
    ...example,
    id: '1-' + (i + 1),
    planetName: 'World ' + i,
    planetId: '2-' + (i + 1),
    substationId: '4-' + (1 + (i % 4)),
    height: 100,
    structs: [],
    load: 1075,
    capacity: 1900,
    charge: 6,
    ore: 1,
    planetOre: 7,
    mine: { online: true, progress: 0, solvedToday: false },
    refine: { online: true, progress: 0, solvedToday: false },
  }))
  return {
    bodies,
    identities: bodies.map((p) => ({ playerId: p.id })),
    preview: false,
    memories: [],
    tasks: {},
    campaign: { fleets: {} },
    assembly: { frames: [] },
    state: {
      player: bodies[0],
      height: 100,
      bodies: Object.fromEntries(bodies.map((p) => [p.id, p])),
      bodyStatus: Object.fromEntries(bodies.map((p) => [p.id, 'live'])),
      events: [],
    },
  }
}

test('32 simultaneous bodies retain roles, silence missing motors and distinguish incomplete evidence from overload', () => {
  const m = world()
  m.tasks['1-2'] = { name: 'Extracting ore' }
  m.tasks['1-6'] = { name: 'Refining ore' }
  m.campaign.fleets['1-4'] = { enabled: true, phase: 'raiding' }
  m.campaign.fleets['1-5'] = { enabled: true, phase: 'holding' }
  m.state.bodyStatus['1-7'] = 'stale'
  m.bodies[7].capacity = 800
  m.bodies[8].powerVerified = false
  m.bodies[8].capacity = 0
  assert.deepEqual(chorus(m), {
    live: 31,
    lost: 1,
    total: 32,
    mine: 1,
    refine: 1,
    raid: 1,
    building: 0,
    mineOnline: 31,
    refineOnline: 31,
    thin: 1,
  })
  const rows = readings(m)
  assert.deepEqual(
    rows.slice(0, 9).map((r) => r.kind),
    ['paired', 'mine', 'paired', 'raid', 'fleet', 'refine', 'lost', 'power', 'stalled'],
  )
  const motors = drives(m)
  assert.equal(motors.length, 30)
  assert.equal(motors.find((r) => r.slot === 1).mine, 1)
  assert.equal(motors.find((r) => r.slot === 5).refine, 1)
  assert.equal(motors.find((r) => r.slot === 3).raid, 1)
  assert.equal(motors.find((r) => r.slot === 7).mine, 0)
  assert.ok(!motors.some((r) => r.slot === 6 || r.slot === 8))
})

test('a vowed seam softens only the cutter, preserves the refinery and yields to danger', (t) => {
  const m = world()
  t.after(() => memory.clear())
  const p = m.bodies[0]
  p.planetOre = 1
  memory.set(vows.vowKey(p), '1')
  const [motor] = drives(m)
  assert.equal(motor.mine, 0.16)
  assert.equal(motor.refine, 0.48)
  assert.match(readings(m)[0].detail, /last ore/)
  p.visitor = '9-55'
  assert.equal(readings(m)[0].kind, 'visitor')
  m.preview = true
  assert.doesNotMatch(readings(m)[0].detail, /last ore/)
})

test('brief sweep begins with hazards, covers every body exactly once and still allows an individual roll call', () => {
  const m = world()
  for (const p of m.bodies.filter((_, i) => i % 4 === 3)) p.capacity = 950
  m.state.bodyStatus['1-3'] = 'stale'
  m.bodies[6].visitor = '9-321'
  let remaining = readings(m)
  assert.equal(cues.nextSweep(remaining, false, 0).slot, 0)
  const heard = []
  while (remaining.length) {
    const line = cues.nextSweep(remaining, true, heard.length)
    const ids = line.members || [line.id]
    assert.ok(ids.length)
    heard.push(line)
    remaining = remaining.filter((p) => !ids.includes(p.id))
  }
  assert.deepEqual(
    heard.map((e) => e.kind),
    ['power', 'visitor', 'lost', 'paired'],
  )
  assert.equal(heard[0].name, '8 bodies')
  assert.equal(heard[0].slot, 3)
  assert.equal(new Set(heard.flatMap((item) => item.members || item.id)).size, 32)
})

test('verified progress closes once and a raid move, a hold or a missing worker can never announce victory', () => {
  const field = world()
  const detector = new sense.Perception()
  detector.update(field)
  field.tasks['1-1'] = { name: 'Extracting ore' }
  field.tasks['1-2'] = { name: 'Refining ore' }
  const started = detector.update(field)
  assert.deepEqual(
    started.map((c) => c.tone),
    ['mine', 'refine'],
  )
  field.tasks = {}
  assert.deepEqual(detector.update(field), [])
  const action = (id, detail) => ({
    id: 'own-' + id,
    playerId: id,
    label: 'Order · Complete',
    detail,
    height: 100,
  })
  field.memories = [action('1-1', 'Extracting ore'), action('1-2', 'Refining ore'), action('1-3', 'Raiding Vale')]
  const events = detector.update(field)
  assert.deepEqual(
    events.map((c) => c.tone || c.kind),
    ['mined', 'refined', 'raid'],
  )
  const later = world()
  later.memories = field.memories
  later.bodies[0].mine.solvedToday = true
  later.bodies[1].refine.progress = 1
  assert.deepEqual(detector.update(later), [])
  later.memories.unshift({
    id: 'raid.1-3.102',
    playerId: '1-3',
    height: 102,
    label: 'Raid won',
    detail: 'Vale · 4 ore',
  })
  assert.deepEqual(
    detector.update(later).map((c) => c.kind),
    ['raidWon'],
  )
  assert.deepEqual(detector.update(later), [])
  const restored = new sense.Perception()
  assert.ok(!restored.update(later).some((c) => c.kind === 'raidWon'))
})

test('foreground coalesces delayed batches by branch, gives priority to danger and forgets stale or cleared warnings', () => {
  const queue = new cues.Foreground()
  const rows = readings(world())
  const warning = (i) => ({ ...rows[i], kind: 'power', priority: 100, detail: 'Overload.' })
  queue.push([{ ...rows[3], kind: 'done', tone: 'refined', priority: 60 }], true, false, 100)
  queue.push([warning(0), warning(1)], true, false, 110)
  queue.push([warning(4), warning(8)], true, false, 112)
  const outage = queue.take(rows, true, 115)
  assert.deepEqual(outage.members, ['1-1', '1-5', '1-9'])
  assert.equal(queue.take(rows, true, 120).id, '1-2')
  assert.equal(queue.take(rows, true, 130).kind, 'refined')
  queue.push([warning(0)], true, false, 140)
  queue.push(
    [{ ...rows[0], kind: 'recovery', priority: 50, detail: 'Power reserve restored.' }],
    true,
    false,
    141,
  )
  assert.equal(queue.take(rows, true, 142).kind, 'recovery')
  queue.push([warning(1)], true, false, 150)
  assert.equal(queue.take(rows, true, 15150), undefined)
  queue.push([warning(0)], true, false, 16000)
  rows[0].kind = 'lost'
  assert.equal(queue.take(rows, true, 16001), undefined)
})

test('a brief sweep separates actual work from powered rigs and holds from active patrols', () => {
  const m = world()
  for (const p of m.bodies) p.refine = { ...p.refine, online: false }
  m.tasks['1-2'] = { name: 'Extracting ore' }
  m.tasks['1-3'] = { name: 'Extracting ore' }
  m.campaign.fleets['1-4'] = { enabled: true, phase: 'holding' }
  m.campaign.fleets['1-5'] = { enabled: true, phase: 'scouting' }
  const rows = readings(m)
  const miners = cues.nextSweep(rows, true, 0)
  assert.deepEqual(miners.members, ['1-2', '1-3'])
  assert.match(miners.detail, /Extracting ore/)
  const fleets = cues.nextSweep(
    rows.filter((r) => !miners.members.includes(r.id)),
    true,
    1,
  )
  assert.equal(fleets.id, '1-4')
  assert.equal(fleets.members, undefined)
  assert.match(fleets.detail, /Patrol holding/)
})
