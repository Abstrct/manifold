import type { Player } from './network'
import { LCD } from './network'

export interface Feed {
  id: string
  source: string
  type: string
  watts: number
  agreement?: { id: string; providerId: string; endBlock: number }
}
export interface Station {
  id: string
  owner: string
  capacity: number
  load: number
  count: number
  cap: number
  share: number
  feeds: Feed[]
  complete: boolean
  closing: boolean
}
export interface Provider {
  id: string
  substationId: string
  closing: boolean
  owner: string
}
export interface PowerMap {
  station: Station
  upstream: Station[]
  providers: Provider[]
  partial: boolean
  at: number
}
const stationId = /^4-[1-9]\d{0,18}$/
const feedId = /^6-[1-9]\d{0,18}$/
type Page<T> = { pagination: { next_key: string | null }; [key: string]: T[] | { next_key: string | null } }
function value(n: unknown) {
  if (!/^\d+$/.test(String(n)) || !Number.isSafeInteger(Number(n))) throw Error('Incomplete reading.')
  return Number(n)
}
const watts = (n: unknown) => value(n) / 1000
async function read<T>(part: string, signal: AbortSignal): Promise<T> {
  const r = await fetch(LCD + '/structs/' + part, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
    cache: 'no-store',
    credentials: 'omit',
  })
  if (!r.ok) throw Error('Supply path unavailable.')
  return r.json()
}

export function decodeStation(
  id: string,
  raw: {
    Substation: { id: string; owner: string; deletion_pending: boolean }
    gridAttributes: Record<string, string>
  },
): Station {
  if (!stationId.test(id) || raw.Substation.id !== id) throw Error('Supply path changed.')
  const g = raw.gridAttributes
  return {
    id,
    owner: raw.Substation.owner,
    capacity: watts(g.capacity),
    load: watts(g.load),
    count: value(g.connectionCount),
    cap: watts(g.connectionCapacityMaximum),
    share: watts(g.connectionCapacity),
    closing: raw.Substation.deletion_pending,
    feeds: [],
    complete: false,
  }
}

type Agreement = { id: string; providerId: string; allocationId: string; endBlock: string }
type Allocation = { id: string; destinationId: string; sourceObjectId: string; type: string }
type AllocationInfo = { Allocation: Allocation; gridAttributes: { power: string } }

// Bound every inspection. Truncation or failed side reads leave the
// authoritative single-share value visible and the loss forecast qualified.
export async function powerMap(id: string, signal: AbortSignal): Promise<PowerMap> {
  if (!stationId.test(id)) throw Error('No identifiable branch.')
  const at = Date.now()
  let partial = false
  async function page<T>(path: string, key: string) {
    try {
      const result = await read<Page<T>>(path + '?pagination.limit=100', signal)
      if (!result.pagination || result.pagination.next_key) partial = true
      const entries = result[key]
      if (Array.isArray(entries)) return entries
    } catch {
      signal.throwIfAborted()
    }
    partial = true
    return []
  }
  const [source, providers, agreements] = await Promise.all([
    read<Parameters<typeof decodeStation>[1]>('substation/' + id, signal),
    page<Provider>('provider', 'Provider'),
    page<Agreement>('agreement', 'Agreement'),
  ])
  const station = decodeStation(id, source)
  const queue = [station]
  const visited = new Set([id])
  for (const node of queue) {
    const listings = await page<Allocation>('allocation_by_destination/' + node.id, 'Allocation')
    const links = listings.filter((a) => feedId.test(a.id) && a.destinationId === node.id).slice(0, 12)
    for (let i = 0; i < links.length; i += 3) {
      const batch = await Promise.allSettled(
        links.slice(i, i + 3).map(async (a) => {
          const { Allocation: link, gridAttributes: g } = await read<AllocationInfo>('allocation/' + a.id, signal)
          if (link.id !== a.id || link.destinationId !== node.id || !link.sourceObjectId)
            throw Error('Supply changed.')
          const agreement = agreements.find((x) => x.allocationId === a.id)
          return {
            id: a.id,
            type: link.type,
            source: link.sourceObjectId,
            watts: watts(g.power),
            agreement: agreement
              ? { id: agreement.id, providerId: agreement.providerId, endBlock: value(agreement.endBlock) }
              : undefined,
          }
        }),
      )
      signal.throwIfAborted()
      for (const result of batch) if (result.status === 'fulfilled') node.feeds.push(result.value)
    }
    node.feeds.sort((a, b) => b.watts - a.watts)
    node.complete =
      node.feeds.length === listings.length &&
      Math.round(node.feeds.reduce((sum, f) => sum + f.watts * 1000, 0)) === Math.round(node.capacity * 1000)
    if (!node.complete) partial = true
    for (const feed of node.feeds) {
      if (!stationId.test(feed.source) || visited.has(feed.source)) continue
      if (visited.size >= 5) {
        partial = true
        break
      }
      visited.add(feed.source)
      try {
        queue.push(decodeStation(feed.source, await read('substation/' + feed.source, signal)))
      } catch {
        signal.throwIfAborted()
        partial = true
      }
    }
  }
  return {
    station,
    upstream: queue.slice(1),
    providers: providers.filter((p) => visited.has(p.substationId)),
    partial,
    at,
  }
}

