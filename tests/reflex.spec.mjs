import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

// Only local storage and hooks are present. Bringing any order, player API
// or service into this rehearsal fails the isolated module load.
const source = readFileSync(new URL('../src/reflex.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const load = compileFunction(outputText, ['exports', 'require'])
const api = {},
  store = {}
let state
const hooks = {
  useState(initial) {
    if (!state) state = initial()
    return [
      state,
      (fn) => {
        state = typeof fn === 'function' ? fn(state) : fn
      },
    ]
  },
  useEffect(fn) {
    fn()
  },
}
load(api, (id) => {
  assert.ok(['./model', 'react'].includes(id), id)
  return id === 'react'
    ? hooks
    : {
        place: (p) => p.planetName,
        write: (k, v) => {
          store[k] = JSON.stringify(v)
        },
        read: (k, d) => (store[k] ? JSON.parse(store[k]) : d),
      }
})

const at = Date.now()
function body(i) {
  return {
    id: '1-' + i,
    planetId: '2-' + i,
    planetName: 'Station ' + i,
    height: 101,
    fleetStatus: 'onStation',
    fleetLocation: '2-' + i,
    capacity: 981.818,
    load: 1075,
    visitor: '',
    mine: { progress: 0, required: 3, online: true, solvedToday: false },
    structs: [{ type: 14, id: '5-' + i, locationId: '2-' + i, online: true, built: true, hp: 5, draw: 500 }],
  }
}
function scenario(n = 1) {
  const bodies = Array.from({ length: n }, (_, i) => body(i + 1))
  return {
    state: {
      bodies: Object.fromEntries(bodies.map((b) => [b.id, b])),
      height: 101,
      time: new Date(at).toISOString(),
      bodyStatus: Object.fromEntries(bodies.map((b) => [b.id, 'live'])),
    },
    identities: bodies.map((b) => ({ playerId: b.id, planetId: b.planetId, permissions: '1' })),
    tasks: {},
    campaign: { fleets: {} },
    assembly: { frames: [] },
    preview: false,
    issue() {
      assert.fail('a trial cannot issue orders')
    },
  }
}

test('ten existing worlds keep their bearings as 10,800 W split eleven ways', () => {
  const { branch, cues } = api
  assert.equal(branch('before').capacity, 1080)
  assert.equal(branch('before').margin, 5)
  assert.deepEqual(branch('arrival'), {
    incoming: 12000,
    shared: 10800,
    connected: 11,
    capacity: 981.818,
    load: 1075,
    margin: -93.182,
    newcomer: 956.818,
  })
  assert.equal(branch('stagger').margin, 406.818)
  assert.equal(branch('stagger').load, 575)
  assert.equal(branch('supply').margin, 5)
  assert.equal(branch('supply').connected, 11)
  assert.equal(branch('elsewhere').newcomer, null)
  assert.equal(branch('elsewhere').margin, 5)
  assert.deepEqual(
    cues('raw').map((c) => c.slot),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  )
  assert.equal(cues('raw')[9].delay, 2340)
  assert.equal(cues('grouped').length, 1)
})

test('proposals require a fresh owned body, an idle rig and solvable demand', () => {
  const { eligible } = api
  const m = scenario()
  const [record] = eligible(m, at)
  assert.equal(record.structId, '5-1')
  assert.equal(record.playerId, '1-1')
  assert.equal(record.source, 'live')
  assert.equal(record.draw, 500)
  for (const disturb of [
    (m) => (m.preview = true),
    (m) => (m.identities = []),
    (m) => (m.identities[0].planetId = '2-2'),
    (m) => (m.identities[0].permissions = '2'),
    (m) => (m.state.bodyStatus['1-1'] = 'stale'),
    (m) => m.state.height++,
    (m) => (m.state.time = ''),
    (m) => (m.tasks['1-1'] = {}),
    (m) => (m.assembly.frames = [{ owner: { id: '1-1' } }]),
    (m) => (m.campaign.fleets['1-1'] = { enabled: true }),
    (_, p) => (p.id = '1-3'),
    (_, p) => (p.visitor = '9-1'),
    (_, p) => (p.fleetStatus = 'away'),
    (_, p) => (p.load = p.capacity),
    (_, p) => (p.capacity = 574.999),
    (_, p) => (p.load = NaN),
    (_, p) => (p.mine.solvedToday = true),
    (_, p) => (p.mine.progress = 1),
    (_, p) => (p.mine.online = false),
    (_, p) => p.structs.push(...p.structs),
    (_, p) => (p.structs[0].draw = 0),
    (_, p) => (p.structs[0].type = 15),
    (_, p) => (p.structs[0].locationId = '2-9'),
    (_, p) => (p.structs[0].online = false),
    (_, p) => (p.structs[0].hp = 0),
  ]) {
    const testMind = scenario()
    disturb(testMind, testMind.state.bodies['1-1'])
    assert.deepEqual(eligible(testMind, at), [], String(disturb))
  }
  assert.deepEqual(eligible(m, at + 20_001), [])
})

test('one proposal per body per incident, separate from the synthetic replay', () => {
  const m = scenario(2)
  const logs = api.capture([api.rehearsal('raw', at)], m, at)
  assert.equal(logs.length, 3)
  assert.equal(logs[2].source, 'rehearsal')
  assert.equal(logs[2].mode, 'raw')
  assert.equal(api.capture(logs, m, at + 30), logs)
  m.state.bodyStatus['1-1'] = 'offline'
  assert.equal(api.capture(logs, m, at + 50), logs)
  m.state.bodyStatus['1-1'] = 'live'
  m.state.bodies['1-1'].capacity = 1200
  const restored = api.capture(logs, m, at + 60)
  assert.equal(restored[0].endedAt, at + 60)
  assert.equal(restored[0].capacity, 981.818)
  m.state.bodies['1-1'].capacity = 900
  for (const p of Object.values(m.state.bodies)) p.height++
  m.state.height++
  const next = api.capture(restored, m, at + 70)
  assert.equal(next.length, 4)
  assert.equal(next[0].playerId, '1-1')
  assert.equal(next[0].capacity, 900)
})

test('accept, decline and amendments remain distinct and local across reload', () => {
  const m = scenario(2)
  const draw = () => api.useShadow(m)
  draw()
  const { pending, respond, rehearse } = draw()
  assert.equal(pending.length, 2)
  respond(pending[0].id, 'accept')
  respond(pending[0].id, 'decline')
  respond(pending[1].id, 'decline')
  const example = rehearse('grouped')
  respond(example, 'amend', '  ')
  assert.equal(draw().records[0].decision, undefined)
  respond(example, 'amend', 'Wait for a second reading')
  draw()
  state = undefined
  const fresh = draw()
  assert.deepEqual(
    fresh.records.map((r) => r.decision),
    ['amend', 'accept', 'decline'],
  )
  assert.equal(fresh.records[0].amendment, 'Wait for a second reading')
  assert.equal(fresh.pending.length, 0)
  assert.equal(m.state.bodies['1-1'].structs[0].online, true)
  fresh.clear()
  assert.equal(api.useShadow(scenario(0)).records.length, 0)
})
