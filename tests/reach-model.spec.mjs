// Perception has no order subsystem, network transport or clock of its own.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function load(name, inputs = {}) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const result = {}
  compileFunction(outputText, ['exports', 'require', 'localStorage'])(
    result,
    (id) => {
      assert.ok(id in inputs, 'Unexpected dependency ' + id)
      return inputs[id]
    },
    { getItem: () => null },
  )
  return result
}
const { liveHands, project, rehearse } = load('reach-model', {
  './last-ore': load('last-ore', { './orders/protocol': { CHAIN: 'test' } }),
  './energy-path': load('energy-path', { './network': {} }),
  './perception': load('perception'),
  './season': load('season', { './season.json': { __esModule: true, default: [] } }),
})
const { verbs } = load('reach-types')
const now = Date.UTC(2026, 11, 29, 1)

function mind() {
  const bodies = Array.from({ length: 32 }, (_, i) => {
    const planetId = '2-' + (i + 1),
      fleetId = '9-' + (i + 1)
    const machine = (type, locationId, online) => ({
      id: '5-' + (i * 100 + type),
      type,
      locationId,
      online,
      built: true,
      hp: 6,
    })
    const structs = [machine(1, fleetId, true), machine(14, planetId, true), machine(15, planetId, false)]
    return {
      id: '1-' + (i + 1),
      planetName: 'Home ' + i,
      planetId,
      fleetId,
      fleetLocation: planetId,
      fleetStatus: 'onStation',
      visitor: '',
      ore: 1,
      planetOre: 4,
      charge: 10,
      structs,
      observedAt: now - 10,
      height: 50,
      deadline: now / 1000 + 23 * 3600,
      windowSeconds: 86400,
      mine: { online: true, structId: structs[1].id, progress: 0, required: 3, solvedToday: false },
      refine: { online: false, progress: 0, required: 6, solvedToday: false },
      powerVerified: true,
      load: 575,
      capacity: 1800,
      substationId: '4-' + ((i % 2) + 1),
      personalCapacity: 0,
      supplyShare: 1800,
      supplyCount: 16,
      supplyLimits: { capacity: 32000, load: 0, cap: 0 },
    }
  })
  const rows = bodies.map((p) => ({
    id: p.id,
    eligible: 'mine',
    fresh: true,
    phase: 'ready',
    buffer: 25,
    raid: false,
    p,
  }))
  return {
    bodies,
    own: true,
    preview: false,
    identities: bodies.map((p) => ({ playerId: p.id })),
    state: {
      bodyStatus: Object.fromEntries(bodies.map((p) => [p.id, 'live'])),
      bodies: Object.fromEntries(bodies.map((p) => [p.id, p])),
      height: 50,
      time: new Date(now).toISOString(),
    },
    conductor: { options: { workers: 2, reserve: 25, patrols: 2 }, rows },
    duties: { plans: {} },
    campaign: { fleets: {} },
    tasks: {},
  }
}

test('a bearing survives stale data, mismatched IDs, a disconnected neighbor and a failed power read', () => {
  const m = mind()
  m.bodies[0].observedAt = now - 105000
  m.bodies[1].observedAt = now + 10
  m.bodies[2].powerVerified = false
  m.state.bodyStatus['1-4'] = 'offline'
  m.state.bodies['1-5'] = m.bodies[20]
  m.bodies[5].height = 48
  delete m.state.bodies['1-7']
  m.bodies.splice(6, 1)
  m.tasks['1-1'] = { name: 'Extracting ore' }
  for (const verb of verbs) {
    const hands = liveHands(m, verb, now)
    assert.equal(hands.length, 32)
    assert.deepEqual(
      hands.slice(0, 7).map((h) => h.state),
      Array(7).fill('lost'),
    )
    assert.ok(hands.slice(0, 7).every((h) => h.steps === null && h.watts == null))
    assert.equal(hands[7].id, '1-8')
    assert.equal(hands[7].slot, 7)
    assert.equal(project(m, verb, 6, now).outcome, 'unknown')
    assert.ok(liveHands(m, verb, now + 20001).every((h) => h.state === 'lost'))
  }
})

