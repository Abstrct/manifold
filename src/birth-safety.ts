import { reserveFor, type Pledge } from './collective'
import { headroom, needs, type Gate } from './growth'
import type { Mind } from './model'
import { CHAIN } from './orders/protocol'
import { feel } from './will'

/** The wake-only, one-rig and two-rig choices are different commitments.
 * Never cross into a lower tier between the gesture and the request. */
export const wakeTier = (watts: number) =>
  watts >= needs[2] ? needs[2] : watts >= needs[1] ? needs[1] : needs[0]

export function birthRoom(m: Mind, gate: Gate, pledges: readonly Pledge[], now = Date.now(), stored = pledges) {
  const { state, identities } = m
  const holds = new Set<string>()
  const age = now - Date.parse(state.time)
  if (
    m.preview ||
    (identities.length ? !m.own || state.chainId !== CHAIN || !(age >= -5000 && age <= 20000) : m.own)
  )
    holds.add('I need a current signal from my own hands.')

  const hands = identities.map(({ playerId: id, address, guildId }, slot) => {
    const p = state.bodies[id]
    if (
      !p ||
      p.guildId !== guildId ||
      state.bodyStatus[id] !== 'live' ||
      typeof p.substationId !== 'string' ||
      (p.substationId && !/^4-[1-9]\d{0,18}$/.test(p.substationId))
    )
      holds.add('I need every hand in reach before I grow.')
    const duty = m.duties.plans[id]
    const fleet = m.campaign.fleets[id]
    // Local promises are additional to a hand's protected margin. The
    // storage event may still be in flight when another tab makes a pledge.
    const promised = Math.max(reserveFor(pledges, id, now), reserveFor(stored, id, now))
    const floor = Math.max(
      m.conductor.options.reserve,
      m.afterTurn?.active?.reserve ?? 0,
      duty?.enabled ? duty.reserve : 0,
      fleet?.enabled ? (m.campaign.policy(id).reserveWatts ?? 0) : 0,
      promised ? 25 : 0,
    )
    let reserve = promised + floor
    if (p?.substationId === gate.id) {
      if (m.conductor.outstanding({ id, address })) holds.add('I am waiting for an earlier order on this supply.')
      if (
        p.observedAt != null &&
        p.observedAt > gate.at &&
        ((p.supplyCount != null && p.supplyCount !== gate.count) ||
          (p.supplyShare != null && p.supplyShare !== gate.share) ||
          (p.supplyLimits &&
            (p.supplyLimits.capacity !== gate.capacity ||
              p.supplyLimits.load !== gate.load ||
              p.supplyLimits.cap !== gate.cap)))
      )
        holds.add('A newer signal changed this line. I need to feel it again.')
      // A working rig is already in load. A sleeping hand with enough
      // power to work must still be able to start one rig after the split.
      // Protect a duty about to activate its other rig, too.
      const working = Math.max(needs[1], p.load + 500)
      const waiting = duty?.enabled && duty.slots?.some(({ key }) => !p[key].online && !p[key].solvedToday)
      if ((waiting || (!p.mine.online && !p.refine.online)) && p.capacity >= working) reserve += working - p.load
    }
    return feel(id, slot, p, m.tasks[id]?.name, reserve, false)
  })
  const room = headroom(gate, hands, needs[0], 0, now)
  for (const reason of room.holds) holds.add(reason)
  const margins = hands.flatMap(({ body: p, reserved }) =>
    p?.substationId === gate.id && p.personalCapacity != null
      ? [p.personalCapacity + room.next - p.load - reserved]
      : [],
  )
  const margin = margins.length === room.sharing && margins.length ? Math.min(...margins) : undefined
  return { ...room, holds: [...holds], margin: Number.isFinite(margin) ? margin : undefined }
}
