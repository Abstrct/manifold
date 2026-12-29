import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { compileFunction } from 'node:vm'

const lib = { './network': {}, './orders/protocol': {} }
for (const name of ['will', 'energy-path', 'birth-model', 'growth']) {
  const { outputText } = ts.transpileModule(
    readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  )
  const api = {}
  compileFunction(outputText, ['exports', 'require'])(api, (path) => lib[path])
  lib['./' + name] = api
}
const { invite, evaluateGrowth, headroom, sameFamily } = lib['./growth']
const t = 1000000
const gate = {
  id: '4-1',
  guild: '0-1',
  count: 2,
  cap: 0,
  capacity: 6000,
  share: 2700,
  load: 0,
  closing: false,
  at: t,
}
const h = {
  id: '1-9',
  slot: 1,
  body: {
    id: '1-9',
    observedAt: t,
    planetId: '2-4',
    capacity: 2700,
    personalCapacity: 0,
    powerVerified: true,
    substationId: '4-1',
    load: 1000,
    mine: { solvedToday: false, structId: '5-4' },
    refine: {},
    deadline: t / 1000 + 10,
  },
  reserved: 300,
  free: 1400,
}
const draft = {
  parent: h.id,
  inherited: 'mine',
  station: gate.id,
  origin: gate.guild,
  name: 'Piper-23',
  minimum: 1075,
  reserve: 400,
  when: 'power',
}
test('a single birth checks the new share against both promises and the body itself', () => {
  const r = invite(draft, [h], t)
  assert.ok(Object.isFrozen(r.family) && Object.isFrozen(r))
  assert.deepEqual(headroom(gate, [h], 1075, 400, t), {
    now: 2700,
    next: 1800,
    pressure: 0,
    sharing: 1,
    holds: [],
  })
  assert.equal(evaluateGrowth(r, [h], gate, t).decision, 'open')
  for (const next of [
    { ...gate, share: 2100 },
    { ...gate, closing: true },
    { ...gate, capacity: NaN },
    { ...gate, at: t - 46000 },
  ])
    assert.equal(evaluateGrowth(r, [h], next, t).decision, 'wait')
  assert.equal(evaluateGrowth(r, [{ ...h, reserved: 402 }], gate, t).decision, 'wait')
  assert.equal(evaluateGrowth(r, [{ ...h, body: { ...h.body, visitor: '9-3' } }], gate, t).decision, 'wait')
  const unfelt = { ...h, body: undefined }
  assert.equal(evaluateGrowth(r, [unfelt], gate, t).decision, 'wait')
  assert.equal(evaluateGrowth(r, [h], { ...gate, id: '4-2' }, t).decision, 'stop')
  assert.equal(evaluateGrowth(r, [h], gate, r.until).decision, 'stop')
  assert.equal(evaluateGrowth(r, [h], gate, t - 1).decision, 'stop')
  assert.equal(evaluateGrowth(r, [h, h], gate, t).decision, 'stop')
  assert.equal(sameFamily(r, ['1-9', '1-3']), false)
})
test('only a newly felt credit on the named machine in this window answers', () => {
  const d = { ...draft, when: 'mine' }
  const rule = invite(d, [h], t)
  const credited = { ...h, body: { ...h.body, observedAt: t + 1, mine: { ...h.body.mine, solvedToday: true } } }
  assert.equal(evaluateGrowth(rule, [h], gate, t).decision, 'wait')
  assert.equal(evaluateGrowth(rule, [credited], gate, t + 1).decision, 'open')
  assert.equal(
    evaluateGrowth(rule, [{ ...credited, body: { ...credited.body, observedAt: t } }], gate, t + 1).decision,
    'wait',
  )
  for (const change of [
    { deadline: 2000 },
    { planetId: '2-7' },
    { mine: { solvedToday: true, structId: '5-5' } },
  ])
    assert.equal(
      evaluateGrowth(rule, [{ ...credited, body: { ...credited.body, ...change } }], gate, t + 2).decision,
      'stop',
    )
  assert.equal(invite(d, [credited], t + 2), undefined)
  assert.equal(invite({ ...draft, when: 'refine' }, [h], t), undefined)
  assert.equal(rule.until, t + 10000)
})
test('a malformed rule cannot take root', () => {
  for (const patch of [
    { parent: '1-5' },
    { when: 'any' },
    { origin: 'other' },
    { name: '1-1' },
    { station: '5-9' },
    { reserve: -1 },
    { minimum: 0 },
  ])
    assert.equal(invite({ ...draft, ...patch }, [h], t), undefined)
  assert.equal(invite(draft, [h, h], t), undefined)
})

test('reconnecting can reorder the same family and a pending draw holds this supply', () => {
  const sibling = { ...h, id: '1-8', body: { ...h.body, id: '1-8' } }
  const r = invite(draft, [h, sibling], t)
  assert.ok(sameFamily(r, [sibling.id, h.id]))
  assert.equal(sameFamily(r, [h.id, h.id]), false)
  assert.equal(evaluateGrowth(r, [sibling, { ...h, task: 'Forming an extractor' }], gate, t).decision, 'wait')
  assert.equal(
    evaluateGrowth(
      r,
      [sibling, { ...h, task: 'Extracting ore', body: { ...h.body, mine: { online: true } } }],
      gate,
      t,
    ).decision,
    'open',
  )
})

test('the new body may inherit any of five specialties, with no rule or order smuggled into the name', () => {
  for (const inherited of ['mine', 'refine', 'guard', 'hunt', 'explore']) {
    assert.equal(invite({ ...draft, inherited }, [h], t)?.inherited, inherited)
  }
  assert.equal(invite({ ...draft, inherited: 'attack' }, [h], t), undefined)
})
