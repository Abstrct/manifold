import type { Row } from './predation-field'
import type { RaidTarget } from './strategy'
import type { Order } from './orders'
import { stamped } from './predation-history'

export type Readiness = {
  status: string
  ready?: boolean
  step?: { order: Order; label: string }
}

export function prepare(row: Row, reserve: number, when: number): Readiness {
  const p = row.body
  if (
    !p ||
    !p.observedAt ||
    p.observedAt > when ||
    when - p.observedAt >= 90000 ||
    p.id !== row.id ||
    row.source !== 'mine'
  )
    return { status: 'I need a fresh sense of my own fleet.' }
  if (row.hold || row.busy) return { status: row.hold || 'This hand has another duty.' }
  if (
    !p.planetId ||
    !p.fleetId ||
    p.fleetStatus !== 'onStation' ||
    p.fleetLocation !== p.planetId ||
    p.visitor !== ''
  )
    return { status: 'I need a clear home and my fleet on station.' }
  if (p.ore !== 0 || p.mine.online !== false || p.refine.online !== false)
    return { status: 'I need an empty store and both rigs at rest.' }
  if (!p.powerVerified || ![reserve, row.reserve, p.capacity, p.load].every((n) => Number.isFinite(n) && n >= 0))
    return { status: 'I need a clear reading of spare power.' }
  const free = p.capacity - p.load - row.reserve - Math.max(reserve, 25)
  if (free < 0) return { status: 'I cannot keep enough power in reserve.' }
  const fleet = p.structs.filter((s) => s.locationId === p.fleetId)
  const ship = fleet.find((s) => s.type === 1)
  if (ship?.hp !== 6 || !ship.online || !ship.built) return { status: 'I need a sound Command Ship.' }
  const gun = fleet.find((s) => s.type === 8 && s.ambit === 'land')
  if (gun?.built && gun.hp === 3 && gun.online)
    return { status: 'Artillery in position. My ship and gun are at full strength.', ready: true }
  if (gun && !gun.built) return { status: 'My artillery is forming. Leave me open to finish the frame.' }
  if (gun && gun.hp !== 3) return { status: 'My artillery is damaged.' }
  if (free < 75) return { status: 'I need 75 W for a gun above the reserve.' }
  if (!Number.isSafeInteger(p.charge) || p.charge < 2) return { status: 'I need two cycles of charge.' }
  if (gun)
    return {
      status: 'My artillery is dormant.',
      step: { order: { kind: 'activate', structId: gun.id }, label: 'Wake my artillery' },
    }
  const land = fleet.filter((s) => s.type !== 1 && s.ambit === 'land')
  const slot = [0, 1, 2, 3].find((i) => !land.some((s) => s.slot === i))
  if (slot == null) return { status: 'No berth for artillery.' }
  return {
    status:
      'A lone guard can be challenged with land artillery. Form one gun for 75 W. I will finish it here and keep my fleet at home.',
    step: { order: { kind: 'build', typeId: 8, ambit: 'land', slot }, label: 'Form land artillery' },
  }
}

// This is a ranking of places to look more closely. The patrol ranking
// keeps all guards closed. Only a separate challenge can act, subject to
// the complete fresh survey and the checks inside sortie().
export function leads(row: Row, now: number, protectedOwners: ReadonlySet<string>, guilds: ReadonlySet<string>) {
  const threshold = row.rule
  const principal = (t: RaidTarget) =>
    t.blocked === 'Command Ship on station' &&
    stamped(t, now) &&
    t.guarded === true &&
    !t.away &&
    t.occupied === false &&
    t.shield === 25 &&
    t.cannons === 0 &&
    t.escorts === 0 &&
    !!t.guildId &&
    !guilds.has(t.guildId) &&
    !protectedOwners.has(t.ownerId) &&
    t.ownerId !== row.id &&
    Math.max(1, threshold.minOre) <= t.ore &&
    t.risk >= 0 &&
    t.risk <= threshold.risk
  return row.targets
    .filter(principal)
    .sort((a, b) => b.ore - a.ore || a.risk - b.risk || a.planetId.localeCompare(b.planetId))
}
