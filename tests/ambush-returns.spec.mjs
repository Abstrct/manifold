import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

// Run the same shelf as the live controller without importing a signer,
// browser, transport or account adapter.
const source = readFileSync(new URL('../src/ambush-returns.ts', import.meta.url), 'utf8')
const out = {}
compileFunction(
  ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  ['exports', 'require'],
)(out, (id) => {
  assert.equal(id, './strategy')
  return { encounterCycles: 300 }
})
const { GuardedShelf, guardedKey } = out
const chain = 'inert-mind'
const hand = '1-34'
const target = { planetId: '2-81', ownerId: '1-91', name: 'Orchid', guildId: '0-17' }
const visit = {
  uncertain: false,
  sent: 2000,
  shots: 3,
  result: { outcome: 'won', height: 2009, ore: 2 },
}
const roster = Array.from({ length: 128 }, (_, slot) => ({ playerId: '1-' + (slot + 1) }))
function room() {
  const store = new Map()
  const state = { reads: 0, blocked: false }
  const read = (k, fallback) => {
    state.reads++
    return structuredClone(store.get(k) ?? fallback)
  }
  const write = (k, value) => {
    if (!state.blocked) store.set(k, structuredClone(value))
  }
  const reload = () => new GuardedShelf(read, write)
  return { store, state, shelf: reload(), reload }
}

test('only the settled visit can leave a shared trace, including measured loss, retreat and zero seizure', () => {
  const { store, shelf, reload } = room()
  for (const patch of [
    { uncertain: true },
    { uncertain: undefined },
    { hold: 'Closed' },
    { shots: NaN },
    { shots: 4 },
    { shots: -1 },
    { sent: undefined },
    { sent: -1 },
    { sent: 0 },
    { sent: 2000.5 },
    { sent: 2009 },
    { sent: 2010 },
    { result: undefined },
    ...[
      { height: NaN },
      { height: '2009' },
      { height: 2012.25 },
      { ore: -1 },
      { ore: NaN },
      { ore: '1' },
      { outcome: 'lost' },
      { outcome: 'withdrew' },
      { outcome: 'unknown', ore: 0 },
      { outcome: 'held', ore: 0 },
    ].map((p) => ({ result: { ...visit.result, ...p } })),
  ])
    assert.equal(shelf.keep(chain, hand, target, { ...visit, ...patch }), false)
  for (const change of [{ planetId: '2-0' }, { ownerId: hand }, { ownerId: 'bad' }])
    assert.equal(shelf.keep(chain, hand, { ...target, ...change }, visit), false)
  assert.equal(shelf.keep('', hand, target, visit), false)
  assert.equal(shelf.keep(chain, '1-0', target, visit), false)
  assert.equal(store.size, 0)
  for (const [i, outcome] of ['won', 'won', 'lost', 'withdrew'].entries()) {
    const exact = {
      ...visit,
      sent: visit.sent + 20 * i,
      result: { height: visit.result.height + 20 * i, ore: i ? 0 : 2, outcome },
    }
    assert.equal(shelf.keep(chain, hand, target, exact), true)
    assert.equal(shelf.keep(chain, hand, target, exact), false)
  }
  const events = reload().entries(chain, roster)
  assert.deepEqual(
    events.map((r) => r.outcome),
    ['withdrew', 'lost', 'won', 'won'],
  )
  assert.deepEqual(
    events.map((r) => r.ore),
    [0, 0, 0, 2],
  )
  assert.deepEqual(events.at(-1), {
    playerId: hand,
    world: target.planetId,
    rival: target.ownerId,
    name: target.name,
    departure: 2000,
    height: 2009,
    shots: 3,
    outcome: 'won',
    ore: 2,
  })
  assert.deepEqual(shelf.entries(chain, roster.slice(0, 33)), [])
  assert.deepEqual(shelf.entries(chain, []), [])
  assert.deepEqual(shelf.entries('another-mind', roster), [])
  assert.deepEqual(shelf.entries(chain, [roster[33], roster[33]]), events)
  assert.equal(store.size, 1)
  assert.ok(guardedKey('echo.' + [...store.keys()][0]))
  assert.equal(guardedKey('echo.ambush.v1.1-34'), false)
})

test('malformed, mismatched and conflicting saved outcomes cannot count as measured returns', () => {
  const { store, shelf, reload } = room()
  shelf.keep(chain, hand, target, visit)
  const [[key, [valid]]] = store
  const check = (rows) => {
    store.set(key, rows)
    return reload().entries(chain, roster)
  }
  for (const patch of [
    { playerId: '1-35' },
    { name: ['hello'] },
    { name: 'x'.repeat(1000) },
    { departure: undefined },
    { departure: 2009 },
    { height: -1 },
    { shots: 2.4 },
    { outcome: 'unknown' },
    { ore: null },
    { rival: hand },
    { enabled: true },
  ])
    assert.deepEqual(check([{ ...valid, ...patch }]), [])
  for (const raw of [null, false, 'trace', {}, new Array(301).fill(valid), [null, {}, [], false]])
    assert.deepEqual(check(raw), [])
  assert.deepEqual(check([valid, { ...valid, ore: 5 }]), [])
  assert.deepEqual(check([valid, { ...valid, departure: 1999 }]), [])
  assert.deepEqual(check([valid, { ...valid, height: 2011 }]), [])
  assert.deepEqual(check([valid, valid]), [valid])
})

test('a shared snapshot scales to 128 hands, refreshes before sending and bounds history per hand', () => {
  const { shelf, state, reload, store } = room()
  const peer = reload()
  assert.deepEqual(peer.entries(chain, roster), [])
  assert.equal(state.reads, 128)
  for (let i = 0; i < 128; i++)
    peer.entries(
      chain,
      roster.map((v) => ({ ...v })),
    )
  assert.equal(state.reads, 128, 'the matrix reused its snapshot')
  for (let i = 0; i < 17; i++)
    shelf.keep(chain, hand, target, {
      ...visit,
      sent: visit.sent + 20 * i,
      result: { ...visit.result, height: visit.result.height + 20 * i },
    })
  shelf.keep(chain, '1-128', { ...target, name: target.planetId }, visit)
  assert.equal(store.size, 2)
  assert.deepEqual(peer.entries(chain, roster), [])
  peer.invalidate()
  const shared = peer.entries(chain, roster)
  assert.equal(shared.length, 16, 'a thirteenth active return cannot erase a younger wait')
  assert.equal(shared[0].height, 2329)
  assert.equal(shared.at(-2).height, 2049)
  assert.equal(shared.at(-1).name, '')
  assert.equal(shared.at(-1).playerId, '1-128')
  state.blocked = true
  assert.ok(shelf.keep(chain, '1-2', target, visit))
  shelf.invalidate()
  assert.equal(shelf.entries(chain, roster).length, 17, 'a full shelf keeps the wait in this window')
  assert.equal(reload().entries(chain, roster).length, 16)
  state.blocked = false
  assert.ok(shelf.keep(chain, hand, target, { ...visit, sent: 3500, result: { ...visit.result, height: 3508 } }))
  assert.equal(
    reload().entries(chain, [roster[33]]).length,
    12,
    'expired waits leave only the twelve most recent',
  )
})
