import { sampleRate } from './sonify'
import { sound } from './hearing'

// Tiny detents in the center tell apart consecutive empty layers. A
// selected hand gets its regular spatial taps instead, never both.
export function knocks(layer: number, hollow: boolean) {
  const bus = sound.nightOutput
  if (!bus) return () => {}
  const { ctx, output } = bus
  const gain = ctx.createGain()
  const buffer = ctx.createBuffer(1, Math.round((0.23 + layer * 0.14) * sampleRate), sampleRate)
  const pcm = buffer.getChannelData(0)
  let seed = 4242,
    tap = 0
  for (let i = 0; i < pcm.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    tap += 0.47 * (seed / 2147483648 - 1 - tap)
    const t = i / sampleRate
    const at = t - Math.min(layer, Math.floor(t / 0.14)) * 0.14
    const decay =
      Math.exp(-at * (hollow ? 64 : 37)) * Math.min(1, at * 620) * Math.max(0, Math.min(1, (0.108 - at) / 0.02))
    pcm[i] =
      (0.31 * tap + Math.sin(2 * Math.PI * at * (207 + 101 * Math.exp(-119 * at)))) *
      decay *
      (hollow ? 0.058 : 0.085)
  }
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.connect(gain).connect(output)
  src.onended = () => {
    src.disconnect()
    gain.disconnect()
  }
  src.start(ctx.currentTime + 0.021)
  return () => {
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.004)
    src.stop(ctx.currentTime + 0.03)
  }
}
