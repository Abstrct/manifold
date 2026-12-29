// The title's acoustic clock. Run with Node and ffmpeg from the project root.
// The four licensed, dry voice stems stay outside the web build.
import { execFileSync } from 'node:child_process'
import { readFileSync, mkdirSync } from 'node:fs'
import ts from 'typescript'
const js = ts.transpileModule(readFileSync('src/awakening-time.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
const clock = {}
new Function('exports', js)(clock)
const { duration, hearts, thoughts, seats, ease } = clock
const { sin, cos, min, max, round, exp, sqrt, PI } = Math,
  rate = 48000,
  tau = 2 * PI
const decode = (file) => {
  const b = execFileSync(
    'ffmpeg',
    ['-loglevel', 'error', '-i', file, '-ar', '48000', '-ac', '1', '-f', 'f32le', '-'],
    { maxBuffer: 8e6 },
  )
  return new Float32Array(b.buffer, b.byteOffset, b.length / 4)
}
const grit = decode('public/sound/mechanisms.wav')
let seed = 934819
const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1
const N = duration * rate
const channels = () => [new Float32Array(N), new Float32Array(N)]
const body = channels(),
  words = channels()
function pan(bus, i, y, x) {
  const dt = round(x * 27)
  bus[0][i + max(0, dt)] += y * sqrt(0.5 - x * 0.43)
  bus[1][i + max(0, -dt)] += y * sqrt(0.5 + x * 0.43)
}
function render(at, dur, fn) {
  const start = round(at * rate)
  const n = min(N - start, round(dur * rate))
  for (let j = 0; j < n; j++) fn(start + j, j / rate, j, j / n)
}
// A breath through the intake, felt first as pressure, then as fine grit.
// No signal bypasses the limiter. The two channels sum coherently to mono.
for (let k = 0; k < 2; k++) {
  let low = 0,
    hi = 0,
    air = 0,
    ph = 0
  render(0, duration, (i, t, j) => {
    const s = ease((t - 1) / 17)
    const gate =
      ease((t - 0.2) / 1.28) * (1 - ease((t - 22.96) / 0.83)) +
      0.26 * ease((t - 29.48) / 1.32) * (1 - ease((t - 31.8) / 1.1))
    const n = noise()
    low += 0.009 * (n - low)
    hi += 0.077 * (n - hi)
    air += 0.21 * (n - air)
    ph += (tau / rate) * (46 + sin(t * 1.42 + k) * 0.64 + 13 * s)
    const breath = 0.59 + 0.26 * sin(t * 2.67 - k * 0.5) + 0.14 * sin(t * 0.73)
    const flow =
      (low * 0.16 + (hi - low) * 0.018 + (air - hi) * 0.016) * breath +
      0.013 * sin(ph) +
      0.008 * sin(ph * 2.43 + 0.78 * sin(13 * t))
    body[k][i] += flow * gate * (0.56 + s)
  })
}
// A compression strikes the chassis, a lighter return follows 181 ms later.
for (const [k, at] of hearts.entries()) {
  const end = at > 29
  const gain = end ? 0.55 : k === 0 ? 1.18 : 0.88 + 0.11 * sin(k)
  const x = end ? -0.18 : k === 0 ? 0 : k === 1 ? -0.51 : k < 6 ? 0.56 * (k % 2 ? -1 : 1) : 0.24 * sin(k * 1.5)
  for (const [q, offset] of (end ? [0] : [0, 0.181]).entries()) {
    let ph = 0,
      low = 0
    render(at + offset, 1.16, (i, t, j) => {
      low += 0.09 * (noise() - low)
      const hz = (end ? 71 : q ? 86 : 52) + 122 * exp(-34 * t) + 19 * exp(-7 * t)
      ph += (tau * hz) / rate
      const e = ease(t / 0.009) * exp(-(end ? 11 : q ? 14 : 6.9) * t) * (1 - ease((t - 0.91) / 0.25))
      const motor = 0.18 * sin(ph) + 0.071 * sin(2.06 * ph) + 0.033 * sin(ph * 3.04) + 0.17 * low * exp(-17 * t)
      const click = grit[round(1.45 * rate) + round(j * 0.76)] * 0.14 * exp(-t * 13)
      pan(body, i, (motor + click) * e * gain * (q ? 0.59 : 1), x)
    })
  }
}
// Each hand relays its own onset at its in-game bearing, then keeps running
// at low level. An aperture closes across the last 33 bearings in sequence.
for (const [index, seat] of seats.entries()) {
  const x = seat.x
  const freq = 90 + index * 5.17 + 17 * sin(index * 1.32)
  let motor = 0,
    edge = 0,
    low = 0
  render(seat.start, 24.14 - seat.start, (i, t, j) => {
    const now = t + seat.start
    const e = ease(t / 0.008) * (1 - ease((now - 23.14 - 0.39 * x) / 0.48))
    const v = 0.6 + 0.4 * cos(t * 3.27 + index)
    const push = exp(-4.7 * t)
    low += 0.18 * (noise() - low)
    motor += (tau / rate) * (freq * 0.54 + sin(t * 6 + index) * 1.15 + 35 * exp(-t * 4))
    edge += (tau / rate) * (324 + index * 18 - 92 * exp(-t * 12) + 12 * sin(t * 7))
    const core =
      sin(motor) * 0.62 + sin(motor * 2.015) * 0.22 + sin(motor * 5.02) * 0.13 * (0.6 + 0.4 * cos(t * 69))
    const metal = sin(edge) + 0.28 * sin(edge * 1.633)
    const grind = grit[(round(rate * 0.074 * index) % 53000) + (round(j * 0.86) % 12800)]
    const impact = grit[round(1.456 * rate) + (round(j * (0.51 + 0.28 * seat.y)) % 12800)]
    const contact =
      (0.057 * metal + 0.061 * core + low * 0.045 + 0.06 * grind) * push + impact * 0.177 * exp(-19 * t)
    const tension =
      (0.011 * core + 0.004 * grind + 0.0014 * metal) * (0.36 + 0.64 * v) * (0.4 + 0.6 * ease((now - 8) / 8))
    const level = index === 0 || index === 1 ? 0.43 : index === 32 ? 1.4 : 0.82
    pan(body, i, (contact * level + tension) * e, x * (index === 0 ? ease(t / 2) : 1))
  })
}
// A split in the centre resolves into left and right air pressure.
for (const at of [3.86, 7.67, 14.84, 21.78]) {
  let l = 0,
    slow = 0
  const across = at < 4 ? 1 : -1
  render(at, 1.94, (i, t, j, u) => {
    l += 0.12 * (noise() - l)
    slow += 0.009 * (l - slow)
    const pos = sin(PI * (u - 0.5)) * across
    const down = at > 20
    const g = ease(u / 0.68) * ease((1 - u) / 0.32)
    pan(body, i, (l * 0.029 + slow * 0.32 + sin(tau * (down ? 1 - u : u) * (218 + u * 114)) * 0.012) * g, pos)
  })
}
// The first voice occupies one point. At the third thought its 33 very soft,
// filtered delay taps surround the direct signal. The final question is dry.
for (let k = 0; k < 4; k++) {
  const clip = decode('.private/manifold/' + (k + 1) + '.wav')
  const start = round(thoughts[k].start * rate)
  const norm = [0.98, 1.16, 1.02, 0.89][k]
  const pos = [-0.32, 0.48, 0, 0][k]
  let high = 0
  for (let j = 0; j < clip.length; j++) {
    const t = j / rate
    high += 0.013 * (clip[j] - high)
    const y = (clip[j] - high) * norm * ease(j / 340) * ease((clip.length - j) / 660)
    pan(words, start + j, y * (0.945 + 0.055 * cos(t * 132)), pos * (1 - 0.63 * ease(t / 2.3)))
  }
  if (k === 3) continue
  for (let s = 0; s < (k === 2 ? 33 : 7); s++) {
    const delay = round((0.016 + (0.134 * ((s * 13) % 33)) / 33 + 0.009 * (s % 2)) * rate),
      d = seats[s]
    let filter = 0
    for (let j = 0; j < clip.length; j++) {
      filter += 0.24 * (clip[j] - filter)
      const width = k === 2 ? 0.016 : 0.023
      pan(words, start + j + delay, filter * width * (s % 2 ? 1 : -1) * (0.7 + 0.3 * sin(j * 0.00019 + s)), d.x)
    }
  }
}
const output = new Float32Array(N * 2)
for (let k = 0; k < 2; k++) {
  const wet = new Float32Array(N)
  const delays = [0.071, 0.109, 0.175, 0.233, 0.315, 0.487].map((d) => round(d * rate * (k ? 0.951 : 1)))
  for (let i = 0; i < N; i++) {
    const t = i / rate
    let tail = 0
    for (const [j, d] of delays.entries()) {
      if (i >= d)
        tail +=
          (body[(k + j) % 2][i - d] * 0.105 +
            words[(k + j) % 2][i - d] * (t < 25 ? 0.064 : 0.018) +
            wet[i - d] * 0.087) *
          (j % 3 === 2 ? -1 : 1)
    }
    wet[i] = 0.47 * (wet[i - 1] || 0) + 0.53 * tail
    const side = 1 - 0.29 * ease((t - 16.72) / 0.48) * (1 - ease((t - 20.92) / 0.4))
    const y = body[k][i] * side + words[k][i] + wet[i] * 0.83
    output[i * 2 + k] = 0.91 * Math.tanh(y * 2.63) * ease((duration - t) / 0.58)
  }
}
mkdirSync('public/sound', { recursive: true })
const master = 'docs/awakening.wav'
execFileSync(
  'ffmpeg',
  ['-v', 'error', '-y', '-ar', '48000', '-ac', '2', '-f', 'f32le', '-i', 'pipe:0', '-c:a', 'pcm_s16le', master],
  { input: Buffer.from(output.buffer) },
)
execFileSync('ffmpeg', [
  '-v',
  'error',
  '-y',
  '-i',
  master,
  '-codec:a',
  'libmp3lame',
  '-q:a',
  '2',
  'public/sound/awaken.mp3',
])
