// All campaigns in this file are synthetic inputs to the real ranking code.
import test from 'node:test'
import assert from 'node:assert/strict'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const services = { './network': {}, './orders': {}, './orders/protocol': {}, react: {} }
function load(name) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  })
  const out = {}
  compileFunction(outputText, ['exports', 'require', 'fetch'])(
    out,
    (id) => {
      assert.ok(id in services, id)
      return services[id]
    },
    () => {
      throw Error('No public requests in this test.')
    },
  )
  services['./' + name] = out
  return out
}
const { defaultRaidPolicy: policy, rankTargets } = load('strategy')
const { capture, review } = load('raid-log')
load('rival')
const h = load('predation-history'),
  field = load('predation-field'),
  watch = load('predation-watch')
const now = 1798000000000
const station = '0-1'
function body(index = 1) {
  const id = '1-' + index,
    planetId = '2-' + index,
    fleetId = '9-' + index
  return {
    id,
    name: 'Mind ' + index,
    planetName: 'Home ' + index,
    planetId,
    fleetId,
    fleetStatus: 'onStation',
    fleetLocation: planetId,
    ore: 0,
    planetOre: 40,
    guildId: station,
    visitor: '',
    shield: 25,
    observedAt: now,
    height: 4500,
    powerVerified: true,
    load: 300,
    capacity: 600,
    supplyShare: 350,
    charge: 24,
    structs: [{ id: '5-' + index, locationId: fleetId, type: 1, built: true, online: true, hp: 5, maxHp: 5 }],
    mine: { required: 3, progress: 1, online: true, solvedToday: false },
    refine: { required: 3, progress: 0, online: true, solvedToday: false },
    deadline: (now + 900000) / 1000,
  }
}
function target(n = 10, extra = {}) {
  return {
    name: 'World ' + n,
    planetId: '2-' + n,
    ownerId: '1-' + n,
    shield: 25,
    ore: 12,
    guildId: '0-4',
    away: true,
    cannons: 0,
    escorts: 0,
    guarded: false,
    occupied: false,
    observedAt: now,
    partialSurface: false,
    ...extra,
  }
}
const context = (extra = {}) => ({
  policy,
  memories: [],
  identities: [],
  lessons: [],
  bodies: [],
  avoid: [],
  ...extra,
})
function fixture() {
  const bodies = Array.from({ length: 6 }, (_, n) => body(n + 1))
  bodies[4].guildId = '0-5'
  const hands = bodies.map((p, i) => ({ id: p.id, slot: i, body: p, name: p.name, reserved: 0 }))
  const readings = [
    target(),
    target(11, { shield: 145, ore: 52 }),
    target(12, { ore: 200, away: false, guarded: true, partialSurface: true }),
  ]
  const indexed = Object.fromEntries(bodies.map((p) => [p.id, p]))
  const m = {
    state: {
      player: bodies[0],
      bodies: indexed,
      bodyStatus: Object.fromEntries(bodies.map((p) => [p.id, 'live'])),
      time: new Date(now).toISOString(),
    },
    preview: false,
    own: true,
    identities: bodies.map((p) => ({ playerId: p.id })),
    tasks: {},
    duties: { plans: {} },
    assembly: { frames: [] },
    memories: [],
    sortie: {},
    campaign: {
      fleets: {},
      records: [],
      policy: () => policy,
      warRow: (id) => ({ id, targets: rankTargets(indexed[id], readings, context({ now })) }),
    },
  }
  return { hands, m, linked: true, readings }
}

test('guild observations stay separate from the public mirror and missing home readings', () => {
  const b = fixture()
  const rows = field.field(b, now, [])
  assert.equal(rows.length, 6)
  assert.equal(rows[0].sample, true)
  assert.equal(rows[0].targets.filter((t) => !t.blocked).length, 2)
  assert.equal(field.team(rows, '1-4').length, 3)
  assert.ok(field.team(rows, '1-4').every((r) => r.body.guildId === station))
  const preview = field.field({ ...b, m: { ...b.m, preview: true }, linked: false }, now, [])
  assert.equal(preview[0].source, 'public')
  assert.equal(preview[0].sample, false)
  assert.equal(preview[0].targets.length, 1)
  assert.equal(preview[0].targets[0].ownerId, '1-1')
  assert.equal(preview[0].targets[0].blocked, 'Public observation only')
  assert.equal(field.answers(preview[0], preview[0].targets[0]).length, 0)
  b.m.state.bodyStatus['1-1'] = 'stale'
  assert.equal(field.field(b, now, [])[0].body, undefined)
  assert.ok(field.field(b, now + 91000, []).every((r) => r.targets.every((t) => t.blocked)))
  assert.equal(field.team(field.field(b, now + 91000, []), '1-1').length, 0)
})

