import type { Mix } from './hearing'
import { bearing, sampleRate, taps } from './sonify'

export type Emphasis = 0 | 1 | 2 | 3
export type NightMix = { seconds: number; depth: number; rest: number; work: number }
export const usualNight: NightMix = { seconds: 8.4, depth: 0.18, rest: 1, work: 1 }
export function tuneNight(from: unknown): NightMix {
  const raw = from && typeof from === 'object' ? (from as Partial<NightMix>) : {}
  function range(key: keyof NightMix, min: number, max: number) {
    const value = raw[key]
    return value !== undefined && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : usualNight[key]
  }
  return {
    seconds: range('seconds', 5, 15),
    depth: range('depth', 0, 0.35),
    rest: range('rest', 0.1, 1),
    work: range('work', 0.1, 1),
  }
}

export type DreamVoice = {
  slot: number
  state:
    | 'mine'
    | 'refine'
    | 'build'
    | 'rest'
    | 'ready'
    | 'blocked'
    | 'lost'
    | 'visitor'
    | 'credit'
    | 'impact'
    | 'interruption'
  load: number
  capacity: number
  // Only attached while listening. Tuning never enters the stored watch.
  tuning?: NightMix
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
  impact: { hz: 222, air: 0.86, level: 0.35 },
  interruption: { hz: 94, air: 0.71, level: 0.34 },
}

