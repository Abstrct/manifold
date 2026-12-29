import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { hex } from '@scure/base'
import { garden } from './predation-visit-fixture.mjs'

const modules = {}
for (const name of [
  'collective',
  'last-ore',
  'strategy',
  'accord-orbit',
  'predation-visit-mark',
  'predation-visit-log',
  'predation-visit-sense',
  'predation-visit-transport',
  'predation-visit-watch',
]) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  modules[name] = compileFunction(outputText, [
    'exports',
    'require',
    'localStorage',
    'navigator',
    'location',
    'document',
    'Date',
    'setTimeout',
    'clearTimeout',
  ])
}
const settle = () => new Promise((r) => setImmediate(r))
async function pair() {
  let now = Date.now()
  const a = garden(() => now)
  function device(b) {
    const store = new Map(),
      locks = new Set(),
      timers = new Map()
    const loc = { hash: '#predation' },
      doc = { hidden: false }
    const local = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
    a.setup(local, b)
    const navigator = {
      locks: {
        async request(key, options, action) {
          assert.equal(options.ifAvailable, true)
          if (locks.has(key)) return action(null)
          locks.add(key)
          try {
            return await action({})
          } finally {
            locks.delete(key)
          }
        },
      },
    }
    const env = {
      react: {},
      '@scure/base': { hex },
      '@noble/curves/secp256k1': { secp256k1: { verify: a.verify } },
      '@noble/hashes/sha2': { sha256: (x) => x },
      './orders/protocol': {
        CHAIN: 'inert-pack',
        identify: (...args) => a.identify(...args),
        uint: BigInt,
        id: (s, n) => {
          assert.ok(s.startsWith(n + '-'))
          return s
        },
      },
      './orders/keys': a,
      './orders': {
        followUnresolved: async (id) => a.blocked?.(id),
        submitOrderFor: (...args) => a.submit(...args),
      },
      './accord-sensor': {
        publicGet: (...args) => a.get(...args),
        playerId: (v) => /^1-[1-9]\d*$/.test(v),
        guildId: (v) => /^0-[1-9]\d*$/.test(v),
        control: (v) => v?.wallet === 'guest' && v.permissions === '8388609',
      },
      './network': { readPlayer: (...args) => a.readPlayer(...args) },
      './model': { read: (k, d) => JSON.parse(local.getItem('echo.' + k) ?? JSON.stringify(d)) },
      './campaign': { canPatrol: (v) => v.permissions === '8388609' },
    }
    const api = {}
    for (const [name, load] of Object.entries(modules)) {
      const out = (env['./' + name] = {})
      load(
        out,
        (k) => {
          assert.ok(env[k], k)
          return env[k]
        },
        local,
        navigator,
        loc,
        doc,
        class extends Date {
          static now() {
            return now
          }
        },
        (f, ms) => {
          timers.set(f, now + ms)
          return f
        },
        (f) => timers.delete(f),
      )
      if (name.startsWith('predation-visit')) Object.assign(api, out)
    }
    const stop = new AbortController()
    const r = { signal: stop.signal, current: () => b, publish: () => {} }
    return {
      ...api,
      store,
      locks,
      loc,
      doc,
      stop,
      local,
      b,
      m: b.m,
      r,
      watch: () =>
        new api.VisitWatch(
          () => b,
          () => {},
        ),
      async tick(ms) {
        now += ms
        a.at()
        for (const [f, at] of timers)
          if (at <= now) {
            timers.delete(f)
            f()
          }
        await settle()
      },
    }
  }
  const h = device(a.hostMind),
    g = device(a.guestMind)
  const given = await h.invite(h.r, a.ids)
  const read = () => g.checkInvitation(g.r, given.mark.text)
  const go = async () => g.depart(g.r, await read())
  const lines = () => Promise.all([0, 1].map((i) => g.watchLine(given.mark.visit, i, g.r.signal)))
  return { a, h, g, given, read, go, lines }
}