test('local work, booking, block, credit, power, charge and visitor remain distinguishable', () => {
  const m = mind()
  const state = (key, i) => liveHands(m, key, now)[i].state
  m.tasks['1-1'] = { name: 'Extracting ore' }
  m.bodies[2].mine = { ...m.bodies[2].mine, solvedToday: true, online: false, progress: 1 }
  m.bodies[2].structs[1].online = false
  m.bodies[3].mine.structId = '5-9000'
  m.bodies[4].planetOre = 0
  m.bodies[5].visitor = '9-87'
  m.bodies[6].charge = 1
  m.bodies[7].capacity = 1099.999
  m.bodies[8].capacity = 1100
  m.conductor.rows[8].eligible = 'refine'
  m.bodies[9].mine.submissionBlocker = 'inactive'
  m.bodies[10].deadline = now / 1000 + 30
  m.bodies[11].ore = 0
  m.bodies[12].fleetStatus = 'away'
  const hands = liveHands(m, 'Extract', now)
  assert.deepEqual(
    hands.slice(0, 6).map((h) => h.state),
    ['working', 'waiting', 'credited', 'blocked', 'blocked', 'visitor'],
  )
  assert.equal(hands[1].steps, 1)
  assert.match(hands[2].detail, /1\/3/)
  assert.equal(state('Extract', 6), 'waiting') // Charge is only spent on activation.
  assert.equal(state('Refine', 6), 'charge')
  assert.equal(state('Refine', 7), 'power')
  assert.equal(state('Refine', 8), 'ready')
  assert.equal(liveHands(m, 'Refine', now)[8].steps, 2)
  assert.equal(state('Extract', 9), 'blocked')
  assert.equal(state('Extract', 10), 'blocked')
  assert.equal(state('Refine', 11), 'blocked')
  assert.equal(state('Protect', 12), 'waiting')
  assert.ok(verbs.every((verb) => state(verb, 5) === 'visitor'))
  m.preview = true
  m.identities = []
  assert.equal(state('Extract', 0), 'waiting')
  assert.equal(state('Extract', 1), 'waiting')
  assert.equal(liveHands(m, 'Extract', now)[1].steps, null)
  assert.equal(state('Refine', 8), 'blocked')
})

test('one turn per busy owner, a ready refinery, and no phantom in the live set', () => {
  const m = mind()
  m.tasks['1-1'] = { name: 'Extracting ore' }
  m.duties.plans['1-1'] = { id: '1-1', enabled: true, reserve: 25, slots: [{ key: 'mine', id: '5-14' }] }
  m.conductor.rows[2].eligible = 'refine'
  assert.equal(liveHands(m, 'Refine', now)[2].state, 'ready')
  m.conductor.rows[1].phase = 'mine'
  const before = structuredClone(m)
  const hand = liveHands(m, 'Refine', now)[2]
  assert.equal(hand.state, 'waiting')
  assert.match(hand.detail, /free turn/)
  const projection = project(m, 'Refine', 2, now)
  assert.equal(projection.outcome, 'turn')
  assert.deepEqual(projection.affected, ['1-3'])
  assert.equal(liveHands(m, 'Refine', now).length, 32)
  assert.deepEqual(m, before)
  assert.equal(project(m, 'Protect', 2, now).outcome, 'body')
  m.conductor.rows[10].raid = true
  assert.match(project(m, 'Protect', 2, now).alternative, /Home 10/)
  m.conductor.options.patrols = 0
  assert.equal(project(m, 'Protect', 2, now).outcome, 'unknown')
  delete m.bodies[2].supplyCount
  assert.equal(project(m, 'Refine', 2, now).outcome, 'turn')
  assert.match(project(m, 'Refine', 2, now).detail, /uncertain/)
})

test('model the selected branch at milliwatt precision, including caps, pledges, loads and personal generation', () => {
  const m = mind()
  for (const [i, p] of m.bodies.entries())
    if (i % 2 === 0)
      Object.assign(p, {
        load: 1075,
        capacity: 1100,
        supplyShare: 1100,
        supplyLimits: { capacity: 20000, load: 400, cap: 0 },
      })
  const split = project(m, 'Replicate', 0, now)
  assert.equal(split.outcome, 'supply')
  assert.match(split.detail, /1,035\.294 W/)
  assert.deepEqual(
    split.affected,
    m.bodies.filter((_, i) => i % 2 === 0).map((p) => p.id),
  )
  assert.equal(liveHands(m, 'Replicate', now)[0].watts, -64.706)
  assert.equal(project(m, 'Replicate', 1, now).outcome, 'body')
  Object.assign(m.bodies[0], { personalCapacity: 64.706, capacity: 1164.706 })
  assert.equal(project(m, 'Replicate', 0, now).affected.length, 15)
  m.conductor.rows[0].buffer = 26
  assert.equal(project(m, 'Replicate', 0, now).affected.length, 16)
  for (const [i, p] of m.bodies.entries())
    if (i % 2 === 0) p.supplyLimits = { capacity: 30000, load: 0, cap: 1100 }
  assert.equal(project(m, 'Replicate', 0, now).outcome, 'body')
  assert.deepEqual(project(m, 'Replicate', 0, now).affected, [])
})

