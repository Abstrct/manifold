// A foreign instrument gets its own clock. It never takes a position in
// the hand array or inherits the pitch, tempo or pauses of the local motors.
import type { Signal } from './contact'
export const rate = 32000
export const tide = 2.719
export const edges = [0.027, 0.223, 0.713]
export type Sounding = Signal | 'tide' | 'presence'
export function remotePCM(k: Sounding) {
  const y = new Float32Array(Math.round((k === 'tide' || k === 'presence' ? tide : 1.85) * rate))
  let seed = 178
  const slip = (start: number, d: number, f: number, bend: number, g: number, rough: number, attack = 0.018) => {
    let angle = 0,
      prev = 0
    for (let i = 0; i < Math.floor(d * rate); i++) {
      const x = i / (d * rate),
        t = i / rate
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const n = seed / 2147483648 - 1
      prev += 0.31 * (n - prev)
      const env = Math.min(1, t / attack) ** 2 * (1 - x) ** 2
      const tooth = Math.sin(angle) + 0.18 * Math.sin(2.76 * angle) + 0.1 * Math.sin(4.3 * angle)
      const scrape = 0.58 + 0.42 * Math.sin(t * 2 * Math.PI * (21 - 12 * x))
      const osc = tooth * (1 - rough) + rough * (n - prev) * scrape
      y[Math.round(start * rate) + i] += osc * env * g
      angle += (Math.PI * 2 * (f + bend * (1 - (1 - x) ** 2) + 8 * Math.sin(t * 31))) / rate
    }
  }
  if (k === 'quiet') return y
  if (k === 'presence') {
    // A single swell locates a stationary ship. No movement transients.
    slip(0.03, 2.52, 197, -64, 0.42, 0.12, 0.64)
    slip(0.33, 2.1, 561, -217, 0.2, 0.43, 0.58)
  } else if (k === 'return' || k === 'clear') {
    slip(0, 1.46, 481, -406, 0.44, 0.28, 0.06)
    slip(0.216, 1.53, 151, -111, 0.42, 0.28, 0.28)
  } else if (k === 'call') {
    slip(0.01, 0.34, 117, 180, 0.44, 0.25)
    slip(0.41, 0.51, 180, 87, 0.45, 0.26)
  } else if (k === 'uncertain') {
    for (const t of [0.008, 0.37]) slip(t, 0.19, 0, 0, 0.47, 1)
  } else {
    const size = k === 'tide' ? 0.58 : 1
    for (const [i, a] of edges.entries()) {
      slip(a, 0.16, 582 - i * 101, 197, 0.51 * size, 0.32, 0.005)
      slip(a, 0.3, 150 + i * 18, -45, 0.41 * size, 0.26)
    }
    slip(0.374, 1.43, 122, k === 'answer' ? 461 : 277, 0.39 * size, 0.23, 0.31)
    slip(0.68, 1.1, 53, 16, 0.58 * size, 0.19, 0.062)
    slip(0.76, 0.96, 940, -380, 0.26 * size, 0.71, 0.12)
    if (k === 'tide') slip(1.36, 1.31, 220, -147, 0.28, 0.61, 0.44)
  }
  return y
}

export class RemoteVoice {
  private active = new Set<AudioBufferSourceNode>()
  private loop?: AudioBufferSourceNode
  private closed = false
  private loopKind?: Sounding
  private buzzingUntil = 0
  private gain: GainNode
  private buffers = new Map<Sounding, AudioBuffer>()
  constructor(
    private ctx: AudioContext,
    master: AudioNode,
  ) {
    this.gain = ctx.createGain()
    this.gain.connect(master)
  }
  level(urgent: boolean) {
    this.gain.gain.setTargetAtTime(urgent ? 0.13 : 1, this.ctx.currentTime, 0.03)
  }
  play(k: Sounding, width = 1, haptic = false) {
    if (this.closed) return
    const looping = k === 'tide' || k === 'presence'
    if (looping) {
      if (this.loopKind === k && this.loop) return
      this.rest()
      this.loopKind = k
    }
    const s = this.ctx.createBufferSource(),
      pan = this.ctx.createStereoPanner(),
      now = this.ctx.currentTime
    let b = this.buffers.get(k)
    if (!b) {
      const pcm = remotePCM(k)
      b = this.ctx.createBuffer(1, pcm.length, rate)
      b.getChannelData(0).set(pcm)
      this.buffers.set(k, b)
    }
    s.buffer = b
    pan.pan.value = width * (k === 'call' ? -0.78 : k === 'uncertain' ? 0 : 0.91)
    if (k === 'visitor' || k === 'answer') {
      pan.pan.setValueAtTime(width * 0.96, now)
      pan.pan.linearRampToValueAtTime(width * 0.24, now + 1.48)
    }
    if (looping) {
      this.loop = s
      s.loop = true
    }
    if (haptic && !looping && k !== 'quiet') {
      const pattern = k === 'visitor' || k === 'answer' ? [46, 150, 38, 452, 169] : [57]
      if (navigator.vibrate?.(pattern)) this.buzzingUntil = Date.now() + pattern.reduce((a, b) => a + b)
    }
    s.connect(pan).connect(this.gain)
    this.active.add(s)
    s.onended = () => {
      this.active.delete(s)
      s.disconnect()
      pan.disconnect()
    }
    s.start(now + 0.009)
  }
  rest() {
    if (this.loop) {
      this.loop.stop()
      this.loop = undefined
    }
  }
  close() {
    if (this.closed) return
    this.closed = true
    if (Date.now() < this.buzzingUntil) navigator.vibrate?.(0)
    this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.009)
    for (const s of this.active) s.stop(this.ctx.currentTime + 0.052)
    this.active.clear()
    window.setTimeout(() => this.gain.disconnect(), 100)
  }
}