test('two host approvals bind all five ships, dates and positions. A mark is inert outside its party', async () => {
  const { a, h, g, given, read } = await pair()
  const { visit, text } = given.mark
  assert.equal(a.approvals.length, 2)
  assert.equal(a.approvals[0].text.includes('MANIFOLD.PAIRED.VISIT.1|inert-pack|'), true)
  assert.equal(g.validVisit(visit), true)
  assert.ok(Object.isFrozen(g.parseInvitation(text).visit.seats[0]))
  for (const s of visit.seats)
    for (const k of ['guild', 'world', 'fleet', 'ship', 'id']) {
      const v = structuredClone(visit)
      v.seats[1][k] = v.seats[3][k]
      assert.equal(g.validVisit(v), false)
      assert.throws(() => g.parseInvitation(text.replace('"' + s[k] + '"', '"' + s[k] + '3"')))
    }
  for (const bad of [
    '',
    'Visit·{}',
    'Visit·[' + '3'.repeat(1500) + ']',
    text + '|',
    text.replace('Visit', 'Duel'),
    text.slice(0, -2) + 'ff',
    text.replace(String(visit.at), String(visit.at - 1000)),
  ])
    assert.throws(() => g.parseInvitation(bad))
  const checked = await read()
  assert.equal(checked.mark.text, text)
  assert.equal(g.trace(), undefined)
  assert.equal(h.trace().side, 'host')
  assert.equal(h.store.get(h.logKey).includes('Visit·'), false)
  await assert.rejects(g.depart(g.r, { ...checked, mark: { ...checked.mark } }))
  await assert.rejects(h.checkInvitation(h.r, text))
  assert.deepEqual(a.events, [])
  await g.tick(600000)
  assert.throws(() => g.parseInvitation(text))
  h.clear(h.trace())
  assert.equal(h.trace(), undefined)
})

test('a guest cannot mint a host mark for an absent hand or issue a second simultaneous invitation', async () => {
  const { a, g, h } = await pair()
  await assert.rejects(h.invite(h.r, a.ids))
  await assert.rejects(g.invite(g.r, a.ids))
  await assert.rejects(
    g.invite(
      g.r,
      a.ids.map(() => a.ids[1]),
    ),
  )
  await assert.rejects(g.invite(g.r, ['about:blank', ...a.ids]))
  assert.equal(a.approvals.length, 2)
  assert.deepEqual(a.attempts, [])
})

test('real paired protocol permits exactly two corresponding moves. Every later attempt stays closed', async () => {
  const { a, g, go, given } = await pair()
  const memory = await go()
  assert.deepEqual(
    a.events,
    [
      { id: '1-11', order: { kind: 'move', planetId: '2-21' } },
      { id: '1-12', order: { kind: 'move', planetId: '2-22' } },
    ].sort((p, q) => a.events.findIndex((v) => v.id === p.id) - a.events.findIndex((v) => v.id === q.id)),
  )
  assert.ok(memory.tracks.every((t) => t.motion === 'launched'))
  assert.equal(memory.together, 0)
  assert.ok(g.matches(memory))
  assert.equal(g.locks.size, 0)
  assert.ok(!/Visit·|fixture\.|approval|address/.test(g.store.get(g.logKey)))
  await assert.rejects(go())
  g.clear(memory)
  await assert.rejects(g.checkInvitation(g.r, given.mark.text))
  assert.equal(a.events.length, 2)
})

