import type { Mix } from './hearing'
import type { Hand, HandState, Outcome, ReachEvent, Verb } from './reach-types'
import { bearing, sampleRate } from './sonify'

// One contact per physical bearing. Sharing a texture keeps the cost bounded,
// while independent playback phases prevent 32 identical motors from summing.
const pressure: Record<HandState, number> = {
  working: 0.55,
  waiting: 0.24,
  ready: 0.43,
  credited: 0.37,
  blocked: 0.29,
  power: 0.54,
  charge: 0.44,
  visitor: 0.57,
  lost: 0.23,
}
const speed: Record<Verb, number> = { Extract: 1, Refine: 1.28, Protect: 0.74, Replicate: 1.12 }
const cycle = 2.32
export const hungerCycle = 3.84
// Slot zero is the start of the oldest bearing. Insert Vela in the gap beside
// it, leaving the vacant 34th bearing for the inward breath.
export function responseAt(slot: number) {
  const ring = 2 ** Math.floor(Math.log2(Math.max(1, slot)))
  const angle = slot === 0 ? 0 : (2 * (slot - ring) + 1) / (2 * ring)
  return 2.08 + 1.32 * ((angle + 1 - 3 / 64) % 1)
}
type Signal =
  | 'hunger'
  | 'imagine'
  | 'strain'
  | 'question'
  | 'thread'
  | 'cut'
  | 'smelt'
  | 'kept'
  | 'open'
  | 'withdraw'
  | 'vacant'
  | Outcome
  | 'handoff'
  | 'credit'
  | 'payout'
  | 'late'
  | 'surprise'
  | 'arrival'
  | 'wake'
  | 'shear'
  | 'returning'
type Texture = Signal | HandState
const tau = Math.PI * 2

