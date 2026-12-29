import { sound, type Mix } from './hearing'
import type { Aperture, Cell, Dayprint, Motors } from './eclipse'

// Every hour is compressed to the same duration, including those with no
// reading. Mechanical impacts use pressure and rotor speed, without pitches
// for individual bodies. Pan is redundant with the three different textures.
export const slice = 300
export const totality = 24 * slice
export const duration = totality + 3900
const rate = 24000
export const touch: Record<Aperture, number[]> = {
  work: [14],
  lost: [8, 85, 8],
  danger: [38, 36, 38, 36, 38],
  rest: [60, 130, 24],
}

export function trace(cell: Cell, hands: number, width: number, day?: Dayprint) {
  const length = ((day ? duration : 620) * rate) / 1000
  const l = new Float32Array(length),
    r = new Float32Array(length)
  let seed = 35
  function rustle() {
    seed = (Math.imul(seed, 48271) + 132) | 0
    return seed / 2147483648
  }
  function grain(start: number, ms: number, pan: number, signal: (seconds: number, phase: number) => number) {
    const count = Math.floor((ms * rate) / 1000)
    const offset = Math.floor((start * rate) / 1000)
    for (let i = 0; i < count && offset + i < length; i++) {
      const t = i / count
      const sample = signal(i / rate, t) * Math.min(t * 35, 1, (1 - t) * 5)
      l[i + offset] += sample * (1 - width * pan * 0.7)
      r[i + offset] += sample * (1 + width * pan * 0.7)
    }
  }
  function pulse(at: number) {
    for (const [delay, g] of [
      [0, 0.34],
      [190, 0.18],
    ]) {
      grain(at + delay, 195, 0, (s, t) => g * Math.exp(-t * 4.5) * Math.sin(6.28 * s * (112 - 54 * t)))
    }
  }
  function staticEdge(at: number, ms: number) {
    grain(at, ms, 0, (s, t) => rustle() * 0.075 * Math.sin(Math.PI * t) * (1 + Math.sin(s * 110)))
  }
  function motors(at: number, v: Motors) {
    for (let k = 0; k < 3; k++) {
      if (!v[k]) continue
      const pressure = Math.min(1, (v[k] * 3) / hands)
      const count = Math.ceil(pressure * 4)
      for (let i = 0; i < count; i++) {
        let low = 0
        grain(at + (i * 185) / count, 115, (k - 1) * 0.86, (s, t) => {
          low += (0.055 + 0.065 * k) * (rustle() - low)
          const blade = Math.pow(0.5 + 0.5 * Math.cos(s * ([103, 237, 404][k] + pressure * 120)), 3)
          const shaft = Math.sin(s * (720 + 710 * k + 250 * pressure + 90 * t))
          return (0.4 + pressure * 0.6) * Math.exp(-t * 3.3) * (0.52 * low * (1 + blade) + 0.084 * shaft)
        })
      }
    }
  }
  if (day) {
    day.forEach((v, i) => (v ? motors(i * slice, v) : staticEdge(i * slice, 62)))
    for (let ms = 115; ms < duration - 420; ms += 1050) pulse(ms)
  } else if (cell.state === 'danger') {
    for (const at of [0, 138, 276])
      grain(at, 118, 0, (s, t) => 0.14 * Math.tanh(2 * Math.sin(s * (2200 + 1250 * t))) * (1 - t))
  } else if (cell.state === 'lost') {
    staticEdge(0, 180)
    staticEdge(320, 160)
  } else if (cell.state === 'rest') pulse(0)
  else motors(0, cell.motors)
  return [l, r]
}

// Use the shared output so master level, mono and mute always apply. This
// source has no connection to the live cue queue, and never clears it.
export function speak(cell: Cell, hands: number, mix: Mix, day?: Dayprint, offset = 0) {
  const ctx = sound.ctx
  const master = sound.outer
  if (!ctx || !master || !mix.active || !mix.level) return
  const samples = trace(cell, hands, mix.mono ? 0 : mix.width, day)
  const source = ctx.createBufferSource()
  const buffer = ctx.createBuffer(2, samples[0].length, rate)
  samples.forEach((v, i) => buffer.copyToChannel(v, i))
  source.buffer = buffer
  const out = ctx.createGain()
  source.connect(out).connect(master)
  source.onended = () => {
    source.disconnect()
    out.disconnect()
  }
  source.start(0, offset / 1000)
  return () => {
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.006)
    source.stop(ctx.currentTime + 0.04)
  }
}
