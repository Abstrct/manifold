// A forecast is not a result. The deployment history keeps both, including
// canceled and unresolved journeys. Only a measured return can teach here.
import { replay, type Forecast, type ReturnReport } from './raid-log'
import type { RaidPolicy, RaidTarget } from './strategy'

const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
const positive = (n: unknown): n is number => count(n) && n > 0
export const player = (s: unknown): s is string => typeof s === 'string' && /^1-[1-9]\d{0,18}$/.test(s)
const world = (s: unknown): s is string => typeof s === 'string' && /^2-[1-9]\d{0,18}$/.test(s)
export function measured(t: RaidTarget) {
  return !!(
    t &&
    player(t.ownerId) &&
    world(t.planetId) &&
    typeof t.name === 'string' &&
    [t.shield, t.ore, t.cannons, t.escorts ?? 0].every(count) &&
    typeof t.away === 'boolean' &&
    [t.guarded, t.occupied, t.partialSurface, t.depleted].every(
      (v) => v === undefined || typeof v === 'boolean',
    ) &&
    !(t.guarded && t.away)
  )
}
export const stamped = (t: RaidTarget, at: number) =>
  measured(t) && positive(t.observedAt) && t.observedAt <= at && at - t.observedAt <= 90000

export type Journey = {
  f: Forecast
  destination: RaidTarget
  result: ReturnReport & { height: number }
}
function confirmed(f: Forecast): Journey | undefined {
  const source = f.actor,
    r = f.report
  if (
    !f.id ||
    !positive(f.time) ||
    !positive(f.height) ||
    f.disposition !== 'returned' ||
    !player(source?.id) ||
    !world(source.planetId) ||
    !/^9-[1-9]\d{0,18}$/.test(source.fleetId) ||
    !positive(f.departureHeight) ||
    !r ||
    !positive(r.height) ||
    r.height <= f.height ||
    r.height < f.departureHeight ||
    !count(r.ore) ||
    !['won', 'lost', 'withdrew'].includes(r.outcome) ||
    (r.outcome !== 'won' && r.ore !== 0) ||
    ![r.homeLoss, r.hullLost, r.cycles].every((n) => n === undefined || count(n)) ||
    !Array.isArray(f.options) ||
    f.options.length > 8 ||
    !f.options.every(measured)
  )
    return
  const destinations = f.options.filter((t) => t.planetId === f.destination)
  if (destinations.length !== 1 || destinations[0].ownerId === source.id || f.destination === source.planetId)
    return
  return { f, destination: destinations[0], result: { ...r, height: r.height } }
}
export function history(records: Forecast[], owner: string) {
  const selected = records.filter((f) => f?.actor?.id === owner && player(owner))
  const byEvent = new Map<string, Journey | null>()
  for (const f of selected) {
    const trip = confirmed(f)
    if (!trip) continue
    const key = f.actor.fleetId + '/' + trip.result.height
    const prior = byEvent.get(key)
    if (prior === undefined) byEvent.set(key, trip)
    else if (
      prior &&
      (prior.f.destination !== f.destination ||
        prior.result.outcome !== trip.result.outcome ||
        prior.result.ore !== trip.result.ore ||
        prior.f.departureHeight !== f.departureHeight)
    )
      byEvent.set(key, null)
  }
  const trips = [...byEvent.values()].filter((v) => !!v).sort((a, b) => a.f.height - b.f.height)
  const open = selected.filter((f) => f.disposition === 'departed').length
  const missing =
    [...byEvent.values()].filter((v) => !v).length +
    selected.filter((f) => f.disposition === 'unknown' || (f.disposition === 'returned' && !confirmed(f))).length
  return {
    trips,
    open,
    missing,
    scans: selected.filter((f) => f.disposition === 'scan').length,
    wins: trips.filter((t) => t.result.outcome === 'won').length,
    losses: trips.filter((t) => t.result.outcome === 'lost').length,
    taken: trips.reduce((n, t) => n + t.result.ore, 0),
  }
}
const harmful = (r: ReturnReport) =>
  r.outcome === 'lost' || (r.homeLoss ?? 0) > r.ore || ((r.hullLost ?? 0) > 0 && r.ore === 0)