test('preflight checks every public and local hand. A guard with a home calling remains eligible', async () => {
  const invalid = [
    ({ g }) => (g.m.preview = true),
    ({ g }) => (g.b.linked = false),
    ({ g }) => (g.m.own = false),
    ({ g }) => (g.b.choice.drive = 'Silence'),
    ({ g }) => (g.b.self.purpose = 'kinship'),
    ({ g }) => (g.b.self.roles['1-12'] = 'explore'),
    ({ g }) => (g.m.campaign.safeguards.limit = 1),
    ({ g }) => (g.m.campaign.warRow = () => ({ hold: 'Other order' })),
    ({ g }) => (g.m.campaign.fleets.x = { enabled: true }),
    ({ g }) => (g.m.assembly.frames = [{ owner: { id: '1-11' } }]),
    ({ g }) => (g.m.campaign.war = { active: true }),
    ({ g }) => (g.m.afterTurn.active = {}),
    ({ g }) => (g.m.sortie.activeId = '1-12'),
    ({ g }) => (g.m.protection = () => undefined),
    ({ g }) => (g.m.tasks['1-12'] = {}),
    ({ g }) => (g.m.duties.plans['1-11'] = { enabled: true }),
    ({ g }) => (g.m.conductor.outstanding = () => true),
    ({ g }) => (g.m.campaign.lessons = [{ height: 1900, target: { ownerId: '1-21' } }]),
    ({ g }) => (g.m.campaign.readGuarded = () => [{ height: 1701, rival: '1-21', world: '2-91' }]),
    ({ g }) => (g.m.campaign.readGuarded = () => [{ height: 1701, rival: '1-91', world: '2-22' }]),
    ({ g }) => (g.m.campaign.records = [{ destination: '2-22', disposition: 'unknown' }]),
    ({ g }) => g.m.memories.push({ id: 'p', label: 'World · Ally', playerId: '1-22' }),
    ({ g }) => g.m.memories.push({ id: 'born.17', playerId: '1-21' }),
    ({ g }) => g.store.set('echo.bodyBearings', '["1-22"]'),
    ({ g }) => g.store.set('echo.active', '"public"'),
    ({ g }) => g.store.set('echo.collective.pledges', '[{}]'),
    ({ g }) => g.m.identities.push({ playerId: '1-99', guildId: '0-2' }),
    ({ g }) => (g.m.identities[1].permissions = '1'),
    ({ g }) => (g.m.state.bodyStatus['1-12'] = 'stale'),
    ({ g }) => (g.m.state.chainId = 'foreign'),
    ({ a }) => (a.identify = async () => null),
    ({ a }) => (a.hosts[1].structs[1].type = 19),
    ({ a }) => (a.guest[1].charge = 4),
  ]
  for (let i = 0; i < 5; i++) {
    for (const patch of [
      { powerVerified: false },
      { inventoryVerified: false },
      { fleetStatus: 'away' },
      { visitor: '9-32' },
      { capacity: 0 },
      { planetId: '2-30' },
      { fleetId: '9-99' },
      { guildId: '0-3' },
      ...(i < 4 ? [{ ore: 1 }, { shield: 40 }, { mine: { online: true } }, { refine: { online: true } }] : []),
    ])
      invalid.push(({ a }) => Object.assign(a.all[i], patch))
    for (const patch of [{ online: false }, { hp: 5 }, { id: '5-60' }])
      invalid.push(({ a }) => Object.assign(a.all[i].structs[0], patch))
  }
  for (const [n, change] of invalid.entries()) {
    const x = await pair()
    if (n === 6) x.g.m.campaign.belief = () => ({ available: 1 })
    change(x)
    await assert.rejects(x.go(), 'veto ' + n + ' ' + String(change))
    assert.deepEqual(x.a.events, [])
  }
  const x = await pair()
  x.g.m.campaign.readGuarded = () => [{ height: 1700, rival: '1-21', world: '2-21' }]
  assert.ok(await x.read(), 'a paired guest can inspect again at exactly 300 cycles')
  const duty = {
    id: 'p',
    playerId: '1-13',
    target: '1-97',
    guildId: '0-1',
    role: 'Watch the flank',
    watts: 0,
    createdAt: Date.now() - 2000,
    expiresAt: Date.now() + 60000,
    rehearsal: false,
  }
  x.g.store.set('echo.collective.pledges', JSON.stringify([duty]))
  assert.ok(await x.read())
  duty.playerId = '1-12'
  x.g.store.set('echo.collective.pledges', JSON.stringify([duty]))
  await assert.rejects(x.go())
})