// A damped transducer and two bands of mechanical air. Phase, pressure and
// duration distinguish the replies even when the mixer is folded to mono.
export function reachPCM(kind: Texture) {
  const skin = kind in pressure
  const chorus = ['hunger', 'imagine', 'strain', 'question', 'thread', 'cut', 'smelt', 'kept'].includes(kind)
  const reply = ['vacant', 'body', 'arrival', 'turn', 'supply', 'unknown'].includes(kind)
  const pcm = new Float32Array(
    Math.round(
      (chorus
        ? hungerCycle
        : skin
          ? 1.28
          : reply
            ? cycle
            : kind === 'shear'
              ? 3.7
              : kind === 'wake'
                ? 4.8
                : 0.82) * sampleRate,
    ),
  )
  let seed = 7641
  function stroke(
    start: number,
    duration: number,
    from: number,
    to: number,
    level: number,
    air = 0.3,
    attack = 0.008,
  ) {
    const offset = Math.round(sampleRate * start)
    const size = Math.round(sampleRate * duration)
    let phase = 0,
      low = 0,
      high = 0
    for (let i = 0; i < size; i++) {
      const x = i / size
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const noise = seed / 2147483648 - 1
      low += 0.023 * (noise - low)
      high += 0.16 * (noise - high)
      phase += (tau / sampleRate) * (from + (to - from) * x)
      const servo = Math.sin(phase) + 0.22 * Math.sin(2.04 * phase)
      const ease = Math.min(1, i / (attack * sampleRate))
      const envelope = ease * ease * (1 - x ** 3) * Math.exp(-x * (attack < 0.02 ? 3 : 1))
      pcm[offset + i] += level * envelope * ((1 - air) * servo + air * 3 * (high - low))
    }
  }
  if (chorus) {
    if (kind === 'thread' || kind === 'cut' || kind === 'smelt' || kind === 'kept') {
      // A single short contact sweeps past in every cycle, at its own
      // bearing. Keep the wave out of the gap after the third impact.
      stroke(0.005, 0.19, 327, 145, 0.39, 0.3, 0.012)
      stroke(0.032, 0.32, 129, 68, 0.3, 0.51, 0.044)
      if (kind === 'smelt') {
        stroke(0.018, 0.32, 95, 382, 0.43, 0.27, 0.09)
        stroke(0.05, 0.28, 416, 555, 0.19, 0.6, 0.067)
        stroke(0.21, 1.22, 119, 405, 0.31, 0.24, 0.48)
        stroke(0.41, 1.04, 342, 591, 0.32, 0.75, 0.43)
      }
      if (kind === 'kept') {
        stroke(0.012, 0.24, 530, 512, 0.34, 0.12)
        stroke(0.108, 0.22, 813, 800, 0.26, 0.18)
      }
      if (kind === 'cut') {
        // A set of teeth meeting rock. The gaps shrink as the bit spins up.
        stroke(0.08, 1.3, 72, 138, 0.48, 0.37, 0.24)
        for (let i = 0; i < 21; i++) {
          const start = 0.04 + i * (0.084 - i * 0.00125)
          stroke(start, 0.065, 298, 75, i % 3 === 0 ? 0.6 : 0.43, 0.66, 0.004)
        }
      }
    } else {
      stroke(0.03, 0.34, 211, 92, 0.44)
      stroke(0.53, 0.34, 226, 102, 0.46)
      stroke(1.03, 0.4, 189, 66, 0.59, 0.14)
      stroke(0.1, 1.38, 67, 126, 0.2, 0.75, 0.88)
      stroke(1.04, 0.43, 127, 214, 0.19, 0.79, 0.31)
      if (kind === 'imagine') {
        stroke(1.53, 0.42, 151, 74, 0.54, 0.17)
        stroke(1.6, 0.44, 76, 136, 0.29, 0.42, 0.17)
      } else if (kind === 'strain') stroke(1.53, 0.5, 252, 49, 0.45, 0.12, 0.16)
      else if (kind === 'question') for (let i = 0; i < 3; i++) stroke(1.53 + i * 0.14, 0.074, 0, 0, 0.38, 1)
      // The far side closes back into the collective before the next pair.
      stroke(2.12, 1.66, 76, 54, 0.31, 0.69, 0.95)
      stroke(2.38, 1.4, 251, 92, 0.22, 0.96, 0.99)
    }
  } else if (skin) {
    // Motor tension remains between strokes. Missing telemetry has only
    // little broken edges of static, never a working motor.
    if (kind !== 'lost') stroke(0, 1.28, 79, 98, 0.24, 0.6, 0.2)
    switch (kind) {
      case 'working':
        for (let i = 0; i < 9; i++) stroke(0.14 * i, 0.14, 182, 101, 0.39, 0.68)
        break
      case 'ready':
        stroke(0, 1.25, 136, 179, 0.29, 0.26, 0.3)
        break
      case 'credited':
        stroke(0, 0.21, 396, 119, 0.56)
        break
      case 'blocked':
        stroke(0.14, 0.36, 122, 64, 0.39, 0.88)
        break
      case 'power':
        stroke(0, 1.26, 152, 47, 0.55, 0.16, 0.23)
        break
      case 'charge':
        for (const t of [0.13, 0.45]) stroke(t, 0.23, 331, 221, 0.55)
        break
      case 'visitor':
        stroke(0.08, 1.08, 116, 322, 0.51, 0.45, 0.37)
        break
      case 'lost':
        for (const t of [0.1, 0.37, 0.69]) stroke(t, 0.14, 0, 0, 0.53, 1)
        break
    }
  } else if (reply) {
    // Two inquiries, half a second apart. Pressure draws inward ahead of the
    // third. Leave its entire time slot empty until a response is imagined.
    stroke(0.03, 0.35, 211, 92, 0.44)
    stroke(0.53, 0.35, 226, 102, 0.46)
    stroke(0.17, 0.85, 104, 209, 0.34, 0.71, 0.62)
    if (kind === 'body' || kind === 'arrival') {
      stroke(1.03, 0.52, 189, 66, 0.59, 0.14)
      stroke(1.09, 1.16, 89, 117, 0.28, 0.43, 0.22)
      if (kind === 'arrival') stroke(1.63, 0.58, 130, 233, 0.23, 0.3, 0.11)
    } else if (kind === 'turn') {
      stroke(1.03, 0.23, 478, 282, 0.47)
      stroke(1.21, 0.29, 279, 451, 0.42)
    } else if (kind === 'supply') {
      stroke(1.03, 1.15, 222, 47, 0.49, 0.45, 0.1)
    } else if (kind === 'unknown') {
      for (const t of [1.03, 1.29, 1.57]) stroke(t, 0.16, 0, 0, 0.36, 1)
    }
  } else {
    switch (kind) {
      case 'wake':
        // The new sensor's low pressure response. Leave space for the
        // neighbouring contacts to return from opposite directions.
        stroke(0, 4.56, 48, 66, 0.32, 0.24, 0.27)
        stroke(0.04, 3.86, 118, 127, 0.105, 0.37, 0.73)
        stroke(0.1, 4.63, 722, 141, 0.23, 0.96, 1.44)
        break
      case 'shear':
        stroke(0.03, 3.56, 70, 342, 0.27, 0.97, 1.02)
        stroke(0.06, 3.43, 166, 101, 0.12, 0.46, 0.58)
        stroke(0.36, 2.62, 420, 96, 0.16, 0.89, 0.81)
        break
      case 'returning':
        stroke(0.004, 0.35, 405, 146, 0.34, 0.38, 0.02)
        stroke(0.02, 0.72, 134, 86, 0.25, 0.64, 0.044)
        break
      case 'open':
        stroke(0, 0.48, 136, 74, 0.46, 0.24)
        break
      case 'withdraw':
        stroke(0, 0.72, 151, 56, 0.32, 0.76, 0.053)
        break
      case 'handoff':
        stroke(0, 0.38, 131, 329, 0.33, 0.51, 0.09)
        stroke(0.37, 0.32, 325, 162, 0.42)
        break
      case 'credit':
      case 'payout':
        stroke(0, 0.24, 456, 285, 0.38)
        if (kind === 'payout') stroke(0.21, 0.59, 187, 56, 0.51)
        break
      case 'late':
        stroke(0.18, 0.55, 129, 83, 0.44, 0.23)
        break
      case 'surprise':
        for (const t of [0, 0.12, 0.24]) stroke(t, 0.12, 331, 172, 0.54, 0.71)
        break
    }
  }
  return pcm
}

