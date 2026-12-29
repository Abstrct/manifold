import type { Player } from './network'
import { rankTargets, type RaidPolicy, type RaidTarget, type RaidLesson, type Obligations } from './strategy'

export type PolicyVersion = {
  id: string
  playerId: string
  policy: RaidPolicy
  time: number
}

export type ReturnReport = {
  outcome: RaidLesson['outcome']
  ore: number
  homeLoss?: number
  hullLost?: number
  cycles?: number
  height?: number
  nextRisk?: number
}

export type Forecast = {
  id: string
  time: number
  height: number
  version: string
  actor: Player
  obligations?: Obligations
  policy: RaidPolicy
  options: RaidTarget[]
  destination?: string
  disposition: 'scan' | 'hold' | 'departed' | 'unknown' | 'returned'
  reason: string
  departureHeight?: number
  report?: ReturnReport
}

export const flagship = (p: Player) => p.structs?.find((s) => s.type === 1 && s.locationId === p.fleetId)

export function capture(
  actor: Player,
  options: RaidTarget[],
  version: PolicyVersion,
  height: number,
  disposition: Forecast['disposition'],
  reason: string,
  obligations?: Obligations,
  destination?: string,
  time = Date.now(),
): Forecast {
  const ship = flagship(actor)
  // Only observed facts enter the comparison. No link, credentials or order
  // object may survive in a replay. A later change to a body can't alter it.
  return {
    id: actor.id + '.' + time + '.' + disposition + '.' + height,
    time,
    height,
    version: version.id,
    actor: { ...actor, structs: ship ? [{ ...ship }] : [], mine: { ...actor.mine }, refine: { ...actor.refine } },
    options: options.map((t) => ({ ...t, learned: t.learned && { ...t.learned } })),
    obligations: obligations && { ...obligations },
    policy: { ...version.policy },
    destination,
    disposition,
    reason,
  }
}

export function replay(f: Forecast, policy: RaidPolicy) {
  return rankTargets(f.actor, f.options, {
    policy,
    obligations: f.obligations,
    bodies: [],
    memories: [],
    identities: [],
    lessons: [],
    avoid: [],
    replay: true,
  })
}

export function review(f: Forecast, current: Player, report: ReturnReport): Forecast {
  const before = flagship(f.actor),
    after = flagship(current)
  const measured =
    report.height != null &&
    current.height >= report.height &&
    current.planetId === f.actor.planetId &&
    current.id === f.actor.id &&
    current.fleetId === f.actor.fleetId &&
    current.fleetLocation === current.planetId &&
    current.fleetStatus === 'onStation'
  const hullLost =
    measured && before && after && before.id === after.id ? Math.max(0, before.hp - after.hp) : undefined
  const cycles =
    f.departureHeight && report.height && report.height >= f.departureHeight
      ? report.height - f.departureHeight
      : undefined
  return { ...f, disposition: 'returned', report: { ...report, hullLost, cycles } }
}

export function appraisal(f: Forecast) {
  const t = f.options.find((t) => t.planetId === f.destination)
  if (f.disposition === 'scan') return 'Observation only. No fleet moved.'
  if (f.disposition === 'hold') return f.reason
  if (f.disposition === 'departed') return 'Awaiting a return signal.'
  if (!t || !f.report) return 'Outcome unknown. This encounter cannot teach me a result.'
  const picked = replay(f, f.policy).find((option) => !option.blocked)
  if (picked?.planetId !== t.planetId)
    return 'This departure conflicts with the recorded order. Review the rule first.'
  const r = f.report
  if (r.outcome === 'withdrew') return 'I exited without a seizure. The cost of staying is unknown.'
  if (r.outcome === 'lost')
    return 'The opening passed my limits, but I lost my Command Ship. The cause is uncertain.'
  if (r.homeLoss && r.homeLoss >= r.ore)
    return 'The home loss alone covered my entire gain. Consider guarding my stores.'
  if (r.ore < t.ore / 2)
    return 'The opening passed my limits. I took less than half the ore I saw. I cannot tell why.'
  return 'The departure matched my limits. Only the ore brought back is a confirmed gain.'
}

// These three stances are hypotheses only. No result can relax a live limit.
export const stances: Record<string, Partial<RaidPolicy>> = {
  Cautious: { risk: 30, yieldBias: 0, maxHomeOre: 0 },
  Expansion: { risk: 42, yieldBias: 70 },
  Aggressive: { risk: 95, yieldBias: 100 },
}

export function branches(p: Player, t: RaidTarget) {
  const ore = t.ore + ' ore visible'
  const home = p.ore + ' stored at home'
  return [
    ['Opening holds', ore + '. Actual take unknown.', 'Only finish while the opening is mine.'],
    ['Defender returns', 'The clock may stop. My Command Ship is exposed.', 'Recall when the opening closes.'],
    ['A visitor arrives first', 'No immediate access. Waiting exposes ' + home + '.', 'Withdraw from the queue.'],
    [
      'Stores vanish',
      'An empty return leaves ' + home + ' exposed.',
      'Check stores before finishing. Recall below my floor.',
    ],
    [
      'Relief requested',
      'A visit can block friendly production.',
      'Hold for a pledged watch. Coordinate relief before moving.',
    ],
    [
      'Supply breaks',
      'Without power I could strand the fleet.',
      'Hold before departure. If stranded, restore power before recall.',
    ],
  ]
}

// Published shield examples bound a new clock. These are not a promised ETA
// and never authorize completion, which requires the live, fleet-specific gate.
export function delayBand(shield: number) {
  if (!Number.isSafeInteger(shield) || shield < 25) return 'No opening'
  if (shield === 25) return '18 cycles'
  if (shield === 212) return '96 cycles'
  if (shield === 225) return '101 cycles'
  return shield < 212 ? '18–96 cycles' : shield < 225 ? '96–101 cycles' : '101+ cycles'
}
