// The full scouting and ranking code runs with local fixtures only. The order
// callback records intended moves. It has no transport, credentials or signer.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

function load(name, modules) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const result = {}
  compileFunction(outputText, ['exports', 'require'])(result, (id) => {
    assert.ok(Object.hasOwn(modules, id), 'Unexpected import ' + id)
    return modules[id]
  })
  return result
}
const flush = () => new Promise((resolve) => setImmediate(resolve))
function exercise(t, { open = false, guilds = 1, failed = false } = {}) {
  let now = 1_000_000,
    checking = 0,
    maxChecking = 0
  const timers = new Map(),
    held = new Set(),
    store = new Map()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      locks: {
        async request(key, _, run) {
          if (held.has(key)) return run(null)
          held.add(key)
          try {
            return await run({})
          } finally {
            held.delete(key)
          }
        },
      },
    },
  })
  t.after(() => Object.defineProperty(globalThis, 'navigator', original))
  t.mock.method(Date, 'now', () => now)
  t.mock.method(globalThis, 'setTimeout', (cb, wait) => {
    timers.set(cb, now + wait)
    return cb
  })
  t.mock.method(globalThis, 'clearTimeout', (cb) => timers.delete(cb))
  const template = JSON.parse(readFileSync(new URL('../src/echoes.json', import.meta.url)))[0]
  const bodies = Array.from({ length: 32 }, (_, i) => {
    const n = i + 1,
      home = '2-' + n,
      fleetId = '9-' + n
    return {
      ...template,
      id: '1-' + n,
      guildId: '0-' + ((i % guilds) + 1),
      planetId: home,
      fleetId,
      fleetLocation: home,
      capacity: 1000,
      load: 500,
      powerVerified: true,
      observedAt: now,
      structs: [{ id: '5-' + n, locationId: fleetId, type: 1, hp: 6, maxHp: 6, online: true, built: true }],
    }
  })
  const ids = bodies.map((b) => b.id)
  const profiles = Object.fromEntries(bodies.map((p) => [p.id, p]))
  const queries = [],
    surfaces = [],
    commands = [],
    headers = [],
    notices = []
  const mind = {
    state: {
      chainId: 'isolated-mind',
      height: template.height,
      bodies: profiles,
      bodyStatus: Object.fromEntries(ids.map((id) => [id, 'live'])),
    },
    identities: bodies.map((p) => ({
      playerId: p.id,
      address: 'fixture' + p.id,
      wallet: 'guest',
      permissions: '8388609',
    })),
    bodies,
    tasks: {},
    assembly: { frames: [] },
    save: () => {},
    notify: (m) => notices.push(m),
    refresh: () => {},
    memories: [{ id: 'recon', playerId: '1-1000', planetId: '2-1000', label: 'World · Ally' }],
  }
  const contact = (n) => ({ id: '1-' + n, planet_id: '2-' + n, ore: '15', under_attack: '0' })
  const api = {
    async guildRead(path, id) {
      queries.push({ path, id })
      if (failed) throw Error('No reading')
      const query = new URLSearchParams(path.split('?')[1])
      if (query.has('count_only')) return [{ count: '412' }]
      if (query.has('fleet_away_only'))
        return open ? [contact(1), contact(1000), contact(1001), contact(1001)] : []
      const start = Number(query.get('page')) * 1000
      return Array.from({ length: 100 }, (_, i) => contact(start + i))
    },
    async lcd(path) {
      const [, , type, id] = path.split('/')
      const n = Number(id.split('-')[1])
      assert.ok(n > 1000, 'self and allies are excluded before expensive reads')
      const fleetId = '9-' + n,
        player = '1-' + n,
        planet = '2-' + n
      if (type === 'player')
        return { Player: { id, planetId: planet, fleetId, guildId: '0-99' }, gridAttributes: { ore: '15' } }
      if (type === 'fleet')
        return {
          Fleet: {
            id,
            owner: player,
            status: open ? 'away' : 'onStation',
            locationId: open ? '2-50000' : planet,
            commandStruct: '5-' + n,
            space: [],
            air: [],
            water: [],
            land: [],
          },
        }
      if (type === 'struct')
        return {
          Struct: { id, owner: player, locationId: fleetId, type: '1' },
          structAttributes: { isBuilt: true, isOnline: true, isDestroyed: false },
        }
      assert.equal(type, 'planet')
      headers.push(id)
      return {
        Planet: { id, status: 'active', owner: player, locationListStart: '' },
        planetAttributes: { planetaryShield: '25' },
        gridAttributes: { ore: '10' },
      }
    },
    async scoutPlanet(id) {
      surfaces.push(id)
      return { id, owner: '1-' + id.slice(2), status: 'active', visitor: '', ore: 10, shield: 25, structs: [] }
    },
    async readPlayer(id) {
      maxChecking = Math.max(++checking, maxChecking)
      await Promise.resolve()
      checking--
      return profiles[id]
    },
  }
  const strategy = load('strategy', { './network': api, './orders': api, './orders/protocol': api })
  const log = load('raid-log', { './strategy': strategy })
  const guarded = load('ambush-returns', { './strategy': strategy })
  const model = {
    read: (key, initial) => store.get(key) ?? initial,
    write: (key, value) => store.set(key, value),
  }
  const { CampaignController } = load('campaign', {
    './ambush-returns': guarded,
    './instinct': load('instinct', {}),
    react: {},
    './network': api,
    './strategy': strategy,
    './raid-log': log,
    './model': model,
    './collective': { readPledges: () => [], reserveFor: () => 0, dutyFor: () => undefined },
  })
  const c = new CampaignController(
    mind,
    async (order, name, id, signal) => {
      assert.ok(!signal.aborted)
      commands.push({ id, ...order })
      profiles[id].fleetLocation = order.planetId
      profiles[id].fleetStatus = 'away'
      return { status: 'confirmed', height: template.height + 1 }
    },
    () => {},
  )
  t.after(() => c.close())
  async function advance(ms) {
    now += ms
    for (const p of bodies) p.observedAt = now
    for (const [cb, due] of [...timers]) if (due <= now && timers.delete(cb)) cb()
    await flush()
  }
  return {
    api,
    mind,
    strategy,
    ids,
    view: () => c.view(),
    otherTab: new guarded.GuardedShelf(model.read, model.write),
    sync: (
      execute = async () => {
        throw Error('Unexpected order')
      },
    ) => c.sync(mind, execute),
    queries,
    surfaces,
    commands,
    headers,
    notices,
    timers,
    held,
    advance,
    maxChecking: () => maxChecking,
  }
}