type Contact = {
  source: AudioBufferSourceNode
  gain: GainNode
  pan: StereoPannerNode
  kind: Texture
  position: number
  rate: number
  level: number
}

export class ReachSound {
  private bus: GainNode
  private buffers = new Map<Texture, AudioBuffer>()
  private hands = new Map<number, Contact>()
  private reply?: Contact
  private threads = new Map<number, Contact>()
  private cycleAt = 0
  private effects = new Set<Contact>()
  private duck = false
  private vibrating = false

  constructor(
    private ctx: AudioContext,
    master: GainNode,
    private mix: Mix,
  ) {
    this.bus = ctx.createGain()
    this.bus.connect(master)
  }

  get holding() {
    return !!this.reply
  }

  update(mix: Mix, duck: boolean) {
    const before = this.mix
    this.mix = mix
    if (duck !== this.duck) {
      this.duck = duck
      this.bus.gain.setTargetAtTime(duck ? 0.17 : 1, this.ctx.currentTime, duck ? 0.014 : 0.16)
    }
    if (before.width !== mix.width || before.pitch !== mix.pitch || before.warmth !== mix.warmth) {
      for (const hand of this.hands.values()) this.tune(hand)
      for (const c of this.threads.values()) this.tune(c)
      if (this.reply) this.tune(this.reply)
    }
  }

