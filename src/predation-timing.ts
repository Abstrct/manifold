// A timing lesson has no link to an order or a raid outcome. Copy only
// the two measured approaches and identify the reserve we had on that day.
import type { Being } from './being'
import type { Memory } from './predation-visit-log'
import { CHAIN } from './orders/protocol'
import { read } from './model'
import { coordinate, defaults, rehearsal, solve, type Board, type Hunter, type Quarry } from './predation-pack'

export type Arrival = { id: string; name: string; slot: number; cycles: number }
export type Crossing = { visitors: Arrival[]; guard: string; together: number; gap: number }
type Book = { memory?: Memory; used?: { nonce: string; until: number }[] }
const count = (n: number) => Number.isSafeInteger(n) && n >= 0
const ref = (v: string, k: string) =>
  typeof v === 'string' && v.startsWith(k + '-') && /^\d-[1-9]\d{0,18}$/.test(v)
function call(names: (string | undefined)[], i: number) {
  for (const raw of names) {
    const label = raw?.trim()
    if (label && !/^(?:\d+-)?\d+$/.test(label)) return label
  }
  return i ? 'Second visitor' : 'First visitor'
}
export function crossing(b: Being): Crossing | undefined {
  const { m } = b
  if (
    !b.linked ||
    !m.own ||
    m.preview ||
    !m.identity ||
    !count(m.state.height) ||
    m.state.chainId !== CHAIN ||
    read<string>('active', '') !== 'linked'
  )
    return
  try {
    // Read the existing local record on demand. Forgetting the visit removes
    // this comparison as well. A host cannot attest a visitor's departure.
    const book = read<Book | null>('paired.visits.v1', null)
    const log = book?.memory
    if (
      !log ||
      log.side !== 'guest' ||
      !count(log.height) ||
      !log.height ||
      !count(log.together) ||
      !log.together ||
      !count(log.start) ||
      !count(log.checked) ||
      log.checked < log.start ||
      log.checked > Date.now() ||
      !Array.isArray(log.tracks) ||
      log.tracks.length !== 2
    )
      return
    const { nonce, at, seats } = log.visit
    if (
      !count(at) ||
      !at ||
      at > log.start ||
      at + 600000 <= log.start ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(nonce) ||
      !Array.isArray(book.used) ||
      book.used.length > 16 ||
      !book.used.some((t) => t.nonce === nonce && t.until === at + 600000) ||
      !Array.isArray(seats) ||
      seats.length !== 5 ||
      seats[0].guild === seats[2].guild ||
      !seats.every(
        (s, i) =>
          ref(s.id, '1') &&
          ref(s.guild, '0') &&
          s.guild === seats[i < 2 ? 0 : 2].guild &&
          ref(s.world, '2') &&
          ref(s.ship, '5') &&
          s.fleet === '9-' + s.id.slice(2),
      ) ||
      !(['id', 'world', 'fleet', 'ship'] as const).every((key) => new Set(seats.map((s) => s[key])).size === 5)
    )
      return
    if (
      !seats
        .slice(2)
        .every((s) =>
          m.identities.some(
            (w) =>
              w.playerId === s.id && w.guildId === s.guild && w.planetId === s.world && w.fleetId === s.fleet,
          ),
        ) ||
      seats.slice(0, 2).some((s) => m.identities.some((w) => w.playerId === s.id))
    )
      return
    if (
      !log.tracks.every(
        (t) =>
          t.motion === 'returned' &&
          count(t.sent) &&
          t.arrival === t.sent &&
          t.arrival >= log.height &&
          t.arrival - log.height <= 100 &&
          t.arrival <= log.together &&
          count(t.home) &&
          t.home >= log.together &&
          t.home <= m.state.height,
      )
    )
      return
    const visitors = log.tracks.map((t, i) => {
      const id = seats[2 + i].id
      const hand = b.hands.find((h) => h.id === id)!
      const p = m.state.bodies[id]
      return {
        id,
        name: call([p?.name, p?.planetName, hand.name], i),
        slot: hand.slot,
        cycles: t.arrival - log.height,
      }
    })
    return {
      visitors,
      guard: seats[4].id,
      together: log.together,
      gap: Math.abs(visitors[0].cycles - visitors[1].cycles),
    }
  } catch {
    return
  }
}
export function memoryLine({ visitors, gap }: Crossing) {
  const [first, second] = [...visitors].sort((a, b) => a.cycles - b.cycles)
  return gap
    ? first.name +
        ' reached first. ' +
        second.name +
        ' arrived ' +
        gap +
        (gap === 1 ? ' cycle' : ' cycles') +
        ' later.'
    : first.name + ' and ' + second.name + ' arrived in the same cycle.'
}

