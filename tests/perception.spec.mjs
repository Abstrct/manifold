import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

// A clean module and local storage per test. No browser, audio or network.
const source = readFileSync(new URL('../src/perception.ts', import.meta.url), 'utf8')
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const load = compileFunction(js.outputText, ['exports', 'localStorage'])
function api(storage) {
  const result = {}
  load(result, storage)
  return result
}
const [a, b] = JSON.parse(readFileSync(new URL('../src/echoes.json', import.meta.url), 'utf8'))
const empty = { tasks: {}, memories: [], assembly: { frames: [] } }
const link = (players = [a, b]) => {
  const identities = players.map(({ id, planetId }) => ({ playerId: id, planetId }))
  const bodies = Object.fromEntries(players.map((p) => [p.id, p]))
  const bodyStatus = Object.fromEntries(players.map((p) => [p.id, 'live']))
  return {
    ...empty,
    preview: false,
    identities,
    bodies: players,
    state: { player: players[0], bodies, bodyStatus, status: 'live', height: players[0].height, events: [] },
  }
}
const observer = (player, status = 'live') => ({
  ...empty,
  identities: [],
  preview: false,
  bodies: [],
  state: { player, status, height: player.height, bodyStatus: {}, bodies: {}, events: [] },
})
const kinds = (cues) => cues.map((c) => c.kind)

test('bearing slots survive delayed profiles, missing identities, reordered restoration and reload', () => {
  let value,
    writes = 0
  const storage = {
    getItem: () => value,
    setItem: (_, v) => {
      value = v
      writes++
    },
  }
  const { reserveSlots, slotFor, locations, Perception } = api(storage)
  reserveSlots([a.id, '', b.id, a.id])
  const loading = link([a, b])
  delete loading.state.bodies[a.id]
  loading.bodies = [b]
  loading.state.bodyStatus[a.id] = 'connecting'
  const d = new Perception()
  assert.equal(slotFor(loading, b.id), 1)
  assert.equal(locations(loading)[0].player, undefined)
  assert.deepEqual(kinds(d.update(loading)), ['linked'])
  assert.equal(slotFor(link([b, a]), b.id), 1)
  assert.deepEqual(
    d.update(link()).map((c) => [c.id, c.kind, c.slot]),
    [[a.id, 'linked', 0]],
  )
  const detached = link([b])
  assert.deepEqual(
    locations(detached).map((s) => s.live),
    [false, true],
  )
  assert.deepEqual(kinds(d.update(detached)), ['lost'])
  assert.deepEqual(d.update(detached), [])
  assert.deepEqual(kinds(d.update(link())), ['recovery'])
  assert.equal(writes, 1, 'nothing is written during geometry queries or detection')
  const reload = api(storage)
  reload.reserveSlots([b.id, a.id, '1-1'])
  const other = { ...b, id: '1-1' }
  assert.deepEqual(
    reload.locations(link([other, b, a])).map((s) => s.id),
    [a.id, b.id, other.id],
  )
  assert.equal(reload.slotFor(link([other, b]), other.id), 2)
  assert.equal(reload.locations(observer(a)).length, 1)
  assert.equal(reload.slotFor(observer(b), b.id), 0)
  assert.equal(writes, 2)
})

test('a recording never impersonates a live body, even if it contains hazards', () => {
  const { Perception, locations, reserveSlots } = api()
  reserveSlots(['1-8', '1-9', '1-10'])
  const d = new Perception()
  const recorded = { ...a, capacity: 1, visitor: '9-4', charge: 0 }
  assert.deepEqual(d.update(observer(recorded, 'connecting')), [])
  assert.deepEqual(d.update(observer(recorded, 'offline')), [])
  assert.deepEqual(kinds(d.update(observer(a))), ['linked'])
  assert.deepEqual(kinds(d.update(observer(recorded, 'stale'))), ['lost'])
  assert.deepEqual(d.update(observer(recorded, 'offline')), [])
  assert.deepEqual(kinds(d.update(observer(a))), ['recovery'])
  const preview = { ...link([recorded, b]), preview: true, identities: [] }
  preview.state.bodyStatus[a.id] = 'offline'
  assert.deepEqual(
    locations(preview).map((s) => [s.slot, s.live]),
    [
      [0, false],
      [1, true],
    ],
  )
  assert.deepEqual(
    d.update(preview).map((c) => c.id),
    [b.id],
  )
  assert.deepEqual(d.update(preview), [])
})

