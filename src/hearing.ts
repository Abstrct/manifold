import {
  taps,
  rotor,
  motorField,
  processField,
  processLoop,
  type Process,
  type Motor,
  bearing,
  renderEffect,
  sampleRate,
  material,
  type Effect,
  type Texture,
} from './sonify'
import { ReachSound } from './reach-sound'
import { NightField, type DreamVoice } from './dream-sound'
import type { Hand, Outcome, ReachEvent, Verb } from './reach-types'
import type { InsideSense } from './inside'
import { callSamples, callTaps } from './name-call'
export { point, marker } from './sonify'
export interface Mix {
  still: boolean
  interval: number
  warmth: number
  width: number
  pitch: number
  active: boolean
  haptics: boolean
  level: number
  balance: number
  mono: boolean
  ambience: number
  voice: boolean
  captions: boolean
  periodic: boolean
}
export const defaults: Mix = {
  still: false,
  interval: 30,
  warmth: 1,
  width: 1,
  pitch: 1,
  active: false,
  haptics: false,
  level: 0.55,
  balance: 0.32,
  mono: false,
  ambience: 0.56,
  voice: false,
  captions: true,
  periodic: false,
}

// Local voices are optional, and only used for the player's own readings.
// A browser without a local voice still has the whole nonverbal vocabulary.
export function localVoice() {
  return window.speechSynthesis?.getVoices().find((v) => v.localService && /^en(\b|_)/i.test(v.lang))
}

class SoundField {
  ctx?: AudioContext
  private master?: GainNode
  private interior?: GainNode
  private outside?: GainNode
  private night?: NightField
  private recallRequest = 0
  private sleeping: readonly DreamVoice[] | null = null
  get outer() {
    return this.settings.active && !this.isolated ? this.outside : undefined
  }
  holdBreath(hold: boolean) {
    if (this.ctx && this.interior) this.interior.gain.setTargetAtTime(hold ? 0 : 1, this.ctx.currentTime, 0.045)
  }
  private bed?: GainNode
  private contact?: ReachSound
  private music?: GainNode
  private machine?: GainNode
  private shafts?: GainNode
  private tools?: GainNode
  private sense?: InsideSense
  private driftBuffer?: Promise<AudioBuffer>
  private driftBed?: { source: AudioBufferSourceNode; fade: GainNode }
  private driftRequest = 0
  private loaded?: Promise<void>
  private bank?: Texture
  private shaft?: AudioBuffer
  private drives = new Map<
    number,
    { source: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode; filter: BiquadFilterNode }
  >()
  private motors: Motor[] = []
  private textures = new Map<Process, AudioBuffer>()
  private processes = new Map<string, { source: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode }>()
  private cache = new Map<string, AudioBuffer>()
  private playing = new Map<AudioBufferSourceNode, { level: GainNode; audition: boolean }>()
  private touchOfName?: AudioBufferSourceNode
  private settings = defaults
  private test: 'sound' | 'silent' | 'scene' | null = null
  private speech?: SpeechSynthesisUtterance
  private thought?: SpeechSynthesisUtterance
  private exampleSpeech = false
  private watchdog = 0
  private duckTimer = 0
  private duckUntil = 0
  private softUntil = 0

