import { scoutPlanet, type NetworkEvent, type Player } from './network'
import { guildRead, type Identity } from './orders'
import { lcd } from './orders/protocol'
import type { DuelPact } from './duel'
import type { GuardedReturn } from './ambush-returns'

export interface RaidPolicy {
  risk: number
  minOre: number
  yieldBias: number
  maxHomeOre?: number | null
  protectRefinery?: boolean
  reserveWatts?: number
  patrolMinutes?: number
}

export const defaultRaidPolicy: RaidPolicy = {
  risk: 45,
  minOre: 1,
  yieldBias: 50,
  maxHomeOre: null,
  protectRefinery: true,
  reserveWatts: 0,
  patrolMinutes: 30,
}
export interface Obligations {
  watts: number
  duty?: string
}

export function protectHome(p: Player, policy: RaidPolicy, obligations?: Obligations) {
  if (obligations?.duty) return 'I promised my guild this watch.'
  if (policy.maxHomeOre != null && p.ore > policy.maxHomeOre) return 'Too much ore would be exposed at home.'
  if (
    policy.protectRefinery &&
    p.ore > 0 &&
    p.refine?.online &&
    !p.refine.solvedToday &&
    p.refine.required > 0 &&
    p.refine.progress >= p.refine.required - 1
  )
    return 'My refinery is one step from its yield.'
  if (p.capacity - p.load < (policy.reserveWatts ?? 0) + (obligations?.watts ?? 0))
    return 'I need to restore my power reserve.'
  return null
}

export interface RaidTarget {
  planetId: string
  ownerId: string
  name: string
  ore: number
  shield: number
  cannons: number
  partialSurface?: boolean
  away: boolean
  guildId?: string
  guarded?: boolean
  // Reuse the flagship reading already paid for by a sweep. A patrol
  // still treats every active guard as a closed line.
  guard?: { ship: string; fleet: string; layer: string; hp: number }
  occupied?: boolean
  depleted?: boolean
  escorts?: number
  score: number
  risk: number
  reason: string
  blocked?: string
  observedAt?: number
  constraint?: string
  learned?: { count: number; change: number }
}

export interface RaidLesson {
  target: RaidTarget
  height: number
  outcome: 'won' | 'lost' | 'withdrew'
  ore: number
}

export interface RaidContext {
  bodies: Player[]
  identities: Identity[]
  memories: NetworkEvent[]
  lessons: RaidLesson[]
  // A guarded fight can close a destination. It can never teach an
  // open-route fleet to expect the same risk or yield.
  guarded?: readonly GuardedReturn[]
  avoid: string[]
  policy: RaidPolicy
  obligations?: Obligations
  now?: number
  replay?: boolean
  unavailable?: string
  withdraw?: boolean
  survey?: { cursor: { page: number; pass: number; more: boolean; small?: boolean }; active: () => boolean }
}

export const encounterCycles = 300
export function remainingCycles(height: number, event: number) {
  // A hand behind the return must catch up before its wait starts to fall.
  return Number.isSafeInteger(height) && height > event
    ? Math.max(0, encounterCycles - (height - event))
    : encounterCycles
}
function encounter(p: Player, planet: string, owner: string, ctx: RaidContext) {
  if (
    ctx.lessons.some(
      (l) =>
        p.height - l.height < encounterCycles && (planet === l.target.planetId || owner === l.target.ownerId),
    )
  )
    return 'Recent encounter'
  if (
    !ctx.replay &&
    ctx.guarded?.some((r) => (planet === r.world || owner === r.rival) && remainingCycles(p.height, r.height) > 0)
  )
    return 'Recent ambush return'
}

export interface RaidStep {
  action: 'wait' | 'finish' | 'recall' | RaidLesson['outcome'] | 'unknown'
  reason: string
  ore: number
  height?: number
  homeLoss?: number
}

