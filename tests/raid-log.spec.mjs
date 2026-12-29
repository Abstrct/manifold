import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

// No order code, network, browser, credentials or recorded live sessions.
function load(name, modules = {}) {
  const source = readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  })
  const out = {}
  compileFunction(outputText, ['exports', 'require'])(out, (id) => modules[id] || {})
  return out
}
const strategy = load('strategy.ts')
const { defaultRaidPolicy, rankTargets, raidHold } = strategy
const log = load('raid-log.ts', { './strategy': strategy })
const { capture, replay, stances, review, appraisal, branches, delayBand } = log
const { story } = load('replay.tsx', { './strategy': strategy, './raid-log': log })
const [me, sibling] = JSON.parse(readFileSync(new URL('../src/echoes.json', import.meta.url)))
const rivals = [
  ['Lumen', 6, 25, 0, false],
  ['Morrow', 94, 140, 2, true],
  ['Delta', 31, 60, 1, true],
  ['Pale', 180, 125, 1, false],
  ['Iris', 14, 40, 0, true],
].map(([name, ore, shield, cannons, away], i) => ({
  ownerId: '1-' + (i + 30),
  planetId: '2-' + (i + 30),
  ore,
  shield,
  cannons,
  away,
  guarded: i === 3,
  name,
  observedAt: 1_000,
}))
const context = (patch = {}) => ({
  policy: defaultRaidPolicy,
  avoid: [],
  lessons: [],
  memories: [],
  identities: [],
  bodies: [me, sibling],
  ...patch,
})
const version = { id: 'v0', time: 1000, playerId: me.id, policy: defaultRaidPolicy }

test('Vesper guards the final step. Caelum replays 4/31 as poor yield. Three tactics diverge on the same readings', () => {
  const [caelum, vesper, sweep] = story(me, rivals)
  assert.equal(caelum.report.ore, 4)
  assert.equal(caelum.report.cycles, 83)
  assert.equal(caelum.options[0].name, 'Delta')
  assert.equal(caelum.options[0].ore, 31)
  assert.ok(caelum.report.nextRisk > caelum.options[0].risk)
  assert.match(appraisal(caelum), /less than half/)
  assert.match(appraisal(vesper), /refinery/)
  assert.ok(vesper.options.every((t) => t.blocked && !t.score))
  const alternatives = Object.values(stances).map((p) => replay(sweep, { ...sweep.policy, ...p }))
  assert.deepEqual(
    alternatives.map((rows) => rows[0].name),
    ['Lumen', 'Delta', 'Morrow'],
  )
  for (const list of alternatives) assert.equal(list.find((t) => t.name === 'Pale').score, 0)
  assert.match(appraisal({ ...caelum, report: undefined, disposition: 'unknown' }), /unknown/)
  assert.equal(replay(vesper, { ...vesper.policy, protectRefinery: false, risk: 100 })[0].blocked, undefined)
  assert.deepEqual([25, 212, 225].map(delayBand), ['18 cycles', '96 cycles', '101 cycles'])
  assert.equal(branches(caelum.actor, caelum.options[0]).length, 6)
})

test('frozen constraints, hull and learning survive later policy changes and future outcomes', () => {
  const actor = structuredClone(me)
  const contacts = [
    ...rivals.map((t) => ({ ...t })),
    { ...rivals[0], ownerId: sibling.id },
    { ...rivals[1], guildId: me.guildId },
  ]
  const learned = { outcome: 'lost', height: actor.height - 800, ore: 0, target: contacts[2] }
  const ctx = context({
    avoid: [contacts[4].planetId],
    lessons: [learned],
    memories: [{ id: 'ally', playerId: contacts[1].ownerId, label: 'World · Ally' }],
  })
  const original = rankTargets(actor, contacts, ctx)
  const f = capture(actor, original, version, actor.height, 'scan', 'Only a scan')
  const snapshot = JSON.parse(JSON.stringify(f))
  actor.structs.length = 0
  actor.load = actor.capacity + 1
  for (const t of original) t.ore = 0
  assert.deepEqual(replay(f, defaultRaidPolicy), replay(snapshot, defaultRaidPolicy))
  for (const variant of Object.values(stances)) {
    const choices = replay(f, { ...defaultRaidPolicy, ...variant })
    assert.ok(
      choices
        .filter(
          (t) =>
            ['Pale', 'Morrow', 'Iris'].includes(t.name) || t.ownerId === sibling.id || t.guildId === me.guildId,
        )
        .every((t) => t.blocked && t.score === 0),
    )
    assert.ok(choices.find((t) => t.name === 'Delta').learned.change > 0)
  }
  assert.equal(replay(f, defaultRaidPolicy).find((t) => t.name === 'Delta').ore, 31)
  const stale = rankTargets(me, rivals, context({ now: 91_001 }))
  assert.ok(stale.every((t) => t.blocked && t.score === 0))
})

