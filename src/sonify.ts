import type { CueKind } from './perception'

// A location is a bearing and a tactile mark. The short mark stays recognizable
// after the L/R signals are folded together. A body never changes pitch on a scan.
export function point(index: number) {
  const ring = 2 ** Math.floor(Math.log2(Math.max(1, index)))
  const angle = Math.PI + 0.32 + (index === 0 ? 0 : (Math.PI * (2 * (index - ring) + 1)) / ring)
  return { x: Math.cos(angle) * 291, y: Math.sin(angle) * (index < 2 ? 265 : 228) }
}

export const bearing = (slot: number) => point(slot).x / 310
export const side = (slot: number) => (bearing(slot) < 0 ? 'Left' : 'Right')
export const taps = (slot: number) => 1 + (slot % 3)
export function marker(slot: number) {
  const count = taps(slot)
  return side(slot) + ' · ' + count + (count === 1 ? ' tap' : ' taps')
}

export type Effect =
  CueKind | 'gripDraw' | 'gripLift' | 'ready' | 'bearing' | 'steady' | 'beat' | 'touch' | 'yes' | 'no'
const rate = 32000
const tau = Math.PI * 2
export const sampleRate = rate
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const pad = (t: number, d: number, attack = 0.006, release = 0.07) => clamp(t / attack) * clamp((d - t) / release)
export type Texture = Float32Array[]
// The four strips in mechanisms.wav are a rotor, ceramic ratchet, small
// precision gears and a locking bolt. Cues use the same mechanics in practice.
export function material(data: Float32Array, hz: number): Texture {
  return [
    [0, 1.45],
    [1.45, 1.9],
    [1.9, 3.4],
    [3.4, 3.8],
  ].map(([a, b]) => {
    const strip = data.slice(Math.round(a * hz), Math.round(b * hz))
    let peak = 0.00001
    for (const x of strip) peak = Math.max(Math.abs(x), peak)
    return Float32Array.from(
      { length: Math.round((b - a) * rate) },
      (_, i) => strip[Math.floor((i * hz) / rate)] / peak || 0,
    )
  })
}