test('guarded worlds, allies, invisible siblings, elapsed readings and missing returns never become recommendations', () => {
  const b = fixture()
  b.m.memories = [{ id: 'recon.accord.1-10', planetId: '2-10', playerId: '1-10', label: 'World · Ally' }]
  const a = field.field(b, now, ['1-11'])[0]
  assert.ok(a.targets.every((t) => !!t.blocked))
  assert.ok(field.positions(a).every((rule) => !rule.first))
  b.m.campaign.records = [{ disposition: 'unknown', destination: '2-11' }]
  const c = field.field(b, now, [])[0]
  assert.ok(c.targets.every((t) => !!t.blocked))
  b.m.campaign.records = []
  b.readings[1].observedAt = now - 90001
  assert.ok(field.field(b, now, [])[0].targets.every((t) => !!t.blocked))
  b.readings[1].observedAt = now
  b.readings[1].guildId = station
  assert.ok(field.field(b, now, [])[0].targets.every((t) => !!t.blocked))
})

test('the decision matrix changes rank under tighter rules and preserves independent exits', () => {
  const b = fixture()
  const row = field.field(b, now, [])[0]
  const before = structuredClone(row)
  const rules = field.positions(row)
  assert.equal(rules[0].first.planetId, '2-10')
  assert.equal(rules[2].first.planetId, '2-11')
  assert.ok(
    rules.every((v) => v.rule.risk <= row.rule.risk && v.ranked.find((t) => t.planetId === '2-12').blocked),
  )
  const first = row.targets.find((t) => !t.blocked)
  const replies = field.answers(row, first)
  assert.equal(replies.length, 6)
  assert.ok(replies[0].open)
  assert.ok(replies.slice(1).every((v) => !v.open))
  assert.notEqual(replies[2].alternate?.planetId, first.planetId)
  assert.match(replies[4].cost, /-50 W/)
  const guarded = field.answers(
    row,
    row.targets.find((t) => t.guarded),
  )
  assert.match(guarded[1].reason, /unverified/i)
  assert.deepEqual(row, before)
  const risk = field.pressure(row, now)
  assert.equal(risk.exposed, 0)
  assert.equal(risk.free, 300)
  assert.equal(risk.atRisk, 2)
})

test('a bounded watch sends at most four ordinary shared sweeps and only cancels its own tag', () => {
  const rows = field.field(fixture(), now, [])
  let plan = watch.plan(rows, '1-1', true, true, now)
  assert.match(plan.tag, /^sense\./)
  const examine = [],
    ceased = []
  const c = {
    fleets: {},
    scoutTagged: (...args) => examine.push(args),
    stopTagged: (...args) => ceased.push(args),
  }
  for (const age of [0, 1000, 2000, 74999, 75000, 77001, 125000, 150000, 165000, 225000, 299999]) {
    plan = watch.observe(plan, c, rows, now + age)
    assert.ok(plan)
  }
  assert.equal(examine.length, 12)
  assert.equal(plan.rounds, 4)
  assert.ok(examine.every(([id, small, tag]) => ['1-1', '1-2', '1-3'].includes(id) && small && tag === plan.tag))
  assert.equal(watch.observe(plan, c, rows, now + 300000), undefined)
  watch.cancel(plan, c)
  assert.equal(ceased.length, 3)
  assert.ok(ceased.every(([, tag]) => tag === plan.tag))
  let single = watch.plan(rows, '1-1', false, false, now)
  single = watch.observe(single, c, rows, now)
  assert.equal(watch.observe(single, c, rows, now + 1000), undefined)
  assert.equal(examine.length, 15)
})

test('a lost hand, replacement fleet or other patrol closes the whole survey without a substitute', () => {
  const rows = field.field(fixture(), now, [])
  const plan = watch.plan(rows, '1-1', false, true, now)
  const c = { fleets: {}, scoutTagged: () => assert.fail('a stale group must never run') }
  assert.equal(watch.observe(plan, c, rows.slice(1), now), undefined)
  assert.equal(watch.observe(plan, c, [{ ...rows[0], source: 'public' }, ...rows.slice(1)], now), undefined)
  assert.equal(
    watch.observe(plan, c, [{ ...rows[0], body: { ...rows[0].body, fleetId: '9-999' } }, ...rows.slice(1)], now),
    undefined,
  )
  c.fleets['1-1'] = { phase: 'scouting', tag: plan.tag }
  assert.equal(watch.observe(plan, c, rows, now), plan)
  c.fleets['1-1'] = { enabled: true, tag: 'other' }
  assert.equal(watch.observe(plan, c, rows, now), undefined)
})

