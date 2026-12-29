// No accounts, workers or live requests. Two clients share a fake origin,
// storage and Web Locks, with a chance to intervene during any awaited read.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function fixture() {
  const storage = new Map()
  const calls = [],
    sends = []
  const localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  }
  const navigator = {
    locks: {
      request: async (_key, options, callback) => {
        await Promise.resolve()
        return (callback || options)({})
      },
    },
  }
  const owner = { playerId: '1-8', planetId: '2-17' }
  const now = Date.now()
  const p = { id: owner.playerId, planetId: owner.planetId, planetOre: 1, ore: 9, height: 14, observedAt: now }
  const world = { Planet: { id: p.planetId, owner: p.id, status: 'active' }, gridAttributes: { ore: '1' } }
  const m = {
    state: {
      time: new Date(now).toISOString(),
      chainId: 'offline',
      height: 14,
      bodies: { [p.id]: p },
      bodyStatus: { [p.id]: 'live' },
    },
    own: true,
    preview: false,
    identities: [owner],
  }
  const protocol = {
    CHAIN: 'offline',
    id: (v) => v,
    lcd: async (path) => {
      calls.push(path)
      if (path === '/structs/planet/2-17') return world
      if (path === '/structs/struct/5-14' || path === '/structs/struct/5-15') {
        return {
          Struct: {
            id: path.split('/').at(-1),
            owner: p.id,
            type: path.slice(-2),
            locationId: p.planetId,
            locationType: 'planet',
          },
        }
      }
      assert.fail(path)
    },
  }
  function load(name, deps) {
    const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    })
    const out = {}
    compileFunction(outputText, ['exports', 'require', 'localStorage', 'navigator'])(
      out,
      (key) => {
        assert.ok(key in deps, key)
        return deps[key]
      },
      localStorage,
      navigator,
    )
    return out
  }
  const vow = load('last-ore', { './orders/protocol': protocol })
  const guard = load('orders/preservation', { '../last-ore': vow, './protocol': protocol })
  const abort = new AbortController()
  const change = (expected = null) => vow.changeVow(() => m, p, expected)
  const submit = (kind, structId = '5-14') =>
    guard.preserve(owner, { kind, structId }, abort.signal, async () => {
      sends.push([kind, structId])
      return 'sent'
    })
  return { vow, guard, change, m, p, world, calls, sends, submit, owner, storage, localStorage, protocol, abort }
}

test('only a current linked hand can keep or release its own home', async () => {
  const { vow, change, m, p, storage } = fixture()
  for (const changeState of [
    () => (m.preview = true),
    () => (m.own = false),
    () => (m.identities = []),
    () => (m.state.bodyStatus[p.id] = 'stale'),
    () => (m.state.chainId = 'elsewhere'),
    () => (m.state.time = ''),
    () => (m.state.height = 101),
    () => (m.state.bodies[p.id] = { ...p, planetId: '2-18' }),
    () => (m.state.bodies[p.id] = { ...p, observedAt: 1 }),
    () => (m.state.bodies[p.id] = { ...p, planetOre: 0 }),
  ]) {
    const original = structuredClone(m)
    changeState()
    assert.ok(await change())
    assert.equal(storage.size, 0)
    Object.assign(m, original)
  }
  assert.equal(await change(), '')
  const timestamp = vow.readVow(p)
  assert.ok(timestamp)
  assert.ok(await change(), 'stale keep cannot release')
  assert.ok(await change('stale'), 'stale release cannot clear')
  assert.equal(vow.extractionHold(p), vow.vowHeld)
  assert.equal(vow.extractionHold({ ...p, planetId: '2-18' }), '')
  assert.equal(vow.extractionHold({ ...p, id: '1-9' }), '')
  assert.equal(vow.extractionHold({ ...p, planetOre: 2 }), '')
  assert.equal(vow.extractionHold({ ...p, planetOre: NaN }), vow.vowHeld)
  assert.equal(await change(timestamp), '')
  assert.equal(storage.size, 0)
})

test('a vow after mining started still prevents both final sends without affecting refining', async () => {
  const { vow, guard, change, calls, sends, submit, owner, world, p } = fixture()
  await guard.beforeMining(owner)
  assert.deepEqual(calls, [])
  await change()
  await assert.rejects(guard.beforeMining(owner), /last ore/)
  await assert.rejects(submit('mine'), /last ore/)
  await assert.rejects(submit('activate'), /last ore/)
  assert.deepEqual(sends, [])
  assert.equal(await submit('activate', '5-15'), 'sent')
  assert.equal(await submit('refine', '5-15'), 'sent')
  assert.equal(await submit('deactivate'), 'sent')
  world.gridAttributes.ore = '2'
  assert.equal(await submit('mine'), 'sent')
  assert.equal(await submit('activate'), 'sent')
  world.gridAttributes.ore = '1'
  await change(vow.readVow(p))
  assert.equal(await submit('mine'), 'sent')
})

test('a fresh reading is mandatory even if the vein looked full at the start', async () => {
  const { guard, owner, change, world, submit, sends, localStorage } = fixture()
  await change()
  world.gridAttributes.ore = '9'
  await guard.beforeMining(owner)
  for (const ore of [0, 1, '01', undefined, {}, '2.4', -2, Number.MAX_VALUE]) {
    world.gridAttributes.ore = ore
    await assert.rejects(submit('mine'))
  }
  world.gridAttributes.ore = '9'
  for (const key of ['owner', 'id', 'status']) {
    const original = world.Planet[key]
    world.Planet[key] = 'changed'
    await assert.rejects(submit('mine'), /Uncertain vein/)
    world.Planet[key] = original
  }
  localStorage.getItem = () => {
    throw Error('unavailable')
  }
  await assert.rejects(submit('mine'), /promises/)
  assert.deepEqual(sends, [])
})

test('a stop during the final reading still revokes the queued cut', async () => {
  const { protocol, abort, change, submit, sends, world } = fixture()
  await change()
  world.gridAttributes.ore = '2'
  protocol.lcd = async () => {
    abort.abort()
    return world
  }
  await assert.rejects(submit('mine'), /abort/i)
  assert.deepEqual(sends, [])
})