// One-shot timbres only. The two original soundtrack beds play independently.
// Deterministic envelopes make it possible to test levels without a sound card.
export function renderEffect(kind: Effect, slot: number, foley?: Texture) {
  const short =
    kind === 'gripDraw' ||
    kind === 'gripLift' ||
    kind === 'beat' ||
    kind === 'touch' ||
    kind === 'yes' ||
    kind === 'no'
  const frames = new Float32Array(Math.ceil(rate * (short ? 0.39 : kind === 'bearing' ? 0.32 : 1.12)))
  function layer(start: number, d: number, fn: (t: number) => number) {
    const offset = Math.round(start * rate)
    const end = Math.min(frames.length - offset, Math.round(d * rate))
    for (let i = 0; i < end; i++) frames[offset + i] += fn(i / rate)
  }
  let seed = 1337
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  function burst(
    start: number,
    duration: number,
    level: number,
    low: number,
    high: number,
    attack = 0.006,
    decay = 2,
  ) {
    let phase = 0
    layer(start, duration, (t) => {
      const x = t / duration
      phase += (tau * low * Math.pow(high / low, x)) / rate
      return (
        (Math.sin(phase) + 0.18 * Math.sin(phase * 2.03)) *
        level *
        pad(t, duration, attack, 0.04) *
        Math.exp(-x * decay)
      )
    })
  }
  function hiss(start: number, duration: number, level: number, cut: number) {
    let prev = 0
    layer(start, duration, (t) => {
      prev += cut * (noise() - prev)
      return prev * level * pad(t, duration, 0.013, 0.047)
    })
  }
  function part(index: number, start: number, duration: number, speed: number, level: number, offset = 0) {
    const pcm = foley?.[index]
    if (!pcm) return
    layer(start, duration, (t) => {
      const pos = (t * speed + offset) * rate
      const a = Math.floor(pos)
      return (
        ((pcm[a] || 0) * (1 - pos + a) + (pcm[a + 1] || 0) * (pos - a)) * pad(t, duration, 0.004, 0.04) * level
      )
    })
  }
  if (short) {
    if (kind === 'gripDraw') {
      burst(0, 0.29, 0.21, 153, 67, 0.014, 3.2)
      burst(0, 0.13, 0.082, 312, 177, 0.004, 3)
      hiss(0, 0.14, 0.05, 0.11)
    }
    if (kind === 'gripLift') {
      burst(0, 0.38, 0.15, 812, 1218, 0.012, 2.2)
      burst(0, 0.32, 0.055, 1618, 2441, 0.016, 2.8)
    }
    if (kind === 'beat') burst(0, 0.32, 0.097, 116, 48, 0.01, 4.1)
    if (kind === 'touch') burst(0, 0.085, 0.051, 1170, 520)
    if (kind === 'yes') burst(0, 0.28, 0.19, 490, 1310, 0.012, 3.7)
    if (kind === 'no') {
      burst(0, 0.115, 0.21, 187, 128)
      burst(0.132, 0.16, 0.2, 181, 113)
    }
    return frames
  }
  const markPitch =
    [380, 1060, 710, 236, 1330, 559, 796, 260][slot % 8] * (1 + (Math.floor(slot / 8) % 5) * 0.047)
  for (let i = 0; i < taps(slot); i++) {
    burst(
      i * 0.066,
      0.063,
      (markPitch > 950 ? 0.264 : 0.32) / Math.sqrt(taps(slot)),
      markPitch * 1.085,
      markPitch,
      0.002,
      1.7,
    )
    part(3, i * 0.066, 0.065, 2, 0.105, 0.046)
  }
  const t = 0.218
  switch (kind) {
    case 'bearing':
      break
    case 'ready':
      part(0, t, 0.8, 0.84, 0.25, 0.44)
      burst(t, 0.8, 0.18, 116, 126, 0.095, 0.66)
      break
    case 'newborn':
      // A chassis knock returns twice. The last one locks into the pitch
      // of this hand's bearing and rings through the rest of the breath.
      for (const start of [t, t + 0.275]) {
        burst(start, 0.21, 0.24, 146, 58, 0.007, 3)
        part(3, start, 0.14, 1.38, 0.24)
      }
      part(3, t + 0.55, 0.31, 0.91, 0.31)
      burst(t + 0.55, 0.34, 0.23, markPitch * 0.5, markPitch * 0.5, 0.015, 1.7)
      burst(t + 0.55, 0.34, 0.15, 148, 146, 0.04, 1.5)
      break
    case 'linked':
    case 'steady':
      burst(t, 0.47, 0.125, markPitch * 0.69, markPitch * 0.711, 0.042, 3)
      part(0, t, 0.48, 1.85, 0.18)
      break
    case 'power':
      part(0, t, 0.86, 1.55, 0.48)
      burst(t, 0.84, 0.272, 254, 67, 0.07, 0.98)
      burst(t, 0.83, 0.17, 262, 70, 0.06, 1.35)
      break
    case 'charge':
      for (const start of [t, t + 0.308]) {
        part(1, start, 0.21, 1.3, 0.44, 0.055)
        burst(start, 0.175, 0.325, 471, 240, 0.003, 3)
        burst(start, 0.128, 0.154, 1630, 1190, 0.003, 2.6)
      }
      break
    case 'lost':
      for (const [i, d] of [0.24, 0.152, 0.053].entries()) {
        const start = t + [0, 0.355, 0.66][i]
        hiss(start, d, 0.36 - i * 0.039, 0.34)
        burst(start, d, 0.075, 1078, 1046, 0.012, 0.52)
      }
      break
    case 'visitor':
      burst(t, 0.78, 0.148, 278, 1340, 0.18, 0.69)
      burst(t + 0.025, 0.79, 0.132, 283, 1390, 0.15, 0.88)
      hiss(t + 0.28, 0.56, 0.2, 0.17)
      break
    case 'work':
      part(2, t, 0.75, 1.62, 0.46)
      for (let i = 0; i < 6; i++) burst(t + i * 0.13, 0.108, 0.17, 163, 105, 0.006, 2.5)
      break
    case 'mine':
    case 'mined':
    case 'paired': {
      // Cutter head bites, pulls gravel and loses torque. The last few
      // impacts bunch together as the bit breaks through the seam.
      const d = kind === 'paired' ? 0.41 : kind === 'mined' ? 0.52 : 0.81
      part(2, t, d, 0.89, 0.43, 0.11)
      for (const a of [0, 0.31, 0.57, 0.73, 0.86]) {
        const start = t + a * d
        burst(start, 0.112, 0.28, 154, 53, 0.004, 3)
        hiss(start, 0.088, 0.22, 0.17)
      }
      if (kind === 'paired') {
        hiss(t + 0.43, 0.39, 0.19, 0.6)
        burst(t + 0.43, 0.39, 0.19, 680, 1210, 0.06, 0.48)
      }
      if (kind === 'mined') {
        part(3, t + 0.55, 0.245, 1.16, 0.42)
        burst(t + 0.56, 0.29, 0.26, 842, 768, 0.003, 3.1)
      }
      break
    }
    case 'refine':
    case 'refined': {
      // Two resonant streams of vapour settle into a single glassy whine.
      const d = kind === 'refine' ? 0.82 : 0.51
      hiss(t, d, 0.17, 0.64)
      burst(t, d, 0.128, 632, 1110, 0.136, 0.33)
      burst(t, d, 0.093, 1420, 1118, 0.084, 0.44)
      if (kind === 'refined') {
        part(3, t + 0.54, 0.22, 1.42, 0.34)
        burst(t + 0.55, 0.32, 0.22, 1584, 1560, 0.002, 4.7)
      }
      break
    }
    case 'volley':
      // The bolt seats before the recoil. Leave the forward half of the
      // sound dry, with a much softer reflected tail. There is no hit cue.
      part(3, t, 0.096, 1.6, 0.3, 0.052)
      burst(t, 0.065, 0.145, 710, 230, 0.003, 1.4)
      hiss(t + 0.082, 0.147, 0.19, 0.72)
      burst(t + 0.079, 0.51, 0.352, 189, 40, 0.006, 3.9)
      burst(t + 0.092, 0.29, 0.167, 385, 84, 0.007, 4.6)
      part(0, t + 0.144, 0.33, 1.74, 0.154)
      hiss(t + 0.334, 0.41, 0.167, 0.2)
      part(3, t + 0.441, 0.32, 0.63, 0.097)
      break
    case 'raid':
    case 'raidWon':
    case 'raidLost':
      // Two launches. Only a confirmed report closes the pair.
      for (const start of [t, t + 0.238]) {
        hiss(start, 0.165, 0.26, 0.31)
        burst(start, 0.17, 0.214, 126, 970, 0.018, 0.7)
        part(1, start, 0.146, 0.96, 0.32)
      }
      if (kind === 'raidWon') {
        part(3, t + 0.474, 0.31, 1.12, 0.42)
        burst(t + 0.48, 0.35, 0.218, 524, 1034, 0.014, 0.65)
      } else if (kind === 'raidLost') {
        hiss(t + 0.464, 0.31, 0.27, 0.44)
        burst(t + 0.462, 0.39, 0.36, 316, 45, 0.012, 0.88)
      } else part(0, t + 0.405, 0.44, 1.66, 0.29)
      break
    case 'generation':
      part(0, t, 0.76, 1.23, 0.31)
      burst(t, 0.8, 0.149, 70, 264, 0.17, 0.3)
      burst(t, 0.8, 0.111, 72, 262, 0.12, 0.24)
      break
    case 'stalled':
      part(2, t, 0.18, 1.42, 0.43)
      burst(t, 0.18, 0.19, 161, 113, 0.003, 1.5)
      hiss(t + 0.19, 0.105, 0.29, 0.5)
      burst(t + 0.37, 0.22, 0.254, 96, 59, 0.01, 2.4)
      break
    case 'recovery':
      // Two resonances converge, then ring together. No approach motion.
      layer(t, 0.84, (s) => {
        const phase = tau * (534 * s - 22 * (1 - Math.exp(-s * 9)))
        const glow = Math.sin(phase) + 0.49 * Math.sin(phase * 2.004) + 0.28 * Math.sin(phase * 3.01)
        return 0.14 * glow * pad(s, 0.84, 0.081, 0.36) * Math.exp(-s * 1.48)
      })
      burst(t + 0.109, 0.69, 0.083, 542, 532, 0.073, 1.15)
      break
    case 'done':
      part(3, t, 0.31, 0.86, 0.47)
      burst(t + 0.04, 0.76, 0.161, 1093, 1084, 0.007, 5.5)
      burst(t + 0.038, 0.79, 0.071, 1674, 1669, 0.006, 6.2)
      break
    case 'damage':
      for (const start of [t, t + 0.215, t + 0.43]) {
        hiss(start, 0.128, 0.32, 0.44)
        burst(start, 0.187, 0.3, 205, 68, 0.003, 2.55)
        part(3, start, 0.185, 0.55, 0.38, 0.038)
      }
      break
    case 'fleet':
    case 'arrival':
      part(0, t, 0.74, 1.6, 0.32)
      burst(t, 0.74, 0.21, kind === 'fleet' ? 230 : 812, kind === 'fleet' ? 812 : 230, 0.085, 1.2)
      if (kind === 'arrival') part(3, t + 0.58, 0.25, 1, 0.29)
      break
  }
  // Keep clicks below full scale even if a transient in the sample lines up
  // with the peak of a second layer.
  for (let i = 0; i < frames.length; i++) frames[i] = Math.tanh(frames[i] * 1.23) * 0.88
  return frames
}