test('32 patrols share one sweep and reserve 6 distinct openings. At most 2 departures are inspected together', async (t) => {
  const x = exercise(t, { open: true })
  const { start, stopAll } = x.view()
  for (const id of x.ids) start(id, { tag: 'watch', until: Date.now() + 600000, reserve: 200 })
  await flush()
  assert.equal(x.queries.length, 2)
  assert.equal(x.commands.length, 2)
  assert.equal(Object.values(x.view().fleets).filter((f) => f.reserved).length, 6)
  await x.advance(500)
  await x.advance(500)
  assert.equal(x.maxChecking(), 2)
  assert.equal(x.commands.length, 6)
  assert.ok(x.commands.every((c) => c.kind === 'move' && c.planetId !== '2-1000'))
  assert.equal(new Set(x.commands.map((m) => m.planetId)).size, 6)
  assert.equal(new Set(x.commands.map((m) => m.id)).size, 6)
  assert.equal(x.surfaces.length, 12, '6 shared observations and one recheck per move')
  assert.equal(Object.values(x.view().fleets).filter((f) => f.phase === 'holding').length, 26)
  stopAll()
  await flush()
  assert.equal(x.held.size, 0)
  assert.equal(x.timers.size, 0)
  assert.equal(x.view().lessons.length, 0)
})

