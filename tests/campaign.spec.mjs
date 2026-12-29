import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'

// Run real scheduler code against deterministic observations. No account,
// signer, service code, or socket is present in this test bundle.
test('standing raid orders stay scoped to each opt-in fleet', async (t) => {
  const files = {
    'network.ts': 'export const readPlayer=(id)=>globalThis.scene.readPlayer(id)',
    'model.tsx':
      'export const read=(k,v)=>globalThis.scene.storage.get(k)??v; export const write=(k,v)=>globalThis.scene.storage.set(k,v)',
    'strategy.ts': `
      export const defaultRaidPolicy={risk:45,minOre:1,yieldBias:50}
      export const encounterCycles=300
      export const raidHold=p=>p.hold
      export const protectHome=(_p,_policy,obligations)=>obligations?.duty
      export const protectedWorld=(_p,t,c)=>c.memories.some(m=>m.label==='World · Ally'&&(m.planetId===t.planetId||m.playerId===t.ownerId))
      export const rankTargets=(p,list,c)=>list.map(t=>({...t,blocked:t.blocked || c.avoid.includes(t.planetId) || t.risk>c.policy.risk || c.lessons.some(l=>l.target.planetId===t.planetId)}))
      export const findTargets=(p,c)=>globalThis.scene.find(p,c)
      export const recheckTarget=(p,target,c)=>globalThis.scene.check(p,target,c)
      export const inspectRaid=(p,t,h,c)=>globalThis.scene.inspect(p,t,h,c)
    `,
  }
  const result = await build({
    configFile: false,
    logLevel: 'warn',
    plugins: [
      {
        name: 'test-fleet',
        enforce: 'pre',
        load(id) {
          return files[id.split('/').pop()]
        },
      },
    ],
    build: { lib: { entry: 'src/campaign.ts', formats: ['es'] }, write: false, copyPublicDir: false },
  })
  const bundle = [result].flat()[0].output.find((f) => f.isEntry)
  assert.match(bundle.code, /scene\.find/)
  assert.doesNotMatch(bundle.code, /structs\.network/)
  const { CampaignController } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundle.code).toString('base64')
  )

  const held = new Set(),
    timers = new Map()
  const locks = {
    async request(k, opts, f) {
      assert(opts.ifAvailable)
      if (held.has(k)) return f(null)
      held.add(k)
      try {
        return await f({})
      } finally {
        held.delete(k)
      }
    },
  }
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { value: { locks }, configurable: true })
  t.after(() => {
    Object.defineProperty(globalThis, 'navigator', old)
    delete globalThis.scene
  })
  let now = 100_000
  t.mock.method(Date, 'now', () => now)
  t.mock.method(globalThis, 'setTimeout', (f, ms) => {
    timers.set(f, now + ms)
    return f
  })
  t.mock.method(globalThis, 'clearTimeout', (f) => timers.delete(f))
  const flush = () => new Promise((r) => setImmediate(r))
  async function advance(ms = 10000) {
    now += ms
    for (const [wake, when] of timers)
      if (when <= now) {
        timers.delete(wake)
        wake()
      }
    await flush()
  }

  const one = '1-1',
    two = '1-2'
  const bodies = [1, 2].map((i) => ({
    id: '1-' + i,
    fleetId: '9-' + i,
    planetId: '2-' + i,
    fleetLocation: '2-' + i,
    fleetStatus: 'onStation',
    height: 100,
  }))
  const [a, b] = bodies
  const targets = [8, 9].map((i) => ({
    name: 'World ' + i,
    planetId: '2-' + i,
    ownerId: '1-' + i,
    reason: 'Exposed',
    risk: 30,
    ore: 20,
  }))
  const orders = [],
    memories = [],
    notices = []
  let scans = 0,
    status = 'confirmed'
  const mind = {
    bodies,
    identities: bodies.map((p) => ({ playerId: p.id, address: 'body.' + p.id })),
    state: { height: 101, bodies: { [one]: a, [two]: b }, bodyStatus: { [one]: 'live', [two]: 'live' } },
    memories,
    save: (e) => memories.push(e),
    refresh: () => {},
    notify: (message) => notices.push(message),
    tasks: {},
    assembly: { frames: [] },
  }
  function move(p, destination = p.planetId) {
    p.fleetLocation = destination
    p.fleetStatus = destination === p.planetId ? 'onStation' : 'away'
  }
  const planned = { [one]: ['wait', 'finish', 'won'], [two]: ['recall', 'withdrew'] }
  const scene = (globalThis.scene = {
    storage: new Map(),
    readPlayer: (id) => mind.state.bodies[id],
    find: () => {
      scans++
      return targets
    },
    check: (_p, target) => target,
    inspect: (p, target, since, c) => {
      assert.equal(since, 101)
      assert(!c.avoid.includes(target.planetId))
      return { action: planned[p.id].shift() || 'unknown', ore: p === a ? 10 : 0, reason: 'A report' }
    },
  })
  const execute = async (order, _name, id, signal, stillAuthorized) => {
    assert(!signal.aborted)
    assert(stillAuthorized())
    orders.push({ id, ...order })
    if (status === 'confirmed') move(mind.state.bodies[id], order.kind === 'move' ? order.planetId : undefined)
    return { status }
  }
  const create = () => new CampaignController(mind, execute, () => {})
  const c = create()
  const { scout, start, stop, configure } = c.view()
  configure(one, { minOre: 15 })
  scout(one)
  await flush()
  assert.equal(c.view().fleets[one].targets.length, 2)
  assert.equal(orders.length, 0)
  start(one)
  start(one)
  start(two)
  await flush()
  assert.equal(scans, 2)
  assert.equal(orders.length, 2)
  assert.equal(new Set(orders.map((o) => o.planetId)).size, 2)
  assert.equal(c.view().fleets[one].phase, 'raiding')
  await advance()
  assert.deepEqual(orders.at(-1), { id: two, kind: 'move', planetId: b.planetId })
  await advance()
  assert.deepEqual(orders.at(-1), {
    id: one,
    kind: 'completeRaid',
    planetId: orders.find((o) => o.id === one).planetId,
  })
  await advance()
  assert.deepEqual(
    c.view().lessons.map((l) => [l.playerId, l.outcome, l.ore]),
    [
      [one, 'won', 10],
      [two, 'withdrew', 0],
    ],
  )
  assert.equal(memories.length, 2)
  assert.equal(notices.length, 0, 'routine actions keep quiet')
  stop(one)
  stop(two)
  await flush()
  assert.equal(held.size, 0)
  assert.equal(timers.size, 0)

  // Reload recovers lessons and policy only. No orders on an away fleet.
  const restored = create()
  assert.equal(restored.view().lessons.length, 2)
  assert.equal(restored.view().policy(one).minOre, 15)
  assert.deepEqual(restored.view().fleets, {})
  move(a, '2-88')
  restored.view().start(one)
  await advance(100_000)
  assert.equal(orders.length, 4)
  assert.equal(restored.view().fleets[one].enabled, false)
  move(a)
  scene.storage.clear()

  // The mind can tighten a watch, never loosen standing limits. Archive
  // the real policy with every hold and clear temporary limits on release.
  const reflex = create()
  const guard = { tag: 'will', until: now + 60000, reserve: 0, risk: 12, minOre: 26 }
  for (const patch of [
    { minOre: 0 },
    { risk: NaN },
    { risk: 101 },
    { minOre: 1.1 },
    { permits: false },
    { permits: () => false },
  ]) {
    reflex.view().start(one, { ...guard, ...patch })
    assert.equal(reflex.view().fleets[one], undefined)
  }
  reflex.view().start(one, guard)
  await flush()
  assert.equal(orders.length, 4)
  assert.equal(reflex.view().records[0].policy.risk, 12)
  assert.equal(reflex.view().records[0].policy.minOre, 26)
  reflex.view().stopTagged(one, guard.tag)
  await flush()
  reflex.view().configure(one, { risk: 7, minOre: 49 })
  reflex.view().start(one, guard)
  await flush()
  assert.equal(reflex.view().records[0].policy.risk, 7)
  assert.equal(reflex.view().records[0].policy.minOre, 49)
  reflex.view().stop(one)
  assert.equal(reflex.view().policy(one).risk, 7)
  reflex.close()
  await flush()
  scene.storage.clear()

  // Stale preflight results, stop, logout and disposal cannot resume a send.
  for (const exit of ['stop', 'logout', 'close', 'expired', 'changePolicy']) {
    const pilot = create()
    let finish
    let permit = true
    scene.check = (_, target) => new Promise((r) => (finish = () => r(target)))
    pilot
      .view()
      .start(
        one,
        exit === 'expired' ? { tag: 'will', until: now + 60000, reserve: 0, permits: () => permit } : undefined,
      )
    await flush()
    if (exit === 'expired') permit = false
    else if (exit === 'logout') pilot.sync({ ...mind, identities: [] }, execute)
    else if (exit === 'close') pilot.close()
    else if (exit === 'changePolicy') pilot.view().configure(one, { risk: 0 })
    else pilot.view().stop(one)
    finish()
    await flush()
    assert.equal(orders.length, 4, exit)
    pilot.close()
    await flush()
    assert.equal(held.size, 0)
  }

  scene.storage.clear()
  scene.check = (_, target) => target
  // Advancing the wall clock without delivering a timer must still
  // invalidate an outbound order already inside the activity runner.
  for (const reason of ['watch', 'clock', 'ally', 'storage', 'lost']) {
    const gate = Promise.withResolvers()
    let permit,
      signal,
      allowed = true
    const pilot = new CampaignController(
      {
        ...mind,
        protection: () =>
          allowed || reason === 'watch'
            ? memories
            : reason === 'lost'
              ? undefined
              : [{ label: 'World · Ally', ...(reason === 'ally' ? { planetId: '2-8' } : { playerId: '1-8' }) }],
        notify() {},
      },
      async (_order, _name, _id, abort, stillAuthorized) => {
        permit = stillAuthorized
        signal = abort
        await gate.promise
        return { status: 'rejected' }
      },
      () => {},
    )
    pilot
      .view()
      .start(one, { tag: 'watch', until: now + 60000, reserve: 0, permits: () => reason !== 'watch' || allowed })
    await flush()
    assert.equal(permit(), true)
    if (reason === 'clock') now += 60000
    else allowed = false
    assert.equal(signal.aborted, false)
    assert.equal(permit(), false)
    gate.resolve()
    await flush()
    pilot.close()
    await flush()
    scene.storage.clear()
  }
  for (const step of ['finish', 'recall']) {
    let permitted
    const gate = Promise.withResolvers()
    let ally = false
    planned[one] = [step]
    const pilot = new CampaignController(
      { ...mind, protection: () => (ally ? [{ label: 'World · Ally', planetId: '2-8' }] : []), notify() {} },
      async (order, _name, _id, _abort, stillAuthorized) => {
        if (order.kind === 'move' && order.planetId !== a.planetId) {
          move(a, order.planetId)
          return { status: 'confirmed', height: 101 }
        }
        permitted = stillAuthorized
        await gate.promise
        return { status: 'busy' }
      },
      () => {},
    )
    pilot.view().start(one)
    await flush()
    await advance()
    assert.equal(permitted(), true)
    ally = true
    assert.equal(permitted(), step === 'recall')
    gate.resolve()
    await flush()
    assert.equal(pilot.view().records[0].disposition, 'unknown')
    pilot.close()
    await flush()
    scene.storage.clear()
    move(a)
  }
  for (const failure of ['rejected', 'pending', 'busy', 'unknown']) {
    const pilot = create()
    status = failure === 'unknown' ? 'confirmed' : failure
    const before = orders.length
    pilot.view().start(one)
    await flush()
    for (let i = 0; i < 4; i++) await advance()
    await advance(100_000)
    assert.equal(orders.length, before + 1, failure)
    assert.equal(notices.length, 1, 'unresolved failure should surface once')
    notices.length = 0
    assert.equal(pilot.view().fleets[one].enabled, false)
    assert.equal(pilot.view().records[0].disposition, failure === 'busy' ? 'hold' : 'unknown')
    assert.equal(pilot.view().lessons.length, 0)
    assert.equal(held.size, 0)
  }
  move(a)
  // An interrupted patrol outlives a full page of newer observations.
  // Recovery requires a matching destination, a verified departure and
  // a later return. It never calls the executor or learns a result twice.
  const priorRecord = scene.storage.get('raidRecords')[0]
  const unconfirmed = {
    ...priorRecord,
    time: priorRecord.time - 5000,
    id: 'unconfirmed',
    disposition: 'unknown',
    departureHeight: undefined,
  }
  const gaps = Array.from({ length: 55 }, (_, i) => ({ ...priorRecord, id: 'hold.' + i, disposition: 'hold' }))
  const departure = { ...priorRecord, id: 'opening', disposition: 'departed', height: 100, departureHeight: 101 }
  scene.storage.set('raidRecords', [...gaps, unconfirmed, departure])
  const savedCheck = scene.inspect
  scene.inspect = (_p, target, since) => {
    assert.equal(target.planetId, departure.destination)
    assert.equal(since, 100)
    return { action: 'won', height: 106, ore: 2, reason: 'Returned' }
  }
  const waiting = create()
  const beforeRecheck = orders.length
  assert.equal(waiting.view().records.length, 50)
  assert.equal(waiting.view().records.at(-1).disposition, 'unknown')
  a.observedAt = now
  assert.equal(await waiting.view().listenReturn(unconfirmed.id), false)
  assert.equal(await waiting.view().listenReturn(departure.id), false)
  a.height = 108
  assert.deepEqual(
    await Promise.all([waiting.view().listenReturn(departure.id), waiting.view().listenReturn(departure.id)]),
    [true, false],
  )
  assert.equal(waiting.view().lessons.length, 1)
  assert.equal(waiting.view().lessons[0].ore, 2)
  assert.equal(await waiting.view().listenReturn(departure.id), false)
  assert.equal(orders.length, beforeRecheck)
  waiting.close()
  scene.inspect = savedCheck
  a.height = 100
  delete a.observedAt
  scene.storage.clear()
  const cautious = create()
  cautious.view().configure(one, { risk: 0 })
  const before = scans
  cautious.view().start(one)
  await flush()
  await advance(60_000)
  assert.equal(cautious.view().fleets[one].phase, 'holding')
  assert.equal(scans, before + 1)
  cautious.close()
  await flush()
  assert.equal(held.size, 0)
  assert.equal(timers.size, 0)
})
