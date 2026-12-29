import type { Being } from './being'
import { readPlayer, type Player } from './network'
import { playerId, publicGet } from './accord-sensor'
import { readOrbit, type Orbit } from './accord-orbit'
import { currentHome } from './last-ore'
import { canPatrol } from './campaign'
import { verifiedPledges, dutyFor, reserveFor } from './collective'
import { encounterCycles, raidHold, remainingCycles } from './strategy'
import { read } from './model'
import type { Side, Memory } from './predation-visit-log'
import { expect, owns, type Seat, type Visit } from './predation-visit-mark'

export function visitName(p?: Player) {
  return [p?.planetName, p?.name].find((s) => s?.trim() && !/^\d+-\d+$/.test(s.trim()))?.trim()
}

export function linked(b: Being) {
  return b.linked && b.m.own && !b.m.preview && read<string>('active', '') === 'linked' && !!b.m.identity
}
export const participants = (v: Visit, side: Side) => (side === 'host' ? v.seats.slice(0, 2) : v.seats.slice(2))
export const belongs = (b: Being, v: Visit, side: Side) =>
  linked(b) &&
  participants(v, side).every((s) =>
    owns(
      b.m.identities.find((i) => i.playerId === s.id),
      s,
    ),
  )
export function roster(b: Being) {
  return JSON.stringify(
    b.m.identities.map((i) => [i.playerId, i.guildId, i.address, i.fleetId, i.planetId, i.permissions]),
  )
}
export function matched(s: Seat, p: Player) {
  return (
    p.id === s.id &&
    p.planetId === s.world &&
    p.fleetId === s.fleet &&
    p.guildId === s.guild &&
    p.structs.some(
      (u) => u.type === 1 && u.id === s.ship && u.locationId === p.fleetId && u.built && u.online && u.hp > 0,
    )
  )
}
const pilots = (p: Player) => p.structs.filter((s) => s.type === 1 && s.locationId === p.fleetId)
const stamp = (p: Player): Seat => ({
  id: p.id,
  guild: p.guildId,
  world: p.planetId,
  fleet: p.fleetId,
  ship: pilots(p)[0]?.id,
})
function capable(p: Player, place: number) {
  const reserve = place === 4
  const ship = pilots(p)[0]
  const name = visitName(p) || p.id
  expect(
    p.powerVerified &&
      p.inventoryVerified &&
      Number.isFinite(p.capacity) &&
      p.load >= 0 &&
      p.capacity >= p.load &&
      p.capacity > 0 &&
      p.visitor === '' &&
      p.fleetStatus === 'onStation' &&
      p.fleetLocation === p.planetId &&
      p.observedAt &&
      p.observedAt <= Date.now() &&
      Date.now() - p.observedAt < 90000,
    name + ' needs a clear reading at home.',
  )
  expect(
    pilots(p).length === 1 && ship.built && ship.online && ship.hp === 6,
    name + ' needs an intact, active Command Ship.',
  )
  if (!reserve) {
    expect(p.ore === 0 && p.shield === 25, name + ' needs an empty store under 25 shield.')
    expect(
      p.mine.online === false &&
        p.refine.online === false &&
        p.structs.every((s) => s.built && s.hp > 0 && s.type !== 19),
      name + ' needs quiet machines, completed frames and no surface guns.',
    )
  }
  if (place === 2 || place === 3)
    expect(Number.isSafeInteger(p.charge) && p.charge >= 5, name + ' needs five cycles of charge.')
  return stamp(p)
}
export function ready(
  b: Being,
  v: Visit,
  side: Side,
  stage: 'first' | 'final' | 'send' = 'first',
  fresh?: Player[],
) {
  const { m } = b
  expect(belongs(b, v, side), 'I need exactly these linked hands.')
  expect(
    typeof navigator.locks?.request === 'function' &&
      !m.afterTurn?.active &&
      !m.conductor.current().active &&
      !m.conductor.active &&
      !m.campaign.war?.active &&
      !m.campaign.catching &&
      !m.sortie.activeId &&
      !Object.values(m.campaign.fleets).some((f) => f.enabled || f.phase === 'scouting'),
    'End my other watch first.',
  )
  if (side === 'guest')
    expect(
      !b.choice.observeOnly &&
        b.choice.drive !== 'Silence' &&
        !['kinship', 'sanctuary', 'wonder'].includes(b.self.purpose),
      'My purpose keeps the visiting fleets at home.',
    )
  const known = JSON.parse(localStorage.getItem('echo.bodyBearings') ?? '[]')
  const protectedHands = m.protection?.()
  const pledges = verifiedPledges()
  expect(
    Array.isArray(known) && known.every(playerId) && protectedHands && pledges,
    'I cannot verify my protections.',
  )
  const branch = new Map<string, number>()
  // A late return may reach storage before another window repaints. This
  // gate belongs to departure alone. A recall never passes through ready().
  const guarded = side === 'guest' ? m.campaign.readGuarded() : []
  for (const [i, s] of v.seats.entries()) {
    if (i < 2 !== (side === 'host')) {
      expect(
        !known.includes(s.id) &&
          !m.identities.some((w) => w.guildId === s.guild || w.playerId === s.id || w.planetId === s.world) &&
          !protectedHands.some(
            (e) =>
              (e.id.startsWith('born.') || e.label === 'World · Ally') &&
              (e.playerId === s.id || e.planetId === s.world),
          ),
        'I recognize a hand, guild or protected friend here.',
      )
      continue
    }
    const local = m.state.bodies[s.id],
      owner = m.identities.find((w) => w.playerId === s.id)!
    expect(local && currentHome(m, local) && matched(s, local), 'I lost a home reading.')
    const name = visitName(local) || s.id
    expect(
      canPatrol(owner) &&
        !m.tasks[s.id] &&
        !m.duties.current().plans[s.id]?.enabled &&
        !m.assembly.frames.some((f) => f.owner.id === s.id) &&
        ((stage === 'send' && i !== 4) || !m.conductor.outstanding({ id: s.id, address: owner.address })),
      name + ' has work to finish or a previous move to check.',
    )
    if (i !== 4) expect(!dutyFor(pledges, s.id), name + ' still has a duty.')
    const row = m.campaign.warRow(s.id)
    const stand = i === 4 || side === 'host'
    expect(
      !row.reserveHold && (stand || !row.hold),
      name + ' · ' + (row.reserveHold || row.hold || 'Unavailable'),
    )
    const policy = m.campaign.policy(s.id)
    const floor = Math.max(25, b.choice.plan.reserve, policy.reserveWatts ?? 0) + reserveFor(pledges, s.id)
    for (const p of fresh ? [local, fresh[i]] : [local]) {
      capable(p, i)
      expect(
        matched(s, p) && p.substationId === local.substationId && p.capacity - p.load >= floor,
        name + ' needs its power reserve.',
      )
      if (!stand)
        expect(!raidHold(p, policy, { watts: reserveFor(pledges, s.id) }), name + ' must hold its fleet.')
    }
    if (stand) continue
    expect(!['guard', 'explore'].includes(b.self.roles[s.id] ?? ''), name + ' has a quieter calling.')
    expect(policy.risk > 0 && (b.choice.plan.risk ?? 0) > 0, 'My risk limit keeps this hand at home.')
    const cap = m.campaign.safeguards.limit
    if (cap !== null) {
      expect(local.substationId, 'I cannot verify my supply branch.')
      const n = (branch.get(local.substationId) ?? 0) + 1
      branch.set(local.substationId, n)
      expect(
        m.campaign.belief(local.substationId, cap).available >= n,
        'My supply branch cannot spare both fleets.',
      )
    }
    const target = v.seats[i - 2]
    expect(
      !m.campaign.records.some(
        (f) => f.destination === target.world && (f.disposition === 'unknown' || f.disposition === 'departed'),
      ),
      'An earlier visit still needs a report.',
    )
    expect(
      !m.campaign.lessons.some(
        (r) =>
          m.state.height - r.height < encounterCycles &&
          (r.target.planetId === target.world || r.target.ownerId === target.id),
      ) &&
        !guarded.some(
          (r) =>
            (r.world === target.world || r.rival === target.id) &&
            remainingCycles(
              Math.min(local.height, m.state.height, fresh?.[i]?.height ?? local.height),
              r.height,
            ) > 0,
        ),
      'Our last encounter is still too close.',
    )
  }
}