export function suppliers(node: Station) {
  const totals = new Map<string, number>()
  for (const f of node.feeds) totals.set(f.source, (totals.get(f.source) || 0) + Math.round(f.watts * 1000))
  return [...totals].sort((a, b) => b[1] - a[1]).map(([id, mw]) => ({ id, watts: mw / 1000 }))
}

export function forecast(node: Pick<Station, 'capacity' | 'count' | 'cap' | 'load'>, added: number, loss = 0) {
  if (!Number.isSafeInteger(added) || added < 0 || loss < 0 || !Number.isFinite(loss))
    throw Error('Invalid scenario.')
  const input = Math.max(0, Math.round((node.capacity - loss) * 1000))
  const available = Math.max(0, Number((BigInt(input) * 9n) / 10n) - Math.round(node.load * 1000))
  const mw = Math.floor(available / Math.max(1, node.count + added))
  return Math.min(mw / 1000, node.cap || Infinity)
}

export type Rig = 'mine' | 'refine'

// The player reading describes a booking. Until the first booking, the
// machine can be ready while this slot has no rig to report. Only the
// exact empty reading transfers the decision to the selected machine.
export function wakeBlocked(slot: Player[Rig], machine: string) {
  if (slot.online || (slot.structId && slot.structId !== machine)) return true
  if (slot.activationBlocker !== 'unbound') return !!slot.activationBlocker
  return slot.structId !== '' || slot.attempt !== '0' || slot.solvedToday !== false
}
export function rig(p: Player, kind: Rig) {
  return p.structs.find((s) => s.type === (kind === 'mine' ? 14 : 15) && s.locationId === p.planetId)
}

export function producerPath(p: Player, miss: number = -1, scope: Rig | 'both' = 'both') {
  const stocks = { mine: p.planetOre, refine: p.ore }
  const progress = { mine: p.mine.progress, refine: p.refine.progress }
  let earned = 0
  // Ordered by causality. A verified mining payout may feed a refinery
  // later in the same window. Already credited work is in today's balances.
  return Array.from({ length: 14 }, (_, index) => {
    const marks: { mine: string; refine: string } = { mine: '', refine: '' }
    for (const key of ['mine', 'refine'] as const) {
      const slot = p[key]
      if (index === 0 && slot.solvedToday) {
        marks[key] = 'kept'
        continue
      }
      const skipped = index === miss && (scope === 'both' || scope === key)
      if (skipped || stocks[key] <= 0 || slot.required <= 0) {
        progress[key] = 0
        marks[key] = skipped ? 'miss' : 'idle'
        continue
      }
      progress[key]++
      if (progress[key] >= slot.required) {
        progress[key] = 0
        stocks[key]--
        if (key === 'mine') stocks.refine++
        else earned++
        marks[key] = 'paid'
      } else marks[key] = String(progress[key])
    }
    return { marks, ore: stocks.refine, earned }
  })
}
