import type { Report } from './battle'
import { readPlayer, scoutPlanet, type Player, type NetworkEvent, type Planet } from './network'
import { type Identity, type Order, submitOrderFor, followUnresolved } from './orders'
import { lcd, delay } from './orders/protocol'
import { inspectRaid, type RaidTarget } from './strategy'
import { readPledges, reserveFor, dutyFor } from './collective'
import type { DuelPact } from './duel'

export type Sortie = {
  actor: Player
  planet: string
  linked: Identity[]
  memories: NetworkEvent[]
  signal: AbortSignal
  // Bind a selected Hunt sighting to that rival, even if the world changes hands.
  sight?: { owner: string; guild: string; minimum: number; reserve: number }
  duel?: DuelPact
  observe?: (step: Report) => void
  notify: (label: string, detail: string, height: number) => void
}
type Position = { home: Player; rival: Player; world: Planet; observedAt: number }
const ship = (p: Player) => p.structs.find((s) => s.locationId === p.fleetId && s.type === 1)
const escort = (p: Player) =>
  p.structs.find(
    (s) => s.locationId === p.fleetId && s.type === 8 && s.ambit === 'land' && s.built && s.online && s.hp === 3,
  )
const onStation = (p: Player) => p.fleetStatus === 'onStation' && p.fleetLocation === p.planetId
const sameFleet = (s: Sortie, p: Player) =>
  p.id === s.actor.id &&
  p.guildId === s.actor.guildId &&
  p.fleetId === s.actor.fleetId &&
  !!p.planetId &&
  p.planetId === s.actor.planetId &&
  s.linked.some((i) => i.playerId === p.id && i.guildId === p.guildId)

