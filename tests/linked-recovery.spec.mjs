// The real reconnect, presence, activity and outstanding-order paths with
// in-memory guests, timers, transport and locks. No profile or network.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const code = new Map()
function load(name, imports, globals) {
  if (!code.has(name))
    code.set(
      name,
      ts.transpileModule(readFileSync(new URL('../src/' + name, import.meta.url), 'utf8'), {
        fileName: name,
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
        },
      }).outputText,
    )
  const exports = {}
  compileFunction(code.get(name), ['exports', 'require', ...Object.keys(globals)])(
    exports,
    (id) => {
      assert.ok(Object.hasOwn(imports, id), 'Unexpected import ' + id)
      return imports[id]
    },
    ...Object.values(globals),
  )
  return exports
}
const settle = () => new Promise((resolve) => setImmediate(resolve))
const key = (address) => 'structs.echo.pending.' + address
const person = (n) => ({ playerId: '1-' + n, address: 'private-' + n, guildId: '0-1' })
const hash = 'A'.repeat(64)
const confirmed = { hash, status: 'confirmed', height: 333, message: 'Confirmed' }
function fixture(count = 1) {
  const source = {
    saved: Array.from({ length: count }, (_, i) => person(i + 1)),
    absent: new Set(),
    lookups: [],
    attempts: 0,
    polls: 0,
    locks: [],
    records: new Map(),
    memories: [],
    lock: true,
    check: () => confirmed,
  }
  let cursor = 0,
    mind
  const hooks = []
  const hook = (init) => (hooks[cursor++] ??= init())
  const effect = (fn, deps) => {
    const cell = hook(() => ({}))
    if (cell.deps && deps?.every((v, i) => cell.deps[i] === v)) return
    cell.cleanup?.()
    cell.cleanup = fn()
    cell.deps = deps
  }
  const react = {
    useRef: (current) => hook(() => ({ current })),
    useState: (v) => {
      const cell = hook(() => ({ value: typeof v === 'function' ? v() : v }))
      return [cell.value, (next) => (cell.value = typeof next === 'function' ? next(cell.value) : next)]
    },
    useCallback: (fn) => fn,
    useEffect: effect,
    useLayoutEffect: effect,
  }
  const globals = {
    localStorage: {
      getItem: (k) => source.records.get(k) ?? null,
      removeItem: (k) => {
        assert.equal(source.locks.at(-1), k.replace('.pending.', '.control.'))
        source.records.delete(k)
      },
    },
    navigator: {
      locks: {
        request: async (name, opts, fn) => {
          assert.equal(opts.ifAvailable, true)
          source.locks.push(name)
          return fn(source.lock ? {} : null)
        },
      },
    },
    setTimeout: (f) => queueMicrotask(f),
    location: { hash: '#dream' },
    history: { replaceState() {} },
    window: { addEventListener() {}, removeEventListener() {} },
  }
  const imports = {
    react,
    './orders/keys': {
      listGuests: async () => structuredClone(source.saved),
      loadGuest: async () => ({}),
    },
    './orders/protocol': {
      identify: async (_, address) => {
        source.lookups.push(address)
        if (source.absent.has(address)) throw Error('unreachable')
        return source.saved.find((p) => p.address === address)
      },
    },
    './orders/guild': { guildSession: () => ({ close() {} }) },
    './orders/errors': { orderError: () => 'Stopped' },
    './orders/tx': {
      async submit({ address }) {
        source.attempts++
        if (source.throw) throw Error('uncertain')
        source.records.set(key(address), JSON.stringify({ hash }))
        return { hash, status: 'pending', message: 'Checking' }
      },
      async checkOrder(reference) {
        assert.equal(reference, hash)
        source.polls++
        return source.check()
      },
    },
  }
  const orders = (imports['./orders'] = load('orders.ts', imports, globals))
  const jsx = (type, props) => ({ type, props })
  const nothing = () => {}
  const { usePresence, SavedHands } = load(
    'presence.tsx',
    {
      ...imports,
      'react/jsx-runtime': { jsx, jsxs: jsx },
      'lucide-react': {},
      './network': {
        initialState: { player: { id: '1-1' }, bodies: {}, bodyStatus: {} },
        startNetwork: () => ({ watchBodies() {}, watchUntil() {}, stop() {} }),
      },
      './perception': { reserveSlots: nothing },
      './model': {
        becomingRooms: [],
        innerRooms: [],
        isBecoming: () => false,
        isInnerRoom: () => false,
        read: (k, d) => (k === 'active' ? 'linked' : d),
        write: nothing,
        useMind: () => mind,
      },
      './assembly': { useAssembly: () => ({ frames: [], clear() {} }) },
      './echoes.json': [],
      './chorus.json': [],
    },
    globals,
  )
  function render() {
    cursor = 0
    const { mind: base, roster } = usePresence(nothing, nothing)
    mind = {
      ...base,
      conductor: { active: !!source.active },
      duties: { plans: {} },
      campaign: { fleets: {}, records: [] },
      chronicle: { records: [] },
      memories: source.memories,
      sortie: {},
      tasks: source.busy ? { hand: {} } : {},
    }
    const view = SavedHands({ roster })
    const retry = view?.props.children?.find?.((c) => c?.props['data-retry-saved'])
    return { mind, view, retry: retry?.props, count: view?.props['data-saved-hands'] }
  }
  async function activities() {
    const [identity] = await orders.reconnectBodies()
    const player = {
      id: identity.playerId,
      planetId: '2-1',
      structs: [{ id: '5-8', type: 14, built: true, locationId: '2-1' }],
    }
    return load('activities.ts', imports, globals).useActivities({
      identity,
      state: { player, bodies: { '1-1': player }, bodyStatus: { '1-1': 'live' }, height: 331 },
      assembly: { frames: [] },
      save: (e) => source.memories.unshift(e),
      refresh: nothing,
      notify: nothing,
    })
  }
  return { source, render, orders, activities, globals, imports }
}