export async function readFive(ids: readonly string[], signal: AbortSignal) {
  expect(ids.length === 5 && ids.every(playerId) && new Set(ids).size === 5, 'I need five distinct hand numbers.')
  const at = Date.now()
  const players: Player[] = []
  // A player read fans out to several resources. Bound simultaneous reads.
  let next = 0
  async function worker() {
    while (next < ids.length) {
      signal.throwIfAborted()
      const i = next++
      const p = await readPlayer(ids[i], { requireKnownOre: true })
      expect(p.id === ids[i] && p.observedAt && p.observedAt >= at)
      capable(p, i)
      players[i] = p
    }
  }
  await Promise.all([worker(), worker()])
  signal.throwIfAborted()
  expect(Date.now() >= at && Date.now() - at < 16500, 'Our positions faded. Check the five again.')
  return { seats: players.map(stamp), players, at }
}

export async function verifyFive(v: Visit, signal: AbortSignal) {
  const fresh = await readFive(
    v.seats.map((s) => s.id),
    signal,
  )
  expect(
    v.seats.every((s, i) => matched(s, fresh.players[i])),
    'A hand, home, fleet or guard changed.',
  )
  return fresh
}

type Remote = {
  Fleet?: { id: string; status: string; owner: string; locationId: string; commandStruct: string }
  Player?: { id: string; fleetId: string; guildId: string; planetId: string }
  gridAttributes?: { ore: unknown }
  planetAttributes?: { planetaryShield: unknown }
}
export type Sight = { orbit: Orbit; safe: boolean; home: boolean; here: boolean }
// Read each queue twice with Accord's world, cover, freshness and arrival
// checks. A guest must be first at this exact visit to use a recall.
export async function watchLine(v: Visit, i: number, signal: AbortSignal): Promise<Sight> {
  const host = v.seats[i],
    guest = v.seats[i + 2]
  let safe = true,
    member = false,
    seen = false
  const get = async <T>(path: string, sig: AbortSignal) => {
    const value = await publicGet<T>(path, sig)
    const r = value as Remote
    if (path === '/structs/player/' + host.id) {
      member = r.Player?.guildId === host.guild && r.Player.fleetId === host.fleet
      safe = safe && [0, '0'].includes(r.gridAttributes?.ore as string)
    }
    if (path === '/structs/planet/' + host.world)
      safe = safe && [25, '25'].includes(r.planetAttributes?.planetaryShield as string)
    if (path === '/structs/fleet/' + host.fleet) seen = r.Fleet?.commandStruct === host.ship
    return value
  }
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(9500)])
  const o = await readOrbit(host.id, host.world, bounded, get)
  const f = (await publicGet<Remote>('/structs/fleet/' + guest.fleet, bounded)).Fleet
  expect(
    f && f.id === guest.fleet && f.owner === guest.id && f.commandStruct === guest.ship,
    'I lost the visiting ship.',
  )
  return {
    orbit: o,
    safe:
      safe &&
      member &&
      seen &&
      o.cover === 'home' &&
      (o.count === 0 || (o.count === 1 && o.front === guest.fleet && o.gate === 'closed')),
    home: f.status === 'onStation' && f.locationId === guest.world && o.front !== guest.fleet,
    here: f.status === 'away' && f.locationId === host.world && o.front === guest.fleet,
  }
}

export function returning(b: Being, memory: Memory, i: number, reading: Sight) {
  const { m } = b
  const s = memory.visit.seats[i + 2],
    host = memory.visit.seats[i]
  const p = m.state.bodies[s.id],
    owner = m.identities.find((w) => w.playerId === s.id)
  const o = reading.orbit
  return (
    memory.side === 'guest' &&
    linked(b) &&
    owns(owner, s) &&
    owner &&
    canPatrol(owner) &&
    !m.tasks[s.id] &&
    !m.campaign.fleets[s.id]?.enabled &&
    m.sortie.activeId !== s.id &&
    !!p &&
    p.powerVerified &&
    p.capacity >= p.load &&
    p.load >= 0 &&
    currentHome(m, p) &&
    matched(s, p) &&
    p.fleetStatus === 'away' &&
    p.fleetLocation === host.world &&
    reading.here &&
    o.host === host.id &&
    o.world === host.world &&
    o.front === s.fleet &&
    o.arrival > 0 &&
    o.arrival === memory.tracks[i].arrival &&
    o.at <= Date.now() &&
    Date.now() - o.at < 18000
  )
}
