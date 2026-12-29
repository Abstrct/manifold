import { test } from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'

// No implementation with a signer or transport is loaded into this harness.
const source = readFileSync(new URL('../src/sortie.ts', import.meta.url), 'utf8')
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const load = compileFunction(js, ['exports', 'require', 'navigator'])

function scenario() {
  const home = {
    id: '1-1',
    powerVerified: true,
    planetId: '2-1',
    planetName: 'Mira',
    fleetId: '9-1',
    guildId: '0-5',
    fleetStatus: 'onStation',
    fleetLocation: '2-1',
    capacity: 7200,
    load: 575,
    ore: 0,
    charge: 5,
    visitor: '',
    mine: { online: false },
    refine: { online: false },
    height: 51,
    structs: [
      { id: '5-1', locationId: '9-1', type: 1, hp: 6, built: true, online: true },
      { id: '5-2', locationId: '9-1', type: 8, ambit: 'land', hp: 3, built: true, online: true },
    ],
  }
  const rival = {
    ...home,
    id: '1-2',
    guildId: '0-2',
    planetId: '2-2',
    fleetId: '9-2',
    fleetLocation: '2-2',
    ore: 1,
    structs: [{ id: '5-9', locationId: '9-2', type: 1, hp: 6, ambit: 'land', built: true, online: true }],
  }
  const world = {
    id: '2-2',
    name: 'Here',
    owner: rival.id,
    visitor: '',
    structs: [],
    shield: 25,
    status: 'active',
  }
  const cancel = new AbortController()
  const events = [],
    sent = []
  const req = {
    actor: structuredClone(home),
    planet: world.id,
    linked: [
      { playerId: home.id, guildId: home.guildId },
      { playerId: '1-3', guildId: '0-1' },
    ],
    memories: [],
    signal: cancel.signal,
    notify: (...line) => events.push(line),
  }
  const held = new Set()
  const now = { home, rival, world, held, reports: 0 }
  const api = {
    './collective': {
      dutyFor() {
        return now.duty
      },
      readPledges() {
        return []
      },
      reserveFor() {
        return now.pledge ?? 0
      },
    },
    './network': {
      readPlayer: async (id, options) => {
        if (options?.requireKnownOre && id === now.unknown) throw Error('No ore reading.')
        return structuredClone(id === home.id ? home : rival)
      },
      scoutPlanet: async () => structuredClone(world),
    },
    './orders/protocol': {
      delay: async (ms) => {
        now.onWait?.(ms)
      },
      lcd: async (path) => {
        now.onRead?.(path)
        return path.startsWith('/structs/work/')
          ? { objectId: home.fleetId, planetId: world.id, status: 'eligible', work: '120', ...now.work }
          : {
              Fleet: {
                owner: home.id,
                id: home.fleetId,
                locationId: world.id,
                locationListForward: '',
                status: 'away',
                ...now.queue,
              },
            }
      },
    },
    './strategy': {
      inspectRaid: async (p, target, depart) => {
        assert.equal(target.planetId, '2-2')
        assert.equal(depart, 52)
        if (p.fleetStatus === 'away') return { action: now.action || 'finish' }
        now.reports++
        return { action: 'won', ore: 1, reason: 'One ore.', height: p.height, ...now.outcome }
      },
    },
    './orders': {
      followUnresolved: async () => now.unresolved,
      submitOrderFor: async (id, order, { signal, stillAuthorized, recheckPosition }) => {
        assert.equal(id, home.id)
        assert.equal(signal.aborted, false)
        assert.deepEqual([...held], ['echo.fleet.9-1', 'echo.world.2-2', 'echo.duty.1-1'])
        assert.equal(stillAuthorized(), true)
        if (order.kind === 'completeRaid') {
          now.workDone?.()
          assert.equal(await recheckPosition('afterWork'), true)
        }
        now.simulated?.(order)
        assert.equal(await recheckPosition('afterSimulation'), true)
        if (now.beforeSend) now.beforeSend(order)
        if (stillAuthorized && !stillAuthorized()) throw Error('Stopped before departure.')
        sent.push(order)
        if (order.kind === 'move' || order.kind === 'completeRaid') {
          const away = order.planetId === world.id && order.kind === 'move'
          home.fleetLocation = away ? world.id : home.planetId
          home.fleetStatus = away ? 'away' : 'onStation'
          world.visitor = away ? home.fleetId : ''
        } else if (order.kind === 'attack') {
          assert.equal(order.structId, '5-2')
          assert.equal(order.targetId, '5-9')
          assert.equal(order.weapon, 'primary')
          if ((rival.structs[0].hp -= 2) === 0) rival.structs = []
        }
        if (now.onSend) now.onSend(order)
        rival.height++
        return { status: now.result || 'confirmed', height: ++home.height, ...now.receipt }
      },
    },
  }
  const out = {}
  load(
    out,
    (k) => {
      assert.ok(Object.hasOwn(api, k))
      return api[k]
    },
    {
      locks: {
        async request(key, opts, fn) {
          assert.equal(opts.ifAvailable, true)
          if (held.has(key) || now.unavailable === key) return fn(null)
          held.add(key)
          try {
            return await fn({})
          } finally {
            held.delete(key)
          }
        },
      },
    },
  )
  return { req, now, events, sent, cancel, ...out }
}
test('only the specified guard, no structures, one visit and a verified terminal result', async () => {
  const { req, events, sent, sortie } = scenario()
  await sortie(req)
  assert.deepEqual(
    sent.map((o) => o.kind),
    ['move', 'attack', 'attack', 'attack', 'completeRaid'],
  )
  assert.deepEqual(events.at(-1), ['Raid won', 'One ore.', 56])
  assert.equal(events.filter(([label]) => label === 'Raid won').length, 1)
})
test('friendly, occupied, stale, oversubscribed and defended approaches hold before departure', async () => {
  for (const change of [
    (s) => (s.rival.guildId = '0-1'),
    (s) => (s.world.visitor = '9-10'),
    (s) => (s.rival.height = 30),
    (s) => (s.home.load = 7900),
    (s) => (s.world.structs = [{ type: 19 }]),
    (s) => s.rival.structs.push({ type: 8, locationId: '9-2' }),
    (s) => (s.home.mine.online = true),
    (s) => (s.home.ore = 1),
    (s) => (s.rival.structs[0].ambit = 'air'),
  ]) {
    const { req, now, sent, sortie } = scenario()
    change(now)
    await assert.rejects(sortie(req))
    assert.equal(sent.length, 0)
  }
})
test('a changed defender triggers recall, a stop or uncertain response never sends a follow-up', async () => {
  for (const mode of ['guard', 'abort', 'uncertain']) {
    const { req, now, sent, cancel, sortie } = scenario()
    now.onSend = () => {
      if (mode === 'guard') now.rival.structs[0].id = '5-33'
      if (mode === 'abort') cancel.abort()
      if (mode === 'uncertain') now.result = 'pending'
    }
    await assert.rejects(sortie(req))
    assert.deepEqual(
      sent.map((o) => o.planetId),
      mode === 'guard' ? ['2-2', '2-1'] : ['2-2'],
    )
  }
})

