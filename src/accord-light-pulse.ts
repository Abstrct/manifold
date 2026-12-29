import { useEffect, useRef, useState } from 'react'
import { sound } from './hearing'
import { processLoop, renderEffect, sampleRate } from './sonify'
import type { Mind } from './model'

// Each of the 64 words has its own texture, spacing and number of taps.
// There is no dependence on the listener's hand, guild or voice settings.
export function shape(word: number) {
  return { texture: Math.floor(word / 16), gap: 0.098 + (word % 4) * 0.032, count: 1 + ((word >> 2) & 3) }
}

let textures: Float32Array[] | undefined
export function pulse(word: number) {
  textures ??= [
    renderEffect('touch', 0),
    renderEffect('work', 0).slice(Math.round(0.218 * sampleRate)),
    processLoop('mine').slice(Math.round(0.32 * sampleRate)),
    processLoop('refine').slice(Math.round(0.32 * sampleRate)),
  ]
  const { texture, gap, count } = shape(word)
  const data = new Float32Array(sampleRate)
  function add(time: number, arr: Float32Array, level: number, length: number) {
    const start = Math.round(time * sampleRate),
      n = Math.round(sampleRate * length)
    for (let i = 0; i < n; i++) data[start + i] += arr[i] * level * Math.min(i / 140, (n - i) / 820, 1)
  }
  add(0, textures[texture], [3.7, 1, 0.58, 0.54][texture], 0.121)
  for (let i = 0; i < count; i++) add(0.104 + (i + 1) * gap, textures[0], 2.7, 0.088)
  return data
}
function send(word: number, i: number, h: Mind['hearing']) {
  const ctx = sound.ctx!,
    raw = pulse(word)
  const buffer = ctx.createBuffer(1, raw.length, sampleRate)
  buffer.getChannelData(0).set(raw)
  const node = ctx.createBufferSource(),
    pan = ctx.createStereoPanner()
  node.buffer = buffer
  node.playbackRate.value = h.mix.pitch
  pan.pan.value = h.mix.mono ? 0 : (i - 1) * 0.61 * h.mix.width
  node.connect(pan).connect(sound.outer!)
  node.start()
  return () => {
    if (ctx.state !== 'closed') node.stop()
    node.disconnect()
    pan.disconnect()
  }
}
export function useLightSound(h: Mind['hearing'], syllables: number[], until: number) {
  const latest = useRef(h)
  latest.current = h
  const [now, set] = useState<number>()
  const [tip, say] = useState('')
  const cancel = useRef<(() => void) | undefined>(undefined)
  function stop() {
    cancel.current?.()
    cancel.current = undefined
    set(undefined)
  }
  function play() {
    stop()
    say('')
    if (document.hidden || h.mix.still || Date.now() >= until) return
    if (!h.active) h.enable()
    const start = Date.now()
    let due = 0,
      i = 0,
      release: (() => void) | undefined
    const timer = window.setInterval(() => {
      const h = latest.current,
        t = Date.now(),
        gate = h.relayGate
      if (
        document.hidden ||
        t < start ||
        t >= until ||
        t - start > 10000 ||
        h.scanning ||
        h.mix.still ||
        (h.caption?.priority ?? 0) >= 70 ||
        gate?.speaking ||
        gate?.cut ||
        gate?.blocked > t ||
        gate?.defer > t ||
        sound.isolated
      ) {
        say('I leave room for my other senses.')
        return stop()
      }
      if (!h.active || !h.mix.level || !sound.outer || sound.ctx?.state !== 'running') {
        if (!release && t - start < 1500) return
        say('I cannot hear this pattern right now.')
        return stop()
      }
      if (t < due) return
      if (i >= syllables.length) return stop()
      try {
        release?.()
        release = send(syllables[i], i, h)
        due = t + Math.ceil(1000 / h.mix.pitch)
        set(i++)
      } catch {
        say('I cannot hear this pattern right now.')
        stop()
      }
    }, 65)
    cancel.current = () => {
      window.clearInterval(timer)
      release?.()
    }
  }
  useEffect(() => () => cancel.current?.(), [syllables, until])
  return { now, tip, play, stop }
}
