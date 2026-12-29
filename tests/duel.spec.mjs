// One in-memory invitation and an invented controller. No game or guest
// inventory is accessed, and there is no order transport in this fixture.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { compileFunction } from 'node:vm'
import { secp256k1 as curve } from '@noble/curves/secp256k1'
import { sha256 } from '@noble/hashes/sha2'
import { hex } from '@scure/base'
import ts from 'typescript'
import { mend, hasWound } from '../src/mending.ts'
const require = createRequire(import.meta.url)
const script = ts.transpileModule(readFileSync(new URL('../src/duel.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const load = compileFunction(script, ['exports', 'require', 'localStorage', 'navigator', 'document', 'Date'])
const now = 1798560000000
const ship = { id: '5-8', locationId: '9-4', built: true, type: 1, online: true, hp: 6, maxHp: 6, ambit: 'land' }
const p = {
  id: '1-2',
  guildId: '0-5',
  fleetId: '9-4',
  planetId: '2-2',
  structs: [ship],
  fleetStatus: 'onStation',
  fleetLocation: '2-2',
  visitor: '',
  mine: { online: false },
  refine: { online: false },
  ore: 0,
  powerVerified: true,
  capacity: 800,
  load: 100,
  shield: 25,
  charge: 8,
  observedAt: now,
}
const owner = { address: 'captain', playerId: p.id, guildId: p.guildId, planetId: p.planetId, fleetId: p.fleetId }
const receiver = { playerId: '1-39', guildId: '0-1' }
const signal = new AbortController().signal
function fixture() {
  const secret = curve.utils.randomPrivateKey()
  const pubkey = curve.getPublicKey(secret)
  const store = new Map()
  const flags = { now, current: owner, reads: 0, locked: false, hidden: false }
  const modules = {
    './orders/protocol': {
      CHAIN: 'stage',
      identify: async () => {
        flags.reads++
        return flags.current
      },
    },
    './orders/keys': {
      addressFor: (key) => (hex.encode(key) === hex.encode(pubkey) ? owner.address : ''),
      loadGuest: async () => ({ playerId: p.id, pubkey }),
      signText: async (address, text) =>
        hex.encode(
          curve
            .sign(sha256(new TextEncoder().encode(text)), secret, { prehash: false, lowS: true })
            .toCompactRawBytes(),
        ),
    },
    './accord-sensor': {
      control: (account) => !!account,
      playerId: (id) => /^1-\d+$/.test(id),
      guildId: (id) => /^0-\d+$/.test(id),
    },
  }
  const api = {}
  load(
    api,
    (name) => modules[name] || require(name),
    {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
      get length() {
        return store.size
      },
      key: (i) => [...store.keys()][i],
      removeItem: (k) => store.delete(k),
    },
    { locks: { request: async (k, opts, run) => run(!flags.locked) } },
    flags,
    { now: () => flags.now },
  )
  return { api, store, flags }
}

test('a duel preview can neither start a battle nor authorize one from storage', async () => {
  const { api, flags, store } = fixture()
  const { mark, claim } = await api.offer(owner, p, receiver.playerId)
  assert.match(mark, /^Duel·[a-zA-Z0-9_-]+$/)
  const preview = api.previewDuel(mark)
  assert.deepEqual(preview, claim)
  assert.equal(flags.reads, 0)
  await assert.rejects(api.spend(preview, receiver.playerId, signal))
  const invite = await api.accept(mark, receiver, [])
  assert.equal(flags.reads, 1)
  assert.equal(store.size, 0)
  await assert.rejects(api.spend(structuredClone(invite), receiver.playerId, signal))
  await assert.rejects(api.spend(invite, p.id, signal))
  flags.locked = true
  await assert.rejects(api.spend(invite, receiver.playerId, signal))
  flags.locked = false
  flags.hidden = true
  await assert.rejects(api.spend(invite, receiver.playerId, signal))
  flags.hidden = false
  await assert.rejects(api.spend(invite, receiver.playerId, AbortSignal.abort()))
  const second = await api.accept(mark, receiver, [])
  const result = await Promise.allSettled([invite, second].map((c) => api.spend(c, receiver.playerId, signal)))
  assert.equal(result.filter((v) => v.status === 'fulfilled').length, 1)
  const pact = result.find((v) => v.status === 'fulfilled').value
  assert.equal(pact.current(), true)
  await assert.rejects(api.accept(mark, receiver, []))
  store.clear()
  assert.equal(pact.current(), false)
  flags.now = claim.until
  assert.throws(() => api.previewDuel(mark))
})
test('the invite follows one host, empty world, guard and opposing hand for ten minutes', async () => {
  const { api, flags } = fixture()
  for (const change of [
    { shield: 24 },
    { ore: 1 },
    { visitor: '9-8' },
    { fleetStatus: 'away' },
    { structs: [ship, ship] },
    { structs: [{ ...ship, hp: 4 }] },
    { mine: { online: true } },
    { observedAt: now - 92000 },
  ]) {
    await assert.rejects(api.offer(owner, { ...p, ...change }, receiver.playerId))
  }
  const { mark } = await api.offer(owner, p, receiver.playerId)
  await assert.rejects(api.accept(mark, { ...receiver, playerId: '1-15' }, []))
  await assert.rejects(api.accept(mark, { ...receiver, guildId: owner.guildId }, []))
  await assert.rejects(api.accept(mark, receiver, [p.id]))
  assert.equal(flags.reads, 0)
  for (const change of [{ guildId: '0-8' }, { planetId: '2-91' }, { playerId: '1-7' }, { fleetId: '9-3' }]) {
    flags.current = { ...owner, ...change }
    await assert.rejects(api.accept(mark, receiver, []))
  }
  flags.current = owner
  const checked = await api.accept(mark, receiver, [])
  flags.now = checked.until
  await assert.rejects(api.spend(checked, receiver.playerId, signal))
})
test('a reopened hand can rebuild, finish or wake its own guard, with visitors and pledges still protected', () => {
  const plan = (patch, reserve = 250, promised = 300) => mend({ ...p, ...patch }, reserve, promised, now)
  assert.equal(hasWound(p), false)
  assert.equal(hasWound({ ...p, structs: [] }), true)
  assert.equal(plan({}).order, undefined)
  assert.deepEqual(plan({ structs: [] }).order, { kind: 'build', typeId: 1, slot: 0, ambit: 'land' })
  const forming = { structs: [{ ...ship, online: false, built: false }] }
  assert.deepEqual(plan(forming).order, { kind: 'completeBuild', structId: ship.id })
  assert.deepEqual(plan({ structs: [{ ...ship, online: false }] }).order, { kind: 'activate', structId: ship.id })
  assert.equal(plan(forming, 250, 401).order, undefined)
  for (const change of [
    { visitor: '9-8' },
    { powerVerified: false },
    { charge: 1 },
    { observedAt: now + 5 },
    { observedAt: now - 95000 },
    { load: -4 },
    { fleetLocation: '2-66' },
    { structs: [{ ...ship, locationId: '9-5' }] },
  ])
    assert.equal(plan({ ...forming, ...change }).order, undefined)
})
