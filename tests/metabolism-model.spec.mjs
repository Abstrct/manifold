import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const memory = new Map()
const modules = {
  './network': { LCD: 'offline.invalid' },
  './orders/protocol': { CHAIN: 'test-only' },
  react: {},
  './campaign': {},
  './conductor-build': {},
  './strategy': {},
  './shifts': {},
  './instinct-watch': {},
}
for (const name of [
  'energy-path',
  'ore-memory',
  'metabolism-model',
  'collective',
  'last-ore',
  'energy',
  'conductor',
  'metabolism-scope',
]) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(outputText, ['exports', 'require', 'localStorage'])(
    api,
    (path) => {
      const dep = modules[path]
      assert.ok(dep, path)
      return dep
    },
    { getItem: (key) => memory.get(key) ?? null },
  )
  modules['./' + name] = api
}
const { observeWorld, predict, measureWindows, byHunger, tendRule, gentleWatch } = modules['./metabolism-model']
const now = Date.UTC(2026, 11, 29, 3, 0)
const clock = new Date(now).toISOString()
const planetId = '2-136728'
const profile = {
  id: '1-16084',
  planetId,
  planetName: 'Mira',
  height: 870,
  observedAt: now - 500,
  deadline: Date.UTC(2026, 11, 30) / 1000,
  windowSeconds: 86400,
  ore: 1,
  planetOre: 5,
  alpha: 0,
  mine: { structId: '5-1', required: 3, progress: 0, solvedToday: false, online: false },
  refine: { structId: '5-2', required: 6, progress: 1, solvedToday: true, online: false },
  structs: [14, 15].map((type, i) => ({ id: '5-' + (i + 1), type, hp: 5, built: true, locationId: planetId })),
}
const see = (body = profile, history = [], keep = false, at = now) =>
  observeWorld({ id: body.id, slot: 2, name: '2-136728', body }, history, at, new Date(at).toISOString(), keep)
test('Mira’s 1/6 and one stored ore project five further daily credits, never a second step today', () => {
  const original = structuredClone(profile)
  const world = see()
  assert.equal(world.name, 'Mira')
  assert.equal(world.path.first, 5)
  assert.equal(world.path.turns[0].marks.refine, 'kept')
  assert.equal(world.path.turns[0].refine, 1)
  assert.equal(world.path.turns[1].tone, 'paired')
  assert.equal(world.path.turns[5].grams, 1)
  assert.equal(world.path.turns[5].starts, Date.UTC(2027, 0, 3))
  assert.equal(world.path.turns[5].tone, 'refined')
  assert.equal(world.path.turns.length, 14)
  assert.equal(predict(profile, false, 0).first, 5)
  assert.equal(predict(profile, false, 1).first, 7)
  assert.deepEqual(profile, original)
  assert.equal(world.cells[0].matchedGram, false)
  assert.equal(measureWindows([world], now).latest.paired, 0)
  assert.equal(measureWindows([world], now).alpha, 0)
  assert.deepEqual(tendRule(world, 100), { reserve: 100, mode: 'refine', first: 'refine', windows: 6 })
})
test('astride a payout, already credited progress at the threshold cannot mint a second gram', () => {
  const paid = { ...profile, alpha: 1, ore: 2, refine: { ...profile.refine, progress: 6 } }
  const path = see(paid).path
  assert.equal(path.turns[0].grams, 0)
  assert.equal(path.turns[1].refine, 1)
  assert.equal(path.first, 6)
  assert.equal(measureWindows([see(paid)], now).latest.paired, 0)
})