  private init() {
    if (this.ctx) return this.ctx
    const ctx = (this.ctx = new AudioContext())
    this.master = ctx.createGain()
    this.master.gain.value = 0
    this.master.channelCountMode = 'explicit'
    const limit = ctx.createDynamicsCompressor()
    limit.threshold.value = -9
    limit.knee.value = 6
    limit.ratio.value = 6
    limit.release.value = 0.16
    this.master.connect(limit).connect(ctx.destination)
    this.outside = ctx.createGain()
    this.outside.connect(this.master)
    this.bed = ctx.createGain()
    this.bed.gain.value = 0
    this.interior = ctx.createGain()
    this.interior.connect(this.master)
    this.bed.connect(this.interior)
    this.music = ctx.createGain()
    this.machine = ctx.createGain()
    this.shafts = ctx.createGain()
    this.tools = ctx.createGain()
    this.music.connect(this.bed)
    this.machine.connect(this.bed)
    this.shafts.connect(this.bed)
    this.tools.connect(this.bed)
    return ctx
  }
  private async read(file: string) {
    const res = await fetch(import.meta.env.BASE_URL + 'sound/' + file)
    if (!res.ok) throw Error('Audio unavailable')
    return this.ctx!.decodeAudioData(await res.arrayBuffer())
  }
  // Listen only on request. Inhabit can be left, hidden or interrupted
  // while the file is arriving. A late decode cannot put it back on air.
  drift(on: boolean, offset = 0) {
    const ctx = this.ctx
    const request = ++this.driftRequest
    if (!ctx) return
    if (!on || this.isolated || !this.settings.active || this.settings.still || document.hidden) {
      if (this.driftBed) {
        const { source, fade } = this.driftBed
        this.driftBed = undefined
        fade.gain.setTargetAtTime(0, ctx.currentTime, 0.026)
        source.stop(ctx.currentTime + 0.18)
        this.update()
      }
      return
    }
    if (this.driftBed) return
    this.driftBuffer ??= this.read('drift.mp3').catch((e) => {
      this.driftBuffer = undefined
      throw e
    })
    void this.driftBuffer
      .then((buffer) => {
        if (
          request !== this.driftRequest ||
          !this.settings.active ||
          this.settings.still ||
          this.isolated ||
          document.hidden ||
          ctx.state === 'closed'
        )
          return
        const source = ctx.createBufferSource(),
          fade = ctx.createGain()
        fade.gain.value = 0
        source.buffer = buffer
        source.loop = true
        source.connect(fade).connect(this.bed!)
        source.onended = () => {
          source.disconnect()
          fade.disconnect()
        }
        source.start(ctx.currentTime, offset % buffer.duration)
        this.driftBed = { source, fade }
        this.update()
      })
      .catch(() => {
        /* The ordinary field keeps playing. */
      })
  }
  private async load() {
    const ctx = this.ctx!
    void this.read('mechanisms.wav')
      .then((buffer) => {
        this.bank = material(buffer.getChannelData(0), buffer.sampleRate)
        this.cache.clear()
        const loop = rotor(this.bank)
        this.shaft = ctx.createBuffer(1, loop.length, sampleRate)
        this.shaft.getChannelData(0).set(loop)
        this.drive(this.motors)
      })
      .catch(() => {}) // signal envelopes still function if a sample is absent
    const tracks = await Promise.all(
      ['continuum', 'chassis'].map(async (name) => {
        const source = ctx.createBufferSource()
        source.buffer = await this.read(name + '.mp3')
        source.loop = true
        source.connect(name === 'continuum' ? this.music! : this.machine!)
        return source
      }),
    )
    for (const source of tracks) source.start()
  }
  private stage?: Motor[]
  // The motors remain in place. Each sense opens a different part of
  // the mix, with room for the next hand to interrupt the last phrase.
  inhabit(sense?: InsideSense, slot?: number) {
    this.sense = sense
    this.attend(slot == null ? [] : [slot])
    this.update()
  }
  scene(input: Motor[]) {
    if (this.test !== 'scene') return
    this.stage = input
    this.drive(this.motors)
  }
  private attention: number[] = []
  attend(slots: number[]) {
    this.attention = slots
    this.drive(this.motors)
  }
  private work(ctx: AudioContext, motors: Motor[]) {
    const groups = processField(motors, this.attention)
    const now = ctx.currentTime
    for (const [key, v] of this.processes) {
      if (groups.has(key)) continue
      v.gain.gain.setTargetAtTime(0, now, 0.085)
      v.source.stop(now + 0.49)
      this.processes.delete(key)
    }
    for (const [key, g] of groups) {
      let chain = this.processes.get(key)
      if (!chain) {
        let buffer = this.textures.get(g.kind)
        if (!buffer) {
          const pcm = processLoop(g.kind)
          buffer = ctx.createBuffer(1, pcm.length, sampleRate)
          buffer.getChannelData(0).set(pcm)
          this.textures.set(g.kind, buffer)
        }
        const source = ctx.createBufferSource(),
          gain = ctx.createGain(),
          pan = ctx.createStereoPanner()
        source.loop = true
        source.buffer = buffer
        source.playbackRate.value = g.speed * this.settings.warmth
        gain.gain.value = 0
        pan.pan.value = g.pan * this.settings.width
        source.connect(gain).connect(pan).connect(this.tools!)
        source.onended = () => {
          source.disconnect()
          gain.disconnect()
          pan.disconnect()
        }
        source.start(now, g.pan > 0 ? 1.381 : 0.12)
        chain = { source, gain, pan }
        this.processes.set(key, chain)
      }
      chain.source.playbackRate.setTargetAtTime(g.speed * this.settings.warmth, now, 0.39)
      chain.pan.pan.setTargetAtTime(g.pan * this.settings.width, now, 0.16)
      chain.gain.gain.setTargetAtTime(g.level, now, 0.27)
    }
  }
  drive(motors: Motor[]) {
    this.motors = motors
    const ctx = this.ctx
    if (!ctx) return
    const actors =
      this.settings.active && !this.sleeping && (!this.test || this.test === 'scene')
        ? (this.stage ?? motors)
        : []
    this.work(ctx, actors)
    if (!this.shaft) return
    const groups = motorField(actors)
    const now = ctx.currentTime
    for (const [i, d] of this.drives) {
      if (groups.has(i)) continue
      d.gain.gain.setTargetAtTime(0, now, 0.075)
      d.source.stop(now + 0.55)
      this.drives.delete(i)
    }
    for (const [region, g] of groups) {
      let d = this.drives.get(region)
      if (!d) {
        const source = ctx.createBufferSource(),
          gain = ctx.createGain(),
          pan = ctx.createStereoPanner(),
          filter = ctx.createBiquadFilter()
        source.buffer = this.shaft
        source.loop = true
        source.playbackRate.value = g.speed
        pan.pan.value = g.pan
        gain.gain.value = 0
        filter.type = 'highpass'
        filter.Q.value = 0.38
        source.connect(filter).connect(gain).connect(pan).connect(this.shafts!)
        source.onended = () => {
          source.disconnect()
          filter.disconnect()
          gain.disconnect()
          pan.disconnect()
        }
        source.start(now, region * 0.123)
        d = { source, gain, pan, filter }
        this.drives.set(region, d)
      }
      d.source.playbackRate.setTargetAtTime(g.speed * this.settings.warmth, now, 0.36)
      d.pan.pan.setTargetAtTime(g.pan * this.settings.width, now, 0.18)
      d.filter.frequency.setTargetAtTime(30 + 500 * g.pressure, now, 0.24)
      const close = this.attention.some((slot) => Math.round((bearing(slot) + 1) * 3.5) === region)
      d.gain.gain.setTargetAtTime(g.level * (!this.attention.length ? 1 : close ? 1.65 : 0.37), now, 0.33)
    }
  }
  // Unlock the eventual live sound field on the same deliberate gesture
  // as the opening. No gameplay cues are started on the title screen.
  prepareListening() {
    try {
      const ctx = this.init()
      if (ctx.state !== 'running') void ctx.resume().catch(() => {})
    } catch {
      /* The captioned experience works without Web Audio. */
    }
  }
  async mix(settings: Mix) {
    if (this.settings.haptics && !settings.haptics) navigator.vibrate?.(0)
    this.settings = settings
    if (!this.ctx && !settings.active) return
    const ctx = this.init()
    if (settings.active) {
      if (ctx.state !== 'running') await ctx.resume()
      this.loaded ??= this.load().catch((e) => {
        this.loaded = undefined
        throw e
      })
    } else {
      this.holdBreath(false)
      this.contact?.release(true)
      this.stop()
      this.drive([])
    }
    this.update()
    return this.loaded
  }
  private update() {
    const ctx = this.ctx
    if (!ctx) return
    const { active, level, mono, ambience, balance } = this.settings
    const now = ctx.currentTime
    this.master!.channelCount = mono ? 1 : 2
    this.master!.gain.setTargetAtTime(active && this.test !== 'silent' ? level : 0, now, 0.009)
    this.outside!.gain.setTargetAtTime(this.sleeping ? 0 : 1, now, 0.26)
    this.updateDream()
    const music = Math.cos((balance * Math.PI) / 2)
    this.music!.gain.setTargetAtTime(this.driftBed ? 0 : music, now, 0.22)
    this.driftBed?.fade.gain.setTargetAtTime(1.14 * music, now, 0.35)
    const [motors, work, chassis] =
      this.sense && !this.isolated
        ? {
            whole: [0.4, 0.48, 0.6],
            hunger: [0.18, 0.79, 0.34],
            power: [0.66, 0.2, 0.38],
            touch: [0.16, 0.22, 0.65],
            absence: [0.055, 0.09, 0.16],
          }[this.sense]
        : [1, 1, 1]
    this.shafts!.gain.setTargetAtTime(motors, now, 0.38)
    this.tools!.gain.setTargetAtTime(work, now, 0.33)
    this.machine!.gain.setTargetAtTime(1.6 * chassis * Math.sin((balance * Math.PI) / 2), now, 0.36)
    const isolate = this.test && this.test !== 'scene'
    const duck = this.duckUntil > now || !!this.speech
    this.contact?.update(this.settings, duck)
    const held = this.contact?.holding
    this.bed!.gain.setTargetAtTime(
      this.sleeping || isolate ? 0 : ambience * (duck ? 0.24 : held ? 0.44 : 1),
      now,
      duck || isolate ? 0.021 : held ? 0.095 : 0.38,
    )
    if (!this.settings.voice && !this.sleeping && this.speech && this.speech !== this.thought) this.hush()
  }
  // [] keeps the waking report quiet between memories. null restores the
  // ordinary field. Store the snapshot even before a gesture unlocks audio.
  dream(hands: readonly DreamVoice[] | null) {
    if (this.sleeping && !this.sleeping.length && (!hands || hands.length)) this.hush()
    const transition = !!this.sleeping !== !!hands
    this.sleeping = hands
    if (!transition) return this.updateDream()
    this.recallRequest++
    if (hands) {
      this.contact?.release(true)
      this.holdBreath(false)
      this.stop()
    }
    this.drive(this.motors)
    this.update()
  }
  private updateDream() {
    if (!this.ctx) return
    const hands = this.settings.active && !this.test ? this.sleeping : null
    if (hands) this.night ??= new NightField(this.ctx, this.master!)
    this.night?.update(hands, this.settings)
  }
  // Only a mounted Dream replay can reach this output. The field outside
  // sleeps. The master still owns level, mono and the final limiter.
  get nightOutput() {
    if (!this.sleeping || this.test || !this.settings.active || !this.ctx || !this.master) return
    return { ctx: this.ctx, output: this.master }
  }
  get nightWidth() {
    return this.settings.mono ? 0 : this.settings.width
  }
  async dreamRecall(
    slot: number,
    state: DreamVoice['state'],
    emphasis?: 0 | 1 | 2 | 3,
    tide?: readonly number[],
    tool?: 'mine' | 'refine',
  ) {
    if (!this.settings.active || this.test || !this.ctx) return
    const request = ++this.recallRequest
    if (this.ctx.state !== 'running') {
      // The first morning gesture may also be the one that unlocks sound.
      // A later gesture, dismissal, or mute cancels the pending memory.
      const deadline = performance.now() + 1500
      try {
        await this.ctx.resume()
      } catch {
        return
      }
      if (request !== this.recallRequest || performance.now() > deadline) return
    }
    this.night ??= new NightField(this.ctx, this.master!)
    if (tide?.length) this.night.tide(tide, this.settings, tool)
    else if (slot >= 0) this.night.recall(slot, state, this.settings, emphasis)
  }
  private duck(sec: number) {
    const ctx = this.ctx!
    this.duckUntil = Math.max(this.duckUntil, ctx.currentTime + sec)
    this.update()
    window.clearTimeout(this.duckTimer)
    this.duckTimer = window.setTimeout(
      () => {
        this.duckUntil = 0
        this.update()
      },
      1000 * (this.duckUntil - ctx.currentTime) + 20,
    )
  }
  training(test: 'sound' | 'silent' | 'scene' | null) {
    this.contact?.release(true)
    this.stop()
    this.test = test
    this.stage = test === 'scene' ? [] : undefined
    this.drive(this.motors)
    this.update()
  }
  get isolated() {
    return !!this.test || !!this.sleeping
  }
  // Keep hold gestures on their own bus. The listener may interrupt a scan
  // for a live alert without tearing down any of the player's contacts.
  private feedback() {
    if (!this.ctx || !this.settings.active || this.isolated) return
    if (!this.contact) {
      this.contact = new ReachSound(this.ctx, this.interior!, this.settings)
      this.contact.update(this.settings, this.duckUntil > this.ctx.currentTime || !!this.speech)
    }
    return this.contact
  }
  reach(hands: readonly Hand[], verb: Verb, phantom: boolean, outcome: Outcome) {
    const contact = this.feedback()
    if (!contact) return
    const opening = !contact.holding
    contact.reach(hands, verb, phantom, outcome)
    if (opening) this.update()
  }
  hunger(hands: readonly Hand[], phantom = false, outcome: Outcome = 'unknown') {
    const contact = this.feedback()
    if (!contact) return
    const opening = !contact.holding
    contact.reach(hands, 'Extract', phantom, outcome, true)
    if (opening) this.update()
  }
  get hungerTime() {
    return this.contact?.time ?? 0
  }
  answerLight(watts: number, slot = 32) {
    this.feedback()?.answer(watts, slot)
    this.update()
  }
  releaseReach(quiet = false) {
    if (!this.contact) return
    const held = this.contact.holding
    this.contact.release(quiet)
    if (held) this.update()
  }
  reachEvent(event: ReachEvent, slot: number) {
    if (
      event === 'visitor' ||
      event === 'lost' ||
      event === 'recovery' ||
      event === 'power' ||
      event === 'charge'
    )
      this.play(event, slot)
    else this.feedback()?.event(event, slot)
  }
  play(kind: Effect, slot: number, example = false, volume = 1) {
    if (this.sleeping) return
    this.effect(kind, slot, example, volume)
  }
  call(name: string, slot?: number) {
    const ctx = this.ctx
    if (!name.trim() || !ctx || !this.settings.active || !this.settings.level || this.isolated || document.hidden)
      return
    const channel = callSamples(name, sampleRate)
    const buffer = ctx.createBuffer(1, channel.length, sampleRate)
    buffer.getChannelData(0).set(channel)
    const source = ctx.createBufferSource(),
      level = ctx.createGain(),
      pan = ctx.createStereoPanner()
    source.buffer = buffer
    pan.pan.value = slot === undefined ? 0 : bearing(slot) * this.settings.width
    source.connect(level).connect(pan).connect(this.outside!)
    this.playing.set(source, { level, audition: false })
    if (this.settings.haptics && navigator.vibrate) {
      this.touchOfName = source
      navigator.vibrate(callTaps(name))
    }
    source.onended = () => {
      if (this.touchOfName === source) this.touchOfName = undefined
      this.playing.delete(source)
      source.disconnect()
      level.disconnect()
      pan.disconnect()
    }
    this.duck(buffer.duration)
    source.start(ctx.currentTime + 0.012)
    return () => {
      if (!this.playing.has(source)) return
      if (this.touchOfName === source) navigator.vibrate?.(0)
      level.gain.setTargetAtTime(0, ctx.currentTime, 0.005)
      source.stop(ctx.currentTime + 0.03)
    }
  }
  // Only a deliberate performance can bring the distinct daylight tools
  // into Dreaming. Ordinary notifications stay muted during playback.
  recollect(kind: Effect, slot: number) {
    if (!this.sleeping || this.test || document.hidden) return
    this.effect(kind, slot, false, 0.58)
  }
  private effect(kind: Effect, slot: number, example: boolean, volume: number) {
    if (!this.ctx || !this.settings.active || this.test === 'silent' || (!example && this.test)) return
    const ctx = this.ctx
    const ui = kind === 'touch' || kind === 'beat'
    if (ui && ctx.currentTime < this.softUntil && !(kind === 'beat' && this.contact?.holding)) return
    if (!ui) {
      this.duck(0.94)
      this.softUntil = ctx.currentTime + 0.8
    }
    if (!ui && this.settings.haptics && !this.test && navigator.vibrate) {
      this.touchOfName = undefined
      const mark = Array.from({ length: taps(slot) }, () => [20, 46]).flat()
      mark[mark.length - 1] += 218 - taps(slot) * 66
      const texture: Partial<Record<Effect, number[]>> = {
        charge: [52, 245, 52],
        power: [230, 32, 80],
        lost: [110, 164, 74, 198, 32],
        visitor: [27, 102, 44, 73, 150],
        work: [22, 105, 22, 105, 22, 105, 22, 105, 22, 105, 22],
        damage: [74, 130, 74, 130, 74],
        recovery: [110],
        newborn: [40, 235, 40, 235, 145],
        done: [44],
        ready: [68],
        mine: [41, 188, 41, 127, 41, 74, 41],
        mined: [39, 154, 39, 96, 39, 136, 93],
        refine: [280, 32, 113],
        refined: [222, 87, 42],
        paired: [35, 111, 35, 94, 211],
        raid: [71, 165, 71],
        volley: [32, 43, 116, 149, 29],
        raidWon: [71, 165, 71, 159, 42],
        raidLost: [71, 165, 71, 159, 196],
        generation: [80, 34, 217],
        stalled: [67, 153, 33],
      }
      if (kind === 'gripDraw' || kind === 'gripLift') navigator.vibrate(kind === 'gripLift' ? 148 : 48)
      else navigator.vibrate(mark.concat(texture[kind] || []))
    }
    const key = kind + '/' + slot
    let buffer = this.cache.get(key)
    if (!buffer) {
      const samples = renderEffect(kind, slot, this.bank)
      buffer = ctx.createBuffer(1, samples.length, sampleRate)
      buffer.getChannelData(0).set(samples)
      if (this.cache.size >= 96) this.cache.delete(this.cache.keys().next().value!)
      this.cache.set(key, buffer)
    }
    const source = ctx.createBufferSource(),
      panner = ctx.createStereoPanner(),
      level = ctx.createGain()
    source.buffer = buffer
    if (!ui) source.playbackRate.value = this.settings.pitch
    const pan = ui || kind === 'yes' || kind === 'no' ? 0 : bearing(slot) * this.settings.width
    const t = ctx.currentTime + 0.012
    panner.pan.value = pan
    if (kind === 'newborn') {
      const pace = source.playbackRate.value
      panner.pan.setValueAtTime(pan, t + 0.2 / pace)
      panner.pan.linearRampToValueAtTime(0, t + 0.218 / pace)
      panner.pan.setValueAtTime(0, t + 0.49 / pace)
      panner.pan.linearRampToValueAtTime(pan, t + 0.768 / pace)
    }
    if (kind === 'visitor' || kind === 'arrival' || kind === 'fleet' || kind === 'raid') {
      const away = kind === 'fleet' || kind === 'raid'
      panner.pan.setValueAtTime(away ? pan * 0.52 : pan, t + 0.24)
      panner.pan.linearRampToValueAtTime(away ? pan : pan * 0.52, t + 0.93)
    }
    level.gain.value = volume
    source.connect(level).connect(panner).connect(this.master!)
    this.playing.set(source, { level, audition: example })
    source.onended = () => {
      this.playing.delete(source)
      source.disconnect()
      level.disconnect()
      panner.disconnect()
    }
    source.start(t)
  }
  stop(examplesOnly = false) {
    if (!examplesOnly) {
      this.recallRequest++
      this.night?.stopRecall()
    }
    if (!examplesOnly || this.exampleSpeech) this.hush()
    if (this.settings.haptics) navigator.vibrate?.(0)
    if (!this.ctx) return
    const time = this.ctx.currentTime
    for (const [s, { level, audition }] of this.playing)
      if (!examplesOnly || audition) {
        level.gain.setTargetAtTime(0, time, 0.005)
        s.stop(time + 0.03)
      }
  }
  say(text: string, done?: () => void) {
    if (this.sleeping || !this.settings.voice) return false
    return this.speak(text, done)
  }
  // The optional inner voice lasts only as long as the current sensation.
  // Cancelling it must leave an incoming alert or scan uninterrupted.
  readThought(text: string) {
    if (this.isolated || this.speech || document.hidden || !this.speak(text, undefined, true)) return
    const utterance = this.thought
    return () => {
      if (utterance && utterance === this.speech) this.hush()
    }
  }
  // A morning reading is opt-in on each replay. No ordinary speech or
  // overnight alert can use this path while the hands are sounding.
  nameMemory(text: string, done: () => void) {
    if (!this.sleeping || this.sleeping.length) return false
    return this.speak(text, done)
  }
  private speak(text: string, done?: () => void, thought = false) {
    const voice = localVoice()
    if (!voice || !this.settings.active || this.test === 'silent') {
      return false
    }
    this.hush()
    const utterance = new SpeechSynthesisUtterance(text)
    this.speech = utterance
    this.thought = thought ? utterance : undefined
    this.exampleSpeech = !done || !!this.test
    utterance.voice = voice
    utterance.lang = voice.lang
    utterance.volume = this.settings.level
    utterance.rate = 1
    this.update()
    const finish = () => {
      if (this.speech !== utterance) return
      this.speech = undefined
      this.thought = undefined
      window.clearTimeout(this.watchdog)
      this.update()
      done?.()
    }
    utterance.onend = utterance.onerror = finish
    window.speechSynthesis.speak(utterance)
    this.watchdog = window.setTimeout(finish, Math.max(5300, text.length * 110))
    return true
  }
  hush() {
    if (!this.speech) return
    this.speech = undefined
    this.thought = undefined
    window.clearTimeout(this.watchdog)
    window.speechSynthesis.cancel()
    this.update()
  }
}
export const sound = new SoundField()
export const audition = (kind: Effect, slot: number) => sound.play(kind, slot, true)
export const cancelAuditions = () => sound.stop(true)
