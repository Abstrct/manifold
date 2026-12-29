import type { Mix } from './hearing'
import { bearing, sampleRate, taps } from './sonify'

export type DreamVoice = {
  slot: number
  state: 'mine' | 'refine' | 'build' | 'rest' | 'ready' | 'blocked' | 'lost' | 'visitor' | 'credit'
  load: number
  capacity: number
}
type State = DreamVoice['state']
const tau = 2 * Math.PI
const period = 5.6
const swell = (turn: number) => 0.5 - 0.5 * Math.cos(tau * turn)

// A noise-driven resonator gives the chassis a soft, shifting purr. The second
// band is air passing a valve. Work changes the movement of the valve rather
// than triggering an alert. A lost hand only has a sound in memory.
const timbre: Record<State, { hz: number; air: number; level: number }> = {
  mine: { hz: 89, air: 0.34, level: 0.64 },
  refine: { hz: 146, air: 0.98, level: 0.58 },
  build: { hz: 117, air: 0.54, level: 0.61 },
  rest: { hz: 76, air: 0.32, level: 0.26 },
  ready: { hz: 108, air: 0.36, level: 0.4 },
  blocked: { hz: 68, air: 0.26, level: 0.32 },
  lost: { hz: 62, air: 1, level: 0 },
  visitor: { hz: 186, air: 0.48, level: 0.5 },
  credit: { hz: 165, air: 0.66, level: 0.45 },
}

export function dreamPCM(state: State, mark = 0) {
  const { hz, air } = timbre[state]
  const length = Math.round((mark ? 1.65 : period) * sampleRate)
  const overlap = mark ? 0 : Math.round(0.35 * sampleRate)
  const pcm = new Float32Array(length + overlap)
  let seed = 7149 + hz,
    position = 0,
    velocity = 0,
    wind = 0,
    low = 0,
    veil = 0
  for (let i = 0; i < pcm.length; i++) {
    const t = i / sampleRate
    const turn = t / (mark ? 1.65 : period)
    const breath = swell(turn)
    let gate = 0.44 + 0.56 * breath
    let speed = 0.96 + 0.08 * breath
    switch (state) {
      case 'mine':
        // A porous wheel taking successive bites of stone.
        gate *= 0.43 + 0.57 * swell(6.4 * t + 0.64 * breath) ** 2
        break
      case 'refine':
        speed += 0.35 * breath
        break
      case 'build':
        gate *= 0.36 + 0.64 * swell(1.12 * t) * swell(3.36 * t)
        break
      case 'ready':
        gate = 0.62 + 0.33 * swell(1.7 * t)
        break
      case 'blocked':
        gate *= 0.15 + 0.85 * swell(0.98 * t) ** 3
        break
      case 'lost':
        gate *= Math.max(0, 1 - t)
        break
      case 'visitor':
        gate = 0.31 + 0.69 * swell(1.54 * t + 0.6 * breath)
        speed -= 0.42 * breath
        break
      case 'credit':
        gate *= 0.48 + 0.52 * swell(2 * turn)
        speed += 0.25 * swell(2 * turn)
    }
    if (mark) {
      // Keep the daytime one/two/three mark, stretched into rounded puffs.
      const pulse = t / 0.17
      gate = pulse < mark ? 0.74 * swell(pulse) : gate * Math.min(1, pulse - mark, (1.65 - t) / 0.45)
    }
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    const rate = (tau * hz * speed) / sampleRate
    velocity += rate * (noise - position - 0.27 * velocity)
    position += rate * velocity
    wind += 0.095 * (noise - wind)
    low += 0.021 * (wind - low)
    veil += 0.14 * (wind - low - veil)
    pcm[i] = gate * 0.34 * Math.tanh(3.8 * (velocity * (1 - air * 0.54) + air * veil))
  }
  // The tail passes through the loop boundary before dissolving into its head.
  for (let i = 0; i < overlap; i++) {
    const angle = (i * Math.PI) / (2 * overlap)
    pcm[i] = pcm[i + length] * Math.cos(angle) + pcm[i] * Math.sin(angle)
  }
  return pcm.subarray(0, length)
}

type Strand = {
  slot: number
  state: State
  source: AudioBufferSourceNode
  gain: GainNode
  pan: StereoPannerNode
  level: number
  width: number
  rate: number
}

// All movement lives on the audio clock. No UI timer or recurring note queue
// is required to keep 33 asynchronous voices breathing together.
export class NightField {
  private loops = new Map<number, Strand>()
  private buffers = new Map<string, AudioBuffer>()
  private memory?: Strand
  private breath?: { oscillator: OscillatorNode; depth: GainNode }
  private field: GainNode

