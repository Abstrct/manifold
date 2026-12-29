import type { Player } from './network'

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export function overhang(active: boolean, until: number | undefined, now = Date.now()) {
  if (active && until && Number.isFinite(until) && until > now && until < now + 24 * 3600000)
    return 'My work watch runs until ' + clock(until) + '. Listening does not extend it.'
  return 'Listening leaves existing duties on their own clocks.'
}

// The conductor is the only judge of a turn. These are negative hints
// about the one-hand case, without speculative payouts or a second queue.
export function firstSleep(p: Player | undefined, wake: number, now = Date.now()) {
  if (!p || !p.observedAt || p.observedAt > now + 5000 || p.observedAt < now - 105000) return
  if (!p.planetId) return 'I still need a world. Come back to my hand to find ground.'
  if (
    !p.powerVerified ||
    p.visitor ||
    p.fleetStatus !== 'onStation' ||
    p.fleetLocation !== p.planetId ||
    !p.deadline ||
    !Number.isSafeInteger(p.deadline) ||
    p.deadline * 1000 <= now
  )
    return
  const at = p.deadline * 1000
  const rigs = p.structs.filter(
    (s) => s.locationId === p.planetId && s.hp > 0 && (s.type === 14 || s.type === 15),
  )
  if (p.structs.some((s) => !s.built && s.hp > 0)) return
  if (!rigs.length) return 'I have no rig here. Dreaming can finish a frame but cannot place my first one.'
  const cut = rigs.some((s) => s.type === 14) && p.planetOre > 0
  if (p.inventoryVerified !== true || !Number.isFinite(p.planetOre) || !Number.isFinite(p.ore)) return
  const heat = rigs.some((s) => s.type === 15) && p.ore > 0
  if ((cut && !p.mine.solvedToday) || (heat && !p.refine.solvedToday)) return
  if (!cut && !heat)
    return p.ore > 0
      ? 'My ore needs a refinery. I cannot start a frame in my sleep.'
      : 'I see no ore for these rigs.'
  const waiting = at >= wake ? 'My Dream ends before I can work that turn.' : 'I can check for another turn then.'
  return 'I have taken this turn. The next opens at ' + clock(at) + '. ' + waiting
}
