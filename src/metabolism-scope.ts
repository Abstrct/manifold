import type { Player } from './network'
import { CHAIN } from './orders/protocol'
import { slotsFor, type DutyScope, type Rule } from './energy'
import { canOperateRig } from './conductor'
import { readPledges, reserveFor } from './collective'

export const dutyPrefix = 'metabolism.'
export const atHome = (p: Player) =>
  !!p.fleetId && !p.visitor && p.fleetStatus === 'onStation' && p.fleetLocation === p.planetId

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
