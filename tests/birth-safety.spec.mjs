import test from 'node:test'
import assert from 'node:assert/strict'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

// Pure power and membership forecasts. No browser or live profile needed.
const lib = { react: {}, './network': {}, './orders/protocol': { CHAIN: 'isolated' } }
for (const name of ['will', 'collective', 'birth-model', 'energy-path', 'growth', 'birth-safety']) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(outputText, ['exports', 'require', 'localStorage'])(api, (path) => lib[path], {
    getItem: () => null,
  })
  lib['./' + name] = api
}
const { birthRoom, wakeTier } = lib['./birth-safety']
const now = 500000
const gate = {
  guild: '0-5',
  id: '4-5',
  closing: false,
  count: 1,
  cap: 0,
  capacity: 2000,
  load: 0,
  share: 1800,
  at: now,
}
const working = {
  id: '1-22',
  name: 'Fenn',
  guildId: '0-5',
  observedAt: now,
  powerVerified: true,
  substationId: gate.id,
  load: 575,
  capacity: 1800,
  personalCapacity: 0,
  structs: [],
  mine: { online: true },
  refine: { online: false },
}
function mind(...bodies) {
  return {
    own: bodies.length > 0,
    identities: bodies.map(({ id, guildId }) => ({ playerId: id, address: 'local-' + id, guildId })),
    state: {
      chainId: 'isolated',
      time: new Date(now).toISOString(),
      bodies: Object.fromEntries(bodies.map((p) => [p.id, p])),
      bodyStatus: Object.fromEntries(bodies.map((p) => [p.id, 'live'])),
    },
    conductor: { options: { reserve: 25 }, outstanding: () => false },
    campaign: { fleets: {}, policy: () => ({ reserveWatts: 350 }) },
    duties: { plans: {} },
    tasks: {},
  }
}
const pledge = { playerId: working.id, watts: 101, createdAt: now - 1, expiresAt: now + 1 }

test('the first hand needs a real line, a 25 W share and no pre-existing body', () => {
  const first = mind()
  first.state.time = ''
  first.state.chainId = ''
  assert.equal(birthRoom(first, gate, [], now).next, 900)
  assert.deepEqual(birthRoom(first, gate, [], now).holds, [])
  for (const invalid of [
    { ...gate, closing: true },
    { ...gate, at: now - 46000 },
    { ...gate, capacity: 55, share: 49.5 },
    { ...gate, cap: 24.999, share: 24.999 },
    { ...gate, count: 2 },
    { ...gate, share: NaN },
  ]) {
    assert.ok(birthRoom(first, invalid, [], now).holds.length)
  }
  assert.deepEqual([25, 574.999, 575, 1074.999, 1075, 5300].map(wakeTier), [25, 25, 575, 575, 1075, 1075])
})

test('a working hand keeps its duty floor plus each promised watt, even before storage events', () => {
  const m = mind(working)
  const id = working.id
  m.tasks[id] = { name: 'Extracting ore' }
  m.duties.plans[id] = { enabled: true, reserve: 225 }
  const exact = { ...pledge, watts: 100 }
  const enough = birthRoom(m, gate, [exact], now, [exact])
  assert.equal(enough.margin, 0)
  assert.deepEqual(enough.holds, [])
  for (const [heard, stored] of [
    [[pledge], []],
    [[], [pledge]],
    [[exact], [exact, { ...exact, watts: 1 }]],
  ]) {
    const short = birthRoom(m, gate, heard, now, stored)
    assert.equal(short.pressure, 1)
    assert.equal(short.margin, -1)
  }
  for (const p of [
    { ...pledge, rehearsal: true },
    { ...pledge, endedAt: now },
    { ...pledge, expiresAt: now },
  ])
    assert.equal(birthRoom(m, gate, [p], now).margin, 100)
  m.campaign.fleets[id] = { enabled: true }
  assert.equal(birthRoom(m, gate, [], now).pressure, 1)
  assert.deepEqual(birthRoom(m, { ...gate, id: '4-7' }, [], now).holds, [])
})

test('a dormant hand keeps the ability to power one rig and personal power counts once', () => {
  const weak = { ...gate, capacity: 1200, share: 1080 }
  const idle = { ...working, capacity: 1080, load: 75, mine: { online: false } }
  const split = birthRoom(mind(idle), weak, [], now)
  assert.equal(split.margin, -60)
  assert.equal(split.pressure, 1)
  const helped = birthRoom(mind({ ...idle, capacity: 1140, personalCapacity: 60 }), weak, [], now)
  assert.equal(helped.margin, 0)
  assert.deepEqual(helped.holds, [])
  // 575 W is enough for a manual turn, even just shy of the default
  // automation reserve. A split cannot quietly cost this option.
  const marginal = { ...gate, capacity: 640, share: 576 }
  assert.equal(birthRoom(mind({ ...idle, capacity: 576 }), marginal, [], now).pressure, 1)
  const nextRig = mind(working)
  nextRig.duties.plans[working.id] = { enabled: true, reserve: 0, slots: [{ key: 'refine' }] }
  assert.equal(birthRoom(nextRig, gate, [], now).pressure, 1)
})

test('a fresher reading cannot be ignored if it changes the branch during dispatch', () => {
  for (const patch of [
    { supplyCount: 2 },
    { supplyShare: 1000 },
    { supplyLimits: { capacity: 1800, load: 100, cap: 0 } },
  ]) {
    const m = mind({ ...working, observedAt: now + 1, ...patch })
    const report = birthRoom(m, gate, [], now + 1)
    assert.match(report.holds[0], /newer signal/)
    assert.deepEqual(birthRoom(m, { ...gate, at: now + 2 }, [], now + 2).holds, [])
  }
})

test('unverified, remote, changing and interrupted hands cannot silently lose power', () => {
  const id = working.id
  const held = (m) => assert.ok(birthRoom(m, gate, [], now).holds.length)
  for (const patch of [
    { observedAt: now - 106000 },
    { substationId: undefined },
    { powerVerified: false },
    { visitor: '9-8' },
    { personalCapacity: undefined },
  ])
    held(mind({ ...working, ...patch }))
  for (const change of [
    (m) => {
      m.preview = true
    },
    (m) => {
      m.state.chainId = 'other'
    },
    (m) => {
      m.state.time = new Date(now - 21000).toISOString()
    },
    (m) => {
      m.state.bodyStatus[id] = 'connecting'
    },
    (m) => {
      m.identities[0].guildId = '0-1'
    },
    (m) => {
      m.tasks[id] = { name: 'Activating refinery' }
    },
    (m) => {
      m.conductor.outstanding = () => true
    },
  ]) {
    const m = mind(working)
    change(m)
    held(m)
  }
  const sibling = { ...working, id: '1-23' }
  held(mind(working, sibling))
  const room = birthRoom(mind(working, sibling), { ...gate, count: 2, capacity: 4000 }, [], now)
  assert.equal(room.next, 1200)
  assert.equal(room.sharing, 2)
  assert.deepEqual(room.holds, [])
})
