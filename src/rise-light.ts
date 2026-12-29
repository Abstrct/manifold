import { point } from './sonify'
import type { Wave } from './rise'
import type { DreamHand } from './dream-log'

const tau = Math.PI * 2
const { min, max, sin, cos } = Math
const alpha = (v: number) =>
  Math.round(255 * min(1, max(0, v)))
    .toString(16)
    .padStart(2, '0')
const circle = (g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) => {
  g.fillStyle = color
  g.beginPath()
  g.arc(x, y, r, 0, tau)
  g.fill()
}
function halo(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  hue: string,
  opacity: number,
) {
  g.save()
  g.translate(x, y)
  g.scale(rx, ry)
  const gradient = g.createRadialGradient(0, 0, 0, 0, 0, 1)
  gradient.addColorStop(0, hue + alpha(opacity))
  gradient.addColorStop(0.35, hue + alpha(opacity * 0.48))
  gradient.addColorStop(1, hue + '00')
  g.fillStyle = gradient
  g.fillRect(-1, -1, 2, 2)
  g.restore()
}

const angle = (slot: number) => {
  const p = point(slot)
  return Math.atan2(p.y / (slot < 2 ? 265 : 228), p.x / 291)
}
export function position(w: number, h: number) {
  const x = w / 2,
    y = h * 0.51
  const rx = min(w * 0.38, h * 0.69),
    ry = min(rx * 0.43, h * 0.24)
  const gap = min(h * 0.135, rx * 0.32)
  return { x, y, rx, ry, gap }
}
export function center(w: number, h: number, slot: number) {
  const { x, y, rx, ry } = position(w, h),
    a = angle(slot)
  return { x: x + rx * cos(a), y: y + ry * sin(a) }
}
export function nearestMark(w: number, h: number, wave: Wave, x: number, y: number) {
  let distance = 34,
    slot: number | undefined
  for (const t of wave.traces) {
    const p = center(w, h, t.hand.slot)
    const d = Math.hypot(x - p.x, y - p.y)
    if (d < distance) {
      distance = d
      slot = t.hand.slot
    }
  }
  return slot
}