const playerId = /^1-[1-9]\d{0,18}$/
const planetId = /^2-[1-9]\d{0,18}$/
const fleetId = /^9-[1-9]\d{0,18}$/
const validScale = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100
const bounded = (n: number) => Math.round(Math.max(0, Math.min(100, n)))
const ship = (p: Player) => p.structs.find((s) => s.type === 1 && s.locationId === p.fleetId)

export function raidHold(p: Player, policy: RaidPolicy, obligations?: Obligations): string | null {
  if (
    !validScale(policy.risk) ||
    !validScale(policy.yieldBias) ||
    !Number.isSafeInteger(policy.minOre) ||
    policy.minOre < 1 ||
    policy.minOre > 1_000_000
  )
    return 'Set a valid risk and ore threshold.'
  if (!playerId.test(p.id) || !planetId.test(p.planetId) || !fleetId.test(p.fleetId))
    return 'I need a world and a fleet.'
  if (p.fleetStatus !== 'onStation' || p.fleetLocation !== p.planetId) return 'My fleet is away.'
  if (p.visitor) return 'A visitor is at home.'
  if (p.powerVerified === false) return 'I need a complete power reading.'
  if (!(p.capacity > 0 && p.load <= p.capacity)) return 'I need power to move the fleet.'
  const hull = ship(p)
  if (!hull?.built || !hull.online || !(hull.hp > 0)) return 'I need a live Command Ship.'
  return protectHome(p, policy, obligations)
}

export function protectedWorld(
  p: Player,
  t: Pick<RaidTarget, 'ownerId' | 'planetId' | 'guildId'>,
  ctx: RaidContext,
) {
  if (
    p.id === t.ownerId ||
    p.planetId === t.planetId ||
    ctx.bodies.some((b) => b.id === t.ownerId || b.planetId === t.planetId) ||
    ctx.identities.some((i) => i.playerId === t.ownerId || i.planetId === t.planetId) ||
    ctx.memories.some((e) => e.id.startsWith('born.') && e.playerId === t.ownerId)
  )
    return 'One of my bodies'
  if (p.guildId && p.guildId === t.guildId) return 'My guild'
  if (
    ctx.memories.some(
      (m) => m.label === 'World · Ally' && (m.playerId === t.ownerId || m.planetId === t.planetId),
    )
  )
    return 'Marked as an ally'
}

// Estimate personal exposure from the last 40 comparable encounters. A few
// initial observations should only nudge a decision. Actual yield matters,
// including a confirmed win against a store that was empty by the time we landed.
function experience(t: RaidTarget, lessons: RaidLesson[]) {
  const recent = lessons
    .slice()
    .sort((a, b) => b.height - a.height)
    .slice(0, 40)
  let sum = 0,
    weight = 0,
    count = 0
  for (const [index, lesson] of recent.entries()) {
    const prev = lesson.target
    if (!Number.isSafeInteger(lesson.ore) || lesson.ore < 0 || !Number.isSafeInteger(prev.ore) || prev.ore < 1)
      continue
    const sameOwner = prev.ownerId === t.ownerId
    const sameShieldBand = prev.shield >= 75 === t.shield >= 75
    if (!sameOwner && (prev.away !== t.away || !!prev.cannons !== !!t.cannons || !sameShieldBand)) continue
    const influence = (sameOwner ? 2 : 1) * Math.pow(0.94, index)
    const realized = Math.min(1, lesson.ore / Math.max(1, prev.ore))
    const pressure = lesson.outcome === 'won' ? 12 - realized * 28 : lesson.outcome === 'lost' ? 36 : 16
    sum += pressure * influence
    weight += influence
    count++
  }
  return { count, change: Math.round(sum / (3 + weight)) }
}

