import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'
import { catalogue } from './formation-fixture.mjs'

// Use the actual foundry and duty rules. Neither transport nor browser storage
// is available, and orders are collected only when a test exercises a gesture.
const modules = {
  react: {},
  './network': {},
  './model': { read: () => 'linked' },
  './orders': {},
  './orders/messages': { checkPermission() {} },
  './orders/protocol': { CHAIN: 'test' },
  './last-ore': { extractionHold: () => '' },
}
for (const name of ['collective', 'energy-path', 'energy', 'foundry', 'formation', 'first-life']) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(outputText, ['exports', 'require', 'localStorage'])(api, (path) => modules[path], {
    getItem: () => null,
  })
  modules['./' + name] = api
}
const types = new Map(catalogue.map((t) => [t.id, t]))
const firstImpulse = (m) => modules['./first-life'].firstImpulse(m, types)
const fresh = {
  id: '1-1',
  guildId: '0-5',
  name: 'Tern',
  capacity: 1400,
  load: 25,
  charge: 5,
  powerVerified: true,
  observedAt: Date.now() - 1000,
  planetId: '',
  fleetId: '',
  structs: [],
  ore: 0,
  deadline: Math.ceil(Date.now() / 1000) + 3600,
  windowSeconds: 86400,
  mine: { progress: 0, required: 3, online: false, solvedToday: false },
  refine: { progress: 0, required: 6, online: false, solvedToday: false },
}
const home = {
  ...fresh,
  planetId: '2-1',
  fleetId: '9-1',
  fleetLocation: '2-1',
  fleetStatus: 'onStation',
  planetOre: 5,
  load: 75,
  observedAt: Date.now(),
  structs: [
    {
      id: '5-7',
      name: 'Command Ship',
      type: 1,
      locationId: '9-1',
      ambit: 'land',
      slot: 0,
      built: true,
      hp: 6,
      online: true,
      draw: 50,
    },
  ],
}
const frame = {
  id: '5-1',
  type: 14,
  locationId: '2-1',
  slot: 0,
  ambit: 'land',
  built: false,
  online: false,
  hp: 5,
  draw: 0,
}
const built = { ...home, structs: [...home.structs, { ...frame, built: true }] }
function mind(...bodies) {
  const calls = []
  const identities = bodies.map((p) => ({
    playerId: p.id,
    guildId: p.guildId,
    address: 'inert' + p.id,
    permissions: '33554431',
  }))
  return {
    calls,
    bodies,
    own: true,
    distributed: bodies.length > 1,
    identities,
    identity: identities[0],
    state: {
      bodies: Object.fromEntries(bodies.map((p) => [p.id, p])),
      bodyStatus: Object.fromEntries(bodies.map((p) => [p.id, 'live'])),
      chainId: 'test',
      time: new Date().toISOString(),
    },
    conductor: {
      rows: bodies.map((p) => ({ id: p.id, fresh: true })),
      options: { reserve: 25 },
      current: () => ({ active: false, generation: 0 }),
      outstanding: () => false,
    },
    afterTurn: {},
    sortie: {},
    campaign: { fleets: {} },
    tasks: {},
    assembly: { frames: [] },
    memories: [],
    duties: {
      plans: {},
      start: (id, rule) => calls.push({ id, rule }),
      current() {
        return { plans: this.plans }
      },
    },
    issue: (order, title, id) => calls.push({ order, id }),
    open: (panel) => calls.push(panel),
  }
}
test('an unbound life finds a world once, including when the world arrives before the order result', () => {
  const m = mind(fresh)
  const first = firstImpulse(m)
  assert.deepEqual(m.calls, [])
  first.act()
  assert.deepEqual(m.calls, [{ id: '1-1', order: { kind: 'explore' } }])
  m.memories = [
    {
      playerId: fresh.id,
      label: 'Order · Complete',
      detail: first.title,
      time: new Date(fresh.observedAt + 1).toISOString(),
    },
  ]
  assert.equal(firstImpulse(m).title, 'Listen again')
  const landed = mind(home)
  landed.memories = m.memories
  firstImpulse(landed).act()
  assert.deepEqual(landed.calls, [{ id: '1-1', order: { kind: 'build', typeId: 14, slot: 0, ambit: 'land' } }])
})
test('assembly can resume but a tracked frame frees attention to replicate', () => {
  const m = mind({ ...home, load: 575, structs: [...home.structs, { ...frame, draw: 500 }] })
  firstImpulse(m).act()
  assert.deepEqual(m.calls, [{ id: '1-1', order: { kind: 'completeBuild', structId: '5-1' } }])
  m.assembly.frames = [{ owner: home, id: frame.id, name: 'Extractor', ready: 200 }]
  m.state.height = 199
  const next = firstImpulse(m)
  assert.match(next.thought, /1 cycle\./)
  next.act()
  assert.equal(m.calls.at(-1), 'replicate')
})
test('a light first world can land at exactly 75 W and can see how much farther to a rig', () => {
  assert.equal(firstImpulse(mind({ ...fresh, capacity: 74 })).title, 'Feel my supply')
  const m = mind({ ...fresh, capacity: 75 })
  const next = firstImpulse(m)
  assert.match(next.thought, /need more power/)
  next.act()
  assert.deepEqual(m.calls, [{ id: fresh.id, order: { kind: 'explore' } }])
  assert.equal(firstImpulse(mind({ ...home, capacity: 575, charge: 1 })).title, 'Feel my charge')
  assert.equal(firstImpulse(mind({ ...home, capacity: 575, charge: 2 })).title, 'Build extractor')
  m.afterTurn.active = { reserve: 25 }
  assert.equal(firstImpulse(m).title, 'Follow my watch')
  m.conductor.outstanding = () => true
  assert.equal(firstImpulse(m), undefined)
})
test('one gesture covers one production window, favoring refined output only once ore is stored', () => {
  const m = mind(built)
  const next = firstImpulse(m)
  assert.match(next.thought, /Cut 1 of 3/)
  next.act()
  assert.deepEqual(m.calls[0], { id: '1-1', rule: { mode: 'mine', first: 'nearest', reserve: 0, windows: 1 } })
  const credit = { ...built, mine: { ...built.mine, progress: 1, solvedToday: true } }
  assert.equal(firstImpulse(mind(credit)).title, 'Grow a second hand')
  const stock = { ...credit, ore: 1 }
  assert.equal(firstImpulse(mind(stock)).title, 'Build refinery')
  const paired = mind({
    ...stock,
    structs: [...stock.structs, { ...frame, type: 15, id: '5-2', slot: 1, built: true }],
  })
  firstImpulse(paired).act()
  assert.equal(paired.calls[0].rule.mode, 'refine')
})
test('a second hand can explore while the first works, with no reassignment', () => {
  const m = mind({ ...built, mine: { ...built.mine, online: true } }, { ...fresh, id: '1-2', name: 'Wren' })
  m.duties.plans['1-1'] = { enabled: true, slots: [{ key: 'mine' }], reason: 'Working' }
  m.tasks['1-1'] = { name: 'Extracting ore' }
  const next = firstImpulse(m)
  assert.equal(next.name, 'Wren')
  next.act()
  assert.deepEqual(m.calls, [{ id: '1-2', order: { kind: 'explore' } }])
})
test('public, interrupted and occupied hands cannot acquire a suggested order', () => {
  const m = mind(home)
  for (const changes of [
    { own: false },
    { preview: true },
    { identities: [] },
    { conductor: { active: true } },
    { sortie: { activeId: home.id } },
    { tasks: { [home.id]: {} } },
    { campaign: { fleets: { [home.id]: { enabled: true } } } },
  ]) {
    assert.equal(firstImpulse({ ...m, ...changes }), undefined)
  }
  assert.equal(firstImpulse(mind({ ...home, visitor: '9-5' })), undefined)
  assert.equal(firstImpulse(mind({ ...home, capacity: 85 })).title, 'Feel my supply')
  m.state.bodyStatus[home.id] = 'stale'
  assert.equal(firstImpulse(m).title, 'Listen again')
  assert.deepEqual(m.calls, [])
})
