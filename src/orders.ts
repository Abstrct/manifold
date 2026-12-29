import { guestConnection, guildSession } from './orders/guild'
import { listGuests, loadGuest, type Device } from './orders/keys'
import { id, identify, type Identity, type WalletName } from './orders/protocol'
import { type Order } from './orders/messages'
import { type Progress } from './orders/work'
import { reconcile, submit, type Receipt } from './orders/tx'

export { getGuest, listGuests, type Guest } from './orders/keys'
export { type Identity, type WalletName } from './orders/protocol'
export { type Order } from './orders/messages'
export { orderError } from './orders/errors'
export { checkOrder, type Receipt } from './orders/tx'

type Signer = { device: Device; identity: Identity; guild: ReturnType<typeof guildSession> }
// Every verified body has a separate signer and lazy guild session. The
// default exists only for callers of the original single-body API.
const connected = new Map<string, Signer>()
let defaultId: string | undefined
let lifetime = new AbortController()

function register(device: Device, identity: Identity, signal: AbortSignal): Identity {
  signal.throwIfAborted()
  const saved = Object.freeze({ ...identity })
  const existing = connected.get(saved.playerId)
  if (existing && existing.device.address !== saved.address) throw new Error('Signing identity mismatch.')
  const reused = existing?.identity.guildId === saved.guildId ? existing.guild : undefined
  if (!reused) existing?.guild.close()
  connected.set(saved.playerId, { device, identity: saved, guild: reused ?? guildSession(saved, device) })
  return saved
}

/** Restore completed bodies only. This path cannot enroll a player or retry
 * an interrupted signup. One unavailable body leaves its siblings usable. */
export async function reconnectBodies(): Promise<Identity[]> {
  const { signal } = lifetime
  const guests = (await listGuests()).filter((guest) => guest.playerId)
  const linked: Identity[] = []
  let failure: unknown
  let next = 0
  async function restore() {
    while (next < guests.length) {
      signal.throwIfAborted()
      const index = next++
      const { address, playerId } = guests[index]
      try {
        const { pubkey } = await loadGuest(address)
        const identity = await identify('guest', address)
        if (!identity || identity.playerId !== playerId) {
          throw new Error('The network could not confirm this saved player.')
        }
        linked[index] = register({ wallet: 'guest', address, pubkey }, identity, signal)
      } catch (error) {
        failure ??= error
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, guests.length) }, restore))
  signal.throwIfAborted()
  const restored = linked.filter(Boolean)
  if (!restored.length && failure) throw failure
  defaultId ??= restored[0]?.playerId
  return restored
}

/** Explicit signup only. Existing and interrupted signups reuse their keys. */
export async function joinGuest(
  name = '',
  guildId = '0-5',
  replicant = false,
  expected?: readonly string[],
): Promise<Identity> {
  const { signal } = lifetime
  if (expected?.some((id) => !connected.has(id))) throw new Error('Connection closed.')
  const { device, identity } = await guestConnection(signal, {
    name: name.trim().normalize('NFC'),
    guildId,
    replicant,
    expected,
  })
  const saved = register(device, identity, signal)
  defaultId = saved.playerId
  return saved
}

export async function connectWallet(_wallet: WalletName = 'guest', address?: string): Promise<Identity> {
  const { signal } = lifetime
  const { device, identity } = await guestConnection(signal, undefined, address)
  const saved = register(device, identity, signal)
  defaultId = saved.playerId
  return saved
}

export function disconnectWallet() {
  lifetime.abort()
  lifetime = new AbortController()
  for (const session of connected.values()) session.guild.close()
  defaultId = undefined
  connected.clear()
}

/** Signed-in read. Pass a path below /api, e.g. /player/1-61/ore/stats. */
export async function guildRead<T>(path: string, playerId = defaultId): Promise<T> {
  const session = playerId && connected.get(playerId)
  if (!session) throw new Error('Connection closed.')
  return session.guild.read<T>(path)
}

/** One explicit player command. Cancellation stops work up to the send boundary.
 * After a send we still look for its outcome, even if the view has changed. */
export async function submitOrder(
  order: Order,
  options: Progress & { expectedPlayerId?: string } = {},
): Promise<Receipt> {
  if (!defaultId) throw new Error('Connection closed.')
  if (options.expectedPlayerId !== undefined && options.expectedPlayerId !== defaultId) {
    throw new Error('Signing identity mismatch.')
  }
  return submitOrderFor(defaultId, order, options)
}

/** Route the intent by its captured owner. An unknown target never falls
 * back to a different body, even if another signer is connected. */
export async function submitOrderFor(playerId: string, order: Order, options: Progress = {}): Promise<Receipt> {
  const signer = connected.get(playerId)
  if (!signer) throw new Error('Connection closed.')
  return dispatch(signer, order, options)
}

/** The only background action is finishing a frame already tracked by the
 * assembly scheduler. The caller cannot substitute another kind of order. */
export async function submitAssemblyFor(
  playerId: string,
  structId: string,
  options: Progress = {},
): Promise<Receipt> {
  const signer = connected.get(playerId)
  if (!signer) throw new Error('Connection closed.')
  return dispatch(signer, { kind: 'completeBuild', structId: id(structId, 5) }, options)
}

function dispatch(session: Signer, order: Order, options: Progress): Promise<Receipt> {
  const signal = options.signal ? AbortSignal.any([lifetime.signal, options.signal]) : lifetime.signal
  const key = 'structs.echo.control.' + session.device.address
  const intent = { ...order }
  return navigator.locks.request(key, { ifAvailable: true }, (lock) => {
    if (!lock) throw new Error('Another order is in progress.')
    return submit(session.device, session.identity, intent, signal, options.onProgress)
  })
}

// The lock also covers the original sender in a different tab. An expired
// reference only proves that this particular command cannot be sent again.
export async function followUnresolved(playerId: string) {
  const session = connected.get(playerId)
  if (!session) return
  const key = 'structs.echo.pending.' + session.device.address
  if (!localStorage.getItem(key)) return
  return navigator.locks.request(
    'structs.echo.control.' + session.device.address,
    { ifAvailable: true },
    async (lock) => {
      if (!lock || session !== connected.get(playerId)) return { status: 'pending' as const }
      try {
        return await reconcile(key, session.device)
      } catch {
        return { status: 'pending' as const }
      }
    },
  )
}
