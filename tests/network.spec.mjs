// No network or browser involved. Vite handles the TS and embedded JSON on
// every supported Node version, replacing just the dynamically imported socket.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'

test('all bodies share one clock and stream, with independent profiles and lifetimes', async (t) => {
  const result = await build({
    configFile: false,
    logLevel: 'warn',
    plugins: [
      {
        name: 'offline-stream',
        enforce: 'pre',
        resolveId(id) {
          if (id === '@nats-io/nats-core') return '\0mock-stream'
        },
        load(id) {
          if (id === '\0mock-stream') return 'export const wsconnect = globalThis.mockConnect'
        },
      },
    ],
    build: {
      lib: { entry: 'src/network.ts', formats: ['es'] },
      write: false,
      copyPublicDir: false,
      rolldownOptions: { output: { codeSplitting: false } },
    },
  })
  const chunk = [result].flat()[0].output.find((file) => file.isEntry)
  assert.match(chunk.code, /mockConnect/)
  const subscriptions = new Map()
  const events = new EventTarget()
  let sockets = 0,
    close
  const closed = new Promise((resolve) => (close = resolve))
  globalThis.mockConnect = async () => {
    sockets++
    return {
      subscribe(subject, { callback }) {
        assert(!subscriptions.has(subject), subject)
        subscriptions.set(subject, callback)
        return {
          unsubscribe() {
            subscriptions.delete(subject)
          },
        }
      },
      closed: () => closed,
      close: () => {
        subscriptions.clear()
        close()
      },
    }
  }
  globalThis.addEventListener = events.addEventListener.bind(events)
  globalThis.removeEventListener = events.removeEventListener.bind(events)
  t.after(() => {
    delete globalThis.addEventListener
    delete globalThis.removeEventListener
    delete globalThis.mockConnect
  })

  const { startNetwork, readPlayer, visitorSpace } = await import(
    'data:text/javascript;base64,' + Buffer.from(chunk.code).toString('base64')
  )
  await t.test('a visitor place is free only with a consistent queue and its extra capacity', () => {
    const row = {
      status: 'active',
      locationListStart: '9-12',
      locationListLast: '9-12',
      locationListCount: '1',
      locationListExtra: '0',
    }
    assert.deepEqual(visitorSpace(row), { count: 1, capacity: 1, front: '9-12' })
    assert.deepEqual(visitorSpace({ ...row, locationListExtra: 2 }), { count: 1, capacity: 3, front: '9-12' })
    assert.deepEqual(
      visitorSpace({ ...row, locationListStart: '', locationListLast: '', locationListCount: 0 }),
      { count: 0, capacity: 1, front: '' },
    )
    assert.deepEqual(
      visitorSpace({ ...row, locationListLast: '9-15', locationListCount: 2, locationListExtra: 1 }),
      { count: 2, capacity: 2, front: '9-12' },
    )
    for (const bad of [
      { locationListCount: 0 },
      { locationListCount: '2' },
      { locationListCount: '' },
      { locationListExtra: undefined },
      { locationListExtra: -1 },
      { locationListExtra: '0.5' },
      { locationListExtra: Number.MAX_SAFE_INTEGER },
      { locationListLast: '9-4' },
      { locationListStart: '1-9' },
      { status: 'retired' },
    ])
      assert.equal(visitorSpace({ ...row, ...bad }), undefined)
  })
  const unavailable = new Set(['1-3'])
  let tick,
    now = Date.now(),
    height = 500,
    loading = 0,
    max = 0,
    blocked
  const calls = [],
    data = {}
  const flush = () => new Promise((resolve) => setImmediate(resolve))
  const send = (subject, data) => subscriptions.get(subject)(null, { subject, json: () => data })
  const block = () => send('consensus', { height: ++height, updated_at: new Date(now).toISOString() })
  const activity = (id, seq) =>
    send('structs.planet.*.*', {
      player_id: '1-' + id,
      planet_id: '2-' + id,
      category: 'fleet_arrive',
      detail: { fleet_id: '9-1' },
      seq,
      block_height: height,
      time: new Date(now).toISOString(),
    })
  t.mock.method(globalThis, 'setInterval', (f) => {
    tick = f
    return 0
  })
  t.mock.method(Date, 'now', () => now)
  t.mock.method(globalThis, 'fetch', async (url) => {
    const path = new URL(url).pathname,
      id = path.split('/').at(-1)
    const ok = (json) => ({ ok: true, json: async () => json })
    if (path.startsWith('/structs/player/')) {
      calls.push(id)
      loading++
      max = Math.max(max, loading)
      if (data[id]?.block) await new Promise((r) => (blocked = r))
      else await Promise.resolve()
      loading--
      if (unavailable.has(id)) throw Error()
      return ok({
        Player: { id, name: id, guildId: '0-1', planetId: '', fleetId: '' },
        gridAttributes: { lastAction: 10, ...data[id] },
        playerInventory: {},
      })
    }
    if (path.includes('production')) return ok({ window: { height }, mine: {}, refine: {} })
    if (path.includes('latest')) return ok({ block: { header: { height, time: new Date(now).toISOString() } } })
    if (path.includes('directory')) return ok({ success: true, data: [] })
    throw Error(path)
  })
  let state
  const net = startNetwork((s) => (state = s), '1-7')
  t.after(() => net.stop())
  net.watchBodies(['1-1', '1-2', '1-2', '1-3', '1-4'])
  assert.deepEqual(state.bodies, {})
  assert(Object.values(state.bodyStatus).every((v) => v === 'connecting'))
  await flush()
  assert.equal(sockets, 1)
  assert.equal(max, 2)
  assert.equal(subscriptions.size, 14)
  assert.deepEqual(calls, ['1-1', '1-2', '1-3', '1-4'])
  assert.deepEqual(state.bodyStatus, { '1-1': 'live', '1-2': 'live', '1-3': 'offline', '1-4': 'live' })
  assert.equal(state.player, state.bodies['1-1'])
  assert.equal(state.events.length, 12)
  assert.equal(new Set(state.events.map((e) => e.id)).size, 12)
  net.watchBodies(['1-1', '1-2', '1-3', '1-4'])
  assert.equal(calls.length, 4)
  block()
  assert.equal(state.bodies['1-2'].charge, 491)
  send('structs.grid.player.1-2', { object_id: '1-2', category: 'lastAction', value_p: 500 })
  assert.equal(state.bodies['1-2'].charge, 1)
  assert.equal(state.bodies['1-1'].charge, 491)

  // A local battle coalesces into one read, surviving a burst of foreign events.
  for (let i = 0; i < 80; i++) activity(2, i)
  for (let i = 0; i < 160; i++) activity(50, i)
  assert.equal(state.events.filter((e) => e.playerId === '1-2').length, 4)
  assert.equal(state.events.filter((e) => e.playerId === '1-4').length, 4)
  assert.equal(state.events.length, 92)
  now += 8500
  data['1-2'] = { load: 40100, ore: 12 }
  block()
  tick()
  await flush()
  assert.deepEqual(calls.slice(4), ['1-2'])
  assert.equal(state.bodies['1-2'].load, 40.1)
  assert.equal(state.bodies['1-2'].ore, 12)
  assert.equal(state.events[0].playerId, '1-2')
  assert.equal(state.events[0].label, 'Ore reserves')
  assert.equal(state.bodies['1-2'].charge, 2)
  unavailable.delete('1-3')
  net.refresh('1-3')
  await flush()
  assert.equal(state.bodyStatus['1-3'], 'live')
  assert.deepEqual(calls.slice(5), ['1-3'])
  unavailable.add('1-2')
  now += 2000
  net.refresh('1-2')
  await flush()
  assert.equal(state.bodyStatus['1-2'], 'stale')
  assert.equal(state.status, 'live')
  await assert.rejects(() => net.focus('1-2'))
  assert.equal(state.player.id, '1-1')
  unavailable.delete('1-2')

  now += 4000
  events.dispatchEvent(new Event('offline'))
  assert(Object.values(state.bodyStatus).every((s) => s === 'stale'))
  assert.equal(state.status, 'stale')
  block()
  assert.equal(state.height, height - 1)
  events.dispatchEvent(new Event('online'))
  await flush()
  assert(Object.values(state.bodyStatus).every((s) => s === 'live'))
  assert.equal(state.height, height)

  // Detaching while one fetch is pending restores the public observer
  // and prevents the late result from resurrecting any removed body.
  now += 4000
  data['1-2'].block = true
  net.refresh('1-2')
  await flush()
  net.watchBodies([])
  assert.equal(subscriptions.size, 5)
  assert.deepEqual(state.bodies, {})
  assert.deepEqual(state.bodyStatus, {})
  assert(!state.events.some((e) => e.id.startsWith('scan.1-2.')))
  blocked()
  await flush()
  assert.deepEqual(state.bodies, {})
  assert.equal(state.player.id, '1-7')
  data['1-2'].block = false
  net.watchBodies(['1-1', '1-2'])
  await flush()
  assert.deepEqual(state.bodyStatus, { '1-1': 'live', '1-2': 'live' })
  assert.equal(subscriptions.size, 8)
  await net.focus('1-9')
  assert.equal(state.player.id, '1-9')
  assert.equal(subscriptions.size, 11)
  assert.equal(sockets, 1)
  assert.equal(max, 2)
  now += 25_000
  tick()
  assert.equal(state.status, 'stale')
  assert(Object.values(state.bodyStatus).every((s) => s === 'stale'))
  await flush()
  assert.equal(state.status, 'stale')
  net.stop()
  const last = state
  tick()
  await flush()
  assert.equal(state, last)
  assert.equal(subscriptions.size, 0)
  await t.test(
    'combat requires an explicit, whole ore balance while ordinary observation remains available',
    async () => {
      const strict = () => readPlayer('1-10', { requireKnownOre: true })
      assert.equal((await readPlayer('1-10')).ore, 0)
      await assert.rejects(strict(), /verify the ore store/)
      for (const ore of ['', '0.0', null, false, [], [0], '00', 'NaN', '-1', '1e2', '9007199254740992', 0.5]) {
        data['1-10'] = { ore }
        await assert.rejects(strict(), /verify the ore store/)
      }
      for (const ore of [0, '0', 1, '23']) {
        data['1-10'] = { ore }
        const prior = calls.length
        assert.equal((await strict()).ore, Number(ore))
        assert.equal(calls.length, prior + 1)
      }
    },
  )
})
