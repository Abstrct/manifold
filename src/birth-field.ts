import type { Present } from './present'
import { point } from './sonify'

type Context = CanvasRenderingContext2D
type Vec = [number, number]
const { sin, cos, PI, abs, pow } = Math
const tau = PI * 2,
  gold = '255,154,84',
  pearl = '255,230,187',
  sea = '103,248,219',
  blue = '121,179,210'
const color = (c: string, a: number) => 'rgba(' + c + ',' + a + ')'
const clamp = (v: number) => Math.min(1, Math.max(0, v))
const ease = (x: number) => {
  const u = clamp(x)
  return u * u * (3 - 2 * u)
}
function shine(g: Context, x: number, y: number, r: number, c: string, a: number) {
  const d = g.createRadialGradient(x, y, 0, x, y, r)
  for (const [f, v] of [
    [0, 1],
    [0.09, 0.62],
    [0.25, 0.23],
    [0.54, 0.06],
    [1, 0],
  ])
    d.addColorStop(f, color(c, v * a))
  g.fillStyle = d
  g.fillRect(x - r, y - r, 2 * r, 2 * r)
}
function particle(g: Context, x: number, y: number, r: number, c: string, a = 1) {
  g.beginPath()
  g.arc(x, y, r, 0, tau)
  g.fillStyle = color(c, a)
  g.fill()
}
function stroke(g: Context, c: string, a: number, w: number) {
  g.lineWidth = w
  g.strokeStyle = color(c, a)
  g.stroke()
}
function ring(g: Context, x: number, y: number, r: number, c: string, a: number, w = 1, dash: number[] = []) {
  g.beginPath()
  g.arc(x, y, r, 0, tau)
  g.setLineDash(dash)
  stroke(g, c, a, w)
  g.setLineDash([])
}
function azimuth(i: number) {
  const p = point(i)
  return Math.atan2(p.y / (i < 2 ? 265 : 228), p.x / 291)
}
function layer() {
  const canvas = document.createElement('canvas')
  canvas.width = 1940
  canvas.height = 1120
  const g = canvas.getContext('2d')!
  g.translate(970, 560)
  g.globalCompositeOperation = 'lighter'
  return { canvas, g }
}
const route = (offset: number, a: number, k: number, skew: number): Vec => {
  const t = k / 128,
    u = 1 - t,
    h = sin(t * PI)
  const r = 164 + u * 264 + (44 * cos(3 * a - 1.4 * t) + 34 * sin(6 * a - t * 3)) * h
  const z = 56 * sin(a * 3 + t * 6 + offset * 1.5) * h
  const depth = 1100 / (1100 + z)
  const v =
    a +
    t * t * (1.2 + 0.29 * cos(a * 3.0)) +
    0.13 * sin(t * 8 + 3 * a) * h +
    offset * (0.05 + 0.13 * h) +
    0.044 * skew * h
  const l = r + offset * (9 + 43 * h) * cos(a * 3 + 4 * t) + skew * h * 12
  return [cos(v) * l * depth - 18 * sin(a * 2 + t * 6) * h, sin(v) * l * depth + 25 * cos(a * 3 + t * 5) * h]
}
export function generate() {
  let seed = 33075
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const { canvas: base, g } = layer()
  const { canvas: halo, g: c } = layer()
  const { canvas: veil, g: v } = layer()
  const { canvas: answer, g: f } = layer()
  const spindle: Vec[][] = []
  shine(g, 0, 0, 595, '255,115,54', 0.13)
  shine(g, -230, -60, 600, '70,166,173', 0.12)
  for (let i = 0; i < 7400; i++) {
    const x = rnd() * 1936 - 968,
      y = rnd() * 1120 - 560
    const r = Math.hypot(x, y)
    const k = pow(rnd(), 3),
      ink = rnd() < 0.48 ? gold : blue
    const strength = clamp(1 - (r - 200) / 750) * clamp((r - 110) / 120)
    particle(g, x, y, 0.37 + k * 1.42, ink, (0.2 + k * 0.64) * strength)
    if (k > 0.987) shine(g, x, y, 16, ink, 0.56 * strength)
  }
  for (const r of [193, 307, 405, 458, 466])
    ring(g, 0, 0, r, r < 350 ? gold : sea, 0.17, 1.4, [1, r === 466 ? 11 : 5])
  for (let i = 0; i < 256; i++) {
    const a = azimuth(0) + (i * tau) / 256,
      step = i % 8 === 0
    const r = step ? 482 : 472
    g.beginPath()
    g.moveTo(462 * cos(a), 462 * sin(a))
    g.lineTo(r * cos(a), r * sin(a))
    stroke(g, pearl, step ? 0.54 : 0.24, step ? 2 : 1)
  }
  // Taut and slack fibres occupy the same three-dimensional curve at different depths.
  for (let i = 0; i < 32; i++) {
    const a = azimuth(i),
      s: Vec[] = []
    for (let k = 0; k <= 128; k++) s.push(route(0, a, k, 0))
    spindle.push(s)
    for (let j = 0; j < 35; j++) {
      const offset = rnd() * 2 - 1,
        skew = rnd() * 2 - 1,
        ink = rnd() < 0.14 ? blue : rnd() > 0.66 ? pearl : gold
      c.beginPath()
      for (let k = 0; k <= 128; k++) {
        const [x, y] = route(offset, a, k, skew)
        c.lineTo(x + sin(0.4 * k + j * 2) * 1.2, y + cos(0.21 * k) * 1.6 * offset)
        if (rnd() < 0.019) {
          c.fillStyle = color(ink, rnd() * 0.8)
          c.fillRect(x, y, 1.7, 1.7)
        }
      }
      stroke(c, ink, 0.054 + pow(rnd(), 6) * 0.21, 0.7 + rnd() * 0.9)
    }
    c.beginPath()
    s.forEach(([x, y]) => c.lineTo(x, y))
    stroke(c, gold, 0.54, 1.4)
    for (let j = 0; j < 180; j++) {
      const [x, y] = s[Math.floor(rnd() * 129)]
      particle(
        c,
        x + 12 * (rnd() - 0.5),
        y + 10 * (rnd() - 0.5),
        0.4 + pow(rnd(), 4) * 1.28,
        rnd() < 0.3 ? pearl : gold,
        rnd() * 0.72,
      )
    }
  }
  // A tilted envelope with two luminous caustics at its turning points.
  for (let j = 0; j < 235; j++) {
    const a = j * 0.061,
      rot = sin(a * 0.7) * 0.38
    v.beginPath()
    for (let k = 0; k <= 230; k++) {
      const t = (k * tau) / 230
      const r = 260 + 88 * sin(t * 2 + a) + 22 * cos(5 * t + 2 * a)
      const x = r * cos(t) + 58 * sin(t + a),
        y = r * sin(t) * 0.51 + 102 * sin(t + 0.5 * a)
      const z = 136 * sin(t + a),
        depth = 1100 / (1100 + z)
      v.lineTo((cos(rot) * x + sin(rot) * y) * depth, (cos(rot) * y - sin(rot) * x) * depth)
    }
    stroke(v, j % 3 ? gold : sea, 0.049, 0.8)
  }
  const a = azimuth(32),
    sx = cos(a) * 438,
    sy = sin(a) * 438
  for (let n = 0; n < 178; n++) {
    const u = rnd() - 0.5,
      side = n % 2 ? 1 : -1,
      angle = a + side * (0.66 + u * 0.82),
      r = 163 + u * 14
    const endX = r * cos(angle),
      endY = r * sin(angle)
    const width = (1 + u * 0.72) * side
    f.beginPath()
    f.moveTo(sx, sy)
    f.bezierCurveTo(
      sx + 103 + u * 42,
      sy - 53 * width + 52 * u,
      endX - 74 + 22 * u,
      endY + 188 * width + u * 107,
      endX,
      endY,
    )
    stroke(f, n % 6 ? sea : pearl, 0.04 + rnd() ** 9 * 0.16, 1)
  }
  for (let j = 0; j < 3000; j++) {
    const a = rnd() * tau,
      r = 50 + pow(rnd(), 4) * 118
    particle(f, sx + r * cos(a), sy + r * sin(a), 0.55 + rnd() ** 4 * 1.7, sea, (0.8 * rnd() * 50) / r)
  }
  return { base, halo, veil, answer, spindle, sx, sy }
}
export type Field = ReturnType<typeof generate>
function core(c: Context, x: number, y: number, r: number, ink: string, ms: number) {
  c.save()
  c.translate(x, y)
  c.scale(r / 158, r / 158)
  shine(c, 0, 0, 307, ink, 0.5)
  c.globalCompositeOperation = 'source-over'
  const d = c.createRadialGradient(-40, -25, 0, 0, 0, 157)
  d.addColorStop(0, '#04090c')
  d.addColorStop(0.78, '#050b10')
  d.addColorStop(0.93, '#0c161b')
  d.addColorStop(1, color(ink, 0.37))
  c.fillStyle = d
  c.beginPath()
  c.arc(0, 0, 157, 0, tau)
  c.fill()
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 27; i++) {
    const u = i / 27,
      t = ms * 0.00056 + u * 3
    c.beginPath()
    for (let k = 0; k <= 148; k++) {
      const a = (k / 148) * tau,
        R = 152 + 9 * u + sin(5 * a + t) * 5 + cos(3 * a - 0.5 * t) * 5 + sin(11 * a + 2 * t) * 1.3
      c.lineTo(cos(a) * R, sin(a) * R)
    }
    stroke(c, i % 7 ? ink : pearl, 0.15, 0.8 + (i % 4) * 0.22)
  }
  ring(c, 0, 0, 135, ink, 0.43, 1.8, [1, 5])
  c.rotate(ms * 0.00016)
  for (let i = 0; i < 4; i++) {
    const a = (tau * i) / 4
    c.beginPath()
    c.arc(0, 0, 129, a, a + 0.24)
    stroke(c, ink, 0.74, 1.6)
  }
  c.restore()
}
export function render(c: Context, field: Field, t: number, s: number, rest: boolean, live?: Present) {
  const { sx, sy } = field
  const open = live ? (live.hands[32]?.state === 'lost' ? 0 : 1) : rest ? 1 : ease((s - 1.02) * 1.6)
  const shock = rest ? 0 : Math.exp(-abs(s - 1.16) * 3.4)
  const near = rest ? 0.82 * open : open * (0.78 + 0.13 * sin(1.4 * s))
  const phase = ((s % 2.32) + 2.32) % 2.32
  const beat = rest
    ? 0
    : Math.max(...[0.03, 0.53, ...(open ? [1.03] : [])].map((at) => Math.exp(-abs(phase - at) * 9)))
  c.clearRect(-970, -560, 1940, 1120)
  c.drawImage(field.base, -970, -560)
  c.save()
  c.rotate(0.15 * sin(0.00039 * t) - 0.34)
  c.globalAlpha = 0.68
  c.drawImage(field.veil, -970, -560)
  c.restore()
  c.drawImage(field.halo, -970, -560)
  c.save()
  c.globalAlpha = near
  c.drawImage(field.answer, -970, -560)
  c.restore()
  const turn = (s - 2.03) / 0.134
  for (let i = 0; i < 32; i++) {
    const line = field.spindle[i],
      a = azimuth(i)
    const number = Math.round(32 * (((a - azimuth(0)) / tau + 1) % 1))
    const replying = rest ? 0 : Math.exp(-abs(number - turn) * 0.78)
    const [x, y] = line[0]
    const tone = live?.hands[i]?.state
    const ink =
      tone === 'lost'
        ? blue
        : tone === 'visitor' || tone === 'power' || tone === 'charge'
          ? '255,87,63'
          : replying > 0.2 || tone === 'credited' || tone === 'ready'
            ? sea
            : gold
    if (live) {
      const level = tone === 'working' ? 1 : tone === 'blocked' ? 0.13 : tone === 'lost' ? 0 : 0.38
      if (tone === 'lost') {
        ring(c, x, y, 11, blue, 0.85, 1.5, [3, 4])
        continue
      }
      const light = level * (0.74 + 0.26 * cos(t * 0.003 + i))
      c.beginPath()
      for (let k = 0; k < line.length; k += 2) c.lineTo(...line[k])
      stroke(c, ink, light, 2 + light * 2)
      ring(c, x, y, 14 + 7 * light, ink, light + 0.2, 1.8)
    }
    shine(c, x, y, 32 + 90 * replying, ink, 0.55 + replying * 0.54)
    particle(c, x, y, 3.3 + replying * 3.5, pearl)
    ring(c, x, y, 8 + replying * 10, ink, 0.93, 1.5)
    const pos = (i * 0.382 + t * 0.00011 + 0.064 * open) % 1
    const k = Math.floor(pos * 127)
    const [px, py] = line[k]
    shine(c, px, py, 22, ink, 0.38 * sin(PI * pos))
    particle(c, px, py, 2.8, pearl, sin(PI * pos))
    if (replying > 0.02) {
      c.beginPath()
      line.forEach(([x, y]) => c.lineTo(x, y))
      stroke(c, sea, replying, 2.4)
    }
  }
  if (!rest && s > 1 && s < 9)
    for (let i = 0; i < 3; i++) {
      const u = (s - 1.04 - i * 0.33) / 5
      if (u < 0 || u > 1) continue
      ring(c, sx, sy, 50 + u * 1080, sea, 0.55 * (1 - u) ** 3, 3 - i * 0.6)
    }
  // Two cores. The first keeps breathing throughout the new contact.
  core(c, 0, 0, 156 + sin(t * 0.002) * 3 + beat * 4 + open * 6, open ? sea : gold, t)
  const pressure = 24 + beat * 23 + open * 12
  ring(c, 0, 0, 68 + beat * 12, open ? sea : gold, 0.45, 1.6, [2, 7])
  ring(c, 0, 0, 59, open ? sea : gold, 0.52, 1)
  shine(c, 0, 0, 125 + pressure, gold, 0.81)
  particle(c, 0, 0, 10 + beat * 6, pearl)
  if (open) {
    core(c, sx, sy, 14 + open * 39 + 7 * beat, sea, t * 1.35)
    shine(c, sx, sy, 116 + near * 57 + shock * 230, sea, 0.92 + shock)
    particle(c, sx, sy, 7 + 9 * beat, sea)
    shine(c, sx, sy, 30, pearl, 1)
    if (shock > 0.005) shine(c, sx, sy, 720, sea, shock * 0.73)
  } else {
    ring(c, sx, sy, 30 + 5 * beat, sea, 0.84, 2.8, [5, 6])
    shine(c, sx, sy, 119, sea, 0.18 + 0.44 * beat)
    ring(c, sx, sy, 17, sea, 0.75, 1.1)
  }
}
