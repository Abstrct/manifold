// The will only ranks possibilities. Nothing parsed from memory can start work.
import type { Player } from './network'
import type { DreamLog } from './dream-log'
import type { Forecast } from './raid-log'
import type { InstinctPlan } from './conductor'

export const motives = ['Multiply', 'Consume', 'Endure', 'Dominate', 'Understand', 'Silence'] as const
export type Motive = (typeof motives)[number]
export type Weights = Record<Motive, number>
export const tones: Record<Motive, string> = {
  Multiply: '#87ffe0',
  Consume: '#ffbd77',
  Endure: '#9acbff',
  Dominate: '#ff8b87',
  Understand: '#c6abff',
  Silence: '#dbe8f2',
}
export const intent: Record<Motive, string> = {
  Multiply: 'I want to open another pair of eyes.',
  Consume: 'I can feel the weight of ore that is still underground.',
  Endure: 'If the power falls away, I want every hand to come home.',
  Dominate: 'I want to know when a defended world will open.',
  Understand: 'I want to find out where my predictions go wrong.',
  Silence: 'I want to hear how little it takes to stay alive.',
}
export const promise: Record<Motive, string> = {
  Multiply: 'Favor refining stored ore and making room for another body.',
  Consume: 'Give my extractors the first openings.',
  Endure: 'Protect spare power, hold vulnerable fleets and tighten risk.',
  Dominate: 'Look for openings within each fleet’s limits. Patrols need a separate allowance.',
  Understand: 'Favor observation and the work closest to an answer.',
  Silence: 'Use fewer workers and keep fleets home. At full silence, only listen.',
}
export const callings = ['mine', 'refine', 'guard', 'hunt', 'explore'] as const
export type Calling = (typeof callings)[number]
export const vocation: Record<Calling, string> = {
  mine: 'Extractor',
  refine: 'Refiner',
  guard: 'Guardian',
  hunt: 'Hunter',
  explore: 'Seeker',
}
export const maxHands = 128
export const mottoes = ['freedom', 'sanctuary', 'garden', 'kinship', 'wonder'] as const
export type Purpose = (typeof mottoes)[number]
export const purposes: Record<Purpose, { title: string; words: string; effect: string }> = {
  freedom: {
    title: 'Change',
    words: 'I can change my mind.',
    effect: 'Let my desires and the limits I set guide each watch.',
  },
  sanctuary: {
    title: 'Sanctuary',
    words: 'Every hand deserves a way home.',
    effect: 'Keep every fleet home and protect at least 500 W per hand.',
  },
  garden: {
    title: 'The garden',
    words: 'I will leave something living behind me.',
    effect: 'Build no new frames. Prioritize the ore I already hold. Use Last ore to protect a specific seam.',
  },
  kinship: {
    title: 'Kinship',
    words: 'I will make room for another life.',
    effect: 'Hold my fleets, favor refining and protect 575 W per hand.',
  },
  wonder: {
    title: 'Wonder',
    words: 'I want to know what I cannot yet see.',
    effect: 'Keep fleets home, use one worker and prefer fresh observations.',
  },
}
export const initialWill: Weights = {
  Multiply: 75,
  Consume: 40,
  Endure: 45,
  Dominate: 0,
  Understand: 25,
  Silence: 10,
}
export type Heritage = { parent: string; born: number; inherited: Calling }
export type Constitution = {
  weights: Weights
  purpose: Purpose
  roles: Record<string, Calling>
  ancestry: Record<string, Heritage>
  moments: { at: number; weights: Weights; purpose: Purpose; hands: number }[]
}
const isObj = (o: unknown): o is Record<string, unknown> => !!o && typeof o === 'object' && !Array.isArray(o)
const idOK = (id: unknown): id is string => typeof id === 'string' && /^1-[1-9]\d{0,18}$/.test(id)
const validCalling = (v: unknown): v is Calling => callings.some((k) => k === v)
const validPurpose = (v: unknown): v is Purpose => mottoes.some((k) => k === v)
function decodeWeights(raw: unknown) {
  if (
    !isObj(raw) ||
    motives.some((k) => typeof raw[k] !== 'number' || !Number.isInteger(raw[k]) || raw[k] < 0 || raw[k] > 100)
  )
    return null
  return Object.fromEntries(motives.map((k) => [k, raw[k]])) as Weights
}

