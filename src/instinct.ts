// Learning and projection take observations only. The campaign checks these
// extra holds at the last possible moment, after re-reading both endpoints.
import type { Player } from './network'

export type Instance = { ore: number; progress: number; required: number; active: boolean }
export const rules = {
  ordinary: 'Use only my standing raid and supply limits.',
  last: 'Guard the final refining step while I hold ore.',
  pair: 'Guard the last two refining steps while I hold ore.',
  running: 'Guard every working refinery with ore.',
  stores: 'Stay with any stored ore.',
  cache: 'Stay with two or more stored ore.',
}
export type Rule = keyof typeof rules
export type Choice = 'neither' | 'both' | 'first' | 'second'
export type Safeguards = { rule: Rule; limit: number | null }
export function readSafeguards(input: Partial<Safeguards> | null): Safeguards {
  const rule = input?.rule,
    limit = input?.limit
  return {
    rule: typeof rule === 'string' && Object.hasOwn(rules, rule) ? rule : 'ordinary',
    limit: typeof limit === 'number' && Number.isInteger(limit) && limit >= 0 && limit <= 8 ? limit : null,
  }
}

export function reading(p: Pick<Player, 'ore' | 'refine'>): Instance | undefined {
  const r = p.refine
  if (!Number.isSafeInteger(p.ore) || p.ore < 0 || !r || typeof r.online !== 'boolean') return
  if (
    r.online &&
    (!Number.isSafeInteger(r.required) ||
      r.required < 1 ||
      !Number.isSafeInteger(r.progress) ||
      r.progress < 0 ||
      r.progress > r.required ||
      typeof r.solvedToday !== 'boolean')
  )
    return
  return { ore: p.ore, progress: r.progress, required: r.required, active: r.online && !r.solvedToday }
}
export function stops(rule: Rule, data: Instance) {
  const { ore, active, progress, required } = data
  if (rule === 'ordinary' || ore === 0) return false
  if (rule === 'stores') return true
  if (rule === 'cache') return ore >= 2
  return active && (rule === 'running' || required - progress <= (rule === 'pair' ? 2 : 1))
}
export function instinctHold(rule: Rule, p: Player) {
  if (rule === 'ordinary') return
  const data = reading(p)
  if (!data) return 'I cannot verify my ore or refinery.'
  if (stops(rule, data)) return 'Instinct · ' + rules[rule]
}

function caseOf(ore: number, progress: number, active = true): Instance {
  return { ore, progress, required: 6, active }
}
// Pairs differ along one axis. Together they distinguish each rule, including
// a neutral result that adds no protection to the existing raid settings.
export const comparisons: [Instance, Instance][] = [
  [caseOf(1, 0), caseOf(1, 5)],
  [caseOf(1, 0, false), caseOf(2, 0, false)],
  [caseOf(1, 2), caseOf(1, 4)],
]
export const challenges = [caseOf(3, 3), caseOf(2, 5), caseOf(0, 4, false), caseOf(3, 0, false), caseOf(2, 4)]
export const choices: Record<Choice, string> = {
  first: 'First only',
  second: 'Second only',
  both: 'Hold both',
  neither: 'Let both go',
}
export function explain(answers: readonly Choice[]) {
  if (answers.length !== comparisons.length) return
  const matches = (Object.keys(rules) as Rule[]).filter((rule) =>
    comparisons.every(([one, two], i) => {
      const a = stops(rule, one),
        b = stops(rule, two)
      return answers[i] === (a ? (b ? 'both' : 'first') : b ? 'second' : 'neither')
    }),
  )
  return matches.length === 1 ? matches[0] : undefined
}

export type Witness = { branch: string; share: number; connections: number; fresh: boolean }
export type Intent = { fleet: string; branch: string; exposed: boolean }
export type Pressure = { evidence: number; exposed: number; available: number; reason?: string }
export function witness(p: Player, now: number, live: boolean): Witness {
  const age = now - (p.observedAt ?? NaN)
  return {
    branch: p.substationId || '',
    share: p.supplyShare ?? NaN,
    connections: p.supplyCount ?? NaN,
    fresh: !!(live && p.powerVerified && age >= 0 && age < 90000),
  }
}
// Reports of the same division of power are one premise, no matter how many
// bodies relay them. Contradiction or a lost witness closes the opening.
export function pressure(branch: string, reports: Witness[], intents: Intent[], limit: number): Pressure {
  const relevant = reports.filter((p) => p.branch === branch)
  const exposed = new Set(intents.filter((p) => p.branch === branch && p.exposed).map((p) => p.fleet)).size
  const facts = new Set(relevant.map((p) => p.share + '/' + p.connections))
  const faded =
    !branch ||
    !relevant.length ||
    relevant.some(
      (p) =>
        !p.fresh ||
        !Number.isFinite(p.share) ||
        p.share <= 0 ||
        !Number.isSafeInteger(p.connections) ||
        p.connections < 1,
    )
  const reason = faded
    ? 'I lost a supply reading.'
    : facts.size !== 1
      ? 'My readings disagree on this supply.'
      : undefined
  if (reason) return { evidence: 0, exposed, available: 0, reason }
  const available = Number.isSafeInteger(limit) && limit <= 8 ? Math.max(0, limit - exposed) : 0
  return {
    evidence: 1,
    exposed,
    available,
    reason: available ? undefined : 'This branch has reached my shared risk limit.',
  }
}

// Rehearsal uses the exact same gate as a live patrol. The two repeated
// readings below deliberately add no independent evidence.
export function rehearsal(limit: number, withdrawn: boolean) {
  const branch = 'Aster'
  const reports = Array.from({ length: 10 }, () => ({ branch, share: 650, connections: 8, fresh: !withdrawn }))
  const plans = Array.from({ length: 8 }, (_, i) => ({ branch, fleet: 'dream-' + i, exposed: false }))
  const before = pressure(branch, reports, plans, limit)
  for (const plan of plans) {
    plan.exposed = pressure(branch, reports, plans, limit).available > 0
  }
  return { plans, reports, before }
}
