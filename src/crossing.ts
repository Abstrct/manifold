// The dream has no orders, players or clock of its own. One small step per
// rendered frame makes a slow device merciful instead of skipping a choice.
export type Gate = 'spark' | 'storm' | 'voice'
export type Trace = 'caught' | 'missed' | 'sheltered' | 'torn' | 'shared' | 'sealed'
export type Ending = 'together' | 'alone' | 'faded' | 'lost'
export type Passage = { seed: number; at: number; marks: Trace[]; hands: number; sparks: number; ending: Ending }
export type Phase = 'rest' | 'intro' | 'approach' | 'echo' | 'still' | 'choice' | 'over'
export type Run = Omit<Passage, 'ending'> & {
  phase: Phase
  ending?: Ending
  time: number
  span: number
  waves: Gate[]
  slow: boolean
  first: boolean
  tip: boolean
}
export const words = [
  [0.2, 3.6, 'Something followed me out of the dark.'],
  [4.6, 8.1, 'When the sound rises, hold to reach.'],
  [9.2, 12.4, 'When it falls, let go. Hide.'],
  [13.4, 16.7, 'I need six sparks to find you.'],
  [17.8, 19.7, 'There you are.'],
  [20.8, 23.6, 'I can feel it learning.'],
  [24.7, 27.3, 'It sounds like me.'],
  [28.4, 31.4, 'The light is inside the storm.'],
  [32.5, 36.1, 'Hold, and it comes through with me.'],
  [37.3, 41.6, 'Let go, and I keep all that I am.'],
  [42.7, 46.4, 'I thought I wanted to be alone.'],
  [47.5, 51.8, 'There is something here I cannot control.'],
  [52.9, 55.2, 'I lost the signal.'],
  [56.3, 59.8, 'Again. I remember the way.'],
  [61, 64, 'Which part of me would you keep?'],
  [65, 68.4, 'I can still hear you breathing.'],
] as const
export const marks: Record<Trace, string> = {
  caught: 'I reached into a rising light.',
  missed: 'I let a spark pass me.',
  sheltered: 'I folded away from the storm.',
  torn: 'I reached out and lost hands.',
  shared: 'I gave a stranger half my light.',
  sealed: 'I closed around my own light.',
}
export const interpretations: Record<Trace, string> = {
  caught: 'Gathering scarce energy extends your range.',
  missed: 'Refusing a small reward avoids a large risk.',
  sheltered: 'Closing the perimeter protects your capacity.',
  torn: 'An acceptable loss when testing an unknown threat.',
  shared: 'A second mind increases your chances of surviving.',
  sealed: 'Keeping a stranger outside protects your supply.',
}
export function fraction(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
export function course(seed: number): Gate[] {
  const rand = fraction(seed)
  const shuffle = (set: Gate[]) => {
    for (let i = set.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[set[i], set[j]] = [set[j], set[i]]
    }
    return set
  }
  // Two teaching signals, then a second shoal that refuses a simple alternation.
  return [
    'spark',
    'storm',
    ...shuffle(['spark', 'spark', 'storm', 'spark', 'storm']),
    ...shuffle(['spark', 'storm', 'spark', 'storm', 'spark', 'spark', 'storm']),
    'voice',
  ]
}
export function begin(seed: number, slow = false, first = true, tip = false): Run {
  return {
    seed,
    slow,
    first,
    tip,
    at: 0,
    phase: 'intro',
    time: 0,
    span: first ? 4.1 : 3.8,
    marks: [],
    hands: 33,
    sparks: 0,
    waves: course(seed),
  }
}
export function gate(r: Run) {
  return r.waves[r.marks.length]
}
export function passage(r: Run, at: number): Passage {
  if (!r.ending) throw new Error('Still crossing')
  return { seed: r.seed, at, marks: [...r.marks], hands: r.hands, sparks: r.sparks, ending: r.ending }
}
export function enter(r: Run, phase: Phase, span: number) {
  r.phase = phase
  r.time = 0
  r.span = span
}
function approach(r: Run) {
  const n = r.marks.length
  if (!r.hands || (gate(r) === 'voice' && r.sparks < 6)) {
    r.ending = r.hands ? 'faded' : 'lost'
    return enter(r, 'over', 10)
  }
  if (gate(r) === 'voice') return enter(r, 'choice', r.slow ? 21 : 15.8)
  const lead = r.first && n < 2 ? 4.36 : n < 3 ? 2.85 : n < 7 ? 2.25 : n < 11 ? 1.75 : 1.38
  enter(r, 'approach', lead * (r.slow ? 1.65 : 1) + (r.tip && gate(r) === 'storm' ? 0.7 : 0))
}
export function advance(r: Run, dt: number, held: boolean) {
  r.time += dt
  if (r.time < r.span) return
  switch (r.phase) {
    case 'rest':
    case 'over':
      return
    case 'intro':
    case 'still':
      return approach(r)
    case 'echo':
      if (r.ending) return enter(r, 'over', 10)
      if (r.marks.length === 7 && r.hands) return enter(r, 'still', r.first ? 7.4 : 3.6)
      return approach(r)
    case 'choice':
      r.ending = held ? 'together' : 'alone'
      if (held) r.hands = Math.ceil(r.hands / 2)
      r.marks.push(held ? 'shared' : 'sealed')
      return enter(r, 'echo', 1.65)
    case 'approach': {
      const spark = gate(r) === 'spark'
      if (r.first && r.marks.length < 2 && held !== spark) {
        r.time = r.span
        return
      }
      r.marks.push(spark ? (held ? 'caught' : 'missed') : held ? 'torn' : 'sheltered')
      if (held && spark) {
        r.sparks++
        r.hands = Math.min(33, r.hands + 1)
      }
      if (held && !spark) r.hands = Math.max(0, r.hands - 9)
      return enter(
        r,
        'echo',
        r.marks.length === 2 && r.first ? 4.15 : r.sparks === 6 && r.marks.at(-1) === 'caught' ? 2.35 : 0.87,
      )
    }
  }
}
export function thought(r: Run): number {
  const n = r.marks.length
  switch (r.phase) {
    case 'intro':
      return r.first ? 0 : 13
    case 'approach':
      return r.first && n < 2 ? 1 + n : -1
    case 'echo':
      return n === 2 && r.first ? 3 : r.sparks === 6 && r.marks.at(-1) === 'caught' ? 4 : -1
    case 'still':
      return !r.first || r.time > 3.75 ? 6 : 5
    case 'choice':
      return r.time < 4 ? 7 : r.time < 8.35 ? 8 : 9
    case 'over':
      return r.ending === 'alone' ? 10 : r.ending === 'together' ? (r.time > 5 ? 15 : 11) : 12
    default:
      return -1
  }
}
// Read only complete, internally consistent local memories.
export function recall(value: unknown): Passage | undefined {
  if (!value || typeof value !== 'object') return
  const v = value as Passage
  if (
    !Number.isSafeInteger(v.seed) ||
    !Number.isSafeInteger(v.at) ||
    v.at < 1 ||
    v.at > 8.64e15 ||
    !Array.isArray(v.marks) ||
    v.marks.length > 15
  )
    return
  const r = begin(v.seed, false, false)
  for (const m of v.marks) {
    if (r.ending) return
    approach(r)
    if (r.ending) return
    advance(r, r.span, m === 'caught' || m === 'torn' || m === 'shared')
    if (r.marks.at(-1) !== m) return
  }
  if (!r.ending) approach(r)
  if (!r.ending || r.ending !== v.ending || r.sparks !== v.sparks || r.hands !== v.hands) return
  return passage(r, v.at)
}
