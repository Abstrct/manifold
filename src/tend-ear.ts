import { bearing, sampleRate } from './sonify'
import { sound, type Mix } from './hearing'
import { sweep, type PalmLine } from './tend'

// A single inward pull. The wave describes the current ring, not a
// prediction of the order in which real workers will be assigned.
export function drawBreath(lines: PalmLine[], width: number) {
  const rate = sampleRate
  const n = Math.ceil((rate * sweep) / 1000)
  const left = new Float32Array(n),
    right = new Float32Array(n)
  const gain = Math.min(1, Math.sqrt(16 / Math.max(1, lines.length)))
  let seed = 116711
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  let slow = 0,
    fast = 0
  // A quiet through-line back to the throat is audible even on an empty rim.
  for (let i = 0; i < n; i++) {
    const u = i / n
    slow += 0.019 * (noise() - slow)
    fast += 0.084 * (slow - fast)
    const a = 0.17 * Math.min(1, u * 6, (1 - u) * 14) * (0.24 + 0.75 * u)
    const air = a * (fast + 1.1 * (slow - fast))
    const pan = Math.sin(Math.PI * 2 * u) * 0.82 * width
    left[i] = air * (1 - pan)
    right[i] = air * (1 + pan)
  }
  for (const line of lines.slice(0, 128)) {
    const at = Math.floor(n * (0.035 + line.phase * 0.858))
    const length = Math.floor(rate * (line.motion === 'heat' ? 0.34 : line.motion === 'held' ? 0.16 : 0.24))
    const x = bearing(line.slot) * width
    const l = Math.sqrt((1 - x) * 0.5) * gain,
      r = Math.sqrt((1 + x) * 0.5) * gain
    let shell = 0,
      speed = 0,
      fine = 0,
      edge = 0,
      chip = 0
    for (let j = 0; j < length && j + at < n; j++) {
      const t = j / rate,
        u = j / length,
        v = noise()
      fine += 0.09 * (v - fine)
      edge += 0.47 * (v - edge)
      speed += 0.0019 * (v - shell) - 0.023 * speed
      shell += speed
      chip = noise() > 0.963 ? 1 : chip * 0.91
      const clack = Math.exp(-t * 90)
      const fade = Math.min(1, u * 52, (1 - u) * 9) * (1 - u) ** 1.4
      const material =
        line.motion === 'cut'
          ? 0.41 * (edge - fine) * chip + 0.26 * fine
          : line.motion === 'heat'
            ? 0.25 * (v - edge) * Math.sin(3 * u) + 0.07 * fine
            : line.motion === 'frame'
              ? (0.3 * edge + 0.51 * shell) * (clack + Math.exp(-Math.abs(t - 0.065) * 117))
              : line.motion === 'held'
                ? 0.05 * shell
                : 0.18 * shell
      const q = (material + clack * speed * 2.2) * fade
      left[at + j] += q * l
      right[at + j] += q * r
    }
  }
  for (const track of [left, right]) for (let i = 0; i < n; i++) track[i] /= 1 + 2.35 * Math.abs(track[i])
  return [left, right]
}

export function breathe(lines: PalmLine[], mix: Mix) {
  const ctx = sound.ctx,
    out = sound.outer
  if (!out || !ctx || !mix.active || !mix.level || mix.still || document.hidden) return
  const voice = drawBreath(lines, mix.mono ? 0 : Math.max(0, Math.min(1, mix.width)))
  const buffer = ctx.createBuffer(2, voice[0].length, sampleRate)
  voice.forEach((v, i) => buffer.getChannelData(i).set(v))
  const source = ctx.createBufferSource(),
    fade = ctx.createGain()
  source.buffer = buffer
  source.connect(fade).connect(out)
  source.onended = () => {
    source.disconnect()
    fade.disconnect()
  }
  source.start()
  return () => {
    fade.gain.setTargetAtTime(0, ctx.currentTime, 0.008)
    source.stop(ctx.currentTime + 0.04)
  }
}