// Risk is a heuristic on a 0–100 scale, never a probability. A cannon is a
// sign of investment, not a source of automatic fire against a visiting fleet.
function estimateRisk(p: Player, t: RaidTarget, ctx: RaidContext) {
  const hull = ship(p)
  const hullRisk = hull?.maxHp ? 42 * (1 - hull.hp / hull.maxHp) : 42
  const gridRisk = Math.max(0, 1 - (p.capacity - p.load) / 200) * 12
  const homeRisk = hullRisk + gridRisk + Math.min(28, 5 * Math.log2(1 + p.ore))
  const learned = ctx.replay && t.learned ? t.learned : experience(t, ctx.lessons)
  const exposure = Math.min(30, Math.max(0, t.shield - 25) / 6)
  const risk = bounded(
    homeRisk +
      (t.away ? 18 : 9) +
      exposure +
      t.cannons * 4 +
      (t.depleted ? 8 : 0) +
      Math.min(24, (t.escorts || 0) * 4) +
      learned.change,
  )
  return { risk, learned, gridRisk, hullRisk }
}

// Scores always start from the measured fields, so sliding a policy back and
// forth cannot accumulate corrections from a previous pass.
export function rankTargets(p: Player, targets: RaidTarget[], ctx: RaidContext): RaidTarget[] {
  const { policy } = ctx
  const hold = raidHold(p, policy, ctx.obligations)
  return targets
    .map((t) => {
      // Replay keeps the original affiliations, reservations and learned risk.
      // A new live sweep always computes these again.
      const constraint =
        (ctx.replay && t.constraint) ||
        ctx.unavailable ||
        protectedWorld(p, t, ctx) ||
        (ctx.avoid.includes(t.planetId) && 'Already targeted') ||
        encounter(p, t.planetId, t.ownerId, ctx) ||
        (t.occupied && 'Another fleet is here') ||
        (t.guarded && 'Command Ship on station') ||
        (t.partialSurface && 'Surface unverified') ||
        (ctx.now !== undefined &&
          (!t.observedAt || ctx.now - t.observedAt > 90_000 || ctx.now < t.observedAt) &&
          'Reading faded. Scan again.') ||
        (![t.shield, t.ore, t.cannons, t.escorts ?? 0].every((n) => Number.isSafeInteger(n) && n >= 0) &&
          'Unclear reading') ||
        (t.shield < 25 && 'No opening') ||
        undefined
      const { risk, learned, gridRisk, hullRisk } = estimateRisk(p, t, ctx)
      const blocked =
        constraint ||
        (!Number.isFinite(risk) && 'Unclear reading') ||
        (t.ore < policy.minOre && 'Below ore minimum') ||
        (risk > policy.risk && 'Above risk limit') ||
        hold ||
        undefined
      const bias = 0.1 + (0.8 * policy.yieldBias) / 100
      const score = blocked
        ? 0
        : bounded(Math.min(100, Math.log2(1 + t.ore) * 10) * bias + (100 - risk) * (1 - bias))
      const reason = [
        t.away ? 'Fleet away' : t.guarded ? 'Shields up' : 'Command Ship offline',
        t.shield + ' shield',
        t.cannons > 0 && 'Cannon online',
        t.partialSurface && 'Surface defenses unmeasured',
        t.escorts && t.escorts + ' escorts',
        t.depleted && 'Owner can leave',
        p.ore > 0 && p.ore + ' ore exposed at home',
        gridRisk > 0 && 'Low power reserve',
        hullRisk > 0 && 'Damaged hull',
        learned.count > 0 &&
          learned.count +
            ' past ' +
            (learned.count === 1 ? 'raid' : 'raids') +
            ' (' +
            (learned.change > 0 ? '+' : '') +
            learned.change +
            ' risk)',
      ]
        .filter(Boolean)
        .join(' · ')
      return { ...t, score, risk, reason, blocked, constraint, learned }
    })
    .sort(
      (a, b) =>
        Number(!!a.blocked) - Number(!!b.blocked) ||
        b.score - a.score ||
        a.risk - b.risk ||
        b.ore - a.ore ||
        a.planetId.localeCompare(b.planetId),
    )
}

interface Contact {
  id: string
  planet_id: string
  ore: string | number
  under_attack: number | string
}
interface Holder {
  Player: { id: string; planetId: string; guildId: string; fleetId: string }
  gridAttributes: { ore: string }
}
interface Vessel {
  Fleet: {
    id: string
    owner: string
    status: string
    commandStruct: string
    locationId: string
    locationListForward: string
    space: string[]
    land: string[]
    air: string[]
    water: string[]
  }
}
interface Flagship {
  Struct: { id: string; owner: string; locationId: string; type: string; operatingAmbit?: string }
  structAttributes: { isBuilt: boolean; isOnline: boolean; isDestroyed: boolean; health?: string | number }
}

