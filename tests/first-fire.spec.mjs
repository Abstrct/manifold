import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const code = readFileSync(new URL('../src/first-fire.ts', import.meta.url), 'utf8')
const logic = {}
compileFunction(
  ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  ['exports'],
)(logic)
const { firstFire, fireStages, fireKey } = logic
const now = 1_800_000_000_000
const field = { id: '20', generatingRate: '2', passiveDraw: '500000', buildDraw: '500000' }
function hand(index = 1, personal = 0) {
  const id = '1-' + index
  return {
    id,
    slot: index - 1,
    reserved: 0,
    body: {
      id,
      planetId: '2-' + index,
      substationId: '3-8',
      personalCapacity: personal,
      supplyShare: 7330.862,
      capacity: personal + 7330.862,
      observedAt: now - 15,
      load: 150,
      powerVerified: true,
      inventoryVerified: true,
      alpha: 0,
      structs: [],
    },
  }
}
test('one imagined gram returns only its own hand after a shared loss, with the exact cost of keeping it lit', () => {
  const hands = Array.from({ length: 16 }, (_, i) => hand(i + 1))
  const first = firstFire(hands, '1-13', field, 100, now)
  assert.equal(first.pick.running, 7180862)
  assert.equal(first.pick.alone, -150000)
  assert.equal(first.warm, 1350000)
  assert.equal(first.threshold, 33)
  const [nowOn, silent, relit] = fireStages(first)
  assert.equal(nowOn.length, 16)
  assert.deepEqual(silent, [])
  assert.deepEqual(relit, [12])
  assert.equal(firstFire(hands, '1-13', field, 32, now).warm, -10000)
  assert.equal(firstFire(hands, '1-13', field, 33, now).warm, 10000)
  assert.ok(hands.every((h) => h.body.alpha === 0 && h.body.load === 150))
})
test('a World Engine may cover its load in imagination and still be unreachable before the burn', () => {
  const engine = { id: '22', generatingRate: '10', buildDraw: 100000000, passiveDraw: 100000000 }
  const f = firstFire([hand()], '1-1', engine, 100, now)
  assert.equal(f.warm, -90150000)
  assert.equal(f.before, -92819138)
  assert.equal(f.threshold, 1002)
  const barely = firstFire([hand()], '1-1', engine, f.threshold, now)
  assert.equal(barely.warm, 50000)
  assert.equal(f.before, barely.before)
  assert.notEqual(fireKey(f), fireKey(barely))
})
test('a live frame or machine never pays twice, dormant fuel is not assumed and commitments count first', () => {
  const h = hand()
  h.reserved = 50
  const gen = { id: '5-42', type: 20, built: false, online: false, hp: 0, locationId: '2-1', draw: 500 }
  h.body.load = 650
  h.body.structs = [gen]
  const assess = () => firstFire([h], '1-1', field, 100, now)
  const first = assess()
  assert.equal(first.state, 'forming')
  assert.equal(first.extra, 0)
  assert.equal(first.warm, 1300000)
  assert.equal(first.threshold, 35)
  Object.assign(gen, { built: true, online: true, hp: 8 })
  assert.equal(assess().warm, first.warm)
  assert.equal(assess().state, 'online')
  assert.notEqual(fireKey(first), fireKey(assess()))
  gen.online = false
  assert.equal(assess(), undefined)
  gen.draw = 0
  h.body.load = 150
  assert.equal(assess().warm, first.warm)
  assert.equal(assess().extra, 500000)
  gen.locationId = '2-9'
  assert.equal(assess(), undefined)
})
test('only current matching readings join the same branch and a self-sufficient sibling never goes dark', () => {
  const hands = [hand(), hand(2, 150), hand(3), hand(4), hand(5), hand(6)]
  hands[2].body.substationId = '3-9'
  hands[3].body.powerVerified = false
  hands[4].body.observedAt = now - 105001
  hands[5].body.personalCapacity = 10
  hands[0].body.inventoryVerified = false
  const f = firstFire(hands, '1-1', field, 1, now)
  assert.equal(f.owned, undefined)
  assert.deepEqual(fireStages(f), [[0, 1], [1], [1]])
  assert.equal(firstFire(hands, '1-4', field, 100, now), undefined)
  assert.equal(firstFire(hands, '1-5', field, 100, now), undefined)
  assert.equal(firstFire(hands, '1-6', field, 100, now), undefined)
  hands[0].body.substationId = ''
  hands[1].body.substationId = ''
  assert.equal(firstFire(hands, '1-1', field, 100, now).group.length, 1)
})
test('invalid readings, arbitrary rates, fractional settings and an uncertain home cannot supply a forecast', () => {
  for (const grams of [NaN, Infinity, 5.5, 0, -100, 1201])
    assert.equal(firstFire([hand()], '1-1', field, grams, now), undefined)
  for (const design of [
    { id: 19 },
    { id: 23 },
    { generatingRate: '0' },
    { generatingRate: NaN },
    { passiveDraw: -1 },
    { buildDraw: null },
  ])
    assert.equal(firstFire([hand()], '1-1', { ...field, ...design }, 100, now), undefined)
  for (const change of [
    { planetId: '' },
    { observedAt: now + 1 },
    { capacity: Infinity },
    { supplyShare: 0 },
    { personalCapacity: undefined },
    { load: -1 },
    { id: '1-3' },
  ]) {
    const h = hand()
    Object.assign(h.body, change)
    assert.equal(firstFire([h], '1-1', field, 100, now), undefined)
  }
})