  private buffer(kind: Texture) {
    let buffer = this.buffers.get(kind)
    if (!buffer) {
      const samples = reachPCM(kind)
      buffer = this.ctx.createBuffer(1, samples.length, sampleRate)
      buffer.getChannelData(0).set(samples)
      this.buffers.set(kind, buffer)
    }
    return buffer
  }

  private tune(c: Contact) {
    const now = this.ctx.currentTime
    // The wave and 4th space follow the same clock even while tuning the mix.
    if (this.cycleAt && (this.reply === c || [...this.threads.values()].includes(c))) c.rate = 1 / this.mix.pitch
    c.source.playbackRate.setTargetAtTime(
      c.rate * (c.kind in pressure ? this.mix.warmth : this.mix.pitch),
      now,
      0.08,
    )
    c.pan.pan.setTargetAtTime(c.position * this.mix.width, now, 0.08)
    c.gain.gain.setTargetAtTime(c.level, now, 0.04)
  }

  private start(
    kind: Texture,
    position: number,
    level: number,
    time: number,
    loop: boolean,
    rate = 1,
    offset = 0,
  ) {
    const source = this.ctx.createBufferSource(),
      gain = this.ctx.createGain(),
      pan = this.ctx.createStereoPanner()
    const c = { source, gain, pan, kind, position, level, rate }
    source.buffer = this.buffer(kind)
    source.loop = loop
    source.playbackRate.value = rate * (kind in pressure ? this.mix.warmth : this.mix.pitch)
    gain.gain.value = 0
    gain.gain.setTargetAtTime(level, time, kind in pressure ? 0.054 : 0.007)
    pan.pan.value = position * this.mix.width
    source.connect(gain).connect(pan).connect(this.bus)
    source.onended = () => {
      this.effects.delete(c)
      source.disconnect()
      gain.disconnect()
      pan.disconnect()
    }
    source.start(time, offset)
    if (!loop) this.effects.add(c)
    return c
  }

  private fade(c: Contact, fast = false) {
    const now = this.ctx.currentTime
    c.gain.gain.cancelScheduledValues(now)
    c.gain.gain.setTargetAtTime(0, now, fast ? 0.006 : 0.036)
    c.source.stop(now + (fast ? 0.04 : 0.21))
  }

  private pulse(pattern: number[]) {
    if (this.duck || !this.mix.haptics || !navigator.vibrate) return
    this.vibrating = navigator.vibrate(pattern.map((t) => Math.round(t / this.mix.pitch)))
  }

