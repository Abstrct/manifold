import type { Player } from './network'
import { CHAIN } from './orders/protocol'
import { condition, slotsFor, type DutyScope, type Rule } from './energy'
import { canOperateRig } from './conductor'
import { readPledges, reserveFor } from './collective'
import { currentHome } from './last-ore'
import type { Being } from './being'
import type { World } from './metabolism-model'

export const dutyPrefix = 'metabolism.'
export const atHome = (p: Player) =>
  !!p.fleetId && !p.visitor && p.fleetStatus === 'onStation' && p.fleetLocation === p.planetId

// Listen for the same holds when guiding attention and when starting a duty.
export function blocked(being: Being, w: World, rule: Rule | undefined) {
  const { m, choice } = being
  const p = w.player
  if (!p || !currentHome(m, p)) return 'I need a fresh reading of this world.'
  if (!rule)
    return !w.path?.refinery && p.ore
      ? 'I need a refinery for the ore here.'
      : 'I need usable ore and a finished rig.'
  if (choice.observeOnly) return 'I’m keeping still. Change my desire to resume work.'
  if (m.conductor.active) return 'The whole field is already on watch.'
  if (!atHome(p)) return p.visitor ? 'A visitor blocks production.' : 'I need my fleet at home.'
  if (m.duties.active >= Math.min(2, choice.plan.workers)) return 'My workers are occupied.'
  if (
    m.tasks[p.id] ||
    m.campaign.fleets[p.id]?.enabled ||
    m.campaign.fleets[p.id]?.phase === 'scouting' ||
    m.assembly.frames.some((f) => f.owner.id === p.id)
  )
    return 'This hand is already committed.'
  const owner = m.identities.find((i) => i.playerId === p.id)
  const slots = slotsFor(p, rule)
  if (
    !owner?.address ||
    slots.length !== (rule.mode === 'both' ? 2 : 1) ||
    slots.some((s) => !canOperateRig(owner, s.key))
  )
    return 'I can’t direct those rigs.'
  if (m.conductor.outstanding({ id: p.id, address: owner.address })) return 'An earlier order needs review.'
  if (!p.powerVerified) return 'I need a verified power reading.'
  if (!navigator.locks?.request) return 'I can’t hold a watch in this window.'
  const buffer = rule.reserve + (being.hands.find((hand) => hand.id === p.id)?.reserved ?? 0)
  if (rule.windows === 1 && slots.every((s) => condition(p, s.key, buffer)))
    return condition(p, slots[0].key, buffer)
  if (!p.deadline || p.deadline * 1000 <= Date.now()) return 'I’m waiting for the next window.'
  return ''
}

// Capture only this body, its work and the controller's current outcome check.
// Navigation can unmount the room while this duty is still waiting for tomorrow.
export function singleScope(
  p: Player,
  address: string,
  rule: Rule,
  workers: number,
  until: number,
  outstanding: (hand: { id: string; address: string }) => boolean,
): DutyScope {
  const { id, planetId, fleetId, deadline, windowSeconds } = p
  const rigs = slotsFor(p, rule)
  return {
    tag: dutyPrefix + id + '.' + Date.now(),
    until,
    workers,
    recoverReads: true,
    permits: (mind, body, _booking, sending, key) => {
      const fleet = mind.campaign.fleets[id]
      const owner = mind.identities.find((who) => who.playerId === id && who.address === address)
      if (
        mind.preview ||
        mind.state.chainId !== CHAIN ||
        !address ||
        !owner ||
        body.id !== id ||
        body.planetId !== planetId ||
        body.fleetId !== fleetId ||
        !deadline ||
        !body.deadline ||
        body.deadline < deadline ||
        body.deadline * 1000 > until ||
        body.windowSeconds !== windowSeconds ||
        !atHome(body) ||
        fleet?.enabled ||
        fleet?.phase === 'scouting' ||
        body.powerVerified !== true ||
        outstanding({ id, address })
      )
        return false
      const current = slotsFor(body, rule)
      if (
        rigs.length !== (rule.mode === 'both' ? 2 : 1) ||
        rigs.some(
          (rig, i) => rig.key !== current[i]?.key || rig.id !== current[i].id || !canOperateRig(owner, rig.key),
        )
      )
        return false
      if (!sending) return true
      if (!key || !rigs.some((rig) => rig.key === key)) return false
      // Read promises again just before release. Our own work already
      // occupies this hand, so an occupied hand here is expected.
      const floor = rule.reserve + reserveFor(readPledges(), id, Date.now())
      return body.capacity - body.load >= floor + (body[key].online ? 0 : 500)
    },
  }
}
