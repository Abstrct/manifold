import test from 'node:test'
import assert from 'node:assert/strict'
import { compileFunction } from 'node:vm'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { catalogue, scenario } from './formation-fixture.mjs'
import { generator, generators } from './formation-generator.mjs'

const types = new Map([...catalogue, ...generators].map((t) => [t.id, t]))
let answer
const game = {
  './observer.json': { player: scenario().p, time: new Date().toISOString() },
  './model': { read: () => 'linked' },
  'cosmjs-types/binary': createRequire(import.meta.url)('cosmjs-types/binary'),
  react: {},
}
const store = new Map()
for (const name of [
  'network',
  'orders/protocol',
  'orders/messages',
  'collective',
  'last-ore',
  'energy-path',
  'energy',
  'formation',
  'mending',
]) {
  const file = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(file, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(outputText, ['exports', 'require', 'localStorage', 'fetch'])(
    api,
    (path) => game[path],
    {
      getItem: (k) => store.get(k) ?? null,
    },
    async (url) => answer(url),
  )
  if (name === 'network') api.readTypes = async () => types
  if (name === 'orders/protocol') {
    api.CHAIN = 'inert'
    game['./protocol'] = api
  }
  game['./' + name] = api
}
const { formation, berth, issueFormation, assemblyGuard, guardCost, directive } = game['./formation']
const ore = { kind: 'build', typeId: 14, slot: 0, ambit: 'land' }
const gun = { ...ore, typeId: 8 }
const shot = (m, order = ore, pledges = [], options = {}) => formation(m, '1-7', order, types, pledges, options)
const example = (patch = {}) => {
  store.clear()
  const s = scenario()
  Object.assign(s.p, patch)
  return s
}
function engine(opts) {
  const sim = example()
  const records = generator(sim, opts)
  answer = records.answer
  const supply = (final = false) => game['./network'].readGeneratorSupply(sim.p, sim.rig, records.rate, final)
  return { ...sim, records, supply, rest: { kind: 'deactivate', structId: sim.rig.id } }
}

test('three generator designs draw power once through assembly and start with no free generation', () => {
  for (const [typeId, watts] of [
    [20, 500],
    [21, 10000],
    [22, 100000],
  ]) {
    const { m, p, rig } = example({ capacity: 75 + watts, charge: 1 })
    const order = { ...ore, typeId, ambit: 'water' }
    const frame = shot(m, order)
    assert.ok(frame.consent)
    assert.deepEqual([frame.charge, frame.during, frame.after, frame.awake], [1, 0, 0, undefined])
    p.charge = 0
    assert.ok(!shot(m, order).consent)
    Object.assign(rig, { type: typeId, draw: watts, ambit: 'water' })
    p.structs.push(rig)
    p.load += watts
    assert.match(shot(m, { ...order, ambit: 'land' }).hold, /limit/)
    const done = shot(m, { kind: 'completeBuild', structId: rig.id })
    assert.ok(done.consent)
    assert.equal(done.after, 0)
    Object.assign(rig, { built: true, draw: 0 })
    p.load -= watts
    const wake = () => shot(m, { kind: 'activate', structId: rig.id })
    assert.match(wake().hold, /2 more cycles/)
    p.charge = 2
    assert.ok(wake().consent)
    assert.equal(wake().after, 0)
  }
})

test('resting removes only the selected supply, counts each address and preserves obligations to the milliwatt', async () => {
  for (const [type, watts, expected] of [
    [20, 500, 2000],
    [21, 10000, 5000],
    [22, 100000, 10000],
  ]) {
    const { m, rest, supply } = engine({ type, other: 100100, share: 575 })
    const output = await supply(true)
    const plan = shot(m, rest, [], { supply: output })
    assert.ok(plan.consent)
    assert.deepEqual([plan.lostSupply, plan.available, plan.after], [expected, 100600 + expected - watts, 100600])
  }
  const { m, p, rest, supply, pledge } = engine({ share: 144.999 })
  const paid = await supply()
  assert.equal(paid.fuel, 1000000)
  const view = shot(m, rest, [pledge], { supply: paid })
  assert.deepEqual([view.available, view.after, view.charge, view.consent], [1499.999, -0.001, 0, undefined])
  const enough = shot(m, rest, [{ ...pledge, watts: 44 }], { supply: paid })
  assert.ok(enough.consent)
  assert.equal(enough.after, 0.999)
  for (const replacement of [
    null,
    undefined,
    { ...paid, observedAt: Date.now() - 31000 },
    { ...paid, rate: 5 },
    { ...paid, output: 0 },
  ]) {
    const held = shot(m, rest, [], { supply: replacement })
    assert.ok(!held.consent)
    assert.equal(held.after, undefined)
  }
  p.load++
  assert.ok(!shot(m, rest, [], { supply: paid }).consent)
})

test('a verified unfueled generator releases its whole load even in a shortage', async () => {
  const { m, rest, supply } = engine({ fuels: [], share: 500 })
  const view = shot(m, rest, [], { supply: await supply(true) })
  assert.deepEqual([view.available, view.after, view.lostSupply], [-75, 425, 0])
  assert.ok(view.consent)
})

test('old positions contribute at their own rates and a new burn changes only the paying position', async () => {
  // 2g at rate 3 and 7g at rate 2. Repricing the first to 2 on the
  // next burn costs 2kW. The second position lasts at its stored rate.
  const { m, rest, supply, records } = engine({ fuels: [2000000, 7000000], rates: [3, 2] })
  const paid = await supply()
  assert.deepEqual([paid.fuel, paid.output, paid.onBurn], [9000000, 20000000, -2000000])
  const view = shot(m, rest, [], { supply: paid })
  assert.deepEqual([view.lostSupply, view.after], [20000, 500])
  assert.ok(view.consent)
  records.vault.address = records.page.Infusion[1].address
  assert.equal((await supply()).onBurn, 0)
  records.vault.ownerId = '1-8'
  const missing = await supply()
  assert.equal(missing.onBurn, null)
  assert.ok(shot(m, rest, [], { supply: missing }).consent)
})

test('incomplete, inconsistent or foreign readings can never stand in for a quiet generator', async () => {
  for (const alter of [
    (r) => delete r.page.pagination,
    (r) => (r.page.pagination.next_key = 'more'),
    (r) => (r.page.pagination.total = '3'),
    (r) => r.page.Infusion.push(r.page.Infusion[0]),
    (r) => (r.page.Infusion[0].ownerId = '1-8'),
    (r) => (r.page.Infusion[0].playerId = '1-8'),
    (r) => (r.page.Infusion[0].destinationId = '5-1'),
    (r) => (r.page.Infusion[0].destinationType = 'reactor'),
    (r) => (r.page.Infusion[0].generatorDisabled = true),
    (r) => (r.page.Infusion[0].power = '499999'),
    (r) => (r.page.Infusion[0].ratio = 1),
    (r) => (r.page.Infusion[0].commission = '0.1'),
    (r) => (r.page.Infusion[0].fuel = 'NaN'),
    (r) => (r.page.Infusion[0].defusing = '1'),
    (r) => (r.machine.Struct.owner = '1-5'),
    (r) => (r.machine.Struct.locationType = 'fleet'),
    (r) => (r.machine.structAttributes.isOnline = false),
    (r) => (r.machine.Struct.slot = '2'),
    (r) => (r.machine.Struct.type = '21'),
  ]) {
    const { records, supply } = engine()
    alter(records)
    await assert.rejects(supply(), String(alter))
  }
})

test('late output, grid, orbit and authority changes hold a rest in the original hand', async () => {
  for (const alter of [
    (r) => r.page.Infusion.pop(),
    (r) => (r.owner.gridAttributes.load = '26000'),
    (r) => (r.owner.gridAttributes.capacity = '2000001'),
    (r) => (r.station.gridAttributes.connectionCapacity = '574999'),
    (r) => (r.planet.Planet.locationListCount = '1'),
    (r) => (r.fleet.Fleet.status = 'moving'),
    (r) => (r.owner.Player.planetId = '2-8'),
    (r) => (r.planet.Planet.land[0] = '5-20'),
    (r) => (r.machine.structAttributes.isDestroyed = true),
  ]) {
    const { m, rest, records, supply, owner } = engine()
    let order, allowed
    m.issue = (o, _, id, after, check) => {
      assert.equal(id, '1-7')
      order = o
      allowed = check
    }
    issueFormation(m, rest, 'Rest', types, [], undefined, await supply())
    assert.ok(allowed(m))
    assert.ok(await order.verifySupply())
    owner.permissions = '0'
    assert.ok(!allowed(m))
    owner.permissions = '33554431'
    assert.ok(allowed(m))
    alter(records)
    assert.equal(await order.verifySupply(), false, String(alter))
    assert.ok(!allowed(m))
  }
})

test('ordinary duties and watch releases have different effects on a fuel order', () => {
  const { m, p } = example()
  const { commandEffects } = game['./formation']
  m.duties.plans[p.id] = { enabled: true, session: 1, reserve: 25 }
  assert.equal(commandEffects(m, p.id, 'infuse'), '')
  assert.match(commandEffects(m, p.id, 'deactivate'), /production duty/)
  m.conductor.active = true
  m.conductor.instinct = true
  m.conductor.rows[0].owned = true
  assert.match(commandEffects(m, p.id, 'infuse'), /leaves Instinct.*production duty/)
})

test('a 500 W frame is affordable at exactly 575 W with no obligations, never using promised watts', () => {
  const { m, p, pledge } = example({ capacity: 575 })
  const direct = shot(m)
  assert.ok(direct.consent)
  assert.deepEqual([direct.available, direct.during, direct.after, direct.awake], [500, 0, 500, 0])
  assert.equal(shot(m, ore, [pledge]).during, -70)
  p.capacity = 820
  m.conductor.active = true
  m.conductor.options.reserve = 98
  m.afterTurn.active = { reserve: 200 }
  m.duties.plans[p.id] = { enabled: true, reserve: 120, session: 7 }
  const exactly = shot(m, ore, [pledge])
  assert.ok(exactly.consent)
  assert.equal(exactly.during, 0)
  assert.equal(exactly.reserve, 200)
  assert.equal(exactly.promised, 45)
  assert.match(exactly.effect, /gentle watch/)
  assert.match(exactly.effect, /production duty/)
  const more = shot(m, ore, [{ ...pledge, watts: 46 }])
  assert.equal(more.during, -1)
  assert.ok(!more.consent)
})

test('construction and completion use different live costs and reserve only positive deltas for other frames', () => {
  const { m, p, rig } = example({ capacity: 140 })
  const tooClose = shot(m, gun)
  assert.deepEqual([tooClose.during, tooClose.after], [5, -10])
  assert.ok(!tooClose.consent)
  p.capacity = 150
  assert.ok(shot(m, gun).consent)
  const artillery = { ...rig, id: '5-8', type: 8, locationId: p.fleetId, draw: 60 }
  p.structs.push(artillery)
  p.load = 135
  p.capacity = 649
  assert.deepEqual(berth(p, 8, 'land', types).slots, [1, 2, 3])
  assert.deepEqual(berth(p, 14, 'land', types).slots, [0, 1, 2, 3])
  const side = shot(m)
  assert.equal(side.pending, 15)
  assert.equal(side.during, -1)
  assert.equal(side.consent, undefined)
  const finish = shot(m, { kind: 'completeBuild', structId: '5-8' })
  assert.equal(finish.after, 499)
  assert.equal(finish.pending, 0)
  assert.ok(finish.consent)
  artillery.draw = 59
  assert.ok(!shot(m).consent)
})

test('charge, dedicated command berth, control, occupation and limits remain bound to the selected hand', () => {
  const { m, p, owner, rig } = example({ charge: 2 })
  assert.ok(shot(m).consent)
  assert.match(shot(m, gun).hold, /1 more cycle/)
  assert.ok(!shot(m, { ...ore, ambit: 'space' }).consent)
  assert.ok(!shot(m, { ...ore, slot: 7 }).consent)
  p.structs.push({ ...rig, draw: 0, built: true })
  assert.match(shot(m).hold, /limit/)
  p.structs.shift()
  assert.match(shot(m, { ...ore, typeId: 15, slot: 1 }).hold, /Command Ship/)
  const command = { ...ore, typeId: 1 }
  assert.ok(shot(m, command).consent)
  assert.ok(!shot(m, { ...command, slot: 2 }).consent)
  owner.permissions = '1'
  assert.ok(!shot(m, command).consent)
})
test('unsafe roles, weak readings, changed schedules and pending work veto before release', () => {
  for (const patch of [
    (s) => (s.m.preview = true),
    (s) => (s.m.scoped = '1-9'),
    (s) => (s.m.duties.plans[s.p.id] = { enabled: true, reserve: 246 }),
    (s) => (s.p.fleetLocation = '2-8'),
    (s) => (s.p.visitor = '9-9'),
    (s) => (s.p.powerVerified = false),
    (s) => (s.p.observedAt -= 106000),
    (s) => (s.m.state.time = ''),
    (s) => (s.m.state.chainId = 'other'),
    (s) => (s.m.tasks[s.p.id] = { name: 'Extracting ore', owner: s.p }),
    (s) => (s.m.campaign.fleets[s.p.id] = { enabled: true }),
    (s) => (s.m.sortie.activeId = s.p.id),
    (s) => (s.m.conductor.outstanding = () => true),
    (s) => (s.m.assembly.frames = [s.frame]),
    (s) => (s.m.memories = [{ playerId: s.p.id, label: 'Order · Awaiting signal' }]),
    (s) => (s.m.memories = [{ playerId: s.p.id, label: 'Order · Complete', time: s.m.state.time }]),
  ]) {
    const s = example()
    s.m.distributed = true
    s.m.scoped = s.p.id
    patch(s)
    const view = shot(s.m)
    assert.ok(!view.consent, String(patch))
    issueFormation(s.m, ore, 'Building', types, [])
  }
  const { m, pledge } = example()
  const promise = { ...pledge, watts: 0, role: 'One relief window' }
  assert.ok(!shot(m, ore, [promise]).consent)
  assert.ok(shot(m, ore, [{ ...promise, rehearsal: true }]).consent)
})

test('a preflight captures the selected owner, even when the visible hand changes after release', () => {
  const { m, p, owner, pledge } = example()
  const id = p.id
  m.duties.plans[id] = { enabled: true, session: 1, reserve: 200 }
  m.distributed = true
  m.scoped = id
  let permits
  m.issue = (order, description, playerId, _, check) => {
    assert.deepEqual(order, ore)
    assert.equal(playerId, id)
    permits = check
    m.duties.plans[id].enabled = false
    m.tasks[id] = { owner: p, name: description }
  }
  issueFormation(m, ore, 'Building', types, [pledge])
  const global = {
    ...m,
    identity: { playerId: '1-9' },
    state: { ...m.state, player: { id: '1-9' } },
    scoped: undefined,
  }
  assert.equal(permits(global), true)
  store.set('echo.collective.pledges', JSON.stringify([{ ...pledge, watts: 46 }]))
  assert.equal(permits(global), false)
  store.clear()
  assert.equal(permits(global), true)
  for (const patch of [
    { visitor: '9-9' },
    { charge: 1 },
    { planetId: '2-9' },
    { fleetId: '9-8' },
    { capacity: 819.999 },
    { structs: [...p.structs, { ...p.structs[0], type: 18, locationId: p.planetId }] },
  ])
    assert.equal(permits({ ...global, state: { ...global.state, bodies: { [id]: { ...p, ...patch } } } }), false)
  assert.equal(permits({ ...global, identities: [{ ...owner, address: 'changed' }] }), false)
  m.duties.plans[id] = { enabled: true, session: 2, reserve: 0 }
  assert.equal(permits(global), false)
  m.duties.plans[id].enabled = false
  m.conductor.generation++
  assert.equal(permits(global), false)
})

test('finishing a rig gives back its frame, waking it needs a booking, and work cannot follow another booking', () => {
  const { m, p, rig, pledge } = example({ load: 575 })
  p.structs.push(rig)
  const order = { kind: 'completeBuild', structId: rig.id }
  const complete = shot(m, order, [pledge])
  assert.equal(complete.after, 675)
  assert.equal(complete.awake, 175)
  assert.ok(complete.consent)
  rig.built = true
  rig.draw = 0
  p.load = 75
  const wake = { ...order, kind: 'activate' }
  assert.equal(shot(m, wake, [pledge]).after, 175)
  Object.assign(p.mine, { activationBlocker: 'unbound', structId: '', attempt: '0' })
  assert.ok(shot(m, wake, [pledge]).consent)
  p.mine.attempt = '1'
  assert.ok(!shot(m, wake).consent)
  p.mine.attempt = '0'
  p.mine.activationBlocker = 'locked'
  assert.ok(!shot(m, wake).consent)
  p.mine.activationBlocker = ''
  p.capacity = 500
  assert.ok(!shot(m, wake).consent)
  p.capacity = 820
  p.load = 575
  rig.online = true
  rig.draw = 500
  p.mine = { ...p.mine, online: true, attempt: '1', structId: rig.id }
  const work = { ...order, kind: 'mine' }
  const view = shot(m, work)
  assert.ok(view.consent)
  assert.equal(shot(m, { ...order, kind: 'deactivate' }).after, 745)
  p.mine.attempt = '2'
  assert.ok(!shot(m, work, [], { sent: view.consent }).consent)
  p.mine.solvedToday = true
  assert.ok(!shot(m, work).consent)
})
test('a tracked completion checks its own frame after a manual dialog is gone', async () => {
  const { m, p, frame, rig, pledge } = example({ capacity: 150, load: 135 })
  Object.assign(rig, { type: 8, locationId: p.fleetId, draw: 60 })
  p.structs.push(rig)
  m.assembly.frames.push(frame)
  m.tasks[p.id] = { name: 'Assembling', owner: p }
  const guard = await assemblyGuard(frame, () => m)
  assert.equal(guard(), true)
  store.set('echo.collective.pledges', JSON.stringify([pledge]))
  assert.equal(guard(), false)
  store.clear()
  p.visitor = '9-88'
  assert.equal(guard(), false)
  p.visitor = ''
  rig.slot = 2
  assert.equal(guard(), false)
  rig.slot = 0
  assert.equal((await assemblyGuard({ ...frame, ready: p.height + 1 }, () => m))(), false)
  assert.equal((await assemblyGuard(frame, () => null))(), false)
  m.duties.plans[p.id] = { enabled: true, session: 6, reserve: 0 }
  assert.equal(guard(), false)
})

test('a manual wake prices this design, retaining the standing duty threshold and clear booking requirement', () => {
  const { m, p, rig } = example({ capacity: 425, charge: 1 })
  p.structs.push({ ...rig, built: true, draw: 0 })
  const price = new Map(types)
  price.set('14', { ...types.get('14'), activateCharge: '1', passiveDraw: '350000' })
  const wake = () => formation(m, p.id, { kind: 'activate', structId: rig.id }, price, [])
  assert.equal(wake().after, 0)
  assert.ok(wake().consent)
  assert.ok(game['./energy'].condition(p, 'mine', 0))
  p.charge = 0
  assert.ok(!wake().consent)
  p.charge = 1
  p.mine.solvedToday = undefined
  assert.ok(!wake().consent)
})

test('a growth landing keeps room for a first rig and four cycles without issuing the build', () => {
  const { m, p } = example({ capacity: 625, load: 25, structs: [], planetId: '', fleetId: '' })
  let check
  m.issue = (order, title, id, _, allowed) => {
    assert.deepEqual(order, { kind: 'explore' })
    check = allowed
  }
  const step = directive(m, p.id, { kind: 'explore' }, types, [], { minimum: 50, preserve: true, firstRig: true })
  assert.equal(step.detail, '0 W spare with room for my first rig')
  step.issue('Find my first world')
  assert.ok(check(m))
  p.capacity = 624.999
  assert.ok(!check(m))
  p.capacity = 625
  p.charge = 3
  assert.ok(!check(m))
  assert.ok(shot(m, { kind: 'explore' }).consent)
})

test('a first-life shortcut names the new hand, leaves a standing instruction intact and keeps the stated floor', () => {
  const { m, p } = example({ capacity: 675 })
  m.distributed = true
  m.identity = { playerId: '1-2' }
  m.state.player = { id: '1-2' }
  const approach = () => directive(m, p.id, ore, types, [], { minimum: 100, preserve: true })
  assert.equal(approach().detail, '0 W spare while forming · 500 W when finished')
  m.afterTurn.active = { reserve: 25 }
  assert.equal(approach().disabled, true)
  m.afterTurn.active = undefined
  m.duties.plans[p.id] = { enabled: true, reserve: 50, session: 1 }
  assert.equal(approach().disabled, true)
  m.duties.plans[p.id].enabled = false
  let check
  m.issue = (order, title, id, _, allowed) => {
    assert.equal(id, p.id)
    check = allowed
  }
  approach().issue('Form my extractor')
  assert.ok(check(m))
  p.capacity = 674.999
  assert.ok(!check(m))
  p.capacity = 675
  m.afterTurn.active = { reserve: 25 }
  assert.ok(!check(m))
})

test('the same unbroken booking has thirty seconds to begin and five seconds to settle', () => {
  const { m, p, rig } = example({ load: 575 })
  p.structs.push({ ...rig, built: true, online: true })
  Object.assign(p.mine, { online: true, attempt: '1', structId: rig.id })
  p.deadline = Math.ceil(Date.now() / 1000) + 31
  const deadline = p.deadline * 1000
  const order = { kind: 'mine', structId: rig.id }
  const sent = shot(m, order).consent
  assert.ok(sent)
  p.observedAt = deadline - 30000
  m.state.time = new Date(p.observedAt).toISOString()
  assert.ok(!shot(m, order, [], { now: p.observedAt }).consent)
  p.observedAt = deadline - 6000
  m.state.time = new Date(p.observedAt).toISOString()
  assert.ok(shot(m, order, [], { now: deadline - 5001, sent }).consent)
  assert.ok(!shot(m, order, [], { now: deadline - 5000, sent }).consent)
  p.mine.submissionBlocker = 'occupied'
  assert.ok(!shot(m, order, [], { now: deadline - 5001, sent }).consent)
  p.mine.submissionBlocker = ''
  p.mine.attempt = '2'
  assert.ok(!shot(m, order, [], { now: deadline - 5001, sent }).consent)
})

test('mending prices the existing Command Ship frame once, independent of the recovery button', () => {
  const { m, p } = example({ capacity: 100, load: 75, charge: 0 })
  const vessel = p.structs[0]
  Object.assign(vessel, { online: false, built: false })
  const plan = (list = types) => game['./mending'].mend(p, 25, 0, Date.now(), guardCost(list, vessel))
  assert.deepEqual(guardCost(types, vessel), { extra: 0, charge: 0 })
  assert.equal(plan().order.kind, 'completeBuild')
  assert.ok(shot(m, plan().order, [], { minimum: 25 }).consent)
  const designs = new Map(types)
  designs.set('1', { ...types.get('1'), passiveDraw: '52000', activateCharge: '3' })
  assert.equal(plan(designs).order, undefined)
  p.capacity = 102
  assert.equal(plan(designs).order.kind, 'completeBuild')
  Object.assign(vessel, { built: true, draw: 0 })
  p.load = 25
  p.charge = 2
  assert.equal(plan(designs).order, undefined)
  p.charge = 3
  assert.equal(plan(designs).order.kind, 'activate')
  assert.deepEqual(guardCost(designs), { extra: 52, charge: 2 })
})
