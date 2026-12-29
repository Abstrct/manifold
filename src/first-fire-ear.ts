import { bearing, sampleRate, renderEffect } from './sonify'
import { dreamPCM } from './dream-sound'
import type { Mix } from './hearing'
import { fireStages, type Fire } from './first-fire'

export const change = [0, 2.85, 5.35, 9.6] as const

// Shared power disappears between two breaths. Keep each individual
// machine turning without restarting its loop if it can still carry itself.
export function feelFire(ctx: AudioContext, output: AudioNode, mix: Mix, f: Fire) {
  const stages = fireStages(f)
  const chosen = f.pick.slot
  const buffer = (data: Float32Array) => {
    const b = ctx.createBuffer(1, data.length, sampleRate)
    b.getChannelData(0).set(data)
    return b
  }
  const air = buffer(dreamPCM('rest'))
  const master = ctx.createGain()
  master.connect(output)
  const nodes: AudioBufferSourceNode[] = []
  const start = ctx.currentTime + 0.06
  function light(b: AudioBuffer, slot: number, when: number, level: number, speed: number, bed = false) {
    const s = ctx.createBufferSource(),
      pan = ctx.createStereoPanner(),
      g = ctx.createGain()
    nodes.push(s)
    s.buffer = b
    s.loop = bed
    s.playbackRate.value = speed
    pan.pan.value = mix.mono ? 0 : bearing(slot) * mix.width
    g.gain.value = level
    s.connect(g).connect(pan).connect(master)
    s.onended = () => {
      s.disconnect()
      pan.disconnect()
      g.disconnect()
    }
    s.start(start + when, bed ? b.duration * ((slot * 0.618034) % 1) : 0)
    if (bed) s.stop(start + change[3])
    return g.gain
  }
  for (const h of f.group) {
    const g = light(air, h.slot, 0, 0, (0.86 + ((h.slot * 0.137) % 0.27)) * mix.warmth, true)
    for (const i of [0, 1, 2]) {
      const yes = stages[i].includes(h.slot)
      const weight = 0.48 / Math.sqrt(Math.max(1, stages[i].length))
      g.setTargetAtTime(
        yes ? weight : 0,
        start + change[i] + (i === 2 && h.slot === chosen ? 0.78 : 0),
        i === 1 ? 0.1 : 0.22,
      )
    }
  }
  const mark = (kind: Parameters<typeof renderEffect>[0], when: number, level: number) =>
    light(buffer(renderEffect(kind, chosen)), chosen, when, level, mix.pitch)
  mark('bearing', 0.18, 0.64)
  if (f.group.some((v) => v.share > 0)) mark('power', change[1] - 0.09, 0.64)
  else mark('bearing', change[1], 0.64)
  mark('refined', change[2], 0.56)
  mark(f.warm >= 0 ? 'recovery' : 'stalled', change[2] + 0.84, 0.66)
  if (f.warm >= 0) {
    const rotor = light(buffer(dreamPCM('mine')), chosen, change[2] + 1, 0, mix.warmth * 0.75, true)
    rotor.setTargetAtTime(0.38, start + change[2] + 1, 0.35)
  }
  mark('bearing', change[3] - 0.88, 0.5)
  master.gain.setValueAtTime(1, start)
  master.gain.setTargetAtTime(0, start + change[3] - 0.55, 0.11)
  return () => {
    const at = ctx.currentTime
    master.gain.cancelScheduledValues(at)
    master.gain.setTargetAtTime(0, at, 0.008)
    for (const node of nodes) node.stop(at + 0.04)
    window.setTimeout(() => master.disconnect(), 90)
  }
}