test('closed shields trigger rotating pages, cheap surface headers and 75/150/300 second backoff', async (t) => {
  const x = exercise(t)
  for (const id of x.ids) x.view().start(id)
  await flush()
  for (const [i, wait] of [75000, 150000, 300000].entries()) {
    assert.equal(x.queries.length, (i + 1) * 2)
    assert.equal(x.surfaces.length, 0)
    assert.equal(x.headers.length, (i + 1) * 6)
    assert.equal(x.view().fleets[x.ids[0]].retryAt, Date.now() + wait)
    assert.ok(x.queries.some((q) => q.path.endsWith('page=' + (i + 1))))
    await x.advance(wait - 1)
    assert.equal(x.queries.length, (i + 1) * 2)
    await x.advance(1)
  }
  assert.equal(x.commands.length, 0)
  assert.equal(new Set(x.headers).size, x.headers.length)
  assert.equal(x.notices.length, 0)
})
test('a directed subset cannot leak its floor, extend authority or revoke a later independent plan', async (t) => {
  const x = exercise(t)
  const [a, b, c] = x.ids
  const { start, stopTagged, configure } = x.view()
  configure(a, { reserveWatts: 100 })
  start(a, { tag: 'alpha', until: Date.now() + 5000, reserve: 501 })
  start(b, { tag: 'bravo', until: Date.now() + 3600000, reserve: 300 })
  start(c, { tag: 'expired', until: Date.now(), reserve: 0 })
  await flush()
  assert.match(x.view().fleets[a].reason, /power reserve/)
  assert.equal(x.view().policy(a).reserveWatts, 100)
  assert.equal(x.view().fleets[b].expiresAt, Date.now() + 1800000)
  assert.deepEqual(Object.keys(x.view().fleets), [a, b])
  assert.ok(x.queries.every((q) => q.id === b))
  stopTagged(b, 'alpha')
  assert.ok(x.view().fleets[b].enabled)
  await x.advance(5000)
  assert.equal(x.view().fleets[a].enabled, false)
  assert.equal(x.view().fleets[a].tag, 'alpha')
  start(a)
  await flush()
  stopTagged(a, 'alpha')
  assert.equal(x.view().fleets[a].enabled, true)
  assert.equal(x.view().fleets[a].tag, undefined)
  stopTagged(b, 'bravo')
  assert.equal(x.view().fleets[b].enabled, false)
  assert.equal(x.view().fleets[b].tag, 'bravo')
})
test('a service failure holds 32 bodies with two reads and no duplicated alert or order', async (t) => {
  const x = exercise(t, { failed: true })
  for (const id of x.ids) x.view().start(id)
  await flush()
  await x.advance(119999)
  assert.equal(x.queries.length, 2)
  assert.equal(x.commands.length, 0)
  assert.equal(x.notices.length, 0)
  assert.ok(Object.values(x.view().fleets).every((f) => f.phase === 'holding'))
})
test('independent guilds never start more than two surveys in a 30 second interval', async (t) => {
  const x = exercise(t, { guilds: 4 })
  for (const id of x.ids) x.view().start(id)
  await flush()
  assert.equal(x.queries.length, 4)
  await x.advance(29999)
  assert.equal(x.queries.length, 4)
  await x.advance(1)
  assert.equal(x.queries.length, 8)
  assert.equal(new Set(x.queries.map((q) => q.id)).size, 4)
})

const war = load('war', {})
test('a traced pair is unique and the reserve stays home through every reply', () => {
  const rows = war.rehearsal
  const reserve = rows[2].id
  const trace = war.propose(rows, reserve, 45)
  assert.deepEqual(
    trace.map((r) => r.id),
    [rows[0].id, rows[1].id],
  )
  assert.equal(new Set(trace.map((r) => r.planet)).size, 2)
  assert.equal(war.propose(rows, reserve, 10).length, 0)
  assert.equal(war.fit(trace, war.mark(rows[0].id, rows[0].targets[0])).length, 1)
  const clear = war.compare(trace, reserve, 'open')
  assert.ok(clear.plan.cost.hull < clear.patrols.cost.hull)
  assert.equal(clear.plan.cost.ore, 9)
  for (const reply of ['guard', 'ally']) assert.equal(war.compare(trace, reserve, reply).plan.cost.ore, 0)
  const lost = war.compare(trace, reserve, 'lost')
  assert.equal(lost.plan.cost.unknown, 1)
  assert.equal(lost.plan.cost.ore, 0)
  assert.match(lost.plan.replies[1].response, /Withdrew/)
})

