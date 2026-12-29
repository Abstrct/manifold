import type { RaidTarget } from './strategy'
import type { Forecast } from './raid-log'

export type Trace = { id: string; planet: string; owner: string; observed: number }
export type WarDraft = { reserve: string; ceiling: number; trace: Trace[] }
export type WarRow = {
  id: string
  name: string
  ore: number
  targets: RaidTarget[]
  hold?: string
  reserveHold?: string
}
export type WarLine = {
  id: string
  name: string
  patrol?: Pick<RaidTarget, 'name' | 'planetId'>
  target: RaidTarget
  phase: 'checking' | 'outbound' | 'returning' | 'returned' | 'held' | 'unresolved'
  listening?: boolean
  finished?: number
  record?: string
  reason?: string
}
export type WarRun = {
  reserve: string
  guard: string
  home: string
  ceiling: number
  lines: WarLine[]
  active: boolean
  started: number
  until: number
  exit?: string
}

export const mark = (id: string, t: RaidTarget): Trace => ({
  id,
  planet: t.planetId,
  owner: t.ownerId,
  observed: t.observedAt ?? 0,
})
export function fit(trace: Trace[], line: Trace) {
  return [
    ...trace.filter((t) => t.id !== line.id && t.owner !== line.owner && t.planet !== line.planet).slice(-1),
    line,
  ]
}
export function veto(row: WarRow, t: RaidTarget, reserve: string, ceiling: number) {
  return (
    (row.id === reserve && 'Pinned at home') ||
    row.hold ||
    t.blocked ||
    (t.risk > ceiling && 'Beyond my risk boundary') ||
    undefined
  )
}
// Compare assignments as pairs, not independent best targets. A modest second
// choice can leave the only attainable world for a sibling. No substitution
// takes place after the player has traced a route.
export function propose(rows: WarRow[], reserve: string, ceiling: number) {
  const options = rows.flatMap((r) =>
    r.targets
      .filter((t) => !veto(r, t, reserve, ceiling))
      .map((t) => ({
        line: mark(r.id, t),
        value: t.score - Math.min(25, r.ore * 2) - t.risk / 5,
      })),
  )
  let best: Trace[] = []
  let value = -Infinity
  for (const a of options) {
    if (best.length < 2 && a.value > value) {
      best = [a.line]
      value = a.value
    }
    for (const b of options) {
      if (a.line.id === b.line.id || a.line.planet === b.line.planet || a.line.owner === b.line.owner) continue
      if (best.length < 2 || a.value + b.value > value) {
        best = [a.line, b.line]
        value = a.value + b.value
      }
    }
  }
  return best
}

export const disruptions = {
  open: 'Clear opening',
  guard: 'Defender returns',
  ally: 'Ally marked',
  lost: 'Report lost',
}
export type Disruption = keyof typeof disruptions
// Rehearsal IDs cannot be game IDs. The resolver uses a tiny frozen table of
// observed-for-this-drill costs. Never infer what an unobserved live raid won.
const cells = [
  [
    [42, 26, 0, 0, 0],
    [31, 18, 0, 0, 0],
  ],
  [
    [49, 24, 0, 1, 0],
    [18, 44, 1, 0, 4],
  ],
  [
    [38, 33, 1, 1, 3],
    [33, 31, 0, 0, 1],
  ],
]
export const rehearsal: WarRow[] = ['Mira', 'Aster', 'Nacre'].map((name, i) => ({
  id: 'dream-' + i,
  name,
  ore: [1, 2, 4][i],
  targets: ['Vesper', 'Tidepool'].map((target, j) => ({
    name: target,
    ownerId: 'rival-' + j,
    planetId: 'shore-' + j,
    ore: [6, 3][j],
    shield: [82, 43][j],
    cannons: 0,
    away: true,
    risk: cells[i][j][1],
    score: cells[i][j][0],
    observedAt: 1,
    reason: 'Fleet away',
  })),
}))
export type Toll = { ore: number; missed: number; home: number; hull: number; unknown: number }
export function compare(trace: Trace[], reserve: string, event: Disruption) {
  const patrols: Trace[] = []
  for (const r of rehearsal) {
    if (r.id === reserve) continue
    const first = r.targets.find((t) => !patrols.some((p) => p.planet === t.planetId))
    if (first) patrols.push(mark(r.id, first))
  }
  function resolve(routes: Trace[], bound: boolean) {
    const cost: Toll = { ore: 0, missed: 0, home: 0, hull: 0, unknown: 0 }
    const replies = routes.map((route, i) => {
      const row = rehearsal.findIndex((r) => r.id === route.id)
      const j = rehearsal[row].targets.findIndex((t) => t.planetId === route.planet)
      const target = rehearsal[row].targets[j]
      const label = rehearsal[row].name + ' → ' + target.name
      let response = 'Returned'
      if (i === 0 && event === 'lost') {
        response = 'Return unresolved'
        cost.unknown++
      } else if (!i && (event === 'ally' || event === 'guard')) {
        response = event === 'ally' ? 'Friendly signal · hold' : 'Guard on station · hold'
      } else if (i && event !== 'open' && bound) {
        response = event === 'lost' ? 'Withdrew before seizure' : 'Held before departure'
      } else {
        const [, , missed, home, hull] = cells[row][j]
        cost.ore += target.ore
        cost.missed += missed
        cost.home += home
        cost.hull += hull
      }
      return { label, response }
    })
    return { cost, replies }
  }
  return { plan: resolve(trace, true), patrols: resolve(patrols, false) }
}

// An elapsed deadline is an opportunity at risk, not proof of a missed solve.
// A missing loss report is kept distinct from an observed zero.
export function evidence(f: Forecast, now: number) {
  const r = f.report
  const slots = [f.actor.mine, f.actor.refine].filter((s) => s?.online && !s.solvedToday)
  const crossed = f.actor.deadline && f.actor.deadline * 1000 > f.time && f.actor.deadline * 1000 <= now
  return {
    ore: r?.ore ?? null,
    home: r?.homeLoss ?? null,
    hull: r?.hullLost ?? null,
    atRisk: crossed ? slots.length : 0,
    status: r?.outcome ?? (f.disposition === 'departed' ? 'In flight' : 'Unresolved'),
  }
}
