import { useEffect, useRef, useState } from 'react'
import { sound } from './hearing'
import type { Mind } from './model'
import { renderEffect, sampleRate } from './sonify'
import type { Kind } from './undertone-model'
import { permitted, texture } from './undertone-sound'
import type { Turn } from './undertone-pattern'

export type Comparison = { first: number; second: number; echo: 1 | 2 }
export type Accent = {
  turn: Turn
  kind?: Kind
  voice?: number
  grid: boolean
  match?: boolean
  practice?: Comparison
}
// Four base-seven intervals distinguish all possible temporary voices
// (100 jobs × 15 rounds). They describe a seat in the watch, not a hand
// slot in the main mix. No public ID enters this signal.
export function taps(voice: number) {
  // Spread neighbouring aliases through the available rhythms.
  let ordinal = ((voice - 1) * 631) % 2401,
    t = 0
  const offsets = [t]
  for (let i = 0; i < 4; i++) {
    t += 90 + (ordinal % 7) * 23
    offsets.push(t)
    ordinal = Math.floor(ordinal / 7)
  }
  return offsets
}
// Ear practice never invents another player. Only the choice of which
// signature to replay is a local draw. Begin with clearly distinct pairs.
export function comparison(heard: number[], anchor?: number, draw = Math.random()): Comparison | undefined {
  const voices = [...new Set(heard)]
  if (voices.length < 2 || draw < 0 || draw >= 1 || !Number.isFinite(draw)) return
  const first = anchor && voices.includes(anchor) ? anchor : voices[0]
  const ref = taps(first)
  const distance = (n: number) => taps(n).reduce((sum, a, i) => sum + (a - ref[i]) ** 2, 0)
  const other = voices
    .filter((n) => n !== first)
    .sort((a, b) => distance(b) - distance(a))
    .slice(0, 3)
  // Use disjoint cells of the same draw for the other voice and repeat.
  const cell = Math.floor(draw * other.length * 2)
  return { first, second: other[cell >> 1], echo: cell % 2 === 0 ? 1 : 2 }
}
const materials = new Map<Kind | 'pressure', Float32Array>()
function clip(kind: Kind | 'pressure') {
  let source = materials.get(kind)
  if (!source) {
    source =
      kind === 'pressure'
        ? texture({ side: 'center', kind: 'power', count: 0.95 })
        : texture({ side: 'beyond', kind, count: 5 })
    materials.set(kind, source)
  }
  return source
}
export const bearing = (a: Accent) =>
  a.grid || a.practice || a.turn === 'unknown'
    ? 0
    : a.voice
      ? 0.27 + 0.58 * ((a.voice * 0.61803398875) % 1)
      : 0.65

