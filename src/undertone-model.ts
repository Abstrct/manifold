import type { Player } from './network'
import { CHAIN } from './orders/protocol'

export const span = 5 * 60_000
export const kinds = ['BUILD', 'MINE', 'REFINE', 'RAID'] as const
export type Kind = (typeof kinds)[number]
export type Layer = 'both' | 'within' | 'beyond'
export type Guild = '0-5' | '0-1'
export type Voice = { id: string; name: string; guild: Guild }
export type Work = { kind: Kind; player: string; object: string; start: string }
export type Queue = {
  at: number
  height: number
  jobs: Work[]
  partial: boolean
  waiting: number
}
export type Power = { at: number; load: number; capacity: number }
export type Count = Record<Kind, number>
export type Pulse = { within?: Count; beyond?: Count; power?: Power }
export type Listen = { guild: Guild; hand?: string; at: number }
export const guildName = (id: Guild) => (id === '0-1' ? 'Orbital Hydro' : 'SN Corp')
export const guildId = (key: unknown): key is Guild => key === '0-5' || key === '0-1'
export const handId = (key: unknown): key is string => typeof key === 'string' && /^1-[1-9]\d{0,18}$/.test(key)
export const labels: Record<Kind, string> = {
  BUILD: 'Building',
  MINE: 'Mining',
  REFINE: 'Refining',
  RAID: 'Raiding',
}
export const materials: Record<Kind, string> = {
  BUILD: 'Ratchet',
  MINE: 'Stone',
  REFINE: 'Steam',
  RAID: 'Engine',
}

const record = (x: unknown): Record<string, unknown> =>
  x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {}
function whole(value: unknown) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value
  if (typeof value !== 'string' || !/^\d{1,16}$/.test(value) || !Number.isSafeInteger(Number(value))) return null
  return Number(value)
}
function fresh(at: number, now: number, limit: number) {
  return Number.isFinite(at) && at <= now + 5000 && now - at <= limit
}
export function recent<T extends { at: number }>(sample: T | undefined, now: number) {
  return sample && fresh(sample.at, now, 50_000) ? sample : undefined
}

// Never retain proof material, names, destinations, addresses or funds.
// Each endpoint gets an independent reading. The hand endpoint answers
// a different question, and is never merged into the guild sample.
export function queue(raw: unknown, at: number, hand?: string): Queue | undefined {
  const { data, meta } = record(raw)
  const m = record(meta),
    work = record(record(m.models).work)
  const height = whole(m.height),
    tip = whole(m.observed_tip)
  if (
    !Array.isArray(data) ||
    data.length > (hand ? 256 : 100) ||
    (hand !== undefined && !handId(hand)) ||
    !height ||
    m.chain_id !== CHAIN ||
    m.data_ready !== true ||
    !Array.isArray(m.required_models) ||
    !m.required_models.includes('work') ||
    whole(m.indexed_height) !== height ||
    whole(work.height) !== height ||
    work.ready !== true ||
    !tip ||
    tip < height ||
    tip - height > 40 ||
    (m.protocol != null && m.protocol !== 'v0.24.0') ||
    (m.observed_protocol != null && m.observed_protocol !== 'v0.24.0')
  )
    return
  if (m.source_time != null) {
    const timestamp = String(m.source_time)
      .replace(' ', 'T')
      .replace(/([+-]\d\d)$/, '$1:00')
    if (!fresh(Date.parse(timestamp), at, 75_000)) return
  }
  const jobs = new Map<string, Work>()
  let waiting = 0
  for (const item of data) {
    const r = record(item),
      player = r.player_id,
      object = r.object_id
    const kind = r.category as Kind,
      start = whole(r.block_start)
    if (
      !kinds.includes(kind) ||
      !handId(player) ||
      (hand && hand !== player) ||
      typeof object !== 'string' ||
      !/^[59]-[1-9]\d{0,18}$/.test(object) ||
      (kind === 'RAID') !== object.startsWith('9-') ||
      start === null ||
      start > height
    )
      return
    if (start === 0) {
      waiting++
      continue
    }
    const known = jobs.get(object)
    if (known && (known.player !== player || known.kind !== kind || known.start !== String(start))) return
    jobs.set(object, { player, object, start: String(start), kind })
  }
  return { at, height, waiting, jobs: [...jobs.values()], partial: !hand && data.length === 100 }
}

export function power(raw: unknown, guild: Guild, at: number): Power | undefined {
  const response = record(raw)
  const data = record(
    Array.isArray(response.data) && response.data.length === 1 ? response.data[0] : response.data,
  )
  const load = whole(data.total_load_p),
    capacity = whole(data.total_capacity_p)
  if (response.success !== true || data.guild_id !== guild || load === null || capacity === null) return
  return { at, load: load / 1000, capacity: capacity / 1000 }
}

export function counts(work: Work[]) {
  const c: Count = { BUILD: 0, MINE: 0, REFINE: 0, RAID: 0 }
  for (const { kind } of work) c[kind]++
  return c
}
export function total(c?: Count) {
  return c && kinds.reduce((sum, kind) => sum + c[kind], 0)
}

// The same machine can reappear in a different window. Use its starting
// cycle as part of its identity. Page boundaries are not completion events.
export function changes(previous: Queue, next: Queue) {
  const key = (w: Work) => [w.kind, w.object, w.player, w.start].join('/')
  const minus = (a: Queue, b: Queue) => {
    const seen = new Set(b.jobs.map(key))
    return a.jobs.filter((j) => !seen.has(key(j)))
  }
  if (previous.height >= next.height || previous.at > next.at || !recent(previous, next.at)) return
  return { arrived: minus(next, previous), left: minus(previous, next) }
}

export function divide(sample: Queue, family: ReadonlySet<string>, muted: ReadonlySet<string>) {
  return {
    within: sample.jobs.filter((j) => family.has(j.player)),
    beyond: sample.jobs.filter((j) => !family.has(j.player) && !muted.has(j.player)),
  }
}

// Without a guild reading, unfinished frames and booked rigs remain visible
// from fresh player readings. Fleet movement alone says nothing about a raid.
export function physical(bodies: (Player | undefined)[], guild: Guild, now: number) {
  const jobs: Work[] = []
  let reached = 0
  for (const p of bodies) {
    if (!p || p.guildId !== guild || !p.observedAt || !fresh(p.observedAt, now, 105_000)) continue
    reached++
    const put = (kind: Kind, object: string) => jobs.push({ player: p.id, kind, object, start: '' })
    for (const s of p.structs) if (s.built === false) put('BUILD', s.id)
    for (const r of ['mine', 'refine'] as const)
      if (p[r].online && p[r].structId) put(r === 'mine' ? 'MINE' : 'REFINE', p[r].structId)
  }
  return { reached, jobs }
}

export function projected(pulse: Pulse, layer: Layer, solo?: Kind): Pulse {
  function filter(count?: Count) {
    if (!count || !solo) return count
    return { ...counts([]), [solo]: count[solo] }
  }
  return {
    within: layer === 'beyond' ? undefined : filter(pulse.within),
    beyond: layer === 'within' ? undefined : filter(pulse.beyond),
    power: !solo && layer === 'both' ? pulse.power : undefined,
  }
}
