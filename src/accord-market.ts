// A reading and a counterfactual only. No order is available here.
import { guildRead } from './orders'
import { units } from './collective'
import { guildId, playerId, publicGet } from './accord-sensor'

export interface Offer {
  id: string
  owner: string
  station: string
  currency: string
  restricted: boolean
  step: bigint
  price: bigint
  min: bigint
  max: bigint
  shortest: bigint
  longest: bigint
}
type Row = Record<string, unknown>
export function decode(raw: unknown, source: 'guild' | 'public'): Offer | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Row
  const pub = source === 'public'
  if (pub && (r.closing !== false || r.reserveSetAside !== false)) return null
  const { id, owner } = r
  const station = pub ? r.substationId : r.substation_id,
    access = pub ? r.accessPolicy : r.access_policy
  const price = units(pub ? (r.rate as Row)?.amount : r.rate_amount),
    currency = pub ? (r.rate as Row)?.denom : r.rate_denom
  const inc = pub ? r.rateCapacity : r.rate_capacity
  const step = inc === undefined ? 1n : units(inc)
  const min = units(pub ? r.capacityMinimum : r.capacity_minimum),
    max = units(pub ? r.capacityMaximum : r.capacity_maximum)
  const shortest = units(pub ? r.durationMinimum : r.duration_minimum),
    longest = units(pub ? r.durationMaximum : r.duration_maximum)
  if (
    typeof id !== 'string' ||
    !/^10-[1-9]\d{0,18}$/.test(id) ||
    (!playerId(owner) && !guildId(owner)) ||
    typeof station !== 'string' ||
    !/^4-[1-9]\d{0,18}$/.test(station) ||
    typeof currency !== 'string' ||
    !/^(ualpha|uguild\.0-[1-9]\d{0,18})$/.test(currency) ||
    !['openMarket', 'guildMarket'].some((a) => a === access) ||
    step === null ||
    price === null ||
    min === null ||
    !max ||
    shortest === null ||
    !longest ||
    min > max ||
    shortest > longest
  )
    return null
  return {
    id,
    owner,
    station,
    price,
    currency,
    restricted: access === 'guildMarket',
    step: step || 1n,
    min,
    max,
    shortest,
    longest,
  }
}
export function estimate(o: Offer, watts: string, duration: string) {
  if (!/^[1-9]\d{0,7}$/.test(watts) || !/^[1-9]\d{0,8}$/.test(duration)) return null
  const cycles = BigInt(duration),
    request = BigInt(watts) * 1000n
  if (cycles < o.shortest || cycles > o.longest) return null
  const quantity = ((request > o.min ? request : o.min) + o.step - 1n) / o.step
  const capacity = quantity * o.step
  if (capacity > o.max) return null
  return { ...o, capacity, cost: quantity * cycles * o.price }
}
export function decimal(value: bigint, places: number) {
  const divisor = 10n ** BigInt(places)
  const tail = String(value % divisor)
    .padStart(places, '0')
    .replace(/0+$/, '')
  return (value / divisor).toLocaleString('en-US') + (tail ? '.' + tail : '')
}
export function label(currency: string, cost: bigint) {
  return currency === 'ualpha'
    ? decimal(cost, 6) + ' g Alpha'
    : cost.toLocaleString('en-US') + ' μ · guild ' + currency.slice(7)
}
export async function market(id: string | null, stop: AbortSignal) {
  let rows: unknown = playerId(id) ? await guildRead<unknown>('/provider/market', id).catch(() => null) : null
  stop.throwIfAborted()
  const source = Array.isArray(rows) ? 'guild' : 'public'
  let partial = false
  if (!Array.isArray(rows)) {
    const page = await publicGet<{ Provider: unknown[]; pagination?: { next_key?: string } }>(
      '/structs/provider?pagination.limit=100',
      AbortSignal.any([stop, AbortSignal.timeout(8500)]),
    )
    rows = page.Provider
    partial = !page.pagination || !!page.pagination.next_key
  }
  if (!Array.isArray(rows)) throw Error('No offers')
  const offers = rows
    .slice(0, 500)
    .map((r) => decode(r, source))
    .filter((o): o is Offer => !!o)
  return { offers, partial: partial || rows.length > 500, source, at: Date.now() }
}
