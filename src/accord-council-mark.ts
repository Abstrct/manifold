// A council is an addressed, fixed-size group of hands. A signature is
// bound to this exact cause, roster, term and occasion. Nothing here can
// authorize a game order or accept an arbitrary body of text for signing.
import { hex } from '@scure/base'
import { secp256k1 } from '@noble/curves/secp256k1'
import { sha256 } from '@noble/hashes/sha2'
import { CHAIN, identify, type Identity } from './orders/protocol'
import { addressFor, loadGuest, signText } from './orders/keys'
import { control, guildId, playerId } from './accord-sensor'

export const councilPrefix = 'MANIFOLD.COUNCIL.1|'
export const sessionLength = 15 * 60_000
export const minutes = [5, 15, 30] as const
export const causeNames = { home: 'Keep fleets home', spare: 'Keep 100 W in reserve' } as const
export type Cause = keyof typeof causeNames
export type Seat = Readonly<{ id: string; guild: string }>
export type Proposal = Readonly<{
  id: string
  created: number
  minutes: number
  cause: Cause
  seats: readonly Seat[]
}>
const actions = ['call', 'support', 'oppose', 'withdraw', 'close', 'hold', 'release'] as const
export type Action = (typeof actions)[number]
export type Voice = Readonly<{
  proposal: Proposal
  by: string
  action: Action
  at: number
  held: number
}>
export type Signed = Readonly<{ voice: Voice; raw: string; address: string }>
export class CouncilError extends Error {}
export function check(value: unknown, text = 'I cannot recognize this council mark.'): asserts value {
  if (!value) throw new CouncilError(text)
}
export const uuid = (s: string) =>
  typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s)
export const deadline = (c: Proposal) => c.created + sessionLength
export const duration = (c: Proposal) => c.minutes * 60_000
export const windowOpen = (c: Proposal, now: number) => c.created <= now && now < deadline(c)
export const host = (c: Proposal) => c.seats[0].id
export const enough = (size: number) => Math.floor(size / 2) + 1
export const place = (c: Proposal, id: string) => c.seats.find((s) => s.id === id)
const addressBook = (c: Proposal) => c.seats.map((s) => s.id + '@' + s.guild).join(',')
const charter = (c: Proposal) => [c.id, c.created, c.minutes, c.cause, addressBook(c)].join('|')
export const matches = (a: Proposal, b: Proposal) => charter(a) === charter(b)
const words = (v: Voice, key: string) =>
  councilPrefix + [charter(v.proposal), v.by, v.action, v.at, v.held, key].join('|')
const domain = (message: string) => councilPrefix + CHAIN + '|' + message.slice(councilPrefix.length)
export function valid(v: Voice, now: number) {
  const c = v.proposal
  check(uuid(c.id) && Number.isSafeInteger(c.created) && /^\d{13}$/.test(String(c.created)))
  check(minutes.some((m) => m === c.minutes) && (c.cause === 'home' || c.cause === 'spare'))
  check(
    Array.isArray(c.seats) &&
      c.seats.length >= 3 &&
      c.seats.length <= 6 &&
      new Set(c.seats.map((s) => s.id)).size === c.seats.length &&
      c.seats.every((s) => playerId(s.id) && guildId(s.guild)),
  )
  check(actions.includes(v.action) && place(c, v.by))
  check(
    Number.isSafeInteger(v.at) && v.at >= c.created && v.at <= now && windowOpen(c, now),
    'The mark is early or the vote has closed.',
  )
  if (v.action === 'call' || v.action === 'close') check(v.by === host(c))
  if (v.action === 'call') check(v.at === c.created)
  if (v.action === 'support' || v.action === 'oppose' || v.action === 'withdraw') check(v.by !== host(c))
  if (v.action === 'hold' || v.action === 'release') {
    check(Number.isSafeInteger(v.held) && v.held >= c.created && v.held <= v.at && v.at < v.held + duration(c))
  } else check(v.held === 0)
}

export function previewCouncil(raw: string, now = Date.now()): Signed {
  check(typeof raw === 'string' && raw.length <= 660 && raw.startsWith(councilPrefix))
  const [id, created, term, cause, book, by, action, at, held, pub, sig] = raw
    .slice(councilPrefix.length)
    .split('|')
  check(!!book && /^(02|03)[a-f0-9]{64}$/.test(pub) && /^[a-f0-9]{128}$/.test(sig))
  const seats = Object.freeze(
    book.split(',').map((row) => {
      const [id, guild] = row.split('@')
      return Object.freeze({ id, guild })
    }),
  )
  const proposal: Proposal = Object.freeze({
    id,
    created: Number(created),
    cause: cause as Cause,
    minutes: Number(term),
    seats,
  })
  const voice: Voice = Object.freeze({
    proposal,
    by,
    action: action as Action,
    at: Number(at),
    held: Number(held),
  })
  valid(voice, now)
  const plain = words(voice, pub)
  check(raw === plain + '|' + sig)
  const key = hex.decode(pub)
  check(
    secp256k1.verify(hex.decode(sig), sha256(new TextEncoder().encode(domain(plain))), key, {
      lowS: true,
      prehash: false,
    }),
  )
  return Object.freeze({ voice, raw, address: addressFor(key) })
}

export async function signVoice(who: Identity, voice: Voice, here: () => boolean) {
  valid(voice, Date.now())
  check(
    here() &&
      control(who) &&
      who.playerId === voice.by &&
      place(voice.proposal, who.playerId)?.guild === who.guildId,
  )
  const guest = await loadGuest(who.address)
  check(here() && guest.playerId === voice.by && addressFor(guest.pubkey) === who.address)
  valid(voice, Date.now())
  const text = words(voice, hex.encode(guest.pubkey))
  const raw = text + '|' + (await signText(who.address, domain(text)))
  check(here())
  return previewCouncil(raw)
}

// Reading is an explicit step. Only the public address travels to the
// identity service. Nobody receives the proposal, vote or recipient list.
export async function identifyVoice(s: Signed, here: () => boolean) {
  check(here())
  const owner = await identify('guest', s.address)
  const v = s.voice
  check(
    here() &&
      owner &&
      control(owner) &&
      owner.address === s.address &&
      owner.playerId === v.by &&
      owner.guildId === place(v.proposal, v.by)?.guild,
    'I could not match this voice to its current hand and guild.',
  )
  valid(v, Date.now())
}