test('loss is per body, repeated stale readings are quiet, and a return sets a fresh baseline', () => {
  const { Perception } = api()
  const d = new Perception()
  const unavailable = link()
  unavailable.state.bodyStatus[a.id] = 'offline'
  unavailable.state.bodyStatus[b.id] = 'stale'
  unavailable.state.status = 'stale'
  const warnings = d.update(unavailable)
  assert.deepEqual(kinds(warnings), ['lost', 'lost'])
  assert.ok(warnings.every((e) => e.priority >= 70))
  assert.deepEqual(d.update(unavailable), [])
  assert.deepEqual(kinds(d.update(link())), ['recovery', 'recovery'])
  const gap = link([
    { ...a, visitor: '9-14', charge: 0, capacity: 0 },
    { ...b, charge: 1 },
  ])
  gap.state.status = 'stale'
  gap.state.bodyStatus[a.id] = 'stale'
  assert.deepEqual(
    d.update(gap).map((e) => [e.kind, e.slot]),
    [
      ['lost', 0],
      ['charge', 1],
    ],
  )
  assert.deepEqual(d.update(gap), [])
  assert.deepEqual(kinds(d.update(link([a, { ...b, charge: 1 }]))), ['recovery'])
})

test('power and charge move across meaningful boundaries without sounding every cycle', () => {
  const { Perception, powerGrade, chargeGrade } = api()
  assert.deepEqual(
    [500, 499, 50, 49, 0, -0.001].map((capacity) => powerGrade({ capacity, load: 0 })),
    [0, 1, 1, 2, 2, 3],
  )
  assert.deepEqual(
    [5, 3, 2, 1, 0].map((charge) => chargeGrade({ charge })),
    [0, 0, 1, 1, 2],
  )
  const d = new Perception()
  const read = (margin, charge) => d.update(observer({ ...a, capacity: a.load + margin, charge }))
  read(500, 5)
  const soft = read(499, 2)
  assert.deepEqual(kinds(soft), ['power', 'charge'])
  assert.deepEqual(read(250, 1), [])
  const high = read(0, 0)
  assert.deepEqual(kinds(high), ['power', 'charge'])
  assert.ok(high.every((e) => e.priority >= 70))
  assert.ok(high[0].priority > soft[0].priority)
  assert.equal(read(-1, 1)[0].priority, 100)
  assert.deepEqual(read(-100, 2), [])
  assert.deepEqual(kinds(read(650, 3)), ['recovery', 'recovery'])
})

test('the same voice carries the name of a hand until its world has a name', () => {
  const { locations } = api()
  const [first, second] = locations(link([{ ...a, planetName: a.planetId }, { ...b, planetName: 'Hush' }]))
  assert.equal(first.name, a.name)
  assert.equal(second.name, 'Hush')
  assert.equal(locations(link([{ ...a, name: a.id }]))[0].name, 'Hand 1')
})

test('fleet, visitor and hull changes follow the right body and exclude rival losses', () => {
  const { Perception } = api()
  const d = new Perception()
  d.update(link())
  const away = { ...a, fleetLocation: '2-42', fleetStatus: 'away' }
  const damage = {
    ...b,
    visitor: '9-42',
    structs: b.structs.map((u) => (u.type === 1 ? { ...u, hp: u.hp - 1 } : u)),
  }
  const events = d.update(link([away, damage]))
  assert.deepEqual(
    events.map((e) => [e.kind, e.id, e.name]),
    [
      ['damage', b.id, b.name],
      ['visitor', b.id, b.name],
      ['fleet', a.id, a.name],
    ],
  )
  assert.deepEqual(d.update(link([away, damage])), [])
  assert.deepEqual(kinds(d.update(link())), ['recovery', 'arrival'])
  const moved = link([{ ...a, planetId: '2-72', planetName: 'Cloud', structs: [] }, b])
  moved.state.events = [
    { label: 'Struct lost', id: 'enemy', structId: '5-405', playerId: a.id, height: a.height },
  ]
  assert.deepEqual(kinds(d.update(moved)), ['arrival'])
  moved.state.events.unshift({ label: 'Struct lost', id: 'own', structId: b.structs[0].id, height: b.height })
  assert.deepEqual(kinds(d.update(moved)), ['damage'])
  assert.deepEqual(d.update(moved), [])
})

test('worker silence differs from signed outcomes and repeated receipts do not replay', () => {
  const { Perception } = api()
  const d = new Perception()
  let seq = 0
  const receipt = (outcome, detail = 'Extracting ore') => ({
    id: 'own-' + b.id + '-' + seq++,
    label: 'Order · ' + outcome,
    detail,
    playerId: b.id,
    height: b.height,
  })
  const m = link()
  m.memories = [receipt('Complete')]
  assert.deepEqual(kinds(d.update(m)), ['linked', 'linked'])
  m.tasks = { [b.id]: { name: 'Extracting ore', attempts: 0 } }
  assert.deepEqual(kinds(d.update(m)), ['work'])
  m.tasks[b.id].attempts = 40000
  assert.deepEqual(d.update(m), [])
  m.tasks = {}
  assert.deepEqual(d.update(m), [])
  for (const outcome of ['Interrupted', 'Process stopped.', 'Awaiting signal']) {
    m.memories.unshift(receipt(outcome))
    const cues = d.update(m)
    assert.deepEqual(kinds(cues), ['work'])
    assert.equal(cues[0].id, b.id)
    assert.deepEqual(d.update(m), [])
  }
  m.memories.unshift(receipt('Complete'))
  assert.deepEqual(kinds(d.update(m)), ['done'])
  const changed = { ...b, mine: { ...b.mine, progress: 1, solvedToday: true } }
  const after = { ...link([a, changed]), memories: m.memories }
  assert.deepEqual(d.update(after), [], 'the same completion also arrived in a sweep')
  after.memories.unshift(receipt('Complete', 'Building a cannon'))
  assert.deepEqual(kinds(d.update(after)), ['work'])
  after.assembly = { frames: [{ owner: a, id: '5-884', name: 'Cannon', ready: a.height + 3 }] }
  assert.deepEqual(kinds(d.update(after)), ['work'])
  after.assembly.frames[0].ready += 5
  assert.deepEqual(d.update(after), [])
  after.assembly = { frames: [] }
  assert.deepEqual(d.update(after), [])
})