// Published delay examples also used by raid-log.delayBand. The upper
// boundary must fit strictly before the imagined guard. No interpolation.
export function passage(shield: number, delay: number, end: number) {
  const unknown = { first: 0, last: 0, state: 'unknown' as const }
  if (!count(shield) || shield < 25 || !count(delay) || !count(end)) return unknown
  const [low, high] =
    shield === 25
      ? [18, 18]
      : shield < 212
        ? [18, 96]
        : shield === 212
          ? [96, 96]
          : shield < 225
            ? [96, 101]
            : shield === 225
              ? [101, 101]
              : [101, Infinity]
  const first = delay + low,
    last = delay + high
  const state = first >= end ? 'late' : last < end ? 'fits' : 'uncertain'
  return { first, last, state } as const
}
export function training(c: Crossing) {
  const board = rehearsal(8)
  // Use only the two shores of the existing fork. The last hand guards.
  const hands = [board.hands[0], board.hands[1], board.hands[7]].map((h, i) => ({
    ...h,
    name: c.visitors[i]?.name || h.name,
    worlds: i === 2 ? [] : h.worlds.slice(0, 2),
  }))
  return { ...board, hands, cap: 2 }
}
export function pairBoard(board: Board, c: Crossing) {
  const names =
    board.source === 'linked' ? [...c.visitors.map((v) => v.id), c.guard] : board.hands.map((h) => h.id)
  const hands = names.map((id) => board.hands.find((h) => h.id === id))
  if (
    hands.length !== 3 ||
    hands.some((v) => !v) ||
    new Set(board.hands.map((h) => h.id)).size !== board.hands.length
  )
    return
  // Keep the rest home, but let their newer sightings, contradictory
  // readings and shared supply limits constrain these two visitors.
  return {
    ...board,
    hands: [...(hands as Hunter[]), ...board.hands.filter((h) => !names.includes(h.id))],
    cap: Math.min(board.cap, 2),
  }
}
export function shores(board: Board) {
  const seen = new Map<string, Quarry>()
  for (const h of board.hands.slice(0, 2))
    for (const q of h.worlds) {
      if ((seen.get(q.id)?.at ?? -1) < q.at) seen.set(q.id, q)
    }
  return [...seen.values()].sort((a, b) => b.ore - a.ore)
}
export function attempt(board: Board, c: Crossing, end: number) {
  const guard = board.hands[2]
  const orders = { ...defaults(board), guard: guard.id, home: board.hands.slice(3).map((h) => h.id) }
  const original = solve(board, orders)
  const test = (lag: boolean) => {
    const hands = board.hands.map((h, i) =>
      i >= 2
        ? h
        : {
            ...h,
            worlds: h.worlds.map((q) => {
              const span = passage(q.shield, lag ? c.visitors[i].cycles : 0, end)
              return {
                ...q,
                hold:
                  q.hold ||
                  (span.state === 'fits'
                    ? undefined
                    : span.state === 'late'
                      ? 'The guard arrives first'
                      : 'The opening is uncertain'),
              }
            }),
          },
    )
    const plan = solve({ ...board, hands }, orders)
    return plan.issues.length ? [] : plan.lines
  }
  const world = shores(board)
  const next = new Set<number>()
  for (let i = 0; i < 2; i++)
    for (const q of world) {
      const span = passage(q.shield, c.visitors[i].cycles, end)
      if (span.first > 0 && Number.isFinite(span.last) && span.last >= end) next.add(span.last + 1)
    }
  return {
    original,
    instant: test(false),
    timed: test(true),
    next: Math.min(...next),
    reason(i: number, q: Quarry) {
      const hand = board.hands[i]
      const entry = original.chart.get(coordinate(hand.id, q.id))
      return original.issues[0] || entry?.reason || (!entry?.route ? 'No reading from this hand' : undefined)
    },
  }
}
