// Both hosts address both visitors and a stationary witness in one short
// invitation. Nothing here can be presented to the ordinary patrol runner.
import { hex } from '@scure/base'
import { secp256k1 } from '@noble/curves/secp256k1'
import { sha256 } from '@noble/hashes/sha2'
import { CHAIN, identify, type Identity } from './orders/protocol'
import { addressFor, loadGuest, signText } from './orders/keys'
import { control, guildId, playerId } from './accord-sensor'
import { canPatrol } from './campaign'

export const lifetime = 600_000
export type Seat = Readonly<{ id: string; guild: string; world: string; fleet: string; ship: string }>
export type Visit = Readonly<{ nonce: string; at: number; seats: readonly Seat[] }>
export type Invitation = Readonly<{ visit: Visit; text: string }>
const prefix = 'Visit·'
const domain = 'MANIFOLD.PAIRED.VISIT.1|' + CHAIN + '|guarded-empty|60|two-moves-home-only|'
const signatures = new WeakMap<Invitation, readonly string[]>()
export class Closed extends Error {}
export function expect(ok: unknown, message = 'I cannot verify this pair.'): asserts ok {
  if (!ok) throw new Closed(message)
}
const validId = (v: unknown, type: string) =>
  typeof v === 'string' && v.startsWith(type + '-') && /^\d-[1-9]\d{0,18}$/.test(v)
export function validVisit(v: Visit) {
  return !!(
    v &&
    typeof v.nonce === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v.nonce) &&
    Number.isSafeInteger(v.at) &&
    v.at > 0 &&
    Array.isArray(v.seats) &&
    v.seats.length === 5 &&
    v.seats.every(
      (s, i) =>
        s &&
        playerId(s.id) &&
        guildId(s.guild) &&
        validId(s.world, '2') &&
        validId(s.fleet, '9') &&
        s.fleet === '9-' + s.id.slice(2) &&
        validId(s.ship, '5') &&
        s.guild === v.seats[i < 2 ? 0 : 2].guild,
    ) &&
    v.seats[0].guild !== v.seats[2].guild &&
    (['id', 'world', 'fleet', 'ship'] as const).every((k) => new Set(v.seats.map((s) => s[k])).size === 5)
  )
}
export const inTime = (v: Visit, margin = 0, now = Date.now()) => v.at <= now && now + margin < v.at + lifetime
export function owns(who: Identity | null | undefined, s: Seat) {
  return (
    !!who &&
    control(who) &&
    !!who.address &&
    who.playerId === s.id &&
    who.guildId === s.guild &&
    who.planetId === s.world &&
    who.fleetId === s.fleet
  )
}
const serialize = (v: Visit) =>
  JSON.stringify([v.nonce, v.at, v.seats.map((s) => [s.id, s.guild, s.world, s.fleet, s.ship])])
const words = (v: Visit, side: number, pub: string) => domain + serialize(v) + '|' + side + '|' + pub
const wire = (v: Visit, signed: string[]) => prefix + serialize(v) + '|' + signed.join('|')
export function makeVisit(seats: Seat[]): Visit {
  const v = Object.freeze({
    nonce: crypto.randomUUID(),
    at: Date.now(),
    seats: Object.freeze(seats.map((s) => Object.freeze({ ...s }))),
  })
  expect(
    validVisit(v),
    'I need two different hosts, two different visitors and a third fleet on guard. Their guilds must differ.',
  )
  return v
}
export async function approve(v: Visit, hosts: Identity[], present: () => boolean) {
  expect(validVisit(v) && hosts.length === 2)
  const signatures: string[] = []
  for (let i = 0; i < 2; i++) {
    const host = hosts[i]
    expect(present() && owns(host, v.seats[i]) && inTime(v))
    const device = await loadGuest(host.address)
    expect(present() && device.playerId === host.playerId && addressFor(device.pubkey) === host.address)
    const pub = hex.encode(device.pubkey)
    signatures.push(pub, await signText(host.address, words(v, i, pub)))
  }
  expect(present() && inTime(v))
  return parseInvitation(wire(v, signatures))
}
export function parseInvitation(input: string): Invitation {
  expect(typeof input === 'string' && input.length <= 1450)
  const text = input.trim()
  expect(text.startsWith(prefix))
  const [raw, ...stamps] = text.slice(prefix.length).split('|')
  const [nonce, at, entries] = JSON.parse(raw)
  expect(Array.isArray(entries) && entries.length === 5 && stamps.length === 4)
  const seats = entries.map(([id, guild, world, fleet, ship]) => Object.freeze({ id, guild, world, fleet, ship }))
  const visit = Object.freeze({ nonce, at, seats: Object.freeze(seats) })
  expect(validVisit(visit) && wire(visit, stamps) === text)
  expect(inTime(visit), 'This invitation has passed or our clocks disagree.')
  const addresses = [0, 1].map((i) => {
    const pub = stamps[2 * i],
      sig = stamps[2 * i + 1]
    expect(/^(02|03)[a-f0-9]{64}$/.test(pub) && /^[a-f0-9]{128}$/.test(sig))
    const bytes = hex.decode(pub)
    expect(
      secp256k1.verify(hex.decode(sig), sha256(new TextEncoder().encode(words(visit, i, pub))), bytes, {
        prehash: false,
        lowS: true,
      }),
    )
    return addressFor(bytes)
  })
  expect(addresses[0] !== addresses[1])
  const invitation = Object.freeze({ visit, text })
  signatures.set(invitation, addresses)
  return invitation
}
export async function confirmHosts(invitation: Invitation) {
  const pub = signatures.get(invitation)
  expect(pub && inTime(invitation.visit))
  await Promise.all(
    pub.map(async (address, i) => {
      const who = await identify('guest', address)
      expect(
        who?.address === address && owns(who, invitation.visit.seats[i]) && canPatrol(who),
        'One host has changed.',
      )
    }),
  )
  expect(inTime(invitation.visit))
}
