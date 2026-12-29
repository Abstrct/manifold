import { dreamPCM } from './dream-sound'
import { bearing, sampleRate, renderEffect } from './sonify'
import type { Palm } from './palm-sense'
import type { Mix } from './hearing'

type Texture = Palm['caught'][number]['state']
type Strand = {
  source: AudioBufferSourceNode
  gain: GainNode
  pan: StereoPannerNode
  state: Texture
  level: number
}
const seconds = 5.6
// A place where a sound ought to be. Air draws in, every answering
// voice recedes and the space after it stays open for one beat.
function inhale() {
  const pcm = new Float32Array(seconds * sampleRate)
  let wind = 0,
    dust = 0,
    seed = 71003
  for (let i = 0; i < pcm.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const t = i / sampleRate
    wind += 0.09 * (seed / 2147483648 - 1 - wind)
    dust += 0.012 * (wind - dust)
    const u = (t - 3.63) / 1.05
    if (u > 0 && u < 1) pcm[i] = (wind - dust) * u * u * Math.min(1, (1 - u) * 13) * 0.72
  }
  return pcm
}
function space() {
  const pcm = new Float32Array(seconds * sampleRate)
  for (let i = 0; i < pcm.length; i++) {
    const t = i / sampleRate
    pcm[i] = -Math.max(0, Math.min(1, (t - 3.72) / 0.93, (5.59 - t) / 0.42))
  }
  return pcm
}
const buffer = (ctx: AudioContext, pcm: Float32Array) => {
  const b = ctx.createBuffer(1, pcm.length, sampleRate)
  b.getChannelData(0).set(pcm)
  return b
}

// The ring is one small instrument per actual bearing. Keep the same
// running loop as fingers move so another touch cannot restart a hand.
export class PalmEar {
  private voices = new Map<number, Strand>()
  private shapes = new Map<Texture, AudioBuffer>()
  private master: GainNode
  private live: GainNode
  private space: GainNode
  private tide: AudioBufferSourceNode
  private start: number
  private tick?: AudioBufferSourceNode
  private nearest = ''
  private tapped = -1
  constructor(
    readonly ctx: AudioContext,
    output: AudioNode,
  ) {
    this.live = ctx.createGain()
    this.space = ctx.createGain()
    this.master = ctx.createGain()
    this.live.connect(this.master).connect(output)
    this.master.gain.value = 0
    this.space.gain.value = 0
    this.tide = ctx.createBufferSource()
    this.tide.buffer = buffer(ctx, space())
    this.tide.loop = true
    this.tide.connect(this.space).connect(this.live.gain)
    this.start = ctx.currentTime + 0.025
    this.tide.start(this.start)
    this.master.gain.setTargetAtTime(1, this.start, 0.09)
  }
  private loop(slot: number, state: Texture, mix: Mix) {
    const { ctx } = this
    const source = ctx.createBufferSource(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner()
    let pcm = this.shapes.get(state)
    if (!pcm) {
      pcm = buffer(ctx, state === 'absence' ? inhale() : dreamPCM(state))
      this.shapes.set(state, pcm)
    }
    source.buffer = pcm
    source.loop = true
    gain.gain.value = 0
    source
      .connect(gain)
      .connect(pan)
      .connect(state === 'absence' ? this.master : this.live)
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
      pan.disconnect()
    }
    pan.pan.value = mix.mono ? 0 : bearing(slot) * mix.width
    const start = Math.max(ctx.currentTime, this.start)
    source.start(
      start,
      state === 'absence' ? (start - this.start) % seconds : pcm.duration * ((slot * 0.618034) % 1),
    )
    return { source, gain, pan, state, level: 0 }
  }
  update(p: Palm, mix: Mix) {
    const now = this.ctx.currentTime
    const shows = new Map(p.caught.filter((h) => h.state !== 'lost').map((h) => [h.mark.slot, h]))
    const volume = 0.32 + 0.53 * mix.ambience
    this.space.gain.setTargetAtTime(p.hollow ? 1 : 0, now, 0.12)
    for (const [slot, v] of this.voices) {
      const note = shows.get(slot)
      if (note && note.state !== v.state) {
        v.gain.gain.setTargetAtTime(0, now, 0.04)
        v.source.stop(now + 0.32)
        this.voices.delete(slot)
      } else if (!note && v.level !== 0) {
        v.gain.gain.setTargetAtTime(0, now, 0.052)
        v.level = 0
      }
    }
    const scale = volume / Math.sqrt(Math.max(1, p.present.length))
    for (const [slot, note] of shows) {
      const v = this.voices.get(slot) ?? this.loop(slot, note.state, mix)
      this.voices.set(slot, v)
      const empty = note.state === 'absence'
      const level = note.weight * (empty ? 0.68 * volume : (0.49 + 0.35 * note.strain) * scale)
      const speed = empty ? 1 : mix.warmth * (0.9 + ((slot * 0.1519) % 0.19) + 0.23 * note.strain)
      if (v.level !== level) v.gain.gain.setTargetAtTime(level, now, 0.08)
      if (v.source.playbackRate.value !== speed) v.source.playbackRate.setTargetAtTime(speed, now, 0.22)
      v.level = level
    }
    const solos = p.caught.filter((c) => c.finger.d >= 0.89)
    const key = solos.map((c) => c.mark.slot).join(',')
    if (key !== this.nearest && key && now > this.tapped + 0.19) {
      const c = solos.find((c) => !this.nearest.split(',').includes(String(c.mark.slot))) ?? solos[0]
      this.tapped = now
      const slot = c.mark.slot
      const src = this.ctx.createBufferSource(),
        gain = this.ctx.createGain(),
        pan = this.ctx.createStereoPanner()
      pan.pan.value = mix.mono ? 0 : bearing(slot) * mix.width
      src.buffer = buffer(
        this.ctx,
        c.state === 'absence'
          ? inhale().slice(sampleRate * 3.63, sampleRate * 4.69)
          : renderEffect(c.state === 'lost' ? 'lost' : 'bearing', slot),
      )
      src.playbackRate.value = mix.pitch
      gain.gain.value = c.state === 'absence' ? 0.75 : 0.48
      src.connect(gain).connect(pan).connect(this.master)
      src.onended = () => {
        src.disconnect()
        gain.disconnect()
        pan.disconnect()
      }
      this.tick = src
      src.start(now)
    }
    this.nearest = key
  }
  close() {
    const now = this.ctx.currentTime
    this.master.gain.cancelScheduledValues(now)
    this.master.gain.setTargetAtTime(0, now, 0.033)
    this.tick?.stop(now + 0.24)
    for (const v of this.voices.values()) v.source.stop(now + 0.24)
    this.voices.clear()
    this.tide.onended = () => {
      this.tide.disconnect()
      this.master.disconnect()
      this.live.disconnect()
      this.space.disconnect()
    }
    this.tide.stop(now + 0.24)
  }
}
