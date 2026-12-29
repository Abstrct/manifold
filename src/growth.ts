import { forecast, decodeStation, type Station } from './energy-path'
import { callings, type Calling, type Feeling } from './will'
import { LCD } from './orders/protocol'
import { designation } from './birth-model'

export const origins = [
  { id: '0-5', label: 'SN Corp' },
  { id: '0-1', label: 'Orbital Hydro' },
] as const
export const needs = [25, 575, 1075] as const
export type Origin = (typeof origins)[number]['id']
export type Trigger = 'power' | 'mine' | 'refine'
export type Invitation = Readonly<{
  origin: Origin
  station: string
  parent: string
  family: readonly string[]
  name: string
  minimum: (typeof needs)[number]
  reserve: number
  when: Trigger
  at: number
  until: number
  inherited: Calling
  key?: string
}>
export type Gate = Pick<Station, 'count' | 'id' | 'share' | 'capacity' | 'cap' | 'closing' | 'load'> & {
  at: number
  guild: Origin
}
export type Room = { now: number; next: number; sharing: number; pressure: number; holds: string[] }
const older = (ms: number, now: number, gap: number) =>
  !Number.isSafeInteger(ms) || ms > now + 3000 || now - ms > gap
async function glimpse(path: string, signal: AbortSignal) {
  const response = await fetch(LCD + '/structs/' + path, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
    credentials: 'omit',
    cache: 'no-store',
  })
  if (!response.ok) throw Error('No reading.')
  return response.json()
}
export async function entry(guild: Origin, signal: AbortSignal): Promise<Gate> {
  const at = Date.now()
  if (!origins.some((g) => g.id === guild)) throw Error('Unknown guild.')
  const { Guild: g } = await glimpse('guild/' + guild, signal)
  if (g.id !== guild || !/^4-[1-9]\d{0,18}$/.test(g.entrySubstationId)) throw Error('No entry.')
  const id = g.entrySubstationId
  const reading = await glimpse('substation/' + id, signal)
  const node = decodeStation(id, reading)
  if (typeof node.closing !== 'boolean') throw Error('Unknown status.')
  return { ...node, at, guild }
}
// Avoid counting the whole grid as available to one body. Estimate the
// post-arrival share in milliwatts and hold every local pledge separately.
export function headroom(node: Gate, hands: Feeling[], minimum: number, reserve: number, now = Date.now()): Room {
  const holds: string[] = []
  const valid =
    Number.isSafeInteger(node.count) &&
    node.count >= 0 &&
    node.count < Number.MAX_SAFE_INTEGER &&
    [node.share, node.load, node.capacity, node.cap].every(
      (n) => Number.isFinite(n) && n >= 0 && Number.isSafeInteger(Math.round(n * 1000)),
    )
  const next = valid ? forecast(node, 1) : 0
  const current = valid ? forecast(node, 0) : 0
  let sharing = 0,
    pressure = 0
  if (
    !valid ||
    node.closing !== false ||
    older(node.at, now, 45_000) ||
    (node.count > 0 && Math.abs(current - node.share) > 0.0011)
  )
    holds.push('I need a fresh reading of the supply.')
  if (next < minimum + reserve) holds.push('The next share cannot carry this hand and its reserve.')
  for (const h of hands) {
    const p = h.body
    if (
      !p ||
      p.id !== h.id ||
      !p.powerVerified ||
      h.free == null ||
      !Number.isFinite(h.free) ||
      !p.observedAt ||
      older(p.observedAt, now, 105_000)
    ) {
      holds.push('I need every hand in reach before I grow.')
      continue
    }
    if (p.visitor) holds.push('A visitor has reached one of my worlds.')
    if (p.substationId !== node.id) continue
    sharing++
    if (
      h.task &&
      !((h.task === 'Extracting ore' && p.mine.online) || (h.task === 'Refining ore' && p.refine.online))
    )
      holds.push('A hand on this supply is still changing. I will wait for the next reading.')
    if (
      p.personalCapacity == null ||
      !Number.isFinite(p.personalCapacity) ||
      p.personalCapacity < 0 ||
      !Number.isFinite(p.load) ||
      p.load < 0 ||
      !Number.isFinite(h.reserved) ||
      h.reserved < 0
    ) {
      holds.push('I need the power held by each hand.')
      continue
    }
    if (Math.min(h.free, p.personalCapacity + next - p.load - h.reserved) < reserve) pressure++
  }
  if (pressure) holds.push('This share would leave a hand below its reserve.')
  if (sharing > node.count) holds.push('The number of hands on this branch changed.')
  return { now: node.share, next, pressure, sharing, holds: [...new Set(holds)] }
}

