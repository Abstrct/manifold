import type { Player } from './network'
import { defaultRaidPolicy, rankTargets, type RaidPolicy, type RaidTarget } from './strategy'
import type { Forecast } from './raid-log'

// Public observations only. These fields are the ones scouts can actually
// measure. There is no duty, current response, player inventory or result.
export type Sight = Pick<
  RaidTarget,
  | 'name'
  | 'planetId'
  | 'ownerId'
  | 'ore'
  | 'shield'
  | 'away'
  | 'guarded'
  | 'occupied'
  | 'depleted'
  | 'cannons'
  | 'escorts'
  | 'partialSurface'
>
export type Memory = { at: number; policy: RaidPolicy; worlds: Sight[]; source: 'rehearsal' | 'worlds' }
export type Opening = { memory: Memory; target: string }

const natural = (v: number) => Number.isSafeInteger(v) && v >= 0
export function visible(t: Sight): Sight {
  return {
    name: t.name,
    planetId: t.planetId,
    ownerId: t.ownerId,
    ore: t.ore,
    shield: t.shield,
    away: t.away,
    guarded: !!t.guarded,
    occupied: !!t.occupied,
    depleted: !!t.depleted,
    cannons: t.cannons,
    escorts: t.escorts ?? 0,
    partialSurface: !!t.partialSurface,
  }
}
function measured(t: Sight) {
  return !!(
    t &&
    typeof t.name === 'string' &&
    t.name.length <= 120 &&
    /^1-[1-9]\d{0,18}$/.test(t.ownerId) &&
    /^2-[1-9]\d{0,18}$/.test(t.planetId) &&
    [t.ore, t.shield, t.cannons, t.escorts ?? 0].every(natural) &&
    typeof t.away === 'boolean' &&
    [t.guarded, t.occupied, t.depleted, t.partialSurface].every((v) => v == null || typeof v === 'boolean') &&
    !(t.away && t.guarded)
  )
}
export function publicSight(p: Player, now: number): Sight | undefined {
  if (
    !p.observedAt ||
    !natural(p.observedAt) ||
    p.observedAt > now ||
    now - p.observedAt > 90000 ||
    !/^9-[1-9]\d{0,18}$/.test(p.fleetId) ||
    typeof p.visitor !== 'string' ||
    !natural(p.planetOre) ||
    !Array.isArray(p.structs)
  )
    return
  const away = p.fleetStatus === 'away'
  if (
    away
      ? !p.fleetLocation || p.fleetLocation === p.planetId
      : p.fleetStatus !== 'onStation' || p.fleetLocation !== p.planetId
  )
    return
  const fleet = p.structs.filter((u) => u.locationId === p.fleetId)
  if (
    !away &&
    fleet.some(
      (u) => u.type === 1 && (typeof u.built !== 'boolean' || typeof u.online !== 'boolean' || !natural(u.hp)),
    )
  )
    return
  const t: Sight = {
    name: p.planetName || p.planetId,
    planetId: p.planetId,
    ownerId: p.id,
    ore: p.ore,
    shield: p.shield,
    away,
    guarded: !away && fleet.some((s) => s.type === 1 && s.built && s.online && s.hp > 0),
    occupied: !!p.visitor,
    depleted: p.planetOre === 0,
    cannons: p.structs.filter((s) => s.locationId === p.planetId && s.type === 19 && s.online && s.built).length,
    escorts: away ? 0 : fleet.length,
  }
  if (measured(t)) return visible(t)
}
function doctrine(p: RaidPolicy): RaidPolicy {
  const { risk, minOre, yieldBias, maxHomeOre, protectRefinery, reserveWatts, patrolMinutes } = p
  return { risk, minOre, yieldBias, maxHomeOre, protectRefinery, reserveWatts, patrolMinutes }
}
// Rebuild even a restored drill from a fixed allowlist. A saved move cannot
// acquire new observations or include an outcome through object aliasing.
export function freeze(source: Memory['source'], at: number, policy: RaidPolicy, worlds: Sight[]): Memory {
  const found = new Set<string>()
  const reports = worlds
    .filter((w) => {
      if (!measured(w) || found.has(w.planetId)) return false
      found.add(w.planetId)
      return true
    })
    .slice(0, 33)
    .map((w) => Object.freeze(visible(w)))
  Object.freeze(reports)
  return Object.freeze({ source, at, policy: Object.freeze(doctrine(policy)), worlds: reports })
}
export function restore(m?: Memory | null): Memory | undefined {
  if (
    !m ||
    !['worlds', 'rehearsal'].includes(m.source) ||
    !Array.isArray(m.worlds) ||
    !natural(m.at) ||
    !m.worlds.length ||
    m.worlds.length > 33 ||
    !m.policy ||
    !natural(m.policy.minOre) ||
    !m.policy.minOre ||
    ![m.policy.risk, m.policy.yieldBias].every((v) => Number.isFinite(v) && v >= 0 && v <= 100) ||
    (m.policy.reserveWatts != null && !natural(m.policy.reserveWatts)) ||
    (m.policy.maxHomeOre != null && !natural(m.policy.maxHomeOre)) ||
    (m.policy.protectRefinery != null && typeof m.policy.protectRefinery !== 'boolean') ||
    (m.policy.patrolMinutes != null && !natural(m.policy.patrolMinutes))
  )
    return
  const clean = freeze(m.source, m.at, m.policy, m.worlds)
  if (clean.worlds.length === m.worlds.length) return clean
}