// This background layer represents sustained power draw. A job's onset,
// failure and completion are separate foreground sounds. Collapse large
// groups into eight spatial regions so growth needn't mean more loudness.
export type Process = 'mine' | 'refine' | 'raid'
export type Motor = { slot: number; rigs: number; working: boolean; reserve: number } & Partial<
  Record<Process, number>
>
export const processes: Process[] = ['mine', 'refine', 'raid']

// Continuous, unpitched mechanical beds. Each process plays at most once
// on either side. The vector sum of the gains is bounded as bodies join.
export function processField(motors: Motor[], attention: number[] = []) {
  const voices = new Map<string, { kind: Process; pan: number; level: number; speed: number }>()
  const focus = new Set(attention)
  for (const motor of motors) {
    const pan = bearing(motor.slot)
    for (const kind of processes) {
      const activity = clamp(motor[kind] || 0)
      if (!activity) continue
      const close = focus.has(motor.slot)
      const weight = (activity * (!focus.size ? 1 : close ? 2.4 : 0.27)) ** 2
      const key = kind + (pan < 0 ? 'L' : 'R')
      const group = voices.get(key) ?? { kind, pan: 0, level: 0, speed: 0 }
      group.pan += pan * weight
      group.speed += (0.86 + 0.2 * activity + 0.04 * Math.abs(pan)) * weight
      group.level += weight
      voices.set(key, group)
    }
  }
  const norm = Math.max(
    1,
    motors.length,
    [...voices.values()].reduce((n, g) => n + g.level, 0),
  )
  for (const voice of voices.values()) {
    voice.pan /= voice.level
    voice.speed /= voice.level
    voice.level = 0.29 * Math.sqrt(voice.level / norm)
  }
  return voices
}

