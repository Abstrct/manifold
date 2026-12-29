// Local profiles, machine prices and a fixed clock. This loads the production
// and formation checks without the transport, the signer or any order method.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const day = 86400,
  now = Date.UTC(2026, 11, 29, 12),
  today = Math.floor(now / (day * 1000))
const db = new Map()
const modules = {
  react: {},
  './network': { LCD: 'offline.invalid' },
  './orders/protocol': { CHAIN: 'example' },
  './orders/messages': { checkPermission: () => {} },
  './model': { read: () => 'linked' },
  './campaign': {},
  './conductor-build': {},
  './strategy': {},
  './shifts': {},
  './instinct-watch': {},
}
for (const name of [
  'energy-path',
  'ore-memory',
  'last-ore',
  'collective',
  'energy',
  'formation',
  'conductor',
  'metabolism-model',
  'metabolism-scope',
  'first-gram-model',
  'first-gram-track',
  'first-gram-route',
]) {
  const { outputText } = ts.transpileModule(
    readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8'),
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    },
  )
  const api = {}
  compileFunction(outputText, ['exports', 'require', 'localStorage', 'Date', 'navigator'])(
    api,
    (key) => {
      assert.ok(modules[key], key)
      return modules[key]
    },
    { getItem: (k) => db.get(k) ?? null },
    class extends Date {
      static now() {
        return now
      }
    },
    { locks: { request: () => assert.fail('Unexpected lock') } },
  )
  modules['./' + name] = api
}
const { routes, guide, guidedStep, lateFrame } = modules['./first-gram-route']
const { observeWorld } = modules['./metabolism-model']
const { vowKey } = modules['./last-ore']
const types = new Map(
  [1, 14, 15].map((n) => [
    String(n),
    {
      id: String(n),
      passiveDraw: n === 1 ? '50000' : '500000',
      activateCharge: '2',
      buildCharge: '4',
      buildDraw: '260000',
    },
  ]),
)
const grant = 'echo.collective.pledges'
const pledge = {
  id: 'pledge',
  playerId: '1-1',
  guildId: '0-1',
  target: 'local',
  role: 'Stabilize power',
  watts: 100,
  createdAt: now - 1000,
  expiresAt: now + 10000,
  rehearsal: false,
}
function hand(
  i = 1,
  { mine = 0, refine = 0, done = [], ore = 0, refinery = true, booked = [], frame = false } = {},
) {
  const id = '1-' + i,
    planetId = '2-' + i,
    fleetId = '9-' + i
  const unit = (n) => '5-' + (100 * i + n)
  function slot(k, step, n) {
    const solvedToday = done.includes(k)
    const hasSolved = !!step || solvedToday
    const online = booked.includes(k)
    return {
      progress: step,
      required: n === 14 ? 3 : 6,
      online,
      solvedToday,
      hasSolved,
      solvedDay: hasSolved ? String(today - Number(!solvedToday)) : '0',
      structId: !refinery && n === 15 ? '' : unit(n),
      attempt: online ? '1' : '0',
      activationBlocker: '',
      submissionBlocker: '',
    }
  }
  const ship = {
    type: 1,
    id: unit(1),
    name: 'Command Ship',
    locationId: fleetId,
    hp: 10,
    built: true,
    online: true,
    draw: 50,
    ambit: 'space',
    slot: 0,
  }
  const machines = [14, 15]
    .filter((type) => type === 14 || refinery || frame)
    .map((type, j) => {
      const built = type === 14 || !frame,
        online = booked.includes(type === 14 ? 'mine' : 'refine')
      return {
        id: unit(type),
        name: 'Rig',
        locationId: planetId,
        type,
        hp: 4,
        built,
        online,
        draw: !built ? 260 : online ? 500 : 0,
        slot: j,
        ambit: 'land',
      }
    })
  return {
    id,
    planetId,
    fleetId,
    guildId: '0-1',
    name: 'Echo ' + i,
    planetOre: 4,
    ore,
    alpha: 0,
    capacity: 1600,
    load: 50 + machines.reduce((n, u) => n + u.draw, 0),
    charge: 20,
    fleetStatus: 'onStation',
    fleetLocation: planetId,
    visitor: '',
    observedAt: now - 500,
    height: 800,
    productionHeight: 799,
    powerVerified: true,
    inventoryVerified: true,
    deadline: (today + 1) * day,
    windowSeconds: day,
    structs: [ship, ...machines],
    mine: slot('mine', mine, 14),
    refine: slot('refine', refine, 15),
  }
}
function create(list = [hand()]) {
  db.clear()
  const m = {
    own: true,
    preview: false,
    identities: list.map((p) => ({
      playerId: p.id,
      address: 'A' + p.id,
      guildId: p.guildId,
      permissions: '16777215',
    })),
    state: {
      chainId: 'example',
      height: 800,
      time: new Date(now).toISOString(),
      bodyStatus: Object.fromEntries(list.map((p) => [p.id, 'live'])),
      bodies: Object.fromEntries(list.map((p) => [p.id, p])),
    },
    campaign: { fleets: {} },
    memories: [],
    tasks: {},
    assembly: { frames: [] },
    afterTurn: {},
    sortie: {},
    conductor: {
      rows: [],
      options: { reserve: 90 },
      outstanding: () => false,
      current() {
        return { active: !!this.active, generation: 4 }
      },
    },
    duties: {
      active: 0,
      plans: {},
      current() {
        return this
      },
    },
  }
  const hands = list.map((p, slot) => ({ id: p.id, body: p, slot, name: p.name, reserved: 0 }))
  const b = { m, hands, linked: true, choice: { observeOnly: false, plan: { reserve: 110, workers: 2 } } }
  function world(i = 0) {
    return observeWorld(hands[i], [], now, m.state.time, db.has(vowKey(list[i])))
  }
  const inspect = () =>
    routes(
      b,
      hands.map((_, i) => world(i)),
      types,
      {},
    )
  return { b, m, world, inspect, one: () => inspect().ordered[0], p: list[0] }
}

