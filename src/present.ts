import type { Mind } from './model'
import { liveHands } from './reach-model'
import type { Hand } from './reach-types'

// This view only senses. No grouped intention is captured or armed.
export type Present = {
  hands: Hand[]
  count: number
  watts: number
  extractors: number
  refineries: number
  credits: number
  visitors: number
  away: number
  strain: number
}

export function together(m: Mind, now: number): Present {
  const result: Present = {
    hands: [],
    count: 0,
    watts: 0,
    extractors: 0,
    refineries: 0,
    credits: 0,
    visitors: 0,
    away: 0,
    strain: 0,
  }
  const extracting = liveHands(m, 'Extract', now)
  const refining = liveHands(m, 'Refine', now)
  const protecting = liveHands(m, 'Protect', now)
  for (const [i, h] of extracting.entries()) {
    const p = m.state.bodies[h.id]
    if (h.state === 'lost' || !p || !p.powerVerified) {
      result.hands.push({ ...h, state: 'lost' })
      continue
    }
    result.count++
    result.watts += p.load
    const current = p.deadline && p.deadline * 1000 > now
    result.extractors += Number(!!current && p.mine.online)
    result.refineries += Number(!!current && p.refine.online)
    result.credits += current ? Number(p.mine.solvedToday) + Number(p.refine.solvedToday) : 0
    result.visitors += Number(!!p.visitor)
    result.strain += Number(h.state === 'power')
    const away = p.fleetStatus === 'away'
    result.away += Number(away)
    // Never infer a computation or raid solely from a powered rig or a fleet in flight.
    const sense =
      away || p.visitor
        ? 'guard'
        : h.state === 'working'
          ? 'mine'
          : current && (refining[i].state === 'working' || p.refine.online || p.refine.solvedToday)
            ? 'refine'
            : 'mine'
    const pulse = sense === 'guard' ? protecting[i] : sense === 'refine' ? refining[i] : h
    result.hands.push({ ...pulse, sense })
  }
  return result
}
