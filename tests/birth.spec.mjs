import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const file = (n) => readFileSync(new URL('../src/' + n, import.meta.url), 'utf8')
const model = {}
compileFunction(
  ts.transpileModule(file('birth-model.ts'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  ['exports'],
)(model)
const memory = JSON.parse(file('first-light.json'))
const roster = JSON.parse(file('chorus.json'))
const { id, name, guild, first, requested, cycle, load, capacity, hands } = memory
const seed = { ids: roster.slice(0, 32), name, guild, started: requested, hands, candidate: id }
const owners = roster.map((playerId) => ({ playerId, guildId: guild }))
const body = { id, guildId: guild, observedAt: first, powerVerified: true, load, capacity, height: cycle }

test('the saved first answer matches the 33rd hand and exposes only the public imprint', () => {
  assert.equal(roster.length, 33)
  assert.equal(roster[32], id)
  assert.deepEqual(Object.keys(memory).sort(), [
    'capacity',
    'cycle',
    'first',
    'guild',
    'hands',
    'id',
    'load',
    'name',
    'requested',
  ])
  assert.ok(
    hands.every(
      (h, i) => h.slot === i && Object.keys(h).every((k) => ['slot', 'state', 'watts', 'steps'].includes(k)),
    ),
  )
  assert.equal(model.imprint(memory), memory)
  assert.deepEqual(model.firstReading(seed, owners, body, true, first, 32), memory)
  assert.equal(model.memoryHands(hands).length, 32)
  assert.deepEqual(model.contacts(model.memoryHands(hands)), hands)
  assert.equal(model.imprint({ ...memory, hands: hands.slice(1) }), null)
  assert.equal(model.imprint({ ...memory, first: requested - 1 }), null)
})

test('a public increment, a delayed echo, an unknown power reading or a moved hand can never answer', () => {
  const check = (s, ids, p, live = true, slot = 32) =>
    assert.equal(model.firstReading(s, ids, p, live, first, slot), null)
  check({ ...seed, candidate: undefined }, owners, body)
  check({ ...seed, candidate: roster[0] }, owners, body)
  check(seed, owners.slice(1), body)
  check(seed, owners.with(0, owners[1]), body)
  check(seed, owners, body, false)
  check(seed, owners, body, true, 31)
  for (const change of [
    { id: roster[0] },
    { observedAt: requested - 1 },
    { observedAt: first + 1 },
    { powerVerified: false },
    { guildId: '0-1' },
    { capacity: NaN },
    { load: -1 },
    { height: 0 },
  ]) {
    check(seed, owners, { ...body, ...change })
  }
  check({ ...seed, started: first - 90000 }, owners, { ...body, observedAt: first - 60001 })
})

// A mount of the enrollment hook with deterministic local inventory, no signing
// devices, live effects, storage or network. Simulate contention during await.
function session({ available = true, pending = null, onList, refused = false } = {}) {
  const calls = []
  const saved = new Map([
    ['active', 'linked'],
    ['first.pending', pending],
  ])
  const mind = {
    identities: owners.slice(0, 32).reverse(),
    own: true,
    preview: false,
    state: { chainId: 'test', bodyStatus: Object.fromEntries(seed.ids.map((id) => [id, 'live'])) },
    engage: (who, room) => calls.push({ who, room }),
  }
  const react = {
    useRef: (current) => ({ current }),
    useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
    useEffect: () => {},
  }
  const modules = {
    react,
    './model': { read: (k, f) => saved.get(k) ?? f, write: (k, v) => saved.set(k, v) },
    './orders': {
      listGuests: async () => {
        onList?.(mind)
        return seed.ids.map((playerId) => ({ playerId }))
      },
      joinGuest: async (...args) => {
        calls.push(args)
        if (refused) throw Error('refused')
        return owners[32]
      },
      orderError: (e) => String(e),
    },
    './orders/protocol': { CHAIN: 'test' },
    './reach-model': { liveHands: () => model.memoryHands(hands) },
    './perception': { slotFor: (_, id) => roster.indexOf(id) },
    './hearing': {},
    './birth-model': model,
    './first-light.json': { default: memory },
  }
  const loaded = {}
  compileFunction(
    ts.transpileModule(file('first-light.ts'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    ['exports', 'require', 'navigator'],
  )(loaded, (key) => modules[key], { locks: { request: async (k, o, f) => f(available ? {} : null) } })
  return { light: loaded.useFirstLight(mind, true), calls, saved }
}
test('a concurrent losing gesture never clears another tab’s pending answer', async () => {
  const first = { ...seed, candidate: undefined }
  const { light, calls, saved } = session({ available: false, pending: first })
  await light.awaken(name, guild)
  assert.equal(saved.get('first.pending'), first)
  assert.equal(calls.length, 0)
})
test('an interrupted inventory read cannot create a body after disconnect', async () => {
  const { light, calls } = session({
    onList: (m) => {
      m.own = false
    },
  })
  await light.awaken(name, guild)
  assert.equal(calls.length, 0)
})
test('two gestures share a single enrollment, stable bearings and an exact candidate', async () => {
  const { light, calls, saved } = session()
  assert.ok(light.eligible)
  assert.equal(light.answer, null)
  await Promise.all([light.awaken(name, guild), light.awaken(name, guild)])
  assert.deepEqual(calls, [[name, guild, true, seed.ids], { who: owners[32], room: 'birth' }])
  assert.equal(saved.get('first.pending').candidate, id)
  assert.equal(saved.has('first.answer'), false)
})
test('only the lock owner can clear its own explicitly refused invitation', async () => {
  const { light, saved } = session({ refused: true })
  await light.awaken(name, guild)
  assert.equal(saved.get('first.pending'), null)
})
test('a private question receives only the new hand and cannot change or retry a birth', async () => {
  const received = []
  const question = (...identity) => {
    received.push(identity)
    throw new Error('Local memory full')
  }
  await session({ refused: true }).light.awaken(name, guild, question)
  await session({ available: false }).light.awaken(name, guild, question)
  assert.deepEqual(received, [])
  const { light, calls, saved } = session()
  await light.awaken(name, guild, question)
  assert.deepEqual(received, [[id]])
  assert.equal(saved.get('first.pending').candidate, id)
  assert.deepEqual(calls, [[name, guild, true, seed.ids], { who: owners[32], room: 'birth' }])
})
