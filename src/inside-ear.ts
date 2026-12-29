import { sound } from './hearing'
import type { InsideMark, InsideScene } from './inside'
import type { Mind } from './model'
import { bearing, renderEffect, sampleRate, taps } from './sonify'

export type InsideCue = {
  kind: 'grit' | 'vapor' | 'pressure' | 'contact' | 'strain' | 'hollow' | 'quiet'
  slot: number
  count: number
}
type Options = {
  pace: 0.5 | 1 | 2
  quiet?: boolean
  paused?: boolean
  onCue?: (cue: InsideCue) => void
}
type Hearing = Pick<Mind['hearing'], 'active' | 'mix' | 'scanning' | 'caption' | 'relayGate'>
type Listening = { scene: InsideScene; hearing: Hearing; options: Options }
type Kind = InsideCue['kind']
type Target = number | 'absence'
const unit = (n = 0) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0)
const valid = (slot: number) => Number.isSafeInteger(slot) && slot >= 0 && slot <= 65535
const hurt = (h: InsideMark) =>
  h.state === 'visitor' || h.state === 'hurt' || h.state === 'power' || h.scar > 0 || h.strain === 1
function material(h: InsideMark): Kind {
  if (h.state === 'lost') return 'hollow'
  if (h.work === 'mine') return 'grit'
  if (h.work === 'refine') return 'vapor'
  if (hurt(h)) return 'strain'
  if (h.work || h.state === 'away' || h.state === 'forming' || h.state === 'guarding') return 'contact'
  return 'quiet'
}

// A powered idle machine is already audible through sound.drive. Only
// witnessed work gets a cutting edge or a steam valve. In a crowd rotate
// the actual bearing carrying each sensation, without moving anyone.
export function insideCues(scene: InsideScene, turn: number, target?: Target): InsideCue[] {
  const hands = scene.hands.filter((h) => valid(h.slot)).slice(0, 128)
  if (!hands.length) return []
  const next = scene.next.slot
  const absent = (): InsideCue[] =>
    valid(next) && !hands.some((h) => h.slot === next) ? [{ kind: 'hollow', slot: next, count: 0 }] : []
  const focus = target ?? scene.focus
  const single = (h: InsideMark): InsideCue[] => {
    const kind =
      scene.sense === 'power' && h.state !== 'lost' && Number.isFinite(h.strain)
        ? 'pressure'
        : hurt(h) && h.state !== 'lost' && scene.sense !== 'hunger'
          ? 'strain'
          : material(h)
    return [{ kind, slot: h.slot, count: 1 }]
  }
  if (focus === 'absence' || focus === next) return absent()
  if (focus !== undefined) {
    const h = hands.find((m) => m.slot === focus)
    return h ? single(h) : []
  }
  if (scene.sense === 'touch') {
    const edges = hands.filter(
      (h) => h.state === 'lost' || h.state === 'visitor' || h.scar > 0 || h.state === 'away',
    )
    if (!edges.length) return single(hands[turn % hands.length])
    return single(turn % 2 === 0 ? edges[(turn / 2) % edges.length] : hands[((turn - 1) / 2) % hands.length])
  }
  if (scene.sense === 'absence') return absent()

  const lost = hands.filter((h) => h.state === 'lost')
  const live = hands.filter((h) => h.state !== 'lost')
  const groups: InsideCue[] = []
  const add = (kind: Kind, list: InsideMark[]) => {
    if (list.length) groups.push({ kind, slot: list[turn % list.length].slot, count: list.length })
  }
  if (scene.sense !== 'hunger') {
    const measured = live.filter((h) => Number.isFinite(h.strain))
    if (scene.sense === 'power') {
      measured.sort((a, b) => b.strain! - a.strain!)
      add(
        'strain',
        measured.filter((h) => h.state === 'power' || h.strain === 1),
      )
    } else add('strain', live.filter(hurt))
    add('pressure', measured)
  }
  if (scene.sense !== 'power') {
    add(
      'grit',
      live.filter((h) => h.work === 'mine'),
    )
    add(
      'vapor',
      live.filter((h) => h.work === 'refine'),
    )
  }
  if (scene.sense === 'whole') {
    add(
      'contact',
      live.filter((h) => material(h) === 'contact'),
    )
    add('hollow', lost)
  }
  if (!groups.length) {
    if (!live.length) add('hollow', lost)
    else if (scene.sense !== 'power') add('quiet', live)
  }
  // At most four overlapping materials. Urgency keeps the leading edge,
  // while secondary layers take turns sharing the remaining space.
  const lead = groups[0]?.kind === 'strain' ? groups.shift() : undefined
  const rotate = groups.length ? turn % groups.length : 0
  return [...(lead ? [lead] : []), ...groups.slice(rotate), ...groups.slice(0, rotate)].slice(0, 4)
}

