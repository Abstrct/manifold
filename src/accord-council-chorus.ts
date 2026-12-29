// Conduct existing machine sounds. Each seat has the taps and bearing it
// has in Council, including empty space for a hand we did not observe.
import { useLayoutEffect, useRef, useState } from 'react'
import { sound } from './hearing'
import { renderEffect, sampleRate } from './sonify'
import type { Mind } from './model'
import { position } from './accord-council-sound'
import type { Cause } from './accord-council-mark'
import { compare, type Echo } from './accord-council-breath'

export type Part = { cause: Cause; signs: string; together?: string; final?: boolean }
export function parts(e: Echo): Part[] {
  const match = compare(e)
  return [
    { cause: e.cause, signs: e.first.signs },
    { cause: e.cause, signs: e.second.signs, together: match.resolved ? match.returned : undefined, final: true },
  ]
}
const step = 0.53
const length = (p: Part) => p.signs.length * step + (p.together ? 1.32 : 0.56)
export function chorus(sequence: Part[], width: number) {
  const size = Math.ceil(sequence.reduce((n, p) => n + length(p), 0) * sampleRate)
  const left = new Float32Array(size),
    right = new Float32Array(size)
  const tap = renderEffect('touch', 0)
  const clicks: { at: number; seats: number[]; part: number }[] = []
  let time = 0
  function place(raw: Float32Array, start: number, pan: number, strength: number, offset = 0, span = 0.9) {
    const t = Math.round((time + start) * sampleRate),
      from = Math.round(offset * sampleRate)
    const n = Math.min(size - t, raw.length - from, Math.round(span * sampleRate))
    const a = Math.sqrt(0.5 * (1 - pan * width)),
      b = Math.sqrt(0.5 * (1 + pan * width))
    for (let i = 0; i < n; i++) {
      const d = raw[from + i] * strength * Math.min(1, i / 100, (n - i) / 950)
      left[t + i] += d * a
      right[t + i] += d * b
    }
  }
  for (const p of sequence) {
    const part = p.final ? 1 : 0
    const n = p.signs.length
    const last = Array.from(p.together || '', (c, i) => (c === '+' ? i : -1)).filter((i) => i >= 0)
    for (let i = 0; i < n; i++) {
      const c = p.signs[i],
        pan = 0.88 * position(i + 1, n),
        t = i * step
      clicks.push({ at: time + t, seats: c === '.' ? [] : [i], part })
      if (c === '.') continue
      for (let k = 0; k <= i; k++) place(tap, t + k * 0.063, pan, 2.1, 0, 0.073)
      const answer = t + i * 0.063 + 0.089
      if (c === '-') place(renderEffect('no', 0), answer, pan, 0.46)
      if (c !== '+') continue
      const timbre = renderEffect('steady', i)
      place(timbre, answer, pan, 0.92, 0.218, 0.48)
      if (p.cause === 'spare') place(renderEffect('generation', i), answer, pan, 0.32, 0.218, 0.41)
      else place(renderEffect('beat', i), answer, pan, 0.69)
      // Only the same qualifying seats return together. A silent seat
      // cannot fill out the response, even when both counts looked high.
      if (last.includes(i)) {
        const t2 = n * step + 0.34
        place(timbre, t2, pan, 1.18 / Math.sqrt(last.length), 0.218, 0.48)
        place(
          renderEffect(p.cause === 'spare' ? 'generation' : 'ready', i),
          t2,
          pan,
          0.43 / last.length,
          0.218,
          0.82,
        )
      }
    }
    clicks.push({ at: time + n * step + 0.29, seats: last, part })
    time += length(p)
  }
  for (const channel of [left, right])
    for (let i = 0; i < channel.length; i++) channel[i] /= 1 + 2 * Math.abs(channel[i])
  return { left, right, clicks }
}

export type Sweep = { seats: number[]; part: number }
export function useChorus(m: Mind, enabled: boolean) {
  const live = useRef({ m, enabled })
  live.current = { m, enabled }
  const [pulse, show] = useState<Sweep>()
  const [tip, say] = useState('')
  const stopRef = useRef<() => void>(() => {})
  const stop = () => stopRef.current()
  useLayoutEffect(() => {
    if (!enabled) stop()
  }, [enabled])
  useLayoutEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', stop)
    window.addEventListener('manifold-rest', stop)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', stop)
      window.removeEventListener('manifold-rest', stop)
      stop()
    }
  }, [])

  function play(sequence: Part[], explicit = false) {
    stop()
    say('')
    const { m, enabled } = live.current
    if (!enabled || document.hidden || m.hearing.mix.still || m.conductor.shift?.active) return
    if (!m.hearing.active) {
      if (!explicit) return
      m.hearing.enable()
    }
    const requested = Date.now()
    let node: AudioBufferSourceNode | undefined,
      ctx: AudioContext | undefined,
      buffer: ReturnType<typeof chorus> | undefined,
      start = 0,
      pitch = 1,
      width = 0,
      cursor = 0
    const gate = m.hearing.relayGate
    const stopNow = () => {
      if (stopRef.current !== stopNow) return
      stopRef.current = () => {}
      window.clearInterval(timer)
      if (gate?.cut === stopNow) gate.cut = undefined
      if (node) {
        node.onended = null
        try {
          node.stop()
        } catch {
          /* Interrupted before start. */
        }
        node.disconnect()
      }
      show(undefined)
    }
    stopRef.current = stopNow
    show({ seats: [], part: 0 })
    const timer = window.setInterval(() => {
      const { m, enabled } = live.current,
        h = m.hearing,
        mix = h.mix,
        now = Date.now()
      const area = mix.mono ? 0 : mix.width
      if (
        !enabled ||
        document.hidden ||
        document.querySelector('dialog[open]') ||
        now < requested ||
        now - requested > 16_000 ||
        !Number.isFinite(mix.pitch) ||
        mix.pitch <= 0 ||
        !Number.isFinite(area) ||
        area < 0 ||
        area > 1 ||
        h.scanning ||
        mix.still ||
        m.conductor.shift?.active ||
        (h.caption?.priority ?? 0) >= 70 ||
        sound.isolated ||
        h.relayGate !== gate ||
        gate?.speaking ||
        gate?.defer > now ||
        gate?.blocked > now ||
        (gate?.cut && gate.cut !== stopNow)
      ) {
        say('I leave room for my other senses.')
        return stopNow()
      }
      if (!h.active || !mix.level || !sound.outer || sound.ctx?.state !== 'running') {
        if (!node && explicit && now - requested < 1300) return
        say('The sound has faded.')
        return stopNow()
      }
      if (!node) {
        try {
          ctx = sound.ctx
          pitch = mix.pitch
          width = area
          buffer = chorus(sequence, width)
          const pcm = ctx.createBuffer(2, buffer.left.length, sampleRate)
          pcm.getChannelData(0).set(buffer.left)
          pcm.getChannelData(1).set(buffer.right)
          node = ctx.createBufferSource()
          node.buffer = pcm
          node.playbackRate.value = pitch
          node.connect(sound.outer)
          node.onended = stopNow
          if (gate) gate.cut = stopNow
          start = now
          node.start()
        } catch {
          say('I cannot hear the seats just now.')
          return stopNow()
        }
      }
      if (!buffer || ctx !== sound.ctx || width !== area || pitch !== mix.pitch) return stopNow()
      const at = ((now - start) * pitch) / 1000
      if (at * sampleRate >= buffer.left.length) return stopNow()
      while (cursor < buffer.clicks.length && buffer.clicks[cursor].at <= at) show(buffer.clicks[cursor++])
    }, 60)
  }
  return { pulse, tip, play, stop }
}