  constructor(
    private ctx: AudioContext,
    private master: GainNode,
  ) {
    this.field = ctx.createGain()
    this.field.connect(master)
  }

  private strand(slot: number, state: State, mix: Mix, mark = 0): Strand {
    const ctx = this.ctx
    const key = state + '/' + mark
    let buffer = this.buffers.get(key)
    if (!buffer) {
      const pcm = dreamPCM(state, mark)
      buffer = ctx.createBuffer(1, pcm.length, sampleRate)
      buffer.getChannelData(0).set(pcm)
      this.buffers.set(key, buffer)
    }
    const source = ctx.createBufferSource(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner()
    source.buffer = buffer
    source.loop = !mark
    gain.gain.value = 0
    pan.pan.value = bearing(slot) * mix.width
    source
      .connect(gain)
      .connect(pan)
      .connect(mark ? this.master : this.field)
    source.onended = () => {
      if (this.memory?.source === source) this.memory = undefined
      source.disconnect()
      gain.disconnect()
      pan.disconnect()
    }
    return { slot, state, source, gain, pan, level: 0, width: mix.width, rate: 1 }
  }

  private fade(voice: Strand, seconds: number) {
    const now = this.ctx.currentTime
    voice.gain.gain.setTargetAtTime(0, now, seconds)
    voice.source.stop(now + 7 * seconds)
  }

  update(hands: readonly DreamVoice[] | null, mix: Mix) {
    if (!hands?.length && !this.loops.size && !this.memory) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const live = new Map((hands ?? []).filter((h) => h.state !== 'lost').map((h) => [h.slot, h]))
    for (const [slot, voice] of this.loops) {
      if (voice.state === live.get(slot)?.state) continue
      this.fade(voice, 0.48)
      this.loops.delete(slot)
    }
    if (this.memory) {
      if (hands === null) this.stopRecall()
      else this.memory.pan.pan.setTargetAtTime(bearing(this.memory.slot) * mix.width, now, 0.15)
    }
    if (!hands || !live.size) {
      this.breath?.depth.gain.setTargetAtTime(0, now, 0.2)
      this.breath?.oscillator.stop(now + 1.5)
      this.breath = undefined
      return
    }
    if (!this.breath) {
      const oscillator = ctx.createOscillator(),
        depth = ctx.createGain()
      oscillator.frequency.value = 1 / 8.4
      depth.gain.value = 0
      depth.gain.setTargetAtTime(0.18, now, 0.4)
      oscillator.connect(depth).connect(this.field.gain)
      oscillator.onended = () => {
        oscillator.disconnect()
        depth.disconnect()
      }
      oscillator.start()
      this.breath = { oscillator, depth }
    }
    // Don't boost the remaining motors when another hand disappears.
    const scale = mix.ambience / Math.sqrt(Math.max(4, hands.length))
    for (const { slot, state, load, capacity } of live.values()) {
      let voice = this.loops.get(slot)
      const pressure = capacity > 0 && Number.isFinite(load) ? Math.min(1, Math.max(0, load / capacity)) : 0
      const rate = (0.88 + ((slot * 0.13197) % 0.18) + pressure * 0.09) * mix.warmth
      const level = timbre[state].level * (0.78 + pressure * 0.22) * scale
      if (!voice) {
        voice = this.strand(slot, state, mix)
        voice.source.playbackRate.value = rate
        voice.source.start(now, period * ((slot * 0.618034) % 1))
        this.loops.set(slot, voice)
      } else if (voice.rate !== rate) {
        voice.source.playbackRate.setTargetAtTime(rate, now, 0.75)
      }
      // Hash counts can update much faster than the machinery changes. Don't
      // enqueue another 99 ramps on every unchanged reading overnight.
      if (voice.width !== mix.width) voice.pan.pan.setTargetAtTime(bearing(slot) * mix.width, now, 0.28)
      if (voice.level !== level) voice.gain.gain.setTargetAtTime(level, now, 0.58)
      voice.rate = rate
      voice.width = mix.width
      voice.level = level
    }
  }

  stopRecall() {
    if (this.memory) this.fade(this.memory, 0.075)
    this.memory = undefined
  }

  recall(slot: number, state: State, mix: Mix) {
    this.stopRecall()
    const voice = this.strand(slot, state, mix, taps(slot))
    voice.gain.gain.value = 0.54
    voice.source.playbackRate.value = mix.pitch
    voice.source.start()
    this.memory = voice
  }
}