test('each lock, failed preflight or lost appointment blocks both routes. No partial fallback', async () => {
  for (const k of [
    'echo.duty.1-12',
    'echo.fleet.9-11',
    'echo.fleet.9-13',
    'echo.world.2-21',
    'echo.world.2-22',
  ]) {
    const { g, a, go } = await pair()
    g.locks.add(k)
    await assert.rejects(go())
    assert.deepEqual([...g.locks], [k])
    assert.equal(g.trace(), undefined)
    assert.deepEqual(a.attempts, [])
  }
  const x = await pair()
  x.a.blocked = (id) => (id === '1-12' ? { status: 'pending' } : undefined)
  await x.go()
  assert.equal(x.a.events.length, 0)
  assert.equal(x.g.locks.size, 0)
  const y = await pair()
  const offer = await y.read()
  await y.g.tick(91000)
  await assert.rejects(y.g.depart(y.g.r, offer))
  y.g.local.setItem = () => {
    throw Error('Quota')
  }
  await assert.rejects(y.go())
  assert.deepEqual(y.a.attempts, [])
})

test('neither hand can cross before both final simulations. A late visitor, changed guard, purpose or guest closes the pair', async () => {
  for (const late of [
    ({ g }) => g.stop.abort(),
    ({ g }) => (g.loc.hash = '#other'),
    ({ g }) => (g.doc.hidden = true),
    ({ g }) => g.m.memories.push({ id: 'a', label: 'World · Ally', planetId: '2-22' }),
    ({ a }) => (a.hosts[0].visitor = '9-99'),
    ({ a }) => (a.hosts[1].ore = 1),
    ({ a }) => a.hosts[1].structs[0].hp--,
    ({ a }) => (a.hosts[0].mine.online = true),
    ({ a }) => (a.guest[2].fleetStatus = 'away'),
    ({ a }) => (a.guest[0].fleetId = '9-881'),
    ({ g }) => (g.b.choice.plan.reserve = 1100),
    ({ g }) => (g.m.tasks['1-12'] = {}),
    ({ g }) => (g.m.campaign.belief = () => ({ available: 1 })),
    ({ g }) => g.store.delete(g.logKey),
    ({ g }) => (g.b.self.purpose = 'wonder'),
    ({ g }) => (g.m.protection = () => undefined),
    ({ g }) => g.m.identities.pop(),
    ({ g }) => (g.m.identities[1].address = 'another'),
    ({ a }) => (a.identify = async () => null),
  ]) {
    const x = await pair()
    let resume
    x.a.wait = (i) => (i === 1 ? new Promise((y) => (resume = y)) : null)
    const call = x.go()
    await settle()
    assert.equal(x.a.attempts.length, 2)
    assert.equal(x.a.events.length, 0)
    late(x)
    resume()
    await call
    assert.deepEqual(x.a.events, [], String(late))
    assert.equal(x.g.locks.size, 0)
  }
})

test('a changed profile, branch, or active watch after public inspection can veto both final synchronous permits', async () => {
  for (const expire of [
    ({ g }) => (g.m.campaign.readGuarded = () => [{ height: 1950, rival: '1-22', world: '2-96' }]),
    ({ g }) => (g.m.conductor.active = true),
    ({ g }) => (g.m.identities[0].address = 'other'),
    ({ g }) => (g.b.self.roles['1-12'] = 'guard'),
    ({ g }) => (g.m.campaign.belief = () => ({ available: 1 })),
    ({ g }) => (g.doc.hidden = true),
    ({ g }) => g.store.set('echo.collective.pledges', '[]!'),
    ({ g }) => g.store.delete('echo.active'),
    ({ g }) => g.tick(35001),
  ]) {
    const x = await pair()
    x.a.late = () => expire(x)
    await x.go()
    assert.deepEqual(x.a.events, [], String(expire))
  }
})

