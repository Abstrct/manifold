import { words, type Gate, type Trace } from './crossing'

let file: Promise<ArrayBuffer> | undefined, voice: Promise<AudioBuffer> | undefined
export function preloadThoughts() {
  if (!file)
    file = fetch(import.meta.env.BASE_URL + 'sound/crossing.mp3').then((r) => {
      if (!r.ok) throw Error()
      return r.arrayBuffer()
    })
  file.catch(() => {
    file = undefined
  })
}
function thoughts(ctx: AudioContext) {
  preloadThoughts()
  if (!voice) voice = file!.then((f) => ctx.decodeAudioData(f.slice(0)))
  voice.catch(() => {
    voice = undefined
  })
  return voice
}
type Effect = Gate | Trace | 'open' | 'fold' | 'pulse' | 'deadline' | 'answer' | 'tick'
export class DreamSound {
  private level: GainNode
  private dead = false
  private speaking = 0
  private width: number
  private urgent = false
  private sources = new Set<AudioScheduledSourceNode>()
  private air: GainNode
  private bottom: BiquadFilterNode
  constructor(
    private ctx: AudioContext,
    outer: AudioNode,
    width = 1,
  ) {
    this.width = width
    this.level = ctx.createGain()
    this.level.connect(outer)
    void thoughts(ctx)
    const noise = ctx.createBuffer(2, ctx.sampleRate * 3, ctx.sampleRate)
    for (let i = 0; i < 2; i++) {
      const y = noise.getChannelData(i)
      for (let j = 0; j < y.length; j++) y[j] = Math.random() * 2 - 1
    }
    const wind = ctx.createBufferSource()
    wind.buffer = noise
    wind.loop = true
    this.air = ctx.createGain()
    this.air.gain.value = 0
    this.bottom = ctx.createBiquadFilter()
    this.bottom.type = 'lowpass'
    this.bottom.Q.value = 6
    this.bottom.frequency.value = 130
    wind.connect(this.bottom).connect(this.air).connect(this.level)
    this.run(wind, ctx.currentTime)
  }
  private run(s: AudioScheduledSourceNode, t: number) {
    this.sources.add(s)
    s.onended = () => {
      s.disconnect()
      this.sources.delete(s)
    }
    s.start(t)
  }
  hush(urgent: boolean) {
    if (this.urgent === urgent) return
    this.urgent = urgent
    this.level.gain.setTargetAtTime(urgent ? 0.14 : 1, this.ctx.currentTime, 0.032)
  }
  reach(open: boolean, rest = false) {
    this.bottom.frequency.setTargetAtTime(open ? 625 : 140, this.ctx.currentTime, 0.18)
    this.air.gain.setTargetAtTime(rest ? 0.02 : open ? 0.192 : 0.29, this.ctx.currentTime, 0.14)
  }
  speak(id: number) {
    const k = ++this.speaking
    if (id < 0 || !words[id]) return
    const [start, end] = words[id],
      ctx = this.ctx
    thoughts(ctx)
      .then((buffer) => {
        if (this.dead || this.speaking !== k) return
        const s = ctx.createBufferSource()
        s.buffer = buffer
        this.sources.add(s)
        s.onended = () => {
          this.sources.delete(s)
          s.disconnect()
        }
        s.connect(this.level)
        s.start(ctx.currentTime + 0.012, Math.max(0, start - 0.11), end - start + 0.34)
      })
      .catch(() => {})
  }
  // Frequency sweeps convey direction even in mono. The same aperture that
  // drives the ink controls the cutoff of the rushing air between signals.
  play(kind: Effect, level = 1, haptic = false) {
    if (this.dead) return
    const ctx = this.ctx,
      now = ctx.currentTime + 0.008
    const sweep = (
      when: number,
      hz: number,
      to: number,
      span: number,
      g: number,
      pan = 0,
      rough = false,
      attack = 0.018,
    ) => {
      const o = ctx.createOscillator(),
        v = ctx.createGain(),
        p = ctx.createStereoPanner(),
        at = now + when
      o.type = rough ? 'triangle' : 'sine'
      o.frequency.setValueAtTime(hz, at)
      o.frequency.exponentialRampToValueAtTime(to, at + span)
      v.gain.setValueAtTime(0, at)
      v.gain.linearRampToValueAtTime(g * level, at + attack)
      v.gain.exponentialRampToValueAtTime(0.0001, at + span)
      p.pan.value = this.width * pan
      o.connect(v).connect(p).connect(this.level)
      this.run(o, at)
      o.stop(at + span + 0.01)
    }
    if (kind === 'spark' || kind === 'voice') {
      for (let i = 0; i < 3; i++) {
        sweep(i * 0.146, 355 + i * 172, 501 + i * 216, 0.57, 0.32, i * 0.62 - 0.62, false, 0.044)
        sweep(i * 0.146, 710 + i * 344, 1002 + i * 432, 0.43, 0.078, 0.6 - i * 0.6)
      }
    }
    if (kind === 'storm' || kind === 'voice') {
      for (let i = 0; i < 2; i++) {
        sweep(i * 0.304, 216 - i * 60, 38, 0.74, 0.44, i - 0.5, true, 0.044)
        for (let j = 0; j < 5; j++)
          sweep(i * 0.304 + 0.021, 360 - i * 122 + j * 5, 42, 0.63, 0.082, 0.85 - 0.4 * j, true, 0.084)
      }
    }
    if (haptic && !this.urgent) {
      if (kind === 'spark') navigator.vibrate?.([26, 98, 28, 98, 35])
      if (kind === 'storm') navigator.vibrate?.([147, 104, 156])
      if (kind === 'torn') navigator.vibrate?.([194])
    }
    if (kind === 'pulse' || kind === 'deadline') {
      sweep(0, 103, 41, 0.5, 0.37)
      if (kind === 'pulse') sweep(0.176, 81, 44, 0.3, 0.29)
    }
    if (kind === 'open' || kind === 'fold') {
      const open = kind === 'open'
      for (const p of [-1, 1]) sweep(0, open ? 112 : 237, open ? 372 : 71, 0.31, 0.142, p * 0.76, true, 0.06)
    }
    if (kind === 'tick') sweep(0, 278, 136, 0.145, 0.28)
    if (kind === 'torn') {
      sweep(0.01, 115, 26, 0.86, 0.65)
      for (let j = 0; j < 13; j++) sweep(j * 0.013, 580 - j * 26, 51, 0.31, 0.132, 0.9 - j * 0.15, true, 0.006)
    }
    if (kind === 'sheltered' || kind === 'sealed') {
      sweep(0, 96, 61, 0.68, 0.49)
      sweep(0.09, 131, 67, 0.43, 0.18)
    }
    if (kind === 'missed') sweep(0, 704, 201, 0.63, 0.16, -0.6, false, 0.084)
    if (kind === 'caught' || kind === 'answer' || kind === 'shared') {
      const far = kind === 'answer'
      sweep(0, 169, 60, 0.72, 0.44)
      for (let i = 0; i < 8; i++) {
        const f = (far ? 422 : 642) + i * 6.1
        sweep(i * 0.036, f, f * (far ? 0.68 : 1.7), 0.8, 0.071, ((i % 2 ? 1 : -1) * i) / 8, false, 0.052)
      }
    }
  }
  close() {
    if (this.dead) return
    this.dead = true
    const t = this.ctx.currentTime
    this.level.gain.setTargetAtTime(0, t, 0.009)
    for (const s of this.sources) s.stop(t + 0.05)
    setTimeout(() => this.level.disconnect(), 100)
  }
}
