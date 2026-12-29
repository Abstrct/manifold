// A held sweep can explain a decision without ever becoming a result.
// Work from the campaign's captured rule, home, obligations and learned
// pressure. Return only questions for another look, never a candidate.
import { replay, type Forecast } from './raid-log'
import type { RaidTarget } from './strategy'
import { player, stamped } from './predation-history'

const whole = (n: unknown, limit = Number.MAX_SAFE_INTEGER): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= limit
const watts = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0
const guild = (s: string | undefined) => typeof s === 'string' && /^0-[1-9]\d{0,18}$/.test(s)
function recorded(f: Forecast, id: string, now: number) {
  const { actor: p, policy: r } = f
  if (
    !player(id) ||
    p?.id !== id ||
    !guild(p.guildId) ||
    !/^2-[1-9]\d{0,18}$/.test(p.planetId) ||
    p.fleetId !== '9-' + id.slice(2) ||
    !whole(p.ore) ||
    p.powerVerified !== true ||
    !watts(p.capacity) ||
    !watts(p.load) ||
    !whole(p.observedAt) ||
    !p.observedAt ||
    p.observedAt > f.time ||
    f.time - p.observedAt > 90000 ||
    !Array.isArray(p.structs) ||
    !p.structs.every((s) => s && whole(s.hp)) ||
    !r ||
    !whole(r.risk, 100) ||
    !whole(r.yieldBias, 100) ||
    !whole(r.minOre, 1_000_000) ||
    !r.minOre ||
    !watts(r.reserveWatts ?? 0) ||
    !watts(f.obligations?.watts ?? 0) ||
    (r.maxHomeOre != null && !whole(r.maxHomeOre, 1_000_000)) ||
    typeof f.id !== 'string' ||
    !f.id ||
    !whole(f.height) ||
    !f.height ||
    !whole(f.time) ||
    !f.time ||
    f.time > now ||
    (f.disposition !== 'hold' && f.disposition !== 'scan') ||
    f.destination !== undefined ||
    f.report !== undefined ||
    f.departureHeight !== undefined ||
    !Array.isArray(f.options) ||
    !f.options.length ||
    f.options.length > 8 ||
    !f.options.every(
      (t) =>
        stamped(t, f.time) &&
        guild(t.guildId) &&
        whole(t.risk, 100) &&
        whole(t.score, 100) &&
        typeof t.guarded === 'boolean' &&
        typeof t.occupied === 'boolean' &&
        typeof t.partialSurface === 'boolean' &&
        (!t.partialSurface || (t.guarded && t.cannons === 0)) &&
        (!t.constraint || typeof t.constraint === 'string') &&
        (!t.blocked || typeof t.blocked === 'string') &&
        (!t.learned ||
          (whole(t.learned.count) &&
            Number.isSafeInteger(t.learned.change) &&
            Math.abs(t.learned.change) <= 100)),
    )
  )
    return false
  if (
    new Set(f.options.map((t) => t.planetId)).size !== f.options.length ||
    new Set(f.options.map((t) => t.ownerId)).size !== f.options.length
  )
    return false
  // A record which no longer reproduces its own reading is not a question
  // we can answer. A later policy cannot explain an earlier stop.
  const replayed = replay(f, r)
  return f.options.every((t) => {
    const copy = replayed.find((v) => v.planetId === t.planetId)
    return copy && copy.blocked === t.blocked && copy.risk === t.risk && copy.constraint === t.constraint
  })
}
export const sameView = (a: RaidTarget, b: RaidTarget) =>
  a.planetId === b.planetId && a.ownerId === b.ownerId && a.observedAt === b.observedAt
