import { hex } from '@scure/base'
import { ApiError, delay, identify, request, verifyNetwork, type Identity } from './protocol'
import { createGuest, listGuests, loadGuest, signText, updateGuest, type Device } from './keys'

function endpoint(guildId: string) {
  if (guildId === '0-5') return 'https://beta.playstructs.com/api'
  if (guildId === '0-1') return 'https://crew.oh.energy/api'
  throw new Error('Guest services support SN Corp and Orbital Hydro.')
}

interface Envelope<T> {
  data: T
  meta?: { data_ready?: boolean }
}
interface Login {
  access_token: string
  expires_in: number
  player_id: string
}

/** A guest's API token is scoped to the connection and never serialized. */
export function guildSession(identity: Identity, device: Device) {
  let login: Promise<{ value: string; until: number }> | undefined
  let closed = false

  async function authenticate() {
    const { address, guildId, playerId } = identity
    const url = endpoint(guildId)
    const clock = await request<Envelope<{ unix_timestamp: number }>>(url + '/timestamp')
    const ts = String(clock.data.unix_timestamp)
    if (!/^\d{10}$/.test(ts)) throw new Error('Invalid guild clock.')
    const signature = await signText(address, `LOGIN_GUILD${guildId}ADDRESS${address}DATETIME${ts}`)
    if (closed) throw new Error('Connection closed.')
    const { data } = await request<Envelope<Login>>(url + '/auth/token', {
      address,
      signature,
      pubkey: hex.encode(device.pubkey),
      guild_id: guildId,
      unix_timestamp: ts,
    })
    if (data.player_id !== playerId || !data.access_token) throw new Error('Guild identity mismatch.')
    return { value: data.access_token, until: Date.now() + (data.expires_in - 60) * 1000 }
  }

  async function read<T>(path: string): Promise<T> {
    if (identity.wallet !== 'guest') throw new Error('This guild service needs a guest session.')
    if (!/^\/[a-zA-Z0-9_-]/.test(path) || path.includes('..')) throw new Error('Invalid guild path.')
    if (login && (await login).until <= Date.now()) login = undefined
    login ??= authenticate().catch((error) => {
      login = undefined
      throw error
    })
    const { value } = await login
    if (closed) throw new Error('Connection closed.')
    const doc = await request<Envelope<T>>(endpoint(identity.guildId) + path, undefined, value).catch((error) => {
      if (error instanceof ApiError && error.status === 401) login = undefined
      throw error
    })
    if (closed) throw new Error('Connection closed.')
    if (doc.meta?.data_ready === false) throw new Error('Guild index is catching up.')
    return doc.data
  }

  function close() {
    closed = true
    void login
      ?.then(({ value }) => request(endpoint(identity.guildId) + '/auth/logout', {}, value))
      .catch(() => {})
    login = undefined
  }

  return { read, close }
}