test('home reserve, ore cap and pledged watch are hard limits independent of appetite', () => {
  const p = { ...me, ore: 2, capacity: 1000, load: 800 }
  const policy = { ...defaultRaidPolicy, risk: 100, yieldBias: 100, reserveWatts: 150 }
  assert.match(raidHold(p, policy, { watts: 51 }), /power reserve/)
  assert.equal(raidHold(p, policy, { watts: 50 }), null)
  assert.match(raidHold(p, policy, { watts: 0, duty: 'Watch the flank' }), /promised/)
  assert.match(raidHold(p, { ...policy, maxHomeOre: 1 }), /exposed/)
  const options = rankTargets(p, rivals, context({ policy, obligations: { watts: 51 } }))
  assert.ok(options.every((t) => t.blocked && !t.score))
})

test('a matching event anchors elapsed cycles and home losses. Missing evidence stays unknown', async () => {
  const now = me.height
  const actor = structuredClone(me)
  const target = rivals[2]
  const reading = {
    ...capture(
      me,
      rankTargets(me, rivals, context()),
      version,
      now,
      'departed',
      'chosen',
      undefined,
      target.planetId,
    ),
    departureHeight: now + 1,
  }
  const event = (planet_id, fleet_id, block_height, seized_ore) => ({
    category: 'raid_status',
    planet_id,
    block_height,
    detail_json: { status: 'raidSuccessful', seized_ore, fleet_id },
  })
  const home = event(me.planetId, '9-9', now + 10, 6)
  const rows = [
    event(target.planetId, me.fleetId, now + 100, 4),
    home,
    home,
    event(me.planetId, '9-9', now + 110, 33),
    event(me.planetId, '9-9', now - 1, 44),
  ]
  const api = load('strategy.ts', {
    './orders': { guildRead: async () => rows },
    './orders/protocol': {
      lcd: async () => ({
        Fleet: { id: me.fleetId, owner: me.id, locationId: me.planetId, status: 'onStation' },
      }),
    },
  })
  const step = await api.inspectRaid(me, target, now, context())
  assert.equal(step.action, 'won')
  assert.equal(step.homeLoss, 6)
  const report = { outcome: step.action, ore: step.ore, height: step.height, homeLoss: step.homeLoss }
  assert.equal(review(reading, actor, report).report.hullLost, undefined)
  actor.height = now + 100
  actor.structs.find((s) => s.type === 1).hp -= 2
  const reviewed = review(reading, actor, report)
  assert.equal(reviewed.report.hullLost, 2)
  assert.equal(reviewed.report.cycles, 99)
  rows[0].detail_json.seized_ore = 'unknown'
  assert.notEqual((await api.inspectRaid(actor, target, now, context())).action, 'won')
})