async function traced(t) {
  const x = exercise(t, { open: true })
  const crew = x.ids.slice(0, 3)
  for (const id of crew) x.view().scout(id)
  await flush()
  const [a, b, reserve] = crew
  const rows = crew.map((id) => x.view().warRow(id))
  const trace = rows.slice(0, 2).map((r, i) => war.mark(r.id, r.targets[3 - i]))
  const draft = { reserve, ceiling: 45, trace }
  return { ...x, crew, a, b, reserve, trace, draft }
}
test('a bound campaign never substitutes an untraced target or repeats a sortie; terminal sightings reconcile both returns', async (t) => {
  const x = await traced(t)
  x.draft.ceiling = 40
  const [one, two] = x.trace
  assert.equal(
    x.view().armWar({ ...x.draft, trace: [one, { ...two, planet: one.planet, owner: one.owner }] }),
    false,
  )
  assert.equal(x.view().armWar({ ...x.draft, reserve: one.id }), false)
  assert.equal(x.view().armWar({ ...x.draft, trace: [{ ...one, observed: one.observed + 1 }] }), false)
  assert.equal(x.view().armWar(x.draft), true)
  assert.equal(x.view().armWar(x.draft), false)
  x.view().start(x.reserve)
  await flush()
  assert.deepEqual(x.commands.map((o) => o.planetId).sort(), x.trace.map((o) => o.planet).sort())
  assert.equal(x.held.size, 5)
  assert.ok(x.view().war.lines.every((l) => l.patrol && l.patrol.planetId !== l.target.planetId))
  x.strategy.inspectRaid = async (p, t, since) => {
    assert.equal(p.fleetLocation, t.planetId)
    return { action: 'finish', reason: 'Clear', ore: 0 }
  }
  await x.advance(10000)
  assert.deepEqual(
    x.commands.slice(2).map((o) => o.kind),
    ['completeRaid', 'completeRaid'],
  )
  x.strategy.inspectRaid = async (p, _, since) => {
    p.fleetLocation = p.planetId
    p.fleetStatus = 'onStation'
    p.height = since + 7
    return { action: 'won', height: p.height, ore: 2, reason: 'Home' }
  }
  await x.advance(10000)
  await x.advance(100000)
  assert.equal(x.commands.length, 4)
  assert.equal(x.held.size, 0)
  assert.equal(x.view().war.active, false)
  assert.ok(x.view().war.lines.every((l) => l.phase === 'returned'))
  const returns = x.view().records.filter((r) => r.report)
  assert.equal(returns.length, 2)
  for (const f of returns) {
    assert.equal(f.report.ore, 2)
    assert.equal(f.report.hullLost, 0)
    assert.equal(war.evidence(f, Date.now()).home, null)
  }
})
for (const fault of ['guard', 'ally', 'lost', 'reserve'])
  test('a final ' + fault + ' change dissolves both approaches before commitment', async (t) => {
    const x = await traced(t)
    const second = x.trace[1]
    const check = x.strategy.recheckTarget
    x.strategy.recheckTarget = async (p, t, ctx) => {
      const next = await check(p, t, ctx)
      if (p.id !== x.b) return next
      await flush()
      if (fault === 'lost') throw Error('no signal')
      if (fault === 'reserve') x.mind.state.bodies[x.reserve].fleetStatus = 'away'
      if (fault === 'ally') x.mind.memories.push({ id: 'ally', planetId: second.planet, label: 'World · Ally' })
      if (fault === 'guard') next.guarded = true
      return next
    }
    assert.equal(x.view().armWar(x.draft), true)
    await flush()
    await flush()
    assert.equal(x.commands.length, 0)
    assert.equal(x.held.size, 0)
    assert.equal(x.view().war.active, false)
    assert.ok(x.view().war.lines.every((l) => l.phase === 'held'))
  })

