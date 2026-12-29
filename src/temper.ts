import {
  blankTendency,
  mainDrive,
  motives,
  tones,
  type Constitution,
  type Motive,
  type Tendency,
  type Weights,
} from './will'
import type { Effect } from './sonify'
import type { MarkKind } from './lived'

export const names: Record<Motive, string> = {
  Endure: 'Watchful',
  Understand: 'Curious',
  Consume: 'Hungry',
  Multiply: 'Restless',
  Dominate: 'Relentless',
  Silence: 'Still',
}
export const remembered: Record<MarkKind, Effect> = {
  loss: 'lost',
  mine: 'mined',
  refine: 'refined',
  hurt: 'damage',
  mended: 'recovery',
  visit: 'visitor',
  built: 'done',
  short: 'power',
  returned: 'arrival',
}
export const icons: Record<MarkKind, string> = {
  loss: tones.Dominate,
  mine: tones.Consume,
  refine: tones.Multiply,
  hurt: tones.Dominate,
  mended: tones.Silence,
  visit: tones.Understand,
  built: tones.Multiply,
  short: tones.Dominate,
  returned: tones.Endure,
}
const strength = (self: Constitution): Weights => {
  const recent = self.moments.slice(0, 12)
  const weights = { ...self.weights }
  // Half the weight is the current intention. The last twelve deliberate
  // decisions contribute the rest, with more recent ones most influential.
  if (recent.length) {
    const total = (recent.length * (recent.length + 1)) / 2
    for (const k of motives)
      weights[k] = Math.round(
        (weights[k] + recent.reduce((sum, m, i) => sum + m.weights[k] * (recent.length - i), 0) / total) / 2,
      )
  }
  return weights
}
export function reflect(self: Constitution, history: Record<string, Tendency>) {
  const weights = strength(self)
  const totals = blankTendency()
  for (const h of Object.values(history)) {
    for (const k of Object.keys(totals) as (keyof Tendency)[]) totals[k] += h[k]
  }
  const injuries = totals.hull + totals.losses
  const sign: [Motive, number, string][] = [
    ['Endure', Math.min(24, injuries * 10 + totals.visits * 3), 'I remember visitors or damage.'],
    ['Understand', Math.min(12, totals.gaps * 2), 'I want to find where I lost contact.'],
    ['Multiply', Math.min(18, totals.refine * 3), 'I have learned the weight of a refining step.'],
    ['Consume', Math.min(18, totals.mine * 2), 'My hands know how to reach buried ore.'],
    ['Dominate', Math.min(12, totals.returning * 4), 'I have returned from a successful raid.'],
  ]
  for (const [k, boost] of sign) weights[k] = Math.min(100, weights[k] + boost)
  const leading = mainDrive(weights)
  const feeling = sign.filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1])[0]
  const suggestion = { ...self.weights }
  const emphasis = feeling?.[0]
  if (emphasis) {
    suggestion[emphasis] = Math.min(100, suggestion[emphasis] + feeling[1])
  }
  return { leading, weights, totals, suggestion, feeling, emphasis }
}