// One finite stereo print, even with 128 hands. The sustained motors and
// all alerts remain the listener's. Each layer below is a physical transient
// made from filtered friction. Gaps contain no tone, echo or answering tap.
const lengths: Record<Kind, number> = {
  grit: 0.42,
  vapor: 0.61,
  pressure: 0.67,
  contact: 0.36,
  strain: 0.39,
  hollow: 0.31,
  quiet: 0.81,
}
function print(
  ctx: AudioContext,
  cues: InsideCue[],
  { scene, hearing }: Listening,
  turn: number,
  manual: boolean,
) {
  const { mix } = hearing
  const width = mix.mono ? 0 : unit(mix.width)
  const buffer = ctx.createBuffer(2, Math.ceil(1.22 * sampleRate), sampleRate)
  const left = buffer.getChannelData(0),
    right = buffer.getChannelData(1)
  const hands = scene.hands.slice(0, 128)
  const tension = hands.filter((m) => m.state === 'lost' || hurt(m)).length / Math.max(1, hands.length)
  const isolated = manual || scene.sense === 'touch' || scene.focus !== undefined
  const mark =
    (scene.focus !== undefined || scene.sense === 'touch') && cues.length === 1 && cues[0].kind !== 'hollow'
  for (let j = 0; j < cues.length; j++) {
    const { kind, slot, count } = cues[j]
    const h = hands.find((m) => m.slot === slot)
    const pan = bearing(slot) * width
    const l = Math.sqrt((1 - pan) / 2),
      r = Math.sqrt((1 + pan) / 2)
    if (mark) {
      const taps = renderEffect('bearing', slot)
      for (let i = 0; i < taps.length; i++) {
        left[i] += taps[i] * 0.4 * l
        right[i] += taps[i] * 0.4 * r
      }
    }
    let seed = (slot * 16381 + turn * 761 + j * 1327 + 231) | 0
    const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0) / 2147483648
    const force = kind === 'grit' ? unit(h?.cut) : kind === 'vapor' ? unit(h?.heat) : unit(h?.strain)
    const crowd = Math.sqrt(count / Math.max(1, hands.length))
    const detail = 0.73 + 0.27 * unit(h?.strength)
    const level = (isolated ? 0.75 : (0.38 + 0.22 * crowd) * detail) / Math.sqrt(cues.length)
    const offset = Math.floor(((mark ? 0.205 : 0.008) + j * 0.11) * sampleRate)
    const duration = lengths[kind] * (1 - 0.22 * tension - 0.13 * force)
    const n = Math.floor(duration * sampleRate)
    let low = 0,
      body = 0,
      edge = 0,
      dust = 0,
      shell = 0,
      velocity = 0,
      grain = 0
    for (let i = 0; i < n; i++) {
      const u = i / n
      const x = noise()
      low += 0.008 * (x - low)
      body += 0.052 * (x - body)
      edge += 0.26 * (x - edge)
      dust += 0.63 * (x - dust)
      // Short, damped flex of the casing under irregular pressure.
      velocity += 0.0015 * (x - shell) - 0.018 * velocity
      shell += velocity
      const blunt = body - low
      const fine = edge - body
      const air = dust - edge
      const swell = 4 * u * (1 - u)
      const lip = Math.min(1, i / 112, (n - 1 - i) / 310)
      let value: number
      switch (kind) {
        case 'grit':
          // Short irregular fractures over the drag of a loaded cutter.
          if (noise() > 0.994 - 0.008 * force) grain = 0.45 + 0.55 * Math.abs(noise())
          grain *= 0.982
          value = (blunt * 0.39 + (fine + 0.4 * air) * grain * 1.8) * swell
          break
        case 'vapor':
          value = (air * 0.32 + fine * 0.22) * Math.min(1, u * 12) * (1 - u) * (1 + force * 0.34)
          break
        case 'pressure':
          // A comfortable supply moves slowly. The loaded seal shudders.
          value = (shell * 0.63 + low * 0.57 + blunt * (0.12 + force * 0.74)) * swell * (0.42 + 0.65 * force)
          break
        case 'contact':
          value = (blunt + fine * 0.46) * (u < 0.5 ? Math.max(0, 1 - u * 7) : (1 - u) * 1.6)
          break
        case 'strain':
          value = (blunt * 0.82 + fine * 0.5) * Math.max(0, 1 - ((u * 3) % 1) * 1.9)
          break
        case 'hollow':
          // A lost signal falls away. The next, imagined hand draws in
          // from its own bearing and leaves the reply entirely empty.
          value = (blunt + 0.4 * fine) * (count ? (1 - u) ** 2 : u * u)
          break
        case 'quiet':
          value = (shell * 0.34 + low * 0.56 + blunt * 0.12) * swell * swell
      }
      const sample = value * level * lip
      left[i + offset] += l * sample
      right[i + offset] += r * sample
    }
  }
  // Preserve quieter bodies and shared master headroom. No peak normalisation.
  for (const channel of [left, right])
    for (let i = 0; i < channel.length; i++) channel[i] /= 1 + 2.4 * Math.abs(channel[i])
  return buffer
}

