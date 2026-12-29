// Run with node --test tests/strategy.spec.mjs. The strategy receives only
// local observations. Even the guild and surface reads below are fixtures.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('../src/strategy.ts', import.meta.url), 'utf8')
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const load = compileFunction(js.outputText, ['exports', 'require'])
function strategy(reads = {}) {
  const api = {}
  load(api, (id) => {
    assert.ok(['./network', './orders', './orders/protocol'].includes(id))
    return reads
  })
  return api
}
const [me, sibling] = JSON.parse(readFileSync(new URL('../src/echoes.json', import.meta.url)))
const { rankTargets, defaultRaidPolicy, raidHold, raidResult } = strategy()
const context = (patch = {}) => ({
  identities: [{ playerId: me.id }, { playerId: sibling.id }],
  bodies: [me, sibling],
  memories: [],
  lessons: [],
  avoid: [],
  policy: defaultRaidPolicy,
  ...patch,
})
const target = {
  planetId: '2-33',
  ownerId: '1-33',
  guildId: sibling.guildId,
  name: 'Sapphire',
  ore: 12,
  shield: 25,
  cannons: 0,
  away: true,
  score: 0,
  risk: 0,
  reason: '',
}

test('openings require a powered fleet at home and an unoccupied rival world', () => {
  assert.equal(raidHold(me, defaultRaidPolicy), null)
  for (const change of [
    { visitor: '9-8' },
    { fleetStatus: 'away' },
    { load: me.capacity + 1 },
    { structs: [] },
  ]) {
    assert.ok(raidHold({ ...me, ...change }, defaultRaidPolicy))
  }
  assert.equal(raidHold({ ...me, load: me.capacity, charge: 0 }, defaultRaidPolicy), null)
  assert.ok(raidHold(me, { ...defaultRaidPolicy, risk: NaN }))
  const blocked = (patch = {}, ctx = {}) => rankTargets(me, [{ ...target, ...patch }], context(ctx))[0].blocked
  assert.equal(blocked(), undefined)
  assert.ok(blocked({ guildId: me.guildId }))
  assert.ok(blocked({ ownerId: sibling.id }))
  assert.ok(blocked({ planetId: me.planetId }))
  assert.ok(blocked({ occupied: true }))
  assert.ok(blocked({ guarded: true, away: false }))
  assert.ok(blocked({}, { avoid: [target.planetId] }))
  assert.ok(
    blocked(
      {},
      { memories: [{ id: 'recon.2-44', playerId: target.ownerId, planetId: '2-44', label: 'World · Ally' }] },
    ),
  )
  assert.ok(blocked({}, { lessons: [{ target, height: me.height - 1, ore: 8, outcome: 'won' }] }))
  assert.ok(blocked({}, { policy: { ...defaultRaidPolicy, minOre: 20 } }))
  assert.ok(blocked({}, { policy: { ...defaultRaidPolicy, risk: 0 } }))
})

test('policy changes rank the same observations without drift and use shared outcomes', () => {
  const riskier = { ...target, planetId: '2-44', ownerId: '1-44', shield: 225, ore: 250, cannons: 1 }
  const book = [target, riskier]
  const ctx = (yieldBias) => context({ policy: { ...defaultRaidPolicy, risk: 100, yieldBias } })
  const cautious = rankTargets(me, book, ctx(0))
  const hungry = rankTargets(me, cautious, ctx(100))
  assert.equal(cautious[0].planetId, target.planetId)
  assert.equal(hungry[0].planetId, riskier.planetId)
  assert.deepEqual(rankTargets(me, hungry, ctx(0)), cautious)
  assert.equal(target.score, 0)
  const learned = (outcome, ore) =>
    rankTargets(
      me,
      [target],
      context({
        lessons: [
          { target: { ...target, ownerId: '1-50', planetId: '2-50' }, height: me.height - 100, ore, outcome },
        ],
      }),
    )[0]
  const base = rankTargets(me, [target], context())[0]
  assert.ok(learned('won', 12).risk < base.risk)
  assert.ok(learned('won', 0).risk > base.risk)
  assert.ok(learned('lost', 0).risk > base.risk)
  assert.match(learned('lost', 0).reason, /past raid/)
  const exposed = { ...me, ore: 120, load: me.capacity - 10 }
  assert.ok(rankTargets(exposed, [target], context())[0].risk > base.risk)
})