  private unweave() {
    for (const c of this.threads.values()) this.fade(c, true)
    this.threads.clear()
    this.cycleAt = 0
  }
  get time() {
    return this.cycleAt ? Math.max(0, this.ctx.currentTime - this.cycleAt) : 0
  }
  private weave(hands: readonly Hand[], kind: 'hunger' | 'imagine' | 'strain' | 'question', time: number) {
    const first = !this.cycleAt
    if (first) this.cycleAt = time
    const phase = (time - this.cycleAt) % hungerCycle
    const present = new Set(hands.filter((h) => h.state !== 'lost').map((h) => h.slot))
    for (const [n, c] of this.threads)
      if (!present.has(n)) {
        this.fade(c, true)
        this.threads.delete(n)
      }
    for (const h of hands) {
      if (!present.has(h.slot)) continue
      const timbre =
        h.state === 'credited'
          ? 'kept'
          : h.state !== 'working' || h.sense === 'guard'
            ? 'thread'
            : h.sense === 'refine'
              ? 'smelt'
              : 'cut'
      const prior = this.threads.get(h.slot)
      const gain =
        h.slot === 32
          ? h.state === 'working'
            ? 0.82
            : 0.48
          : h.state === 'working'
            ? 0.38
            : h.state === 'credited'
              ? 0.27
              : h.state === 'blocked'
                ? 0.091
                : 0.165
      if (prior?.kind === timbre) {
        if (prior.level !== gain) {
          prior.level = gain
          this.tune(prior)
        }
        continue
      }
      if (prior) this.fade(prior)
      const offset = (phase - responseAt(h.slot) + hungerCycle) % hungerCycle
      this.threads.set(h.slot, this.start(timbre, bearing(h.slot), gain, time, true, 1 / this.mix.pitch, offset))
    }
    if (this.reply?.kind === kind) return
    if (this.reply) this.fade(this.reply)
    this.reply = this.start(
      kind,
      bearing(kind === 'hunger' ? 32 : 33),
      0.92,
      time,
      true,
      1 / this.mix.pitch,
      phase,
    )
    if (first) this.pulse([39, 461, 54, 446, 155])
  }
  reach(hands: readonly Hand[], verb: Verb, phantom: boolean, outcome: Outcome, hunger = false) {
    const joined = !phantom && hands.some((h) => h.slot === 32 && h.state !== 'lost') && hands.length === 33
    const kind = phantom ? outcome : joined ? 'arrival' : 'vacant'
    const field = hunger && hands.length === 33 && hands.some((h) => h.slot === 32 && h.state !== 'lost')
    if (!field && this.cycleAt) this.unweave()
    const pulse = !phantom
      ? 'hunger'
      : outcome === 'body'
        ? 'imagine'
        : outcome === 'supply'
          ? 'strain'
          : 'question'
    if (field) {
      this.buffer(pulse)
      this.buffer('thread')
      this.buffer('cut')
      this.buffer('smelt')
      this.buffer('kept')
    }
    // Prepare buffers before reading the clock. Every contact shares a single
    // sample onset, including the first cold gesture on a slower device.
    for (const hand of hands) this.buffer(hand.state)
    this.buffer(kind)
    if (!this.reply && hands.length) this.buffer('open')
    if (this.reply && !phantom && this.reply.kind !== kind) this.buffer('withdraw')
    const time = this.ctx.currentTime + 0.012
    const present = new Set(hands.map((h) => h.slot))
    for (const [slot, contact] of this.hands) {
      if (present.has(slot)) continue
      this.fade(contact)
      this.hands.delete(slot)
    }
    for (const { slot, state, steps, watts, drop } of hands) {
      const prev = this.hands.get(slot)
      // Nearer interventions feel firmer. A motor sags as its spare power
      // falls through zero. Never invent an energy reading for a lost link.
      const tension = steps == null ? 1 : 1 / (1 + steps * 0.14)
      const reserve = watts == null || state === 'lost' ? 1 : 1 + 0.16 * Math.tanh(watts / 500)
      const level = (pressure[state] * tension) / Math.sqrt(hands.length)
      // Make even sub-watt changes in the shared supply audible. The
      // bounded pitch shift never changes the time of a hand’s reply.
      const pull = field && drop && drop > 0 && state !== 'lost' ? 1 - 0.21 * Math.tanh(drop) : 1
      const rate = speed[verb] * reserve * pull * (0.86 + ((slot * 13) % 37) * 0.008)
      if (prev?.kind === state) {
        if (prev.rate !== rate || prev.level !== level) {
          prev.rate = rate
          prev.level = level
          this.tune(prev)
        }
      } else {
        if (prev) this.fade(prev)
        const offset = (slot * 0.791 + 0.13) % 1.28
        this.hands.set(slot, this.start(state, bearing(slot), level, time, true, rate, offset))
      }
    }
    if (field) return this.weave(hands, pulse, time)
    const position = bearing(joined ? 32 : Math.max(-1, ...present) + 1)
    if (this.reply?.kind === kind && this.reply.position === position) return
    if (this.reply) {
      this.fade(this.reply)
      if (!phantom) this.start('withdraw', position, 0.58, time, false)
    } else if (hands.length) this.start('open', 0, 0.85, time, false)
    this.reply = this.start(kind, position, 0.91, time, true)
    const answer = {
      body: [155],
      turn: [31, 149, 31],
      supply: [218, 45, 44],
      unknown: [20, 240, 20, 260, 20],
      vacant: [],
      arrival: [153],
    }
    this.pulse([39, 461, 54, ...(phantom || joined ? [446, ...answer[kind]] : [])])
  }