test('overlap needs both guarded positions in one tight observation, including two exact arrival heights', async () => {
  const { a, g, go, lines } = await pair()
  const m = await go()
  a.move(0)
  const first = await lines()
  assert.deepEqual(g.observe(m, first), ['held', 'home'])
  assert.equal(m.together, 0)
  a.at(2010)
  a.move(1)
  const together = await lines()
  assert.deepEqual(g.observe(m, [first[0], together[1]]), ['held', 'held'])
  assert.equal(m.together, 0)
  const sample = structuredClone(together)
  sample[0].orbit.arrival = sample[0].orbit.height
  assert.deepEqual(g.observe(m, sample), ['changed', 'held'])
  assert.equal(m.together, 0)
  a.hosts[0].ore = 1
  assert.deepEqual(g.observe(m, await lines()), ['exposed', 'held'])
  assert.equal(m.together, 0)
  g.observe(m, together)
  assert.equal(m.together, 2011)
  g.save(m)
  assert.equal(g.trace().together, 2011)
  a.move(0, true)
  assert.deepEqual(g.observe(m, await lines()), ['home', 'held'])
  assert.deepEqual(
    m.tracks.map((t) => t.home),
    [2012, 0],
  )
  assert.equal(m.together, 2011)
  a.move(0)
  assert.deepEqual(g.observe(m, await lines()), ['changed', 'held'])
  assert.deepEqual(
    m.tracks.map((t) => t.arrival),
    [2001, 2011],
  )
})

test('each return is independently verified against the original front. It can only go home, even after loss of the other visitor', async () => {
  const { a, g, h, go, lines } = await pair()
  const m = await go()
  a.move(0)
  a.move(1)
  g.observe(m, await lines())
  g.save(m)
  await assert.rejects(h.recall(h.r, h.trace(), 0))
  await assert.rejects(g.recall(g.r, m, 2))
  a.arrivals.set(a.hosts[1].id, 2001)
  await assert.rejects(g.recall(g.r, m, 1))
  assert.equal(a.events.length, 2)
  g.m.identities.splice(1, 1)
  g.b.self.purpose = 'sanctuary'
  g.m.campaign.readGuarded = () => [{ height: 2000, rival: '1-21', world: '2-21' }]
  await g.recall(g.r, m, 0)
  assert.deepEqual(a.events[2].order.relief, {
    from: '2-21',
    host: '1-21',
    world: '2-21',
    fleet: '9-11',
    ship: '5-11',
    front: '9-11',
    arrival: 2001,
    expires: a.guest[0].observedAt + 16000,
  })
  assert.equal(a.events[2].order.planetId, '2-11')
  await assert.rejects(g.recall(g.r, m, 0))
  assert.equal(a.events.length, 3)
  assert.equal(g.locks.size, 0)
})

test('an uncertain return cannot be repeated on resume. An independently seen home is evidence', async () => {
  const { a, g, go, lines } = await pair()
  const m = await go()
  a.move(0)
  a.move(1)
  g.observe(m, await lines())
  g.save(m)
  a.result = () => ({ status: 'pending' })
  await g.recall(g.r, m, 0)
  assert.equal(g.trace().tracks[0].motion, 'returning')
  await assert.rejects(g.recall(g.r, g.trace(), 0))
  a.blocked = () => ({ status: 'pending' })
  await assert.rejects(g.recall(g.r, g.trace(), 1))
  a.blocked = undefined
  a.move(0, true)
  const resumed = g.trace()
  g.observe(resumed, await lines())
  g.save(resumed)
  assert.ok(g.trace().tracks[0].home)
  assert.equal(a.events.length, 3)
})

