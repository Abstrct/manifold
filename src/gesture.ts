// A two-person exercise. No player records, game objects or executable orders
// cross this boundary. Both devices reconstruct the same imaginary encounter.
export type Seat = 'A' | 'B'
export type Sense = 'power' | 'fleet'
export type Stage = 'offer' | 'answer' | 'depart' | 'agree' | 'reveal' | 'halt'
export type Sign = { sense: Sense; beats: number; pulses: number }
export type Move = { kind: 'sign' | 'pick'; value: number } | { kind: 'next' | 'swap' | 'halt' }
export type Visit = {
  seed: number
  index: number
  revision: number
  stage: Stage
  power: Seat
  signs: Record<Seat, number>
  picks: Record<Seat, number>
}

export const opposite = (s: Seat): Seat => (s === 'A' ? 'B' : 'A')
const inRange = (n: unknown, min: number, max: number): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max
export const validSeed = (n: unknown): n is number => inRange(n, 0, 8)
export function begin(seed: number): Visit {
  return {
    seed: validSeed(seed) ? seed : 0,
    index: 0,
    revision: 0,
    stage: 'offer',
    power: 'A',
    signs: { A: 0, B: 0 },
    picks: { A: 0, B: 0 },
  }
}
export function senses(v: Visit) {
  // The opposite rotations give each receiver three distinct answers.
  const power = 4 + (((v.seed % 3) + v.index) % 3)
  const fleet = 1 + ((Math.floor(v.seed / 3) + 2 * v.index) % 3)
  return { power, fleet, depart: power - fleet }
}

export function role(v: Visit, who: Seat): Sense {
  return v.power === who ? 'power' : 'fleet'
}
export function turn(v: Visit): Seat {
  return v.stage === 'offer' || v.stage === 'agree' ? v.power : v.stage === 'reveal' ? 'A' : opposite(v.power)
}
export function correct(v: Visit) {
  return v.stage === 'reveal' && v.picks.A === senses(v).depart && v.picks.B === senses(v).depart
}
export const countFor = (ms: number) => (ms >= 980 ? 3 : ms >= 490 ? 2 : 1)
export function contributed(v: Visit, who: Seat): Sign | undefined {
  if (v.stage !== 'reveal') return
  const sense = role(v, who)
  return { sense, beats: senses(v)[sense], pulses: v.signs[who] }
}

// Ignore stale packets, wrong seats and replays. Rebuild state from the local
// trial. Never copy arbitrary fields from a channel message into a visit.
export function move(v: Visit, seat: Seat, revision: unknown, action: unknown): Visit {
  if (v.stage === 'halt' || !action || typeof action !== 'object' || Array.isArray(action)) return v
  const { kind, value } = action as { kind?: unknown; value?: unknown }
  if (kind === 'halt') return { ...begin(v.seed), stage: 'halt', revision: v.revision + 1 }
  if (revision !== v.revision || seat !== turn(v)) return v
  const next = { ...v, revision: v.revision + 1 }
  if (kind === 'sign' && inRange(value, 1, 3) && (v.stage === 'offer' || v.stage === 'answer')) {
    return { ...next, signs: { ...v.signs, [seat]: value }, stage: v.stage === 'offer' ? 'answer' : 'depart' }
  }
  if (kind === 'pick' && inRange(value, 1, 5) && (v.stage === 'depart' || v.stage === 'agree')) {
    return { ...next, picks: { ...v.picks, [seat]: value }, stage: v.stage === 'depart' ? 'agree' : 'reveal' }
  }
  if (v.stage === 'reveal' && (kind === 'next' || kind === 'swap')) {
    const index = v.index + Number(correct(v))
    if (index >= 3) return v
    return {
      ...begin(v.seed),
      revision: next.revision,
      index,
      power: kind === 'swap' ? opposite(v.power) : v.power,
    }
  }
  return v
}

export function dictionary(raw: unknown): Sign[] {
  if (!Array.isArray(raw)) return []
  const unique = new Map<string, Sign>()
  for (const entry of raw.slice(-24)) {
    if (!entry || typeof entry !== 'object') continue
    const { sense, beats, pulses } = entry
    if (sense !== 'fleet' && sense !== 'power') continue
    if (!inRange(pulses, 1, 3) || !(sense === 'power' ? inRange(beats, 4, 6) : inRange(beats, 1, 3))) continue
    // A new interpretation replaces both a conflicting sign and its former meaning.
    for (const [key, old] of unique)
      if (old.sense === sense && (old.beats === beats || old.pulses === pulses)) unique.delete(key)
    unique.set(sense + beats, { sense, beats, pulses })
  }
  return [...unique.values()]
}
