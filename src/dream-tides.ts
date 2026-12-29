import type { DreamMoment } from './dream-log'
import type { MemoryCue } from './dream-bearing'

// A tide says that readings were near in time. It makes no inference
// about which power source, human, or game action caused a fluctuation.
export type NightCue = MemoryCue & { tide?: readonly number[]; readings?: number }
const gentle = (e: DreamMoment) =>
  e.kind === 'power' && e.slot >= 0 && ['mine', 'build', 'refine', 'ready', 'rest'].includes(e.state)
export function tides(changes: readonly DreamMoment[]): NightCue[] {
  const result: NightCue[] = []
  let run: DreamMoment[] = []
  const flush = () => {
    if (!run.length) return
    const slots = Array.from(new Set(run.map((e) => e.slot)))
    if (slots.length < 3) result.push(...run)
    else {
      const elapsed = Math.ceil((run[run.length - 1].at - run[0].at) / 1000)
      const count = run.length
      result.push({
        kind: 'tide',
        at: run[0].at,
        slot: -1,
        playerId: '',
        state: 'rest',
        title: 'Power moved through ' + slots.length + ' hands',
        detail:
          count +
          ' changes ' +
          (elapsed ? 'within ' + elapsed + ' s' : 'at once') +
          ' · ' +
          (slots.length > 8 ? 'Eight bearings' : 'Each bearing') +
          ' from left to right',
        readings: count,
        tide: slots,
      })
    }
    run = []
  }
  for (const e of changes) {
    if (!gentle(e)) {
      flush()
      result.push(e)
      continue
    }
    if (run.length && (e.at - run[0].at > 60000 || e.at < run[run.length - 1].at)) flush()
    run.push(e)
  }
  flush()
  return result
}
