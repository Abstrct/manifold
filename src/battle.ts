import type { Effect } from './sonify'

// Two timelines. The reduction below is for listening only. Neither the
// recording nor the in-session film is ever a source of tactical orders.
export type Phase =
  | 'sight'
  | 'depart'
  | 'arrive'
  | 'fire'
  | 'hull'
  | 'absent'
  | 'opening'
  | 'return'
  | 'recall'
  | 'home'
  | 'broken'
  | 'frame'
  | 'whole'
  | 'stall'
export type Report = { phase: Phase; amount?: number }
export type Beat = Report & { at: number }
export type Encounter = { started: number; id: string; world: string; invited: boolean; beats: Beat[] }
const start = Date.parse('2026-12-29T16:44:54.531Z')
// Recorded UI samples and final independent reading, UTC. The second
// volley and 2/6 were first seen in the same sample. They get separate
// stereo attacks below, not an invented difference in observation time.
export const scar: Encounter = {
  started: start,
  id: '1-16157',
  world: '2-137104',
  invited: true,
  beats: [
    { at: 0, phase: 'depart' },
    { at: 2681, phase: 'arrive', amount: 6 },
    { at: 5325, phase: 'fire', amount: 1 },
    { at: 10666, phase: 'hull', amount: 4 },
    { at: 18580, phase: 'fire', amount: 2 },
    { at: 18580, phase: 'hull', amount: 2 },
    { at: 29139, phase: 'fire', amount: 3 },
    { at: 34497, phase: 'absent' },
    { at: 37163, phase: 'opening', amount: 12 },
    { at: 42424, phase: 'opening', amount: 8 },
    { at: 50319, phase: 'opening', amount: 4 },
    { at: 55581, phase: 'opening', amount: 1 },
    { at: 63508, phase: 'return' },
    { at: 66240, phase: 'home', amount: 0 },
    { at: Date.parse('2026-12-29T16:46:24Z') - start, phase: 'frame' },
    { at: Date.parse('2026-12-29T16:49:35.810Z') - start, phase: 'whole', amount: 6 },
  ],
}
export function append(f: Encounter, r: Report, now: number): Encounter {
  const prev = f.beats.at(-1)
  if (prev && prev.phase === r.phase && prev.amount === r.amount) return f
  if (prev && ['home', 'broken', 'stall', 'whole'].includes(prev.phase)) return f
  const at = Math.max(prev?.at ?? 0, now - f.started)
  return { ...f, beats: [...f.beats.slice(-63), { ...r, at }] }
}
export type Frame = Beat & { offset: number }
export function condense(f: Encounter): Frame[] {
  let beginning = 620
  return f.beats.map((b, i) => {
    if (i > 0) {
      const elapsed = b.at - f.beats[i - 1].at
      beginning += b.phase === 'opening' ? 1240 : Math.min(4030, Math.max(1380, elapsed * 0.337))
    }
    return { ...b, offset: beginning }
  })
}
export function stateOf(beats: Beat[]) {
  let shots = 0,
    hull: number | undefined,
    remaining: number | undefined
  for (const b of beats) {
    if (b.phase === 'fire') shots = b.amount ?? shots
    if (['sight', 'arrive', 'hull', 'whole'].includes(b.phase)) hull = b.amount
    if (b.phase === 'absent' || b.phase === 'frame') hull = undefined
    remaining = b.phase === 'opening' ? b.amount : undefined
  }
  return { shots, hull, remaining }
}
export const other = (b: Beat) => ['hull', 'absent', 'arrive', 'frame', 'whole'].includes(b.phase)
export function tell(r: Beat): [string, Effect] {
  const n = r.amount
  switch (r.phase) {
    case 'sight':
      return ['A single guard.', 'bearing']
    case 'depart':
      return ['I leave home.', 'fleet']
    case 'arrive':
      return ['I feel a visitor.', 'visitor']
    case 'fire':
      return ['The recoil. ' + n + ' of 3.', 'volley']
    case 'hull':
      return ['I feel my guard weaken. ' + n + ' of 6.', 'damage']
    case 'absent':
      return ['I can no longer feel my guard.', 'lost']
    case 'opening':
      return [n === 1 ? 'One cycle left.' : n + ' cycles to the opening.', 'beat']
    case 'return':
      return ['I turn for home.', 'fleet']
    case 'recall':
      return ['I break away.', 'fleet']
    case 'home':
      return [n === 0 ? 'I came back empty.' : 'I came home with ' + n + ' ore.', n ? 'raidWon' : 'arrival']
    case 'broken':
      return ['My raid failed.', 'raidLost']
    case 'frame':
      return ['A new hull is forming.', 'work']
    case 'whole':
      return ['My guard is whole again.', 'recovery']
    case 'stall':
      return ['I have no further reading.', 'lost']
  }
}
