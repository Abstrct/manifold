import type { Hand, HandState } from './reach-types'
import type { Player } from './network'
import type { Identity } from './orders'

export const guildNames: Record<string, string> = { '0-1': 'Orbital Hydro', '0-5': 'SN Corp' }
export type Contact = Pick<Hand, 'slot' | 'state' | 'watts' | 'steps'>
export type Seed = {
  name: string
  guild: string
  started: number
  ids: string[]
  hands: Contact[]
  candidate?: string
}
export type Imprint = {
  name: string
  guild: string
  id: string
  first: number
  requested: number
  load: number
  capacity: number
  cycle: number
  hands: Contact[]
}
export const fullName = (n: string) => {
  const short = n.replace(/-33$/, '')
  return designation(short) ? short : n
}
const labels: HandState[] = [
  'working',
  'waiting',
  'ready',
  'credited',
  'power',
  'charge',
  'visitor',
  'blocked',
  'lost',
]
const playerId = (id: string) => /^1-[1-9]\d*$/.test(id)
const watts = (n: number) => Number.isFinite(n) && n >= 0
export const designation = (s: string) => /^[\p{L}\d_-]{3,20}$/u.test(s) && !/^\d+-\d+$/.test(s)
function validHands(hands: Contact[]) {
  return (
    Array.isArray(hands) &&
    hands.length === 32 &&
    hands.every(
      (h, i) =>
        h?.slot === i &&
        labels.includes(h.state) &&
        (h.watts == null || Number.isFinite(h.watts)) &&
        (h.steps == null || watts(h.steps)),
    )
  )
}
export function validSeed(s: Seed | null): s is Seed {
  return (
    !!s &&
    typeof s.name === 'string' &&
    designation(s.name) &&
    Object.hasOwn(guildNames, s.guild) &&
    Number.isSafeInteger(s.started) &&
    Array.isArray(s.ids) &&
    s.ids.length === 32 &&
    s.ids.every(playerId) &&
    new Set(s.ids).size === 32 &&
    validHands(s.hands) &&
    (!s.candidate || (playerId(s.candidate) && !s.ids.includes(s.candidate)))
  )
}
export function imprint(s: Imprint | null) {
  return s &&
    typeof s.name === 'string' &&
    designation(s.name) &&
    Object.hasOwn(guildNames, s.guild) &&
    playerId(s.id) &&
    Number.isSafeInteger(s.first) &&
    Number.isSafeInteger(s.requested) &&
    s.first >= s.requested &&
    Number.isSafeInteger(s.cycle) &&
    s.cycle > 0 &&
    watts(s.load) &&
    watts(s.capacity) &&
    validHands(s.hands)
    ? s
    : null
}
// The first response belongs only to a new, identified guest. Never resolve it
// from a public roster increment, a cached name, time alone, or a missing seat.
export function firstReading(
  seed: Seed | null,
  owners: Identity[],
  p: Player | undefined,
  live: boolean,
  now: number,
  slot: number,
): Imprint | null {
  if (
    !validSeed(seed) ||
    !seed.candidate ||
    !p ||
    !live ||
    slot !== 32 ||
    owners.length !== 33 ||
    p.id !== seed.candidate ||
    !seed.ids.every((id) => owners.some((o) => o.playerId === id)) ||
    p.guildId !== seed.guild ||
    !owners.some((o) => o.playerId === seed.candidate && o.guildId === seed.guild) ||
    !p.observedAt ||
    !p.powerVerified ||
    p.observedAt < seed.started ||
    now < p.observedAt ||
    now - p.observedAt > 60000
  )
    return null
  return imprint({
    name: seed.name,
    guild: seed.guild,
    id: p.id,
    first: now,
    requested: seed.started,
    load: p.load,
    capacity: p.capacity,
    cycle: p.height,
    hands: seed.hands,
  })
}
export function contacts(hands: Hand[]): Contact[] {
  return hands.map(({ slot, state, watts, steps }) => ({ slot, state, watts, steps }))
}
export const memoryHands = (hands: Contact[]): Hand[] =>
  hands.map((h) => ({ ...h, id: 'echo-' + h.slot, name: '', detail: '' }))