function voyage(i, outcome = 'won', shield = 25, ore = 8, amount = 7) {
  const p = body(),
    at = now + i * 100000
  p.height = 4000 + i * 100
  p.observedAt = at
  const destinations = rankTargets(
    p,
    [target(i + 11, { ore, shield, observedAt: at - 3000 })],
    context({ now: at }),
  )
  const f = capture(
    p,
    destinations,
    { id: 'one', time: at, policy, playerId: p.id },
    p.height,
    'departed',
    'A route',
    undefined,
    destinations[0].planetId,
    at,
  )
  f.departureHeight = p.height + 1
  return review(
    f,
    { ...p, height: p.height + 40 },
    { outcome, ore: outcome === 'won' ? amount : 0, height: p.height + 40, homeLoss: 0 },
  )
}
test('only a scoped, measured terminal event counts, including a genuine zero seizure', () => {
  const one = voyage(1),
    two = voyage(2, 'won', 25, 6, 0)
  const rows = [
    one,
    two,
    one,
    { ...one, id: 'fake', actor: body(3) },
    { ...one, disposition: 'scan' },
    { ...one, disposition: 'unknown' },
    { ...one, disposition: 'departed' },
    { ...one, departureHeight: undefined },
    { ...one, report: { ...one.report, ore: null } },
    { ...one, destination: '2-999' },
    { ...one, report: { ...one.report, height: 2 } },
  ]
  const result = h.history(rows, '1-1')
  assert.equal(result.trips.length, 2)
  assert.equal(result.taken, 7)
  assert.equal(result.wins, 2)
  assert.equal(result.open, 1)
  assert.equal(result.scans, 1)
  assert.equal(result.missing, 5)
  const ambiguous = h.history([one, { ...one, report: { ...one.report, ore: 500 } }], '1-1')
  assert.equal(ambiguous.wins, 0)
  assert.equal(ambiguous.taken, 0)
})

test('teaching chooses on earlier losses only, uses later returns as a veto and cannot loosen limits', () => {
  const before = [voyage(1, 'lost', 155, 40), voyage(2, 'won', 25, 8)]
  const study = (last) => h.teach(h.history([last, ...before], '1-1').trips, policy)
  const anotherLoss = study(voyage(3, 'lost', 155, 41))
  assert.ok(anotherLoss)
  assert.equal(anotherLoss.adopt, true)
  assert.equal(anotherLoss.trial.harm, 1)
  assert.equal(anotherLoss.trial.useful, 0)
  assert.equal(anotherLoss.test.harm, 1)
  assert.ok(anotherLoss.rule.risk < policy.risk)
  assert.deepEqual(h.changes(policy, anotherLoss.rule), { risk: anotherLoss.rule.risk })
  const laterWin = study(voyage(3, 'won', 155, 41, 20))
  assert.deepEqual(laterWin.rule, anotherLoss.rule)
  assert.equal(laterWin.test.useful, 1)
  assert.equal(laterWin.adopt, false)
  const unchanged = study(voyage(3, 'won', 25, 8, 7))
  assert.equal(unchanged.adopt, false)
  assert.equal(unchanged.test.unchanged, 1)
  assert.equal(h.teach(h.history(before, '1-1').trips, policy), undefined)
  for (const change of [
    { risk: 100 },
    { minOre: 0 },
    { reserveWatts: 1, risk: 10 },
    { risk: 10, protectRefinery: false },
    { risk: 10, patrolMinutes: 40 },
    { risk: 10, yieldBias: 70 },
    { maxHomeOre: -1 },
  ])
    assert.deepEqual(h.changes(policy, { ...policy, ...change }), {})
})

test('comparison never assigns a result to an unchosen world or uses stale observations to teach', () => {
  const one = voyage(1, 'lost', 155, 40),
    two = voyage(2, 'won', 25, 8)
  const alt = target(91, { ore: 1, observedAt: one.time - 1000 })
  one.options.push(alt)
  two.options[0].observedAt = two.time - 91000
  const { trips } = h.history([one, two], '1-1')
  const score = h.compare(trips, policy, { ...policy, risk: 24 })
  assert.equal(score.changed, 1)
  assert.equal(score.skipped, 1)
  assert.equal(score.rows[0].next?.planetId, '2-91')
  assert.equal(score.rows[0].next?.outcome, undefined)
  assert.equal(score.rows[0].next?.report, undefined)
})