export class InsideEar {
  private last?: Listening
  private ctx?: AudioContext
  private source?: AudioBufferSourceNode
  private timer?: number
  private token = 0
  private turn = 0
  private touchedUntil = 0
  private gesture?: { at: number; slot?: number }

  private canHear({ hearing: h, options }: Listening) {
    const { mix, relayGate: gate } = h
    const now = Date.now()
    return (
      !options.paused &&
      !options.quiet &&
      !document.hidden &&
      !sound.isolated &&
      h.active &&
      mix.active &&
      Number.isFinite(mix.level) &&
      mix.level > 0 &&
      !mix.still &&
      Number.isFinite(mix.width) &&
      Number.isFinite(mix.pitch) &&
      mix.pitch > 0 &&
      !h.scanning &&
      !gate.speaking &&
      (h.caption?.priority ?? 0) < 70 &&
      (!gate.cut || gate.cut === this.stop) &&
      now >= gate.blocked &&
      now >= gate.defer &&
      sound.ctx?.state === 'running' &&
      !!sound.outer
    )
  }

  update(scene: InsideScene, hearing: Hearing, options: Options) {
    const next = { scene, hearing, options }
    const before = this.last
    if (this.ctx && (this.ctx !== sound.ctx || before?.hearing.relayGate !== hearing.relayGate)) this.stop()
    if (!this.canHear(next)) return this.stop()
    this.last = next
    if (!this.ctx) {
      this.ctx = sound.ctx!
      this.ctx.addEventListener('statechange', this.stop)
      document.addEventListener('visibilitychange', this.stop)
      document.addEventListener('freeze', this.stop)
      window.addEventListener('pagehide', this.stop)
      hearing.relayGate.cut = this.stop
      this.wait(330)
    } else if (before?.scene.sense !== scene.sense || before.scene.focus !== scene.focus) {
      this.turn = 0
      // A click can precede the React render selecting that very hand.
      if (this.gesture && this.gesture.slot === scene.focus && Date.now() - this.gesture.at < 500) return
      this.wait(360)
    } else if (before.options.pace !== options.pace) this.wait(1150)
  }

