// Relief never enters a foreign queue. Only the home fleet can raise shields.
// Production waits for the *whole* queue, independently of shield status.
import { CHAIN, id, lcd, uint, type Identity } from './orders/protocol'

export interface Relief {
  from: string
  fleet: string
  ship: string
  world: string
  host: string
  front: string
  arrival: number
  expires: number
}
type World = {
  Planet: {
    id: string
    owner: string
    status: string
    locationListStart: string
    locationListLast: string
    locationListCount: string
    locationListExtra: string
  }
  planetAttributes: { blockRaiderArrived: string }
}
type Player = { Player: { id: string; planetId: string; fleetId: string; guildId: string } }
type Fleet = {
  Fleet: {
    id: string
    owner: string
    status: string
    commandStruct: string
    locationId: string
    locationListForward: string
    locationListBackward: string
  }
}
type Ship = {
  Struct: { id: string; owner: string; type: string; locationId: string; locationType: string }
  structAttributes: { isBuilt: boolean; isOnline: boolean; isDestroyed: boolean }
}
type Window = {
  category: string
  objectId: string
  planetId: string
  proofVersion: number
  status: string
  firstLegalHeight: string
  height: string
}
export type Cover = 'home' | 'away' | 'offline' | 'absent'
export type Gate = 'clear' | 'closed' | 'waiting' | 'open' | 'unknown'
export type Orbit = {
  host: string
  world: string
  front: string
  arrival: number
  count: number
  capacity: number
  cover: Cover
  gate: Gate
  remaining?: number
  height: number
  at: number
}
function found(test: unknown): asserts test {
  if (!test) throw Error('The orbit changed.')
}
function n(value: string) {
  const result = Number(uint(value))
  found(Number.isSafeInteger(result))
  return result
}
function queue(w: World, host: string, world: string) {
  const p = w.Planet,
    front = p.locationListStart,
    tail = p.locationListLast
  const count = n(p.locationListCount)
  const capacity = 1 + n(p.locationListExtra)
  found(
    p.id === world &&
      p.owner === host &&
      p.status === 'active' &&
      Number.isSafeInteger(capacity) &&
      count <= capacity,
  )
  if (!count) {
    found(front === '' && tail === '')
    return { count, capacity, front, arrival: 0 }
  }
  const arrival = n(w.planetAttributes.blockRaiderArrived)
  found(arrival > 0 && id(front, 9) && id(tail, 9) && (count === 1) === (front === tail))
  return { count, capacity, front, arrival }
}
function up(unit: Ship, ship: string, fleet: string, owner: string) {
  const s = unit.Struct,
    a = unit.structAttributes
  found(
    s.id === ship &&
      s.owner === owner &&
      s.type === '1' &&
      s.locationType === 'fleet' &&
      s.locationId === fleet &&
      [a.isBuilt, a.isOnline, a.isDestroyed].every((f) => typeof f === 'boolean'),
  )
  return a.isBuilt && a.isOnline && !a.isDestroyed
}
type Get = <T>(path: string, signal: AbortSignal) => Promise<T>
async function clock(get: Get, signal: AbortSignal) {
  const { block } = await get<{ block: { header: { height: string; time: string; chain_id: string } } }>(
    '/cosmos/base/tendermint/v1beta1/blocks/latest',
    signal,
  )
  const h = block.header,
    age = Date.now() - Date.parse(h.time)
  found(h.chain_id === CHAIN && age >= -5000 && age < 20000 && n(h.height) > 0)
  return n(h.height)
}
function timing(
  work: Window | null,
  cover: Cover,
  world: string,
  front: string,
  min: number,
  max: number,
): Pick<Orbit, 'gate' | 'remaining'> {
  if (!front) return { gate: 'clear' }
  if (
    work &&
    work.category === 'raid' &&
    work.objectId === front &&
    work.planetId === world &&
    work.proofVersion === 1 &&
    n(work.height) >= min &&
    n(work.height) <= max
  ) {
    if (work.status === 'closed' && cover === 'home') return { gate: 'closed' }
    if (cover !== 'home' && n(work.firstLegalHeight) > 0) {
      if (work.status === 'eligible' && n(work.firstLegalHeight) <= n(work.height)) return { gate: 'open' }
      if (work.status === 'waiting' && n(work.firstLegalHeight) > max)
        return { gate: 'waiting', remaining: n(work.firstLegalHeight) - max }
    }
  }
  return { gate: 'unknown' }
}
export const recent = (o: Orbit, now: number) => now >= o.at && now - o.at < 18000
export const sameVisit = (a: Pick<Orbit, 'world' | 'host' | 'front' | 'arrival'>, b: Orbit) =>
  a.host === b.host && a.world === b.world && a.front === b.front && a.arrival === b.arrival
