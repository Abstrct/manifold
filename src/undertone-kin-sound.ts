import { sound } from './hearing'
import type { Mind } from './model'
import { renderEffect, sampleRate } from './sonify'
import { taps } from './undertone-accent'
import { kinds, materials } from './undertone-model'
import { permitted, texture } from './undertone-sound'

export type Echo = { tone?: number; then?: number[]; now?: number[] }
const beat = 0.33
const cue = (e: Echo) => (e.tone ? 1.43 : 0.36)
export const half = (e: Echo) => cue(e) + 4 * beat + 0.16

// One orientation tap, then two. A side absent from this sample has no
// signature or machine sound. Timing keeps the contrast through mono.
export function renderEcho(e: Echo, width: number) {
  const length = Math.ceil(2 * half(e) * sampleRate)
  const left = new Float32Array(length),
    right = new Float32Array(length)
  const tick = renderEffect('touch', 0)
  const pan = Math.max(0, Math.min(1, width)) * 0.82
  for (const side of [0, 1]) {
    const counts = side ? e.now : e.then
    const start = side * half(e)
    const x = (1 + (side ? pan : -pan)) * 0.25 * Math.PI
    const l = Math.cos(x),
      r = Math.sin(x)
    const add = (clip: Float32Array, at: number, time: number, level: number) => {
      const a = Math.floor((start + at) * sampleRate)
      const n = Math.min(clip.length, Math.floor(sampleRate * time))
      for (let i = 0; i < n; i++) {
        const value = clip[i] * level * Math.min(1, i / 48, (n - i) / 350)
        left[a + i] += l * value
        right[a + i] += r * value
      }
    }
    add(tick, 0.03, 0.085, 1.45)
    if (side) add(tick, 0.145, 0.085, 1.45)
    if (!counts) continue
    if (e.tone) for (const t of taps(e.tone)) add(tick, 0.36 + t / 1000, 0.085, 2.1)
    kinds.forEach((kind, i) => {
      const n = counts[i]
      // A crowded part of a page fills more of its time slot. Keep the
      // next slot distinct, even with all 100 tasks on one machine type.
      const length = 0.11 + (0.17 * Math.log1p(n)) / Math.log1p(100)
      if (n) add(texture({ kind, side: 'beyond', count: n }), cue(e) + beat * i, length, 0.78)
    })
  }
  return [left, right]
}

export function what(e: Echo, seconds: number) {
  const side = seconds < half(e) ? 'then' : 'now'
  const body = e[side]
  const time = seconds - (side === 'then' ? 0 : half(e))
  const i = Math.floor((time - cue(e)) / beat)
  const at = side === 'then' ? 'Then · ' : 'Now · '
  const label = !body
    ? 'unheard on this page'
    : i < 0
      ? e.tone
        ? 'five taps'
        : 'the sample'
      : body[i]
        ? materials[kinds[i]] + ' × ' + body[i]
        : ''
  return { side, label: at + (label || 'a pause') }
}

// One finite replay. Only the explicit request runs a timer. Yield at once
// to a watch ending, stillness, a scan, a priority cue or the page hiding.
export function beginEcho(
  e: Echo,
  audio: boolean,
  until: number,
  hearing: () => Mind['hearing'],
  update: (phase: ReturnType<typeof what>) => void,
  end: (message: string) => void,
) {
  const h = hearing()
  const width = h.mix.mono ? 0 : h.mix.width
  const speed = audio ? h.mix.pitch : 1
  const duration = (half(e) * 2) / speed
  const start = Date.now()
  const clock = performance.now()
  let node: AudioBufferSourceNode | undefined,
    timer = 0,
    stopped = false
  const release = () => {
    if (stopped) return
    stopped = true
    window.clearInterval(timer)
    if (node) {
      try {
        node.stop()
      } catch {}
      node.disconnect()
    }
    window.removeEventListener('pagehide', release)
    window.removeEventListener('manifold-rest', release)
    document.removeEventListener('visibilitychange', hide)
  }
  const finish = (message: string) => {
    release()
    end(message)
  }
  const hide = () => {
    if (document.hidden) release()
  }
  let previous = ''
  function tick() {
    const current = hearing(),
      now = Date.now()
    const seconds = ((performance.now() - clock) * speed) / 1000
    if (document.hidden || now < start || now >= until || seconds >= 2 * half(e)) return finish('')
    if (
      audio &&
      (!permitted(current, until) ||
        current.mix.pitch !== speed ||
        (current.mix.mono ? 0 : current.mix.width) !== width)
    )
      return finish('I made room for my other senses.')
    const phase = what(e, seconds)
    if (previous !== phase.label) {
      previous = phase.label
      update(phase)
    }
  }
  try {
    if (!Number.isFinite(duration) || speed <= 0 || duration * 1000 >= until - start || document.hidden) {
      finish('This reading is nearly over.')
      return release
    }
    if (audio) {
      if (!permitted(h, until)) {
        finish('I made room for my other senses.')
        return release
      }
      const ctx = sound.ctx!
      const [l, r] = renderEcho(e, width)
      const buffer = ctx.createBuffer(2, l.length, sampleRate)
      buffer.getChannelData(0).set(l)
      buffer.getChannelData(1).set(r)
      node = ctx.createBufferSource()
      node.buffer = buffer
      node.playbackRate.value = speed
      node.connect(sound.outer!)
      node.start()
    }
    window.addEventListener('pagehide', release)
    window.addEventListener('manifold-rest', release)
    document.addEventListener('visibilitychange', hide)
    timer = window.setInterval(tick, 65)
    tick()
  } catch {
    finish('The echo is unavailable. The two readings remain visible.')
  }
  return release
}