test('guest watch hears both visitors, then automatically attempts each homeward leg just once', async () => {
  const { a, g, given } = await pair()
  const w = g.watch()
  await w.inspect(given.mark.text)
  const call = w.send(w.view.proof)
  await settle()
  assert.equal(a.events.length, 2)
  a.move(0)
  a.move(1)
  await g.tick(8000)
  assert.equal(w.view.memory.together, 2002)
  assert.equal(g.trace().together, 2002)
  assert.equal(w.view.observing, true)
  await g.tick(51999)
  assert.equal(a.events.length, 2)
  await g.tick(1000)
  assert.equal(a.events.length, 4)
  await g.tick(9000)
  assert.equal(a.events.length, 4)
  a.move(0, true)
  a.move(1, true)
  await g.tick(8000)
  await call
  assert.ok(g.trace().tracks.every((t) => t.home > 0))
  assert.deepEqual(
    a.events
      .slice(2)
      .map((e) => e.order.planetId)
      .sort(),
    ['2-11', '2-12'],
  )
  assert.ok(g.safeToClose(g.b, w.view))
  await w.forget()
  assert.equal(g.trace(), undefined)
  assert.equal(g.locks.size, 0)
})

test('one world falls silent. A measured visitor can come home early. No substitution, no repeat', async () => {
  const { a, g, given } = await pair()
  const w = g.watch()
  await w.inspect(given.mark.text)
  a.result = (i) => ({ status: i === 0 ? 'confirmed' : 'pending', height: 2001 + i })
  const call = w.send(w.view.proof)
  await settle()
  a.move(0)
  await g.tick(8000)
  assert.equal(a.events.length, 3)
  assert.equal(a.events[2].order.planetId, '2-11')
  assert.equal(w.view.memory.together, 0)
  a.move(0, true)
  await g.tick(8000)
  w.pause()
  await call
  assert.equal(a.events.length, 3)
  assert.equal(g.locks.size, 0)
})

test('a changed host guard releases both visits. A silent host never strands the other line', async () => {
  for (const fault of ['gone', 'empty']) {
    const { a, g, given } = await pair()
    const w = g.watch()
    await w.inspect(given.mark.text)
    const call = w.send(w.view.proof)
    await settle()
    a.move(0)
    a.move(1)
    await g.tick(8000)
    if (fault === 'gone') {
      const read = a.get
      a.get = (path, ...args) => {
        if (path.endsWith('/2-21')) throw Error('Lost')
        return read(path, ...args)
      }
    } else a.hosts[0].structs[0].online = false
    await g.tick(8000)
    assert.deepEqual(
      a.events
        .slice(2)
        .map((e) => e.order.planetId)
        .sort(),
      fault === 'gone' ? ['2-12'] : ['2-11', '2-12'],
    )
    w.pause()
    await call
  }
})

test('reloading restores observations only. A return needs one fresh gesture per fleet', async () => {
  const { a, g, given } = await pair()
  const w = g.watch()
  await w.inspect(given.mark.text)
  const call = w.send(w.view.proof)
  await settle()
  a.move(0)
  a.move(1)
  await g.tick(9000)
  w.pause(false)
  await call
  const after = g.watch()
  assert.equal(after.view.proof, undefined)
  assert.equal(after.view.observing, undefined)
  assert.equal(after.view.memory.together, 2002)
  const watch = after.resume()
  await settle()
  await g.tick(70000)
  assert.equal(a.events.length, 2)
  assert.equal(after.view.until, undefined)
  after.call(0)
  after.call(0)
  await settle()
  assert.equal(a.events.length, 3)
  assert.equal(a.events[2].order.planetId, '2-11')
  a.move(0, true)
  await g.tick(9000)
  after.call(1)
  await settle()
  assert.equal(a.events.length, 4)
  a.move(1, true)
  await g.tick(9000)
  await watch
  assert.equal(g.locks.size, 0)
})

test('expired, corrupted and cross-profile receipts can never arm another visit', async () => {
  const { a, g, given, go } = await pair()
  await go()
  const raw = g.store.get(g.logKey)
  for (const bad of ['[]', 'null', '{', ' '.repeat(4500), raw.replace('"1-11"', '"1-12"')]) {
    g.store.set(g.logKey, bad)
    const w = g.watch()
    assert.ok(w.view.closed)
    await w.inspect(given.mark.text)
    assert.equal(w.view.proof, undefined)
  }
  g.store.set(g.logKey, raw)
  g.m.identities = []
  assert.ok(g.watch().view.closed)
  assert.equal(a.events.length, 2)
})

