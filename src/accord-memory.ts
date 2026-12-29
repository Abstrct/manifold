import { edge, fresh, type Signal } from './contact'
import { current, playerId, type Pair, type Side } from './accord-sensor'
import { alive, promise, valid, type Claim } from './accord-seal'

type Face = 'near' | 'far'
export type Pulse = { side: Face; kind: Signal }
export type Frame = {
  pair: Pair
  caller?: Face
  began?: number
  answered?: boolean
  done?: boolean
  pulses: Pulse[]
}
function visible(s: Side, at: number) {
  return s.fleetHome && s.visitor === false && s.contact && !s.contact.there && fresh(s.contact, at)
}
// A glimpse, or both ships moving between the same two observations,
// cannot establish an ordered exchange. Even a completed pattern is
// physical evidence, never proof of another person's motives.
export function advance(before: Frame | null, pair: Pair): Frame {
  const v: Frame = { pair, pulses: [] }
  if (!before || !current(before.pair, pair.at) || before.pair.at >= pair.at || before.pair.height > pair.height)
    return v
  const a = before.pair,
    b = pair
  const faces = ['near', 'far'] as const
  for (const s of faces) {
    const x = a[s],
      y = b[s]
    if (x.id !== y.id || x.ship !== y.ship || x.fleet !== y.fleet || x.world !== y.world || x.guild !== y.guild)
      return v
  }
  if (a.height === b.height) {
    if (
      faces.some(
        (s) =>
          a[s].contact?.layer !== b[s].contact?.layer ||
          a[s].visitor !== b[s].visitor ||
          a[s].fleetHome !== b[s].fleetHome,
      )
    )
      return v
    return { ...v, caller: before.caller, began: before.began, answered: before.answered }
  }
  for (const side of faces) {
    const kind = edge(a[side].contact, b[side].contact)
    if (kind) v.pulses.push({ side, kind })
  }
  if (!faces.every((s) => visible(a[s], b.at) && visible(b[s], b.at))) return v
  const layer = (p: Pair, s: Face) => p[s].contact?.layer
  if (faces.every((s) => layer(a, s) === 'land')) {
    const caller = faces.find((s) => layer(b, s) === 'air')
    if (caller && faces.some((s) => layer(b, s) === 'land')) return { ...v, caller, began: b.at }
    return v
  }
  const { caller, began, answered } = before
  if (!caller || !began || b.at - began > 180000) return v
  const other = caller === 'near' ? 'far' : 'near'
  if (!answered) {
    if (layer(b, caller) !== 'air' || !['water', 'land'].includes(layer(b, other)!)) return v
    return { ...v, caller, began, answered: layer(b, other) === 'water' }
  }
  if (faces.every((s) => layer(b, s) === 'land')) return { ...v, done: true }
  if (faces.every((s) => layer(b, s) === 'land' || layer(b, s) === layer(a, s)))
    return { ...v, caller, began, answered }
  return v
}

export type Note = {
  claim: Claim
  received: number
  first: number
  last: number
  height: number
  matches: number
  misses: number
}
export type Meet = { own: string; peer: string; at: number; height: number }
export type Ledger = { heard: Note[]; met: Meet[] }
const key = 'echo.accord.1'
export const empty = (): Ledger => ({ heard: [], met: [] })
const integer = (n: number) => Number.isSafeInteger(n) && n >= 0
export function readLedger(): Ledger {
  try {
    const { heard, met } = JSON.parse(localStorage.getItem(key) || '{}')
    if (!Array.isArray(heard) || !Array.isArray(met)) return empty()
    return {
      heard: heard
        .filter(
          (n: Note) =>
            n &&
            valid(n.claim) &&
            [n.received, n.first, n.last, n.height, n.matches, n.misses].every(integer) &&
            n.claim.created <= n.received &&
            n.received < n.claim.expires &&
            n.first <= n.last &&
            n.last < n.claim.expires &&
            (!n.first || n.first >= n.received),
        )
        .slice(0, 128),
      met: met
        .filter(
          (v: Meet) =>
            v &&
            playerId(v.own) &&
            playerId(v.peer) &&
            v.own !== v.peer &&
            integer(v.height) &&
            v.height > 0 &&
            integer(v.at) &&
            v.at > 0,
        )
        .slice(0, 96),
    }
  } catch {
    return empty()
  }
}
export function remember(book: Ledger) {
  try {
    localStorage.setItem(key, JSON.stringify(book))
    return true
  } catch {
    return false
  }
}
export function accept(book: Ledger, c: Claim, now: number): Ledger | null {
  if (!valid(c) || c.created > now || c.ended > now || now >= c.expires) return null
  const same = (n: Note) => n.claim.from === c.from && n.claim.id === c.id
  const old = book.heard.find(same)
  if (
    old &&
    (!c.ended ||
      old.claim.ended ||
      (Object.keys(c) as Array<keyof Claim>).some((k) => k !== 'ended' && old.claim[k] !== c[k]))
  )
    return null
  const n: Note = old
    ? { ...old, claim: c }
    : { claim: c, received: now, first: 0, last: 0, height: 0, matches: 0, misses: 0 }
  // Keep withdrawals until natural expiry even if the release arrived first.
  const rest = book.heard.filter((v) => !same(v))
  const open = rest.filter((v) => v.claim.expires > now)
  if (open.length >= 128) return null
  return { ...book, heard: [n, ...open, ...rest.filter((v) => v.claim.expires <= now)].slice(0, 128) }
}

