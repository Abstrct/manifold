// Signing is deliberately pinned to this chain and release. Public directory
// and feed data never decide where a signature or a bearer token is sent.
export const LCD = 'https://public.testnet.structs.network'
export const CHAIN = 'structstestnet-111'
export type WalletName = 'guest'

export interface Identity {
  wallet: WalletName
  address: string
  playerId: string
  guildId: string
  fleetId: string
  planetId: string
  permissions: string
}

export function uint(value: string): bigint {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,19})$/.test(value) || BigInt(value) >= 1n << 64n) {
    throw new Error('Invalid network counter. Refresh and retry.')
  }
  return BigInt(value)
}

export function id(value: string, type: 0 | 1 | 2 | 5 | 9): string {
  if (typeof value !== 'string' || !value.startsWith(type + '-') || !/^\d-[1-9]\d{0,19}$/.test(value)) {
    throw new Error(`Expected a ${type}-… identifier.`)
  }
  return value
}

export const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message.slice(0, 320))
    this.status = status
  }
}

/** Public reads, login, signed simulation and one-shot broadcast. No retries. */
export async function request<T>(url: string, body?: object, token?: string): Promise<T> {
  const headers = new Headers()
  if (body) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', 'Bearer ' + token)
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers,
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data || data.success === false) {
    const details = data?.message || (data?.errors && JSON.stringify(data.errors))
    throw new ApiError(response.status, details || `Service unavailable (HTTP ${response.status}).`)
  }
  return data as T
}

export function lcd<T>(path: string, body?: object) {
  return request<T>(LCD + path, body)
}

export async function verifyNetwork() {
  const info = await lcd<{ default_node_info: { network: string }; application_version: { version: string } }>(
    '/cosmos/base/tendermint/v1beta1/node_info',
  )
  if (info.default_node_info.network !== CHAIN || !/^v?0\.24\.0$/.test(info.application_version.version)) {
    throw new Error('This game release needs Structs testnet v0.24.0. Orders are paused.')
  }
}

export async function height() {
  const { block } = await lcd<{ block: { header: { chain_id: string; height: string } } }>(
    '/cosmos/base/tendermint/v1beta1/blocks/latest',
  )
  if (block.header.chain_id !== CHAIN) throw new Error('Wrong network. Order stopped.')
  return uint(block.header.height)
}

export async function identify(wallet: WalletName, address: string): Promise<Identity | null> {
  const owner = await lcd<{ address: string; playerId: string; permissions: string }>(
    '/structs/address/' + encodeURIComponent(address),
  ).catch((error) => {
    if (error instanceof ApiError && /code 1050\b|object not found/i.test(error.message)) return null
    throw error
  })
  if (!owner || !owner.playerId || owner.playerId === '1-0') return null
  const playerId = id(owner.playerId, 1)
  const { Player } = await lcd<{ Player: { id: string; guildId: string; fleetId: string; planetId: string } }>(
    '/structs/player/' + playerId,
  )
  if (owner.address !== address || Player.id !== playerId) throw new Error('Player identity mismatch.')
  const { guildId, fleetId, planetId } = Player
  return {
    wallet,
    address,
    playerId,
    guildId,
    fleetId,
    planetId,
    permissions: uint(owner.permissions).toString(),
  }
}