// A deterministic texture loop for each process. No location marks or
// success latches in this layer. A job can sit here without completing.
export function processLoop(kind: Process) {
  const pcm = new Float32Array(Math.floor(rate * 3.71))
  let seed = 517,
    slow = 0,
    fast = 0,
    energy = 0
  for (let i = 0; i < pcm.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    slow += 0.047 * (noise - slow)
    fast += 0.29 * (noise - fast)
    const s = i / rate
    const phase = s + Math.sin(6.7 * s) * 0.021
    // A bit dragging through stone, pressurised vapour, a double engine pass.
    const value =
      kind === 'mine'
        ? (fast - slow) * (0.18 + Math.max(0, Math.cos(phase * 39)) ** 4) + slow * Math.sin(s * 565)
        : kind === 'refine'
          ? (noise - fast) * (0.4 + 0.17 * Math.sin(4.3 * s) + 0.025 * Math.sin(221 * s)) + fast * 0.25
          : (slow + 0.1 * Math.sin(495 * s + 44 * Math.sin(s * 6))) * (0.26 + Math.max(0, Math.cos(s * 6)) ** 3)
    pcm[i] = value * pad(s, pcm.length / rate, 0.06, 0.08)
    energy += pcm[i] ** 2
  }
  const gain = 0.134 / Math.sqrt(energy / pcm.length)
  for (let i = 0; i < pcm.length; i++) pcm[i] = Math.tanh(pcm[i] * gain)
  return pcm
}
export function motorField(bodies: Motor[]) {
  const groups = new Map<
    number,
    { pan: number; weight: number; level: number; pressure: number; speed: number }
  >()
  for (const b of bodies) {
    const pan = bearing(b.slot)
    const region = Math.round((pan + 1) * 3.5)
    const g = groups.get(region) ?? { pan: 0, weight: 0, level: 0, pressure: 0, speed: 0 }
    const gain = b.working ? 0.27 : b.rigs > 1 ? 0.21 : b.rigs ? 0.16 : 0.052
    const weight = gain * gain
    g.pan += pan * weight
    g.weight += weight
    g.speed += (0.72 + region * 0.028 + b.rigs * 0.18 + (b.working ? 0.47 : 0)) * weight
    g.pressure += clamp(1 - b.reserve / 500) * weight
    groups.set(region, g)
  }
  for (const g of groups.values()) {
    g.level = Math.sqrt(g.weight / Math.max(1, bodies.length))
    g.pan /= g.weight
    g.speed /= g.weight
    g.pressure /= g.weight
  }
  return groups
}
export function rotor(bank: Texture) {
  const pcm = bank[0]
  const overlap = Math.floor(0.14 * rate)
  const loop = pcm.slice(overlap)
  for (let i = 0; i < overlap; i++) {
    const t = (i / overlap) * Math.PI * 0.5
    const j = loop.length - overlap + i
    loop[j] = loop[j] * Math.cos(t) + pcm[i] * Math.sin(t)
  }
  return loop
}
