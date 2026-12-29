import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const modules = { './network': {}, './orders': {}, './orders/protocol': {} }
for (const file of ['strategy', 'rival']) {
  const source = readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const result = {}
  compileFunction(outputText, ['exports', 'require'])(result, (id) => {
    assert.ok(id in modules, id)
    return modules[id]
  })
  modules['./' + file] = result
}
const {
  rehearsal,
  freeze,
  restore,
  duel,
  opening,
  guard,
  publicSight,
  trials,
  puzzle,
  archive,
  question,
  cloud,
  inspect,
  evidence,
  richest,
  hold,
} = modules['./rival']
const { policy, worlds } = rehearsal
const [mira, leto] = worlds
test('a memory admits public evidence only, has no outcome and cannot drift with the caller', () => {
  const doctrine = { ...policy, hidden: 'secret' }
  const copy = { ...mira, reason: 'not a fact', blocked: 'future', inventory: {}, guardDuty: true }
  const frame = freeze('worlds', 1, doctrine, [copy, leto, mira])
  copy.ore = 0
  doctrine.risk = 0
  assert.equal(frame.worlds.length, 2)
  assert.equal(frame.worlds[0].ore, mira.ore)
  assert.equal(frame.policy.risk, policy.risk)
  assert.equal(frame.policy.hidden, undefined)
  assert.equal(frame.worlds[0].inventory, undefined)
  assert.equal(frame.worlds[0].blocked, undefined)
  assert.equal(frame.worlds[0].reason, undefined)
  assert.equal(frame.worlds[0].guardDuty, undefined)
  assert.throws(() => (frame.worlds[0].ore = 0), TypeError)
  assert.deepEqual(restore(JSON.parse(JSON.stringify(frame))), frame)
  assert.equal(restore({ ...frame, worlds: [null] }), undefined)
  assert.equal(restore({ ...frame, worlds: [{ ...mira, shield: -1 }] }), undefined)
  assert.equal(restore({ ...frame, policy: { ...policy, risk: 105 } }), undefined)
})
test('both views repeat the frozen opening, return closes it only after the commitment', () => {
  const before = duel(rehearsal)
  assert.equal(before.planned.name, 'Mira')
  assert.equal(before.denied, false)
  const defended = duel(rehearsal, mira.planetId)
  assert.equal(defended.planned.name, 'Mira')
  assert.equal(defended.denied, true)
  assert.match(defended.final.blocked, /Command Ship/)
  assert.notEqual(defended.next?.planetId, mira.planetId)
  assert.deepEqual(defended, duel(rehearsal, mira.planetId))
  assert.deepEqual(before, duel(rehearsal))
  assert.deepEqual(defended, duel(rehearsal, mira.planetId, defended.planned.planetId))
  const other = duel(rehearsal, mira.planetId, defended.next.planetId)
  assert.equal(other.denied, false)
  assert.equal(duel(rehearsal, undefined, worlds[3].planetId).planned, undefined)
  assert.equal(duel(freeze('worlds', 10, { ...policy, minOre: 100 }, worlds)).planned, undefined)
})
test('a direct sight expires and never contains a production ledger, ally mark, or action', () => {
  const p = {
    id: '1-4',
    planetId: '2-3',
    planetName: 'A',
    ore: 3,
    planetOre: 7,
    shield: 25,
    fleetId: '9-1',
    fleetStatus: 'onStation',
    fleetLocation: '2-3',
    visitor: '',
    observedAt: 1000,
    charge: 9,
    refine: { progress: 4 },
    ally: true,
    action: 'return',
    structs: [
      { type: 1, locationId: '9-1', built: true, online: true, hp: 5 },
      { type: 19, locationId: '2-3', built: true, online: true, hp: 4 },
    ],
  }
  const sight = publicSight(p, 1005)
  assert.equal(sight.guarded, true)
  assert.equal(sight.cannons, 1)
  for (const k of ['charge', 'refine', 'ally', 'action', 'structs']) assert.equal(Object.hasOwn(sight, k), false)
  assert.equal(publicSight({ ...p, fleetLocation: '2-8' }, 1005), undefined)
  assert.equal(publicSight(p, 91001), undefined)
  assert.equal(publicSight(p, 990), undefined)
  assert.equal(publicSight({ ...p, observedAt: NaN }, 1000), undefined)
  assert.equal(publicSight({ ...p, structs: [{ ...p.structs[0], online: undefined }] }, 1000), undefined)
  assert.equal(publicSight({ ...p, fleetLocation: '2-8', fleetStatus: 'away' }, 1005).guarded, false)
})
test('a suggested defence must beat the baseline on unseen formations', () => {
  const seed = 421
  const answer = trials(policy, 'predict', seed)
  assert.deepEqual(trials(policy, 'predict', seed), answer)
  assert.notDeepEqual(trials(policy, 'predict', seed + 1), answer)
  assert.equal(answer.fights.length, 8)
  assert.equal(guard(rehearsal, 'predict'), opening(rehearsal).find((t) => !t.blocked).planetId)
  assert.ok(answer.fights.every((f) => !worlds.some((w) => w.planetId === f.threat)))
  assert.equal(trials(policy, 'rich', seed).pass, false)
  assert.equal(trials({ ...policy, risk: 0 }, 'predict', seed).pass, false)
  assert.equal(answer.pass, true)
  assert.ok(answer.after > answer.before)
})
test('a single hidden guard can settle more decisions than asking the richest first', () => {
  const scene = puzzle(rehearsal)
  const rich = richest(scene)
  assert.equal(scene.questions[rich].world.name, 'Leto')
  const [first] = scene.questions
  const one = inspect(scene, 0, evidence(first))
  const other = inspect(scene, rich, evidence(scene.questions[rich]))
  assert.deepEqual(one.before, other.before)
  assert.ok(one.settled > other.settled)
  assert.ok(one.closed > other.closed)
  assert.equal(one.opened, 0)
  assert.ok(one.after.every((s, i) => [...s].every((k) => one.before[i].has(k))))
  const late = inspect(scene, 0, evidence(first, { ...mira, away: false, guarded: true }))
  assert.ok(late.after.every((set) => !set.has(mira.planetId)))
  assert.ok(late.closed > 0)
})
test('a hard hold can be learned. A vanished sight spends the read and settles nothing', () => {
  const scene = puzzle(freeze('worlds', 100, policy, [mira]))
  const q = scene.questions[0]
  const caught = inspect(scene, 0, evidence(q, { ...mira, away: false, guarded: true }))
  assert.ok(caught.after.every((set) => set.size === 1 && set.has(hold)))
  assert.ok(caught.holds > 0)
  const missing = evidence(q, { ...mira, ownerId: '1-1' })
  assert.equal(missing, undefined)
  assert.equal(evidence(q, { ...mira, planetId: '2-1' }), undefined)
  for (const answer of [missing, { fact: 'visitor', occupied: true }]) {
    const silence = inspect(scene, 0, answer)
    assert.equal(silence.closed, 0)
    assert.equal(silence.settled, 0)
    assert.deepEqual(silence.before, silence.after)
  }
})
test('the archived puzzle is blind to destination and outcome, even with identical prior signals', () => {
  const actor = {
    id: '1-11',
    planetId: '2-33',
    fleetId: '9-5',
    fleetStatus: 'onStation',
    fleetLocation: '2-33',
    ore: 0,
    capacity: 800,
    load: 75,
    refine: {},
    mine: {},
    structs: [{ type: 1, locationId: '9-5', built: true, online: true, hp: 6, maxHp: 6 }],
  }
  const x = {
    ...mira,
    away: false,
    guarded: true,
    constraint: 'Command Ship on station',
    blocked: 'Command Ship on station',
  }
  const f = { actor, policy, options: [x, leto], destination: mira.planetId, report: { ore: 500 } }
  const original = archive(f)
  const reversed = archive({ ...f, options: [leto, x], destination: '2-1', report: { ore: 0 } })
  assert.deepEqual(original, reversed)
  assert.equal(original.questions[0].world.planetId, leto.planetId)
  assert.equal(original.questions[1].constraint, undefined)
  assert.equal(Object.hasOwn(original, 'report'), false)
  const hidden = { ...original, questions: [original.questions[0], question(mira, 'guard')] }
  assert.deepEqual(cloud(hidden), cloud(original))
  assert.ok(cloud(original).some((s) => s.has(mira.planetId)))
  const result = inspect(original, 1, evidence(original.questions[1]))
  assert.ok(result.after.every((s) => !s.has(mira.planetId)))
  assert.equal(archive({ ...f, options: [{ ...x, partialSurface: true }] }), undefined)
  const allies = archive({ ...f, options: [{ ...x, constraint: 'My guild' }] })
  assert.ok(cloud(allies).every((s) => s.has(hold) && s.size === 1))
})