test('any linked guild, ally mark, previous body or absent authorization closes the route', async () => {
  for (const change of [
    ({ req }) => req.linked.push({ playerId: '1-2', guildId: '0-3' }),
    ({ req }) => req.linked.push({ playerId: '1-9', planetId: '2-2' }),
    ({ req }) => req.memories.push({ id: 'mark', label: 'World · Ally', planetId: '2-2' }),
    ({ req }) => req.memories.push({ id: 'mark', label: 'World · Ally', playerId: '1-2' }),
    ({ req }) => req.memories.push({ id: 'born.1-2', playerId: '1-2' }),
    ({ req }) => req.linked.splice(0, 1),
    ({ req }) => (req.planet = '2-1'),
    ({ now }) => (now.rival.guildId = '0-5'),
    ({ now }) => (now.rival.guildId = ''),
    ({ now }) => (now.world.owner = '1-99'),
    ({ now }) => (now.world.shield = 26),
    ({ now }) => (now.rival.ore = 0),
    ({ now }) => now.rival.structs.push({ ...now.rival.structs[0], id: '5-80' }),
    ({ now }) => (now.rival.visitor = '9-21'),
    ({ now }) => (now.home.visitor = '9-12'),
    ({ now }) => (now.home.refine.online = true),
    ({ now }) => (now.home.powerVerified = false),
    ({ now }) => (now.home.structs[0].built = false),
    ({ now }) => (now.home.structs[1].hp = 2),
    ({ now }) => (now.home.structs[1].id = '5-11'),
    ({ now }) => (now.duty = { role: 'Watch the flank' }),
    ({ now }) => (now.pledge = 6601),
    ({ now }) => (now.unresolved = { status: 'pending' }),
  ]) {
    const s = scenario()
    change(s)
    await assert.rejects(s.sortie(s.req), s.SortieHold)
    assert.equal(s.sent.length, 0, String(change))
    assert.equal(s.now.held.size, 0)
  }
})

