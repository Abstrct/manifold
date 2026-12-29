import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'
import { scenario, seed } from './predation-pack-fixture.mjs'

const modules = {}
const sources = [
  'predation-pack',
  'collective',
  'last-ore',
  'instinct',
  'strategy',
  'raid-log',
  'rival',
  'ambush-returns',
  'campaign',
  'predation-history',
  'predation-field',
  'predation-flight',
  'sonify',
  'predation-echo',
]
for (const file of sources) {
  const { outputText } = ts.transpileModule(
    readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8'),
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    },
  )
  modules[file] = compileFunction(outputText, [
    'exports',
    'require',
    'localStorage',
    'Date',
    'document',
    'location',
    'navigator',
    'setTimeout',
    'clearTimeout',
  ])
}
const flush = () => new Promise((resolve) => setImmediate(resolve))
function setup() {
  let now = Date.now()
  const { b, m, bodies, targets, pledge } = scenario(now)
  const browser = { hidden: false },
    location = { hash: '#predation' }
  const store = new Map([
    ['echo.active', '"linked"'],
    ['echo.bodyBearings', JSON.stringify(bodies.map((p) => p.id))],
  ])
  const local = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  const held = new Set(),
    pending = new Map(),
    issued = []
  const locks = {
    request: async (key, _, handler) => {
      if (held.has(key)) return handler(null)
      held.add(key)
      try {
        return await handler({})
      } finally {
        held.delete(key)
      }
    },
  }
  const environment = {
    react: {},
    './model': {
      read: (k, d) => JSON.parse(local.getItem('echo.' + k) ?? JSON.stringify(d)),
      write: (k, v) => local.setItem('echo.' + k, JSON.stringify(v)),
    },
    './network': {
      readPlayer: async (id, options) => {
        assert.equal(options?.requireKnownOre, true)
        return structuredClone(m.state.bodies[id])
      },
    },
    './orders/protocol': { CHAIN: 'inert-pack' },
    './orders': {},
    './hearing': { sound: {} },
  }
  const setTimer = (f, delay) => {
    pending.set(f, now + delay)
    return f
  }
  for (const file of sources) {
    const result = (environment['./' + file] = {})
    modules[file](
      result,
      (k) => {
        assert.ok(environment[k], k)
        return environment[k]
      },
      local,
      class extends Date {
        static now() {
          return now
        }
      },
      browser,
      location,
      { locks },
      setTimer,
      (k) => pending.delete(k),
    )
  }
  const advance = async (dt) => {
    now += dt
    m.state.time = new Date(now).toISOString()
    for (const [f, t] of pending)
      if (t <= now) {
        pending.delete(f)
        f()
      }
    await flush()
  }
  const strategy = environment['./strategy']
  strategy.recheckTarget = async (_, t) => ({ ...t, observedAt: now })
  strategy.inspectRaid = async (p, t, since) => {
    if (p.fleetStatus === 'onStation')
      return { action: 'won', reason: 'Measured return', height: since + 12, ore: 2 }
    return { action: 'finish', reason: 'Clear' }
  }
  const behavior = {}
  const execute = async (order, _, id, signal, permit) => {
    await behavior.hook?.(id, order)
    if (!permit() || signal.aborted) return { status: 'busy' }
    issued.push({ id, ...order })
    if (behavior.pending) return { status: 'pending' }
    const p = m.state.bodies[id]
    const there = order.kind === 'move' && order.planetId !== p.planetId
    p.fleetLocation = there ? order.planetId : p.planetId
    p.fleetStatus = there ? 'away' : 'onStation'
    return { status: 'confirmed', height: 2001 }
  }
  const controller = new environment['./campaign'].CampaignController(
    m,
    execute,
    () => (m.campaign = controller.view()),
  )
  seed(controller, targets)
  m.campaign = controller.view()
  const room = { b, token: 'trial' }
  const rules = environment['./predation-pack']
  const { field } = environment['./predation-field']
  const { launchPack, linkedBoard, signature } = environment['./predation-flight']
  const sample = (patch = {}) => {
    const board = linkedBoard(b, field(b, now, []), now)
    const order = { ...rules.defaults(board), ...patch }
    const pack = rules.solve(board, order)
    const shown = signature(board, order, pack)
    return { order, pack, board, shown, launch: () => launchPack(() => room, order, shown) }
  }
  return {
    m,
    b,
    bodies,
    browser,
    location,
    store,
    targets,
    pledge,
    advance,
    behavior,
    issued,
    pending,
    held,
    room,
    environment,
    rules,
    strategy,
    sample,
    launchPack,
    signature,
  }
}
const { rehearsal, defaults, bind, solve, motives, value } = setup().rules

