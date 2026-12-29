import { useEffect, useRef, useState } from 'react'
import { sound } from './hearing'
import { processLoop, renderEffect, sampleRate } from './sonify'
import type { Mind } from './model'
import type { Stance } from './accord-council-book'

export type Answer = {
  n: number
  stance: Stance
  holding: boolean
  ended?: 'released' | 'elapsed'
}
export const position = (n: number, size: number) => -Math.cos((Math.PI * (n - 1)) / (size - 1))
export const posture: Record<Stance, string> = {
  support: 'Supports',
  oppose: 'Dissents',
  withdraw: 'Withdrawn',
  missing: 'No answer',
  close: 'Closed',
  conflict: 'Conflicting answers',
}
let air: Float32Array | undefined
// The seat number is audible even on one speaker. Seat taps have no
// connection to family bearings. A missing answer has no closing sound.
export function answerPCM(mark: Answer) {
  const data = new Float32Array(Math.round(1.41 * sampleRate))
  function add(t: number, raw: Float32Array, level: number, from = 0, length = raw.length / sampleRate) {
    const k = Math.round(t * sampleRate),
      f = Math.round(from * sampleRate),
      n = Math.min(data.length - k, raw.length - f, Math.round(length * sampleRate))
    for (let j = 0; j < n; j++) data[k + j] += raw[f + j] * level * Math.min(1, j / 95, (n - j) / 540)
  }
  const tap = renderEffect('touch', 0)
  for (let i = 0; i < mark.n; i++) add(i * 0.087, tap, 2.2)
  const t = mark.n * 0.087 + 0.075
  if (mark.stance === 'support') {
    add(t, renderEffect('yes', 0), 0.75)
    if (mark.holding) add(t + 0.36, renderEffect('work', 0), 1, 0.218, 0.38)
    else if (mark.ended === 'released') add(t + 0.36, renderEffect('no', 0), 0.54)
    else if (mark.ended === 'elapsed') {
      air ??= processLoop('refine')
      add(t + 0.36, air, 0.39, 0.35, 0.38)
    }
  } else if (mark.stance === 'oppose') add(t, renderEffect('no', 0), 0.85)
  else if (mark.stance === 'withdraw' || mark.stance === 'close' || mark.stance === 'conflict') {
    air ??= processLoop('refine')
    add(t, air, 0.38, 0.35, 0.46)
    if (mark.stance === 'conflict') add(t + 0.18, renderEffect('no', 0), 0.83)
  }
  return data
}

function send(a: Answer, n: number, h: Mind['hearing']) {
  const ctx = sound.ctx!,
    raw = answerPCM(a)
  const buffer = ctx.createBuffer(1, raw.length, sampleRate)
  buffer.getChannelData(0).set(raw)
  const node = ctx.createBufferSource(),
    pan = ctx.createStereoPanner()
  node.buffer = buffer
  node.playbackRate.value = h.mix.pitch
  pan.pan.value = h.mix.mono ? 0 : position(a.n, n) * 0.84 * h.mix.width
  node.connect(pan).connect(sound.outer!)
  node.start()
  return () => {
    if (ctx.state !== 'closed') node.stop()
    node.disconnect()
    pan.disconnect()
  }
}
export function useCouncilSound(h: Mind['hearing'], enabled: boolean, marks: Answer[]) {
  const [now, set] = useState<number>()
  const [tip, say] = useState('')
  const timeline = useRef<Answer[]>([])
  const pending = useRef<number>(0)
  const release = useRef<(() => void) | undefined>(undefined)
  const live = useRef({ h, enabled })
  live.current = { h, enabled }
  function stop() {
    window.clearInterval(pending.current)
    timeline.current = []
    release.current?.()
    release.current = undefined
    set(undefined)
  }
  function play(one?: number) {
    stop()
    say('')
    if (!enabled || document.hidden || h.mix.still) return
    if (!h.active) h.enable()
    const seq = one ? marks.filter((v) => v.n === one) : marks
    timeline.current = seq.slice()
    let due = 0
    const start = Date.now()
    pending.current = window.setInterval(() => {
      const { h, enabled } = live.current
      const gate = h.relayGate,
        t = Date.now()
      if (
        document.hidden ||
        !enabled ||
        h.scanning ||
        h.mix.still ||
        (h.caption?.priority ?? 0) >= 70 ||
        gate?.speaking ||
        gate?.cut ||
        gate?.blocked > t ||
        gate?.defer > t ||
        sound.isolated ||
        t - start > 24000 ||
        t < start
      ) {
        say('I leave room for my other senses.')
        return stop()
      }
      if (!h.active || !h.mix.level || !sound.outer || sound.ctx?.state !== 'running') {
        if (!release.current && t - start < 1500) return
        say('I cannot hear the council just now.')
        return stop()
      }
      if (t < due) return
      release.current?.()
      release.current = undefined
      const mark = timeline.current.shift()
      if (!mark) return stop()
      try {
        release.current = send(mark, marks.length, h)
        set(mark.n)
        due = t + Math.ceil(1460 / h.mix.pitch)
      } catch {
        say('I cannot hear the council just now.')
        stop()
      }
    }, 75)
  }
  const key = JSON.stringify(marks)
  useEffect(() => {
    if (!enabled) stop()
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('manifold-rest', stop)
    window.addEventListener('pagehide', stop)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('manifold-rest', stop)
      window.removeEventListener('pagehide', stop)
      stop()
    }
  }, [key, enabled])
  return { now, play, stop, tip }
}