async function observe(
  owner: string,
  worldId: string,
  survey?: RaidContext['survey'],
): Promise<RaidTarget | null> {
  const observedAt = Date.now()
  if (!playerId.test(owner) || !planetId.test(worldId) || (survey && !survey.active())) return null
  const { Player: rival, gridAttributes } = await lcd<Holder>('/structs/player/' + owner)
  const ore = Number(gridAttributes.ore)
  if (
    rival.id !== owner ||
    rival.planetId !== worldId ||
    typeof rival.guildId !== 'string' ||
    !Number.isSafeInteger(ore) ||
    ore <= 0 ||
    !fleetId.test(rival.fleetId)
  )
    return null
  if (survey && !survey.active()) return null
  const { Fleet: fleet } = await lcd<Vessel>('/structs/fleet/' + rival.fleetId)
  if (
    fleet.id !== rival.fleetId ||
    fleet.owner !== owner ||
    !planetId.test(fleet.locationId) ||
    typeof fleet.commandStruct !== 'string'
  )
    return null
  const away = fleet.status === 'away'
  if (away ? fleet.locationId === worldId : fleet.status !== 'onStation' || fleet.locationId !== worldId)
    return null
  let guarded = false
  let guard: RaidTarget['guard']
  if (!away && fleet.commandStruct) {
    if (survey && !survey.active()) return null
    if (!/^5-[1-9]\d{0,18}$/.test(fleet.commandStruct)) return null
    const { Struct: s, structAttributes: a } = await lcd<Flagship>('/structs/struct/' + fleet.commandStruct)
    if (
      s.id !== fleet.commandStruct ||
      s.owner !== owner ||
      s.locationId !== fleet.id ||
      Number(s.type) !== 1 ||
      [a.isBuilt, a.isOnline, a.isDestroyed].some((v) => typeof v !== 'boolean')
    )
      return null
    guarded = a.isBuilt && a.isOnline && !a.isDestroyed
    if (
      guarded &&
      typeof s.operatingAmbit === 'string' &&
      ['air', 'land', 'water', 'space'].includes(s.operatingAmbit) &&
      /^[1-6]$/.test(String(a.health)) &&
      (typeof a.health === 'string' || typeof a.health === 'number') &&
      [fleet.space, fleet.land, fleet.air, fleet.water].every(
        (slots) => Array.isArray(slots) && slots.every((id) => typeof id === 'string'),
      )
    )
      guard = { ship: s.id, fleet: fleet.id, layer: s.operatingAmbit, hp: Number(a.health) }
  }
  if (survey && !survey.active()) return null
  // A confirmed flagship vetoes the route before a surface-by-surface
  // survey. Never spend dozens of reads on hulls behind a closed shield.
  const partialSurface = !!survey && guarded
  const world = partialSurface ? await surfaceHeader(worldId) : await scoutPlanet(worldId)
  if (
    world.id !== worldId ||
    world.status !== 'active' ||
    world.owner !== owner ||
    typeof world.visitor !== 'string' ||
    !Number.isSafeInteger(world.shield)
  )
    return null
  return {
    observedAt,
    ownerId: owner,
    planetId: worldId,
    guildId: rival.guildId,
    name: world.name || worldId,
    ore,
    shield: world.shield,
    away,
    guarded,
    guard,
    partialSurface,
    occupied: !!world.visitor,
    depleted: world.ore === 0,
    cannons: world.structs.filter((s) => s.type === 19 && s.built && s.online).length,
    escorts: away ? 0 : [fleet.space, fleet.land, fleet.air, fleet.water].flat().filter(Boolean).length,
    score: 0,
    risk: 0,
    reason: '',
  }
}