// Standard independent raider in a sealed thought experiment. One intact
// ship, no ore or obligations, 500 W spare. Never send these data to a service.
const silent = { progress: 0, required: 3, online: false, solvedToday: false }
const stranger: Player = {
  id: '1-990000000000000001',
  name: 'Reflection',
  guildId: '',
  planetId: '2-990000000000000001',
  fleetId: '9-990000000000000001',
  planetName: 'Far side',
  fleetLocation: '2-990000000000000001',
  fleetStatus: 'onStation',
  visitor: '',
  alpha: 0,
  height: 1,
  capacity: 575,
  load: 75,
  charge: 10,
  ore: 0,
  sector: 0,
  planetOre: 1,
  shield: 25,
  structs: [
    {
      type: 1,
      id: '5-990000000000000001',
      name: 'Command Ship',
      locationId: '9-990000000000000001',
      slot: 0,
      hp: 6,
      maxHp: 6,
      built: true,
      online: true,
      draw: 75,
      ambit: 'space',
    },
  ],
  mine: silent,
  refine: silent,
}

const names = ['Mira', 'Leto', 'Vesper', 'Ember', 'Sable', 'Io']
function drillWorld(i: number, ore: number, shield: number, cannons: number): Sight {
  return {
    name: names[i],
    planetId: '2-' + (881000 + i),
    ownerId: '1-' + (881000 + i),
    ore,
    shield,
    cannons,
    away: true,
    guarded: false,
    occupied: false,
    escorts: 0,
    depleted: false,
  }
}
export const rehearsal = freeze('rehearsal', 0, { ...defaultRaidPolicy, risk: 48, yieldBias: 58 }, [
  drillWorld(0, 14, 38, 0),
  drillWorld(1, 25, 199, 2),
  drillWorld(2, 9, 90, 1),
  { ...drillWorld(3, 6, 25, 0), guarded: true, away: false },
  drillWorld(4, 4, 100, 1),
])
function target(t: Sight): RaidTarget {
  return { ...visible(t), score: 0, risk: 0, reason: '' }
}
function rank(
  options: RaidTarget[],
  policy: RaidPolicy,
  actor = stranger,
  obligations?: Forecast['obligations'],
) {
  return rankTargets(actor, options, {
    bodies: [],
    identities: [],
    lessons: [],
    memories: [],
    avoid: [],
    replay: true,
    policy,
    obligations,
  })
}
export function opening(m: Memory) {
  return rank(m.worlds.map(target), m.policy)
}
export function duel(m: Memory, defend?: string, selected?: string) {
  const prior = opening(m)
  const planned = prior.find((t) => !t.blocked && (!selected || selected === t.planetId))
  // The counter-move is withheld from the old self until after commitment.
  const after = rank(
    m.worlds.map((t) => target(t.planetId === defend && t.away ? { ...t, away: false, guarded: true } : t)),
    m.policy,
  )
  const final = after.find((t) => t.planetId === planned?.planetId)
  return { planned, final, denied: !!final?.blocked, next: after.find((t) => !t.blocked) }
}

