import type { Mind } from './model'
import { followUnresolved, submitOrderFor } from './orders'
import { continuing, expires, type Call } from './accord-call'
import { ready, occupied } from './accord-sensor'
import { recent, sameVisit, type Orbit } from './accord-orbit'

// The only movement available from relief is the selected hand's own
// withdrawal. An unrelated observer never sends a replacement visitor.
export function withdrawal(m: Mind, id: string, c: Call, o: Orbit, now: number) {
  const p = ready(m, id, now)
  const identity = m.identities.find((v) => v.playerId === id)
  if (
    !p ||
    !identity ||
    !continuing(c, now) ||
    !recent(o, now) ||
    !sameVisit(c, o) ||
    o.height < c.height ||
    m.identities.some((v) => v.playerId === (id === c.host ? c.helper : c.host)) ||
    occupied(m, id) ||
    p.fleetId !== identity.fleetId ||
    p.planetId !== identity.planetId ||
    p.fleetStatus !== 'away' ||
    p.fleetLocation === p.planetId ||
    !/^2-[1-9]\d{0,18}$/.test(p.fleetLocation) ||
    p.capacity < p.load
  )
    return
  if (
    id === c.host
      ? c.world !== p.planetId || o.cover !== 'away' || p.visitor !== c.front
      : id !== c.helper || c.front !== p.fleetId || p.fleetLocation !== c.world
  )
    return
  const ships = p.structs.filter((s) => s.type === 1 && s.locationId === p.fleetId)
  const ship = ships[0]
  if (ships.length !== 1 || !ship.built || !ship.online || !(ship.hp > 0)) return
  return {
    kind: 'move' as const,
    planetId: p.planetId,
    relief: Object.freeze({
      from: p.fleetLocation,
      fleet: p.fleetId,
      ship: ship.id,
      world: c.world,
      host: c.host,
      front: c.front,
      arrival: c.arrival,
      expires: expires(c),
    }),
  }
}

export async function returnHome(
  mind: () => Mind,
  id: string,
  c: Call,
  o: Orbit,
  signal: AbortSignal,
  watching: () => boolean,
) {
  const order = withdrawal(mind(), id, c, o, Date.now())
  if (!order) throw Error('No return home.')
  const deadline = Date.now() + 17000
  const active = AbortSignal.any([signal, AbortSignal.timeout(17000)])
  const current = () => {
    if (active.aborted || Date.now() >= deadline || document.hidden || !watching()) return false
    const next = withdrawal(mind(), id, c, o, Date.now())
    return (
      !!next &&
      next.planetId === order.planetId &&
      next.relief.from === order.relief.from &&
      next.relief.fleet === order.relief.fleet &&
      next.relief.ship === order.relief.ship
    )
  }
  return navigator.locks.request('echo.duty.' + id, { ifAvailable: true }, (duty) => {
    if (!duty || !current()) throw Error('Occupied hand.')
    return navigator.locks.request('echo.fleet.' + order.relief.fleet, { ifAvailable: true }, async (fleet) => {
      if (!fleet || !current() || (await followUnresolved(id)) || !current()) throw Error('Occupied fleet.')
      return submitOrderFor(id, order, { signal: active, stillAuthorized: current })
    })
  })
}