test('A first cut paid today stays earned in both routes. Show when a refinery could matter.', () => {
  const { one } = create([hand(1, { mine: 1, done: ['mine'], refinery: false })])
  const current = one()
  assert.equal(current.proposal, undefined)
  assert.equal(current.fork.missing, true)
  assert.equal(current.fork.now.ore, today + 2)
  assert.equal(current.fork.next.day, today + 1)
  assert.equal(current.fork.now.finish, today + 7)
  assert.equal(current.fork.later.finish, today + 9)
  assert.equal(current.fork.delay, 2)
  const late = lateFrame(current.fork)
  assert.equal(late.ore, current.fork.now.ore)
  assert.equal(late.finish, current.fork.now.finish + 1)
  assert.deepEqual(
    late.steps.filter((s) => s.day === late.ore).map((s) => s.rig),
    ['mine'],
  )
  assert.deepEqual(
    late.steps.filter((s) => s.day === late.ore + 1).map((s) => s.rig),
    ['refine'],
  )
  assert.deepEqual(
    current.fork.now.steps.filter((s) => s.day === today + 2).map((s) => s.rig),
    ['mine', 'refine'],
  )
  assert.equal(current.w.path.first, -1)
  assert.equal(current.frame.hold, '')
  assert.equal(current.frame.cost.draw, 260)
  assert.equal(current.frame.cost.charge, 4)
  assert.equal(current.frame.cost.awake, 940)
  assert.equal(db.size, 0)
})
test('The kept and missed branches agree with the existing projection for every legal streak and lock combination', () => {
  let count = 0
  for (const ore of [0, 1])
    for (let mine = 0; mine < 3; mine++)
      for (let refine = 0; refine < 6; refine++)
        for (const done of [[], ['mine'], ['refine'], ['mine', 'refine']]) {
          const { one } = create([hand(1, { mine, refine, ore, done })])
          const { fork, w } = one()
          assert.ok(fork, JSON.stringify({ mine, refine, ore, done }))
          const due = done.includes(ore ? 'refine' : 'mine') ? 1 : 0
          assert.equal(fork.next.day, today + due)
          assert.equal(fork.now.finish, today + w.path.first)
          assert.equal(fork.later.finish, today + due + 1 + (ore ? 5 : 7))
          assert.ok(fork.delay >= 1)
          count++
        }
  assert.equal(count, 144)
})
test('The nearest actionable gram wins over a held final step, a hypothetical refinery and unrelated histories', () => {
  const group = [
    hand(1, { ore: 1, refine: 5 }),
    hand(2, { mine: 2, refinery: false }),
    hand(3, { ore: 1, refine: 1 }),
    hand(4, { mine: 2 }),
    ...Array.from({ length: 29 }, (_, i) => hand(i + 5)),
  ]
  group[0].visitor = '9-72'
  group[6].observedAt = now - 105000
  const { inspect } = create(group)
  const { open, ordered, urgent, frames, silent } = inspect()
  assert.equal(ordered.length, 33)
  assert.equal(open.length, 31)
  assert.equal(silent, 1)
  assert.equal(ordered[0].w.id, '1-3')
  assert.equal(ordered[0].proposal.key, 'refine')
  assert.equal(lateFrame(ordered[0].fork), undefined)
  assert.equal(urgent.w.id, '1-4')
  assert.equal(urgent.fork.delay, 3)
  assert.equal(frames[0].w.id, '1-2')
  assert.equal(ordered.at(-1).w.id, '1-7')
})
test('A fully booked rig can finish at zero charge, an unbound one needs an exact empty slot', () => {
  const { one, p } = create([hand(1, { ore: 1, refine: 5, booked: ['refine'] })])
  p.charge = 0
  assert.equal(one().proposal.key, 'refine')
  assert.equal(one().cost.draw, 0)
  p.refine.submissionBlocker = 'early'
  assert.equal(one().proposal, undefined)
  const cold = create()
  Object.assign(cold.p.mine, { structId: '', attempt: '0', activationBlocker: 'unbound' })
  assert.equal(cold.one().proposal.key, 'mine')
  cold.p.mine.attempt = '1'
  assert.equal(cold.one().proposal, undefined)
})