test('fleet, world and duty locks exclude competing plans and release on failure', async () => {
  for (const key of ['echo.fleet.9-1', 'echo.world.2-2', 'echo.duty.1-1']) {
    const s = scenario()
    s.now.unavailable = key
    await assert.rejects(s.sortie(s.req), /priority/)
    assert.deepEqual(s.sent, [])
    assert.equal(s.now.held.size, 0)
  }
})

test('a home visitor, new escort, new cannon, blocked queue or missing guard prevents fire and recalls once', async () => {
  for (const change of [
    (s) => (s.home.visitor = '9-33'),
    (s) => s.rival.structs.push({ id: '5-10', locationId: '9-2', type: 8 }),
    (s) => s.world.structs.push({ type: 19 }),
    (s) => (s.queue = { locationListForward: '9-9' }),
    (s) => (s.queue = { status: 'onStation' }),
    (s) => (s.rival.structs = []),
    (s) => (s.rival.guildId = '0-7'),
    (s) => (s.home.structs[0].hp = 4),
    (s) => (s.home.charge = NaN),
    (s) => (s.rival.ore = 0),
  ]) {
    const { req, now, sent, sortie } = scenario()
    now.onSend = (order) => {
      if (order.planetId === '2-2') change(now)
    }
    await assert.rejects(sortie(req))
    assert.deepEqual(
      sent,
      [
        { kind: 'move', planetId: '2-2' },
        { kind: 'move', planetId: '2-1' },
      ],
      String(change),
    )
    assert.equal(now.held.size, 0)
  }
})

test('a friendly signal or pledge arriving during the last firing or finish check preempts that order', async () => {
  for (const kind of ['fleet', 'work'])
    for (const threat of ['mark', 'duty', 'reserve', 'guild', 'abort']) {
      const { req, now, cancel, sortie, sent, events } = scenario()
      now.onRead = (path) => {
        if (!path.includes('/' + kind + '/')) return
        if (threat === 'mark') req.memories.push({ id: 'mark', label: 'World · Ally', playerId: '1-2' })
        if (threat === 'guild') req.linked.push({ playerId: '1-22', guildId: '0-2' })
        if (threat === 'duty') now.duty = { role: 'One relief window' }
        if (threat === 'reserve') now.pledge = 6625
        if (threat === 'abort') cancel.abort()
      }
      await assert.rejects(sortie(req))
      assert.equal(sent.filter((o) => o.kind === 'attack').length, kind === 'fleet' ? 0 : 3)
      assert.ok(!sent.some((o) => o.kind === 'completeRaid'))
      assert.equal(sent.filter((o) => o.planetId === '2-1').length, threat === 'abort' ? 0 : 1)
      assert.ok(!events.some(([label]) => label === 'Raid won'))
      assert.equal(now.held.size, 0)
    }
})

test('an ambiguous volley never sends a second order, including a speculative recall', async () => {
  for (const state of ['pending', 'missing height', 'throw']) {
    const { req, now, sortie, sent } = scenario()
    now.onSend = (order) => {
      if (order.kind !== 'attack') return
      if (state === 'pending') now.result = 'pending'
      if (state === 'missing height') now.receipt = { height: undefined }
      if (state === 'throw') throw Error('Interrupted while dispatching')
    }
    await assert.rejects(sortie(req))
    assert.deepEqual(
      sent.map((o) => o.kind),
      ['move', 'attack'],
    )
    assert.equal(now.held.size, 0)
  }
})