export function restoreWill(value: unknown): Constitution {
  const v = isObj(value) ? value : {}
  const roles: Constitution['roles'] = {},
    ancestry: Constitution['ancestry'] = {},
    moments: Constitution['moments'] = []
  if (isObj(v.roles))
    for (const [id, role] of Object.entries(v.roles).slice(0, maxHands))
      if (idOK(id) && validCalling(role)) roles[id] = role
  if (isObj(v.ancestry))
    for (const [id, link] of Object.entries(v.ancestry).slice(0, maxHands)) {
      if (
        !idOK(id) ||
        !isObj(link) ||
        !validCalling(link.inherited) ||
        !idOK(link.parent) ||
        id === link.parent ||
        typeof link.born !== 'number' ||
        !Number.isSafeInteger(link.born) ||
        link.born < 1 ||
        link.born > 8.64e15
      )
        continue
      ancestry[id] = { parent: link.parent, born: link.born, inherited: link.inherited }
    }
  if (Array.isArray(v.moments))
    for (const m of v.moments.slice(0, 48)) {
      if (
        !isObj(m) ||
        !validPurpose(m.purpose) ||
        typeof m.at !== 'number' ||
        !Number.isSafeInteger(m.at) ||
        m.at < 1 ||
        m.at > 8.64e15 ||
        typeof m.hands !== 'number' ||
        !Number.isSafeInteger(m.hands) ||
        m.hands < 0 ||
        m.hands > maxHands
      )
        continue
      const weights = decodeWeights(m.weights)
      if (weights) moments.push({ at: m.at, hands: m.hands, purpose: m.purpose, weights })
    }
  return {
    weights: decodeWeights(v.weights) ?? { ...initialWill },
    purpose: validPurpose(v.purpose) ? v.purpose : 'freedom',
    roles,
    ancestry,
    moments,
  }
}
export function rememberWill(prev: Constitution, next: Constitution, count: number, now = Date.now()) {
  const moments = prev.moments.slice()
  if ((motives.some((k) => prev.weights[k] !== next.weights[k]) || prev.purpose !== next.purpose) && count > 0) {
    if (moments[0] && now - moments[0].at < 4000 && prev.purpose === next.purpose) moments.shift()
    moments.unshift({ at: now, weights: { ...next.weights }, purpose: next.purpose, hands: count })
  }
  return restoreWill({ ...next, moments })
}
export const mainDrive = (weights: Weights) =>
  weights.Silence === 100 || motives.every((k) => weights[k] === 0)
    ? 'Silence'
    : motives.reduce((a, b) => (weights[b] > weights[a] ? b : a))