export type GrowthGuard = {
  signal: AbortSignal
  check: () => Promise<void>
  current: () => boolean
}
type Join = {
  name: string
  guildId: string
  replicant: boolean
  expected?: readonly string[]
  guard?: GrowthGuard
}
export async function guestConnection(signal: AbortSignal, join?: Join, requested?: string) {
  if (!navigator.locks || !globalThis.indexedDB || !crypto.subtle) {
    throw new Error('Guests need HTTPS or localhost and browser storage.')
  }
  return navigator.locks.request('structs.echo.join', { signal }, async () => {
    const all = await listGuests()
    // A timed invitation is for one new name. Resuming an unresolved birth
    // belongs to the existing recovery flow, never to a fresh invitation.
    if (
      join?.guard &&
      (!join.expected?.length || !join.replicant || all.some((g) => !g.playerId || g.name === join.name))
    )
      throw Error('Saved player inventory changed.')
    const matching =
      join && all.find((g) => !g.playerId && g.guildId === join.guildId && (!join.name || join.name === g.name))
    // Compare while holding the same exclusive lock as guest creation.
    // A parallel tab or double gesture cannot grow the same place twice.
    if (join?.expected) {
      const prior = all.filter((g) => g.playerId).map((g) => g.playerId)
      if (
        !join.replicant ||
        !prior.length ||
        prior.length !== join.expected.length ||
        prior.some((id) => !join.expected!.includes(id)) ||
        all.some((g) => !g.playerId && g !== matching)
      ) {
        throw new Error('Saved player inventory changed.')
      }
    }
    const previous = requested
      ? all.find((g) => g.address === requested)
      : join?.replicant
        ? matching
        : (all.find((g) => g.playerId) ?? matching ?? all[0])
    if (!previous && !join) throw new Error('Choose a saved guest or create a new one.')
    if (
      join &&
      previous &&
      !previous.playerId &&
      (join.guildId !== previous.guildId || (join.name && join.name !== previous.name))
    ) {
      throw new Error(`Reconnect ${previous.name} first. Its signup is still pending.`)
    }
    if (!previous && join) {
      if (!join.name) join.name = 'Manifold-' + hex.encode(crypto.getRandomValues(new Uint8Array(4)))
      if (!/^[\p{L}\d_-]{3,20}$/u.test(join.name) || /^\d+-\d+$/.test(join.name)) {
        throw new Error('Use 3–20 letters, digits, hyphens or underscores for a public name.')
      }
      const [{ data }] = await Promise.all([
        request<Envelope<{ id: string }>>(endpoint(join.guildId) + '/guild/this'),
        verifyNetwork(),
      ])
      if (data.id !== join.guildId) throw new Error('Guild identity mismatch.')
    }
    signal.throwIfAborted()
    const guest = previous ? await loadGuest(previous.address) : await createGuest(join!.name, join!.guildId)
    const { address, pubkey, guildId, name } = guest
    const device: Device = { wallet: 'guest', address, pubkey }
    let identity = await identify('guest', address)
    if (guest.playerId && identity?.playerId !== guest.playerId) {
      throw new Error('The network could not confirm this saved player.')
    }
    // An interrupted join uses the original key. The guild's proxy join is
    // idempotent. A pending response is never treated as a player ID.
    if (!identity && (!guest.sent || Date.now() - guest.sent > 3_600_000)) {
      const signature = await signText(address, `GUILD${guildId}ADDRESS${address}NONCE0`)
      const firstSend = guest.unclaimed
      if (join?.guard) {
        if (!firstSend || !join.guard.current()) throw Error('Growth interrupted.')
        await join.guard.check()
      }
      signal.throwIfAborted()
      await updateGuest(guest, { unclaimed: false })
      if (join?.guard && (signal.aborted || !join.guard.current())) {
        await updateGuest(guest, { unclaimed: true })
        throw Error('Growth interrupted.')
      }
      signal.throwIfAborted()
      await request(endpoint(guildId) + '/auth/signup', {
        primary_address: address,
        username: name,
        guild_id: guildId,
        signature,
        pubkey: hex.encode(pubkey),
        pfp: null,
      }).catch(async (error) => {
        if (error instanceof ApiError && error.message.includes('resource_already_exists')) return
        // Explicit refusal of this key's first enrollment releases the input
        // fields. Lost responses and interrupted joins keep their identity.
        if (
          firstSend &&
          error instanceof ApiError &&
          [400, 401, 403, 404, 405, 409, 422].includes(error.status)
        ) {
          await updateGuest(guest, { unclaimed: true })
        }
        throw error
      })
      await updateGuest(guest, { sent: Date.now() })
    }
    for (let poll = 0; !identity && poll < 16; poll++) {
      await delay(2_000)
      signal.throwIfAborted()
      identity = await identify('guest', address)
    }
    if (!identity) throw new Error(`Guild registration pending. Reconnect ${name} in a minute to check again.`)
    if (!guest.playerId) await updateGuest(guest, { playerId: identity.playerId, unclaimed: false })
    return { device, identity }
  })
}