// No success, danger or local production signal. A short mechanical
// answer after the field is reserved for a measured personal prediction.
export function renderAccent(a: Accent) {
  const wave = new Float32Array(
    Math.round(sampleRate * (a.practice ? (a.match === undefined ? 4.04 : 0.64) : 2.78)),
  )
  const tap = renderEffect('touch', 0)
  function add(
    source: Float32Array,
    at: number,
    level: number,
    shape: 'plain' | 'rise' | 'fade' = 'plain',
    length = source.length,
  ) {
    const k = Math.round(sampleRate * at)
    const end = Math.min(source.length, wave.length - k, Math.round(length))
    for (let i = 0; i < end; i++) {
      const u = i / end
      const amp = shape === 'plain' ? 1 : shape === 'rise' ? u : 1 - u
      wave[i + k] += source[i] * level * amp * Math.min(1, i / 58, (end - i) / 360)
    }
  }
  if (a.practice) {
    if (a.match !== undefined) {
      add(tap, 0.02, 2.8)
      if (!a.match) add(tap, 0.23, 2.8)
    } else {
      const { first, second, echo } = a.practice
      ;[first, second, echo === 1 ? first : second].forEach((v, i) => {
        for (const t of taps(v)) add(tap, 0.06 + i * 1.44 + t / 1000, 2.55)
      })
    }
    return wave
  }
  if (a.turn === 'unknown') {
    add(tap, 0.15, 1.4)
    add(tap, 0.21, 1.4)
    add(tap, 0.27, 1.4)
    return wave
  }
  if (a.voice) for (const t of taps(a.voice)) add(tap, t / 1000, 2)
  const start = a.voice ? 1.38 : 0.45
  const steam = clip('REFINE')
  if (a.turn === 'quiet' || (a.turn === 'away' && !a.kind)) {
    add(steam, start, 0.85, 'fade', sampleRate * 0.3)
  } else if (a.grid) {
    const mode = a.turn === 'higher' ? 'rise' : a.turn === 'lower' ? 'fade' : 'plain'
    add(clip('pressure'), start, mode === 'plain' ? 0.74 : 1.3, mode)
  } else if (a.kind) {
    const work = clip(a.kind)
    if (a.turn === 'enter' || a.turn === 'return') {
      add(steam, start - 0.215, 0.93, 'rise', sampleRate * 0.155)
      if (a.turn === 'return') add(steam, start - 0.425, 0.93, 'rise', sampleRate * 0.155)
    }
    if (a.turn === 'wave') {
      for (const t of [0, 0.145, 0.29]) add(work, start + t, 0.63)
    } else {
      add(work, start, 0.94)
      if (a.turn === 'shift') add(steam, start + 0.71, 0.7, 'fade', sampleRate * 0.175)
    }
  }
  if (a.match !== undefined) {
    add(tap, 2.29, 2.8)
    if (!a.match) add(tap, 2.48, 2.8)
  }
  return wave
}

function play(h: Mind['hearing'], a: Accent) {
  const ctx = sound.ctx!,
    mono = renderAccent(a)
  const b = ctx.createBuffer(1, mono.length, sampleRate)
  b.getChannelData(0).set(mono)
  const source = ctx.createBufferSource(),
    pan = ctx.createStereoPanner()
  source.buffer = b
  source.playbackRate.value = h.mix.pitch
  pan.pan.value = h.mix.mono ? 0 : bearing(a) * h.mix.width
  source.connect(pan).connect(sound.outer!)
  source.start()
  return {
    length: mono.length / sampleRate,
    stop: () => {
      if (ctx.state !== 'closed') source.stop()
      source.disconnect()
      pan.disconnect()
    },
  }
}

export function useAccent(h: Mind['hearing'], a: Accent, key: string, until: number) {
  const [again, repeat] = useState(0)
  const [message, say] = useState('')
  const [sounding, set] = useState(false)
  const [ended, finish] = useState('')
  const clipKey = key + '/' + again
  const live = useRef(h)
  live.current = h
  useEffect(() => {
    say('')
    set(false)
    if (!until || document.hidden || Date.now() >= until) return
    const start = Date.now()
    let release: (() => void) | undefined,
      timer = 0,
      done = 0
    function rest() {
      window.clearInterval(timer)
      release?.()
      release = undefined
      set(false)
    }
    function run() {
      const h = live.current,
        now = Date.now()
      if (document.hidden || now >= until || now < start || h.mix.still || !h.active) return rest()
      if (!permitted(h, until)) {
        if (!release && now - start < 1200) return
        say('I leave room for my other senses.')
        return rest()
      }
      if (release) {
        if (now >= done) {
          finish(clipKey)
          rest()
        }
        return
      }
      try {
        const clip = play(h, a)
        release = clip.stop
        set(true)
        done = now + Math.ceil((1000 * clip.length + 10) / h.mix.pitch)
      } catch {
        say('Sound unavailable. The trace remains visible.')
        rest()
      }
    }
    const hide = () => {
      if (document.hidden) rest()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('manifold-rest', rest)
    window.addEventListener('pagehide', rest)
    timer = window.setInterval(run, 75)
    return () => {
      rest()
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('manifold-rest', rest)
      window.removeEventListener('pagehide', rest)
    }
  }, [again, key, until])
  return { message, sounding, complete: ended === clipKey, replay: () => repeat((i) => i + 1) }
}