const productive = (r: ReturnReport) => r.outcome === 'won' && r.ore > 0 && !harmful(r)

function usable(f: Forecast) {
  return !!(
    count(f.actor.ore) &&
    f.actor.powerVerified === true &&
    f.actor.structs?.length &&
    f.options.every((t) => stamped(t, f.time)) &&
    f.options.every(
      (t) =>
        !t.learned ||
        (count(t.learned.count) && Number.isSafeInteger(t.learned.change) && Math.abs(t.learned.change) <= 100),
    )
  )
}

export function choice(f: Forecast, rule: RaidPolicy) {
  if (!usable(f)) return
  return replay(f, rule).find((t) => !t.blocked)
}
export function compare(trips: Journey[], before: RaidPolicy, after: RaidPolicy) {
  const rows = trips.map(({ f, result }) => {
    const old = choice(f, before),
      next = choice(f, after)
    // Only departures actually taken under the comparison's baseline
    // can be classified. No outcome is assigned to a substitute.
    const known = !!old && old.planetId === f.destination
    const changed = known && next?.planetId !== old.planetId
    return { f, old, next, known, changed, bad: harmful(result), good: productive(result) }
  })
  const eligible = rows.filter((v) => v.known),
    changed = eligible.filter((v) => v.changed)
  return {
    rows,
    eligible: eligible.length,
    unchanged: eligible.length - changed.length,
    skipped: rows.length - eligible.length,
    changed: changed.length,
    harm: changed.filter((v) => v.bad).length,
    useful: changed.filter((v) => v.good).length,
    held: changed.filter((v) => !v.next).length,
  }
}
export function stricter(base: RaidPolicy, next: RaidPolicy) {
  const previous = base.maxHomeOre ?? Infinity,
    cap = next.maxHomeOre ?? Infinity
  return (
    count(next.risk) &&
    next.risk <= base.risk &&
    positive(next.minOre) &&
    next.minOre >= base.minOre &&
    next.minOre <= 1000000 &&
    (next.maxHomeOre == null || (count(cap) && cap <= 1000000)) &&
    cap <= previous &&
    next.reserveWatts === base.reserveWatts &&
    next.yieldBias === base.yieldBias &&
    next.protectRefinery === base.protectRefinery &&
    next.patrolMinutes === base.patrolMinutes &&
    (next.risk < base.risk || next.minOre > base.minOre || cap < previous)
  )
}
export function changes(base: RaidPolicy, next: RaidPolicy): Partial<RaidPolicy> {
  if (!stricter(base, next)) return {}
  if (next.risk !== base.risk) return { risk: next.risk }
  if (next.minOre !== base.minOre) return { minOre: next.minOre }
  return { maxHomeOre: next.maxHomeOre }
}
// One change at a time. Only earlier examples generate or select the
// candidate. Later returns can disqualify a rule but cannot modify it.
export function teach(trips: Journey[], base: RaidPolicy) {
  if (trips.length < 3) return
  const cut = Math.floor((trips.length * 2) / 3)
  const later = trips.slice(cut)
  const earlier = trips.slice(0, cut).filter((t) => t.result.height < later[0].f.height)
  if (earlier.length < 2) return
  const ideas: RaidPolicy[] = []
  for (const { f, result } of earlier) {
    if (!harmful(result)) continue
    const pick = choice(f, base)
    if (!pick || pick.planetId !== f.destination) continue
    ideas.push({ ...base, risk: pick.risk - 1 })
    if (f.actor.ore && result.homeLoss) ideas.push({ ...base, maxHomeOre: f.actor.ore - 1 })
    ideas.push({ ...base, minOre: pick.ore + 1 })
  }
  const candidates = ideas
    .filter((rule) => stricter(base, rule))
    .map((rule) => ({ rule, trial: compare(earlier, base, rule) }))
    .filter(({ trial }) => trial.eligible >= 2 && trial.harm > 0 && !trial.useful)
    .sort((a, b) => b.trial.harm - a.trial.harm || a.trial.changed - b.trial.changed || b.rule.risk - a.rule.risk)
  const best = candidates[0]
  if (!best) return
  const test = compare(later, base, best.rule)
  return { ...best, test, adopt: test.harm > 0 && !test.useful }
}
