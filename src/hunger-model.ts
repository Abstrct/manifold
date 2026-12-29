import type { Hand } from './reach-types'
import type { Present } from './present'
import imprint from './first-duty.json'

// Each frame is a contemporaneous observation against the first snapshot.
// The duty log supplies the active work interval, never a power booking alone.
const last = imprint.changes[2]
export const credited =
  last?.step === 'after' &&
  last.at > imprint.changes[1].at &&
  last.states.some((p) => p.slot === 32 && p.name === 'Vela' && p.extracted && p.progress === 1)
const endFrame = credited ? 3 : Math.min(2, imprint.changes.length)
export const lengths = [0, 3.84, 7.68, 15.36, 23.04]
export function pointInDuty(elapsed: number) {
  return Math.min(endFrame, lengths.slice(1).filter((t) => elapsed >= t).length)
}
export function dutyAt(frame: number): Present {
  const change = frame > 0 ? imprint.changes[Math.min(frame, endFrame) - 1] : undefined
  const facts = imprint.prior.map((origin, i) => change?.states.find((r) => r.slot === i) ?? origin)
  const hands: Hand[] = facts.map((p, slot) => {
    const running = slot === 32 && change?.step === 'mining'
    const state = running
      ? 'working'
      : p.extracted || p.refined
        ? 'credited'
        : p.mine || p.refine
          ? 'waiting'
          : 'blocked'
    const detail = running
      ? 'Extracting ore'
      : p.extracted
        ? 'Extraction credited'
        : p.refined
          ? 'Refining credited'
          : p.away
            ? 'Fleet away'
            : p.mine
              ? 'Extractor powered'
              : p.refine
                ? 'Refinery powered'
                : 'At rest'
    const base = imprint.prior[slot]
    const drop = Math.round(1000 * (base.watts + base.load - p.watts - p.load)) / 1000
    return {
      drop,
      slot,
      state,
      watts: p.watts,
      detail,
      id: 'memory-' + slot,
      name: p.name,
      steps: state === 'working' || state === 'credited' ? 0 : state === 'waiting' ? 1 : null,
    }
  })
  return {
    hands,
    count: hands.length,
    watts: facts.reduce((sum, row) => sum + row.load, 0),
    extractors: facts.filter((r) => r.mine).length,
    refineries: facts.filter((r) => r.refine).length,
    credits: facts.filter((r) => r.extracted).length + facts.filter((r) => r.refined).length,
    away: facts.filter((r) => r.away).length,
    visitors: 0,
    strain: 0,
  }
}
export function narration(frame: number) {
  return [
    'I feel the weight of all my hands.',
    'Vela draws another 500 watts.',
    'I feel Vela’s teeth bite into rock.',
    'One step kept. Two more before ore.',
  ][Math.min(frame, endFrame)]
}