test('a lost return remains unresolved and stops the linked completion at the first verified exit', async (t) => {
  const x = await traced(t)
  assert.equal(x.view().armWar(x.draft), true)
  await flush()
  x.strategy.inspectRaid = async (p, t, h, ctx) => {
    if (p.id === x.a) return { action: 'unknown', reason: 'Lost', ore: 0 }
    if (p.fleetLocation === p.planetId) return { action: 'withdrew', height: h + 6, ore: 0, reason: 'Withdrawn' }
    return { action: ctx.withdraw ? 'recall' : 'finish', reason: 'Opening', ore: 0 }
  }
  await x.advance(10000)
  assert.equal(x.commands.length, 3)
  assert.equal(x.commands[2].kind, 'move')
  assert.equal(x.commands[2].planetId, x.mind.state.bodies[x.b].planetId)
  await x.advance(10000)
  await x.advance(10000)
  assert.deepEqual(
    x.view().war.lines.map((l) => l.phase),
    ['unresolved', 'returned'],
  )
  assert.equal(x.commands.length, 3)
  assert.equal(x.view().war.active, false)
  assert.equal(x.held.size, 0)
})
test('the defensive pin and the shared supply gate refuse a pair over budget', async (t) => {
  const x = await traced(t)
  const slots = x.mind.state.bodies
  for (const id of x.crew) Object.assign(slots[id], { substationId: '4-3', supplyCount: 3, supplyShare: 1200 })
  x.view().limitBranch(1)
  assert.equal(x.view().armWar(x.draft), false)
  assert.equal(x.view().armWar({ ...x.draft, trace: x.trace.slice(0, 1) }), true)
  x.view().stopAll()
  await flush()
  assert.equal(x.commands.length, 0)
  assert.equal(x.held.size, 0)
})
test('a voluntary exit remains subject to verified fleet power and a known home', async (t) => {
  const x = await traced(t)
  assert.equal(x.view().armWar(x.draft), true)
  await flush()
  x.view().breakWar()
  x.mind.state.bodies[x.a].powerVerified = false
  x.mind.state.bodies[x.b].planetId = '2-34567'
  x.strategy.inspectRaid = async (p, t, h, ctx) => ({
    action: ctx.withdraw ? 'recall' : 'finish',
    reason: 'Verified',
    ore: 0,
  })
  for (let i = 0; i < 3; i++) await x.advance(10000)
  assert.equal(x.commands.length, 2)
  assert.equal(x.held.size, 0)
  assert.deepEqual(
    x.view().war.lines.map((l) => l.phase),
    ['unresolved', 'unresolved'],
  )
})

test('late reconciliation listens for the exact home, fleet and expedition without reopening orders', async (t) => {
  const x = await traced(t)
  assert.equal(x.view().armWar({ ...x.draft, trace: x.trace.slice(0, 1) }), true)
  await flush()
  x.view().stopAll()
  await flush()
  const line = x.view().war.lines[0]
  assert.equal(line.phase, 'unresolved')
  const p = x.mind.state.bodies[x.a]
  const height = p.height
  p.height += 9
  let reads = 0
  x.strategy.inspectRaid = async (current, target, since) => {
    reads++
    assert.equal(current.fleetId, p.fleetId)
    assert.equal(target.planetId, line.target.planetId)
    assert.equal(since, height)
    return { action: 'won', height: reads === 1 ? height : height + 8, ore: 4, reason: 'Verified' }
  }
  await x.view().listenWar(x.a)
  assert.equal(reads, 0)
  p.fleetLocation = p.planetId
  p.fleetStatus = 'onStation'
  await x.view().listenWar(x.a)
  assert.equal(line.phase, 'unresolved')
  await Promise.all([x.view().listenWar(x.a), x.view().listenWar(x.a)])
  await x.view().listenWar(x.a)
  assert.equal(line.phase, 'returned')
  assert.equal(x.view().lessons.length, 1)
  assert.equal(reads, 2)
  assert.equal(x.commands.length, 1)
  assert.equal(x.held.size, 0)
})

test('a small haul sweep reads the far page once per guild, still holds on every confirmed guard', async (t) => {
  const x = exercise(t)
  for (const id of x.ids.slice(0, 3)) x.view().scout(id, true)
  await flush()
  assert.equal(x.queries.length, 3)
  assert.ok(x.queries.some((q) => q.path.endsWith('page=5')))
  assert.equal(x.commands.length, 0)
  const fleet = x.view().fleets[x.ids[0]]
  assert.equal(fleet.targets.length, 6)
  assert.ok(fleet.targets.every((t) => t.guarded && t.blocked))
  assert.ok(fleet.targets.some((t) => t.ownerId === '1-5099'))
  await x.advance(62000)
  x.view().scout(x.ids[0], true)
  await flush()
  assert.ok(x.queries.some((q) => q.path.endsWith('page=4')))
  assert.equal(x.commands.length, 0)
})

test('a principle learned while the first fleet waits at rendezvous dissolves both departures', async (t) => {
  const x = await traced(t)
  x.mind.state.bodies[x.a].ore = 1
  assert.equal(x.view().setPrinciple('stores'), true)
  assert.match(x.view().warRow(x.a).hold, /Principle/)
  assert.equal(x.view().armWar(x.draft), false)
  x.view().setPrinciple('ordinary')
  const check = x.strategy.recheckTarget
  x.strategy.recheckTarget = async (p, target, ctx) => {
    const next = await check(p, target, ctx)
    if (p.id === x.b) {
      await flush()
      x.view().setPrinciple('stores')
    }
    return next
  }
  assert.equal(x.view().armWar(x.draft), true)
  await flush()
  await flush()
  assert.equal(x.commands.length, 0)
  assert.ok(x.view().war.lines.every((l) => l.phase === 'held'))
  assert.equal(x.held.size, 0)
})