test('frame advice prefers a hand with stored ore, until that hand loses its opening', () => {
  const stock = hand(2, { ore: 1, refinery: false })
  const { inspect } = create([hand(1, { mine: 1, refinery: false }), stock])
  const options = inspect()
  assert.equal(options.ordered[0].w.id, '1-1')
  assert.equal(options.frames[0].w.id, '1-2')
  assert.equal(options.frames[0].fork.now.ore, today)
  assert.equal(options.frames[0].fork.now.finish, today + 5)
  assert.equal(options.frames[0].proposal, undefined)
  stock.charge = 0
  assert.equal(inspect().frames[0].w.id, '1-1')
})
test('The suggested frame uses the live design, current draw, charge, pending frames and promised watts', () => {
  const { p, one } = create([hand(1, { mine: 1, done: ['mine'], refinery: false })])
  p.charge = 3
  assert.match(one().frame.hold, /cycle/)
  p.charge = 4
  p.capacity = 920
  assert.equal(one().frame.hold, '')
  db.set(grant, JSON.stringify([pledge]))
  assert.match(one().frame.hold, /next cut/)
  p.capacity = 720
  assert.match(one().frame.hold, /lack power/)
  p.capacity = 1500
  db.set(grant, JSON.stringify([{ ...pledge, role: 'One relief window', watts: 0 }]))
  assert.match(one().frame.hold, /promised/)
  db.set(grant, '?')
  assert.match(one().frame.hold, /promises/)
  const existing = create([hand(2, { mine: 1, done: ['mine'], refinery: false, frame: true })])
  assert.equal(existing.one().frame.unit, '5-215')
  assert.equal(existing.one().frame.cost.charge, 0)
  assert.equal(existing.one().frame.hold, '')
  existing.p.refine.structId = '5-215'
  existing.p.capacity = 700
  assert.ok(existing.one().frame.cost.available < 500)
  assert.equal(existing.one().frame.cost.awake, 40)
  assert.equal(existing.one().frame.hold, '')
  existing.m.assembly.frames = [{ owner: { id: '1-2' }, id: '5-215' }]
  assert.ok(existing.one().frame.hold)
})
test('Readings and all live holds are checked again when a prepared step is chosen', () => {
  const changes = {
    credit: ({ p }) => {
      Object.assign(p.mine, { progress: 1, solvedToday: true, hasSolved: true, solvedDay: String(today) })
    },
    power: ({ p }) => (p.capacity = 659),
    charge: ({ p }) => (p.charge = 1),
    pledge: () => db.set(grant, JSON.stringify([pledge])),
    clock: ({ m }) => (m.state.time = new Date(now - 21000).toISOString()),
    dust: ({ p }) => (p.observedAt = now - 105000),
    units: ({ p }) => (p.structs[1].id = '5-900'),
    unknown: ({ p }) => delete p.inventoryVerified,
    block: ({ p }) => (p.productionHeight = p.height + 1),
    production: ({ p }) => (p.mine.solvedDay = String(today + 1)),
    earlier: ({ m }) => (m.conductor.outstanding = () => true),
    duty: ({ m }) => (m.duties.plans['1-1'] = { enabled: true }),
    watches: ({ m }) => (m.conductor.active = true),
    after: ({ m }) => (m.afterTurn.active = {}),
    sortie: ({ m }) => (m.sortie.activeId = '1-1'),
    patrol: ({ m }) => (m.campaign.fleets['1-1'] = { phase: 'scouting' }),
    leaves: ({ p }) => (p.fleetLocation = '2-9'),
    address: ({ m }) => (m.identities[0].address = 'B'),
    permissions: ({ m }) => (m.identities[0].permissions = '1'),
    quiet: ({ b }) => (b.choice.observeOnly = true),
    workers: ({ m }) => (m.duties.active = 2),
    reserve: ({ m }) => (m.conductor.options.reserve = 400),
    observer: ({ b }) => (b.linked = false),
    held: ({ p }) => {
      p.planetOre = 1
      db.set(vowKey(p), '1')
    },
  }
  for (const [title, change] of Object.entries(changes)) {
    const view = create()
    const original = view.one()
    const pinned = guidedStep(view.b, original.w, {}, original.proposal)
    assert.equal(pinned.hold, '', title)
    assert.equal(pinned.check(), true, title)
    change(view)
    assert.equal(pinned.check(), false, title)
  }
})
test('Unexpected rig ownership, an inconsistent projected day or a different saved home cannot supply a recommendation', () => {
  const { world, b, p } = create()
  const w = world()
  w.path.first++
  assert.equal(guide(b, w, types, {}, [], now).proposal, undefined)
  const stale = guide(b, world(), types, { id: p.id, pause: 'Home changed.' }, [], now)
  assert.equal(stale.proposal, undefined)
  assert.equal(stale.hold, 'Home changed.')
  p.structs.push({ ...p.structs[1], id: '5-441' })
  assert.equal(guide(b, world(), types, {}, [], now).proposal, undefined)
  p.structs.pop()
  p.mine.structId = '5-442'
  assert.equal(guide(b, world(), types, {}, [], now).proposal, undefined)
})