test('charge and shield waits preserve the three-volley ceiling, and a guard that heals cannot invite extra fire', async () => {
  const s = scenario()
  s.now.onSend = (order) => {
    if (order.kind === 'move') s.now.home.charge = 4
  }
  let first = true
  s.now.onWait = (ms) => {
    if (ms === 2400 && !first) s.now.home.charge = 5
    first = false
  }
  let gate = 0
  s.now.onRead = (path) => {
    if (path.includes('/work/') && ++gate === 1) s.now.work = { work: '2000001' }
    else s.now.work = { work: '100' }
  }
  await s.sortie(s.req)
  assert.equal(s.sent.filter((o) => o.kind === 'attack').length, 3)
  assert.equal(s.events.filter(([label]) => label === 'Waiting').length, 2)
  assert.equal(s.events.at(-1)[0], 'Raid won')

  const b = scenario()
  const original = { ...b.now.rival.structs[0] }
  b.now.onSend = () => {
    if (!b.now.rival.structs.length) b.now.rival.structs = [original]
  }
  await assert.rejects(b.sortie(b.req), /limit/)
  assert.equal(b.sent.filter((o) => o.kind === 'attack').length, 3)
  assert.equal(b.sent.at(-1).planetId, '2-1')
})

test('a changed or unclear work reading must not complete a raid', async () => {
  for (const work of [
    { status: 'closed' },
    { objectId: '9-88' },
    { planetId: '2-88' },
    { work: undefined },
    { work: '-1' },
    { work: 'unclear' },
  ]) {
    const s = scenario()
    s.now.work = work
    await assert.rejects(s.sortie(s.req), /position/)
    assert.ok(!s.sent.some((o) => o.kind === 'completeRaid'))
    assert.equal(s.sent.at(-1).planetId, '2-1')
  }
})

test('only a matching return with a measured yield can report a victory', async () => {
  for (const outcome of [
    { action: 'unknown' },
    { height: 52 },
    { height: 53 },
    { height: undefined },
    { ore: undefined },
    { ore: -1 },
    { ore: 0.7 },
  ]) {
    const s = scenario()
    s.now.outcome = outcome
    await assert.rejects(s.sortie(s.req), /Result unknown/)
    assert.equal(s.now.reports, 7)
    assert.equal(s.sent.length, 5)
    assert.ok(!s.events.some(([label]) => label === 'Raid won'))
  }
  for (const action of ['lost', 'withdrew', 'won']) {
    const s = scenario()
    s.now.outcome = { action, ore: 0, reason: 'Verified ' + action }
    await s.sortie(s.req)
    assert.deepEqual(s.events.at(-1), [action === 'won' ? 'Raid won' : 'Sortie ended', 'Verified ' + action, 56])
  }
  const replaced = scenario()
  replaced.now.onSend = (o) => {
    if (o.kind === 'completeRaid') replaced.now.home.fleetId = '9-4'
  }
  await assert.rejects(replaced.sortie(replaced.req), /returning fleet/)
  assert.equal(replaced.now.reports, 0)
})

test('an expired approach cannot fire and a detached owner cannot receive a recall', async (t) => {
  let now = 100_000
  t.mock.method(Date, 'now', () => now)
  for (const mode of ['expired', 'detached', 'replaced']) {
    const s = scenario()
    s.now.onRead = () => {
      if (mode === 'expired') now += 12_001
      if (mode === 'detached') s.req.linked = []
      if (mode === 'replaced') s.now.home.fleetId = '9-70'
    }
    if (mode === 'replaced')
      s.now.onSend = () => {
        s.now.home.fleetId = '9-70'
      }
    await assert.rejects(s.sortie(s.req))
    assert.deepEqual(
      s.sent.map((o) => o.planetId),
      mode === 'expired' ? ['2-2', '2-1'] : ['2-2'],
    )
    assert.equal(s.now.held.size, 0)
  }
})

test('an uncertain finish produces no automatic recall, retry or victory', async () => {
  const s = scenario()
  s.now.onSend = (o) => {
    if (o.kind !== 'completeRaid') return
    s.now.result = 'pending'
    s.now.home.fleetStatus = 'away'
    s.now.home.fleetLocation = s.req.planet
  }
  await assert.rejects(s.sortie(s.req), /unknown/)
  assert.deepEqual(
    s.sent.map((o) => o.kind),
    ['move', 'attack', 'attack', 'attack', 'completeRaid'],
  )
  assert.equal(s.now.reports, 0)
  assert.ok(!s.events.some(([label]) => label === 'Raid won'))
})

