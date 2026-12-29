import type { Player } from './network'
import type { CampaignFleet } from './campaign'
import type { Row } from './predation-field'
import { encounterCycles, type RaidTarget } from './strategy'
import type { Visit } from './sortie'
import { guardHold, richest } from './challenge'

// A watch lives in the open Hunt room. None of this capability is serialized.
export type Terms = { minOre: number; risk: number; reserve: number }
const valid = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max
export const fits = (v: Terms, bounds: Terms) =>
  valid(v.risk, 0, 100) &&
  valid(v.minOre, 1, 1000000) &&
  valid(v.reserve, 25, 1000000000) &&
  v.risk <= bounds.risk &&
  v.minOre >= bounds.minOre &&
  v.reserve >= bounds.reserve
export function limits(row: Row, plan: { risk?: number; minOre?: number; reserve: number }): Terms {
  return {
    risk: Math.min(row.rule.risk, plan.risk ?? 100),
    minOre: Math.max(row.rule.minOre, plan.minOre ?? 1),
    reserve: Math.ceil(Math.max(25, row.rule.reserveWatts ?? 0, plan.reserve)),
  }
}
export function vessel(p: Player) {
  const units = p.structs.filter((s) => s.locationId === p.fleetId)
  return {
    ship: units.find((s) => s.type === 1)?.id,
    gun: units.find((s) => s.type === 8 && s.ambit === 'land')?.id,
    crew: units
      .map((s) => s.id)
      .sort()
      .join('/'),
  }
}
export function bind(p: Player, address: string, terms: Terms, small: boolean, at: number) {
  const { ship, gun, crew } = vessel(p)
  if (
    !address ||
    !ship ||
    !gun ||
    !/^5-[1-9]\d{0,18}$/.test(ship) ||
    !/^5-[1-9]\d{0,18}$/.test(gun) ||
    ship === gun ||
    !/^9-[1-9]\d{0,18}$/.test(p.fleetId) ||
    !/^2-[1-9]\d{0,18}$/.test(p.planetId) ||
    !/^1-[1-9]\d{0,18}$/.test(p.id) ||
    !/^0-[1-9]\d{0,18}$/.test(p.guildId) ||
    !fits(terms, terms) ||
    !valid(at, 1, Number.MAX_SAFE_INTEGER - 300000)
  )
    return
  return Object.freeze({
    id: p.id,
    address,
    fleet: p.fleetId,
    ship,
    gun,
    crew,
    world: p.planetId,
    guild: p.guildId,
    branch: p.substationId,
    terms: Object.freeze({ ...terms }),
    small,
    start: at,
    until: at + 300000,
  })
}
export type Watch = NonNullable<ReturnType<typeof bind>>
export function same(w: Watch, p: Player, address: string) {
  const { ship, gun, crew } = vessel(p)
  return (
    address === w.address &&
    p.id === w.id &&
    p.planetId === w.world &&
    p.guildId === w.guild &&
    p.fleetId === w.fleet &&
    p.substationId === w.branch &&
    ship === w.ship &&
    gun === w.gun &&
    crew === w.crew
  )
}
export type Search = { rounds: number; next: number; pending?: { at: number; tag: string } }
export function nextStep(w: Watch, s: Search, fleet: CampaignFleet | undefined, now: number) {
  if (now < w.start || now >= w.until) return 'expired'
  if (fleet?.enabled) return 'changed'
  if (s.pending) {
    if (now < s.pending.at || !fleet || fleet.tag !== s.pending.tag) return 'changed'
    if (fleet.phase === 'scouting') return 'wait'
    if (fleet.phase !== 'idle' || !fleet.searchedAt || fleet.searchedAt > now) return 'changed'
    // A shared promise can resolve after arming and still be an old search.
    return fleet.searchedAt < s.pending.at ? 'cached' : 'read'
  }
  if (fleet?.phase === 'scouting') return 'changed'
  if (s.rounds >= 4) return 'finished'
  return now >= s.next ? 'ask' : 'wait'
}
export type Option = { target: RaidTarget; why: string }
export function options(
  row: Row,
  terms: Terms,
  now: number,
  since: number,
  hands: ReadonlySet<string>,
  guilds: ReadonlySet<string>,
  memories: Memory[],
): Option[] {
  return row.targets
    .filter((t) => t.guarded)
    .sort(richest)
    .map((target) => {
      const t = target
      const why =
        guardHold(t, row.id, terms, now, hands, guilds, true) ||
        (!t.observedAt || t.observedAt < since || now - t.observedAt >= 90000
          ? 'I need a newer sighting.'
          : '') ||
        (!t.guard ||
        !/^5-[1-9]\d{0,18}$/.test(t.guard.ship) ||
        !/^9-[1-9]\d{0,18}$/.test(t.guard.fleet) ||
        !/^0-[1-9]\d{0,18}$/.test(t.guildId!) ||
        !valid(t.risk, 0, 100)
          ? 'I cannot verify this guard.'
          : '') ||
        (memories.some(
          (m) =>
            (m.world === t.planetId || m.rival === t.ownerId) &&
            (row.body?.height ?? 0) - m.height < encounterCycles &&
            m.outcome !== 'held',
        )
          ? 'I only just visited this rival.'
          : '')
      return { target, why }
    })
}
export function explain(choices: Option[]) {
  const first = choices.find((v) => !v.why)?.target
  if (first) return first.name + ' leads with ' + first.ore + ' ore at exposure ' + first.risk + '.'
  if (!choices.length) return 'I found no guards on station.'
  const top = choices.find(({ target: t }) => t.shield === 25 && t.escorts === 0) ?? choices[0]
  return top.target.name + ' · ' + top.why
}