test('one constrained hand can displace a sibling. An imagined reply never reuses a fixed hand', () => {
  const b = rehearsal(8),
    order = defaults(b)
  const best = solve(b, order),
    first = solve(b, order, undefined, true)
  assert.deepEqual([best.lines.length, best.seen, best.exposed], [4, 27, 0])
  assert.deepEqual([first.seen, first.exposed], [21, 3])
  assert.deepEqual(
    best.lines.slice(0, 2).map((l) => [l.hand.name, l.world.name]),
    [
      ['Vela', 'Ash'],
      ['Opal', 'Kite'],
    ],
  )
  const pin = bind(order, { hand: 'hand.0', world: 'shore.0' })
  const revised = solve(b, pin)
  assert.ok(revised.lines[0].pinned)
  assert.equal(revised.lines[0].world.name, 'Kite')
  const cut = solve(b, pin, { type: 'world', id: 'shore.0' })
  assert.ok(!cut.lines.some((v) => v.hand.name === 'Vela' || v.world.name === 'Kite'))
  assert.ok(cut.issues.length)
  assert.deepEqual(solve(b, order), best)
  assert.ok(solve(b, order, { type: 'branch', id: 'relay.1' }).lines.every((l) => l.hand.branch !== 'relay.1'))
  assert.ok(solve(b, order, { type: 'home', id: 'hand.3' }).lines.every((l) => l.hand.name !== 'Cairn'))
  assert.ok(solve(b, { ...order, home: ['hand.3'] }).lines.every((l) => l.hand.name !== 'Cairn'))
})

