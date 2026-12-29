import type { Planet, Player, Struct } from './network'
import { surveyDeparture } from './network'
import { read, type Mind, type Overlay } from './model'
import { CHAIN } from './orders/protocol'
import { checkPermission } from './orders/messages'
import { active, verifiedPledges } from './collective'
import { currentHome, readVow } from './last-ore'
import { slotFor } from './perception'
import { landscape, rememberPlace, type Passage } from './migration-places'

const unclear = 'I need a clear reading of this home.'
const different = 'This is no longer the place I chose.'
const address = (m: Mind, id: string) => m.identities.find((i) => i.playerId === id)
const pads = (units: Struct[]) =>
  units
    .map((u) => [u.id, u.type, u.locationId, u.slot, u.ambit, u.built, u.online, u.hp, u.draw].join('|'))
    .sort()
export const departure = (planet: string) => 'Leaving home · ' + planet

type Scope = {
  owner: string
  guild: string
  address: string
  planet: string
  fleet: string
  created: number
  height: number
  generation: number
  fingerprint: string
}
type Link = { text: string; panel?: Overlay }
type Review = { hold: string; link?: Link; scope?: Scope }
const blocked = (hold: string, text = 'Read again', panel?: Overlay): Review => ({ hold, link: { text, panel } })
const fleet = (why: string) => blocked(why, 'Feel this hand', 'body')
const work = (why: string) => blocked(why, 'Follow production', 'energy')
const synchronized = (p: Player) =>
  JSON.stringify([
    p.planetName,
    p.sector,
    p.substationId,
    p.ore,
    p.alpha,
    p.mine.progress,
    p.refine.progress,
    pads(p.structs),
  ])

// Stronger than the normal first landing. There is no automatic migration.
// A missing reading cannot stand in for a depleted seam or an idle machine.
function condition(p: Player) {
  if (!p.powerVerified || !p.inventoryVerified || !landscape(p)) return blocked(unclear)
  if (p.planetOre !== 0) return blocked('There is still ore under this sky.')
  if (p.visitor !== '') return fleet('I can feel another fleet in orbit.')
  if (p.fleetStatus !== 'onStation' || p.fleetLocation !== p.planetId) return fleet('My fleet must be home.')
  if (p.load > p.capacity || p.load < 0 || p.capacity < 0) return work('My grid needs to settle first.')
  if (p.structs.some((u) => !u.built || !(u.hp > 0) || ![p.planetId, p.fleetId].includes(u.locationId)))
    return fleet('I have unfinished or uncertain machinery.')
  if (
    p.mine.online !== false ||
    p.refine.online !== false ||
    p.structs.some((u) => (u.type === 14 || u.type === 15) && u.online)
  )
    return work('A booked rig still holds this ground. Finish its step or let it rest.')
  if (p.refine.progress > 0 && p.ore > 0 && p.structs.some((u) => u.type === 15))
    return work('There is ore in the fire. I will finish refining it before I go.')
  // A generator dies with the planet. Price the surviving load using only
  // observed outside supply when production here could be holding it up.
  if (p.structs.some((u) => [20, 21, 22].includes(u.type))) {
    const released = p.structs.filter((u) => u.locationId === p.planetId).reduce((sum, u) => sum + u.draw, 0)
    if (!(Number.isFinite(p.supplyShare) && p.supplyShare! >= Math.max(0, p.load - released)))
      return work('I need outside power for my fleet before I lose these generators.')
  }
}

