import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function load(file, deps = {}) {
  const text = readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8')
  const entry = ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(entry.outputText, ['exports', 'require'])(api, (name) => {
    assert.ok(Object.hasOwn(deps, name), 'Unexpected dependency ' + name)
    return deps[name]
  })
  return api
}
const sonify = load('sonify')
const { sceneFor, thought, stepHand, nearest } = load('inside-lens', { './sonify': sonify })
const body = (slot, props = {}) => ({
  id: '1-' + (100 + slot),
  structs: [],
  visitor: '',
  planetOre: 5,
  ore: 0,
  fleetStatus: 'home',
  mine: { online: true, structId: '5-123', progress: 0, required: 3 },
  refine: { online: false, progress: 0, required: 6 },
  ...props,
})
const hand = (slot, props = {}, player = {}) => ({
  slot,
  name: 'Echo ' + slot,
  id: '1-' + (100 + slot),
  body: body(slot, player),
  free: 1000,
  reserved: 0,
  pressure: 0.07,
  status: 'awake',
  ...props,
})
const view = (hands, sense = 'whole', focus) => sceneFor(1440, 900, hands, sense, focus, false)

test('The 34th place, a missing hand and an idle cutter remain different', () => {
  const roster = Array.from({ length: 33 }, (_, i) => hand(i))
  roster[3] = hand(3, { status: 'missing', task: 'Extracting ore', free: -2 }, { ore: 6, planetOre: 10 })
  roster[0] = hand(0, {}, { id: '1-999', ore: 123 })
  const s = view(roster)
  assert.equal(s.next.slot, 33)
  assert.equal(s.hands[3].state, 'lost')
  assert.equal(s.hands[0].state, 'lost')
  assert.equal(s.hands[3].work, undefined)
  assert.equal(s.hands[2].state, 'ready')
  assert.equal(s.hands[2].work, undefined)
  assert.match(thought(s, roster, false).detail, /31 hands in reach · 2 out of contact/)
  assert.match(thought(view(roster, 'hunger'), roster, true).detail, /155 buried · 0 ore stored/)
  assert.match(thought(view(roster, 'power'), roster, true).detail, /1,000 W/)
  assert.match(thought(view(roster, 'absence'), roster, false).lead, /Hand 34/)
  assert.match(thought(view(roster, 'whole', 3), roster, true).title, /can’t feel/)
  assert.match(thought(view(roster, 'whole', 33), roster, true).title, /missing/)
  assert.match(thought(view([]), [], false).detail, /Waiting/)
})

test('All hands can be reached by touch and by ear, including sparse bearings', () => {
  for (const n of [1, 4, 32, 33, 63, 128]) {
    const roster = Array.from({ length: n }, (_, i) => hand(i))
    for (const [w, h] of [
      [320, 600],
      [390, 844],
      [720, 360],
      [1600, 1080],
    ]) {
      const s = sceneFor(w, h, roster, 'hunger', undefined, true)
      const ring = [...s.hands, s.next]
      const seen = new Set()
      for (const m of ring) {
        assert.ok(m.x > 0 && m.x < w && m.y > 0 && m.y < h)
        assert.equal(Math.sign(m.x - s.cx), Math.sign(sonify.bearing(m.slot)))
        assert.equal(nearest(s, m.x, m.y), m.slot)
        const index = stepHand(s, 1)
        if (s.focus !== undefined) assert.equal(stepHand({ ...s, focus: index }, -1), s.focus)
        seen.add(index)
        s.focus = index
      }
      assert.equal(seen.size, n + 1)
      assert.equal(nearest(s, s.cx, s.cy), undefined)
    }
  }
  const sparse = view([hand(0), hand(31)])
  assert.equal(sparse.next.slot, 32)
  assert.equal(sparse.hands[1].x, view([hand(31)]).hands[0].x)
})
test('Actual duties, damage, reservations and progress keep their meanings across senses', () => {
  const roster = [
    hand(0, { task: 'Extracting ore' }, { mine: { online: true, structId: '5-22', progress: 1, required: 3 } }),
    hand(
      1,
      { task: 'Refining ore' },
      { ore: 1, refine: { online: true, structId: '5-42', progress: 3, required: 6 } },
    ),
    hand(2, { task: 'Patrolling' }),
    hand(3, { reserved: 25, free: -2, pressure: 1 }),
    hand(4, {}, { structs: [{ built: true, hp: 3, maxHp: 6 }] }),
    hand(5, {}, { visitor: '9-345' }),
    hand(6, { task: 'Assembling a ship' }),
  ]
  const s = view(roster)
  assert.deepEqual(
    s.hands.map((m) => m.work),
    ['mine', 'refine', 'raid', undefined, undefined, undefined, 'build'],
  )
  assert.equal(s.hands[4].scar, 0.5)
  assert.equal(s.hands[5].state, 'visitor')
  assert.match(thought(s, roster, true).detail, /1 extracting · 1 refining · 1 hunting/)
  assert.match(thought(view(roster, 'hunger', 1), roster, true).detail, /Heat 3 of 6/)
  assert.match(thought(view(roster, 'power', 3), roster, true).detail, /-2 W after promises/)
  assert.match(thought(view(roster, 'touch'), roster, true).detail, /1 visitor · 1 damaged hand/)
  assert.equal(view(roster, 'hunger').hands[0].strength, 1)
  assert.equal(view(roster, 'absence', 6).hands[6].strength, 1)
})