  private wait(ms: number) {
    if (this.timer !== undefined) window.clearTimeout(this.timer)
    const token = ++this.token
    const due = Date.now() + ms
    this.timer = window.setTimeout(() => {
      if (token !== this.token) return
      this.timer = undefined
      if (Math.abs(Date.now() - due) > 1500) return this.stop()
      this.play(false)
    }, ms)
  }

  feel(target?: Target) {
    this.play(true, target)
  }

  private play(manual: boolean, target?: Target) {
    const state = this.last,
      ctx = this.ctx,
      output = sound.outer
    if (!state || !ctx || !output || ctx !== sound.ctx || !this.canHear(state)) return this.stop()
    const {
      scene,
      hearing: { mix },
      options,
    } = state
    // Gesture handlers run before React commits a changed focus. In
    // particular, releasing a finger must immediately restore the whole.
    const focus = target === 'absence' ? scene.next.slot : target
    const view = manual ? { ...scene, focus } : scene
    const cues = insideCues(view, this.turn, target)
    const pace = options.pace === 2 || options.pace === 0.5 ? options.pace : 1
    const next = (3060 + ((this.turn * 617) % 917)) / pace
    this.wait(Math.max(1500, next))
    if (!cues.length) return this.release()
    try {
      this.release()
      const buffer = print(ctx, cues, { ...state, scene: view }, this.turn++, manual)
      const source = (this.source = ctx.createBufferSource())
      source.buffer = buffer
      source.playbackRate.value = Math.min(1.2, Math.max(0.92, mix.pitch))
      source.onended = () => {
        source.disconnect()
        if (this.source === source) this.source = undefined
      }
      source.connect(output)
      source.start()
      const first = cues[0]
      this.gesture = manual ? { at: Date.now(), slot: focus } : undefined
      if (manual && mix.haptics && first.kind !== 'hollow') {
        const pulse = Array.from({ length: target === undefined ? 1 : taps(first.slot) }, () => [15, 44])
          .flat()
          .slice(0, -1)
        if (this.vibrate(pulse)) this.touchedUntil = Date.now() + pulse.reduce((a, b) => a + b)
      }
      options.onCue?.(first)
    } catch {
      this.stop()
    }
  }

  private vibrate(pulse: number | number[]) {
    try {
      return navigator.vibrate?.(pulse)
    } catch {
      return false
    }
  }

  private release() {
    const s = this.source
    this.source = undefined
    if (s) {
      s.onended = null
      s.disconnect()
      try {
        if (this.ctx?.state !== 'closed') s.stop()
      } catch {
        // The context may have rejected start() before playback.
      }
    }
    if (this.touchedUntil > Date.now() && (this.last?.hearing.relayGate.defer ?? 0) <= Date.now()) this.vibrate(0)
    this.touchedUntil = 0
  }

  stop = () => {
    if (!this.ctx && !this.last && this.timer === undefined) return
    this.token++
    if (this.timer !== undefined) window.clearTimeout(this.timer)
    this.timer = undefined
    this.ctx?.removeEventListener('statechange', this.stop)
    document.removeEventListener('visibilitychange', this.stop)
    document.removeEventListener('freeze', this.stop)
    window.removeEventListener('pagehide', this.stop)
    const gate = this.last?.hearing.relayGate
    if (gate?.cut === this.stop) gate.cut = undefined
    this.release()
    this.ctx = undefined
    this.last = undefined
    this.gesture = undefined
    this.turn = 0
  }
}