// A different instruction from a standing patrol. One world, one guard,
// no building damage and no second visit. A missing observation is a hold.
export function checkLine(
  s: Sortie,
  pos: Position,
  away: boolean,
  lock?: { id: string; guild: string; flag: string; fleet: string },
) {
  const { home: p, rival: e, world: w } = pos
  const guard = ship(e)
  const d = s.duel
  if (
    d &&
    (!d.current() ||
      s.sight ||
      d.host !== e.id ||
      d.guest !== p.id ||
      d.guild !== e.guildId ||
      d.world !== w.id ||
      d.fleet !== e.fleetId ||
      (guard && guard.id !== d.ship) ||
      e.ore !== 0 ||
      e.mine.online !== false ||
      e.refine.online !== false ||
      e.structs.some((u) => u !== guard) ||
      w.structs.length > 0)
  )
    return 'The terms of the duel changed.'
  if (
    s.sight &&
    (e.id !== s.sight.owner ||
      e.guildId !== s.sight.guild ||
      !Number.isSafeInteger(s.sight.minimum) ||
      s.sight.minimum < 1 ||
      e.ore < s.sight.minimum ||
      !Number.isSafeInteger(s.sight.reserve) ||
      s.sight.reserve < 0)
  )
    return 'The sighting changed.'
  if (
    !sameFleet(s, p) ||
    !p.powerVerified ||
    !Number.isFinite(p.capacity - p.load) ||
    !(p.capacity - p.load >= 25) ||
    p.ore !== 0 ||
    p.visitor !== '' ||
    p.mine.online !== false ||
    p.refine.online !== false
  )
    return 'I must protect my home.'
  if (
    !escort(p) ||
    escort(p)?.id !== escort(s.actor)?.id ||
    !ship(p)?.built ||
    !ship(p)?.online ||
    ship(p)?.id !== ship(s.actor)?.id ||
    ship(p)?.hp !== 6
  )
    return 'I need an intact command ship and land artillery.'
  if (
    w.id !== s.planet ||
    w.owner !== e.id ||
    w.status !== 'active' ||
    w.id !== e.planetId ||
    w.shield !== 25 ||
    !Number.isSafeInteger(e.ore) ||
    (!d && e.ore < 1) ||
    !onStation(e)
  )
    return 'The opening changed.'
  if (
    !e.guildId ||
    e.id === p.id ||
    s.linked.some((i) => i.playerId === e.id || i.guildId === e.guildId || i.planetId === w.id) ||
    s.memories.some(
      (m) =>
        (m.label === 'World · Ally' || m.id.startsWith('born.')) && (m.planetId === w.id || m.playerId === e.id),
    )
  )
    return 'A friendly signal.'
  if (
    lock &&
    (e.id !== lock.id ||
      e.guildId !== lock.guild ||
      e.fleetId !== lock.fleet ||
      (guard && guard.id !== lock.flag))
  )
    return 'The defender changed.'
  if (
    away
      ? p.fleetStatus !== 'away' || p.fleetLocation !== w.id || w.visitor !== p.fleetId
      : !onStation(p) || w.visitor !== ''
  )
    return 'The approach is occupied.'
  if (e.visitor && e.visitor !== w.visitor) return 'The approach is occupied.'
  if (
    e.structs.some((u) => u.locationId === e.fleetId && u !== guard) ||
    w.structs.some((u) => u.type === 19) ||
    e.structs.some((u) => u.type === 19)
  )
    return 'I detect additional defenses.'
  if (!away && (!guard?.online || !guard.built || guard.hp !== 6)) return 'No lone guard to challenge.'
  if (guard && (guard.ambit !== 'land' || !guard.online || !guard.built || !(guard.hp > 0 && guard.hp <= 6)))
    return 'The firing line changed.'
  return ''
}
export class SortieHold extends Error {}
const hold = (message: string): never => {
  throw new SortieHold(message)
}
async function reserve(name: string, fn: () => Promise<void>) {
  return navigator.locks.request(name, { ifAvailable: true }, async (lock) => {
    if (!lock) return hold('Another order has priority.')
    await fn()
  })
}
export async function sortie(s: Sortie) {
  const { actor, planet, notify } = s
  if (!/^2-[1-9]\d{0,18}$/.test(planet) || planet === actor.planetId || !actor.fleetId)
    hold('Choose a rival world.')
  const signal = AbortSignal.any([s.signal, AbortSignal.timeout(10 * 60000)])
  const start = Date.now()
  const id = actor.id
  let confirmedAt = 0
  const sense = async (): Promise<Position> => {
    signal.throwIfAborted()
    const began = Date.now()
    const [home, world] = await Promise.all([readPlayer(id), scoutPlanet(planet)])
    const rival = await readPlayer(world.owner)
    signal.throwIfAborted()
    if (
      Date.now() - began > 12000 ||
      Math.abs(home.height - rival.height) > 5 ||
      !Number.isSafeInteger(home.height) ||
      !Number.isSafeInteger(rival.height) ||
      home.height < Math.max(1, confirmedAt) ||
      rival.height < 1
    )
      hold('I need a fresh reading.')
    return { home, rival, world, observedAt: began }
  }
  let uncertain = false
  const order = async (cmd: Order, what: string, permitted?: () => boolean) => {
    signal.throwIfAborted()
    // If the sender throws after dispatch we cannot tell whether the fleet
    // acted. An explicit refusal is the only failure safe to follow by recall.
    uncertain = true
    const receipt = await submitOrderFor(id, cmd, { signal, stillAuthorized: permitted })
    if (
      receipt.status !== 'confirmed' ||
      !receipt.height ||
      !Number.isSafeInteger(receipt.height) ||
      receipt.height < Math.max(1, confirmedAt)
    ) {
      uncertain = receipt.status !== 'rejected'
      return hold(uncertain ? 'Outcome unknown. Check the fleet.' : 'Order refused.')
    }
    uncertain = false
    confirmedAt = receipt.height
    notify('Sortie', what, receipt.height)
    return receipt.height
  }
  const reserveLost = (p: Player) => {
    const pledges = readPledges()
    return (
      dutyFor(pledges, id) || p.capacity - p.load < Math.max(25, s.sight?.reserve ?? 0) + reserveFor(pledges, id)
    )
  }
  async function run() {
    signal.throwIfAborted()
    if (await followUnresolved(id)) hold('Review the previous order.')
    const initial = await sense()
    const reason = checkLine(s, initial, false)
    if (reason) hold(reason)
    const { home, rival, world } = initial,
      flag = ship(rival)!,
      artillery = escort(home)!
    if (reserveLost(home)) hold('I cannot keep the promised reserve.')
    const lock = { id: rival.id, guild: rival.guildId, flag: flag.id, fleet: rival.fleetId }
    const authorized = (pos: Position, away: boolean) => () =>
      !signal.aborted &&
      Date.now() >= pos.observedAt &&
      Date.now() - start < 8 * 60000 &&
      !checkLine(s, pos, away, lock) &&
      !reserveLost(pos.home)
    const checkApproach = (pos: Position) => {
      signal.throwIfAborted()
      if (Date.now() - pos.observedAt > 12000 || Date.now() - start >= 8 * 60000) hold('I need a fresh reading.')
      const stop = checkLine(s, pos, true, lock)
      if (stop || reserveLost(pos.home)) hold(stop || 'A promise needs me at home.')
    }
    const target: RaidTarget = {
      planetId: planet,
      ownerId: rival.id,
      guildId: rival.guildId,
      name: world.name,
      shield: world.shield,
      ore: rival.ore,
      away: false,
      cannons: 0,
      escorts: 0,
      guarded: true,
      risk: 0,
      score: 0,
      reason: 'Single guard',
    }
    s.observe?.({ phase: 'sight', amount: flag.hp })
    const depart = await order(
      { kind: 'move', planetId: planet },
      'Moving to ' + planet + ' · ' + rival.ore + ' ore sighted.',
      authorized(initial, false),
    )
    s.observe?.({ phase: 'depart' })
    let lastHull = flag.hp,
      arrived = false
    let volleys = 0,
      expected = flag.hp,
      finished = false
    try {
      while (Date.now() - start < 8 * 60000) {
        await delay(2400)
        const pos = await sense()
        const { home: p, rival: e } = pos
        if (sameFleet(s, p) && onStation(p)) {
          finished = true
          break
        }
        checkApproach(pos)
        const guard = ship(e)
        if (guard) {
          if (guard.hp !== expected || volleys >= 3) hold('The guard survived beyond my limit.')
          if (!arrived) {
            arrived = true
            s.observe?.({ phase: 'arrive', amount: guard.hp })
          }
          if (guard.hp !== lastHull) {
            lastHull = guard.hp
            s.observe?.({ phase: 'hull', amount: guard.hp })
          }
          if (!Number.isSafeInteger(p.charge) || p.charge < 0) hold('I cannot verify the artillery charge.')
          if (p.charge < 5) {
            notify('Waiting', 'Recharging the artillery.', p.height)
            continue
          }
          const { Fleet: f } = await lcd<{
            Fleet: { id: string; owner: string; locationId: string; locationListForward: string; status: string }
          }>('/structs/fleet/' + p.fleetId)
          if (
            f.owner !== id ||
            f.id !== p.fleetId ||
            f.locationId !== planet ||
            f.locationListForward !== '' ||
            f.status !== 'away'
          )
            hold('My firing line is obstructed.')
          // An ally mark or a guild commitment can change while the last
          // observation is in flight. Recheck both at the order boundary.
          checkApproach(pos)
          await order(
            { kind: 'attack', structId: artillery.id, targetId: flag.id, weapon: 'primary' },
            'Artillery volley ' + ++volleys + ' of 3.',
            authorized(pos, true),
          )
          s.observe?.({ phase: 'fire', amount: volleys })
          expected -= 2
          continue
        }
        if (expected !== 0) hold('I lost the guard before the expected opening.')
        if (lastHull !== 0) {
          s.observe?.({ phase: 'absent' })
          lastHull = 0
        }
        const status = await inspectRaid(p, target, depart, undefined, s.duel)
        if (status.action === 'wait') {
          const cycles = status.reason.match(/^Opening in (\d+) cycles?\./)
          if (cycles) s.observe?.({ phase: 'opening', amount: Number(cycles[1]) })
          notify('Waiting', status.reason, p.height)
          await delay(3300)
          continue
        }
        if (status.action !== 'finish') hold('The opening closed.')
        const w = await lcd<{ status: string; work: string; planetId: string; objectId: string }>(
          '/structs/work/raid/' + p.fleetId,
        )
        if (w.planetId !== planet || w.objectId !== p.fleetId || w.status !== 'eligible' || !/^\d+$/.test(w.work))
          hold('The position changed.')
        if (Number(w.work) > 2000000) {
          notify('Waiting', 'The shield is thinning.', p.height)
          continue
        }
        checkApproach(pos)
        await order(
          { kind: 'completeRaid', planetId: planet },
          'Returning from ' + planet + '.',
          authorized(pos, true),
        )
        s.observe?.({ phase: 'return' })
        finished = true
        break
      }
    } finally {
      if (!finished && !uncertain && !signal.aborted) {
        const current = await readPlayer(id)
        if (
          current.fleetStatus === 'away' &&
          sameFleet(s, current) &&
          current.powerVerified &&
          current.capacity >= current.load &&
          ship(current)?.online &&
          current.fleetLocation === planet
        )
          await order({ kind: 'move', planetId: home.planetId }, 'Recalled to ' + home.planetName + '.')
      }
    }
    for (let i = 0; i < 7; i++) {
      signal.throwIfAborted()
      await delay(2500)
      const current = await readPlayer(id)
      if (!sameFleet(s, current)) hold('I lost the returning fleet.')
      if (!onStation(current)) continue
      const result = await inspectRaid(current, target, depart, undefined, s.duel)
      if (
        !result.height ||
        !Number.isSafeInteger(result.height) ||
        result.height <= depart ||
        result.height < confirmedAt
      )
        continue
      if (result.action === 'won' && (!Number.isSafeInteger(result.ore) || result.ore < 0)) continue
      if (result.action === 'won' || result.action === 'lost' || result.action === 'withdrew') {
        s.observe?.(
          result.action === 'won'
            ? { phase: 'home', amount: result.ore }
            : { phase: result.action === 'lost' ? 'broken' : 'recall' },
        )
        notify(
          s.duel ? 'Duel returned' : result.action === 'won' ? 'Raid won' : 'Sortie ended',
          s.duel && result.action === 'won' && result.ore === 0
            ? 'I came home from the duel. The store was empty.'
            : result.reason,
          result.height,
        )
        return
      }
    }
    hold('Result unknown. Check the return.')
  }
  await reserve('echo.fleet.' + actor.fleetId, () =>
    reserve('echo.world.' + planet, () => reserve('echo.duty.' + id, run)),
  )
}
