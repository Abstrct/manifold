import type { Player } from './network'
import type { Order } from './orders'
export function guard(p: Player) {
  return p.structs.find((s) => s.locationId === p.fleetId && s.type === 1)
}
export function hasWound(p: Player) {
  const vessel = guard(p)
  return !!p.fleetId && (!vessel || !vessel.built || !vessel.online || vessel.hp < vessel.maxHp)
}
type Mending = { state: string; title?: string; order?: Order }
export function mend(p: Player, reserve: number, promised: number, now: number): Mending {
  if (
    !p.powerVerified ||
    !p.observedAt ||
    now < p.observedAt ||
    now - p.observedAt > 90000 ||
    !/^1-[1-9]\d*$/.test(p.id) ||
    !/^2-[1-9]\d*$/.test(p.planetId) ||
    !/^9-[1-9]\d*$/.test(p.fleetId)
  )
    return { state: 'I need a fresh reading.' }
  if (p.visitor || p.fleetLocation !== p.planetId || p.fleetStatus !== 'onStation')
    return { state: 'My sky must be clear and my fleet home.' }
  const vessel = guard(p)
  if (
    p.structs.filter((s) => s.type === 1).length !== (vessel ? 1 : 0) ||
    (vessel && !/^5-[1-9]\d*$/.test(vessel.id))
  )
    return { state: 'My guard is out of reach.' }
  if (vessel?.built && vessel.online)
    return {
      state: vessel.hp < vessel.maxHp ? 'My guard is wounded. I can keep my fleet close.' : 'My guard is intact.',
    }
  if (!(p.charge >= 2)) return { state: 'Recharging.' }
  if (
    ![p.capacity, p.load, reserve, promised].every((v) => Number.isFinite(v) && v >= 0) ||
    p.capacity - p.load - promised < Math.max(reserve, 25) + 50
  )
    return { state: 'I need 50 W beyond my reserves.' }
  if (!vessel)
    return {
      state: 'I can feel no Command Ship here.',
      title: 'Rebuild my Command Ship',
      order: { kind: 'build', typeId: 1, slot: 0, ambit: 'land' },
    }
  if (!vessel.built)
    return {
      state: 'My Command Ship is forming.',
      title: 'Resume assembly',
      order: { kind: 'completeBuild', structId: vessel.id },
    }
  return {
    state: 'My guard is asleep.',
    title: 'Wake my guard',
    order: { kind: 'activate', structId: vessel.id },
  }
}