test('urgent events precede a profile sweep without double alerts or confusing visiting hulls', () => {
  const { Perception } = api()
  const d = new Perception()
  const m = link()
  d.update(m)
  const base = { height: a.height, planetId: a.planetId, playerId: a.id }
  const ship = b.structs.find((s) => s.type === 1)
  m.state.events = [
    { ...base, id: '1', label: 'Fleet arrival', detail: '9-54 · ' + a.planetId },
    { ...base, id: '2', label: 'Fleet arrival', detail: a.fleetId + ' · ' + a.planetId },
    { ...base, id: '3', label: 'Hull change', structId: ship.id, detail: ship.id + ' · 6 → 4 HP' },
    { ...base, id: '4', label: 'Hull change', structId: '5-9', detail: '5-9 · 6 → 4 HP' },
    { ...base, id: '5', label: 'Fleet arrival', detail: '9-5 · ' + a.planetId, height: a.height - 30 },
  ]
  assert.deepEqual(
    d.update(m).map((e) => [e.kind, e.id]),
    [
      ['damage', b.id],
      ['visitor', a.id],
    ],
  )
  assert.deepEqual(d.update(m), [])
  const fresh = link([
    { ...a, visitor: '9-54' },
    { ...b, structs: b.structs.map((u) => (u === ship ? { ...u, hp: 4 } : u)) },
  ])
  fresh.state.events = m.state.events
  assert.deepEqual(d.update(fresh), [])
  fresh.state.events.unshift({ ...base, id: '6', label: 'Fleet departure', detail: '9-54 · ' + a.planetId })
  assert.deepEqual(kinds(d.update(fresh)), ['recovery'])
  m.state.events = fresh.state.events
  assert.deepEqual(d.update(m), [])
})

test('a new hand answers on its first live signal, never on enrollment, replay or reconnect', () => {
  const { Perception } = api()
  const d = new Perception()
  d.update(link([a]))
  const memories = [{ id: 'born.' + b.id, playerId: b.id, label: 'Mind replicated' }]
  const joining = { ...link(), memories }
  delete joining.state.bodies[b.id]
  joining.bodies = [a]
  joining.state.bodyStatus[b.id] = 'connecting'
  assert.deepEqual(d.update(joining), [])
  const together = { ...link(), memories }
  const answers = d.update(together)
  assert.deepEqual(
    answers.map(({ kind, slot, id }) => [kind, slot, id]),
    [['newborn', 1, b.id]],
  )
  assert.deepEqual(d.update(together), [])
  assert.deepEqual(kinds(new Perception().update(together)), ['linked', 'linked'])
  d.update(joining)
  assert.deepEqual(kinds(d.update(together)), ['recovery'])
})

test('a confirmed artillery volley has its own recoil. A duel return cannot sound like a scored raid', () => {
  const { Perception } = api()
  const d = new Perception(),
    m = link()
  d.update(m)
  const event = {
    id: 'sortie.' + b.id + '.1999.1',
    playerId: b.id,
    height: b.height,
    label: 'Sortie',
    detail: 'Artillery volley 1 of 3.',
  }
  m.memories.push(event)
  const hits = d.update(m)
  assert.equal(hits.filter((c) => c.kind === 'volley' && c.id === b.id && c.slot === 1).length, 1)
  assert.ok(!kinds(d.update(m)).includes('volley'))
  m.memories.push(
    { ...event, id: 'sortie.' + a.id + '.1999.2' },
    { ...event, id: 'sortie.' + b.id + '.1999.3', label: 'Waiting' },
  )
  assert.ok(!kinds(d.update(m)).includes('volley'))
  m.memories.push({
    ...event,
    id: 'sortie.' + b.id + '.1999.4',
    label: 'Duel returned',
    detail: 'I came home from the duel. The store was empty.',
  })
  const back = kinds(d.update(m))
  assert.ok(back.includes('arrival'))
  assert.ok(!back.includes('raidWon'))
})