test('a guard falling never opens a second line for this hand or a sibling before cycle 300', async () => {
  const event = {
    playerId: sibling.id,
    world: target.planetId,
    rival: target.ownerId,
    name: target.name,
    departure: 2000,
    height: 2020,
    shots: 3,
    outcome: 'won',
    ore: 2,
  }
  const base = rankTargets(me, [target], context())[0]
  assert.equal(base.blocked, undefined)
  for (const [i, outcome] of ['won', 'won', 'lost', 'withdrew'].entries())
    for (const playerId of [me.id, sibling.id]) {
      const guarded = [{ ...event, outcome, playerId, ore: i ? 0 : 2 }]
      const rank = (delta, patch = {}, more = {}) =>
        rankTargets(
          { ...me, height: event.height + delta },
          [{ ...target, ...patch }],
          context({ guarded, ...more }),
        )[0]
      for (const patch of [{}, { planetId: '2-992' }, { ownerId: '1-992' }]) {
        for (const delta of [-12, 0, 1, 299]) {
          const wait = rank(delta, patch)
          assert.equal(wait.blocked, 'Recent ambush return')
          assert.equal(wait.constraint, wait.blocked)
          assert.equal(wait.score, 0)
          assert.equal(wait.risk, base.risk)
          assert.deepEqual(wait.learned, base.learned)
        }
        assert.equal(rank(300, patch).blocked, undefined)
      }
      assert.equal(rank(299, { planetId: '2-992', ownerId: '1-992' }).blocked, undefined)
      assert.equal(rank(299, { guarded: true, away: false }).blocked, 'Recent ambush return')
      assert.equal(rank(300, { guarded: true, away: false }).blocked, 'Command Ship on station')
      assert.equal(rank(299, {}, { avoid: [target.planetId] }).blocked, 'Already targeted')
      assert.equal(rank(299, { guildId: me.guildId }).blocked, 'My guild')
      assert.equal(rank(299, {}, { replay: true }).blocked, undefined, 'no rewriting an older reading')
      const prior = rank(299)
      assert.equal(
        rank(302, prior, { replay: true }).blocked,
        prior.blocked,
        'held readings remain held in replay',
      )
      assert.equal(rank(302, prior).blocked, undefined, 'a fresh ranking reads the new cycle')
      assert.equal(
        rank(302, {}, { lessons: [{ target, height: 2050, ore: 4, outcome: 'won' }] }).blocked,
        'Recent encounter',
        'a more recent ordinary lesson still applies',
      )
    }
  let sensed = 0
  const { findTargets } = strategy({
    guildRead: async () => [
      { id: target.ownerId, planet_id: '2-994', ore: '40', under_attack: '0' },
      { id: '1-998', planet_id: target.planetId, ore: '40', under_attack: '0' },
    ],
    lcd: async () => {
      sensed++
      throw Error('Should not read a held rival')
    },
  })
  assert.deepEqual(await findTargets({ ...me, height: 2319 }, context({ guarded: [event] })), [])
  assert.equal(sensed, 0)
})

const owner = () => ({
  Player: { id: '1-33', planetId: '2-33', guildId: sibling.guildId, fleetId: '9-33' },
  gridAttributes: { ore: '12' },
})
test('scouting checks stored ore against the actual owner and rechecks the returning flagship', async () => {
  const world = { id: '2-33', owner: '1-33', status: 'active', ore: 999, shield: 25, visitor: '', structs: [] }
  const fleet = { id: '9-33', owner: '1-33', status: 'away', locationId: '2-20', commandStruct: '5-33' }
  const { findTargets, recheckTarget } = strategy({
    guildRead: async (path, actor) => {
      assert.equal(actor, me.id)
      assert.match(path, /rival_guilds_only=1/)
      return [{ id: '1-33', planet_id: '2-33', ore: '90', under_attack: '0' }]
    },
    scoutPlanet: async (id) => {
      assert.equal(id, world.id)
      return world
    },
    lcd: async (path) => {
      if (path === '/structs/player/1-33') return owner()
      if (path === '/structs/fleet/9-33') return { Fleet: fleet }
      assert.equal(path, '/structs/struct/5-33')
      return {
        Struct: { id: '5-33', owner: '1-33', locationId: '9-33', type: 1 },
        structAttributes: { isBuilt: true, isOnline: true, isDestroyed: false },
      }
    },
  })
  const candidates = await findTargets(me, context())
  assert.equal(candidates.length, 1)
  assert.equal(candidates[0].ore, 12)
  assert.equal(candidates[0].blocked, undefined)
  Object.assign(fleet, { status: 'onStation', locationId: world.id })
  assert.ok((await recheckTarget(me, target, context())).blocked)
  world.owner = '1-100'
  assert.equal(await recheckTarget(me, target, context()), null)
})

