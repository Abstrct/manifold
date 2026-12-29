// One listening choice, bound to the watch that already exists. No queue,
// network reads or orders. Only the conductor can attest that a turn passed.
import type { Mind, BecomingRoom } from './model'
import type { Relay } from './relay-cue'

type Field = Pick<Mind, 'conductor' | 'hearing' | 'identities' | 'preview'>
type Member = Pick<Field['identities'][number], 'playerId' | 'address' | 'guildId'>
export type Ear = Readonly<{
  plan: NonNullable<Field['conductor']['instinct']>
  generation: number
  until: number
  at: number
  edge: number
  members: readonly Member[]
}>
export type Passage = Readonly<{
  at: number
  where: string
  from: string
  to: string
  credit: Relay['credit']
  next: Relay['next']
  first: number
  second: number
}>
export type Thread = Readonly<{ ear: Ear; seen: number; latest?: Passage; ended?: true }>

export const calm = (room: BecomingRoom) =>
  room === 'inhabit' ? 'Inhabit' : room === 'become' ? 'Desire' : room === 'undertone' ? 'Undertone' : undefined

export function working(m: Field, now: number) {
  const c = m.conductor
  if (
    m.preview ||
    !c.active ||
    !c.instinct ||
    c.dreaming ||
    c.gentle ||
    !c.until ||
    now >= c.until ||
    !c.rows.length ||
    !m.identities.length
  )
    return false
  const run = c.current()
  return run.active && run.granted && !run.gentle
}
export function possible(m: Field, now: number) {
  if (!working(m, now) || m.conductor.rows.length < 2) return false
  const seats = new Set(m.conductor.rows.map((row) => row.id))
  const linked = new Set(m.identities.map((i) => i.playerId))
  return (
    seats.size === m.conductor.rows.length &&
    linked.size === m.identities.length &&
    seats.has(m.identities[0].playerId) &&
    m.conductor.rows.every((row) => linked.has(row.id))
  )
}
export function carry(m: Field, now: number): Thread | undefined {
  if (!possible(m, now)) return
  const c = m.conductor
  const members: Member[] = []
  const ids = new Set(c.rows.map((row) => row.id))
  for (const { playerId, address, guildId } of m.identities)
    if (ids.has(playerId)) members.push({ playerId, address, guildId })
  const edge = c.relays[0]?.id ?? 0
  return {
    ear: { plan: c.instinct!, generation: c.current().generation, until: c.until!, at: now, edge, members },
    seen: edge,
  }
}
// Appending a new hand leaves all prior bearings in place. A substituted
// identity, a missing voice or a later watch cannot inherit the choice.
function same(ear: Ear, m: Field, now: number) {
  if (
    m.preview ||
    now < ear.at ||
    m.conductor.current().generation !== ear.generation ||
    m.identities[0]?.playerId !== ear.members[0]?.playerId
  )
    return false
  const nowById = new Map(m.identities.map((i) => [i.playerId, i]))
  return (
    nowById.size === m.identities.length &&
    ear.members.every(({ playerId, address, guildId }) => {
      const next = nowById.get(playerId)
      return !!next && next.address === address && next.guildId === guildId
    })
  )
}
function holding(ear: Ear, m: Field, now: number) {
  const c = m.conductor
  if (c.instinct !== ear.plan || c.until !== ear.until || c.rows.length !== ear.members.length) return false
  if (!possible(m, now) || !same(ear, m, now)) return false
  const seats = new Set(c.rows.map((row) => row.id))
  return ear.members.every((i) => seats.has(i.playerId))
}
function timely(ear: Ear, m: Field, event: Relay, now: number) {
  return (
    event.id > ear.edge &&
    event.from !== event.to &&
    event.at >= ear.at &&
    event.at <= now &&
    now - event.at <= 6000 &&
    event.creditedAt <= event.at &&
    ear.members.some((v) => v.playerId === event.from) &&
    ear.members.some((v) => v.playerId === event.to) &&
    !m.conductor.shift.active
  )
}
function bearings(m: Field, event: Relay) {
  const { readings } = m.hearing
  const a = readings.find((r) => r.id === event.from)
  const b = readings.find((r) => r.id === event.to)
  if (!a || !b || a.kind === 'lost' || b.kind === 'lost' || a.slot === b.slot) return
  return { a, b }
}
// The shared listener separately rechecks relayAudible at the start of
// each mark. A lost destination should leave both sides quiet.
export function mayHear(ear: Ear, m: Field, event: Relay, now: number) {
  return holding(ear, m, now) && timely(ear, m, event, now) && !!bearings(m, event)
}

export function follow(prev: Thread | undefined, m: Field, room: BecomingRoom, now: number): Thread | undefined {
  if (!prev) return
  const { ear, latest } = prev
  if (latest && now < latest.at) return
  const recent = latest && now - latest.at < 30 * 60000
  if (prev.ended || !holding(ear, m, now)) {
    // A quiet ending can precede the player's return. Keep one dated
    // observation for at most half an hour, with no audio permission.
    if (
      !recent ||
      (m.conductor.current().active && (now < ear.until || m.conductor.instinct !== ear.plan)) ||
      !same(ear, m, now)
    )
      return
    return prev.ended ? prev : { ...prev, ended: true }
  }
  const kept = latest && !recent ? { ear, seen: prev.seen } : prev
  const event = m.conductor.relays[0]
  if (!event || event.id <= prev.seen) return kept
  const update = { ...kept, seen: event.id }
  const where = calm(room)
  if (
    !where ||
    !timely(ear, m, event, now) ||
    !m.conductor.relayAudible(event) ||
    (latest && event.at < latest.at)
  )
    return update
  const pair = bearings(m, event)
  if (!pair) return update
  const { a, b } = pair
  const { at, credit, next } = event
  return {
    ...update,
    latest: {
      at,
      where,
      credit,
      next,
      from: a.name === b.name ? a.name + ' · ' + (a.slot + 1) : a.name,
      to: a.name === b.name ? b.name + ' · ' + (b.slot + 1) : b.name,
      first: a.slot,
      second: b.slot,
    },
  }
}