test('stale or inconsistent station evidence is never offered as definite capacity', () => {
  const m = mind()
  const outcome = () => project(m, 'Replicate', 0, now)
  m.bodies[0].supplyLimits.load = 1
  assert.equal(outcome().outcome, 'unknown')
  for (const p of m.bodies) delete p.supplyLimits
  assert.match(outcome().detail, /at least/)
  m.bodies[0].supplyCount = 15
  assert.equal(outcome().outcome, 'unknown')
  m.bodies[0].supplyCount = 16
  m.bodies[2].supplyShare = 1799
  assert.equal(outcome().outcome, 'unknown')
  m.bodies[2].supplyShare = 1800
  m.state.bodyStatus['1-9'] = 'stale'
  assert.equal(outcome().outcome, 'unknown')
  assert.equal(project(m, 'Extract', 33, now).outcome, 'unknown')
})

test('profile projection reuses the existing station read and never replaces missing values with zero', async (t) => {
  const observer = JSON.parse(readFileSync(new URL('../src/observer.json', import.meta.url), 'utf8'))
  const { readPlayer } = load('network', { './observer.json': { __esModule: true, default: observer } })
  const station = {
    capacity: '20000000',
    load: '400000',
    connectionCapacityMaximum: '0',
    connectionCapacity: '1100000',
    connectionCount: '16',
  }
  const responses = {
    '/structs/player/1-1': {
      Player: { id: '1-1', substationId: '4-1' },
      gridAttributes: { capacity: '500', load: '0', structsLoad: '0', lastAction: '20' },
    },
    '/structs/substation/4-1': { Substation: { id: '4-1' }, gridAttributes: station },
    '/structs/production/player/1-1': { window: { height: '30' }, mine: {}, refine: {} },
  }
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    const path = new URL(url).pathname
    calls.push(path)
    assert.ok(path in responses)
    return { ok: true, json: async () => responses[path] }
  })
  const p = await readPlayer('1-1')
  assert.deepEqual(calls.sort(), Object.keys(responses).sort())
  assert.equal(p.supplyCount, 16)
  assert.equal(p.capacity, 1100.5)
  assert.deepEqual(p.supplyLimits, { capacity: 20000, load: 400, cap: 0 })
  delete station.load
  station.connectionCount = 'broken'
  const partial = await readPlayer('1-1')
  assert.equal(partial.supplyLimits, undefined)
  assert.equal(partial.supplyCount, undefined)
  assert.equal(partial.supplyShare, 1100)
})

test('interpolated first watch preserves the measured bookings, loads and handoff, with a separate payout drill', () => {
  const frame = (t, verb = 'Extract') => rehearse('handoff', verb, t).hands
  const workers = (t) =>
    frame(t)
      .filter((h) => h.state === 'working')
      .map((h) => h.name)
  assert.deepEqual(workers(0), ['Vesper', 'Caelum'])
  assert.equal(frame(0, 'Refine')[2].state, 'waiting')
  assert.deepEqual(workers(3), ['Vesper', 'Caelum', 'Ember'])
  assert.equal(frame(3, 'Refine')[2].state, 'working')
  assert.equal(frame(4).filter((h) => ['waiting', 'working'].includes(h.state)).length, 27)
  const total = frame(4).reduce(
    (w, h) => w + (h.slot % 2 ? 8463582 : 7336606) - Math.round(h.watts * 1000) - 25000,
    0,
  )
  assert.equal(total, 17475000)
  assert.deepEqual(workers(6), ['Vesper', 'Caelum'])
  assert.deepEqual(workers(7), ['Vesper', 'Caelum', 'Leto'])
  assert.match(frame(7)[3].detail, /1\/3.*No ore/)
  assert.equal(frame(7, 'Refine')[3].state, 'blocked')
  assert.equal(rehearse('payout', 'Refine', 6).hands[3].state, 'ready')
  assert.match(rehearse('payout', 'Extract', 6).hands[3].detail, /One new ore/)
  assert.deepEqual(frame(15), frame(0))
})

test('an interruption isolates one bearing, a late fleet returns, and the three trial outcomes are distinct', () => {
  for (const scene of ['lost', 'visitor', 'power', 'charge']) {
    const { hands, projection } = rehearse(scene, 'Extract', 4)
    assert.deepEqual(
      hands.filter((h) => h.state === scene).map((h) => h.id),
      projection.affected,
    )
    assert.equal(projection.affected.length, 1)
    assert.ok(!rehearse(scene, 'Extract', 9).hands.some((h) => h.state === scene))
  }
  assert.match(rehearse('late', 'Protect', 6).hands[6].detail, /overdue/)
  assert.equal(rehearse('late', 'Protect', 10).hands[6].state, 'ready')
  for (const [scene, verb, n] of [
    ['body', 'Protect', 0],
    ['turn', 'Refine', 1],
    ['supply', 'Replicate', 16],
  ]) {
    const { hands, projection } = rehearse(scene, verb, 4)
    assert.equal(projection.outcome, scene)
    assert.equal(projection.affected.length, n)
    assert.equal(hands.length, 32)
    assert.ok(hands.every((h, i) => h.slot === i && h.id === 'memory-' + i))
    assert.deepEqual(hands, rehearse(scene, verb, 12).hands)
  }
})
