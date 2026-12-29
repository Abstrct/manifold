import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const modules = {}
for (const name of ['sonify', 'vast-field', 'vast-reef']) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(outputText, ['exports', 'require'])(api, (path) => {
    const dependency = modules[path]
    assert.ok(dependency, path)
    return dependency
  })
  modules['./' + name] = api
}
const { point } = modules['./sonify']
const { hearHand, imagine, cluster, inNeed, sweep, prepareCalling, applyCalling } = modules['./vast-field']
const { layOut, nearest } = modules['./vast-reef']
const hand = (slot, body = {}, feel = {}) => ({
  id: '1-' + (slot + 1),
  slot,
  name: '2-' + (slot + 50),
  free: 800,
  body: { id: '1-' + (slot + 1), substationId: '4-1', structs: [], ...body },
  ...feel,
})
test('a silent hand stays on its last supply without becoming eligible or borrowing a power reading', () => {
  const healthy = hearHand(hand(2), true)
  const silent = hearHand(hand(1, {}, { body: undefined, task: 'Extracting ore' }), true, '4-1')
  const absent = hearHand(hand(3, {}, { body: undefined }), true)
  assert.equal(silent.condition, 'missing')
  assert.equal(silent.margin, undefined)
  assert.equal(silent.id, undefined)
  assert.equal(silent.task, 'Unknown')
  const links = cluster([healthy, silent, absent], 'supply')
  assert.equal(links.length, 2)
  const source = links.find((g) => g.voices.includes(healthy))
  assert.equal(source.voices.length, 2)
  assert.equal(source.lead, silent)
  assert.equal(silent.pan, point(1).x / 291)
  assert.equal(inNeed([healthy, silent])[0], silent)
  assert.equal(sweep(links, source, silent)[0].sound, 'lost')
})

test('one chassis reveals the most damaged built unit, while life at home and pressure take priority', () => {
  const structs = [
    { built: false, hp: 0, maxHp: 12, name: 'Unbuilt' },
    { built: true, hp: 5, maxHp: 8, name: 'Frame' },
    { built: true, hp: 2, maxHp: 8, name: 'Wing' },
  ]
  const damaged = hearHand(hand(3, { structs }), true)
  const visitor = hearHand(hand(4, { structs, visitor: '9-34' }, { free: -2 }), true)
  const overload = hearHand(hand(5, { structs }, { free: -20 }), true)
  const thin = hearHand(hand(6, {}, { free: 499.99 }), true)
  const unknown = hearHand(hand(7, {}, { free: undefined }), true)
  const exact = hearHand(hand(8, {}, { free: 500 }), true)
  const built = hearHand(hand(9, {}, { task: 'Building Refinery' }), true)
  assert.equal(damaged.sound, 'damage')
  assert.equal(visitor.component, 'Wing · 2/8 hull')
  assert.equal(built.task, 'Building')
  assert.deepEqual(
    inNeed([unknown, thin, overload, visitor, damaged, built, exact]).map((v) => v.condition),
    ['visitor', 'overload', 'damage', 'unknown', 'thin'],
  )
})

test('512 and 1,024 imagined hands retain every bearing and one break reaches the ear in eight cues or fewer', () => {
  for (const size of [128, 512, 1024]) {
    const all = imagine(size, 'clear')
    const cut = imagine(size, 'silence')
    const strained = imagine(size, 'strain')
    assert.equal(new Set(all.map((v) => v.slot)).size, size)
    assert.equal(inNeed(all).length, 0)
    assert.equal(inNeed(cut).length, 1)
    assert.ok(inNeed(strained).length > 1)
    assert.equal(new Set(inNeed(strained).map((v) => v.supply)).size, 1)
    assert.ok(all.every((v) => v.id === undefined))
    for (const lens of ['bearing', 'supply', 'work']) {
      const groups = cluster(cut, lens)
      const target = inNeed(cut)[0]
      const group = groups.find((g) => g.voices.includes(target))
      const seq = sweep(groups)
      assert.ok(seq.length <= 8 && seq.includes(target))
      assert.deepEqual(
        seq.map((v) => v.pan),
        seq.map((v) => v.pan).sort((a, b) => a - b),
      )
      assert.ok(sweep(groups, group).includes(target))
      assert.equal(group.lead, target)
      assert.equal(
        groups.reduce((n, g) => n + g.voices.length, 0),
        size,
      )
    }
    const many = cluster(
      cut.map((v) => ({ ...v, supply: 'Branch ' + v.slot })),
      'supply',
    )
    const seq = sweep(many)
    assert.ok(seq.length <= 8 && seq.some((v) => v.condition === 'missing'))
  }
})

test('regrouping the same field never moves a hand or crosses its stereo bearing', () => {
  const voices = imagine(1024, 'silence')
  const at = (kind) => layOut(cluster(voices, kind), {}, 360, 280)
  const initial = at('bearing')
  const before = new Map(initial.nerves.map((n) => [n.voice.slot, n]))
  const after = at('supply')
  const all = [...after.nerves].sort((a, b) => a.x - b.x)
  for (const [i, n] of all.entries()) {
    const prior = before.get(n.voice.slot)
    assert.equal(n.x, prior.x)
    assert.equal(n.y, prior.y)
    assert.ok(n.x > 0 && n.x < 360 && n.y > 0 && n.y < 280)
    assert.equal(Math.sign(n.x - 180), Math.sign(n.voice.pan))
    if (i) assert.ok(all[i - 1].voice.pan <= n.voice.pan)
  }
  const root = after.roots[2]
  const target = nearest(after, root.x, root.y, 9)
  assert.equal(target.group, root.group.id)
  assert.equal(target.slot, undefined)
  const n = after.nerves[80]
  assert.equal(nearest(after, n.x, n.y, 9).slot, n.voice.slot)
  assert.equal(nearest(after, -17, -41, 30), undefined)
  const close = layOut(cluster(voices, 'supply'), { group: n.group.id, slot: n.voice.slot }, 360, 280)
  assert.equal(close.nerves.filter((v) => v.active).length, 1)
})

test('future callings respect ownership and presence, and undo preserves intervening edits', () => {
  const mine = hearHand(hand(0), true)
  const other = hearHand(hand(1), true)
  const publicOnly = hearHand(hand(2), false)
  const missing = hearHand(hand(3, {}, { body: undefined }), true)
  const roles = { '1-1': 'guard', '1-8': 'hunt' }
  assert.deepEqual(prepareCalling(imagine(512, 'clear'), roles, 'hunt'), [])
  const changes = prepareCalling([mine, other, publicOnly, missing], roles, 'refine')
  assert.deepEqual(
    changes.map((c) => c.id),
    ['1-1', '1-2'],
  )
  const next = applyCalling(roles, changes)
  assert.deepEqual(next, { '1-1': 'refine', '1-2': 'refine', '1-8': 'hunt' })
  assert.deepEqual(applyCalling(next, changes, true), roles)
  assert.deepEqual(applyCalling({ ...next, '1-1': 'explore', '1-9': 'mine' }, changes, true), {
    '1-1': 'explore',
    '1-8': 'hunt',
    '1-9': 'mine',
  })
  assert.deepEqual(applyCalling(roles, prepareCalling([mine], roles, undefined)), { '1-8': 'hunt' })
  assert.deepEqual(roles, { '1-1': 'guard', '1-8': 'hunt' })
})