test('patrol authority expires during preflight, stop all releases reservations and edits cannot resume a route', async (t) => {
  let clock = 500_000,
    signed = 0
  const timers = new Map()
  t.mock.method(Date, 'now', () => clock)
  t.mock.method(globalThis, 'setTimeout', (fn, delay) => {
    timers.set(fn, clock + delay)
    return fn
  })
  t.mock.method(globalThis, 'clearTimeout', (fn) => timers.delete(fn))
  const flush = () => new Promise((resolve) => setImmediate(resolve))
  function advance(ms) {
    clock += ms
    for (const [fn, deadline] of timers)
      if (deadline <= clock) {
        timers.delete(fn)
        fn()
      }
    return flush()
  }
  const held = new Set()
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      locks: {
        request: async (k, options, f) => {
          if (held.has(k)) return f(null)
          held.add(k)
          try {
            return await f({})
          } finally {
            held.delete(k)
          }
        },
      },
    },
  })
  t.after(() => Object.defineProperty(globalThis, 'navigator', old))
  const storage = new Map()
  let pending = [],
    duty
  const bodies = [me, sibling].map((b) => ({ ...b, observedAt: clock }))
  const mind = {
    bodies,
    memories: [],
    tasks: {},
    assembly: { frames: [] },
    refresh: () => {},
    save: () => {},
    notify: () => {},
    identities: bodies.map((b) => ({ playerId: b.id, address: b.id, wallet: 'guest', permissions: '8388609' })),
    state: {
      height: me.height,
      bodies: Object.fromEntries(bodies.map((b) => [b.id, b])),
      bodyStatus: Object.fromEntries(bodies.map((b) => [b.id, 'live'])),
    },
  }
  const { CampaignController, canPatrol } = load('campaign.ts', {
    './ambush-returns': load('ambush-returns.ts', { './strategy': strategy }),
    './instinct': load('instinct.ts'),
    './model': {
      read: (key, initial) => storage.get(key) ?? initial,
      write: (key, value) => storage.set(key, value),
    },
    './network': { readPlayer: (id) => mind.state.bodies[id] },
    './collective': { readPledges: () => [], reserveFor: () => 0, dutyFor: () => duty },
    './raid-log': log,
    './strategy': {
      ...strategy,
      findTargets: async () => rivals.map((t) => ({ ...t, observedAt: clock })),
      recheckTarget: (_, target) => new Promise((resolve) => pending.push(() => resolve(target))),
    },
  })
  assert.ok(!canPatrol({ wallet: 'guest' }))
  assert.ok(!canPatrol({ wallet: 'guest', permissions: '1' }))
  assert.ok(!canPatrol({ wallet: 'guest', permissions: '8388608' }))
  const make = () =>
    new CampaignController(
      mind,
      async () => {
        signed++
        return { status: 'pending' }
      },
      () => {},
    )
  const c = make()
  const resolve = async () => {
    for (const done of pending.splice(0)) done()
    await flush()
  }
  const { configure, start, scout, stopAll } = c.view()
  configure(me.id, { patrolMinutes: 1 })
  scout(me.id)
  await flush()
  assert.equal(c.view().records[0].disposition, 'scan')
  configure(me.id, { risk: 43 })
  assert.equal(c.view().versions.length, 2)
  start(me.id)
  start(me.id)
  start(sibling.id)
  await flush()
  assert.equal(pending.length, 2)
  assert.equal(new Set(Object.values(c.view().fleets).map((f) => f.reserved)).size, 2)
  await advance(60_001)
  assert.equal(c.view().fleets[me.id].enabled, false)
  assert.equal(c.view().fleets[sibling.id].enabled, true)
  stopAll()
  await resolve()
  assert.equal(held.size, 0)
  assert.equal(timers.size, 0)
  assert.equal(signed, 0)
  start(me.id)
  await flush()
  configure(me.id, { risk: 46 })
  await resolve()
  assert.equal(c.view().fleets[me.id].enabled, false)
  assert.equal(signed, 0)
  start(me.id)
  await flush()
  duty = { role: 'One relief window' }
  await resolve()
  assert.equal(c.view().fleets[me.id].phase, 'holding')
  assert.equal(signed, 0)
  stopAll()
  duty = undefined
  await flush()
  start(me.id)
  await flush()
  await resolve()
  assert.equal(signed, 1)
  assert.equal(c.view().records[0].disposition, 'unknown')
  assert.equal(c.view().records[0].options.length, 5)
  assert.equal(c.view().lessons.length, 0)
  assert.equal(make().view().policy(me.id).risk, 46)
  assert.deepEqual(make().view().fleets, {})
  assert.equal(timers.size, 0)
})