async function surfaceHeader(id: string) {
  const row = await lcd<
    Surface & {
      Planet: { name?: string }
      planetAttributes: { planetaryShield: string }
      gridAttributes: { ore: string }
    }
  >('/structs/planet/' + id)
  return {
    id: row.Planet.id,
    status: row.Planet.status,
    owner: row.Planet.owner,
    name: row.Planet.name,
    visitor: row.Planet.locationListStart,
    shield: Number(row.planetAttributes.planetaryShield),
    ore: Number(row.gridAttributes.ore),
    structs: [],
  }
}

// One away page and one rotating general page per sweep. Away is a useful
// lead, and an on-station ship can still be offline. Neither is proof.
export async function findTargets(p: Player, ctx: RaidContext): Promise<RaidTarget[]> {
  const path = '/player/raid/search?min_ore=1&not_under_attack=1&rival_guilds_only=1&page='
  const cursor = ctx.survey?.cursor
  // The guild orders stores from largest to smallest. Start a deliberate
  // small haul search at the far end, still checking away fleets first.
  let page = cursor?.page ?? 1
  if (cursor?.small) {
    const count = await guildRead<{ count: string | number }[]>(path + '1&count_only=1', p.id)
    const total = count?.[0]?.count
    if (
      !Array.isArray(count) ||
      count.length !== 1 ||
      !/^\d+$/.test(String(total)) ||
      !Number.isSafeInteger(Number(total))
    )
      throw Error('Incomplete count.')
    if (!ctx.survey?.active() || !Number(total)) return []
    page = Math.max(1, Math.ceil(Number(total) / 100) - page + 1)
  }
  const [away, stores] = await Promise.all([
    guildRead<Contact[]>(path + '1&fleet_away_only=1', p.id),
    guildRead<Contact[]>(path + page, p.id),
  ])
  if (!Array.isArray(away) || !Array.isArray(stores)) throw new Error('Incomplete survey.')
  if (cursor) cursor.more = cursor.small ? page > 1 : stores.length >= 100
  const unique = new Map<string, Contact>()
  const planets = new Set<string>()
  const rotate = (rows: Contact[], stride: number) => {
    const start = ((cursor?.pass ?? Math.floor(p.height / 30)) * stride) % Math.max(1, rows.length)
    return [...rows.slice(start), ...rows.slice(0, start)]
  }
  for (const row of [...rotate(away, 6), ...rotate(cursor?.small ? [...stores].reverse() : stores, 7)]) {
    if (
      !playerId.test(row.id) ||
      !planetId.test(row.planet_id) ||
      ![0, '0'].includes(row.under_attack) ||
      !Number.isSafeInteger(Number(row.ore)) ||
      Number(row.ore) < 1 ||
      unique.has(row.id) ||
      planets.has(row.planet_id) ||
      ctx.avoid.includes(row.planet_id) ||
      protectedWorld(p, { ownerId: row.id, planetId: row.planet_id }, ctx) ||
      encounter(p, row.planet_id, row.id, ctx)
    )
      continue
    unique.set(row.id, row)
    planets.add(row.planet_id)
    if (unique.size >= 6) break
  }
  const sample = [...unique.values()]
  const results: RaidTarget[] = []
  let failures = 0
  // A surface scan may itself read multiple hulls. Limit concurrent planets.
  for (let i = 0; i < sample.length; i += 2) {
    if (ctx.survey && !ctx.survey.active()) break
    const batch = await Promise.allSettled(
      sample.slice(i, i + 2).map((row) => observe(row.id, row.planet_id, ctx.survey)),
    )
    for (const read of batch) {
      if (read.status === 'rejected') failures++
      else if (read.value) results.push(read.value)
    }
  }
  if (failures && failures === sample.length) throw new Error('The sweep lost its signal.')
  return rankTargets(p, results, { ...ctx, now: Date.now() })
}

export async function recheckTarget(p: Player, target: RaidTarget, ctx: RaidContext) {
  const fresh = await observe(target.ownerId, target.planetId)
  return fresh && rankTargets(p, [fresh], { ...ctx, now: Date.now() })[0]
}

