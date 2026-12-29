import { useEffect, useState } from 'react'
import type { Mind } from './model'
import { sound } from './hearing'
import { processLoop, renderEffect, sampleRate } from './sonify'
import { kinds, type Kind, type Pulse } from './undertone-model'

export type Mark =
  { side: 'within' | 'beyond'; kind: Kind; count: number } | { side: 'center'; kind: 'power'; count: number }

export function sweep(pulse: Pulse) {
  const result: Mark[] = []
  const p = pulse.power
  if (p?.capacity && p.load > 0)
    result.push({ side: 'center', kind: 'power', count: Math.min(1, p.load / p.capacity) })
  for (const kind of kinds) {
    for (const side of ['within', 'beyond'] as const) {
      const count = pulse[side]?.[kind]
      if (count) result.push({ side, kind, count })
    }
  }
  return result
}

// The material belongs to the existing machines. Remove the identifying
// taps from the assembly sound. A remote job has no local hand bearing,
// success accent or alert. Its second breath survives mono playback.
const materials = new Map<Mark['kind'], Float32Array>()
export function texture(mark: Mark) {
  const { kind, side } = mark
  let raw = materials.get(kind)
  if (!raw) {
    raw =
      kind === 'power'
        ? renderEffect('steady', 0).slice(Math.round(0.218 * sampleRate))
        : kind === 'BUILD'
          ? renderEffect('work', 0).slice(Math.round(0.218 * sampleRate))
          : processLoop(kind === 'RAID' ? 'raid' : kind === 'MINE' ? 'mine' : 'refine').slice(
              Math.round(0.28 * sampleRate),
            )
    materials.set(kind, raw)
  }
  const out = new Float32Array(Math.round(0.736 * sampleRate))
  const pair = side === 'beyond'
  const strength = side === 'center' ? 0.29 + 0.3 * mark.count : 0.36 + 0.12 * Math.min(2, Math.log10(mark.count))
  for (let i = 0; i < out.length; i++) {
    const time = i / sampleRate
    const t = pair && time > 0.386 ? time - 0.386 : time
    const envelope = Math.max(0, Math.min(1, t / 0.04, ((pair ? 0.272 : 0.73) - t) / 0.142))
    out[i] = (raw[i] || 0) * envelope * strength
  }
  return out
}

export function permitted(h: Mind['hearing'], until: number) {
  const gate = h.relayGate,
    now = Date.now()
  return (
    h.active &&
    now < until &&
    h.mix.level > 0 &&
    !h.mix.still &&
    h.mix.pitch > 0 &&
    !document.hidden &&
    !h.scanning &&
    !gate.speaking &&
    !gate.cut &&
    !(gate.blocked > now || gate.defer > now) &&
    (h.caption?.priority || 0) < 70 &&
    !sound.isolated &&
    !!sound.outer &&
    sound.ctx?.state === 'running'
  )
}

function play(mark: Mark, h: Mind['hearing']) {
  const ctx = sound.ctx!,
    samples = texture(mark)
  const buffer = ctx.createBuffer(1, samples.length, sampleRate)
  buffer.getChannelData(0).set(samples)
  const source = ctx.createBufferSource(),
    pan = ctx.createStereoPanner()
  source.buffer = buffer
  source.playbackRate.value = h.mix.pitch
  pan.pan.value =
    (h.mix.mono ? 0 : h.mix.width) * (mark.side === 'center' ? 0 : mark.side === 'within' ? -0.72 : 0.8)
  source.connect(pan).connect(sound.outer!)
  source.start()
  return () => {
    if (ctx.state !== 'closed') source.stop()
    source.disconnect()
    pan.disconnect()
  }
}

export function useSweep(h: Mind['hearing'], pulse: Pulse, until: number) {
  const [current, show] = useState<Mark>()
  const [failed, fail] = useState(false)
  const marks = sweep(pulse)
  const key = JSON.stringify(marks)
  const gate = h.relayGate
  const allow = until && h.active && !h.mix.still && !h.scanning && (h.caption?.priority ?? 0) < 70
  useEffect(() => {
    show(undefined)
    fail(false)
    if (!allow || !marks.length) return
    let index = 0,
      next = 0,
      cut: (() => void) | undefined,
      timeout = 0
    function rest() {
      cut?.()
      cut = undefined
      show(undefined)
    }
    function listen() {
      if (Date.now() >= until || document.hidden) return rest()
      if (!permitted(h, until)) {
        if (cut) rest()
      } else if (Date.now() >= next) {
        rest()
        const mark = marks[index]
        try {
          cut = play(mark, h)
          show(mark)
        } catch {
          fail(true)
          return
        }
        index = (index + 1) % marks.length
        next = Date.now() + Math.ceil(950 / h.mix.pitch) + (index === 0 ? 2300 : 0)
        window.clearTimeout(timeout)
        timeout = window.setTimeout(rest, Math.ceil(748 / h.mix.pitch))
      }
    }
    const timer = window.setInterval(listen, 100)
    return () => {
      window.clearInterval(timer)
      window.clearTimeout(timeout)
      cut?.()
    }
  }, [key, until, allow, gate, h.mix.mono, h.mix.width, h.mix.pitch, h.mix.level])
  return { current, failed }
}