test('a departure without a matching measured cycle authorizes no automatic return. The other can return', async () => {
  for (const mismatch of [
    { status: 'confirmed', height: 2000 },
    { status: 'pending' },
    { status: 'confirmed' },
  ]) {
    const { a, g, given } = await pair()
    const w = g.watch()
    await w.inspect(given.mark.text)
    a.result = (i) => (i ? mismatch : { status: 'confirmed', height: 2001 })
    const visit = w.send(w.view.proof)
    await settle()
    a.move(0)
    a.move(1)
    await g.tick(8000)
    await g.tick(53000)
    assert.deepEqual(
      a.events.slice(2).map((e) => e.order.planetId),
      ['2-11'],
    )
    w.call(1)
    await settle()
    assert.deepEqual(
      a.events.slice(2).map((e) => e.order.planetId),
      ['2-11', '2-12'],
    )
    w.pause()
    await visit
  }
})
test('the witness and both worlds stay reserved throughout the watch. A frozen browser never catches up', async () => {
  const { a, g, given } = await pair()
  const w = g.watch()
  await w.inspect(given.mark.text)
  const visit = w.send(w.view.proof)
  await settle()
  for (const key of ['echo.duty.1-13', 'echo.fleet.9-13', 'echo.world.2-21', 'echo.world.2-22', g.pairLock])
    assert.ok(g.locks.has(key), key)
  a.move(0)
  a.move(1)
  await g.tick(8000)
  await g.tick(250000)
  await visit
  assert.equal(a.events.length, 2)
  assert.equal(g.locks.size, 0)
  assert.equal(w.view.observing, false)
  assert.equal(g.trace().together, 2002)
})
test('a prepared host can listen to both shores and never send, including during or after a visit', async () => {
  const { h, a } = await pair()
  await h.tick(601000)
  h.clear(h.trace())
  const watch = h.watch()
  const session = watch.offer(a.ids)
  await settle()
  assert.ok(h.locks.has('echo.fleet.9-21') && h.locks.has('echo.fleet.9-22'))
  assert.equal(watch.view.prepared.mark.visit.seats.length, 5)
  a.move(0)
  a.move(1)
  await h.tick(8000)
  assert.ok(h.trace().together)
  watch.call(0)
  watch.call(1)
  await h.tick(72000)
  a.move(0, true)
  a.move(1, true)
  await h.tick(9000)
  await session
  assert.ok(h.trace().tracks.every((t) => t.home > 0))
  assert.deepEqual(a.attempts, [])
  assert.equal(h.locks.size, 0)
  assert.throws(() => h.clear(h.trace()))
})
test('storage denied or a pause at rendezvous spends the attempt without movement or leftover locks', async () => {
  const { a, g, given } = await pair()
  const w = g.watch()
  await w.inspect(given.mark.text)
  let release
  a.wait = (i) => (i === 0 ? new Promise((r) => (release = r)) : null)
  const call = w.send(w.view.proof)
  await settle()
  assert.ok(g.trace())
  assert.equal(a.attempts.length, 2)
  w.pause()
  release()
  await call
  assert.equal(g.locks.size, 0)
  assert.equal(g.trace().side, 'guest')
  assert.deepEqual(a.events, [])
  assert.equal(w.view.observing, false)
  await assert.rejects(g.checkInvitation(g.r, given.mark.text))
})

test('the two voices use names when the world reports its own number', async () => {
  const { g } = await pair()
  assert.equal(g.visitName({ planetName: '2-137100', name: 'Tern' }), 'Tern')
  assert.equal(g.visitName({ planetName: 'Quiet Sea', name: 'Tern' }), 'Quiet Sea')
  assert.equal(g.visitName({ planetName: '2-137100', name: '1-16151' }), undefined)
  assert.equal(g.visitName(), undefined)
})
