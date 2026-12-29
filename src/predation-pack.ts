// A board is a projection. It has no references to players, campaigns or
// command callbacks. In particular, no rehearsal edge is ever an instruction.
export type Quarry = {
  id: string
  owner: string
  name: string
  ore: number
  shield: number
  risk: number
  rank: number
  at: number
  hold?: string
}
export type Hunter = {
  id: string
  name: string
  slot: number
  sensor?: string
  branch: string
  limit: number
  ore: number
  work: number
  guardHold?: string
  hold?: string
  worlds: Quarry[]
}
export type Board = {
  source: 'rehearsal' | 'linked'
  hands: Hunter[]
  cap: number
  risk: number
  minimum: number
}
export type Pair = { hand: string; world: string }
export const motives = ['Instinct', 'Ore', 'Shelter'] as const
export type Motive = (typeof motives)[number]
export type Orders = {
  seats: number
  guard: string
  motive: Motive
  risk: number
  minimum: number
  pins: Pair[]
  home: string[]
}
export type Disruption = { type: 'world' | 'branch' | 'home'; id: string }
export type Route = { hand: Hunter; world: Quarry; value: number; pinned: boolean }
type Mark = { route?: Route; reason?: string }
export type Pack = {
  lines: Route[]
  chart: Map<string, Mark>
  waits: Map<string, string>
  issues: string[]
  seen: number
  exposed: number
  risk: number
  work: number
  rank: number
}
export const coordinate = (hand: string, world: string) => hand + '/' + world
export const defaults = (board: Board): Orders => ({
  guard:
    board.hands.filter((h) => !h.guardHold).sort((a, b) => b.ore - a.ore || b.work - a.work || b.slot - a.slot)[0]
      ?.id ?? '',
  motive: 'Instinct',
  seats: Math.min(4, board.cap),
  risk: Math.min(45, board.risk),
  minimum: board.minimum,
  pins: [],
  home: [],
})
export function value(hand: Hunter, q: Quarry, motive: Motive) {
  // Always maximize the number of distinct openings first. Ore and
  // Shelter break ties lexicographically within the twelve-route cap.
  if (motive === 'Ore') return q.ore * 2000 - q.risk
  if (motive === 'Shelter') return -hand.ore * 100000 - hand.work * 2000 - q.risk
  return q.rank * 10 - q.risk - 4 * Math.min(25, hand.ore * 2) - 20 * hand.work
}
export function bind(orders: Orders, pair: Pair): Orders {
  const remove = orders.pins.some((v) => v.hand === pair.hand && v.world === pair.world)
  const pins = orders.pins.filter((v) => v.hand !== pair.hand && v.world !== pair.world)
  if (!remove) pins.push(pair)
  return { ...orders, pins, home: orders.home.filter((id) => id !== pair.hand) }
}
// A residual edge can reverse an earlier choice. One hand may take its
// second-best route if that opens the only way in for a sibling. The three
// shared cuts are relay seats, visiting berths and rival owners.
function optimize(routes: Route[], capacity: number, limits: Map<string, number>) {
  type Edge = { to: number; back: number; seats: number; cost: number }
  const graph: Edge[][] = []
  const nodes = new Map<string, number>()
  function node(key: string) {
    let id = nodes.get(key)
    if (id === undefined) {
      id = graph.length
      graph.push([])
      nodes.set(key, id)
    }
    return id
  }
  const start = node('source'),
    sink = node('end')
  function add(a: number, b: number, seats: number, cost = 0) {
    const edge = { to: b, back: graph[b].length, seats, cost }
    graph[b].push({ to: a, back: graph[a].length, seats: 0, cost: -cost })
    graph[a].push(edge)
    return edge
  }
  const linked = new Set<number>()
  const paths = routes.map((line) => {
    const { hand: h, world: q } = line
    const b = node('branch.' + h.branch),
      f = node('fleet.' + h.id),
      w = node('world.' + q.id),
      o = node('owner.' + q.owner)
    if (!linked.has(b)) add(start, b, limits.get(h.branch) ?? 0)
    if (!linked.has(f)) add(b, f, 1)
    if (!linked.has(w)) add(w, o, 1)
    if (!linked.has(o)) add(o, sink, 1)
    linked.add(b)
    linked.add(f)
    linked.add(w)
    linked.add(o)
    return [line, add(f, w, 1, -line.value)] as const
  })
  for (let sent = 0; sent < capacity; sent++) {
    const dist = graph.map(() => Infinity),
      from = graph.map(() => -1),
      via = graph.map(() => -1)
    const queue = [start],
      pending = new Set(queue)
    dist[start] = 0
    // Successive shortest augmenting paths. A previous route's reverse
    // arc has the exact opposite cost. Residual costs may be negative.
    for (let head = 0; head < queue.length; head++) {
      const a = queue[head]
      pending.delete(a)
      for (let j = 0; j < graph[a].length; j++) {
        const { seats, cost, to: b } = graph[a][j]
        if (seats <= 0 || dist[a] + cost >= dist[b]) continue
        dist[b] = dist[a] + cost
        from[b] = a
        via[b] = j
        if (!pending.has(b)) {
          queue.push(b)
          pending.add(b)
        }
      }
    }
    if (from[sink] === -1) break
    for (let b = sink; b !== start; b = from[b]) {
      const arc = graph[from[b]][via[b]]
      arc.seats--
      graph[b][arc.back].seats++
    }
  }
  return paths.filter(([, edge]) => !edge.seats).map(([line]) => line)
}
const whole = (n: number, max = 1_000_000) => Number.isSafeInteger(n) && n >= 0 && n <= max
export function solve(board: Board, order: Orders, cut?: Disruption, greedy = false): Pack {
  const chart = new Map<string, Mark>(),
    waits = new Map<string, string>(),
    issues: string[] = []
  const hands = board.hands
  const limits = new Map<string, number>(),
    used = new Set<string>(),
    worlds = new Set<string>(),
    owners = new Set<string>()
  const guard = hands.find((h) => h.id === order.guard)
  if (!guard || guard.guardHold) issues.push(guard?.guardHold || 'I need a hand to guard the others.')
  const valid =
    whole(board.cap, 12) &&
    board.cap > 0 &&
    whole(order.seats, board.cap) &&
    order.seats > 0 &&
    whole(board.risk, 100) &&
    whole(order.risk, 100) &&
    whole(order.minimum) &&
    order.minimum > 0 &&
    whole(board.minimum) &&
    board.minimum > 0 &&
    motives.includes(order.motive) &&
    hands.length <= 128 &&
    new Set(hands.map((h) => h.id)).size === hands.length
  if (!valid) issues.push('The limits need another reading.')
  const seats = valid ? order.seats : 0
  const snapshots = new Map<string, Quarry>()
  const conflicts = new Set<string>()
  for (const hand of hands) {
    const allowance = whole(hand.limit, 12) ? hand.limit : 0
    limits.set(hand.branch, Math.min(limits.get(hand.branch) ?? allowance, allowance))
    const unique = new Set<string>()
    for (const q of hand.worlds) {
      const prior = snapshots.get(q.id)
      if (
        unique.has(q.id) ||
        (prior &&
          (prior.owner !== q.owner || (prior.at === q.at && (q.ore !== prior.ore || q.shield !== prior.shield))))
      )
        conflicts.add(q.id)
      if (!prior || prior.at < q.at) snapshots.set(q.id, q)
      unique.add(q.id)
    }
  }
  const routes: Route[] = []
  for (const h of hands) {
    const stay =
      h.id === order.guard
        ? 'Pinned guard'
        : order.home.includes(h.id)
          ? 'Kept at home'
          : cut?.type === 'home' && cut.id === h.id
            ? 'If home is threatened'
            : cut?.type === 'branch' && cut.id === h.branch
              ? 'If the relay fails'
              : h.hold ||
                (!h.branch || !whole(h.ore) || !whole(h.work, 2)
                  ? 'Incomplete home reading'
                  : !limits.get(h.branch)
                    ? 'No shared place left'
                    : undefined)
    if (stay) waits.set(h.id, stay)
    for (const q of h.worlds) {
      const key = coordinate(h.id, q.id)
      const reason =
        stay ||
        (cut?.type === 'world' && cut.id === q.id && 'If the guard returns') ||
        q.hold ||
        (conflicts.has(q.id) && 'Conflicting readings') ||
        (snapshots.get(q.id)?.at !== q.at && 'A newer sighting exists') ||
        ((!q.id ||
          !q.owner ||
          !whole(q.ore) ||
          !whole(q.risk, 100) ||
          !whole(q.rank, 100) ||
          !whole(q.shield, Number.MAX_SAFE_INTEGER)) &&
          'Incomplete reading') ||
        (q.risk > Math.min(board.risk, order.risk) && 'Risk above my limit') ||
        (q.ore < Math.max(board.minimum, order.minimum) && 'Below my ore floor')
      if (reason) {
        chart.set(key, { reason })
        continue
      }
      const route = { hand: h, world: q, value: value(h, q, order.motive), pinned: false }
      routes.push(route)
      chart.set(key, { route })
    }
  }
  const lines: Route[] = []
  const clear = ({ hand: h, world: q }: Route) =>
    !used.has(h.id) && !worlds.has(q.id) && !owners.has(q.owner) && !!limits.get(h.branch)
  const take = (line: Route) => {
    const { hand: h, world: q } = line
    lines.push(line)
    limits.set(h.branch, limits.get(h.branch)! - 1)
    used.add(h.id)
    worlds.add(q.id)
    owners.add(q.owner)
  }
  for (const pin of order.pins) {
    const entry = chart.get(coordinate(pin.hand, pin.world))
    if (!entry?.route || !clear(entry.route) || lines.length >= seats) {
      issues.push('A fixed route cannot fit. ' + (entry?.reason || 'Check the available places.'))
      // Never replace a fixed but unavailable destination for this hand.
      if (!used.has(pin.hand)) {
        used.add(pin.hand)
        waits.set(pin.hand, entry?.reason || 'Fixed route unavailable')
      }
      continue
    }
    take({ ...entry.route, pinned: true })
  }
  if (greedy) {
    for (const line of routes.slice().sort((a, b) => a.hand.slot - b.hand.slot || b.value - a.value))
      if (lines.length < seats && clear(line)) take(line)
  } else {
    for (const line of optimize(routes.filter(clear), seats - lines.length, limits)) take(line)
  }
  lines.sort((a, b) => a.hand.slot - b.hand.slot)
  for (const h of hands) {
    if (used.has(h.id) || waits.has(h.id)) continue
    const marks = h.worlds.map((q) => chart.get(coordinate(h.id, q.id)))
    const options = marks.flatMap((e) => (e?.route ? [e.route] : []))
    waits.set(
      h.id,
      !options.length
        ? marks[0]?.reason || 'No sightings'
        : !limits.get(h.branch)
          ? 'Relay at its limit'
          : options.every((v) => worlds.has(v.world.id) || owners.has(v.world.owner))
            ? 'Reserved by another hand'
            : 'Outside this flight',
    )
  }
  return {
    lines,
    chart,
    waits,
    issues,
    seen: lines.reduce((n, v) => n + v.world.ore, 0),
    exposed: lines.reduce((n, v) => n + v.hand.ore, 0),
    risk: lines.reduce((n, v) => Math.max(n, v.world.risk), 0),
    rank: lines.reduce((n, v) => n + v.value, 0),
    work: lines.reduce((n, v) => n + v.hand.work, 0),
  }
}