test('a guarded opportunity claims the fleet, route and branch until a single handoff ends', async (t) => {
  const x = exercise(t)
  const all = x.mind.bodies
  for (const [i, p] of all.entries()) {
    x.mind.identities[i].guildId = p.guildId
    Object.assign(p, { ore: 0, substationId: '4-1', supplyCount: 32, supplyShare: 750 })
  }
  const [p, peer] = all
  x.view().limitBranch(1)
  const read = x.api.lcd
  x.api.lcd = async (path) => {
    const data = await read(path)
    if (data.Struct) {
      data.Struct.operatingAmbit = 'land'
      data.structAttributes.health = '6'
    }
    return data
  }
  const tag = 'ambush.one'
  const start = Date.now()
  x.view().scoutTagged(p.id, false, tag)
  await flush()
  const sweep = x.view().fleets[p.id],
    first = sweep.targets[0]
  assert.equal(sweep.searchedAt, start)
  assert.deepEqual(first.guard, {
    fleet: '9-' + first.ownerId.slice(2),
    ship: '5-' + first.ownerId.slice(2),
    layer: 'land',
    hp: 6,
  })
  assert.equal(first.partialSurface, true)
  assert.equal(x.surfaces.length, 0)
  const terms = { risk: 30, minOre: 1, reserve: 100 }
  const claim = (key = tag, after = start) => x.view().reserveApproach(p, first, key, after, terms)
  assert.equal(claim('ambush.old'), undefined)
  assert.equal(claim(tag, start + 1), undefined)
  const slot = claim()
  assert.ok(slot)
  assert.equal(claim(), undefined)
  assert.equal(slot.check(p, first, false), 9)
  assert.equal(slot.check({ ...p, load: 875 }, first, false), 14)
  assert.equal(slot.check({ ...p, load: 950 }, first, false), undefined)
  assert.equal(x.view().belief('4-1', 1).available, 0)
  assert.match(x.view().warRow(peer.id).hold, /shared risk/)
  x.view().start(p.id)
  x.view().scoutTagged(p.id, false, 'sense.new')
  await flush()
  assert.equal(x.view().fleets[p.id].tag, undefined)
  x.view().limitBranch(0)
  assert.equal(slot.check(p, first, false), undefined)
  x.view().limitBranch(1)
  assert.equal(slot.check(p, first, false), 9)
  x.mind.identities[0].address = 'replacement'
  assert.equal(slot.check(p, first, false), undefined)
  x.mind.identities[0].address = 'fixture' + p.id
  x.mind.memories.push({ id: 'recon', playerId: first.ownerId, planetId: first.planetId, label: 'World · Ally' })
  assert.equal(slot.check(p, first, false), undefined)
  x.mind.memories.pop()
  slot.release(false)
  assert.equal(claim(), undefined)
  assert.equal(slot.check(p, first, false), undefined)
  assert.equal(x.view().belief('4-1', 1).available, 1)
  await x.advance(75000)
  x.view().scoutTagged(p.id, false, 'ambush.two')
  await flush()
  const next = x.view().fleets[p.id].targets[0]
  const again = x.view().reserveApproach(p, next, 'ambush.two', Date.now(), terms)
  assert.ok(again)
  again.release(true)
  await x.advance(89999)
  x.sync()
  assert.equal(x.view().belief('4-1', 1).available, 0)
  assert.match(x.view().warRow(p.id).hold, /later home reading/)
  await x.advance(1)
  x.sync()
  assert.equal(x.view().belief('4-1', 1).available, 1)
  assert.equal(x.commands.length, 0)
})