export function reviewHome(
  m: Mind,
  id: string,
  world: Planet,
  now = Date.now(),
  expected?: Scope,
  sending = false,
): Review {
  const p = m.state.bodies[id],
    i = address(m, id)
  if (
    !m.own ||
    m.preview ||
    !i?.address ||
    !p ||
    p.id !== id ||
    i.guildId !== p.guildId ||
    read<string>('active', '') !== 'linked' ||
    m.state.chainId !== CHAIN ||
    (!sending &&
      (m.identity?.playerId !== id ||
        m.identity.address !== i.address ||
        m.state.player.id !== id ||
        (m.distributed && m.scoped !== id)))
  )
    return { hold: 'I can only leave my own home.' }
  if (
    world.id !== p.planetId ||
    world.owner !== id ||
    world.status !== 'active' ||
    world.ore !== 0 ||
    world.visitor !== '' ||
    !/^2-[1-9]\d{0,18}$/.test(p.planetId) ||
    !/^9-[1-9]\d{0,18}$/.test(p.fleetId)
  )
    return blocked(different)
  if (
    !currentHome(m, p, now) ||
    !Number.isSafeInteger(m.state.height) ||
    m.state.height <= 0 ||
    !p.observedAt ||
    (p.productionHeight ?? p.height) > p.height ||
    world.name !== p.planetName ||
    world.sector !== p.sector ||
    JSON.stringify(pads(world.structs)) !==
      JSON.stringify(pads(p.structs.filter((u) => u.locationId === p.planetId)))
  )
    return blocked(unclear)
  try {
    checkPermission(i, { kind: 'explore' })
  } catch {
    return { hold: 'I cannot move this hand.' }
  }
  const issue = condition(p)
  if (issue) return issue
  const nowDoing = m.tasks[id]
  if (
    nowDoing &&
    !(
      sending &&
      nowDoing.owner.id === id &&
      nowDoing.owner.planetId === p.planetId &&
      nowDoing.name === departure(p.planetId)
    )
  )
    return fleet('This hand is still working.')
  const watch = m.conductor.current(),
    patrol = m.campaign.fleets[id]
  if (m.afterTurn.active)
    return blocked('A gentle watch is still using my hands.', 'Follow my watch', 'metabolism')
  if (watch.active && m.conductor.rows.some((r) => r.id === id))
    return blocked(
      'This hand is part of a watch.',
      'Follow my watch',
      m.conductor.dreaming ? 'dream' : m.conductor.instinct ? 'autonomy' : 'chorus',
    )
  if (m.sortie.activeId === id || patrol?.enabled || patrol?.phase === 'scouting')
    return blocked('My fleet has a purpose here.', 'Follow my fleet', 'predation')
  if (m.duties.current().plans[id]?.enabled) return work('I still have a duty here.')
  if (m.assembly.frames.some((f) => f.owner.id === id)) return fleet('A frame is still joining this hand.')
  const pledges = verifiedPledges()
  if (!pledges || pledges.some((v) => v.playerId === id && !v.rehearsal && active(v, now)))
    return blocked('I need to settle my promises first.', 'Check commitments', 'collective')
  if (readVow(p) !== null)
    return blocked('I need to revisit my promise to this world.', 'The last ore', 'last-ore')
  if (m.conductor.outstanding({ id, address: i.address }))
    return blocked('An earlier order still needs an answer.', 'Trace the order', 'chronicle')
  const recent = m.memories.find((e) => e.playerId === id && e.label.startsWith('Order · '))
  // A late receipt in Chronicle can supersede an earlier uncertainty.
  // It still takes a full body reading after that answer to move again.
  const answer = m.chronicle.records.find(
    (e) => e.playerId === id && (e.label === 'Order reached its destination' || e.label === 'Order interrupted'),
  )
  if (
    (recent?.label === 'Order · Awaiting signal' &&
      !(answer && Date.parse(answer.time) > Date.parse(recent.time) && p.observedAt > Date.parse(answer.time))) ||
    (recent?.label === 'Order · Complete' &&
      (p.observedAt <= Date.parse(recent.time) || recent.detail === departure(p.planetId)))
  )
    return blocked('I am waiting for a change in this hand.')
  const scope = {
    owner: id,
    guild: i.guildId,
    address: i.address,
    planet: p.planetId,
    fleet: p.fleetId,
    created: now,
    height: m.state.height,
    generation: watch.generation,
    fingerprint: synchronized(p),
  }
  if (
    expected &&
    (expected.owner !== id ||
      expected.address !== scope.address ||
      expected.guild !== scope.guild ||
      expected.planet !== scope.planet ||
      expected.fleet !== scope.fleet ||
      expected.height > scope.height ||
      expected.generation !== scope.generation ||
      expected.fingerprint !== scope.fingerprint ||
      now < expected.created ||
      now - expected.created > 45000)
  )
    return blocked(different)
  return { hold: '', scope }
}