test('survey memory distinguishes snapshots from repeated use of the same cached sighting', () => {
  const first = voyage(1),
    next = voyage(2)
  const held = { ...first, disposition: 'scan' }
  const gone = {
    ...next,
    disposition: 'scan',
    options: [{ ...first.options[0], ore: 0, observedAt: next.time - 900 }],
  }
  const all = field.sightings([gone, held, held, next], ['1-1'], now + 400000)
  assert.equal(all.length, 2)
  assert.equal(all[0].change, '-8 stored ore')
  assert.equal(field.sightings([gone, held], ['1-2'], now + 400000).length, 0)
})

test('a long sensory watch renews each expiring home reading once before the freshness cutoff', () => {
  const rows = field.field(fixture(), now, [])
  const w = watch.plan(rows, '1-1', true, true, now)
  const refreshed = [],
    seen = new Map()
  const at = (t) => watch.renew(w, rows, now + t, seen, (v) => refreshed.push(v))
  for (const r of rows) r.body.observedAt = now
  at(61000)
  assert.deepEqual(refreshed, [])
  at(65000)
  at(66000)
  at(76000)
  assert.deepEqual(
    refreshed,
    w.seats.map((s) => s.id),
  )
  rows[0].body.observedAt = now + 69000
  at(135000)
  at(138000)
  assert.equal(refreshed.length, 4)
  rows[0].body.observedAt = now + 235000
  at(300000)
  assert.equal(refreshed.length, 4)
})

const ch = load('challenge')
test('forming and waking artillery respect local surplus, occupation, protected power and fresh authority', () => {
  const p = body()
  p.structs[0].hp = 6
  p.mine.online = false
  p.refine.online = false
  const row = { id: p.id, source: 'mine', body: p, reserve: 50, busy: false, rule: policy }
  const first = ch.prepare(row, 175, now)
  assert.deepEqual(first.step.order, { kind: 'build', typeId: 8, ambit: 'land', slot: 0 })
  assert.ok(!first.ready)
  assert.ok(!ch.prepare(row, 176, now).step)
  assert.ok(!ch.prepare(row, 175, now + 90000).step)
  for (const edits of [{ source: 'public' }, { busy: true }, { hold: 'Duty.' }, { reserve: NaN }])
    assert.ok(!ch.prepare({ ...row, ...edits }, 175, now).step)
  for (const edits of [
    { powerVerified: false },
    { ore: 1 },
    { visitor: '9-5' },
    { charge: 1 },
    { fleetStatus: 'away' },
    { mine: { online: true } },
  ]) {
    assert.ok(!ch.prepare({ ...row, body: { ...p, ...edits } }, 175, now).step)
  }
  const gun = {
    type: 8,
    locationId: p.fleetId,
    ambit: 'land',
    slot: 3,
    id: '5-8',
    built: false,
    hp: 3,
    online: false,
  }
  p.structs.push(gun)
  assert.ok(!ch.prepare(row, 175, now).step)
  gun.built = true
  assert.deepEqual(ch.prepare(row, 175, now).step.order, { kind: 'activate', structId: gun.id })
  gun.online = true
  assert.equal(ch.prepare(row, 175, now).ready, true)
  gun.hp = 2
  assert.ok(!ch.prepare(row, 175, now).ready)
})
test('a lone guard is a lead only, never an open patrol route, and a patrol rejection stays closed', () => {
  const p = body()
  const t = rankTargets(p, [target(10, { away: false, guarded: true, partialSurface: true })], context())[0]
  assert.equal(t.blocked, 'Command Ship on station')
  const row = { id: p.id, rule: policy, targets: [t] }
  const choose = (extra = {}) =>
    ch.leads({ ...row, targets: [{ ...t, ...extra }] }, now, new Set(['1-55']), new Set(['0-5']))
  assert.equal(choose().length, 1)
  for (const patch of [
    { ownerId: '1-55' },
    { guildId: '0-5' },
    { guildId: '' },
    { shield: 26 },
    { escorts: 1 },
    { cannons: 1 },
    { occupied: true },
    { risk: 95 },
    { observedAt: now - 90001 },
    { away: true },
    { ore: 0 },
    { blocked: 'Protected relationship' },
  ]) {
    assert.equal(choose(patch).length, 0, JSON.stringify(patch))
  }
})