const visit = {
  uncertain: false,
  sent: 2001,
  shots: 3,
  result: { outcome: 'won', height: 2005, ore: 2 },
}
async function twoGuards(t) {
  const x = exercise(t)
  const [first, other] = x.mind.bodies
  for (const [i, p] of x.mind.bodies.entries()) {
    x.mind.identities[i].guildId = p.guildId
    p.ore = 0
    p.height = 2005
  }
  const read = x.api.lcd
  x.api.lcd = async (path) => {
    const data = await read(path)
    if (data.Struct) {
      data.Struct.operatingAmbit = 'land'
      data.structAttributes.health = '6'
    }
    return data
  }
  const at = Date.now()
  for (const p of [first, other]) x.view().scoutTagged(p.id, false, 'ambush.' + p.id)
  await flush()
  const seen = x.view().fleets[first.id].targets[0]
  const reserve = (p) =>
    x.view().reserveApproach(p, seen, 'ambush.' + p.id, at, { minOre: 1, risk: 30, reserve: 100 })
  const slot = reserve(first)
  assert.ok(slot)
  assert.equal(slot.check(first, seen, false), 9)
  return { x, first, other, seen, slot, reserve }
}
test('a terminal ambush closes an already-cached sighting for every hand and expires from its return height', async (t) => {
  const { x, first, other, seen, slot, reserve } = await twoGuards(t)
  assert.deepEqual(x.view().guarded, [])
  slot.release(false, visit)
  slot.release(false, { ...visit, sent: 1990, result: { ...visit.result, height: 1991 } })
  assert.equal(x.view().guarded.length, 1)
  assert.equal(x.view().guarded[0].playerId, first.id)
  assert.equal(x.view().guarded[0].rival, seen.ownerId)
  assert.equal(x.view().guarded[0].world, seen.planetId)
  assert.equal(x.view().guarded[0].ore, 2)
  assert.deepEqual(x.view().lessons, [])
  assert.ok(x.view().records.every((f) => !f.report))
  const reading = (p) =>
    x
      .view()
      .warRow(p.id)
      .targets.find((v) => v.planetId === seen.planetId)
  for (const p of [first, other]) {
    assert.equal(reading(p).blocked, 'Recent ambush return')
    assert.equal(reading(p).learned.count, 0)
  }
  assert.equal(reserve(other), undefined)
  first.height = 2305
  other.height = 2304
  assert.equal(reading(first).blocked, 'Command Ship on station')
  assert.equal(reading(other).blocked, 'Recent ambush return')
  assert.equal(reserve(other), undefined)
  other.height++
  const second = reserve(other)
  assert.ok(second)
  assert.equal(second.check(other, seen, false), 9)
  second.release(false, { uncertain: false, shots: 0, hold: 'Closed.' })
  assert.equal(x.view().guarded.length, 1)
  assert.deepEqual(x.commands, [])
})

test('a measured sibling return from a different tab reaches the final ambush check before its storage event', async (t) => {
  const { x, first, other, seen, slot } = await twoGuards(t)
  assert.ok(x.otherTab.keep(x.mind.state.chainId, other.id, { ...seen, planetId: '2-9001' }, visit))
  assert.deepEqual(x.view().guarded, [], 'a delayed storage event has not repainted the room')
  assert.equal(slot.check(first, seen, false), undefined, 'the rival has just moved to another world')
  slot.release(true, visit)
  assert.deepEqual(
    x.view().guarded.map((r) => r.playerId),
    [other.id],
    'a doubtful settlement adds no evidence',
  )
  assert.match(x.view().warRow(first.id).hold, /later home reading/)
  assert.deepEqual(x.commands, [])
})

test('an automatic sibling patrol refuses its unsent move on a late guarded return, without selecting a substitute', async (t) => {
  const x = exercise(t, { open: true })
  const [p, peer] = x.mind.bodies
  p.height = 2304
  const checks = []
  x.sync(async (order, label, id, signal, permit) => {
    checks.push([order.kind, id, permit()])
    x.otherTab.keep(
      x.mind.state.chainId,
      peer.id,
      {
        ownerId: '1-9999',
        planetId: order.planetId,
        name: 'Test world',
      },
      visit,
    )
    if (permit()) x.commands.push(order)
    return { status: 'busy' }
  })
  x.view().start(p.id, { tag: 'watch', until: Date.now() + 90000, reserve: 100 })
  await flush()
  assert.deepEqual(checks, [['move', p.id, true]])
  assert.equal(x.view().guarded.length, 1)
  assert.equal(x.view().fleets[p.id].enabled, false)
  assert.deepEqual(x.commands, [])
  assert.equal(x.held.size, 0)
  assert.equal(x.view().records[0].disposition, 'hold')
  assert.deepEqual(x.view().lessons, [])
})
