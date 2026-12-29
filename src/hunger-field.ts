import { point } from './sonify'
import { hungerCycle, responseAt } from './reach-sound'
import type { Hand } from './reach-types'

type Vec = [number, number]
type C = CanvasRenderingContext2D
const { sin, cos, PI, abs, pow, sqrt } = Math
const tau = PI * 2
const ice = '118,206,255',
  aqua = '101,255,220',
  violet = '161,152,243',
  amber = '255,162,76',
  white = '255,239,213',
  red = '255,85,65'
const color = (v: string, a: number) => 'rgba(' + v + ',' + a + ')'
function layer() {
  const layer = document.createElement('canvas')
  layer.width = 2000
  layer.height = 1150
  const c = layer.getContext('2d')!
  c.translate(1000, 575)
  c.globalCompositeOperation = 'lighter'
  return { c, layer }
}
function glow(c: C, x: number, y: number, r: number, ink: string, a: number) {
  if (a <= 0) return
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  for (const [k, t] of [
    [0, 1],
    [0.08, 0.78],
    [0.2, 0.37],
    [0.46, 0.09],
    [1, 0],
  ])
    g.addColorStop(k, color(ink, t * a))
  c.fillStyle = g
  c.fillRect(x - r, y - r, r * 2, r * 2)
}
function dot(c: C, x: number, y: number, r: number, ink: string, a = 1) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = color(ink, a)
  c.fill()
}
function trace(c: C, ink: string, a: number, w = 1) {
  c.strokeStyle = color(ink, a)
  c.lineWidth = w
  c.stroke()
}
function hoop(c: C, x: number, y: number, r: number, ink: string, a: number, dash: number[] = [], w = 1.6) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.setLineDash(dash)
  trace(c, ink, a, w)
  c.setLineDash([])
}
const angle = (i: number) => {
  const p = point(i)
  return Math.atan2(p.y / (i < 2 ? 265 : 228), p.x / 291)
}
// Preserve the ear's ordering around a pair of folded lobes. The two newest
// fingertips are on a wider rib to leave space between adjacent old hands.
export function fingertip(i: number): Vec {
  const a = angle(i),
    gap = i >= 32 ? 1.17 : 1
  const x = cos(a),
    y = sin(a)
  return [
    gap * (x * 531 + Math.sign(x) * 95 * sqrt(abs(x))),
    gap * (y * (290 + 165 * abs(x)) + 32 * sin(a * 4 + 0.5)),
  ]
}
// A bundle winds around a central ligament. Project each fibre at its own
// depth. Near the root a twisting contraction draws it into the spindle.
function route(i: number, t: number, q = 0, z = 0, v = 0): Vec {
  const [x, y] = fingertip(i),
    a = angle(i),
    f = sin(PI * t)
  const side = Math.sign(x),
    top = Math.sign(y)
  const kink = sin(2.8 * a + t * 4.4 + z * 0.3)
  const depth = f * (159 * sin(3 * a + t * 5.4) + z * 43 + v * 19)
  const k = 1650 / (1650 + depth)
  const twist = t * 6.2 + 2 * a
  const off = f * (q * (24 + 21 * sin(t * PI)) + 9 * v)
  return [
    k * (x * t + side * f * (110 * sin(t * 4.7 - 1 + a * 0.36) + 43 * kink) + off * cos(twist) + z * 26 * f),
    k *
      (y * t +
        top * f * (99 + 62 * sin(5 * a + 3 * t)) +
        83 * f * sin(t * 7 + a * 2) +
        off * sin(twist) +
        16 * v * f),
  ]
}
function path(c: C, pts: Vec[], start = 0, end = pts.length) {
  c.beginPath()
  for (let i = start; i < end; i++) c.lineTo(...pts[i])
}
export function drawAnatomy() {
  let n = 41038
  const rand = () => {
    n = (n * 16807) % 2147483647
    return n / 2147483647
  }
  const { c, layer: starfield } = layer()
  const { c: g, layer: veins } = layer()
  const paths: Vec[][] = []
  for (let i = 0; i < 9500; i++) {
    const x = rand() * 1990 - 995,
      y = rand() * 1144 - 572
    const r = sqrt((x / 990) ** 2 + (y / 572) ** 2)
    if (r >= 1) continue
    const k = rand() ** 7
    dot(c, x, y, 0.49 + 1.35 * k, rand() < 0.5 ? ice : white, (0.33 + k * 0.53) * (1 - r))
    if (k > 0.92) glow(c, x, y, 17, blue(i), 0.26 * (1 - r))
  }
  function blue(i: number) {
    return i % 3 === 0 ? violet : ice
  }
  glow(c, 0, 0, 781, ice, 0.085)
  glow(c, -431, -159, 391, aqua, 0.09)
  glow(c, 417, 98, 482, amber, 0.11)
  for (let i = 0; i < 33; i++) {
    const [x, y] = fingertip(i)
    const ink = i === 32 ? aqua : x < 0 ? blue(i) : amber
    const line = Array.from({ length: 125 }, (_, k) => route(i, k / 124))
    paths.push(line)
    for (let j = 0; j < 38; j++) {
      const q = rand() * 2 - 1,
        z = rand() * 2 - 1,
        v = rand() * 2 - 1
      const col = rand() < 0.18 ? white : rand() < 0.17 ? violet : ink
      g.beginPath()
      for (let k = 0; k <= 100; k++) {
        const [u, w] = route(i, k * 0.01, q, z, v)
        g.lineTo(u, w)
        if (rand() < 0.1) {
          const size = 0.42 + rand() ** 7 * 2
          g.fillStyle = color(col, 0.52 * rand())
          g.fillRect(u + 12 * (rand() - 0.5), w + 12 * (rand() - 0.5), size, size)
        }
      }
      trace(g, col, 0.025 + rand() ** 7 * 0.16, rand() * 1.5 + 0.45)
    }
    path(g, line)
    trace(g, ink, 0.64, 1.6)
    for (let k = 7; k < 124; k += 6) {
      const [u, w] = line[k]
      dot(g, u, w, 1.2, white, 0.59)
    }
    // The surface around each end fans outward like a pressure shadow.
    for (let k = 0; k < 530; k++) {
      const a = angle(i) + 0.18 * (rand() - 0.5),
        l = (rand() - 0.44) * rand() * 280
      dot(
        c,
        x + cos(a) * l + (rand() - 0.5) * 43,
        y + sin(a) * l + (rand() - 0.5) * 43,
        rand() ** 4 * 1.5 + 0.47,
        ink,
        rand() * 0.6,
      )
    }
    glow(c, x, y, 117, ink, 0.19)
  }
  // An hourglass of bright particles carries every impulse through one waist.
  for (let i = 0; i < 9700; i++) {
    const a = rand() * tau,
      d = rand() * 2 - 1
    const r = 45 + 152 * d * d + rand() ** 3 * 26
    const v = 1 - 0.28 * sin(a)
    const x = cos(a) * r * v,
      y = 185 * d * v
    dot(g, x + 0.26 * y, y, 0.42 + pow(rand(), 4) * 1.54, d > 0 ? amber : aqua, 0.45 * (1 - abs(d) * 0.8))
  }
  return { starfield, veins, paths }
}
export type Anatomy = ReturnType<typeof drawAnatomy>
function spindle(c: C, t: number, pulse: number) {
  c.save()
  c.rotate(-0.25 + sin(t * 0.56) * 0.06)
  const breath = sin(t * 1.16)
  // Negative space in the middle of the hot filaments.
  c.globalCompositeOperation = 'source-over'
  c.beginPath()
  c.ellipse(0, 0, 56 + breath * 3, 88, 0, 0, tau)
  c.fillStyle = '#030a11'
  c.fill()
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 25; i++) {
    const a = t * 0.54 + i * 0.093
    c.beginPath()
    for (let k = 0; k <= 144; k++) {
      const b = (k * tau) / 144,
        fold = sin(4 * b + a) * 8 + cos(3 * b - 1.7 * a) * 8
      c.lineTo((54 + fold + 13 * pulse + i * 0.62) * cos(b), (105 + fold * 2 + i * 0.88) * sin(b))
    }
    trace(c, i % 4 === 0 ? white : i < 11 ? ice : amber, 0.35, 0.9 + (i % 3) * 0.41)
  }
  for (let j = 0; j < 3; j++) {
    c.beginPath()
    c.ellipse(0, 0, 51 + pulse * 10, 164 + 9 * j, t * 0.075 + j * 0.027, 0, tau)
    c.setLineDash([2, 8])
    trace(c, aqua, 0.36, 1.7)
    c.setLineDash([])
  }
  glow(c, 0, 0, 175, amber, 0.47 + pulse * 0.23)
  glow(c, 0, 0, 63 + 24 * pulse, white, 1)
  dot(c, 0, 0, 9 + 7 * pulse, white)
  c.restore()
}
export function drawHunger(
  c: C,
  field: Anatomy,
  t: number,
  flow: number,
  hands: Hand[],
  focus: number,
  projected: boolean,
  quiet: boolean,
) {
  const phase = flow % hungerCycle
  const volume = flow < 0 ? 0 : 1
  const pulse =
    volume *
    Math.max(...[0.03, 0.53, 1.03, ...(projected ? [1.53] : [])].map((s) => Math.exp(-abs(phase - s) * 12)))
  c.clearRect(-1000, -575, 2000, 1150)
  c.drawImage(field.starfield, -1000, -575)
  c.save()
  const breathe = quiet ? 1 : 1 + sin(t * 0.95) * 0.008 + 0.014 * pulse
  c.scale(breathe, breathe)
  c.globalAlpha = 0.81
  c.drawImage(field.veins, -1000, -575)
  c.globalAlpha = 1
  for (let i = 0; i < 33; i++) {
    const [x, y] = fingertip(i),
      line = field.paths[i]
    const h = hands[i],
      state = h?.state || 'lost'
    const ink =
      state === 'lost'
        ? '110,125,140'
        : state === 'visitor' || state === 'power' || state === 'charge'
          ? red
          : i === 32 || state === 'credited'
            ? aqua
            : x < 0
              ? ice
              : amber
    const active = state === 'working'
    const response = state === 'lost' ? 0 : volume * Math.exp(-abs(phase - responseAt(i)) * 11)
    const strength = active
      ? 0.92
      : state === 'waiting'
        ? 0.42
        : state === 'blocked'
          ? 0.19
          : state === 'lost'
            ? 0
            : 0.55
    const r = i === 32 ? 18 : 8
    const attention = focus === i
    if (h?.drop && h.drop > 0 && state !== 'lost') {
      hoop(c, x, y, r + 7 + 9 * response, violet, 0.88, [3, 3], 2.1)
      glow(c, x, y, 56 + 42 * response, violet, 0.52 + response * 0.46)
      path(c, line)
      trace(c, violet, 0.16 + response * 0.67, 2.5 + response * 2)
    }
    const light = attention ? 1 : response * 0.76 + strength * 0.64
    if (light) {
      path(c, line)
      trace(c, ink, light * 0.76, 1.1 + light * 2.3)
      const k = Math.floor(118 * ((i * 0.791 + t * (active ? 0.41 : 0.14)) % 1))
      path(c, line, k, k + 6)
      trace(c, white, 0.26 + strength * 0.51, 2.1)
      glow(c, ...line[k], 38, ink, light)
    }
    glow(c, x, y, 48 + 48 * light, ink, 0.32 + light)
    dot(c, x, y, (i === 32 ? 7 : 3) + 3 * response, ink, state === 'lost' ? 0.42 : 1)
    hoop(c, x, y, r + response * 5, ink, 0.87, state === 'lost' ? [3, 4] : [], 2)
    if (attention || active || i === 32) {
      hoop(c, x, y, r + 13 + 8 * response, ink, 0.84, [2, 5], 2.3)
      hoop(c, x, y, r + 23 + 13 * response, ink, 0.31)
    }
  }
  const [x, y] = fingertip(33)
  const absence = volume * Math.exp(-abs(phase - 1.52) * 5)
  const ink = projected ? aqua : white
  glow(c, x, y, 142 + absence * 67, ink, 0.16 + 0.26 * absence)
  hoop(c, x, y, 22 + absence * 5, ink, 0.89, [4, 7], 2.2)
  hoop(c, x, y, 10, ink, 0.67, [], 1)
  if (projected) {
    dot(c, x, y, 6, ink, 0.96)
    const ghost = Array.from({ length: 100 }, (_, k) => route(33, k / 99))
    path(c, ghost)
    c.setLineDash([7, 10])
    trace(c, aqua, 0.75, 2.2)
    c.setLineDash([])
  } else {
    c.save()
    c.translate(x, y)
    c.rotate(-0.55)
    c.beginPath()
    c.moveTo(31, 0)
    c.lineTo(90, 0)
    trace(c, ink, 0.6)
    c.restore()
    c.font = '20px Plex, monospace'
    c.fillStyle = color(white, 0.91)
    c.fillText('34', x + 83, y - 52)
  }
  spindle(c, t, pulse)
  c.restore()
}
