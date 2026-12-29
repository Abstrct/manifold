// Everything in this file is a read. Catch only a definitive missing-object
// response. A failed lookup or a second page can never prove an empty circuit.
import { ApiError, CHAIN, lcd, uint, type Identity } from './orders/protocol'
import { requireFact, object, TradePause, type Route, type Trail } from './accord-link'

type Grid = {
  capacity: string
  load: string
  structsLoad: string
  power: string
  connectionCapacity: string
  connectionCount: string
  connectionCapacityMaximum: string
}
type Guest = {
  Player: { id: string; guildId: string; substationId: string; fleetId: string; planetId: string }
  gridAttributes: Grid
  playerInventory: { rocks?: { amount: string; denom: string } }
}
type Authority = { address: string; playerId: string; permissions: string }
type Station = {
  Substation: { id: string; owner: string; creator: string; deletionPending: boolean; deletion_pending?: boolean }
  gridAttributes: Grid
}
type Feed = {
  Allocation: { id: string; sourceObjectId: string; controller: string; destinationId: string; type: string }
  gridAttributes: Grid
}
type Offer = {
  Provider: {
    id: string
    owner: string
    substationId: string
    rate: { amount: string; denom: string }
    rateCapacity: string
    capacityMinimum: string
    capacityMaximum: string
    durationMinimum: string
    durationMaximum: string
    accessPolicy: string
    providerCancellationPenalty: string
    consumerCancellationPenalty: string
    reserveSetAside: boolean
    closing: boolean
  }
}
type Agreement = {
  id: string
  allocationId: string
  providerId: string
  owner: string
  startBlock: string
  endBlock: string
  capacity: string
}
type Recovery = { recovery: { providerId: string; ownerId: string; rateDenom: string } }
type Page = Record<string, unknown> & { pagination?: { next_key?: string | null; nextKey?: string | null } }
type Grant = { permissionId: string; value: string }
type Customer = { substationId: string }
type Pair = { seller: Identity; buyer: Identity }
export type Gauge = Awaited<ReturnType<typeof sample>>

async function maybe<T>(path: string) {
  try {
    return await lcd<T>('/structs/' + path)
  } catch (e) {
    if (e instanceof ApiError && [404, 500].includes(e.status) && /object not found|code 1050\b/i.test(e.message))
      return null
    throw e
  }
}
async function page<T>(path: string, name: string) {
  const data = await lcd<Page>('/structs/' + path + '?pagination.limit=100')
  const items = data[name] ?? data[name.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase())]
  const p = data.pagination
  if (
    !Array.isArray(items) ||
    items.length > 100 ||
    !p ||
    !('next_key' in p || 'nextKey' in p) ||
    ![undefined, null, ''].includes(p.next_key) ||
    ![undefined, null, ''].includes(p.nextKey)
  )
    return null
  return items as T[]
}
async function grants(id: string) {
  const [direct, guild] = await Promise.all([
    page<Grant>('permission/object/' + id, 'permissionRecords'),
    page<unknown>('guild_rank_permission/object/' + id, 'guildRankPermissionRecords'),
  ])
  return direct && guild?.length === 0 ? direct : null
}
async function hand(who: Identity) {
  const [p, a] = await Promise.all([
    lcd<Guest>('/structs/player/' + object(who.playerId, 1)),
    lcd<Authority>('/structs/address/' + encodeURIComponent(who.address)),
  ])
  const row = p.Player
  requireFact(
    who.wallet === 'guest' &&
      who.address &&
      a.address === who.address &&
      a.playerId === who.playerId &&
      row.id === who.playerId &&
      row.guildId === who.guildId &&
      row.fleetId === who.fleetId &&
      row.planetId === who.planetId,
    'A hand changed. Link it again before trading.',
  )
  const coin = p.playerInventory?.rocks
  const grid = p.gridAttributes
  return {
    id: row.id,
    station: row.substationId,
    rights: uint(a.permissions),
    primary: uint(grid.capacity),
    sent: uint(grid.load),
    draw: uint(grid.structsLoad),
    funds: coin?.denom === 'ualpha' ? uint(coin.amount) : null,
  }
}
export function shares(g: Grid, change = 0n) {
  const count = uint(g.connectionCount),
    cap = uint(g.connectionCapacityMaximum)
  const input = uint(g.capacity) + change
  requireFact(input >= 0n)
  if (!count) return 0n
  const available = (input * 9n) / 10n - uint(g.load)
  const each = available <= 0n ? 0n : available / count
  return cap && each > cap ? cap : each
}
function readStation(row: Station | null, id?: string) {
  if (!row) return null
  const s = row.Substation,
    g = row.gridAttributes
  requireFact(s.id === id)
  return {
    id: s.id,
    owner: s.owner,
    active: (s.deletionPending ?? s.deletion_pending) === false,
    capacity: uint(g.capacity),
    load: uint(g.load),
    count: uint(g.connectionCount),
    share: uint(g.connectionCapacity),
    grid: g,
  }
}