// Four planes of the same body. Bearings stay fixed as the planes lift.
// Dust and interference have no standing as marks. Only recorded hands
// get bright endpoints or a strand of light to the central axis.
export function paintRise(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  waves: Wave[],
  hands: DreamHand[],
  reach: number,
  focus: number | undefined,
  seconds: number,
) {
  const { x, y, rx, ry, gap } = position(w, h)
  if (rx < 1 || ry < 1) return
  g.clearRect(0, 0, w, h)
  g.save()
  g.globalCompositeOperation = 'lighter'
  const primary = waves[Math.round(reach)].hue
  const simmer = 1 + 0.08 * sin(seconds * 1.17)
  halo(g, x, y, rx * 1.42, ry * 2, primary, 0.055 * simmer)
  halo(g, x, y, rx * 0.28, ry * 2.4, primary, 0.058)
  halo(g, x, y, rx * 0.033, ry * 2.4, primary, 0.08)
  for (let i = 0; i < 360; i++) {
    const a = i * 2.397,
      b = ((i * 7717) % 391) / 391,
      k = 0.5 + 0.5 * sin(i + seconds * 0.4)
    const px = x + rx * cos(a) * b * 1.56,
      py = y + ry * sin(a) * b * 2.13
    circle(g, px, py, 0.38 + 0.66 * k, primary + alpha(0.06 + 0.23 * k))
  }
  for (let i = 0; i < waves.length; i++) {
    const d = reach - i,
      cy = y + gap * d
    const wave = waves[i],
      hue = wave.hue
    const hit = max(0, 1 - Math.abs(d)),
      attention = hit * hit
    const depth = 0.28 + 0.72 * attention
    g.lineWidth = 0.75
    g.strokeStyle = hue + alpha(0.08 + 0.37 * depth)
    g.beginPath()
    g.ellipse(x, cy, rx, ry, 0, 0, tau)
    g.stroke()
    for (let l = 0; l < 14; l++) {
      g.strokeStyle = hue + alpha(depth * (l % 4 ? 0.087 : 0.13))
      const offset = l * 0.06
      g.beginPath()
      for (let j = 0; j <= 156; j++) {
        const a = (tau * j) / 156,
          k = sin(a * 3 + seconds * 0.39 + offset) * sin(7 * a + l * 0.2 - seconds * 0.36)
        const r = 1 - (l + 2) * 0.0035 + 0.012 * sin(a * 7 - l * 0.13 + seconds * 0.63)
        const dx = x + rx * r * cos(a),
          dy = cy + ry * r * sin(a) + k * ry * 0.068
        if (!j) g.moveTo(dx, dy)
        else g.lineTo(dx, dy)
      }
      g.stroke()
    }
    for (const t of wave.traces) {
      const slot = t.hand.slot
      const a = angle(slot),
        px = x + rx * cos(a),
        py = cy + ry * sin(a)
      const selected = focus === slot
      const bright = focus === undefined || selected
      const active = attention * (bright ? 1 : 0.18)
      const glow = 0.5 + 0.5 * sin(slot * 73 + seconds * 1.6)
      const copies = wave.traces.length > 45 ? 2 : wave.traces.length > 16 ? 5 : 10
      if (active > 0.01) {
        const shine = min(1, 3.3 / Math.sqrt(wave.traces.length))
        const k = (0.54 + glow * 0.22) * active
        const arc = (u: number, l: number) => {
          const r = (1 - u) ** 1.1
          const phase = a + u * (0.84 + 0.045 * l + 0.056 * sin(slot + seconds * 0.7 + l))
          return [
            x + rx * r * cos(phase),
            cy + ry * r * sin(phase) - ry * sin(u * Math.PI) * (0.14 + 0.06 * sin(a * 5 + l * 0.1)),
          ]
        }
        for (let l = 0; l < copies; l++) {
          g.strokeStyle = hue + alpha((l === 0 ? 0.54 : 0.15) * shine * active)
          g.lineWidth = l === 0 ? 1 : 0.62
          g.beginPath()
          for (let j = 0; j <= 32; j++) {
            const [dx, dy] = arc(j / 32, l)
            if (!j) g.moveTo(dx, dy)
            else g.lineTo(dx, dy)
          }
          g.stroke()
          const at = (((slot * 91 + l * 43) % 100) / 100 + seconds * (0.21 + 0.03 * cos(slot + l))) % 1
          const [dx, dy] = arc(at, l)
          circle(g, dx, dy, l === 0 ? 1.6 : 0.77, hue + alpha(k * (1 - at)))
        }
      }
      const light = 1.5 + 2 * active,
        haloSize = 7 + active * (selected ? 29 : 14 + 5 * glow)
      halo(g, px, py, haloSize, haloSize, hue, 0.086 + active * (0.24 + glow * 0.22))
      circle(g, px, py, light, hue + alpha(0.37 + active))
      if (active > 0.1) {
        circle(g, px, py, 1.8, '#ffffff' + alpha(0.81 * active))
        g.strokeStyle = hue + alpha(active * 0.68)
        g.lineWidth = selected ? 1.7 : 0.75
        g.beginPath()
        g.arc(px, py, light + (selected ? 10 : 3), 0, tau)
        g.stroke()
      }
    }
  }
  // Every recording keeps its rim even when this particular sense has
  // no marks. A lost hand is an open circle, never a breathing motor.
  const wave = waves[Math.round(reach)]
  const have = new Set(wave.traces.map((t) => t.hand.slot))
  for (const hand of hands) {
    const p = center(w, h, hand.slot)
    if (!have.has(hand.slot)) {
      g.strokeStyle = primary + '68'
      g.lineWidth = 0.75
      g.beginPath()
      g.arc(p.x, p.y, 2.6, 0, tau)
      g.stroke()
    }
  }
  halo(g, x, y, rx * 0.66, ry * 0.094, primary, 0.18)
  halo(g, x, y, rx * 0.24, rx * 0.24, primary, 0.18)
  const size = min(19, rx * 0.058) * simmer
  for (let i = 1; i <= 18; i++) {
    const r = size * (0.81 + i * 0.075)
    g.lineWidth = i % 6 ? 0.5 : 1.05
    g.strokeStyle = primary + alpha(i % 6 ? 0.12 : 0.6)
    g.beginPath()
    g.ellipse(x, y, r, r, 0.12, 0, tau)
    g.stroke()
  }
  halo(g, x, y, size * 1.38, size * 1.38, primary, 0.91)
  circle(g, x, y, max(2.4, size * 0.29), '#fffdf5')
  g.restore()
}
