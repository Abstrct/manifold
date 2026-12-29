import type { ReachEvent, Scene, Verb } from './reach-types'
export const memories: Record<Scene, string> = {
  live: 'Here and now',
  handoff: 'Ember → Leto',
  payout: 'A final cut',
  late: 'A late return',
  visitor: 'A visiting fleet',
  lost: 'Lost contact',
  power: 'Low supply',
  charge: 'Low charge',
  body: 'A route uncovered',
  turn: 'No free turn',
  supply: 'A divided branch',
}
export type Cue = { at: number; slot: number; kind: ReachEvent; detail: string }
const clear = (slot: number, name: string): Cue => ({
  at: 9,
  slot,
  kind: 'recovery',
  detail: name + ' · Clear again.',
})
const events: Partial<Record<Scene, Cue[]>> = {
  handoff: [
    { at: 0, slot: 2, kind: 'handoff', detail: 'Mira waits with ore. Two turns are taken.' },
    { at: 3, slot: 2, kind: 'handoff', detail: 'Mira begins refining. Ember starts cutting.' },
    { at: 6, slot: 3, kind: 'credit', detail: 'Ember · First cut. No ore yet.' },
    { at: 7, slot: 4, kind: 'handoff', detail: 'Ember releases a turn. Leto takes it.' },
  ],
  payout: [{ at: 6, slot: 3, kind: 'payout', detail: 'Ember · Third cut. One ore arrives.' }],
  late: [
    { at: 6, slot: 6, kind: 'late', detail: 'Sable · Expected home at 6 s. Still away.' },
    { at: 10, slot: 6, kind: 'recovery', detail: 'Sable · Home at 10 s. Four seconds late.' },
  ],
  visitor: [{ at: 0, slot: 5, kind: 'visitor', detail: 'Lyra · A visiting fleet.' }, clear(5, 'Lyra')],
  lost: [{ at: 0, slot: 7, kind: 'lost', detail: 'Io · I lost contact.' }, clear(7, 'Io')],
  power: [{ at: 0, slot: 9, kind: 'power', detail: 'Nadir · Short by 120 W.' }, clear(9, 'Nadir')],
  charge: [{ at: 0, slot: 11, kind: 'charge', detail: 'Reef · One more cycle to wake.' }, clear(11, 'Reef')],
}
export const cueAt = (scene: Scene, t: number) => events[scene]?.filter((c) => c.at <= t % 15).at(-1)
export const firstVerb = (scene: Scene): Verb =>
  ['body', 'late', 'visitor'].includes(scene)
    ? 'Protect'
    : scene === 'supply'
      ? 'Replicate'
      : scene === 'turn'
        ? 'Refine'
        : 'Extract'
export const answers = ['body', 'turn', 'supply'] as const
export const interruptions = ['steady', 'late', 'lost', 'visitor'] as const
export type Choice = (typeof answers)[number] | (typeof interruptions)[number]
export const labels = {
  steady: 'On time',
  late: 'Late return',
  lost: 'Lost contact',
  visitor: 'Visitor',
  body: 'Another body',
  turn: 'A free turn',
  supply: 'More power',
}
export type Attempt = {
  expected: Choice
  choice: Choice
  method: 'reach' | 'sweep' | 'watch'
  elapsed: number
  muted: boolean
  still: boolean
}
export type Run = {
  rounds: { expected: Choice; method: Attempt['method'] }[]
  start: number
  answers: Attempt[]
  reveal: boolean
  paused?: boolean
}
export function beginRun(first: 'reach' | 'sweep'): Run {
  const rounds: Run['rounds'] = []
  for (const method of [first, first === 'reach' ? ('sweep' as const) : ('reach' as const)]) {
    const bag = [...answers]
    while (bag.length) rounds.push({ method, expected: bag.splice(Math.floor(Math.random() * bag.length), 1)[0] })
  }
  return { rounds, start: performance.now(), answers: [], reveal: false }
}
export function watchRun(): Run {
  const bag = [...interruptions]
  const rounds: Run['rounds'] = []
  while (bag.length)
    rounds.push({ method: 'watch', expected: bag.splice(Math.floor(Math.random() * bag.length), 1)[0] })
  return { rounds, start: performance.now(), answers: [], reveal: false }
}
export function exportRun(answers: Attempt[]) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ version: 1, answers }, null, 2)], { type: 'application/json' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'manifold-reach-trial.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}