test('a missed first hand stays visible and only the missing identity is retried, in original order', async () => {
  const { source, render } = fixture(34)
  source.saved.push({ playerId: '', address: 'unfinished' })
  source.absent.add('private-1')
  assert.equal(render().count, undefined)
  await settle()
  const partial = render()
  assert.equal(partial.mind.identities.length, 33)
  assert.equal(partial.mind.identities[0].playerId, '1-2')
  assert.equal(partial.count, undefined)
  assert.equal(partial.retry.disabled, false)
  source.busy = true
  assert.equal(render().retry.disabled, true)
  partial.retry.onClick()
  await settle()
  assert.equal(source.lookups.length, 34)
  source.busy = false
  source.absent.clear()
  render().retry.onClick()
  assert.equal(render().retry.disabled, true)
  await settle()
  const restored = render()
  assert.equal(restored.count, 34)
  assert.deepEqual(restored.mind.identities, source.saved.slice(0, 34))
  assert.deepEqual(source.lookups.slice(34), ['private-1'])
  assert.doesNotMatch(JSON.stringify(restored.view), /private-|1-34/)
  assert.equal(source.attempts, 0)
})

test('missing every hand permits retry and a replacement or reorder cannot silently change the watch', async () => {
  for (const change of ['none', 'replace', 'reorder', 'disconnect', 'start']) {
    const { source, render } = fixture(2)
    source.absent = new Set(source.saved.map((p) => p.address))
    render()
    await settle()
    source.absent.clear()
    const before = render()
    if (change === 'replace') source.saved[0] = person(3)
    if (change === 'reorder') source.saved.reverse()
    before.retry.onClick()
    if (change === 'disconnect') before.mind.engage(null)
    if (change === 'start') {
      source.active = true
      render()
    }
    await settle()
    const after = render()
    assert.equal(after.count, change === 'none' ? 2 : undefined, change)
    assert.equal(after.mind.identities.length, change === 'none' ? 2 : 0, change)
    assert.equal(source.attempts, 0)
  }
})

test('late activation settles exactly its own journal under the body lock and opens the production gate', async () => {
  const { source, activities, imports, globals } = fixture(2)
  const duty = await activities()
  source.records.set(key('private-2'), JSON.stringify({ hash }))
  source.check = () => (source.polls < 3 ? { status: 'pending', hash } : confirmed)
  const result = await duty.produce(
    { kind: 'activate', structId: '5-8' },
    'Book my rig',
    '1-1',
    new AbortController().signal,
    () => true,
  )
  assert.equal(result.status, 'confirmed')
  assert.equal(source.attempts, 1)
  assert.equal(source.polls, 3)
  assert.deepEqual(source.locks, ['structs.echo.control.private-1', 'structs.echo.control.private-1'])
  assert.equal(source.memories[0].label, 'Order · Complete')
  const { outstanding } = load(
    'conductor.ts',
    {
      ...imports,
      './shifts': {},
      './conductor-build': {},
      './energy': {},
      './energy-path': {},
      './campaign': {},
      './strategy': {},
      './collective': {},
      './instinct-watch': {},
    },
    globals,
  )
  const mind = {
    chronicle: { records: [] },
    memories: source.memories,
    duties: { plans: {} },
    campaign: { records: [] },
  }
  assert.equal(outstanding(mind, { id: '1-1', address: 'private-1' }), false)
  assert.equal(outstanding(mind, { id: '1-2', address: 'private-2' }), true)
})

test('late receipts cannot clear newer, ambiguous, malformed, locked or disconnected records', async () => {
  for (const reason of ['newer', 'ambiguous', 'malformed', 'locked', 'disconnect', 'mismatch']) {
    const { source, orders } = fixture()
    await orders.reconnectBodies()
    const journal = key('private-1')
    source.records.set(journal, JSON.stringify({ hash }))
    source.check = () => {
      if (reason === 'newer') source.records.set(journal, JSON.stringify({ hash: 'B'.repeat(64) }))
      if (reason === 'malformed') source.records.set(journal, '{')
      if (reason === 'locked') source.lock = false
      if (reason === 'disconnect') orders.disconnectWallet()
      if (reason === 'mismatch') return { ...confirmed, hash: 'B'.repeat(64) }
      return reason === 'ambiguous' ? { hash, status: 'pending' } : confirmed
    }
    if (reason === 'mismatch') await assert.rejects(orders.checkOrderFor('1-1', hash), /changed/)
    else await orders.checkOrderFor('1-1', hash)
    assert.equal(source.records.has(journal), true, reason)
    assert.equal(source.attempts, 0)
  }
})

test('only a matching refusal proves a refused departure and a missing receipt never sends twice', async () => {
  for (const status of ['pending', 'rejected', 'error']) {
    const { source, activities } = fixture()
    const runner = await activities()
    source.throw = status === 'error'
    source.check = () => ({ hash, status })
    const result = await runner.execute(
      { kind: 'move', planetId: '2-9' },
      'Depart',
      '1-1',
      new AbortController().signal,
      () => true,
    )
    assert.equal(result.refused, status === 'rejected' ? true : undefined, status)
    assert.equal(source.attempts, 1)
    assert.equal(source.records.has(key('private-1')), status === 'pending')
    if (status === 'pending') assert.equal(source.polls, 5)
  }
})
