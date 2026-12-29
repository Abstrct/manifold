import type { Nocturne, Note, Shape } from './nocturne'
import { dreamPCM } from './dream-sound'
import { sampleRate as rate, renderEffect, bearing } from './sonify'
import { tool } from './nocturne-cues'

type Timed = { note: Note; at: number }

// Keep the distance between actual readings, even when the Nocturne
// turntable groups power changes. The last six seconds belong to the
// *last* reading. Never infer earlier work from a hand's final state.
function trace(n: Nocturne, pairs?: Map<Timed, Note>) {
  const sweep = Math.max(
    14,
    Math.min(46, Math.round(10 + Math.sqrt(n.span / 18) + 0.4 * Math.sqrt(n.notes.length))),
  )
  const join = 2 + sweep
  const events = n.notes.map((note) => ({ note, at: 1 + (n.span ? (note.at / n.span) * sweep : 0) }))
  // A strand is the distance from a witnessed start to the next
  // matching answer, never a claim of uninterrupted operation.
  const start = new Map<number, Timed>()
  const strands: { slot: number; from: number; to: number; state: Shape }[] = []
  for (const event of events) {
    const {
      at,
      note: { slot, kind, state },
    } = event
    const prior = start.get(slot)
    if (kind === 'suspension') start.clear()
    else if (kind === 'start') start.set(slot, event)
    else if (kind === 'mine' || kind === 'refine' || kind === 'build') {
      if (prior?.note.state === kind && prior.at < at) {
        strands.push({ slot, from: prior.at, to: at, state: kind })
        pairs?.set(event, prior.note)
      }
      start.delete(slot)
    } else if (
      ['gap', 'hold', 'expiry', 'interruption', 'loss', 'world', 'return'].includes(kind) ||
      state === 'blocked'
    )
      start.delete(slot)
  }
  return { sweep, join, events, strands, duration: join + 6 }
}
export function foldPlan(n: Nocturne) {
  return trace(n)
}

// Pair before focusing a hand so a gap across the whole night still
// breaks every thread. Two answers in the same second keep separate places.
export type EarnedStep = { note: Note; start?: Note }
export function earnedSteps(n: Nocturne, slot?: number): EarnedStep[] {
  const pairs = new Map<Timed, Note>()
  return trace(n, pairs)
    .events.filter(
      ({ note: e }) =>
        (e.kind === 'mine' || e.kind === 'refine') &&
        e.state === 'credit' &&
        (slot === undefined || slot === e.slot),
    )
    .map((event) => ({ note: event.note, start: pairs.get(event) }))
}
export type Fold = ReturnType<typeof foldPlan>
export type Stereo = { left: Float32Array; right: Float32Array }

export function original(at: number, plan: Fold, n: Nocturne) {
  return Math.max(0, Math.min(1, (at - 1) / plan.sweep)) * n.span
}

// Fine brushes of air carry pressure changes. A short intake of breath
// with no bearing marks a gap in the whole watch.
function air(slot: number, duration: number) {
  const pcm = new Float32Array(Math.round(duration * rate))
  let wind = 0,
    dark = 0,
    seed = 131 + slot
  const cut = 0.11 + ((slot + 1) % 9) * 0.035
  for (let i = 0; i < pcm.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    wind += cut * (seed / 2147483648 - 1 - wind)
    dark += 0.024 * (wind - dark)
    const u = i / pcm.length
    const lift = slot < 0 ? Math.pow(u, 2) * Math.min(1, (1 - u) * 10) : Math.sin(Math.PI * u) * (1 - u)
    pcm[i] = (wind - dark) * lift
  }
  return pcm
}