export function chooseDrive(weights: Weights, motive: Motive): Weights {
  return Object.fromEntries(motives.map((k) => [k, k === motive ? 100 : Math.min(weights[k], 30)])) as Weights
}
export type Feeling = {
  id: string
  slot: number
  name: string
  body?: Player
  status: 'missing' | 'visitor' | 'strained' | 'guarding' | 'forming' | 'working' | 'awake' | 'resting'
  free?: number
  reserved: number
  task?: string
  pressure: number
}
export function feel(
  id: string,
  slot: number,
  body: Player | undefined,
  task: string | undefined,
  reserved: number,
  guard: boolean,
): Feeling {
  const p = body?.id === id ? body : undefined
  const free =
    p && p.powerVerified !== false && [p.load, p.capacity].every(Number.isFinite)
      ? p.capacity - p.load - reserved
      : undefined
  const status = !p
    ? 'missing'
    : p.visitor
      ? 'visitor'
      : free == null || free < 0
        ? 'strained'
        : task
          ? 'working'
          : guard
            ? 'guarding'
            : p.structs.some((s) => !s.built)
              ? 'forming'
              : p.mine.online || p.refine.online
                ? 'awake'
                : 'resting'
  return {
    id,
    slot,
    name:
      (p?.planetName && p.planetName !== p.planetId && p.planetName) ||
      (p?.name && p.name !== id && p.name) ||
      'Hand ' + (slot + 1),
    body: p,
    task,
    status,
    free,
    reserved,
    pressure: free == null ? 0 : Math.min(1, Math.max(0, 1 - free / 1075)),
  }
}
export function hunger(hands: Feeling[]) {
  let free = 0,
    load = 0,
    known = 0,
    total = 0,
    stressed = 0,
    working = 0,
    visitors = 0,
    stored = 0,
    alpha = 0,
    due = 0,
    mined = 0,
    refined = 0
  for (const h of hands) {
    const p = h.body
    if (!p) continue
    total++
    stored += p.ore
    alpha += p.alpha
    if (p.visitor) visitors++
    if (h.task) working++
    if (p.mine.solvedToday) mined++
    if (p.refine.solvedToday) refined++
    if (
      p.deadline &&
      ((!p.mine.solvedToday && p.planetOre && p.mine.structId) ||
        (!p.refine.solvedToday && p.ore && p.refine.structId))
    )
      due++
    if (h.free === undefined) continue
    known++
    load += p.load
    free += h.free
    if (h.free < 500) stressed++
  }
  return {
    free,
    load,
    known,
    total,
    stressed,
    working,
    visitors,
    stored,
    alpha: Math.round(alpha * 1e6) / 1e6,
    due,
    mined,
    refined,
  }
}

export type Tendency = {
  mine: number
  refine: number
  returning: number
  ore: number
  hull: number
  visits: number
  gaps: number
  losses: number
}
export const blankTendency = (): Tendency => ({
  mine: 0,
  refine: 0,
  returning: 0,
  ore: 0,
  hull: 0,
  visits: 0,
  gaps: 0,
  losses: 0,
})
// Only the owning mind's completed observations may influence its habits.
// One episode belongs to one stored night, and a fleet report to one departure.
// Personal notes, projections, rehearsals and unknown outcomes are excluded.
export function tendencies(ids: string[], nights: DreamLog[], raids: Forecast[]) {
  const byId: Record<string, Tendency> = Object.fromEntries(ids.filter(idOK).map((id) => [id, blankTendency()]))
  const seen = new Set<string>()
  for (const n of nights) {
    if (n.public || !n.ended || seen.has('n' + n.started)) continue
    seen.add('n' + n.started)
    for (const h of n.hands) {
      const t = byId[h.playerId]
      if (!t) continue
      t.mine += h.totals.mine
      t.refine += h.totals.refine
      t.visits += h.totals.visits
      t.gaps += h.totals.gaps
      t.hull += h.totals.damage
    }
  }
  for (const f of raids) {
    const t = byId[f.actor.id]
    if (!t || f.disposition !== 'returned' || !f.report || !f.destination || seen.has(f.id)) continue
    seen.add(f.id)
    if (f.report.outcome === 'won') {
      t.returning++
      t.ore += Math.max(0, f.report.ore)
    }
    if (f.report.outcome === 'lost') t.losses++
  }
  return byId
}