export type Transit = 'reading' | 'leaving' | 'confirmed' | 'uncertain' | 'held'
export type Crossing = { step: Transit; line: string; memory?: Passage }

// The first survey runs after the gesture. The second runs inside the
// ordinary dispatch lock, after the cost check, with the same local owner
// and origin. Nothing in the place archive can construct this instruction.
export async function leaveHome(
  latest: () => Mind | null,
  world: Planet,
  origin: Scope,
  report: (crossing: Crossing) => void,
) {
  const id = origin.owner
  const veto = (line = unclear) => report({ step: 'held', line })
  const check = (m: Mind | null, sending: boolean) => {
    if (!m || document.hidden) return 'I let go.'
    return reviewHome(m, id, world, Date.now(), origin, sending).hold
  }
  const look = async () => {
    const p = await surveyDeparture(id, {
      planetId: origin.planet,
      fleetId: origin.fleet,
      guildId: origin.guild,
      chainId: CHAIN,
    })
    const now = Date.now()
    if (
      p.id !== id ||
      p.guildId !== origin.guild ||
      p.fleetId !== origin.fleet ||
      p.planetId !== origin.planet ||
      !(p.height >= origin.height) ||
      !p.observedAt ||
      p.observedAt > now ||
      now - p.observedAt > 14000 ||
      p.observedAt < origin.created ||
      condition(p) ||
      synchronized(p) !== origin.fingerprint
    )
      throw Error(unclear)
    return p
  }
  const first = check(latest(), false)
  if (first) return veto(first)
  report({ step: 'reading', line: 'I sweep the wells, the hulls, the empty ground.' })
  let reading: Player
  try {
    reading = await look()
  } catch {
    return veto('The last survey was unclear. I stayed.')
  }
  const m = latest(),
    changed = check(m, false)
  if (!m || changed) return veto(changed || unclear)
  let repeated = false,
    reached = false,
    vetoed = false,
    saved = false,
    memory: Passage | undefined
  const slot = slotFor(m, id)
  async function survey() {
    if (repeated || check(latest(), true)) return false
    repeated = true
    try {
      const final = await look()
      const from = landscape(final)
      if (!from || check(latest(), true) || final.height < reading.height) return false
      memory = { owner: id, guild: origin.guild, slot, from }
      saved = rememberPlace(memory)
      reached = true
      return true
    } catch {
      return false
    }
  }
  report({ step: 'leaving', line: 'I listen for the last answer from my old sky.' })
  m.issue(
    {
      kind: 'explore',
      origin: { playerId: id, planetId: origin.planet, fleetId: origin.fleet, guildId: origin.guild, survey },
    },
    departure(origin.planet),
    id,
    (status) => {
      if (status === 'busy' || (status === 'rejected' && (!reached || vetoed)))
        return veto('I held this crossing. Read my home again.')
      const confirmed = status === 'confirmed'
      report({
        step: confirmed ? 'confirmed' : 'uncertain',
        memory,
        line:
          (confirmed
            ? 'My fleet has left. I am listening for its new sky.'
            : 'I cannot tell where I am yet. I will listen without repeating the order.') +
          (saved ? '' : ' I could not keep this view after closing.'),
      })
      m.refresh(id)
    },
    (current) => {
      if (check(latest() ? current : null, true)) vetoed = true
      return !vetoed
    },
  )
}
