import { LCD, activity, type GrassEvent, type Player } from './network'
import { guildRead } from './orders'
import { ships, units } from './collective'

type Historical = Omit<GrassEvent, 'detail' | 'player_id'> & {
  detail?: GrassEvent['detail'] | string
  detail_json?: GrassEvent['detail']
}
export async function encounters(source: string, other: string) {
  if (![source, other].every((id) => /^1-[1-9]\d{0,18}$/.test(id))) throw Error()
  const rows = await guildRead<Historical[]>('/planet-activity/player/' + other + '/page/1?limit=8', source)
  return rows.map((row) => {
    try {
      const detail = row.detail_json ?? (typeof row.detail === 'string' ? JSON.parse(row.detail) : row.detail)
      const event = activity({ ...row, detail, player_id: '' })
      if (event) return event
    } catch {
      /* Keep the record, without inventing a cause or assigning an actor. */
    }
    return { label: 'Planet activity', height: Number(row.block_height), detail: row.planet_id }
  })
}

type Holding = { owner_id: string; owner_type: string; denom: string; balance: string | null }
type Bank = { guild_id: string; denom: string; collateral: string; supply: string; ratio: string }
type Agreement = {
  owner: string
  provider_id: string
  id: string
  blocks_remaining: string
  escrow_remaining: string
  capacity_p?: string
  end_block: string
}
async function rows<T>(path: string, id: string) {
  const data = await guildRead<T[]>(path, id).catch(() => null)
  return Array.isArray(data) ? data : null
}
export async function finances(p: Player) {
  const [inventory, banks, deals] = await Promise.all([
    rows<Holding>('/inventory/owner/player/' + p.id, p.id),
    rows<Bank>('/guild-bank', p.id),
    rows<Agreement>('/agreement/owner/' + p.id + '/market', p.id),
  ])
  return {
    holdings: inventory?.filter((r) => r.owner_type === 'player' && r.owner_id === p.id),
    bank: banks?.find((b) => b.guild_id === p.guildId),
    deals: deals?.filter((d) => d.owner === p.id),
  }
}

type Depot = {
  guildId: string
  denom: string
  vaultAddress: string
  closing: boolean
  height: string
  depot: { id: string; listings: { typeId: string; stock: string; ask: string }[] }
  fills: { typeId: string; askQuantity: string }[]
  supply: string
  draw: string
}
type Quote = { denom: string; total: string; blockedReason: string; height: string; requiredPower: string }
const cooling = new Map<string, number>()
async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  if (Date.now() < (cooling.get(path) || 0)) throw Error()
  const res = await fetch(LCD + path, {
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  })
  if (res.status === 429 || res.status === 503)
    cooling.set(path, Date.now() + 1000 * (Number(res.headers.get('Retry-After')) || 30))
  if (!res.ok) throw Error()
  return res.json()
}

export async function depot(p: Player, signal: AbortSignal) {
  if (!/^0-[1-9]\d{0,18}$/.test(p.guildId)) throw Error()
  const id = '12-' + p.guildId.slice(2)
  const { view: v } = await get<{ view: Depot }>('/structs/fleet-depot/' + id, signal)
  if (
    !v ||
    v.guildId !== p.guildId ||
    v.depot?.id !== id ||
    !v.vaultAddress ||
    v.denom !== 'uguild.' + p.guildId ||
    !Array.isArray(v.depot.listings) ||
    !Array.isArray(v.fills) ||
    units(v.supply) === null ||
    units(v.draw) === null
  )
    throw Error()
  return v
}

// Physical presence can be checked independently of any chat session.
// A grid can be powered while the player is away from the interface.
export async function contactGrid(id: string, guild: string, signal: AbortSignal) {
  if (!/^1-[1-9]\d{0,18}$/.test(id)) throw Error()
  type Grid = Record<string, string>
  const { Player: owner, gridAttributes: g } = await get<{
    Player: { id: string; guildId: string; substationId: string }
    gridAttributes: Grid
  }>('/structs/player/' + id, signal)
  if (owner.id !== id || owner.guildId !== guild) throw Error()
  const station = owner.substationId
  let share = '0'
  if (station) {
    if (!/^4-[1-9]\d{0,18}$/.test(station)) throw Error()
    const relay = await get<{ Substation: { id: string }; gridAttributes: Grid }>(
      '/structs/substation/' + station,
      signal,
    )
    if (relay.Substation?.id !== station) throw Error()
    share = relay.gridAttributes.connectionCapacity
  }
  const values = [g.capacity, share, g.load, g.structsLoad]
  if (values.some((value) => units(value) === null || !Number.isSafeInteger(Number(value)))) throw Error()
  return {
    station,
    margin: (Number(g.capacity) + Number(share) - Number(g.load) - Number(g.structsLoad)) / 1000,
    at: Date.now(),
  }
}

export function openSlot(p: Player, ambit: string) {
  return [0, 1, 2, 3].find(
    (slot) => !p.structs.some((s) => s.type >= 2 && s.type <= 13 && s.ambit === ambit && s.slot === slot),
  )
}
export async function quote(p: Player, view: Depot, type: number, signal: AbortSignal) {
  const [, ambit] = ships[type - 2]
  const slot = openSlot(p, ambit)
  if (view.guildId !== p.guildId || slot === undefined) throw Error()
  const params = new URLSearchParams({
    typeId: String(type),
    playerId: p.id,
    operatingAmbit: ambit,
    slot: String(slot),
  })
  const price = await get<Quote>('/structs/fleet-depot/' + view.depot.id + '/quote?' + params, signal)
  if (price.denom !== view.denom || (!price.blockedReason && !units(price.total))) throw Error()
  return price
}
export async function available(p: Player, view: Depot, signal: AbortSignal) {
  if (view.guildId !== p.guildId || !/^1-[1-9]\d{0,18}$/.test(p.id)) throw Error()
  const v = await get<{ ownerId: string; address: string }>('/structs/vault/' + p.id, signal)
  if (v.ownerId !== p.id || !/^structs1[a-z0-9]+$/.test(v.address)) throw Error()
  const response = await get<{
    balances: { denom: string; amount: string }[]
    pagination?: { next_key?: string }
  }>('/cosmos/bank/v1beta1/spendable_balances/' + v.address + '?pagination.limit=200', signal)
  const balance = response.balances.find((coin) => coin.denom === view.denom)
  if (!balance) return response.pagination?.next_key ? undefined : '0'
  return units(balance.amount)?.toString()
}
