import { test } from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'
const src = readFileSync(new URL('../src/foundry.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
function foundry(transport = {}) {
  const api = {}
  const available = {
    './network': transport,
    './orders': transport,
    './orders/protocol': transport,
    './collective': { readPledges: () => [], reserveFor: () => 0, dutyFor: () => undefined },
  }
  compileFunction(code, ['exports', 'require'])(api, (id) => available[id])
  return api
}
const base = {
  powerVerified: true,
  capacity: 1000,
  load: 75,
  planetId: '2-1',
  planetName: '2-1',
  fleetLocation: '2-1',
  fleetId: '9-1',
  fleetStatus: 'onStation',
  structs: [],
}
const unit = { id: '5-1', type: 14, locationId: '2-1', ambit: 'land', slot: 0, built: false }
test('commissioning discovers only empty identities and orders one missing frame at its own home', () => {
  const { nextStep } = foundry()
  const unbound = { ...base, planetId: '', fleetId: '' }
  assert.equal(nextStep(unbound, '', '').order.kind, 'explore')
  assert.equal(nextStep(base, '2-1', 'Vale').order.kind, 'rename')
  const named = { ...base, planetName: 'Vale' }
  assert.deepEqual(nextStep(named, '2-1', 'Vale').order, { kind: 'build', typeId: 14, ambit: 'land', slot: 0 })
  assert.deepEqual(nextStep({ ...named, structs: [unit] }, '2-1', '').order, {
    kind: 'completeBuild',
    structId: unit.id,
  })
  const built = { ...unit, built: true }
  assert.deepEqual(nextStep({ ...named, structs: [built] }, '2-1', '').order, {
    kind: 'build',
    typeId: 15,
    ambit: 'land',
    slot: 1,
  })
  assert.equal(
    nextStep({ ...named, structs: [built, { ...built, id: '5-2', type: 15, slot: 1 }] }, '2-1', '').ready,
    true,
  )
  for (const patch of [
    { powerVerified: false },
    { visitor: '9-2' },
    { capacity: 599 },
    { planetId: '2-2' },
    { fleetStatus: 'away' },
  ]) {
    assert.ok(nextStep({ ...named, ...patch }, '2-1', '').hold)
  }
})
test('no batch with repeated or more than 32 bodies, blocked orders stay blocked, long openings can pass to Chorus', async () => {
  const notes = []
  const body = { id: '1-1', alias: '', home: '2-1' }
  const args = [new AbortController().signal, (...event) => notes.push(event)]
  let paused = true,
    sends = 0
  const { prepare } = foundry({
    followUnresolved: async () => paused,
    readPlayer: async () => ({ ...base, id: body.id, height: 10, structs: [unit] }),
    lcd: async () => ({
      objectId: unit.id,
      category: 'build',
      status: 'waiting',
      firstLegalHeight: '100',
      height: '10',
    }),
    submitOrderFor: async () => {
      sends++
    },
  })
  await assert.rejects(prepare([body, body], ...args))
  await assert.rejects(
    prepare(
      Array.from({ length: 33 }, (_, i) => ({ ...body, id: '1-' + (i + 1) })),
      ...args,
    ),
  )
  await prepare([body], ...args, 1, true)
  paused = false
  await prepare([body], ...args, 1, true)
  assert.deepEqual(
    notes.map((e) => e.at(-1)),
    ['hold', 'deferred'],
  )
  assert.equal(sends, 0)
})
