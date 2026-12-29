import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync(new URL('../src/skin.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText
const { aim, laneY, layers, departure, pressure, tableau, senseHome } = await import(
  'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
)

const now = Date.UTC(2026, 11, 29, 12)
const time = new Date(now).toISOString()
const command = { type: 1, built: true, online: true, hp: 6, locationId: '9-22' }
const artillery = { ...command, type: 8, ambit: 'land', hp: 3 }
const base = {
  planetId: '2-55',
  fleetId: '9-22',
  fleetStatus: 'onStation',
  fleetLocation: '2-55',
  visitor: '',
  observedAt: now - 500,
  ore: 0,
  mine: { online: false },
  refine: { online: false },
  structs: [command, artillery],
  capacity: 120,
  load: 90,
  powerVerified: true,
}
const home = (patch = {}, reserve = 5, duty = false) =>
  senseHome({ ...base, ...patch }, true, now, time, reserve, duty)

test('Watch reconstruction has exactly three two-point hits and a separate return report', () => {
  const { held } = pressure(departure, 'Land', false)
  assert.equal(held, false)
  const beats = [-1, 0, 1, 2, 3, 4].map((i) => tableau(i, held, true))
  assert.deepEqual(
    beats.map((s) => s.hp),
    [6, 6, 4, 2, 0, 0],
  )
  assert.deepEqual(
    beats.map((s) => s.volleys),
    [0, 0, 1, 2, 3, 3],
  )
  assert.deepEqual(
    beats.map((s) => s.returned),
    [false, false, false, false, false, true],
  )
  assert.deepEqual(
    beats.map((s) => s.away),
    [false, true, true, true, true, false],
  )
  assert.equal(tableau(4, false, false).returned, false)
  assert.equal(tableau(9, false, false).volleys, 3)
})
test('Aiming at any unserved layer refuses the line. An escort blocks land independently.', () => {
  for (const layer of layers) {
    assert.equal(aim(0.73, laneY(layer)), layer)
    const solo = pressure(departure, layer, false)
    assert.equal(solo.held, layer === 'Space' || layer === 'Air')
    const second = pressure(departure, layer, true)
    assert.equal(second.held, true)
    assert.match(second.extra, /escort/)
    assert.equal(tableau(4, second.held, true).hp, 6)
    assert.equal(tableau(4, second.held, true).returned, false)
  }
  for (const [x, y] of [
    [0.2, 0.62],
    [0.88, 1],
    [0.8, -0.1],
    [1.2, 0.38],
  ])
    assert.equal(aim(x, y), undefined)
  const all = pressure({ ...departure, ore: 3 }, 'Air', true)
  assert.match(all.risk, /3 stored ore/)
  assert.match(all.reach, /air/)
  assert.match(all.extra, /escort/)
})
test('The currently measured home can stop a rehearsal without allowing a payout', () => {
  assert.deepEqual(home(), departure)
  const readings = [
    home({ ore: 1 }),
    home({ mine: { online: true } }),
    home({ refine: { online: true } }),
    home({ visitor: '9-5' }),
    home({}, 6),
    home({}, 5, true),
    home({ powerVerified: false }),
    home({ fleetLocation: '2-35' }),
    home({ fleetStatus: 'away' }),
    home({ structs: [{ ...command, hp: 5 }, artillery] }),
    ...[{ ambit: 'air' }, { locationId: '9-88' }, { online: false }, { built: false }, { hp: 2 }].map((p) =>
      home({ structs: [command, { ...artillery, ...p }] }),
    ),
  ]
  for (const h of readings) {
    const { held, risk } = pressure(h, 'Land', false)
    assert.equal(held, true)
    assert.ok(risk)
    assert.equal(tableau(2, held, false).volleys, 0)
  }
})
test('Stale contacts and unknown readings stay unresolved', () => {
  assert.equal(senseHome(base, false, now, time, 0, false), undefined)
  assert.equal(senseHome(base, true, now, 'absent', 0, false), undefined)
  assert.equal(senseHome(base, true, now, new Date(now - 20001).toISOString(), 0, false), undefined)
  for (const patch of [
    { ore: -1 },
    { ore: NaN },
    { observedAt: now + 1 },
    { observedAt: now - 105000 },
    { mine: {} },
    { refine: {} },
    { planetId: '' },
  ])
    assert.equal(home(patch), undefined)
  assert.equal(pressure(undefined, 'Land', false).held, true)
})