type Activity = {
  category: string
  planet_id: string
  block_height: string | number
  detail?: string | Record<string, unknown>
  detail_json?: Record<string, unknown>
}

const step = (action: RaidStep['action'], reason: string, ore = 0): RaidStep => ({ action, reason, ore })

// A return is not evidence of a victory. Correlate this expedition with a
// later terminal event for this exact fleet and planet. Other raids and
// unrelated changes to our ore balance say nothing about this expedition.
export function raidResult(
  rows: Activity[],
  fleet: string,
  planet: string,
  startHeight: number,
): RaidStep | null {
  for (const row of rows) {
    const height = Number(row.block_height)
    if (
      row.category !== 'raid_status' ||
      row.planet_id !== planet ||
      !Number.isSafeInteger(height) ||
      height <= startHeight
    )
      continue
    let d = row.detail_json ?? row.detail
    if (typeof d === 'string') {
      try {
        d = JSON.parse(d) as Record<string, unknown>
      } catch {
        continue
      }
    }
    if (!d || d.fleet_id !== fleet || (d.planet_id && d.planet_id !== planet)) continue
    if (d.status === 'raidSuccessful') {
      if (!/^\d+$/.test(String(d.seized_ore)) || !Number.isSafeInteger(Number(d.seized_ore))) return null
      const ore = Number(d.seized_ore)
      return {
        ...step('won', ore ? 'My fleet returned with ' + ore + ' ore.' : 'I reached an empty store.', ore),
        height,
      }
    }
    if (d.status === 'attackerDefeated') return { ...step('lost', 'I lost my Command Ship.'), height }
    if (d.status === 'attackerRetreated') return { ...step('withdrew', 'My fleet withdrew.'), height }
    if (d.status === 'demilitarized')
      return { ...step('withdrew', 'The owner left the world. My fleet returned.'), height }
  }
  return null
}

interface Surface {
  Planet: { id: string; owner: string; locationListStart: string; status: string }
}
interface Opening {
  category: string
  objectId: string
  planetId: string
  proofVersion: number
  height: string
  firstLegalHeight: string
  displayedShield: string
  status: string
}

// Ignore cached fleet positions when deciding whether to finish or recall.
// The v0.24 work view can change while we wait, even for the same opening.
export async function inspectRaid(
  p: Player,
  target: RaidTarget,
  startHeight: number,
  ctx?: RaidContext,
  duel?: DuelPact,
): Promise<RaidStep> {
  try {
    return await checkExpedition(p, target, startHeight, ctx, duel)
  } catch {
    // A missed observation may be retried. It never authorizes another order.
    return step('unknown', 'I lost the signal from this expedition.')
  }
}