const win = {
  category: 'raid_status',
  planet_id: '2-33',
  block_height: '150',
  detail_json: { planet_id: '2-33', fleet_id: me.fleetId, status: 'raidSuccessful', seized_ore: '6' },
}
test('raid outcomes require the exact planet, fleet, cycle and measured yield', () => {
  const outcome = (events) => raidResult(events, me.fleetId, '2-33', 100)
  const invalid = [
    { ...win, planet_id: '2-3' },
    { ...win, block_height: 100 },
    { ...win, detail_json: { ...win.detail_json, fleet_id: me.fleetId + '1' } },
    { ...win, detail_json: { ...win.detail_json, planet_id: '2-3' } },
    { ...win, detail_json: { ...win.detail_json, seized_ore: undefined } },
  ]
  assert.equal(outcome(invalid), null)
  assert.equal(outcome([win]).ore, 6)
  assert.equal(outcome([{ ...win, detail_json: { ...win.detail_json, seized_ore: '0' } }]).action, 'won')
  for (const [status, action] of [
    ['attackerDefeated', 'lost'],
    ['attackerRetreated', 'withdrew'],
    ['demilitarized', 'withdrew'],
  ]) {
    assert.equal(
      outcome([{ ...win, detail_json: null, detail: JSON.stringify({ ...win.detail_json, status }) }]).action,
      action,
    )
  }
})

test('only the front fleet at a live opening may finish and only a terminal report closes it', async () => {
  const fleet = { id: me.fleetId, owner: me.id, status: 'away', locationId: '2-33', locationListForward: '' }
  const work = {
    category: 'raid',
    objectId: me.fleetId,
    planetId: '2-33',
    status: 'waiting',
    height: '109',
    firstLegalHeight: '119',
    proofVersion: 1,
  }
  const world = { id: '2-33', owner: '1-33', status: 'active', locationListStart: me.fleetId }
  const reports = []
  const { inspectRaid } = strategy({
    guildRead: async (path, actor) => {
      assert.equal(actor, me.id)
      assert.ok(path.includes('since_height=100'))
      return reports
    },
    lcd: async (path) => {
      if (path === '/structs/fleet/' + me.fleetId) return { Fleet: fleet }
      if (path === '/structs/planet/2-33') return { Planet: world }
      if (path === '/structs/work/raid/' + me.fleetId) return work
      assert.equal(path, '/structs/player/1-33')
      return owner()
    },
  })
  const act = async (body = me, ctx = context()) => (await inspectRaid(body, target, 100, ctx)).action
  assert.equal(await act(), 'wait')
  assert.equal(await act(me, context({ withdraw: true })), 'recall')
  assert.equal(await act({ ...me, powerVerified: false }, context({ withdraw: true })), 'unknown')
  fleet.locationId = '2-45678'
  assert.equal(await act(me, context({ withdraw: true })), 'unknown')
  fleet.locationId = target.planetId

  assert.equal(await act(me, context({ policy: { ...defaultRaidPolicy, risk: 0 } })), 'recall')
  work.displayedShield = '225'
  assert.equal(await act(), 'recall')
  work.displayedShield = '25'
  Object.assign(work, { status: 'eligible', height: '119' })
  assert.equal(await act(), 'finish')
  assert.equal(await act({ ...me, visitor: '9-9' }), 'recall')
  assert.equal(
    await act(
      me,
      context({ memories: [{ id: 'recon.2-33', label: 'World · Ally', planetId: target.planetId }] }),
    ),
    'recall',
  )
  fleet.locationListForward = '9-99'
  assert.equal(await act(), 'recall')
  fleet.locationListForward = ''
  work.status = 'closed'
  assert.equal(await act(), 'recall')
  work.status = 'eligible'
  work.objectId = '9-20'
  assert.equal(await act(), 'unknown')
  Object.assign(fleet, { status: 'onStation', locationId: me.planetId })
  assert.equal(await act({ ...me, height: 104 }), 'wait')
  assert.equal(await act(), 'unknown')
  reports.push(win)
  assert.equal(await act(), 'won')
  const missing = strategy({
    lcd: async () => {
      throw Error('Signal lost')
    },
  })
  assert.equal((await missing.inspectRaid(me, target, 100, context())).action, 'unknown')
})