const instant = (t: RaidTarget) => [t.planetId, t.ownerId, t.observedAt].join('/')
export function holds(records: Forecast[], id: string, now: number) {
  const seen = new Set<string>()
  return records
    .slice(0, 48)
    .filter((f) => f?.actor?.id === id && recorded(f, id, now) && f.options.every((t) => !!t.blocked))
    .sort((a, b) => a.time - b.time)
    .filter((f) => {
      const key = f.options.map(instant).sort().join(',')
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .reverse()
}

export type Sample = { f: Forecast; t: RaidTarget }
export type Witness = { id: string; name: string; slot: number }
export type Line = Sample & Witness
const sameWorld = (a: RaidTarget, b: RaidTarget) =>
  sameView(a, b) &&
  a.guildId === b.guildId &&
  a.ore === b.ore &&
  a.shield === b.shield &&
  a.guarded === b.guarded &&
  a.guard?.ship === b.guard?.ship &&
  a.guard?.fleet === b.guard?.fleet &&
  a.guard?.layer === b.guard?.layer &&
  a.guard?.hp === b.guard?.hp &&
  a.occupied === b.occupied &&
  a.partialSurface === b.partialSurface &&
  a.cannons === b.cannons &&
  a.away === b.away &&
  a.escorts === b.escorts &&
  a.depleted === b.depleted
// An exact shared observation is stronger than a similar height or name.
// A cached sweep seen later must not invent a hand at this instant.
export function witnesses(records: Forecast[], roster: Witness[], focus: Sample, now: number): Line[] {
  const { f, t } = focus
  const lead = roster.find((h) => h.id === f.actor.id)
  if (!lead) return []
  const rows: Line[] = [{ ...lead, f, t }]
  const ids = new Set([lead.id])
  for (const item of records.slice(0, 48)) {
    if (
      !item ||
      item.actor?.guildId !== f.actor.guildId ||
      ids.has(item.actor.id) ||
      Math.abs(item.time - f.time) > 2000
    )
      continue
    const hand = roster.find((h) => h.id === item.actor.id)
    if (!hand || !recorded(item, hand.id, now) || !item.options.every((q) => q.blocked)) continue
    const match = item.options.find((q) => sameWorld(q, t))
    if (!match) continue
    ids.add(hand.id)
    rows.push({ ...hand, f: item, t: match })
  }
  return [rows[0], ...rows.slice(1).sort((a, b) => a.slot - b.slot)]
}
// Reveal only the next measured sighting of this owner on this world
// through this hand. A later sighting is not evidence of a raid.
export function after(records: Forecast[], { f, t }: Sample, now: number) {
  for (const item of records
    .slice(0, 48)
    .filter((x) => x?.actor?.id === f.actor.id && x.time > f.time)
    .sort((a, b) => a.time - b.time)) {
    if (!recorded(item, f.actor.id, now)) continue
    const next = item.options.find(
      (a) => a.planetId === t.planetId && a.ownerId === t.ownerId && a.observedAt! > f.time,
    )
    if (next) return next
  }
}

export type Suppose = {
  guard?: boolean
  visitor?: boolean
  lost?: boolean
  stores?: 'empty' | 'floor'
  risk?: number
}
export type Reading = {
  reason: string
  state: 'held' | 'hidden' | 'ask' | 'lost'
  risk?: number
  bare?: string
}
export function test({ f, t }: Sample, move: Suppose, floor: number, protectedNow?: string): Reading {
  if (move.lost) return { state: 'lost', reason: 'I lost contact.' }
  const hold = (reason: string): Reading => ({ reason, state: 'held' })
  if (protectedNow) return hold(protectedNow)
  if (t.ownerId === f.actor.id || t.planetId === f.actor.planetId || t.guildId === f.actor.guildId)
    return hold('Protected world')
  const rule = { ...f.policy, risk: move.risk ?? f.policy.risk }
  if (!whole(rule.risk, 100) || !whole(floor, 1_000_000) || !floor) return hold('Incomplete rule')
  const q = { ...t }
  // Release only a physical condition which this exact hypothesis changes.
  // Every opaque constraint (a pledge, recent encounter, ally…) is retained.
  if (move.guard) {
    q.guarded = !t.guarded
    if (t.guarded) {
      q.away = true
      q.escorts = 0
      q.guard = undefined
      if (q.constraint === 'Command Ship on station') q.constraint = undefined
    } else q.away = false
  }
  if (move.visitor) {
    q.occupied = !t.occupied
    if (t.occupied && q.constraint === 'Another fleet is here') q.constraint = undefined
  }
  if (move.stores === 'empty') q.ore = 0
  if (move.stores === 'floor') q.ore = floor
  const forecast = { ...f, options: [q] }
  const value = replay(forecast, rule)[0]
  if (value.blocked === 'Surface unverified' && q.partialSurface && !q.guarded && !q.occupied) {
    // The fast scout stopped at the guard. Even a favorable lower bound
    // still needs an unseen surface. Never offer it as a clear route.
    const bare = replay({ ...f, options: [{ ...q, partialSurface: false }] }, rule)[0]
    return { state: 'hidden', reason: 'Surface unknown', risk: bare.risk, bare: bare.blocked }
  }
  return value.blocked
    ? { state: 'held', reason: value.blocked, risk: value.risk }
    : { reason: 'Worth a fresh look', risk: value.risk, state: 'ask' }
}

// Find a smallest combination of the offered changes. Prefer to leave my
// own risk ceiling intact. Reaching an unknown surface only asks a question.
export function smallest(s: Sample, protectedNow?: string) {
  let best: { count: number; move: Suppose; reading: Reading } | undefined
  const { f, t } = s
  for (let mask = 0; mask < 8; mask++) {
    if ((mask & 1 && !t.guarded) || (mask & 2 && !t.occupied) || (mask & 4 && t.ore >= f.policy.minOre)) continue
    const move: Suppose = {}
    if (mask & 1) move.guard = true
    if (mask & 2) move.visitor = true
    if (mask & 4) move.stores = 'floor'
    let reading = test(s, move, f.policy.minOre, protectedNow)
    if (reading.risk !== undefined && reading.risk > f.policy.risk) {
      move.risk = reading.risk
      reading = test(s, move, f.policy.minOre, protectedNow)
    }
    if (reading.state !== 'ask' && (reading.state !== 'hidden' || reading.bare)) continue
    const count = Object.keys(move).length
    if (
      !best ||
      count < best.count ||
      (count === best.count && best.move.risk !== undefined && move.risk === undefined)
    )
      best = { count, move, reading }
  }
  return best
}