async function checkExpedition(
  p: Player,
  target: RaidTarget,
  startHeight: number,
  ctx?: RaidContext,
  duel?: DuelPact,
): Promise<RaidStep> {
  const unknown = step('unknown', 'I can’t verify this expedition yet.')
  if (
    !fleetId.test(p.fleetId) ||
    !planetId.test(p.planetId) ||
    !planetId.test(target.planetId) ||
    !playerId.test(target.ownerId) ||
    !Number.isSafeInteger(startHeight) ||
    startHeight < 1
  )
    return unknown
  const { Fleet: fleet } = await lcd<Vessel>('/structs/fleet/' + p.fleetId)
  if (fleet.id !== p.fleetId || fleet.owner !== p.id) return unknown
  if (fleet.status === 'onStation' && fleet.locationId === p.planetId) {
    const path =
      '/planet-activity/player/' + p.id + '/page/1?category=raid_status&order=desc&since_height=' + startHeight
    const events = await guildRead<Activity[]>(path, p.id)
    const result = raidResult(events, fleet.id, target.planetId, startHeight)
    if (result) {
      // Only name a verified seizure at home. A partial feed cannot prove that
      // no raid took place. A duplicate event must never double the loss.
      for (const row of events) {
        if (row.planet_id !== p.planetId || Number(row.block_height) > result.height!) continue
        let d = row.detail_json ?? row.detail
        if (typeof d === 'string') {
          try {
            d = JSON.parse(d) as Record<string, unknown>
          } catch {
            continue
          }
        }
        const attacker = String(d?.fleet_id)
        if (attacker === fleet.id || !fleetId.test(attacker)) continue
        const loss = raidResult([row], attacker, p.planetId, startHeight)
        if (loss?.action === 'won') result.homeLoss = Math.max(loss.ore, result.homeLoss ?? 0)
      }
      return result
    }
    return p.height - startHeight <= 6 ? step('wait', 'Listening for my fleet.') : unknown
  }
  if (
    fleet.status !== 'away' ||
    fleet.locationId !== target.planetId ||
    typeof fleet.locationListForward !== 'string'
  )
    return unknown
  if (p.powerVerified === false || !(p.capacity > 0 && p.load <= p.capacity) || !ship(p)?.online)
    return step('unknown', 'I need power and an active Command Ship.')
  if (ctx?.withdraw) return step('recall', 'My campaign calls me home.')
  if (p.visitor) return step('recall', 'A visitor is at home.')
  const protect = ctx && protectHome(p, ctx.policy, ctx.obligations)
  if (protect) return step('recall', protect)
  if (fleet.locationListForward) return step('recall', 'Another fleet reached the opening first.')
  const [{ Planet: world }, work] = await Promise.all([
    lcd<Surface>('/structs/planet/' + target.planetId),
    lcd<Opening>('/structs/work/raid/' + p.fleetId),
  ])
  if (
    world.id !== target.planetId ||
    world.status !== 'active' ||
    world.locationListStart !== fleet.id ||
    work.objectId !== fleet.id ||
    work.category !== 'raid' ||
    work.planetId !== target.planetId
  )
    return unknown
  if (world.owner !== target.ownerId) return step('recall', 'The owner has changed.')
  if (work.status === 'closed' || work.status === 'queued') return step('recall', 'I lost the opening.')
  const height = Number(work.height)
  const first = Number(work.firstLegalHeight)
  if (
    work.proofVersion !== 1 ||
    !Number.isSafeInteger(height) ||
    !Number.isSafeInteger(first) ||
    first <= 0 ||
    height <= startHeight
  )
    return unknown
  if (ctx) {
    if (protectedWorld(p, target, ctx)) return step('recall', 'I recognize a friendly signal.')
    const shield = Number(work.displayedShield) || target.shield
    const { risk } = estimateRisk(p, { ...target, shield }, ctx)
    if (!validScale(risk) || risk > ctx.policy.risk) return step('recall', 'The danger is above my limit.')
  }
  if (work.status === 'waiting' && height < first) {
    const delay = first - height
    return step('wait', 'Opening in ' + delay + (delay === 1 ? ' cycle.' : ' cycles.'))
  }
  if (work.status !== 'eligible' || height < first) return unknown
  const { Player: rival, gridAttributes } = await lcd<Holder>('/structs/player/' + target.ownerId)
  if (rival.id !== target.ownerId || rival.planetId !== target.planetId || typeof rival.guildId !== 'string')
    return unknown
  if (
    (p.guildId && p.guildId === rival.guildId) ||
    (ctx && protectedWorld(p, { ...target, guildId: rival.guildId }, ctx))
  )
    return step('recall', 'I recognize a friendly signal.')
  if (duel) {
    if (
      ctx ||
      !duel.current() ||
      p.id !== duel.guest ||
      world.id !== duel.world ||
      duel.host !== rival.id ||
      duel.guild !== rival.guildId ||
      rival.fleetId !== duel.fleet ||
      !([0, '0'] as unknown[]).includes(gridAttributes.ore)
    )
      return step('recall', 'The duel ended.')
    return step('finish', 'I hold the empty world.')
  }
  if (!(Number(gridAttributes.ore) >= (ctx?.policy.minOre ?? 1)))
    return step('recall', 'The store is below my threshold.')
  return step('finish', 'I hold the opening.')
}
