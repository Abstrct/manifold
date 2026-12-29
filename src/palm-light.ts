import type { Palm } from './palm-sense'
import type { InsideScene } from './inside'

const tau = 2 * Math.PI
const ink = {
  mine: '#87ffe5',
  ready: '#8bdeff',
  refine: '#ffbd79',
  rest: '#a6caff',
  blocked: '#ff875f',
  impact: '#ff817b',
  visitor: '#ffbc8c',
  lost: '#e4c3ce',
  build: '#dfb4ff',
  credit: '#fff8c3',
  absence: '#ffdfac',
  interruption: '#f68da4',
}
export function paintPalm(c: CanvasRenderingContext2D, s: InsideScene, p: Palm, t: number) {
  c.clearRect(0, 0, s.w, s.h)
  c.save()
  c.fillStyle = '#01041166'
  c.fillRect(0, 0, s.w, s.h)
  c.globalCompositeOperation = 'lighter'
  const at = s.radius / 252
  const unit = Math.min(1.3, Math.max(0.55, at))
  const beat = t % 5.6
  const hush = p.hollow ? Math.max(0, Math.min(1, (beat - 3.72) / 0.93, (5.59 - beat) / 0.42)) : 0
  const core = 1 - hush * 0.93
  function ring(x: number, y: number, r: number, stroke: string, opacity: number, w = 1) {
    c.beginPath()
    c.arc(x, y, r, 0, tau)
    c.lineWidth = w * unit
    c.strokeStyle = stroke
    c.globalAlpha = opacity
    c.stroke()
  }
  function mote(x: number, y: number, r: number, color: string, o: number) {
    c.beginPath()
    c.arc(x, y, r, 0, tau)
    c.fillStyle = color
    c.globalAlpha = o
    c.fill()
  }
  function light(x: number, y: number, size: number, color: string, o: number) {
    const g = c.createRadialGradient(x, y, 0, x, y, size)
    g.addColorStop(0, color)
    g.addColorStop(0.32, color + '6d')
    g.addColorStop(1, color + '00')
    c.fillStyle = g
    c.globalAlpha = o
    c.fillRect(x - size, y - size, 2 * size, 2 * size)
  }
  const level = Math.min(1, 4 / Math.sqrt(p.caught.length || 1))
  for (const { finger: f, mark: m, weight, state, strain } of p.caught) {
    const absent = state === 'absence',
      lost = state === 'lost'
    const color = ink[state]
    const dx = m.x - f.x,
      dy = m.y - f.y
    const length = Math.hypot(dx, dy)
    const energy = (0.75 + 0.25 * Math.sin(t * 1.4 + m.slot)) * weight * level
    const radius = (state === 'rest' ? 6 : 8) * unit
    const bend = length * (0.11 + 0.18 * (1 - f.d)) * (0.96 + 0.04 * Math.cos(t + m.slot))
    const x = (f.x + m.x) * 0.5 + (dy * bend) / Math.max(1, length)
    const y = (f.y + m.y) * 0.5 - (dx * bend) / Math.max(1, length)
    const u = absent ? hush : core
    const opacity = lost ? 0.37 : absent ? 0.42 + 0.48 * hush : core
    c.setLineDash(lost ? [1.5, 6] : absent ? [7, 9] : [])
    c.beginPath()
    c.moveTo(f.x, f.y)
    c.quadraticCurveTo(x, y, m.x, m.y)
    c.strokeStyle = color
    c.globalAlpha = opacity * energy * 0.5
    c.lineWidth = 1.4 * unit
    c.stroke()
    ring(m.x, m.y, radius + unit * (absent ? 7 + 5 * hush : 5 + strain * 2), color, opacity, 1.6)
    c.setLineDash([])
    if (absent) {
      light(m.x, m.y, 44 * unit, color, 0.64 * hush)
      continue
    }
    if (lost) continue
    light(m.x, m.y, 25 * unit, color, u * 0.43)
    if (s.quiet || length < 14) continue
    for (let j = 0; j < 3; j++) {
      const q = (m.slot * 0.618034 + j * 0.333 + t * (0.34 + strain * 0.56)) % 1
      const a = 1 - q
      const px = f.x * q * q + 2 * x * q * a + m.x * a * a,
        py = f.y * q * q + 2 * y * q * a + m.y * a * a
      const r = (j ? 0.95 : 2.3) * unit
      const bright = Math.sin(q * Math.PI) * energy * u
      mote(px, py, r, '#e5ffff', bright)
      if (!j) light(px, py, r * 4.9, color, bright * 0.74)
    }
  }
  for (const f of p.fingers) {
    const gold = f.nearest.slot === s.next.slot && f.d > 0.7
    const color = gold ? '#ffdfa0' : '#8bffe8'
    const softness = 0.5 + 0.5 * Math.cos(t * 2.2)
    const rad = (30 + 18 * (1 - f.d) + 4 * softness) * unit
    light(f.x, f.y, rad * 2, color, 0.41)
    ring(f.x, f.y, rad, color, 0.75, 1.5)
    ring(f.x, f.y, rad * 0.84, color, 0.56)
    c.setLineDash([1.8, 3.25])
    ring(f.x, f.y, rad + unit * 6, color, 0.65, 3)
    c.setLineDash([])
    if (!s.quiet) ring(f.x, f.y, rad * (1 + ((t * 0.56) % 1)), color, 0.44 * (1 - ((t * 0.56) % 1)), 1)
    mote(f.x, f.y, 4 * unit, '#ffffff', 0.82)
    if (f.span > 0 && f.d > 0.19) {
      c.beginPath()
      c.ellipse(s.cx, s.cy, p.rx + 7 * unit, p.ry + 7 * unit, 0, f.angle - f.span, f.angle + f.span)
      c.strokeStyle = color
      c.lineWidth = 2 * unit
      c.globalAlpha = 0.68
      c.stroke()
    }
  }
  c.restore()
}