test('a challenged world is bound to its observed owner, guild, ore minimum and protected spare power', async () => {
  const sight = { owner: '1-2', guild: '0-2', minimum: 1, reserve: 400 }
  for (const override of [
    { owner: '1-9' },
    { guild: '0-4' },
    { minimum: 2 },
    { reserve: 6700 },
    { reserve: -1 },
    { minimum: NaN },
  ]) {
    const s = scenario()
    s.req.sight = { ...sight, ...override }
    await assert.rejects(s.sortie(s.req), /sighting changed|promised reserve/)
    assert.equal(s.sent.length, 0)
  }
  const s = scenario()
  s.req.sight = sight
  await s.sortie(s.req)
  assert.equal(s.sent.filter((v) => v.kind === 'attack').length, 3)
})
test('a late ally mark or a newly pledged reserve interrupts an unsent challenge', async () => {
  for (const changed of ['ally', 'reserve']) {
    const s = scenario()
    s.req.sight = { owner: '1-2', guild: '0-2', minimum: 1, reserve: 400 }
    s.now.beforeSend = () => {
      if (changed === 'ally') s.req.memories.push({ label: 'World · Ally', playerId: '1-2' })
      else s.now.pledge = 6400
    }
    await assert.rejects(s.sortie(s.req), /Stopped before departure/)
    assert.deepEqual(s.sent, [])
  }
})

function duelScene() {
  const s = scenario()
  s.now.rival.ore = 0
  s.now.outcome = { ore: 0 }
  s.req.duel = {
    reserve: 400,
    host: '1-2',
    guest: '1-1',
    guild: '0-2',
    ship: '5-9',
    fleet: '9-2',
    world: '2-2',
    current: () => true,
  }
  return s
}
test('an accepted duel can return with no ore and stays separate from raid yields', async () => {
  const s = duelScene()
  await s.sortie(s.req)
  assert.deepEqual(
    s.sent.map((o) => o.kind),
    ['move', 'attack', 'attack', 'attack', 'completeRaid'],
  )
  assert.equal(s.events.at(-1)[0], 'Duel returned')
  const regular = scenario()
  regular.now.rival.ore = 0
  await assert.rejects(regular.sortie(regular.req))
  assert.deepEqual(regular.sent, [])
})
test('only an empty world and the invited pair may take part, with real changes able to close it', async () => {
  for (const override of [
    { host: '1-3' },
    { guild: '0-1' },
    { guest: '1-4' },
    { ship: '5-99' },
    { fleet: '9-8' },
    { world: '2-8' },
    { current: () => false },
  ]) {
    const s = duelScene()
    Object.assign(s.req.duel, override)
    await assert.rejects(s.sortie(s.req))
    assert.equal(s.sent.length, 0)
  }
  for (const edit of [
    (s) => (s.now.rival.ore = 1),
    (s) => (s.now.rival.mine.online = true),
    (s) => s.now.rival.structs.push({ type: 14, id: '5-55' }),
  ]) {
    const s = duelScene()
    edit(s)
    await assert.rejects(s.sortie(s.req))
    assert.equal(s.sent.length, 0)
  }
  const s = duelScene()
  s.now.onSend = (o) => {
    if (o.kind === 'attack') s.now.rival.ore = 1
  }
  await assert.rejects(s.sortie(s.req))
  assert.deepEqual(
    s.sent.map((o) => o.kind),
    ['move', 'attack', 'move'],
  )
  assert.equal(s.sent.at(-1).planetId, '2-1')
})