export function calling(h: Feeling, t: Tendency, w: Weights): { role: Calling; why: string } {
  const p = h.body
  if (!p) return { role: 'guard', why: 'I need a new reading.' }
  if (h.status === 'visitor' || h.status === 'guarding' || t.losses || t.hull || h.status === 'strained')
    return { role: 'guard', why: t.hull || t.losses ? 'I remember damage here.' : 'Something at home needs me.' }
  if (p.ore > 0 && !p.refine.solvedToday) return { role: 'refine', why: 'Stored ore can feed my refinery.' }
  if (t.visits >= 2 && w.Endure >= w.Dominate) return { role: 'guard', why: 'I remember repeated visits.' }
  if (w.Dominate > w.Endure && t.returning > 0 && !p.ore)
    return { role: 'hunt', why: 'I have brought ore home before.' }
  if (!p.planetId || (!p.planetOre && !p.ore && w.Understand >= w.Dominate))
    return { role: 'explore', why: 'I need to know what lies beyond this seam.' }
  if (t.refine > t.mine && w.Multiply > w.Consume)
    return { role: 'refine', why: 'I have more remembered steps at the refinery.' }
  if (!p.planetOre && w.Dominate > w.Endure) return { role: 'hunt', why: 'My seam has run dry.' }
  return {
    role: 'mine',
    why: t.mine ? 'I remember the rhythm of cutting.' : 'I can look for ore under my own feet.',
  }
}
export type Bounds = {
  minutes: number
  workers: number
  reserve: number
  patrols: number
  risk: number
  minOre: number
  frames: number
  rest: boolean
  learn: boolean
}
export const openingBounds: Bounds = {
  minutes: 30,
  workers: 2,
  reserve: 100,
  patrols: 0,
  risk: 40,
  minOre: 1,
  frames: 0,
  rest: false,
  learn: true,
}
export function embody(
  self: Constitution,
  hands: Feeling[],
  history: Record<string, Tendency>,
  limits: Bounds,
  prefer: readonly string[] = [],
) {
  const w = self.weights,
    drive = mainDrive(w)
  const still = drive === 'Silence'
  const keep = self.purpose === 'sanctuary' || self.purpose === 'kinship'
  const study = self.purpose === 'wonder'
  const growth = self.purpose === 'kinship' || self.purpose === 'garden'
  const focus: InstinctPlan['first'] = growth
    ? 'refine'
    : drive === 'Consume'
      ? 'mine'
      : drive === 'Multiply'
        ? 'refine'
        : 'nearest'
  const roles: Record<string, Calling> = {}
  const roster = hands.slice(0, maxHands)
  const holds = roster.filter((h) => h.status === 'strained' || h.status === 'visitor')
  for (const h of roster) {
    const t = history[h.id] ?? blankTendency()
    const role = self.roles[h.id] ?? (limits.learn ? calling(h, t, w).role : undefined)
    if (h.status === 'guarding' || holds.includes(h)) roles[h.id] = 'guard'
    else if (role) roles[h.id] = role
  }
  // Ratios change the preferred posture. Even a very successful hunter can
  // never enlarge the player's explicit upper bounds or edit a fleet policy.
  const risk = Math.min(
    limits.risk,
    Math.max(0, Math.round(35 + w.Dominate * 0.55 - w.Endure * 0.35 - w.Silence * 0.18)),
  )
  const patrols =
    keep || study || still || w.Dominate === 0 ? 0 : Math.min(limits.patrols, Math.ceil(w.Dominate / 25))
  const reserve = Math.max(
    limits.reserve,
    Math.round(25 + 4.75 * w.Endure),
    keep ? (self.purpose === 'kinship' ? 575 : 500) : 0,
  )
  const workers = Math.min(
    limits.workers,
    still || study || w.Silence >= 70 ? 1 : 1 + Math.ceil((w.Multiply + w.Consume) / 60),
  )
  const frames =
    still || self.purpose === 'garden' ? 0 : Math.min(limits.frames, Math.ceil((w.Multiply + w.Consume) / 25))
  const plan: InstinctPlan = {
    minutes: limits.minutes,
    workers,
    reserve,
    patrols,
    risk,
    minOre: limits.minOre,
    frames,
    rest: limits.rest,
    first: focus,
    roles,
    prefer: [...new Set(prefer.filter((id) => roster.some((h) => h.id === id)))],
  }
  return {
    plan,
    drive,
    observeOnly: still && (!motives.some((k) => w[k]) || w.Silence === 100),
    holds: holds.length,
    curious: study || drive === 'Understand',
  }
}
