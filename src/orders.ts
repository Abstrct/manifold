import { guestConnection, guildSession, sameMembers, type GrowthGuard } from './orders/guild'
import { listGuests, loadGuest, type Device } from './orders/keys'
import { id, identify, type Identity, type WalletName } from './orders/protocol'
import { type Order } from './orders/messages'
import { type Progress } from './orders/work'
import { checkOrder, reconcile, submit, submitRelay, type Receipt } from './orders/tx'
import type { RelayIntent } from './accord-term'

export { getGuest, listGuests, type Guest } from './orders/keys'
export { Unanswered } from './orders/guild'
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
export async function reconnectBodies(requested?: ReadonlySet<string>, stop?: AbortSignal): Promise<Identity[]> {
  const signal = stop ? AbortSignal.any([lifetime.signal, stop]) : lifetime.signal
  const guests = (await listGuests()).filter(
    (guest) => guest.playerId && (!requested || requested.has(guest.playerId)),
  )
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
  guard?: GrowthGuard,
): Promise<Identity> {
  const signal = guard ? AbortSignal.any([lifetime.signal, guard.signal]) : lifetime.signal
  if (expected?.some((id) => !connected.has(id))) throw new Error('Connection closed.')
  const manual = guard?.manual
  const current = guard?.current
  if (manual && guard && current) {
    const present = () =>
      sameMembers(manual.members, Array.from(connected.values(), (s) => s.identity)) && current()
    if (!present()) throw Error('Growth interrupted.')
    guard = { ...guard, current: present }
  }
  const { device, identity } = await guestConnection(signal, {
    name: name.trim().normalize('NFC'),
    guildId,
    replicant,
    expected,
    guard,
  })
  const saved = register(device, identity, signal)
  defaultId = saved.playerId
  return saved
}

/** Look only for the original answer. No signup, even for an old request. */
export async function recoverGuest(address: string, stop: AbortSignal): Promise<Identity> {
  if (!address) throw Error('Choose a saved guest.')
  const signal = AbortSignal.any([lifetime.signal, stop])
  const { device, identity } = await guestConnection(signal, undefined, address, true)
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

// A listening hand can request its own work or the first page in its
// community. Keep the source height for comparing successive readings.
export async function guildWorkRead(
  playerId: string,
  guildId: string,
  scope: 'guild' | 'hand',
  signal: AbortSignal,
): Promise<unknown> {
  const session = connected.get(id(playerId, 1))
  if (!session || session.identity.guildId !== id(guildId, 0)) throw Error('Community changed.')
  if (scope !== 'guild' && scope !== 'hand') throw Error('Unknown work reading.')
  const path = scope === 'guild' ? '/work/guild/' + guildId + '/page/1' : '/work/player/' + playerId
  return session.guild.snapshot(path, signal)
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
  const { onProgress, stillAuthorized, recheckPosition } = options
  const key = 'structs.echo.control.' + session.device.address
  const intent = { ...order }
  let position = recheckPosition
  if (intent.kind === 'explore' && intent.origin) {
    if (!stillAuthorized || position || typeof intent.origin.survey !== 'function')
      throw Error('My home changed.')
    intent.origin = { ...intent.origin }
    position = intent.origin.survey
  }
  // A generator's output can change after the hand has chosen to rest or feed it.
  // Keep the local check in addition to the ordinary final authorization.
  if ((intent.kind === 'deactivate' || intent.kind === 'infuse') && intent.verifySupply !== undefined) {
    if (!stillAuthorized || position || typeof intent.verifySupply !== 'function')
      throw Error('Generator supply changed.')
    position = intent.verifySupply
  }
  return navigator.locks.request(key, { ifAvailable: true }, (lock) => {
    if (!lock) throw new Error('Another order is in progress.')
    return submit(session.device, session.identity, intent, signal, onProgress, stillAuthorized, position)
  })
}

// One player command in Accord. No automation or default-hand fallback.
// Hold both hands' ordinary dispatch locks as well as the single trade slot.
export async function conductRelay(
  intent: RelayIntent,
  signal: AbortSignal,
  permit: () => boolean,
): Promise<Receipt> {
  const choice = Object.freeze({ ...intent })
  const seller = connected.get(choice.seller)
  const buyer = connected.get(choice.buyer)
  if (!seller || !buyer || seller === buyer || seller.device.address === buyer.device.address)
    throw Error('Two linked hands required.')
  const current = AbortSignal.any([signal, lifetime.signal, AbortSignal.timeout(60_000)])
  const check = () =>
    !current.aborted &&
    seller === connected.get(choice.seller) &&
    buyer === connected.get(choice.buyer) &&
    permit() === true
  const locks = [
    'echo.accord.trade',
    'echo.duty.' + choice.seller,
    'echo.duty.' + choice.buyer,
    'structs.echo.control.' + seller.device.address,
    'structs.echo.control.' + buyer.device.address,
  ]
  function acquire(i: number): Promise<Receipt> {
    if (!check()) throw Error('Trade paused.')
    if (i === locks.length) return submitRelay(seller!, buyer!, choice, current, check)
    return navigator.locks.request(locks[i], { ifAvailable: true }, (lock) => {
      if (!lock) throw Error('Another order is in progress.')
      return acquire(i + 1)
    })
  }
  return acquire(0)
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

// The initial dispatch lock has been released by the time a late receipt
// arrives. A different tab may have reconciled it and sent a newer order.
// Only consume our own terminal evidence, never the next order's journal.
export async function checkOrderFor(playerId: string, hash: string): Promise<Receipt> {
  const session = connected.get(playerId)
  const receipt = await checkOrder(hash)
  if (receipt.hash !== hash) throw new Error('Order reference changed.')
  if (!session || receipt.status === 'pending') return receipt
  const address = session.device.address
  const key = 'structs.echo.pending.' + address
  try {
    await navigator.locks.request('structs.echo.control.' + address, { ifAvailable: true }, (lock) => {
      if (!lock || session !== connected.get(playerId)) return
      const item = localStorage.getItem(key)
      if (item && JSON.parse(item)?.hash === hash) localStorage.removeItem(key)
    })
  } catch {
    // Busy, inaccessible or malformed journals still block another turn.
  }
  return receipt
}