// A two-ply exercise. Seal each selected world in turn and draw the
// strongest surviving formation for this preference. A guard at any other
// world leaves the original optimum feasible. This is a preflight study,
// never a fallback chosen during a flight.
export function counterplay(board: Board, orders: Orders) {
  const before = solve(board, orders)
  const options = before.lines.map((line) => {
    const cut: Disruption = { type: 'world', id: line.world.id }
    return { cut, line, after: solve(board, orders, cut) }
  })
  options.sort(
    (a, b) =>
      a.after.lines.length - b.after.lines.length ||
      a.after.rank - b.after.rank ||
      a.after.seen - b.after.seen ||
      b.after.exposed - a.after.exposed ||
      a.line.hand.slot - b.line.hand.slot,
  )
  // The opening puzzle tests every reply, including those with more home
  // exposure than the single worst path under the current preference.
  const survives = (p: Pack) => !p.issues.length && p.lines.length === 4 && p.exposed <= 3
  const passed = options.filter((v) => survives(v.after)).length
  return {
    before,
    options,
    passed,
    solved:
      board.source === 'rehearsal' &&
      board.hands.length === 8 &&
      survives(before) &&
      passed === 4 &&
      orders.risk <= 55,
  }
}

export function rehearsal(count: 8 | 33 | 128): Board {
  const names = ['Vela', 'Opal', 'Sable', 'Cairn', 'Rime', 'Leto', 'Mira', 'Ember']
  const shores = [
    'Kite',
    'Ash',
    'Vesper',
    'Grove',
    'Cygnet',
    'Flint',
    'Tide',
    'Reed',
    'Vale',
    'Frost',
    'Gold',
    'Orbit',
    'Prism',
    'Curl',
    'Juniper',
    'Fathom',
  ]
  const hands = Array.from({ length: count }, (_, i) => {
    const name = names[i] || names[i % 8] + ' ' + (1 + Math.floor(i / 8))
    const branch = 'relay.' + (1 + Math.floor(i / 3))
    const ore = [0, 0, 3, 0, 1, 0, 0, 5][i % 8]
    const work = i % 5 === 2 ? 1 : 0
    const worlds = shores.slice(0, count === 8 ? 6 : 16).map((name, j): Quarry => {
      const ore = [10, 8, 7, 5, 4, 2, 8, 7, 7, 6, 5, 4, 4, 3, 3, 2][j]
      const shield = 25 + ((13 * j) % 42)
      // Vela has a useful second choice. Opal only sees Kite.
      const trap = i % 8 === 1 && j !== 0
      const risk =
        i % 8 === 0 && j < 2
          ? 22 + j
          : i % 8 === 1 && j === 0
            ? 29
            : i % 8 === 3 && j === 3
              ? 34
              : i % 8 === 6 && j === 5
                ? 12
                : 15 + ((i * 23 + j * 7 + i * j * 13 + 7) % 44)
      const rank =
        i % 8 === 0 && j === 0
          ? 96
          : i % 8 === 1 && j === 0
            ? 90
            : i % 8 === 0 && j === 1
              ? 85
              : Math.max(8, Math.round(67 + ore * 1.8 - risk * 0.73))
      const hold = trap
        ? 'No clear surface'
        : j === 2
          ? 'Command Ship on station'
          : i % 8 >= 2 && j < 2
            ? 'Recent encounter'
            : undefined
      return { id: 'shore.' + j, owner: 'rival.' + j, name, ore, shield, risk, rank, at: 0, hold }
    })
    const hold = i % 8 === 5 ? 'Promised a relief window' : i % 8 === 4 ? 'A visitor at home' : undefined
    return { id: 'hand.' + i, name, slot: i, branch, limit: 2, ore, work, worlds, hold, guardHold: hold }
  })
  return { source: 'rehearsal', hands, cap: count === 8 ? 5 : 12, risk: 100, minimum: 1 }
}