export async function readOrbit(host: string, world: string, stop: AbortSignal, get: Get): Promise<Orbit> {
  const at = Date.now(),
    signal = AbortSignal.any([stop, AbortSignal.timeout(8800)])
  const site = '/structs/planet/' + id(world, 2)
  const [start, planet, owner] = await Promise.all([
    clock(get, signal),
    get<World>(site, signal),
    get<Player>('/structs/player/' + id(host, 1), signal),
  ])
  const here = queue(planet, host, world),
    p = owner.Player
  found(p.id === host && p.planetId === world && p.fleetId === '9-' + host.slice(2) && here.front !== p.fleetId)
  const fleet = (f: string) => get<Fleet>('/structs/fleet/' + id(f, 9), signal).then((v) => v.Fleet)
  const [guard, visitor, work] = await Promise.all([
    fleet(p.fleetId),
    here.front ? fleet(here.front) : null,
    here.front ? get<Window>('/structs/work/raid/' + here.front, signal).catch(() => null) : null,
  ])
  found(guard.id === p.fleetId && guard.owner === host)
  if (here.front)
    found(
      visitor &&
        visitor.id === here.front &&
        visitor.owner === '1-' + here.front.slice(2) &&
        visitor.locationId === world &&
        visitor.status === 'away' &&
        visitor.locationListForward === '' &&
        (here.count === 1 ? visitor.locationListBackward === '' : !!id(visitor.locationListBackward, 9)),
    )
  const ship = guard.commandStruct
  const [unit, last, height] = await Promise.all([
    ship ? get<Ship>('/structs/struct/' + id(ship, 5), signal) : null,
    get<World>(site, signal),
    clock(get, signal),
  ])
  signal.throwIfAborted()
  const checked = queue(last, host, world)
  found(
    checked.count === here.count &&
      checked.capacity === here.capacity &&
      checked.arrival === here.arrival &&
      checked.front === here.front &&
      planet.Planet.locationListLast === last.Planet.locationListLast &&
      height >= start &&
      height - start <= 3 &&
      height >= here.arrival &&
      Date.now() >= at &&
      Date.now() - at < 8900,
  )
  const home = guard.status === 'onStation' && guard.locationId === world
  found(home || (guard.status === 'away' && guard.locationId !== world && id(guard.locationId, 2)))
  const cover: Cover = !unit ? 'absent' : !up(unit, ship, p.fleetId, host) ? 'offline' : home ? 'home' : 'away'
  return { host, world, at, height, cover, ...here, ...timing(work, cover, world, here.front, start, height) }
}

// Runs before signing and again after simulation. Both roles have precisely
// one possible destination, the acting player's *current* home. A visitor must
// itself be the recorded front. A host can recall only its own absent fleet.
export async function verifyRecall(owner: Identity, target: string, guard: Relief) {
  const mine = owner.playerId
  const hosting = mine === guard.host
  found(
    target === owner.planetId &&
      target !== guard.from &&
      guard.fleet === owner.fleetId &&
      guard.fleet === '9-' + mine.slice(2) &&
      id(guard.host, 1) &&
      id(guard.front, 9) &&
      Number.isSafeInteger(guard.expires) &&
      Date.now() < guard.expires &&
      guard.expires - Date.now() <= 300000 &&
      (hosting
        ? guard.world === target && guard.front !== guard.fleet
        : guard.from === guard.world && guard.front === guard.fleet),
  )
  const [home, origin, escort, ship] = await Promise.all([
    lcd<World>('/structs/planet/' + id(target, 2)),
    lcd<World>('/structs/planet/' + id(guard.from, 2)),
    lcd<Fleet>('/structs/fleet/' + id(guard.fleet, 9)),
    lcd<Ship>('/structs/struct/' + id(guard.ship, 5)),
  ])
  const q = queue(hosting ? home : origin, guard.host, guard.world)
  const f = escort.Fleet
  found(
    home.Planet.id === target &&
      home.Planet.owner === mine &&
      home.Planet.status === 'active' &&
      origin.Planet.id === guard.from &&
      origin.Planet.status === 'active' &&
      origin.Planet.owner !== mine &&
      q.front === guard.front &&
      q.arrival === guard.arrival &&
      f.owner === mine &&
      f.id === guard.fleet &&
      f.locationId === guard.from &&
      f.status === 'away' &&
      f.commandStruct === guard.ship &&
      (hosting || f.locationListForward === '') &&
      up(ship, guard.ship, guard.fleet, mine) &&
      Date.now() < guard.expires,
  )
}