async function sample(pair: Pair, route: Route, trail: Trail) {
  const { relay, source, offer, deal, settled, dissolved, released } = trail
  const { destination } = route
  const dest = destination && object(destination, 4)
  const hasStation = relay && !dissolved
  // An ordinary shared guild relay already rules out delivery. Do not
  // enumerate its members or their permissions to calculate a what-if.
  const receiving = dest ? maybe<Station>('substation/' + dest) : Promise.resolve(null)
  const [
    seller,
    buyer,
    incoming,
    access,
    feed,
    sending,
    policy,
    customers,
    listing,
    openings,
    allowed,
    supply,
    recovery,
  ] = await Promise.all([
    hand(pair.seller),
    hand(pair.buyer),
    receiving,
    receiving.then((s) =>
      s?.Substation.owner === pair.buyer.playerId && s.gridAttributes.connectionCount === '1'
        ? grants(dest)
        : null,
    ),
    source ? maybe<Feed>('allocation/' + source) : null,
    relay ? maybe<Station>('substation/' + relay) : null,
    hasStation ? grants(relay) : null,
    hasStation && (!offer || settled) ? page<Customer>('provider', 'Provider') : null,
    offer ? maybe<Offer>('provider/' + offer) : null,
    offer && !settled ? page<Agreement>('agreement_by_provider/' + offer, 'Agreement') : null,
    offer && !settled ? grants(offer) : null,
    deal && !settled ? maybe<Feed>('allocation/' + deal.supply) : null,
    offer && settled ? maybe<Recovery>('provider-recovery/' + offer) : null,
  ])
  const station = readStation(sending, relay),
    target = readStation(incoming, dest)
  if (released) requireFact(feed === null, 'The original flow is still settling. Read it again soon.')
  if (dissolved) requireFact(!station, 'The empty relay is dissolving. Read it again soon.')
  if (settled) requireFact(!listing, 'The offer is still closing. Read it again soon.')
  return {
    seller,
    buyer,
    target,
    access,
    feed,
    station,
    policy,
    customers,
    listing,
    openings,
    allowed,
    supply,
    recovery,
  }
}

async function clock() {
  const { block } = await lcd<{ block: { header: { chain_id: string; height: string; time: string } } }>(
    '/cosmos/base/tendermint/v1beta1/blocks/latest',
  )
  const h = block.header
  const age = Date.now() - Date.parse(h.time)
  requireFact(
    h.chain_id === CHAIN && age >= -5000 && age < 20000 && uint(h.height) > 0n,
    'I need a fresh rhythm. Try sensing again.',
  )
  return uint(h.height)
}

// LCD is a browser endpoint. Bracket concurrent reads instead of trusting an
// optional historical-height header that a proxy might silently discard.
export async function measure(pair: Pair, route: Route, trail: Trail, signal: AbortSignal) {
  signal.throwIfAborted()
  let height = await clock()
  for (let i = 0; i < 3; i++) {
    const start = Date.now()
    signal.throwIfAborted()
    const sampled = await sample(pair, route, trail)
    signal.throwIfAborted()
    const end = await clock()
    signal.throwIfAborted()
    if (height === end && Date.now() - start < 9000 && Date.now() >= start) return { height, sampled }
    if (end < height) break
    height = end
  }
  throw new TradePause('The path changed as I sensed it. Read it again before moving power.')
}
