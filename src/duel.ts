// An invited battle is intentionally absent from every automatic search.
// The invitation is an offer to risk a particular empty world and flagship,
// never a standing order or an authority over either party.
import { base64urlnopad, hex } from '@scure/base'
import { secp256k1 } from '@noble/curves/secp256k1'
import { sha256 } from '@noble/hashes/sha2'
import { CHAIN, identify, type Identity } from './orders/protocol'
import { addressFor, loadGuest, signText } from './orders/keys'
import { control, guildId, playerId } from './accord-sensor'
import type { Player } from './network'

const term = 10 * 60000
const purpose = 'MANIFOLD.DUEL.1|' + CHAIN + '|empty|land|3|'
const prefix = 'Duel·'
export type Duel = Readonly<{
  id: string
  host: string
  guild: string
  world: string
  ship: string
  fleet: string
  guest: string
  since: number
  until: number
}>
export type DuelPact = Duel & { current: () => boolean }
type Entry = { claim: Duel; mark: string }
const minted = new WeakSet<Duel>()
const utf = new TextEncoder()
function ensure(ok: unknown): asserts ok {
  if (!ok) throw Error('I could not recognize this challenge.')
}
export function invited(defender: Player, guest: string) {
  const guard = defender.structs.find((s) => s.locationId === defender.fleetId && s.type === 1)
  return !!(
    playerId(guest) &&
    defender.id !== guest &&
    guard &&
    guard.built &&
    guard.online &&
    guard.ambit === 'land' &&
    guard.hp === 6 &&
    defender.structs.length === 1 &&
    defender.fleetStatus === 'onStation' &&
    defender.fleetLocation === defender.planetId &&
    defender.visitor === '' &&
    defender.mine.online === false &&
    defender.refine.online === false &&
    defender.ore === 0 &&
    defender.powerVerified &&
    Number.isFinite(defender.capacity - defender.load) &&
    defender.capacity >= defender.load &&
    defender.shield === 25
  )
}
export function inTime(c: Duel, now: number) {
  return !!(
    c &&
    playerId(c.host) &&
    playerId(c.guest) &&
    c.guest !== c.host &&
    guildId(c.guild) &&
    typeof c.id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(c.id) &&
    /^2-[1-9]\d{0,18}$/.test(c.world) &&
    /^5-[1-9]\d{0,18}$/.test(c.ship) &&
    /^9-[1-9]\d{0,18}$/.test(c.fleet) &&
    Number.isSafeInteger(c.since) &&
    Number.isSafeInteger(c.until) &&
    c.until - c.since === term &&
    c.since <= now &&
    now < c.until
  )
}
function words(c: Duel, pub: string) {
  return purpose + [c.id, c.host, c.guild, c.world, c.fleet, c.ship, c.guest, c.since, c.until, pub].join('|')
}
function pack(msg: string, sig: string) {
  return prefix + base64urlnopad.encode(utf.encode(msg + '|' + sig))
}
export async function offer(owner: Identity, p: Player, guest: string): Promise<Entry> {
  const now = Date.now()
  ensure(control(owner) && owner.playerId === p.id && owner.guildId === p.guildId && invited(p, guest))
  ensure(p.observedAt && p.observedAt <= now && now - p.observedAt < 90000)
  const claim = Object.freeze({
    id: crypto.randomUUID(),
    host: p.id,
    guild: p.guildId,
    world: p.planetId,
    ship: p.structs[0].id,
    fleet: p.fleetId,
    guest,
    since: now,
    until: now + term,
  })
  ensure(inTime(claim, now))
  const local = await loadGuest(owner.address)
  ensure(local.playerId === p.id && addressFor(local.pubkey) === owner.address)
  const text = words(claim, hex.encode(local.pubkey))
  const sig = await signText(owner.address, text)
  ensure(inTime(claim, Date.now()))
  return { claim, mark: pack(text, sig) }
}
const key = (c: Duel) => 'echo.duel.once.' + c.guest + '.' + c.id
function used(c: Duel) {
  return localStorage.getItem(key(c)) !== null
}
function verify(note: string) {
  ensure(typeof note === 'string' && note.length <= 680)
  const input = note.trim()
  ensure(input.startsWith(prefix))
  const raw = new TextDecoder('utf-8', { fatal: true }).decode(base64urlnopad.decode(input.slice(prefix.length)))
  ensure(raw.startsWith(purpose))
  const [id, host, guild, world, fleet, ship, guest, start, end, pub, sig] = raw.slice(purpose.length).split('|')
  const c = Object.freeze({
    id,
    host,
    guild,
    world,
    fleet,
    ship,
    guest,
    since: Number(start),
    until: Number(end),
  })
  ensure(inTime(c, Date.now()))
  const text = words(c, pub)
  ensure(pack(text, sig) === input && /^(02|03)[a-f0-9]{64}$/.test(pub) && /^[a-f0-9]{128}$/.test(sig))
  const bytes = hex.decode(pub)
  ensure(secp256k1.verify(hex.decode(sig), sha256(utf.encode(text)), bytes, { prehash: false, lowS: true }))
  return { c, bytes }
}
// A preview verifies the message but cannot issue a pact. Only accepting
// can establish who controls the home and which hand may answer it.
export function previewDuel(input: string): Duel {
  return verify(input).c
}
export async function accept(note: string, receiver: Identity, local: readonly string[]) {
  ensure(control(receiver))
  const { c, bytes } = verify(note)
  ensure(c.guest === receiver.playerId && c.guild !== receiver.guildId && !local.includes(c.host) && !used(c))
  const current = await identify('guest', addressFor(bytes))
  ensure(
    current &&
      control(current) &&
      current.playerId === c.host &&
      current.guildId === c.guild &&
      current.planetId === c.world &&
      current.fleetId === c.fleet,
  )
  ensure(inTime(c, Date.now()) && !used(c))
  minted.add(c)
  return c
}
// One attempt even when the page closes after sending. A failed preflight
// spends the invitation but can never reissue it. Only a new mark can retry.
export async function spend(c: Duel, guest: string, signal: AbortSignal) {
  ensure(minted.has(c) && c.guest === guest && navigator.locks)
  return navigator.locks.request(key(c), { ifAvailable: true }, (lock) => {
    ensure(lock && !signal.aborted && !document.hidden && inTime(c, Date.now()) && !used(c))
    minted.delete(c)
    const token = crypto.randomUUID()
    localStorage.setItem(key(c), String(c.until) + '|' + token)
    const current = () => {
      try {
        return inTime(c, Date.now()) && localStorage.getItem(key(c)) === String(c.until) + '|' + token
      } catch {
        return false
      }
    }
    ensure(current())
    // Trim only retired duels; a missing mark is already invalid by time.
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (!k?.startsWith('echo.duel.once.') || k === key(c)) continue
      const until = Number(localStorage.getItem(k)?.split('|')[0])
      if (Number.isSafeInteger(until) && until < Date.now() - 86400000) localStorage.removeItem(k)
    }
    return Object.freeze({ ...c, current })
  })
}
