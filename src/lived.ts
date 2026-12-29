import type { Trace } from './history'
// A fact here describes a witnessed state, not who caused it. Restoring
// local memory must never reproduce a command or a live invitation.
import type { Player } from './network'
import type { Tendency } from './will'

export type MarkKind = 'mine' | 'refine' | 'hurt' | 'mended' | 'visit' | 'built' | 'short' | 'returned' | 'loss'
export type Mark = { hand: string; kind: MarkKind; at: number; site: string; unit: string; window: number }
const kinds: MarkKind[] = ['mine', 'refine', 'hurt', 'mended', 'visit', 'built', 'short', 'returned', 'loss']
export const imprintLimit = 2048
const identifier = (value: string, type: string) =>
  typeof value === 'string' && value.startsWith(type + '-') && /^\d-[1-9]\d{0,18}$/.test(value)
const solid = (n: number) => Number.isSafeInteger(n) && n > 0 && n < 8.64e15
export function readLife(raw: unknown, now = Date.now()): Mark[] {
  if (!Array.isArray(raw)) return []
  const items: Mark[] = []
  for (const m of raw.slice(0, imprintLimit)) {
    if (
      !m ||
      !identifier(m.hand, '1') ||
      !identifier(m.site, '2') ||
      !solid(m.at) ||
      m.at > now + 5000 ||
      !solid(m.window) ||
      !kinds.includes(m.kind) ||
      (['returned', 'short'].includes(m.kind)
        ? m.unit !== ''
        : !identifier(m.unit, m.kind === 'visit' ? '9' : '5'))
    )
      continue
    items.push({ hand: m.hand, at: m.at, site: m.site, kind: m.kind, window: m.window, unit: m.unit })
  }
  return mergeLife([], items)
}
export function signature(m: Mark) {
  return [m.hand, m.site, m.kind, m.unit, m.window].join('/')
}
export function mergeLife(prior: Mark[], entries: Mark[]) {
  const seen = new Set<string>()
  return [...prior, ...entries]
    .sort((a, b) => b.at - a.at)
    .filter((m) => {
      const key = signature(m)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, imprintLimit)
}
function fresh(p: Player, t: number) {
  return (
    !!p.observedAt &&
    solid(p.observedAt) &&
    p.observedAt <= t + 3000 &&
    t - p.observedAt <= 105000 &&
    p.powerVerified === true &&
    !!p.deadline &&
    solid(p.deadline) &&
    p.deadline * 1000 > t &&
    identifier(p.id, '1') &&
    identifier(p.planetId, '2')
  )
}
export function observe(p: Player, prev: Player | undefined, now: number): Mark[] {
  const marks: Mark[] = []
  if (!fresh(p, now)) return marks
  if (prev && (p.height < prev.height || p.observedAt! <= prev.observedAt!)) return marks
  const record = (kind: MarkKind, unit = '', window = p.deadline!) => {
    marks.push({ hand: p.id, site: p.planetId, at: p.observedAt!, unit, kind, window })
  }
  for (const k of ['mine', 'refine'] as const) {
    const job = p[k]
    if (job.solvedToday === true && job.structId && identifier(job.structId, '5')) record(k, job.structId)
  }
  // A silence never proves a loss. Require direct continuity for changes
  // in the chassis, power grade, or local visitor.
  if (
    !prev ||
    prev.id !== p.id ||
    prev.planetId !== p.planetId ||
    !prev.observedAt ||
    p.observedAt! - prev.observedAt > 90000 ||
    !prev.powerVerified
  )
    return marks
  if (p.visitor !== prev.visitor && identifier(p.visitor, '9')) record('visit', p.visitor)
  const before = prev.capacity - prev.load,
    after = p.capacity - p.load
  if (before >= 500 && after < 500) record('short')
  if (prev.visitor && !p.visitor && p.fleetLocation === p.planetId && p.fleetStatus === 'onStation')
    record('returned')
  for (const u of p.structs) {
    if (!u.built || !identifier(u.id, '5')) continue
    const older = prev.structs.find((x) => x.id === u.id && x.type === u.type && x.maxHp === u.maxHp)
    if (!older) continue
    if (!older.built) record('built', u.id)
    else if (u.hp < older.hp && u.hp >= 0) record('hurt', u.id, p.height)
    else if (u.hp === u.maxHp && older.hp < older.maxHp) record('mended', u.id, p.height)
  }
  return marks
}

// Planet activity includes the visitor. Resolve a loss only when the
// exact unit also appeared in this hand's observed fleet or machines.
// A missing frame, disconnected player or personal note is insufficient.
export function confirmedLoss(e: Trace, now: number, prior: Mark[], seen?: Player): Mark | undefined {
  if (
    e.label !== 'Struct lost' ||
    (e.via !== 'guild' && e.via !== 'sensed') ||
    !identifier(e.playerId, '1') ||
    !identifier(e.structId, '5') ||
    !identifier(e.planetId, '2') ||
    !solid(e.height)
  )
    return
  const at = Date.parse(e.time)
  if (!solid(at) || at > now + 5000) return
  const physical =
    seen &&
    fresh(seen, now) &&
    seen.id === e.playerId &&
    seen.observedAt! <= at + 10000 &&
    (seen.planetId === e.planetId || seen.fleetLocation === e.planetId) &&
    seen.structs.some(
      (u) => u.id === e.structId && (u.locationId === seen.fleetId || u.locationId === seen.planetId),
    )
  const witness = prior.find(
    (m) =>
      m.hand === e.playerId &&
      m.unit === e.structId &&
      m.at <= at + 4000 &&
      ['hurt', 'mended', 'built', 'mine', 'refine'].includes(m.kind),
  )
  if (!physical && !witness) return
  return { hand: e.playerId, kind: 'loss', at, site: e.planetId, unit: e.structId, window: e.height }
}

export const words: Record<MarkKind, string> = {
  mine: 'I saw a credited cut.',
  refine: 'I saw a refining credit.',
  loss: 'A part of me was destroyed.',
  hurt: 'Part of my chassis took damage.',
  mended: 'A damaged hull returned to full strength.',
  visit: 'I felt another fleet at home.',
  short: 'I had less than one rig of spare power.',
  returned: 'The visitor left. My fleet was home.',
  built: 'A frame became part of me.',
}

// Dreams and daytime observations can cover the very same event. Combine
// them conservatively. The result is a lower bound, never two votes for one
// credit. A repair releases a daytime scar on that particular unit.
export function rememberDays(night: Record<string, Tendency>, days: Mark[]) {
  const all: Record<string, Tendency> = {}
  const count = new Map<string, Record<'mine' | 'refine' | 'visits' | 'hull', number>>()
  const resolved = new Set<string>()
  const lost = new Map<string, Set<string>>()
  for (const m of days) {
    if (!Object.hasOwn(night, m.hand)) continue
    let tally = count.get(m.hand)
    if (!tally) count.set(m.hand, (tally = { mine: 0, refine: 0, visits: 0, hull: 0 }))
    if (m.kind === 'mine' || m.kind === 'refine') tally[m.kind]++
    if (m.kind === 'visit') tally.visits++
    if (m.kind === 'loss') {
      if (!lost.has(m.hand)) lost.set(m.hand, new Set())
      lost.get(m.hand)!.add(m.unit)
    }
    if (m.kind === 'mended') resolved.add(m.hand + '/' + m.unit)
    if (m.kind === 'hurt' && !resolved.has(m.hand + '/' + m.unit)) tally.hull++
  }
  for (const [id, t] of Object.entries(night)) {
    const c = count.get(id)
    all[id] = c
      ? {
          ...t,
          losses: t.losses + (lost.get(id)?.size || 0),
          mine: Math.max(t.mine, c.mine),
          refine: Math.max(t.refine, c.refine),
          visits: Math.max(t.visits, c.visits),
          hull: Math.max(t.hull, c.hull),
        }
      : t
  }
  return all
}

export function roots(id: string, ancestry: Record<string, { parent: string }>, here: ReadonlySet<string>) {
  const family = [id]
  let next = ancestry[id]?.parent
  while (next && here.has(next) && !family.includes(next) && family.length < 128) {
    family.push(next)
    next = ancestry[next]?.parent
  }
  return family.reverse()
}

export function scars(t: Tendency) {
  if (t.losses) return 'I remember a loss. My first instinct is to stay close to home.'
  if (t.hull) return 'I carry the shape of a wound.'
  if (t.visits >= 2) return 'I recognize the rhythm of repeated visits.'
  if (t.returning) return 'I know the distance home with ore in my hold.'
  if (t.mine && t.refine) return 'I know the weight of ore and the heat of change.'
  if (t.refine) return 'I remember the heat of the refinery.'
  if (t.mine) return 'The resistance of stone is familiar to me.'
  if (t.gaps) return 'I have learned what a break in contact sounds like.'
  return 'This part of me is still becoming.'
}
