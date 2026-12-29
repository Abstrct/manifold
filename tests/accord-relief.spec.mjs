// Synthetic orbit snapshots only. No browser storage, profiles or remote reads.
import test from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'

const now = 1798560000000
const build = (name, modules = {}, overrides = {}) => {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const out = {}
  const env = {
    Date: class extends Date {
      static now() {
        return now
      }
    },
    fetch() {
      throw Error('No network')
    },
    ...overrides,
  }
  compileFunction(code, ['exports', 'require', ...Object.keys(env)])(
    out,
    (k) => {
      if (!(k in modules)) throw Error('Missing fixture ' + k)
      return modules[k]
    },
    ...Object.values(env),
  )
  return out
}
const local = build('orders/protocol')
const records = () => {
  const f = {
    '/cosmos/base/tendermint/v1beta1/blocks/latest': {
      block: {
        header: {
          chain_id: local.CHAIN,
          time: new Date(now - 3000).toISOString(),
          height: '3200',
        },
      },
    },
    '/structs/player/1-1': { Player: { id: '1-1', planetId: '2-11', fleetId: '9-1' } },
    '/structs/planet/2-11': {
      Planet: {
        id: '2-11',
        owner: '1-1',
        status: 'active',
        locationListStart: '9-7',
        locationListLast: '9-7',
        locationListCount: '1',
        locationListExtra: '0',
      },
      planetAttributes: { blockRaiderArrived: '3195' },
    },
    '/structs/planet/2-16': { Planet: { id: '2-16', owner: '1-6', status: 'active' } },
    '/structs/fleet/9-1': {
      Fleet: {
        id: '9-1',
        owner: '1-1',
        commandStruct: '5-1',
        status: 'away',
        locationId: '2-16',
      },
    },
    '/structs/fleet/9-7': {
      Fleet: {
        id: '9-7',
        owner: '1-7',
        status: 'away',
        locationId: '2-11',
        locationListForward: '',
        locationListBackward: '',
      },
    },
    '/structs/struct/5-1': {
      Struct: { id: '5-1', type: '1', owner: '1-1', locationId: '9-1', locationType: 'fleet' },
      structAttributes: { isBuilt: true, isOnline: true, isDestroyed: false },
    },
    '/structs/work/raid/9-7': {
      category: 'raid',
      objectId: '9-7',
      planetId: '2-11',
      status: 'waiting',
      proofVersion: 1,
      height: '3200',
      firstLegalHeight: '3212',
    },
  }
  const get = async (path) => {
    assert.ok(f[path])
    return structuredClone(f[path])
  }
  const orbit = build('accord-orbit', { './orders/protocol': { ...local, lcd: get } })
  const signal = new AbortController().signal
  const read = (request = get) => orbit.readOrbit('1-1', '2-11', signal, request)
  return {
    f,
    get,
    read,
    orbit,
    world: f['/structs/planet/2-11'].Planet,
    visitor: f['/structs/fleet/9-7'].Fleet,
    fleet: f['/structs/fleet/9-1'].Fleet,
    work: f['/structs/work/raid/9-7'],
  }
}
test('cover, raid eligibility and production clearance are three different observations', async () => {
  const { f, world, work, fleet, read } = records()
  const initial = await read()
  assert.equal(initial.cover, 'away')
  assert.equal(initial.gate, 'waiting')
  assert.equal(initial.remaining, 12)
  work.firstLegalHeight = '3199'
  work.status = 'eligible'
  assert.equal((await read()).gate, 'open')
  Object.assign(fleet, { status: 'onStation', locationId: '2-11' })
  assert.equal((await read()).gate, 'unknown')
  work.status = 'closed'
  const protectedHome = await read()
  assert.equal(protectedHome.gate, 'closed')
  assert.equal(protectedHome.cover, 'home')
  assert.equal(protectedHome.count, 1)
  f['/structs/struct/5-1'].structAttributes.isOnline = false
  assert.equal((await read()).cover, 'offline')
  fleet.commandStruct = ''
  assert.equal((await read()).cover, 'absent')
  Object.assign(world, { locationListStart: '', locationListLast: '', locationListCount: '0' })
  assert.equal((await read()).gate, 'clear')
})
test('a partially described or changing queue cannot establish relief', async () => {
  const { f, get, read, world, visitor, orbit } = records()
  const first = await read()
  world.locationListCount = '0'
  await assert.rejects(read())
  world.locationListCount = '2'
  world.locationListLast = '9-8'
  await assert.rejects(read())
  world.locationListExtra = '1'
  await assert.rejects(read())
  visitor.locationListBackward = '9-8'
  assert.equal((await read()).count, 2)
  f['/structs/planet/2-11'].planetAttributes.blockRaiderArrived = '3198'
  assert.equal(orbit.sameVisit(first, await read()), false)
  let checks = 0
  await assert.rejects(
    read(async (path) => {
      if (path === '/structs/planet/2-11' && ++checks === 2) f[path].planetAttributes.blockRaiderArrived = '3199'
      return get(path)
    }),
  )
  visitor.locationListForward = '9-6'
  await assert.rejects(read())
  visitor.locationListForward = ''
  world.owner = '1-3'
  await assert.rejects(read())
})
test('an unavailable or misdirected raid reading cannot make a timing claim', async () => {
  const { f, read, work, orbit } = records()
  work.planetId = '2-99'
  assert.equal((await read()).gate, 'unknown')
  delete f['/structs/work/raid/9-7']
  const snapshot = await read()
  assert.equal(snapshot.gate, 'unknown')
  assert.equal(orbit.recent(snapshot, now + 18000), false)
  f['/cosmos/base/tendermint/v1beta1/blocks/latest'].block.header.time = new Date(now - 30000).toISOString()
  await assert.rejects(read())
})
test('a host can only recall its own current flagship from the observed location', async () => {
  const { orbit, world, fleet } = records()
  const actor = { playerId: '1-1', planetId: '2-11', fleetId: '9-1' }
  const duty = {
    from: '2-16',
    host: '1-1',
    world: '2-11',
    fleet: '9-1',
    ship: '5-1',
    front: '9-7',
    arrival: 3195,
    expires: now + 250000,
  }
  const check = (next = {}, target = '2-11') => orbit.verifyRecall(actor, target, { ...duty, ...next })
  await check()
  for (const bad of [
    { from: '2-11' },
    { front: '9-6' },
    { arrival: 3196 },
    { expires: now },
    { expires: now + 300001 },
    { host: '1-7' },
    { world: '2-17' },
    { fleet: '9-7' },
  ])
    await assert.rejects(check(bad))
  await assert.rejects(check({}, '2-16'))
  fleet.locationId = '2-17'
  await assert.rejects(check())
  fleet.locationId = '2-16'
  world.status = 'complete'
  await assert.rejects(check())
})