export const responses = {
  rich: 'Guard the richest store',
  weak: 'Guard the thinnest shield',
  predict: 'Mirror the opening',
}
export type Response = keyof typeof responses
export function guard(m: Memory, rule: Response) {
  const choices = opening(m).filter((t) => t.away && !t.blocked)
  if (rule === 'rich') choices.sort((a, b) => b.ore - a.ore)
  if (rule === 'weak') choices.sort((a, b) => a.shield - b.shield)
  return choices[0]?.planetId
}
// A defence spends one guard per test. The challenger may have changed
// its taste for ore since the snapshot. The new priorities are never
// passed to the prediction, and training worlds never enter the holdout.
export function trials(policy: RaidPolicy, rule: Response, seed: number) {
  let rng = seed >>> 0
  function next(n: number) {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0
    return Math.floor((rng * n) / 4294967296)
  }
  const fights = Array.from({ length: 8 }, (_, i) => {
    const worlds = Array.from({ length: 4 }, (_, k) => ({
      ...drillWorld(k, 2 + next(32), 25 + next(192), next(3)),
      planetId: '2-' + (920000 + 4 * i + k),
      ownerId: '1-' + (920000 + 4 * i + k),
    }))
    const seen = freeze('rehearsal', 0, policy, worlds)
    const baseline = guard(seen, 'rich'),
      response = guard(seen, rule)
    const intruder = freeze(
      'rehearsal',
      0,
      { ...policy, yieldBias: Math.max(0, Math.min(100, policy.yieldBias + next(41) - 20)) },
      worlds,
    )
    const threat = opening(intruder).find((t) => !t.blocked)?.planetId
    return { baseline, response, threat }
  })
  const total = fights.filter((f) => f.threat).length
  const before = fights.filter((f) => f.threat && f.baseline === f.threat).length
  const after = fights.filter((f) => f.threat && f.response === f.threat).length
  return { fights, total, before, after, pass: total >= 4 && after > before }
}

// One known contact, one hidden observation. Both alternatives are made
// explicit. Lines count possible choices, never a probability of success.
export type Fact = 'guard' | 'visitor' | 'store'
export type Question = { world: Sight; fact: Fact; constraint?: string; guildId?: string }
export type Lesson = {
  label: string
  questions: Question[]
  actor?: Player
  obligations?: Forecast['obligations']
  policy: RaidPolicy
  real: boolean
}
export type Answer =
  | { fact: 'guard'; away: boolean; guarded: boolean; escorts: number }
  | { fact: 'visitor'; occupied: boolean }
  | { fact: 'store'; ore: number }
