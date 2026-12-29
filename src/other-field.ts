// Two anatomies. The first grows around a clock with a vacant bearing.
// The second folds around seven unequal lobes and has no slots at all.
import type { Hand } from './reach-types'
export type Frame = {
  time: number
  phase: number
  foreign: number
  status: 'hidden' | 'present' | 'near' | 'lost'
  breath: boolean
  ghost: boolean
  call: boolean
  hands: Hand[]
}
type Ink = CanvasRenderingContext2D
const { sin, cos, exp, sqrt, PI } = Math,
  turn = PI * 2
const cold = ['#42f5eb', '#4297e7', '#549ed5', '#cdfff3', '#61ffd4']
const warm = ['#ff7929', '#fa3355', '#ff6076', '#ffe4a0', '#ffbf4c']
function dice(start: number) {
  return () => (start = (Math.imul(start, 1664525) + 1013904223) >>> 0) / 4294967296
}
function halo(c: Ink, x: number, y: number, r: number, color: string, a: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(0.16, color + '84')
  g.addColorStop(0.53, color + '21')
  g.addColorStop(1, color + '00')
  c.globalAlpha = a
  c.fillStyle = g
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
}
function dot(c: Ink, x: number, y: number, r: number, color: string, a: number) {
  c.globalAlpha = a
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, turn)
  c.fill()
}
function line(c: Ink, color: string, w: number, a: number) {
  c.globalAlpha = a
  c.lineWidth = w
  c.strokeStyle = color
  c.stroke()
}
function fiber(peer: boolean, veil: boolean) {
  const layer = document.createElement('canvas')
  layer.width = layer.height = 1200
  const c = layer.getContext('2d')!,
    rand = dice(veil ? 228 : peer ? 193 : 39),
    pal = peer ? warm : cold
  c.translate(600, 600)
  c.scale(1.5, 1.5)
  c.globalCompositeOperation = 'lighter'
  if (!veil) {
    halo(c, 0, 0, 387, pal[1], 0.31)
    halo(c, 0, 0, 249, pal[0], 0.24)
  }
  // Each sheet of the membrane is sampled twice. An unbroken filament
  // supplies the caustic and a cloud of loose grains catches its edges.
  for (let b = 0; b < (veil ? 5 : 9); b++) {
    const p = rand() * turn,
      tilt = 0.04 + rand() * 0.26
    for (let j = 0; j < 78; j++) {
      const t = j / 77,
        z = (b + t) / (veil ? 5 : 9),
        jitter = rand() * 5
      const radius = (peer ? 76 : 81) + z * 146
      const color = pal[b % 3 === 0 ? 0 : Math.floor(5 * rand())]
      c.beginPath()
      for (let i = 0; i <= 430; i++) {
        const a = (i * turn) / 430,
          a1 = a + p + t * 0.56
        const fold = peer ? sin(7 * a1 + 0.8 * sin(3 * a + t) + p) : sin(3 * a1 + sin(2 * a + z * 7))
        const grain = sin(a * 23 + p * 4 + t) * cos(13 * a + t * 3)
        const ri =
          radius * (1 + (peer ? 0.14 : 0.078) * fold + 0.052 * sin(5 * a - t * 4 + p) + grain * 0.012) +
          (t - 0.5) * (peer ? 36 : 53) +
          jitter
        const x = ri * cos(a) * (1 - tilt * 0.3) + sin(a * 2 + p) * 12
        const y = ri * sin(a) * (1 - tilt * 0.5) + tilt * 55 * cos(3 * a + t + p)
        c.lineTo(x, y)
        if (rand() > 0.916) {
          const scatter = rand() ** 3 * 21
          c.fillStyle = rand() > 0.8 ? pal[3] : color
          c.globalAlpha = 0.06 + 0.54 * rand() ** 3
          const size = 0.36 + rand() ** 5 * 1.55
          c.fillRect(x + scatter * (rand() - 0.5), y + scatter * (rand() - 0.5), size, size)
        }
      }
      line(c, color, 0.52, (veil ? 0.019 : 0.029) + 0.055 * rand() ** 3)
    }
  }
  for (let i = 0; i < (veil ? 600 : 2200); i++) {
    const a = rand() * turn,
      length = rand() ** 2 * (peer ? 150 : 128)
    const spread = peer ? 0.32 * sin(a * 7) : 0.17 * sin(a * 3)
    const base = (69 + rand() ** 2 * 115) * (1 + spread * 0.6)
    const slant = peer ? 0.13 * sin(7 * a) : 0.55
    const color = pal[i % 5]
    c.beginPath()
    for (let k = 0; k < 29; k++) {
      const u = k / 28,
        th = a + u * slant + 0.02 * sin(8 * u + 5 * a),
        r = base + length * u
      c.lineTo(cos(th) * r, sin(th) * r)
    }
    line(c, color, 0.35 + rand() * 0.77, 0.02 + 0.18 * rand() ** 3)
  }
  if (veil) return layer
  for (let i = 0; i < 12300; i++) {
    const a = rand() * turn,
      r = 86 + rand() ** 1.5 * 226 * (0.91 + 0.09 * sin(a * 13))
    const x = cos(a) * r,
      y = sin(a) * r
    dot(c, x, y, 0.22 + rand() ** 5 * 1.2, pal[i % 5], 0.035 + 0.59 * rand() ** 2)
    if (i % 61 === 0) halo(c, x, y, 4 + rand() * 16, pal[i % 5], 0.16)
  }
  return layer
}
let layers: HTMLCanvasElement[] | undefined
const flash = (s: number) => (s <= 0 ? 0 : Math.min(1, s * 41) * exp(-s * 6))
function selfPulse(s: number, ghost: boolean) {
  return flash(s - 0.03) + flash(s - 0.53) + flash(s - 1.03) + (ghost ? flash(s - 1.53) * 1.7 : 0)
}
function lens(c: Ink, peer: boolean, t: number, power: number) {
  const pal = peer ? warm : cold
  const n = peer ? 7 : 12
  c.globalCompositeOperation = 'source-over'
  const depth = c.createRadialGradient(0, 0, 25, 0, 0, 120)
  depth.addColorStop(0, peer ? '#12070c' : '#041019')
  depth.addColorStop(0.55, '#04070ce8')
  depth.addColorStop(1, '#04070c00')
  c.globalAlpha = 1
  c.fillStyle = depth
  c.fillRect(-122, -122, 244, 244)
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 48; i++) {
    c.beginPath()
    for (let j = 0; j <= 150; j++) {
      const a = (j * turn) / 150
      const b = sin(n * a + t * 0.38 + i * 0.057),
        r = 54 + i * 0.81 + b * (peer ? 11 : 5) + 5 * sin(3 * a + i * 0.1 + t * 0.6)
      c.lineTo(r * cos(a), r * sin(a))
    }
    line(c, pal[i % 5], i % 9 === 0 ? 1.1 : 0.52, 0.095 + 0.055 * sin(t + i * 0.5))
  }
  halo(c, 0, 0, 100 + power * 34, pal[0], 0.36 + 0.25 * power)
  c.save()
  c.scale(1, peer ? 1.32 : 0.88)
  halo(c, 0, 0, 50 + 14 * power, pal[4], 0.7)
  halo(c, 0, 0, 28 + power * 28, pal[3], 0.88)
  dot(c, 0, 0, 5 + 4 * power, '#fff4d2', 1)
  c.scale(1, 0.044)
  halo(c, 0, 0, 230 + power * 103, pal[3], 0.52)
  c.restore()
}
function body(c: Ink, f: Frame, peer: boolean, x: number, y: number, r: number) {
  const t = f.time,
    p = peer ? f.foreign : f.phase,
    pal = peer ? warm : cold
  const near = f.status === 'near'
  const hit = peer
    ? near
      ? flash(p - 0.027) + flash(p - 0.223) + flash(p - 0.713)
      : 0.08
    : 0.96 * selfPulse(p, f.ghost)
  c.save()
  c.translate(x, y)
  const scale = (r / 240) * (1 + hit * 0.04 + sin(t * (peer ? 2.31 : 1.63)) * 0.017)
  c.scale(scale, scale)
  c.globalCompositeOperation = 'lighter'
  halo(c, 0, 0, 445, pal[1], 0.22 + 0.18 * hit)
  for (let i = 0; i < 2; i++) {
    c.save()
    c.rotate((peer ? -1 : 1) * (t * (i ? -0.052 : 0.028) + 0.13 * sin(t * 0.4)))
    c.globalAlpha = (i ? 0.62 : 0.88) + hit * 0.08
    c.drawImage(layers![(peer ? 2 : 0) + i], -400, -400, 800, 800)
    c.restore()
  }
  lens(c, peer, t, hit)
  if (!peer) {
    // The same angular sequence as the bearings of Reach. The newest
    // member occupies the first subdivision. The next one stays hollow.
    for (let i = 0; i <= 33; i++) {
      const v = f.hands.find((h) => h.slot === i)
      const ring = 2 ** Math.floor(Math.log2(Math.max(1, i)))
      const a = i === 0 ? 0 : (2 * (i - ring) + 1) / (2 * ring)
      const angle = turn * (a - 3 / 64)
      const open = i === 33,
        missing = open ? !f.ghost : !v || v.state === 'lost'
      const strength = missing ? 0 : open ? flash(p - 1.53) : flash(p - 2.08 - 1.32 * ((a + 1 - 3 / 64) % 1))
      const col = open
        ? '#fff4c3'
        : v?.state === 'blocked'
          ? '#b994f9'
          : i === 32
            ? '#fff0b7'
            : v?.state === 'credited'
              ? '#50ffe0'
              : '#aee2fc'
      const l = 260 + 6 * sin(t * 0.91 + angle * 4) + strength * 13
      const xx = l * cos(angle),
        yy = l * sin(angle)
      if (!missing) {
        c.beginPath()
        c.moveTo(xx, yy)
        c.quadraticCurveTo(xx * 0.9 - yy * 0.32, yy * 0.9 + xx * 0.32, xx * 0.33, yy * 0.33)
        line(c, col, 0.7, 0.18 + strength * 0.59)
        halo(c, xx, yy, 18 + strength * 21, col, 0.41 + strength * 0.5)
        dot(c, xx, yy, 2.05 + strength * 3, col, 1)
      }
      c.beginPath()
      c.arc(xx, yy, open ? 9 : i === 32 ? 7 : 4.8, 0, turn)
      line(c, col, open ? 1.65 : 0.78, open ? 0.88 : missing ? 0.15 : 0.48)
      if (open) {
        c.beginPath()
        c.arc(xx, yy, 14 + strength * 11, 0, turn)
        line(c, col, 0.85, 0.46 + strength * 0.32)
      }
    }
  } else {
    for (let i = 0; i < 7; i++) {
      const a = (i * turn) / 7 + 0.15 * sin(t * 0.67)
      c.save()
      c.rotate(a)
      c.beginPath()
      c.moveTo(145, 0)
      c.bezierCurveTo(292, 55, 198, -49, 290 + hit * 23, 5)
      line(c, pal[3], 0.9, 0.48)
      halo(c, 290 + hit * 23, 5, 18 + hit * 25, pal[0], 0.84)
      dot(c, 290 + hit * 23, 5, 2.1, pal[3], 0.98)
      c.restore()
    }
  }
  c.restore()
}
function feeler(c: Ink, f: Frame, x: number, y: number, end: number, dy: number, r: number, peer: boolean) {
  const t = f.time,
    near = f.status === 'near',
    pal = peer ? warm : cold
  const reach = near || (!peer && f.call)
  const rand = dice(peer ? 433 : 289)
  const extent = (end - x) * (reach ? 1 : peer ? 0.37 : 0.43)
  for (let i = 0; i < 64; i++) {
    const a = rand() * turn,
      b = (rand() - 0.5) * 0.86 * r
    const px = x + cos(a) * r * 0.4,
      py = y + b
    const ax = x + extent * 0.31,
      ay = y + (0.53 * cos(t * 0.36 + a) + b / r) * r
    const bx = x + extent * 0.57,
      by = y + dy * 0.76 + r * 0.39 * sin(a + t * 0.69)
    const ex = x + extent * (0.79 + 0.21 * rand()),
      ey = y + dy * (reach ? 1 : 0.4) + r * (reach ? 0.12 : 0.18) * cos(a + t)
    c.beginPath()
    c.moveTo(px, py)
    c.bezierCurveTo(ax, ay, bx, by, ex, ey)
    line(c, pal[i % 5], 0.69 + rand() * 0.38, (reach ? 0.083 : 0.018) + rand() ** 4 * (reach ? 0.29 : 0.14))
    if (i % 3) continue
    const u = (rand() + t * (peer ? 0.36 : 0.265)) % 1,
      v = 1 - u
    const X = px * v ** 3 + 3 * ax * v * v * u + 3 * bx * v * u * u + ex * u ** 3,
      Y = py * v ** 3 + 3 * ay * v * v * u + 3 * by * v * u * u + ey * u ** 3
    halo(c, X, Y, 14, pal[0], reach ? 0.57 : 0.27)
    dot(c, X, Y, 1.8, pal[3], reach ? 0.92 : 0.44)
  }
}
export function drawContact(canvas: HTMLCanvasElement, f: Frame) {
  const c = canvas.getContext('2d')!
  if (!layers) layers = [fiber(false, false), fiber(false, true), fiber(true, false), fiber(true, true)]
  const { width: w, height: h } = canvas
  const r = Math.min(w * 0.145, h * 0.312),
    dx = Math.min(w * 0.186, r * 1.37),
    dy = r * 0.123
  const t = f.time
  c.save()
  c.translate(w / 2, h / 2)
  c.clearRect(-w / 2, -h / 2, w, h)
  c.globalCompositeOperation = 'lighter'
  const rand = dice(821)
  for (let i = 0; i < 1630; i++) {
    const x = w * (rand() - 0.5),
      y = h * (rand() - 0.5)
    c.globalAlpha = 0.055 + 0.22 * rand() * (0.5 + 0.5 * sin(t * 0.51 + rand() * 7))
    c.fillStyle = x > 0 ? '#ffe0c1' : '#b4f6ff'
    const s = r * (0.002 + rand() ** 5 * 0.008)
    c.fillRect(x + sin(i + t * 0.13) * r * 0.046, y + cos(t * 0.18 + i) * r * 0.027, s, s)
  }
  if (f.status !== 'hidden') {
    feeler(c, f, dx, -dy, -dx, dy * 2, r * 0.8, true)
    body(c, f, true, dx, -dy, r * 0.745)
  }
  if (!f.breath) feeler(c, f, -dx, dy, dx, -dy * 2, r, false)
  body(c, f, false, -dx, dy, r)
  // These masks are local to the attenuated body. A visitor can still
  // traverse the gap even while the owner's own motors fall silent.
  for (const [dim, x, y] of [
    [f.breath ? 1 : 0, -dx, dy],
    [f.status === 'lost' ? 1 : 0, dx, -dy],
  ]) {
    if (!dim) continue
    c.globalCompositeOperation = 'source-over'
    const veil = c.createRadialGradient(x, y, r * 0.87, x, y, r * 1.44)
    veil.addColorStop(0, '#03080ee1')
    veil.addColorStop(1, '#03080e00')
    c.fillStyle = veil
    c.globalAlpha = 1
    c.fillRect(x - 2 * r, y - 2 * r, 4 * r, 4 * r)
  }
  c.restore()
}