export function signOf(h?: Feeling, when: Trigger = 'power') {
  const p = h?.body
  const task = p && when !== 'power' ? p[when] : undefined
  return p && p.planetId && task && task.structId && p.deadline
    ? [h!.id, p.planetId, when, task.structId, p.deadline].join('/')
    : undefined
}
export function invite(
  draft: Omit<Invitation, 'at' | 'until' | 'key' | 'family'>,
  hands: Feeling[],
  now = Date.now(),
): Invitation | undefined {
  const { parent, origin, station, inherited, minimum, when, reserve } = draft
  const family = hands.map((h) => h.id)
  const h = hands.find((h) => h.id === parent)
  const name = draft.name.trim().normalize('NFC')
  if (
    !designation(name) ||
    !h?.body ||
    !family.length ||
    new Set(family).size !== family.length ||
    !family.every((id) => /^1-[1-9]\d{0,18}$/.test(id)) ||
    !origins.some((g) => g.id === origin) ||
    !/^4-[1-9]\d{0,18}$/.test(station) ||
    !needs.includes(minimum) ||
    !Number.isSafeInteger(reserve) ||
    reserve < 0 ||
    reserve > 1_000_000 ||
    !['power', 'mine', 'refine'].includes(when) ||
    !callings.includes(inherited)
  )
    return
  const key = signOf(h, when)
  if (
    when !== 'power' &&
    (!key || h.body[when].solvedToday !== false || !h.body.deadline || h.body.deadline * 1000 <= now)
  )
    return
  return Object.freeze({
    origin,
    station,
    name,
    reserve,
    when,
    minimum,
    inherited,
    parent,
    at: now,
    until: Math.min(now + 60 * 60000, when === 'power' ? Infinity : h.body.deadline! * 1000),
    key,
    family: Object.freeze(family),
  })
}
export const sameFamily = (rule: Invitation, ids: string[]) =>
  ids.length === rule.family.length &&
  new Set(ids).size === ids.length &&
  ids.every((id) => rule.family.includes(id))
export function evaluateGrowth(rule: Invitation, hands: Feeling[], gate: Gate, now: number) {
  const fail = (why: string) => ({ decision: 'stop' as const, why })
  const wait = (why: string) => ({ decision: 'wait' as const, why })
  if (now < rule.at || now >= rule.until) return fail('The opening closed.')
  if (
    !sameFamily(
      rule,
      hands.map((h) => h.id),
    )
  )
    return fail('My family changed.')
  if (gate.guild !== rule.origin || gate.id !== rule.station) return fail('The entrance to this guild changed.')
  const room = headroom(gate, hands, rule.minimum, rule.reserve, now)
  if (room.holds.length) return wait(room.holds[0])
  if (rule.when !== 'power') {
    const h = hands.find((h) => h.id === rule.parent)
    if (!rule.key || rule.key !== signOf(h, rule.when)) return fail('A different machine or window answered.')
    if (h?.body?.[rule.when].solvedToday !== true || h.body.observedAt! <= rule.at)
      return wait('I am waiting for a new ' + (rule.when === 'mine' ? 'extraction' : 'refining') + ' step.')
  }
  return { decision: 'open' as const, why: 'There is room.' }
}