test('duel keeps the selected floor and subtracts new pledges at every action', async () => {
  for (const id of ['1-1', '1-2']) {
    const s = duelScene()
    s.now.unknown = id
    await assert.rejects(s.sortie(s.req), /ore/)
    assert.deepEqual(s.sent, [])
  }
  for (const reserve of [undefined, NaN, -1, 0, 24, 7000, 400.5]) {
    const s = duelScene()
    s.req.duel.reserve = reserve
    await assert.rejects(s.sortie(s.req))
    assert.deepEqual(s.sent, [])
  }
  for (const kind of ['move', 'attack', 'completeRaid']) {
    const s = duelScene()
    s.now.simulated = (o) => {
      if (o.kind === kind) s.now.pledge = 6300
    }
    await assert.rejects(s.sortie(s.req))
    assert.equal(
      s.sent.some((o) => o.kind === kind && o.planetId !== '2-1'),
      false,
      kind,
    )
    if (kind !== 'move') assert.equal(s.sent.at(-1).planetId, '2-1')
  }
})
test('every simulated volley needs the same active guard and position', async () => {
  for (const change of [
    (s) => {
      s.now.unknown = '1-1'
    },
    (s) => {
      s.now.unknown = '1-2'
    },
    (s) => {
      s.now.rival.structs[0].hp = 4
    },
    (s) => {
      s.now.rival.structs[0].id = '5-95'
    },
    (s) => {
      s.now.rival.ore = 1
    },
    (s) => {
      s.now.rival.planetId = '2-52'
    },
    (s) => {
      s.now.rival.guildId = '0-6'
    },
    (s) => {
      s.now.rival.powerVerified = false
    },
    (s) => {
      s.now.home.charge = 0
    },
    (s) => {
      s.now.world.structs.push({ type: 19 })
    },
    (s) => {
      s.now.world.owner = '1-18'
    },
    (s) => {
      s.now.queue = { locationListForward: '9-12' }
    },
    (s) => {
      s.now.world.visitor = '9-14'
    },
    (s) => {
      s.now.home.visitor = '9-18'
    },
  ]) {
    const s = duelScene()
    s.now.simulated = (o) => {
      if (o.kind === 'attack') change(s)
    }
    await assert.rejects(s.sortie(s.req))
    assert.deepEqual(
      s.sent.map((o) => o.planetId),
      ['2-2', '2-1'],
      String(change),
    )
    assert.equal(s.now.held.size, 0)
  }
})
test('a changed opening after work or simulation prevents completion, with no second attempt', async (t) => {
  let clock = 100000
  t.mock.method(Date, 'now', () => clock)
  for (const phase of ['work', 'finish', 'late permit', 'cancelled', 'return changed']) {
    const s = duelScene()
    let finishSimulations = 0
    s.now.workDone = () => {
      clock += 20000
      if (phase === 'work') s.now.rival.ore = 3
    }
    s.now.simulated = (o) => {
      if (o.kind === 'move' && o.planetId === '2-1' && phase === 'return changed')
        s.now.home.fleetLocation = '2-17'
      if (o.kind !== 'completeRaid') return
      finishSimulations++
      if (phase === 'cancelled') s.cancel.abort()
      if (phase === 'finish' || phase === 'return changed') s.now.rival.ore = 3
    }
    s.now.beforeSend = (o) => {
      if (o.kind === 'completeRaid' && phase === 'late permit') clock += 12000
    }
    await assert.rejects(s.sortie(s.req))
    assert.equal(finishSimulations, phase === 'work' ? 0 : 1)
    assert.equal(s.sent.filter((o) => o.kind === 'completeRaid').length, 0)
    assert.equal(
      s.sent.filter((o) => o.planetId === '2-1').length,
      ['cancelled', 'return changed'].includes(phase) ? 0 : 1,
    )
    assert.equal(s.now.held.size, 0)
  }
  const safe = duelScene()
  safe.now.workDone = () => {
    clock += 20000
  }
  await safe.sortie(safe.req)
  assert.equal(safe.sent.at(-1).kind, 'completeRaid')
})
test('a stale departure or missing invitation between simulation and dispatch never moves the fleet', async (t) => {
  let clock = 110000
  t.mock.method(Date, 'now', () => clock)
  for (const mode of ['time', 'invitation', 'reserve', 'backward']) {
    const s = duelScene()
    s.now.beforeSend = () => {
      if (mode === 'time') clock += 12000
      if (mode === 'backward') clock -= 50
      if (mode === 'invitation') s.req.duel.current = () => false
      if (mode === 'reserve') s.now.pledge = 6300
    }
    await assert.rejects(s.sortie(s.req))
    assert.deepEqual(s.sent, [])
  }
})

