// One historical line and counterfactuals. This model has no target identities
// and cannot produce orders. It only knows Mira's specific artillery sortie.
import type { Player } from './network'

export const layers = ['Space', 'Air', 'Land', 'Water'] as const
export type Layer = (typeof layers)[number]
export type Home = {
  ore: number
  rigs: number
  visitor: boolean
  stationed: boolean
  command: boolean
  artillery: boolean
  supplied: boolean
  occupied: boolean
}
export const departure: Home = {
  ore: 0,
  rigs: 0,
  visitor: false,
  stationed: true,
  command: true,
  artillery: true,
  supplied: true,
  occupied: false,
}

export function senseHome(
  p: Player | undefined,
  live: boolean,
  now: number,
  clock: string,
  reserve: number,
  occupied: boolean,
): Home | undefined {
  const lag = now - Date.parse(clock)
  if (
    !live ||
    !p?.planetId ||
    !p.observedAt ||
    !Number.isFinite(lag) ||
    lag < -5000 ||
    lag > 20000 ||
    !Number.isFinite(p.observedAt) ||
    p.observedAt > now ||
    now - p.observedAt >= 105000 ||
    !Number.isSafeInteger(p.ore) ||
    p.ore < 0 ||
    typeof p.visitor !== 'string' ||
    typeof p.mine.online !== 'boolean' ||
    typeof p.refine.online !== 'boolean'
  )
    return
  const hulls = p.structs.filter((s) => !!p.fleetId && s.locationId === p.fleetId && s.built && s.online)
  return {
    ore: p.ore,
    rigs: Number(p.mine.online) + Number(p.refine.online),
    visitor: !!p.visitor,
    stationed: p.fleetStatus === 'onStation' && p.fleetLocation === p.planetId,
    command: hulls.some((h) => h.type === 1 && h.hp === 6),
    artillery: hulls.some((h) => h.type === 8 && h.ambit === 'land' && h.hp === 3),
    supplied:
      p.powerVerified === true &&
      Number.isFinite(p.capacity - p.load) &&
      reserve >= 0 &&
      p.capacity - p.load - reserve >= 25,
    occupied,
  }
}

export function pressure(home: Home | undefined, guard: Layer, escort: boolean) {
  // The weapon covers water too. Mira's live sortie limits itself to land.
  // Water is a legal counterfactual shot, never another historical return.
  const reach =
    guard === 'Space' || guard === 'Air' ? 'My land artillery cannot reach ' + guard.toLowerCase() + '.' : ''
  const extra = escort
    ? 'An escort breaks my one-guard rule. A ready defender in the same layer could take the hit.'
    : ''
  const risk = !home
    ? 'I lost the reading at home.'
    : home.visitor
      ? 'A visitor is already in my orbit.'
      : home.ore
        ? 'I would expose ' + home.ore + ' stored ore.'
        : home.rigs
          ? 'I would leave working rigs unguarded.'
          : home.occupied
            ? 'Another duty holds this fleet.'
            : !home.stationed
              ? 'My fleet is off station.'
              : !home.command
                ? 'I need an intact Command Ship.'
                : !home.artillery
                  ? 'I need powered land artillery at full strength.'
                  : !home.supplied
                    ? 'I need to verify 25 W spare after promises.'
                    : ''
  return { risk, reach, extra, held: !!(risk || reach || extra) }
}

// -1 is still at home, 0 is departure, 1–3 are volleys. A return report
// exists only in the historic watch, never as a consequence of guard HP.
export function tableau(phase: number, held: boolean, archive: boolean) {
  const beat = held ? -1 : Math.max(-1, Math.min(archive ? 4 : 3, Math.floor(phase)))
  const volleys = Math.max(0, Math.min(3, beat))
  return { beat, volleys, hp: 6 - 2 * volleys, returned: beat === 4, away: beat >= 0 && beat < 4 }
}

export const laneY = (layer: Layer) => 0.14 + 0.24 * layers.indexOf(layer)
export function aim(x: number, y: number) {
  if (!(x >= 0.64 && x <= 1 && y >= 0.02 && y <= 0.98)) return
  return layers[Math.min(3, Math.round((y - 0.14) / 0.24))]
}