function testReading(c: Claim, s: Side) {
  if (c.guild !== s.guild || c.from !== s.id) return null
  switch (c.kind) {
    case 'guard':
      return s.fleetHome
    case 'visitor':
      return s.world === c.site ? s.visitor : null
    case 'reserve':
      return s.margin !== null ? s.margin >= c.watts : null
    case 'strain':
      return s.station === c.site && s.margin !== null ? s.margin < 0 : null
  }
}
export function witness(book: Ledger, f: Frame, now: number): Ledger {
  const { at, near, far, height } = f.pair
  if (!current(f.pair, now)) return book
  const complete = f.done && !book.met.some((v) => v.own === near.id && v.peer === far.id && v.height === height)
  let change = false
  const heard = book.heard.map((n) => {
    const c = n.claim
    if (
      c.to !== near.id ||
      c.from !== far.id ||
      !alive(c, now) ||
      at < n.received ||
      height <= n.height ||
      (n.last && at - n.last < 12000)
    )
      return n
    const match = testReading(c, far)
    if (match === null) return n
    change = true
    return {
      ...n,
      first: n.first || at,
      last: at,
      height,
      matches: n.matches + Number(match),
      misses: n.misses + Number(!match),
    }
  })
  if (!complete && !change) return book
  return {
    heard,
    met: complete ? [{ own: near.id, peer: far.id, height, at }, ...book.met].slice(0, 96) : book.met,
  }
}
export function matched(n: Note) {
  return !n.claim.ended && !n.misses && n.matches >= 3 && n.first > 0 && n.last - n.first >= 30000
}
export function relation(book: Ledger, own: string, peer: string) {
  const meetings = book.met.filter((v) => v.own === own && v.peer === peer)
  const heard = book.heard.filter((v) => v.claim.to === own && v.claim.from === peer)
  // Overlapping promises cannot inflate familiarity from the same reading.
  const periods = heard.filter((n) => promise(n.claim) && matched(n)).sort((a, b) => a.last - b.last)
  let last = 0,
    kept = 0
  for (const n of periods)
    if (n.first > last) {
      last = n.last
      kept++
    }
  const uncertain = heard.some((n) => promise(n.claim) && n.misses > 0 && n.last >= last)
  return {
    meetings,
    heard,
    kept,
    word: uncertain
      ? 'Uneven'
      : kept >= 2
        ? 'Steady'
        : kept || meetings.length
          ? 'Familiar'
          : heard.length
            ? 'Heard'
            : 'Unknown',
  }
}
// Silence removes the relationship from every view. Never turn a locally
// forgotten withdrawal into a currently valid promise.
export function forget(book: Ledger, own: string, peer: string, now: number): Ledger {
  return {
    heard: book.heard.filter(
      (n) => n.claim.to !== own || n.claim.from !== peer || (n.claim.ended > 0 && n.claim.expires > now),
    ),
    met: book.met.filter((v) => v.own !== own || v.peer !== peer),
  }
}

// A joint watch is a short intersection of independently sampled holds.
// Use at most one reserve and one watch per public player. These quantities
// must never become locally available power or authority over their fleet.
export function jointWindow(notes: Note[], now: number) {
  const kept = new Map<string, Note>()
  for (const n of notes) {
    const c = n.claim
    if (!promise(c) || !alive(c, now) || !matched(n) || n.last > now || now - n.last >= 90000) continue
    const id = c.from + c.kind,
      prior = kept.get(id)
    if (
      !prior ||
      c.watts > prior.claim.watts ||
      (c.watts === prior.claim.watts && c.expires > prior.claim.expires)
    )
      kept.set(id, n)
  }
  const holds = [...kept.values()]
  const count = new Set(holds.map((n) => n.claim.from)).size
  if (count < 2) return null
  return {
    count,
    watts: holds.reduce((v, n) => v + n.claim.watts, 0),
    guards: holds.filter((n) => n.claim.kind === 'guard').length,
    until: Math.min(...holds.map((n) => Math.min(n.claim.expires, n.last + 90000))),
  }
}