test('the opposing choice searches every selected world and protects home exposure across all replies', () => {
  const b = rehearsal(8),
    order = defaults(b)
  const { counterplay } = setup().rules
  const fail = counterplay(b, order)
  assert.equal(fail.options.length, 4)
  assert.equal(fail.options[0].line.world.name, 'Grove')
  assert.equal(fail.options[0].after.lines.length, 3)
  assert.equal(fail.solved, false)
  for (let risk = 0; risk < 55; risk++) assert.equal(counterplay(b, { ...order, risk }).solved, false)
  const pass = counterplay(b, { ...order, risk: 55 })
  assert.equal(pass.solved, true)
  assert.equal(pass.passed, 4)
  assert.equal(pass.options[0].line.world.name, 'Kite')
  assert.equal(pass.options[0].after.exposed, 3)
  assert.equal(counterplay(b, { ...order, risk: 56 }).solved, false)
  assert.ok(pass.options.every((row) => row.after.lines.every((v) => v.world.id !== row.line.world.id)))
})
test('exact assignment matches exhaustive search for 180 irregular home, relay, world and owner conflicts', () => {
  let state = 317
  function rand(n) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state % n
  }
  for (let trial = 0; trial < 180; trial++) {
    const board = rehearsal(8)
    const hands = board.hands.slice(0, 4 + rand(4))
    const guard = hands.at(-1).id
    board.hands = hands
    const locks = [rand(3), 1 + rand(2), 1]
    for (const [i, h] of hands.entries()) {
      h.hold = h.guardHold = undefined
      h.limit = locks[Math.floor(i / 3)]
      h.worlds = h.worlds.slice(0, 5).map((w, k) => ({
        ...w,
        owner: k === 4 ? 'rival.2' : w.owner,
        rank: rand(100),
        risk: rand(85),
        hold: rand(6) === 0 ? 'Held' : undefined,
      }))
    }
    const o = {
      ...defaults(board),
      guard,
      motive: motives[trial % 3],
      risk: 25 + rand(71),
      minimum: rand(6) + 1,
      seats: 1 + rand(4),
    }
    let count = 0,
      score = 0
    function check(i, lines) {
      if (i === hands.length || lines.length === o.seats) {
        const v = lines.reduce((n, t) => n + value(t.h, t.w, o.motive), 0)
        if (lines.length > count || (lines.length === count && v > score)) {
          count = lines.length
          score = v
        }
        return
      }
      const h = hands[i]
      check(i + 1, lines)
      if (h.id === o.guard || lines.filter((l) => l.h.branch === h.branch).length >= h.limit) return
      for (const w of h.worlds) {
        if (
          w.hold ||
          w.risk > o.risk ||
          w.ore < o.minimum ||
          lines.some((l) => l.w.id === w.id || l.w.owner === w.owner)
        )
          continue
        check(i + 1, [...lines, { h, w }])
      }
    }
    check(0, [])
    const f = solve(board, o)
    assert.deepEqual([f.lines.length, f.rank], [count, score], 'trial ' + trial)
  }
})
test('128 hands, up to twelve routes, finite relays and fail-closed stale observations', () => {
  const b = rehearsal(128)
  const o = { ...defaults(b), seats: 12 }
  const routes = solve(b, o).lines
  assert.equal(routes.length, 12)
  assert.equal(new Set(routes.map((v) => v.hand.id)).size, 12)
  assert.equal(new Set(routes.map((v) => v.world.id)).size, 12)
  for (const v of routes) assert.ok(routes.filter((l) => l.hand.branch === v.hand.branch).length <= v.hand.limit)
  assert.equal(solve(b, { ...o, seats: 13 }).lines.length, 0)
  b.hands[0].worlds[0].at = 50
  b.hands[0].worlds[0].hold = 'Guarded'
  b.hands[3].worlds[1].owner = 'unknown'
  assert.ok(solve(b, o).lines.every((l) => !['shore.0', 'shore.1'].includes(l.world.id)))
})
test('the linked projection honors selected names, purpose, shared exposure, known allies and new obligations', () => {
  const home = setup()
  assert.deepEqual(
    home.sample().pack.lines.map((v) => [v.hand.name, v.world.name]),
    [
      ['Opal', 'Fane'],
      ['Kestrel', 'Weft'],
    ],
  )
  for (const change of [
    (x) => (x.b.self.roles['1-11'] = 'guard'),
    (x) => (x.b.self.roles['1-11'] = 'explore'),
    (x) => (x.b.choice.drive = 'Silence'),
    (x) => (x.b.self.purpose = 'wonder'),
    (x) => (x.b.self.purpose = 'kinship'),
    (x) => (x.m.preview = true),
    (x) => (x.b.linked = false),
    (x) => x.store.delete('echo.active'),
    (x) => (x.m.afterTurn.active = {}),
    (x) => (x.m.conductor.active = true),
    (x) => (x.bodies[0].inventoryVerified = false),
    (x) => (x.bodies[0].powerVerified = false),
    (x) => (x.bodies[0].observedAt -= 99999),
    (x) => (x.bodies[0].charge = 4),
    (x) => (x.bodies[0].load = 1000),
    (x) => (x.m.duties.plans['1-11'] = { enabled: true }),
    (x) => (x.m.conductor.outstanding = () => true),
    (x) => (x.m.identities[0].permissions = '1'),
    (x) => (x.m.state.chainId = 'elsewhere'),
    (x) => (x.m.sortie.activeId = '1-11'),
    (x) => x.m.campaign.limitBranch(1),
    (x) => x.store.set('echo.collective.pledges', JSON.stringify([x.pledge])),
    (x) => x.store.set('echo.collective.pledges', '[{}]'),
    (x) => x.store.set('echo.bodyBearings', '["1-72"]'),
    (x) => (x.targets[0].guildId = '0-1'),
    (x) => (x.targets[0].occupied = true),
    (x) => (x.targets[1].observedAt -= 91000),
    (x) => (x.b.choice.plan.minOre = 6),
    (x) => (x.b.choice.plan.risk = 6),
    (x) => x.store.set('echo.bodyBearings', 'bad'),
    (x) => x.m.memories.push({ id: 'friendly', label: 'World · Ally', playerId: '1-71', planetId: '2-71' }),
  ]) {
    const x = setup(),
      f = x.sample()
    change(x)
    assert.equal(f.launch(), false, String(change))
    assert.equal(x.issued.length, 0)
  }
  const x = setup(),
    d = rehearsal(8),
    o = defaults(d),
    shown = x.signature(d, o, solve(d, o))
  assert.equal(
    x.launchPack(() => x.room, o, shown),
    false,
  )
  assert.equal(
    x.launchPack(() => x.room, x.sample().order, shown),
    false,
  )
  assert.equal(x.issued.length, 0)
})
test('two named approaches recheck, seize once, and only measured returns become evidence', async () => {
  const x = setup()
  assert.equal(x.sample().launch(), true)
  x.m.campaign.withdrawPack('unrelated-tag')
  await flush()
  assert.deepEqual(x.issued.map((v) => [v.id, v.kind, v.planetId]).sort(), [
    ['1-11', 'move', '2-72'],
    ['1-12', 'move', '2-71'],
  ])
  assert.equal(x.m.campaign.readPack('trial').active, true)
  assert.equal(x.m.campaign.readPack('other'), undefined)
  await x.advance(10000)
  assert.deepEqual(
    x.issued.slice(2).map((v) => v.kind),
    ['completeRaid', 'completeRaid'],
  )
  await x.advance(10000)
  assert.equal(x.issued.length, 4)
  assert.equal(x.held.size, 0)
  assert.equal(x.m.campaign.readPack('trial').active, false)
  for (const id of ['1-11', '1-12']) {
    const f = x.environment['./predation-history'].history(x.m.campaign.records, id)
    assert.equal(f.trips.length, 1)
    assert.equal(f.trips[0].result.ore, 2)
  }
})
test('a supply cap belongs to the group. A known single place fits one ship, a second warning cancels both', async () => {
  const one = setup()
  one.m.campaign.limitBranch(1)
  assert.equal(one.sample().pack.lines.length, 1)
  assert.ok(one.sample().launch())
  await flush()
  assert.equal(one.issued.length, 1)
  one.m.campaign.stopAll()
  const two = setup()
  two.m.campaign.limitBranch(2)
  assert.equal(two.sample().pack.lines.length, 2)
  assert.ok(two.sample().launch())
  await flush()
  assert.equal(two.issued.length, 2)
  two.m.campaign.stopAll()
  const changed = setup()
  changed.m.campaign.limitBranch(2)
  changed.behavior.hook = () => {
    changed.bodies[2].supplyCount++
  }
  assert.ok(changed.sample().launch())
  await flush()
  assert.deepEqual(changed.issued, [])
  assert.equal(changed.held.size, 0)
})
test('a frozen observation can only direct the original pair and never an unselected third partner', () => {
  for (const edit of [
    (x) => {
      x.bodies[2].fleetId = '9-267'
      x.bodies[2].structs[0].locationId = '9-267'
    },
    (x) => {
      x.bodies[1].planetId = x.bodies[1].fleetLocation = '2-374'
    },
    (x) => {
      x.bodies[0].substationId = '4-88'
    },
    (x) => {
      x.targets[0].ore++
    },
    (x) => {
      x.targets[0].observedAt--
    },
    (x) => {
      x.b.choice.plan.reserve++
    },
    (x) => {
      x.location.hash = '#war'
    },
  ]) {
    const x = setup(),
      old = x.sample()
    edit(x)
    assert.equal(old.launch(), false, String(edit))
    assert.equal(x.held.size, 0)
  }
})
test('a late interruption vetoes unsent orders, never substitutes, and releases the reserve', async () => {
  for (const alter of [
    (x) => x.store.set('echo.collective.pledges', JSON.stringify([x.pledge])),
    (x) => (x.bodies[0].visitor = '9-26'),
    (x) => (x.browser.hidden = true),
    (x) => (x.location.hash = '#elsewhere'),
    (x) => (x.room.token = 'new'),
    (x) => (x.bodies[2].visitor = '9-26'),
    (x) => (x.b.choice.plan.risk = 2),
    (x) => (x.b.choice.plan.reserve = 950),
    (x) => (x.b.self.purpose = 'sanctuary'),
    (x) => (x.b.choice.plan.minOre = 9),
    (x) => x.store.set('echo.collective.pledges', '[{}]'),
    (x) => x.pledge && x.store.set('echo.bodyBearings', '["1-72","1-71"]'),
    (x) => (x.m.conductor.active = true),
    (x) => x.m.campaign.withdrawPack('trial'),
  ]) {
    const x = setup()
    x.behavior.hook = () => alter(x)
    assert.ok(x.sample().launch())
    await flush()
    assert.equal(x.issued.length, 0, String(alter))
    assert.equal(x.held.size, 0, String(alter))
  }
})
test('a measured guarded return can close a named Pack route before the vote or at the send boundary', async () => {
  function share(x) {
    const { GuardedShelf } = x.environment['./ambush-returns']
    const { read, write } = x.environment['./model']
    const elsewhere = new GuardedShelf(read, write)
    for (const [i, t] of x.targets.entries()) {
      // One former rival has a new world. The other world has a new owner.
      const site = i ? { ...t, ownerId: '1-98' } : { ...t, planetId: '2-98' }
      assert.ok(
        elsewhere.keep('inert-pack', '1-13', site, {
          uncertain: false,
          sent: 1920 + i * 10,
          shots: 2,
          result: { outcome: 'withdrew', ore: 0, height: 1923 + i * 10 },
        }),
      )
    }
  }
  const early = setup()
  const shown = early.sample()
  assert.equal(shown.pack.lines.length, 2)
  share(early)
  assert.equal(shown.launch(), false)
  assert.equal(early.sample().pack.lines.length, 0)
  assert.deepEqual(early.issued, [])
  const late = setup()
  let prepared = false
  late.behavior.hook = () => {
    if (!prepared) share(late)
    prepared = true
  }
  assert.ok(late.sample().launch())
  await flush()
  assert.ok(prepared)
  assert.deepEqual(late.issued, [])
  assert.equal(late.held.size, 0)
  assert.deepEqual(late.m.campaign.lessons, [])
  const returning = setup()
  assert.ok(returning.sample().launch())
  await flush()
  assert.equal(returning.issued.length, 2)
  share(returning)
  assert.equal(returning.m.campaign.readGuarded().length, 2)
  returning.m.campaign.withdrawPack('trial')
  await returning.advance(10000)
  assert.deepEqual(
    returning.issued
      .slice(2)
      .map((o) => o.planetId)
      .sort(),
    ['2-11', '2-12'],
  )
  await returning.advance(10000)
  assert.equal(returning.held.size, 0)
})
test('one newly guarded line and a fresh incomplete home each hold the pair before departure', async () => {
  for (const fault of ['guard', 'home', 'reserve']) {
    const x = setup()
    if (fault === 'guard') x.strategy.recheckTarget = async (p, t) => ({ ...t, guarded: p.id === '1-12' })
    if (fault === 'home')
      x.environment['./network'].readPlayer = async (id) => ({
        ...x.m.state.bodies[id],
        inventoryVerified: id !== '1-12',
      })
    if (fault === 'reserve')
      x.environment['./network'].readPlayer = async (id) => ({
        ...x.m.state.bodies[id],
        capacity: id === '1-12' ? 150 : 1100,
      })
    assert.ok(x.sample().launch())
    await flush()
    assert.deepEqual(x.issued, [], fault)
    assert.equal(x.held.size, 0)
  }
})
for (const mode of ['close', 'pledge', 'unknown']) {
  test(mode + ' during flight never starts another attack', async () => {
    const x = setup()
    x.behavior.pending = mode === 'unknown'
    assert.ok(x.sample().launch())
    await flush()
    assert.equal(x.issued.length, 2)
    if (mode === 'close') {
      x.room.token = 'closed'
      x.m.campaign.withdrawPack('trial')
    } else if (mode === 'pledge') x.store.set('echo.collective.pledges', JSON.stringify([x.pledge]))
    await x.advance(10000)
    await x.advance(10000)
    await x.advance(100000)
    assert.ok(x.issued.every((o) => o.kind === 'move'))
    if (mode === 'unknown') {
      assert.equal(x.issued.length, 2)
      assert.ok(x.m.campaign.records.some((f) => f.disposition === 'unknown'))
    } else
      assert.deepEqual(
        x.issued
          .slice(2)
          .map((o) => o.planetId)
          .sort(),
        ['2-11', '2-12'],
      )
  })
}
test('hearing preserves bearing and captions, shared master, bounded peaks, mono, urgency and release', () => {
  const x = setup(),
    model = x.environment['./predation-echo']
  const b = rehearsal(128),
    o = { ...defaults(b), seats: 12 },
    plan = solve(b, o),
    first = solve(b, o, undefined, true)
  const phrases = model.ensemble(first, plan, 0, false)
  assert.match(phrases[2].text, /12 possible/)
  const { pulses } = phrases[2],
    mix = x.m.hearing.mix,
    sound = x.environment['./hearing'].sound
  const [l, r] = model.renderPack(pulses, mix)
  assert.ok(l.some((n, i) => n !== r[i]))
  assert.ok(l.every((v) => Number.isFinite(v) && Math.abs(v) < 0.59))
  const [a, both] = model.renderPack(pulses, { ...mix, mono: true })
  assert.deepEqual(a, both)
  let starts = 0,
    stops = 0,
    drops = 0
  Object.assign(sound, {
    outer: {},
    ctx: {
      state: 'running',
      createBuffer: () => ({ getChannelData: () => ({ set: () => {} }) }),
      createBufferSource: () => ({
        playbackRate: {},
        connect: () => {},
        disconnect: () => drops++,
        start: () => starts++,
        stop: () => stops++,
      }),
    },
  })
  x.m.hearing.active = true
  const cancel = model.breathe(x.m, pulses)
  cancel()
  cancel()
  assert.deepEqual([starts, stops, drops], [1, 1, 1])
  const said = []
  sound.readThought = (text) => {
    said.push(text)
    return () => said.push('released')
  }
  model.tell(x.m, phrases[0]).stop()
  assert.deepEqual(said, [])
  x.m.hearing.mix.voice = true
  const voice = model.tell(x.m, phrases[0])
  assert.equal(voice.spoken, true)
  voice.stop()
  assert.match(said[0], /Choosing one at a time/)
  assert.equal(said[1], 'released')
  x.m.hearing.caption = { priority: 80 }
  assert.equal(model.breathe(x.m, pulses), undefined)
  x.m.hearing.caption = undefined
  x.m.conductor.shift.active = true
  assert.equal(model.breathe(x.m, pulses), undefined)
})