  // Resolve the next complete pair only after the incoming player has
  // actually been sensed. Existing contacts continue without a phase reset.
  answer(watts: number, newcomer = 32) {
    const p = bearing(newcomer)
    for (const kind of ['arrival', 'wake', 'shear', 'returning', 'ready'] as const) this.buffer(kind)
    const time = this.ctx.currentTime + 0.025
    if (this.reply) this.fade(this.reply)
    this.reply = this.start('arrival', p, 0.87, time, true, 1 / this.mix.pitch)
    const hand = this.start('ready', p, 0.17, time + 1.03, true, 0.91 + 0.12 * Math.tanh(watts / 1000))
    this.hands.set(newcomer, hand)
    const layer = (kind: 'shear' | 'wake', position: number, level: number, at: number, to: number) => {
      const voice = this.start(kind, position, level, time + at, false, 1 / this.mix.pitch)
      voice.pan.pan.setValueAtTime(position * this.mix.width, time + at)
      voice.pan.pan.linearRampToValueAtTime(to * this.mix.width, time + at + 3.38)
    }
    layer('wake', p, 0.76, 1.025, 0)
    layer('shear', p, 0.65, 1.19, 0.92)
    layer('shear', p, 0.48, 3.8, -0.68)
    layer('wake', 0.34, 0.51, 7.98, p)
    // Once around the actual bearings, from the empty place back to itself.
    const order = [...this.hands.keys()]
      .filter((n) => n !== newcomer)
      .sort((a, b) => {
        const azimuth = (slot: number) => {
          const ring = 2 ** Math.floor(Math.log2(Math.max(slot, 1)))
          return slot === 0 ? 0 : (2 * (slot - ring) + 1) / ring
        }
        return azimuth(a) - azimuth(b)
      })
    for (const [i, n] of order.entries()) {
      const hand = this.hands.get(n)!
      if (hand.kind === 'lost') continue
      this.start(
        'returning',
        bearing(n),
        0.13 + hand.level,
        time + 2.03 + Math.min(0.134, 5.7 / Math.max(1, order.length)) * i,
        false,
        (0.65 + 0.56 * hand.rate) / this.mix.pitch,
      )
    }
    this.pulse([39, 461, 54, 446, 155, 445, 84, 340, 38, 206, 31, 176, 22])
  }

  release(quiet: boolean) {
    this.unweave()
    if (quiet) for (const c of this.effects) this.fade(c, true)
    if (this.vibrating && !this.duck && this.mix.haptics) navigator.vibrate?.(0)
    this.vibrating = false
    if (!this.reply) return
    for (const hand of this.hands.values()) this.fade(hand, quiet)
    this.hands.clear()
    this.fade(this.reply, quiet)
    if (!quiet) this.start('withdraw', this.reply.position, 0.91, this.ctx.currentTime, false)
    this.reply = undefined
  }

  event(kind: Exclude<ReachEvent, 'visitor' | 'lost' | 'recovery' | 'power' | 'charge'>, slot: number) {
    const time = this.ctx.currentTime + 0.012
    const contact = this.start(kind, bearing(slot), 0.93, time, false)
    if (kind === 'handoff') {
      const pan = contact.position * this.mix.width
      contact.pan.pan.setValueAtTime(-pan, time)
      contact.pan.pan.linearRampToValueAtTime(pan, time + 0.37 / this.mix.pitch)
    }
    const pattern = {
      handoff: [27, 343, 49],
      credit: [36],
      payout: [36, 174, 126],
      late: [54],
      surprise: [24, 96, 24, 96, 24],
      arrival: [39, 461, 54, 446, 155, 445, 84],
    }
    this.pulse(pattern[kind])
  }
}