export function dreamPCM(state: State, mark = 0, emphasis?: Emphasis) {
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
        gate *= Math.max(0, 1 - t / (emphasis ? 1.6 : 1))
        break
      case 'visitor':
        gate = 0.31 + 0.69 * swell(1.54 * t + 0.6 * breath)
        speed -= 0.42 * breath
        break
      case 'impact':
        speed *= 1.2 - 0.66 * turn
        gate *= 0.48 + 0.52 * swell(t * 19)
        break
      case 'interruption':
        speed *= 0.74 + 0.48 * swell(turn * 2)
        gate *= 0.25 + 0.75 * swell(t * 3)
        break
      case 'credit':
        gate *= 0.48 + 0.52 * swell(2 * turn)
        speed += 0.25 * swell(2 * turn)
    }
    if (mark) {
      // Keep the daytime one/two/three mark, stretched into rounded puffs.
      const pulse = t / 0.17
      gate = pulse < mark ? 0.74 * swell(pulse) : gate * Math.min(1, pulse - mark, (1.65 - t) / 0.45)
      // The first short puffs always identify the hand. Only a morning
      // gesture can ask for the longer, separated returns that follow.
      if (emphasis && pulse >= mark) {
        const returnAt = ((t - 0.65) / 0.9) * emphasis
        const rounded = returnAt <= 0 || returnAt >= emphasis ? 0 : swell(returnAt)
        gate = (0.43 + 0.4 * gate) * rounded
        if (state === 'interruption') gate *= 0.3 + 0.7 * swell(t * 13)
        if (state === 'impact') gate *= 0.52 + 0.48 * swell(t * 35)
      }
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

export function memoryTouch(slot: number, emphasis: Emphasis) {
  const count = taps(slot)
  const pattern = Array.from({ length: count }, () => [22, 148]).flat()
  if (emphasis) {
    pattern[pattern.length - 1] += 650 - 170 * count
    for (let i = 0; i < emphasis; i++) pattern.push(132, Math.round(900 / emphasis) - 132)
  }
  pattern.pop()
  return pattern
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
  private memory = new Set<Strand>()
  private breath?: { oscillator: OscillatorNode; depth: GainNode; seconds: number; amount: number }
  private field: GainNode

  constructor(
    private ctx: AudioContext,
    private master: GainNode,
  ) {
    this.field = ctx.createGain()
    this.field.connect(master)
  }

  private strand(slot: number, state: State, mix: Mix, mark = 0, emphasis?: Emphasis): Strand {
    const ctx = this.ctx
    const key = state + '/' + mark + '/' + (emphasis || 0)
    let buffer = this.buffers.get(key)
    if (!buffer) {
      const pcm = dreamPCM(state, mark, emphasis)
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
      for (const voice of this.memory) if (voice.source === source) this.memory.delete(voice)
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
    if (!hands?.length && !this.loops.size && !this.memory.size) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const live = new Map((hands ?? []).filter((h) => h.state !== 'lost').map((h) => [h.slot, h]))
    for (const [slot, voice] of this.loops) {
      if (voice.state === live.get(slot)?.state) continue
      this.fade(voice, 0.48)
      this.loops.delete(slot)
    }
    if (this.memory.size) {
      if (hands === null) this.stopRecall()
      else for (const v of this.memory) v.pan.pan.setTargetAtTime(bearing(v.slot) * mix.width, now, 0.15)
    }
    if (!hands || !live.size) {
      this.breath?.depth.gain.setTargetAtTime(0, now, 0.2)
      this.breath?.oscillator.stop(now + 1.5)
      this.breath = undefined
      return
    }
    const tuning = tuneNight(hands[0]?.tuning)
    if (!this.breath) {
      const oscillator = ctx.createOscillator(),
        depth = ctx.createGain()
      oscillator.frequency.value = 1 / tuning.seconds
      depth.gain.value = 0
      oscillator.connect(depth).connect(this.field.gain)
      oscillator.onended = () => {
        oscillator.disconnect()
        depth.disconnect()
      }
      oscillator.start()
      this.breath = { oscillator, depth, seconds: tuning.seconds, amount: -1 }
    }
    const breath = this.breath
    if (breath.seconds !== tuning.seconds) {
      breath.oscillator.frequency.setTargetAtTime(1 / tuning.seconds, now, 1.15)
      breath.seconds = tuning.seconds
    }
    if (breath.amount !== tuning.depth) {
      // Center and depth travel together. A deeper breath only lowers
      // the trough. Its crest can never amplify a motor above unity.
      this.field.gain.setTargetAtTime(1 - tuning.depth, now, 0.9)
      breath.depth.gain.setTargetAtTime(tuning.depth, now, 0.9)
      breath.amount = tuning.depth
    }
    // Don't boost the remaining motors when another hand disappears.
    const scale = mix.ambience / Math.sqrt(Math.max(4, hands.length))
    for (const { slot, state, load, capacity } of live.values()) {
      let voice = this.loops.get(slot)
      const pressure = capacity > 0 && Number.isFinite(load) ? Math.min(1, Math.max(0, load / capacity)) : 0
      const rate = (0.88 + ((slot * 0.13197) % 0.18) + pressure * 0.09) * mix.warmth
      const group = state === 'rest' || state === 'ready' ? tuning.rest : tuning.work
      const level = timbre[state].level * (0.78 + pressure * 0.22) * scale * group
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
    for (const v of this.memory) this.fade(v, 0.075)
    this.memory.clear()
  }

  // A single sweep of the affected bearings. A falling pressure sound
  // crosses the field. The whole group shares a ceiling.
  tide(slots: readonly number[], mix: Mix, timbre: 'mine' | 'refine' | 'rest' = 'rest') {
    this.stopRecall()
    const all = [...new Set(slots)].sort((a, b) => bearing(a) - bearing(b) || a - b)
    const size = Math.min(all.length, 8)
    const start = this.ctx.currentTime + 0.02
    for (let i = 0; i < size; i++) {
      const slot = all[Math.round((i * (all.length - 1)) / Math.max(1, size - 1))]
      const v = this.strand(slot, timbre, mix, 1)
      v.gain.gain.value = 0.49 / Math.sqrt(size)
      v.source.playbackRate.value = mix.pitch * (1.15 - i * 0.045)
      v.source.start(start + (1.08 * i) / Math.max(1, size - 1))
      this.memory.add(v)
    }
  }
  recall(slot: number, state: State, mix: Mix, emphasis?: Emphasis) {
    this.stopRecall()
    const voice = this.strand(slot, state, mix, taps(slot), emphasis)
    if (emphasis !== undefined && mix.haptics && mix.active && mix.level > 0)
      navigator.vibrate?.(memoryTouch(slot, emphasis).map((ms) => Math.round(ms / mix.pitch)))
    voice.gain.gain.value = 0.54
    voice.source.playbackRate.value = mix.pitch
    voice.source.start()
    this.memory.add(voice)
  }
}