function ambush() {
  const test = scenario()
  const { req } = test
  const results = []
  let flew = false
  const start = Date.now()
  const approach = {
    start,
    until: start + 300000,
    flagship: '5-1',
    gun: '5-2',
    fleet: '9-2',
    guard: '5-9',
    risk: 18,
    check: (pos, away) => {
      assert.equal(away, flew)
      assert.equal(pos.rival.id, '1-2')
      return 14
    },
    departed: () => {
      flew = true
    },
    settle: (result) => results.push(result),
  }
  req.sight = { owner: '1-2', guild: '0-2', minimum: 1, reserve: 200, approach }
  return { ...test, approach, results }
}
test('an ambush can release one matching departure and receives only the observed terminal result', async () => {
  const { req, sortie, results, sent } = ambush()
  await sortie(req)
  assert.deepEqual(
    sent.map((o) => o.kind),
    ['move', 'attack', 'attack', 'attack', 'completeRaid'],
  )
  assert.deepEqual(results, [
    {
      shots: 3,
      sent: 52,
      offered: 1,
      exposure: 14,
      uncertain: false,
      result: { ore: 1, height: 56, outcome: 'won' },
    },
  ])
})
test('an ambush binds named units, expiry and exposure through the simulated departure', async (t) => {
  let when = 1800000000000
  t.mock.method(Date, 'now', () => when)
  for (const change of [
    (a) => (a.guard = '5-5'),
    (a) => (a.fleet = '9-4'),
    (a) => (a.flagship = '5-3'),
    (a) => (a.gun = '5-1'),
    (a) => (a.risk = 10),
    (a) => (a.risk = NaN),
    (a) => (a.check = () => undefined),
    (a) => (a.check = () => Infinity),
    (a) => a.until++,
    (a) => {
      when += 300000
    },
  ]) {
    const { req, sortie, results, sent, now, approach } = ambush()
    now.simulated = () => change(approach)
    await assert.rejects(sortie(req))
    assert.equal(sent.length, 0)
    assert.equal(results.length, 1)
    assert.equal(results[0].uncertain, false)
    assert.equal(results[0].sent, undefined)
  }
})
test('a revoked permit at final send stays home, a late reply never authorizes a substitute', async () => {
  for (const mode of ['revoked', 'signal', 'busy', 'unknown']) {
    const { req, sortie, results, sent, now, approach } = ambush()
    if (mode === 'revoked')
      now.beforeSend = () => {
        approach.check = () => undefined
      }
    if (mode === 'signal') now.result = 'pending'
    if (mode === 'busy') now.unavailable = 'echo.world.2-2'
    if (mode === 'unknown') now.outcome = { action: 'unknown' }
    await assert.rejects(sortie(req))
    assert.equal(sent.filter((o) => o.kind === 'move').length, ['revoked', 'busy'].includes(mode) ? 0 : 1)
    assert.equal(results.length, 1)
    assert.equal(results[0].uncertain, ['signal', 'unknown'].includes(mode))
    assert.equal(results[0].result, undefined)
  }
})
test('after movement the visit retains its own clock and a higher exposure can call it home', async (t) => {
  let when = 1800000000000
  t.mock.method(Date, 'now', () => when)
  for (const lost of [false, true]) {
    const { req, sortie, results, sent, now, approach } = ambush()
    now.onSend = (cmd) => {
      if (cmd.planetId === '2-2') {
        when += 300000
        if (lost) approach.check = () => 19
      }
    }
    if (lost) {
      await assert.rejects(sortie(req))
      assert.deepEqual(
        sent.map((o) => o.planetId),
        ['2-2', '2-1'],
      )
      assert.equal(results[0].result, undefined)
    } else {
      await sortie(req)
      assert.equal(results[0].result.ore, 1)
    }
  }
})
test('automatic guarded approach accepts quiet industry and holds on other defenses or unfamiliar buildings', async () => {
  for (const type of [14, 15, 16, 17, 18, 19, 20, 21, 22, 23]) {
    const { req, sortie, results, sent, now } = ambush()
    const building = { type, locationId: '2-2', id: '5-30' }
    now.world.structs.push(building)
    now.rival.structs.push(building)
    if ([14, 15, 20, 21, 22].includes(type)) {
      await sortie(req)
      assert.equal(results[0].result.ore, 1)
    } else {
      await assert.rejects(sortie(req))
      assert.deepEqual(sent, [])
      assert.match(results[0].hold, /defenses/)
    }
  }
})
