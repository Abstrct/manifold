import type { Player } from './network'
import type { Forecast } from './raid-log'

// A sketch of coverage. A field reference correlates a later withdrawal.
// It conveys no authority over the worlds, and proves no identity.
export type Sketch = { field: string; sector: number; planets: string[]; expires: number }
export type Recall = { withdraw: string }
export type Strand = Sketch & { seat: number; mine: boolean }
export type Loom = { strands: Strand[]; revoked: string[] }
export const empty = (): Loom => ({ strands: [], revoked: [] })
export const span = 300000
const reference = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)
const planet = (id: unknown): id is string => typeof id === 'string' && /^2-[1-9]\d{0,18}$/.test(id)
const sector = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) > 0
export function parse(data: string, now: number): Sketch | Recall | undefined {
  if (data.length > 768) return
  try {
    const row = JSON.parse(data)
    if (!row || typeof row !== 'object' || Array.isArray(row)) return
    const keys = Object.keys(row).sort().join(',')
    if (keys === 'withdraw' && reference(row.withdraw)) return { withdraw: row.withdraw }
    if (keys !== 'expires,field,planets,sector') return
    if (
      !reference(row.field) ||
      !sector(row.sector) ||
      !Array.isArray(row.planets) ||
      row.planets.length < 1 ||
      row.planets.length > 10 ||
      !row.planets.every(planet) ||
      new Set(row.planets).size !== row.planets.length ||
      !Number.isSafeInteger(now) ||
      !Number.isSafeInteger(row.expires) ||
      row.expires <= now ||
      row.expires > now + span
    )
      return
    return { field: row.field, sector: row.sector, planets: row.planets.slice(), expires: row.expires }
  } catch {
    return
  }
}
export function ownSight(
  player: Player | undefined,
  linked: boolean,
  live: boolean,
  now: number,
  time: string,
  height: number,
) {
  const age = now - Date.parse(time)
  if (
    !linked ||
    !live ||
    !player ||
    !planet(player.planetId) ||
    !sector(player.sector) ||
    !player.observedAt ||
    !Number.isFinite(player.observedAt) ||
    player.observedAt > now ||
    now - player.observedAt >= 105000 ||
    !Number.isSafeInteger(height) ||
    height < 1 ||
    !(player.height === height || player.height === height + 1) ||
    !Number.isFinite(age) ||
    age > 20000 ||
    age < -5000
  )
    return
  return { sector: player.sector, id: player.planetId }
}
export function leave(loom: Loom, ref: string): Loom {
  if (!reference(ref) || loom.revoked.includes(ref)) return loom
  return { strands: loom.strands.filter((s) => s.field !== ref), revoked: [...loom.revoked, ref] }
}
export function visible(loom: Loom, now: number): Loom {
  const strands = loom.strands.filter(
    (s) => s.expires > now && s.expires <= now + span && !loom.revoked.includes(s.field),
  )
  return strands.length === loom.strands.length ? loom : { ...loom, strands }
}
export function join(loom: Loom, item: Sketch | Recall, now: number, mine = false): Loom {
  const view = visible(loom, now)
  const row = parse(JSON.stringify(item), now)
  if (!row) return view
  if ('withdraw' in row) return leave(view, row.withdraw)
  if (
    view.revoked.includes(row.field) ||
    view.strands.some((s) => s.field === row.field || s.sector !== row.sector || (s.mine && mine))
  )
    return view
  const seat = [0, 1, 2].find((i) => !view.strands.some((s) => s.seat === i))
  if (seat == null) return view
  return { ...view, strands: [...view.strands, { ...row, seat, mine }].sort((a, b) => a.seat - b.seat) }
}
export function coverage(loom: Loom, now: number) {
  const { strands } = visible(loom, now)
  const map = new Map<string, number[]>()
  for (const s of strands)
    for (const id of s.planets) {
      const seats = map.get(id) ?? []
      if (!seats.includes(s.seat)) map.set(id, [...seats, s.seat])
    }
  const counts = strands.map((s) => s.planets.length)
  const distinct = map.size
  const overlap = Array.from(map.values()).filter((seats) => seats.length > 1).length
  // The shared edge exists only while the union beats every single field.
  const extra = distinct - Math.max(0, ...counts)
  return { strands, distinct, overlap, extra, map }
}
export function rehearsal(now: number) {
  let loom = empty()
  const fields = [
    [1, 2, 3, 4, 5],
    [3, 6, 7, 8, 9],
    [1, 7, 10, 11, 12],
  ]
  for (const [i, ids] of fields.entries())
    loom = join(
      loom,
      {
        field: '00000000-0000-4000-8000-' + String(i + 1).padStart(12, '0'),
        sector: 7,
        planets: ids.map((n) => '2-' + n),
        expires: now + span,
      },
      now,
    )
  return loom
}
export type Point = { x: number; y: number; id: string; seats: number[] }
export function perimeter(points: Point[]) {
  if (points.length < 3) return points
  const sorted = points.slice().sort((a, b) => a.x - b.x || a.y - b.y)
  const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
  const chain = (list: Point[]) => {
    const edge: Point[] = []
    for (const p of list) {
      while (edge.length >= 2 && cross(edge[edge.length - 2], edge[edge.length - 1], p) <= 0) edge.pop()
      edge.push(p)
    }
    return edge.slice(0, -1)
  }
  return [...chain(sorted), ...chain(sorted.reverse())]
}
// Retain only an opaque local reference for a flight seen during participation.
// A withdrawal or a missing report never amounts to a safe return.
export type Flight = { id: string; status: string }
export function track(previous: Flight[], records: Forecast[], homes: string[]): Flight[] {
  const seen = new Map(previous.map((f) => [f.id, f.status]))
  for (const r of records) {
    const active = !!r.departureHeight && (r.disposition === 'departed' || r.disposition === 'unknown')
    if (!seen.has(r.id) && active && homes.includes(r.actor.planetId)) seen.set(r.id, 'Awaiting return')
    if (
      seen.get(r.id) === 'Awaiting return' &&
      r.disposition === 'returned' &&
      r.report &&
      r.departureHeight &&
      (r.report.height ?? 0) > r.departureHeight
    )
      seen.set(r.id, 'Returned · ' + r.report.outcome)
  }
  return Array.from(seen, ([id, status]) => ({ id, status }))
}
