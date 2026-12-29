import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const modules = {}
for (const name of ['sonify', 'vast-field', 'vast-reef', 'vast-stars']) {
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
const {
  hearHand,
  hearField,
  imagine,
  cluster,
  inNeed,
  sweep,
  nearby,
  callingScope,
  prepareCalling,
  applyCalling,
} = modules['./vast-field']
const { layOut, nearest, refocus, shimmer } = modules['./vast-reef']
const { decodeStars, additions, members, compare, groupOf } = modules['./vast-stars']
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

test('calling scope follows Instinct order and distinguishes silence from the size of the watch', () => {
  const ids = Array.from({ length: 1024 }, (_, i) => '1-' + (i + 1))
  const voices = [
    hearHand(hand(127), true),
    hearHand(hand(0, {}, { body: undefined }), true),
    hearHand(hand(128), true),
  ]
  const scope = callingScope(voices, ids, 128)
  assert.equal(scope.silent, 1)
  assert.equal(scope.outside, 1)
  assert.deepEqual(
    scope.eligible.map((v) => v.id),
    ['1-128'],
  )
  assert.deepEqual(callingScope(voices, ids.reverse(), 128).eligible, [])
})

test('a 1,024 hand reading keeps the same field when only the sensor clock advances', () => {
  const make = (revision) =>
    Array.from({ length: 1024 }, (_, slot) => hand(slot, { observedAt: revision, charge: revision }))
  const sources = new Map([['1-701', '4-9']])
  const first = hearField(make(1), true, sources, [])
  assert.equal(hearField(make(2), true, sources, first), first)
  const changed = make(3)
  changed[700].body.id = '1-9'
  changed[900].free = -12
  const second = hearField(changed, true, sources, first)
  assert.equal(second.filter((v, i) => v !== first[i]).length, 2)
  assert.equal(second[700].condition, 'missing')
  assert.equal(second[700].supply, '4-9')
  assert.equal(second[700].id, undefined)
  assert.equal(second[900].sound, 'power')
  const field = hearField(changed, false, sources, second)
  assert.ok(field.every((v) => !v.id && !v.subject))
})

test('a narrow bearing still has eight witnesses and one silence reaches the ear', () => {
  const field = imagine(1024, 'clear').filter((v) => v.pan < -0.96)
  assert.ok(field.length > 64)
  field[8] = { ...field[8], condition: 'missing', sound: 'lost', task: 'Unknown' }
  const [group] = cluster(
    field.map((v) => ({ ...v, supply: '4-1' })),
    'supply',
  )
  const answers = sweep([group], group)
  assert.equal(answers.length, 8)
  assert.ok(answers.some((v) => v.slot === field[8].slot))
  assert.ok(answers.every((v, i) => !i || v.pan >= answers[i - 1].pan))
  assert.equal(nearby(answers, answers[7].slot, 1), answers[0])
  assert.equal(nearby(answers, answers[0].slot, -1), answers[7])
  assert.equal(nearby([], undefined, 1), undefined)
})

test('as the roster grows each hand stays put and focus only touches chosen strands', () => {
  const field = imagine(1024, 'clear')
  for (const size of [
    [320, 230],
    [1440, 540],
  ]) {
    const small = layOut(cluster(field.slice(0, 33), 'supply'), {}, ...size)
    const all = layOut(cluster(field, 'work'), {}, ...size)
    const positions = new Map(all.nerves.map((n) => [n.voice.slot, [n.x, n.y]]))
    for (const n of small.nerves) assert.deepEqual(positions.get(n.voice.slot), [n.x, n.y])
    const chosen = [0, 14, 21, 32, 1002]
    refocus(all, { held: chosen })
    const active = all.nerves.filter((n) => n.active)
    assert.deepEqual(
      active.map((n) => n.voice.slot).sort((a, b) => a - b),
      chosen,
    )
    assert.ok(all.roots.every((r) => r.active === active.some((n) => n.end === r)))
    refocus(all, { held: [] })
    assert.ok(all.roots.every((r) => !r.active))
    refocus(all, {})
    assert.ok(all.nerves.every((n) => n.active))
  }
})

test('a remembered worker leaves its old rim without restarting flow through a silent place', () => {
  const strokes = [],
    sparks = []
  let dash = []
  const c = {
    clearRect() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    lineTo() {},
    arc() {},
    setLineDash(next) {
      dash = next
    },
    createRadialGradient() {
      return { addColorStop() {} }
    },
    fillRect(...path) {
      if (typeof this.fillStyle === 'string') sparks.push(path)
    },
    stroke() {
      if (dash.length) strokes.push(this.strokeStyle)
    },
  }
  const lost = hearHand(hand(0, {}, { body: undefined }), true)
  const scene = layOut(cluster([lost], 'work'), {}, 360, 220)
  shimmer(c, scene, 0, 0, undefined, 'active')
  assert.deepEqual(strokes, Array(2).fill(modules['./vast-field'].colors.active))
  assert.deepEqual(sparks, [])
  assert.deepEqual(dash, [])
})

test('keeping a constellation is all or nothing and never admits imagined or public hands', () => {
  const voices = Array.from({ length: 9 }, (_, slot) => hearHand(hand(slot), true))
  const full = additions([], voices, 123)
  assert.match(full.reason, /smaller/)
  assert.deepEqual(full.extra, [])
  assert.equal(additions([], [voices[0], voices[0]], 123).extra.length, 1)
  assert.match(additions([], [voices[0], { ...voices[1], slot: 0 }], 123).reason, /changed/)
  const { extra } = additions([], voices.slice(0, 8), 123)
  assert.equal(extra.length, 8)
  assert.match(additions(extra, [voices[8]], 124).reason, /eight/)
  assert.match(additions(extra, [voices[0]], 124).reason, /Already/)
  assert.match(additions(extra, [{ ...voices[8], slot: 5 }], 124).reason, /changed/)
  for (const v of [hearHand(hand(0), false), imagine(128, 'clear')[0]]) {
    assert.deepEqual(additions([], [v], 124).extra, [])
  }
  const silent = hearHand(hand(5, {}, { body: undefined }), true)
  const mark = additions([], [silent], 125).extra
  assert.equal(mark[0].condition, 'missing')
  assert.deepEqual(prepareCalling(groupOf(members(mark, [silent])).voices, {}, 'mine'), [])
})

test('remembered places validate owner, date, vocabulary and uniqueness without persisting private material', () => {
  const owner = '1-1'
  const [a, b] = additions([], [hearHand(hand(0), true), hearHand(hand(1), true)], 200).extra
  const packet = { owner, v: 1, stars: [a, b] }
  assert.deepEqual(decodeStars({ ...packet, stars: [{ ...a, name: 'secret', private: 'xxx' }, b] }, owner, 200), [
    a,
    b,
  ])
  assert.equal(decodeStars(packet, owner, 199), undefined)
  assert.equal(decodeStars(packet, '1-2', 200), undefined)
  assert.equal(decodeStars({ ...packet, v: 2 }, owner, 200), undefined)
  for (const patch of [
    { id: a.id },
    { slot: a.slot },
    { slot: -1 },
    { id: '7-1' },
    { condition: '__proto__' },
    { condition: 'missing' },
    { task: 'Patrol?' },
    { at: NaN },
    { supply: '1-5' },
  ]) {
    assert.equal(decodeStars({ ...packet, stars: [a, { ...b, ...patch }] }, owner, 200), undefined)
  }
})

test('two passes compare the same bearings, silence missing marks and exclude a new occupant', () => {
  const first = [
    hearHand(hand(0, {}, { task: 'Mining ore' }), true),
    hearHand(hand(1), true),
    hearHand(hand(2), true),
  ]
  const saved = additions([], first, 21).extra
  const now = [
    hearHand(hand(0, { substationId: '4-3' }, { task: 'Refining ore' }), true),
    hearHand(hand(12, {}, { slot: 1 }), true),
    hearHand(hand(2, {}, { body: undefined }), true),
    hearHand(hand(1, {}, { slot: 12 }), true),
  ]
  const list = members(saved, now)
  assert.ok(list.every((m) => m.changed))
  assert.equal(list.find((m) => m.saved.id === '1-2').located, false)
  assert.equal(list.find((m) => m.saved.id === '1-3').located, true)
  const [old, current] = compare(list)
  assert.deepEqual(
    current.voices.map((v) => v.slot),
    old.voices.map((v) => v.slot),
  )
  assert.ok(old.voices.every((v) => !v.id && !v.subject))
  assert.equal(old.voices.find((v) => v.slot === 0).sound, 'mine')
  assert.equal(current.voices.find((v) => v.slot === 0).sound, 'refine')
  assert.equal(current.voices.filter((v) => v.sound === 'lost').length, 2)
  assert.deepEqual(
    prepareCalling([...current.voices, ...current.voices], {}, 'mine').map((v) => v.id),
    ['1-1'],
  )
  const other = { label: 'Other branch', voices: [now[3]] }
  const [held, here] = compare(list, other)
  assert.deepEqual(held.voices, current.voices)
  assert.equal(here, other)
  assert.deepEqual(compare([]), [])
})