// Store measurements only. A note cannot select, resume or dispatch a visit.
// An interruption before settlement leaves the attempted visit unresolved.
export type Memory = {
  when: number
  height: number
  world: string
  rival: string
  floor: number
  ceiling: number
  seen: number
  risk: number
  shots: number
  outcome: 'held' | 'unknown' | 'won' | 'lost' | 'withdrew'
  ore?: number
}
export function note(w: Watch, t: RaidTarget, height: number, visit: Visit): Memory {
  const r = visit.result
  const measured = !!(
    visit.sent &&
    r &&
    !visit.uncertain &&
    r.height > visit.sent &&
    Number.isSafeInteger(r.height) &&
    valid(r.ore, 0, Number.MAX_SAFE_INTEGER) &&
    (r.outcome === 'won' || r.ore === 0)
  )
  return {
    when: w.start,
    height: measured ? r!.height : (visit.sent ?? height),
    world: t.planetId,
    rival: t.ownerId,
    floor: w.terms.minOre,
    ceiling: w.terms.risk,
    seen: visit.offered ?? t.ore,
    risk: visit.exposure ?? t.risk,
    shots: visit.shots,
    outcome: measured ? r!.outcome : visit.uncertain || visit.sent ? 'unknown' : 'held',
    ore: measured ? r!.ore : undefined,
  }
}
const shelf = (id: string) => 'echo.ambush.v1.' + id
export function recall(id: string): Memory[] {
  try {
    const list = JSON.parse(localStorage.getItem(shelf(id)) ?? '[]')
    if (Array.isArray(list))
      return list
        .slice(0, 12)
        .filter(
          (m: Memory) =>
            m &&
            /^2-[1-9]\d{0,18}$/.test(m.world) &&
            /^1-[1-9]\d{0,18}$/.test(m.rival) &&
            [m.when, m.height, m.seen, m.floor].every((n) => valid(n, 1, Number.MAX_SAFE_INTEGER)) &&
            valid(m.risk, 0, m.ceiling) &&
            valid(m.ceiling, 0, 100) &&
            valid(m.shots, 0, 3) &&
            ['won', 'lost', 'withdrew', 'held', 'unknown'].includes(m.outcome) &&
            (m.outcome === 'held' || m.outcome === 'unknown'
              ? m.ore === undefined
              : m.outcome === 'won'
                ? valid(m.ore!, 0, Number.MAX_SAFE_INTEGER)
                : m.ore === 0),
        )
  } catch {
    /* An unreadable note can never give an order. */
  }
  return []
}
export function remember(id: string, m: Memory) {
  try {
    const kept = [m, ...recall(id).filter((old) => old.when !== m.when)].slice(0, 12)
    localStorage.setItem(shelf(id), JSON.stringify(kept))
    return kept
  } catch {
    return [m]
  }
}
export function lesson(m: Memory, terms: Terms) {
  const result =
    m.outcome === 'held'
      ? 'I held before departure.'
      : m.outcome === 'unknown'
        ? 'I cannot verify this outcome. Check the fleet.'
        : m.outcome === 'lost'
          ? 'I lost my Command Ship.'
          : m.outcome === 'withdrew'
            ? 'I withdrew.'
            : m.ore
              ? 'I returned with ' + m.ore + ' ore.'
              : 'I returned empty.'
  if (m.outcome === 'held' || m.outcome === 'unknown' || !fits(terms, terms)) return result
  return (
    result +
    ' ' +
    (m.seen < terms.minOre
      ? 'This ore floor would close that line.'
      : m.risk > terms.risk
        ? 'This exposure limit would close that line.'
        : 'That sighting still fits these two limits.')
  )
}