export function question(t: RaidTarget, fact: Fact): Question {
  // Preserve unrelated vetoes. A prior evaluation string cannot give away
  // a deliberately hidden guard, visitor or ore count.
  let constraint = t.constraint
  if (
    (fact === 'guard' && constraint === 'Command Ship on station') ||
    (fact === 'visitor' && constraint === 'Another fleet is here')
  )
    constraint = undefined
  return { world: visible(t), fact, constraint, guildId: t.guildId }
}
export function puzzle(m: Memory): Lesson {
  return {
    label: m.source === 'rehearsal' ? 'Rehearsal' : 'My reflected worlds',
    real: m.source === 'worlds',
    policy: m.policy,
    questions: m.worlds
      .slice(0, 5)
      .map((w, i) => question(target(w), (['guard', 'visitor', 'store', 'guard', 'visitor'] as Fact[])[i])),
  }
}
// Reconstruct only what was known at the sweep, before the destination or
// return report. Favor fully observed worlds, which can sustain both cases.
export function archive(f: Forecast): Lesson | undefined {
  const seen = new Set<string>()
  const questions = f.options
    .filter((t) => {
      if (!measured(t) || seen.has(t.planetId) || t.partialSurface) return false
      seen.add(t.planetId)
      return true
    })
    // Forecast order originally depended on the very facts we're hiding.
    // Expose the last seen stores, never the old score or preferred target.
    .sort((a, b) => b.ore - a.ore || a.planetId.localeCompare(b.planetId))
    .slice(0, 5)
    .map((t, i) => question(t, t.guarded ? 'guard' : t.occupied ? 'visitor' : i % 3 === 2 ? 'store' : 'guard'))
  if (!questions.length) return
  const actor = {
    ...f.actor,
    structs: f.actor.structs.map((s) => ({ ...s })),
    refine: { ...f.actor.refine },
    mine: { ...f.actor.mine },
  }
  return {
    label: 'Recorded sweep',
    real: true,
    questions,
    policy: doctrine(f.policy),
    actor,
    obligations: f.obligations && { ...f.obligations },
  }
}
export function evidence(q: Question, sight: Sight = q.world): Answer | undefined {
  if (!measured(sight) || sight.ownerId !== q.world.ownerId || sight.planetId !== q.world.planetId) return
  if (q.fact === 'guard')
    return { fact: 'guard', away: sight.away, guarded: !!sight.guarded, escorts: sight.escorts ?? 0 }
  if (q.fact === 'visitor') return { fact: 'visitor', occupied: !!sight.occupied }
  return { fact: 'store', ore: sight.ore }
}
export function meaning(a: Answer) {
  if (a.fact === 'store') return a.ore + ' ore remain'
  if (a.fact === 'visitor') return a.occupied ? 'A visitor took the orbit' : 'Orbit clear'
  return a.guarded ? 'Command Ship on station' : a.away ? 'Fleet away' : 'Command Ship offline'
}
function alternative(q: Question, closed: boolean): Answer {
  if (q.fact === 'visitor') return { fact: 'visitor', occupied: closed }
  if (q.fact === 'store') return { fact: 'store', ore: closed ? 0 : q.world.ore }
  return { fact: 'guard', away: !closed, guarded: closed, escorts: 0 }
}
function apply(q: Question, a: Answer): RaidTarget {
  const t = { ...target(q.world), constraint: q.constraint, guildId: q.guildId }
  if (a.fact === 'visitor') t.occupied = a.occupied
  if (a.fact === 'store') t.ore = a.ore
  if (a.fact === 'guard') {
    t.away = a.away
    t.guarded = a.guarded
    t.escorts = a.escorts
  }
  return t
}
export const tracks = ['My doctrine', 'Yield', 'Shelter', 'Narrow margin', 'Large store', 'Low risk']
export const hold = 'hold'
export type Knowledge = { index: number; answer: Answer }
export function cloud(lesson: Lesson, reading?: Knowledge) {
  const { questions, policy } = lesson
  const policies = [
    policy,
    { ...policy, yieldBias: 100 },
    { ...policy, yieldBias: 0 },
    { ...policy, risk: Math.min(policy.risk, 24) },
    { ...policy, minOre: Math.max(policy.minOre, 10) },
    { ...policy, risk: Math.min(policy.risk, 19) },
  ]
  const routes = policies.map(() => new Set<string>())
  const fixed = reading && questions[reading.index]?.fact === reading.answer.fact ? reading : undefined
  const worlds = questions.map((q, i) =>
    fixed && fixed.index === i
      ? [apply(q, fixed.answer)]
      : [apply(q, alternative(q, false)), apply(q, alternative(q, true))],
  )
  const horizon: RaidTarget[] = []
  function branch(depth: number) {
    if (depth === worlds.length) {
      policies.forEach((p, i) =>
        routes[i].add(
          rank(horizon, p, lesson.actor, lesson.obligations).find((t) => !t.blocked)?.planetId ?? hold,
        ),
      )
      return
    }
    for (const t of worlds[depth]) {
      horizon[depth] = t
      branch(depth + 1)
    }
  }
  branch(0)
  return routes
}
export function richest(lesson: Lesson) {
  return lesson.questions.reduce((n, q, i, all) => (q.world.ore > all[n].world.ore ? i : n), 0)
}
export function score(before: Set<string>[], after: Set<string>[]) {
  let closed = 0,
    settled = 0,
    holds = 0,
    opened = 0
  after.forEach((routes, i) => {
    for (const id of before[i]) if (!routes.has(id)) closed++
    for (const id of routes) if (!before[i].has(id)) opened++
    if (before[i].size > 1 && routes.size === 1) {
      settled++
      if (routes.has(hold)) holds++
    }
  })
  return { closed, settled, holds, opened }
}
export function inspect(lesson: Lesson, index: number, answer?: Answer) {
  const before = cloud(lesson)
  const understood = answer && lesson.questions[index]?.fact === answer.fact
  const after = understood ? cloud(lesson, { index, answer }) : before
  return { before, after, ...score(before, after) }
}