function pulse(note: Note) {
  if (note.slot < 0) return air(-1, 0.72)
  if (note.kind === 'power' && note.state !== 'blocked') return air(note.slot, 0.21 + (note.slot % 5) * 0.015)
  const kind =
    tool(note) ?? (note.kind === 'departure' ? 'fleet' : note.state === 'blocked' ? 'stalled' : 'touch')
  return renderEffect(kind, note.slot)
}
export function foldSound(n: Nocturne, pitch = 1, width = 1): Stereo {
  const plan = foldPlan(n)
  const left = new Float32Array(Math.round(plan.duration * rate)),
    right = new Float32Array(left.length)
  const speed = Math.max(0.65, Math.min(1.6, pitch))
  function stereo(slot: number, g: number) {
    const pan = slot < 0 ? 0 : bearing(slot) * Math.max(0, Math.min(width, 1))
    return [g * Math.sqrt((1 - pan) * 0.5), g * Math.sqrt((1 + pan) * 0.5)]
  }
  // Treat time itself as a groove. This is unlocated surface noise,
  // never an invented hand. Leave missing material distinctly quiet.
  const texture = air(-1, 1)
  let rumble = 0
  for (let i = 0; i < plan.join * rate; i++) {
    const t = i / rate
    const fade = Math.min(1, t, (plan.join - t) * 2)
    rumble += 0.012 * (texture[(i * 197 + Math.floor(t) * 409) % rate] - rumble)
    const noise = rumble * fade * (0.14 + 0.045 * Math.cos(t * 2.8))
    left[i] = right[i] = noise
  }
  // A finite cache also bounds imported scores where every cue differs.
  const cache = new Map<string, Float32Array>()
  for (const { at, note } of plan.events) {
    const key = note.slot + '/' + note.kind + '/' + note.state
    const frames = cache.get(key) ?? pulse(note)
    if (cache.size < 90) cache.set(key, frames)
    const brush = note.kind === 'power' && note.state !== 'blocked'
    const earned = note.kind === 'mine' || note.kind === 'refine'
    const count = plan.events.filter(
      (e) =>
        Math.abs(e.at - at) < (brush ? 0.1 : 0.42) &&
        (e.note.kind === 'power' && e.note.state !== 'blocked') === brush,
    ).length
    const level = (brush ? 0.13 : earned ? 1.22 : note.slot < 0 ? 0.48 : 0.69) / Math.pow(count, 0.61)
    const [l, r] = stereo(note.slot, level)
    const offset = Math.round(at * rate)
    for (let i = 0; i * speed < frames.length - 1; i++) {
      const p = i * speed,
        j = Math.floor(p)
      const value = frames[j] + (frames[j + 1] - frames[j]) * (p - j)
      left[i + offset] += l * value
      right[i + offset] += r * value
    }
  }
  const heard = n.hands.filter((h) => h.state !== 'lost')
  const loops = new Map<Shape, Float32Array>()
  function sustain(slot: number, state: Shape, from: number, to: number, level: number, release: number) {
    const pcm = loops.get(state) ?? dreamPCM(state)
    loops.set(state, pcm)
    const [l, r] = stereo(slot, level)
    const offset = Math.round(from * rate),
      end = Math.round(to * rate)
    let p = (slot * 45821) % pcm.length
    const attack = 1 / (rate * 0.8),
      tail = 1 / (rate * release)
    for (let i = offset; i < end; i++) {
      const env = Math.min(1, (i - offset) * attack, (end - i) * tail)
      const j = Math.floor(p),
        next = j + 1 === pcm.length ? 0 : j + 1
      const value = (pcm[j] + (pcm[next] - pcm[j]) * (p - j)) * env
      left[i] += l * value
      right[i] += r * value
      p += speed
      if (p >= pcm.length) p -= pcm.length
    }
  }
  for (const h of plan.strands) {
    const together = plan.strands.filter((x) => h.from < x.to && h.to > x.from).length
    sustain(h.slot, h.state, h.from, h.to, 0.58 / Math.sqrt(together), 0.35)
  }
  for (const [k, h] of heard.entries()) {
    const level = (0.68 + 0.063 * h.pressure) / Math.sqrt(heard.length)
    sustain(h.slot, h.state, plan.join + (1.1 * k) / heard.length, plan.duration, level, 1.9)
  }
  for (let i = 0; i < left.length; i++) {
    left[i] = 0.86 * Math.tanh(1.6 * left[i])
    right[i] = 0.86 * Math.tanh(1.6 * right[i])
  }
  return { left, right }
}

// Stereo 16-bit linear PCM, no comment, file information, or event list.
export function foldWav({ left, right }: Stereo) {
  const size = left.length * 4
  const file = new ArrayBuffer(44 + size)
  const data = new DataView(file)
  const label = (i: number, s: string) => {
    for (let k = 0; k < s.length; k++) data.setUint8(i + k, s.charCodeAt(k))
  }
  label(0, 'RIFF')
  data.setUint32(4, 36 + size, true)
  label(8, 'WAVEfmt ')
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true)
  data.setUint16(22, 2, true)
  data.setUint32(24, rate, true)
  data.setUint32(28, rate * 4, true)
  data.setUint16(32, 4, true)
  data.setUint16(34, 16, true)
  label(36, 'data')
  data.setUint32(40, size, true)
  for (let i = 0; i < left.length; i++) {
    data.setInt16(44 + i * 4, Math.round(left[i] * 32767), true)
    data.setInt16(46 + i * 4, Math.round(right[i] * 32767), true)
  }
  return file
}