test('the path respects missing and damaged rigs, the last ore and a same-window handoff', () => {
  const empty = { ...profile, ore: 0, refine: { ...profile.refine, progress: 0, solvedToday: false } }
  assert.equal(see(empty).path.first, 7)
  assert.equal(see(empty).path.turns[2].stored, 1)
  assert.equal(see(empty).path.turns[2].refine, 1)
  assert.equal(tendRule(see(empty), 75).mode, 'both')
  assert.equal(tendRule(see(empty), 75).windows, 8)
  const promised = see({ ...empty, planetOre: 1 }, [], true)
  assert.equal(promised.path.first, -1)
  assert.equal(promised.path.turns.at(-1).buried, 1)
  assert.equal(tendRule(promised, 75), undefined)
  const broken = see({ ...empty, structs: [{ ...profile.structs[0], hp: 0 }, profile.structs[1]] })
  assert.equal(broken.path.first, -1)
  assert.equal(tendRule(broken, 100), undefined)
  const noRefinery = see({ ...empty, structs: [profile.structs[0]] })
  assert.equal(noRefinery.path.turns.at(-1).grams, 0)
  assert.equal(tendRule(noRefinery, 100).mode, 'mine')
  assert.equal(predict({ ...empty, planetOre: -3 }, false), undefined)
})
test('stale, absent and mismatched bodies do not become live sources or startable watches', () => {
  for (const world of [
    see({ ...profile, observedAt: now - 120000 }),
    see({ ...profile, observedAt: now + 1500 }),
    see({ ...profile, refine: { ...profile.refine, required: 5 } }),
    observeWorld({ id: '1-9', name: 'away', slot: 0, body: profile }, [], now, clock, false),
    observeWorld({ id: profile.id, name: 'away', slot: 0 }, see().cells, now, clock, false),
  ]) {
    assert.equal(world.path, undefined)
    assert.equal(tendRule(world, 100), undefined)
    assert.equal(measureWindows([world], now).live, 0)
  }
  const other = see({ ...profile, id: '1-3' })
  assert.notEqual(other.name, 'Mira')
  assert.ok(byHunger(see(), other) < 0)
})
test('matching grams require adjacent balance evidence, with one credit per hand and window across overlapping watches', () => {
  const start = { ...profile, refine: { ...profile.refine, progress: 5, solvedToday: false } }
  const after = {
    ...start,
    height: 871,
    observedAt: now - 100,
    ore: 0,
    alpha: 1,
    mine: { ...start.mine, progress: 1, solvedToday: true },
    refine: { ...start.refine, progress: 0, solvedToday: true },
  }
  const prior = see(start)
  const paid = see(after, prior.cells)
  const duplicate = see(after)
  const w = measureWindows([prior, paid, duplicate], now)
  assert.deepEqual(w.latest, { observed: 1, mining: 1, refining: 1, paired: 1 })
  assert.deepEqual(w.cumulative, w.latest)
  assert.equal(w.stored, 0)
  assert.equal(w.alpha, 1)
  const reversed = measureWindows([paid, duplicate, prior], now)
  assert.deepEqual(w, reversed)
  for (const delta of [{ ore: 1 }, { alpha: 0 }, { alpha: 2 }, { height: 870 }, { planetId: '2-100' }]) {
    const uncertain = see({ ...after, ...delta }, prior.cells)
    assert.equal(measureWindows([uncertain], now).latest.paired, 0)
    assert.equal(measureWindows([uncertain], now).latest.refining, 1)
  }
  const beyond = measureWindows([paid], now + 86400000 * 14)
  assert.equal(beyond.live, 0)
  assert.equal(beyond.cumulative.observed, 0)
  assert.equal(measureWindows([paid], now - 1000).cumulative.observed, 0)
})
test('the whole-field watch can narrow permissions and keeps stricter limits', () => {
  const raw = { workers: 4, minutes: 80, reserve: 50, patrols: 4, rest: true, frames: 7, first: 'mine' }
  assert.deepEqual(gentleWatch(raw, 125), {
    workers: 2,
    minutes: 30,
    reserve: 125,
    patrols: 0,
    rest: false,
    frames: 0,
    first: 'refine',
  })
  const lower = { ...raw, workers: 1, minutes: 5, reserve: 500 }
  const next = gentleWatch(lower, 10)
  assert.deepEqual([next.workers, next.minutes, next.reserve], [1, 5, 500])
  assert.deepEqual([raw.patrols, raw.frames, raw.rest], [4, 7, true])
  for (const length of [0, -1, 2.5, 15, Infinity]) assert.equal(tendRule(see(), 100, length), undefined)
  assert.equal(tendRule(see(), 100, 14).windows, 14)
  assert.equal(tendRule(see(), -1), undefined)
})

test('single duties bind home, fleet, ownership, permission, active promises, rig and unresolved outcomes up to release', () => {
  const { singleScope } = modules['./metabolism-scope']
  const owner = { playerId: profile.id, address: 'inert', permissions: '6291457' }
  const player = {
    ...profile,
    powerVerified: true,
    capacity: 1000,
    load: 300,
    fleetId: '9-2',
    fleetLocation: profile.planetId,
    fleetStatus: 'onStation',
    refine: { ...profile.refine, solvedToday: false },
  }
  const mind = {
    state: { chainId: 'test-only' },
    identities: [owner],
    tasks: { [player.id]: { name: 'Refining ore' } },
    campaign: { fleets: {}, records: [] },
    chronicle: { records: [] },
    memories: [],
    duties: { plans: {} },
  }
  const rule = tendRule(see(player), 150, 3)
  const until = (player.deadline + 2 * player.windowSeconds) * 1000
  const scope = singleScope(player, owner.address, rule, 2, until, (s) =>
    modules['./conductor'].outstanding(mind, s),
  )
  const permits = (override = {}, source = {}, key = 'refine') =>
    scope.permits({ ...mind, ...source }, { ...player, ...override }, undefined, true, key)
  assert.equal(scope.permits(mind, player), true)
  assert.equal(permits(), true)
  assert.equal(permits({}, {}, 'mine'), false)
  assert.equal(permits({ deadline: player.deadline + player.windowSeconds }), true)
  for (const patch of [
    { fleetLocation: '2-9' },
    { fleetId: '9-3' },
    { fleetStatus: 'away' },
    { visitor: '1-3' },
    { planetId: '2-3' },
    { powerVerified: false },
    { load: 351 },
    { deadline: player.deadline + 3 * player.windowSeconds },
    { structs: [profile.structs[0], { ...profile.structs[1], id: '5-4' }] },
    { structs: [] },
  ])
    assert.equal(permits(patch), false, JSON.stringify(patch))
  for (const source of [
    { state: { chainId: 'different' } },
    { preview: true },
    { identities: [{ ...owner, address: 'other' }] },
    { identities: [{ ...owner, permissions: '1' }] },
    { campaign: { fleets: { [player.id]: { phase: 'scouting' } } } },
    { campaign: { fleets: { [player.id]: { enabled: true } } } },
  ])
    assert.equal(permits({}, source), false, JSON.stringify(source))
  memory.set('structs.echo.pending.inert', 'waiting')
  assert.equal(permits(), false)
  memory.clear()
  mind.chronicle.records.push({ playerId: player.id, label: 'Outcome unknown' })
  assert.equal(permits(), false)
  mind.chronicle.records = []
  const now = Date.now()
  memory.set(
    'echo.collective.pledges',
    JSON.stringify([
      {
        id: 'held',
        playerId: player.id,
        guildId: '0-1',
        target: 'home',
        role: 'Stabilize power',
        watts: 51,
        createdAt: now - 1000,
        expiresAt: now + 200000,
        rehearsal: false,
      },
    ]),
  )
  assert.equal(permits(), false)
  assert.equal(permits({ refine: { ...player.refine, online: true } }), true)
  memory.clear()
})
