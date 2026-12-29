import { useEffect, useRef } from 'react'

type Brush = CanvasRenderingContext2D
type Point = [number, number]
type Phase = {
  mine: number
  refine: number
  mineSteps: number
  refineSteps: number
  hot: boolean
  paid: boolean
  quiet: boolean
  idle: boolean
}
const tau = Math.PI * 2
const heat = '#ff9d5a',
  ice = '#73f6e6'
function sphere(c: Brush, x: number, y: number, r: number) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
}
function polygon(c: Brush, points: Point[], fill: string, alpha = 1) {
  c.globalAlpha = alpha
  c.beginPath()
  for (const [x, y] of points) c.lineTo(x, y)
  c.closePath()
  c.fillStyle = fill
  c.fill()
}
function glow(c: Brush, x: number, y: number, w: number, h: number, color: string, strength: number) {
  c.save()
  c.translate(x, y)
  c.scale(w, h)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(0.24, color + '88')
  g.addColorStop(1, color + '00')
  c.globalAlpha = strength
  c.fillStyle = g
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}
function path(c: Brush, points: Point[], stroke: string, width: number, alpha: number) {
  c.strokeStyle = stroke
  c.lineWidth = width
  c.globalAlpha = alpha
  c.beginPath()
  for (const [x, y] of points) c.lineTo(x, y)
  c.stroke()
}
function point(angle: number, height: number, radius: number): Point {
  return [radius * Math.cos(angle), height + radius * 0.269 * Math.sin(angle)]
}

// Still geometry and dust are painted once, separate from the rotating
// crystal. The two surfaces narrow to the same throat but never cross.
function chamber(c: Brush) {
  let seed = 4012
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  c.save()
  c.globalCompositeOperation = 'lighter'
  glow(c, -46, 126, 285, 192, heat, 0.18)
  glow(c, 30, -86, 267, 223, '#75ecfa', 0.12)
  for (let i = 0; i < 2600; i++) {
    const a = rnd() * tau,
      r = 286 * Math.sqrt(rnd()),
      d = 0.38 + 1.38 * rnd() ** 5
    c.fillStyle = i % 4 ? '#fff9fb' : ice
    c.globalAlpha = (1 - r / 290) * (0.12 + rnd() ** 3)
    c.fillRect(r * 1.2 * Math.cos(a), r * Math.sin(a), d, d)
  }
  for (const side of [-1, 1]) {
    const color = side === 1 ? heat : ice
    const top = side === -1
    const height = side * (top ? 141 : 135)
    const size = top ? 162 : 186
    for (let layer = 0; layer < 92; layer++) {
      const t = layer / 92
      const r = size * (0.165 + 0.835 * Math.sin(t * Math.PI * 0.54) ** 1.7)
      const y = side * (13 + Math.abs(height) * t)
      const arc: Point[] = []
      for (let j = 0; j <= 128; j++) {
        const a = (j * tau) / 128
        const d = 0.94 + 0.057 * Math.sin(3 * a + 5 * t + side) + 0.024 * Math.sin(7 * a - 9 * t)
        arc.push(point(a, y + 7 * Math.sin(2 * a + 6 * t), r * d))
      }
      path(c, arc, color, 0.29 + rnd() * 0.45, (0.03 + rnd() ** 2 * 0.15) * (0.52 + 0.48 * t))
    }
    for (let i = 0; i < 620; i++) {
      const angle = tau * rnd(),
        depth = Math.sin(angle)
      const [x, y] = point(angle, height, size * (0.88 + 0.19 * rnd()))
      const [x2, y2] = point(angle + 0.54, side * (8 + rnd() * 6), 12 + rnd() * 14)
      c.globalAlpha = (0.012 + rnd() ** 4 * 0.13) * (0.73 + 0.27 * depth)
      c.strokeStyle = i % 11 ? color : '#ffffff'
      c.lineWidth = 0.3 + rnd() * 0.45
      c.beginPath()
      c.moveTo(x, y)
      c.bezierCurveTo(x * 0.91, y * 0.58, x * 0.28, y2 * 1.37, x2, y2)
      c.stroke()
      c.fillStyle = c.strokeStyle
      c.globalAlpha = 0.6 * rnd()
      c.fillRect(x, y, rnd() * 2 + 0.4, rnd() * 2 + 0.4)
    }
    for (let j = 0; j < 3; j++) {
      c.beginPath()
      c.strokeStyle = color
      c.lineWidth = j === 1 ? 1 : 0.58
      c.globalAlpha = j === 1 ? 0.59 : 0.32
      c.ellipse(0, height + side * j * 4, size + j * 5, (size + j * 5) * 0.269, 0, 0, tau)
      c.stroke()
    }
    for (let i = 0; i < 160; i++) {
      const angle = (tau * i) / 160
      const a = point(angle, height + side * 6, size + 8)
      const b = point(angle, height + side * 6, size + (i % 10 ? 11 : 19))
      path(c, [a, b], color, 0.86, i % 10 ? 0.48 : 0.88)
    }
    glow(c, 0, height, size * 1.35, 55, color, 0.14)
  }
  // Fractured pieces of raw ore orbit the lower lip.
  c.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 415; i++) {
    const a = rnd() * tau,
      r = 124 + 73 * rnd()
    const [x, y] = point(a, 135 + 58 * (rnd() - 0.5) * rnd(), r)
    const d = (1.6 + 9 * rnd() ** 4) * (1 + 0.3 * Math.sin(a))
    const top: Point = [x + d * 0.44, y - d],
      low: Point = [x, y + d * 0.53],
      left: Point = [x - d, y - 0.16 * d],
      right: Point = [x + d, y + 0.37 * d]
    polygon(c, [top, low, left], i % 3 ? '#a65d36' : '#f6924e', 0.72)
    polygon(c, [top, low, right], '#411e24', 0.92)
    path(c, [left, top, right], '#ffc186', 0.7, 0.82)
  }
  c.globalCompositeOperation = 'lighter'
  glow(c, 0, 0, 128, 65, '#ffc69d', 0.66)
  glow(c, 0, 0, 238, 2.5, '#ffd5ac', 0.75)
  glow(c, 0, 0, 33, 33, '#ffdaab', 0.89)
  c.restore()
}

function prism(c: Brush, t: number, fill: number) {
  const y = -94 + Math.sin(t * 0.81) * 3
  const a = t * 0.19 + 0.34
  const tip: Point = [0, y - 80],
    base: Point = [0, y + 72]
  const level = (i: number, r: number, at: number) => point(a + (tau * i) / 6, y + at, r)
  const palette = ['#5bdbcb', '#c0fff6', '#327878', '#8ad8cf', '#072d43', '#4ebcca']
  c.save()
  c.globalCompositeOperation = 'lighter'
  glow(c, 0, y, 114, 123, '#62e4dc', 0.11 + fill * 0.41)
  c.globalCompositeOperation = 'source-over'
  for (const side of [-1, 1])
    for (let i = 0; i < 6; i++) {
      const angle = a + (tau * (i + 0.5)) / 6
      if (Math.sin(angle) * side < 0) continue
      const x = level(i, 48, -12),
        z = level(i + 1, 48, -12)
      const lower = level(i, 38, 21),
        other = level(i + 1, 38, 21)
      const strength = 0.45 + 0.26 * Math.cos(angle + 1) + 0.18 * fill
      polygon(c, [tip, x, z], palette[i], strength)
      polygon(c, [x, z, other], palette[(i + 4) % 6], 0.57)
      polygon(c, [x, other, lower], palette[(i + 2) % 6], 0.7)
      polygon(c, [lower, other, base], palette[(i + 1) % 6], 0.71)
      path(c, [tip, x, lower, base, other, z, x], '#d3fffa', 0.72, 0.27 + 0.44 * fill)
      path(c, [x, other], '#ccfff7', 0.45, 0.61)
    }
  c.globalCompositeOperation = 'lighter'
  glow(c, 0, y - 13, 66, 9, '#a7ffec', 0.4 + fill * 0.38)
  glow(c, 0, y, 24, 100, '#80ffdf', 0.15 + fill * 0.42)
  glow(c, 0, y - 80, 17, 17, '#c7ffe8', 0.65)
  c.restore()
}

function fire(c: Brush, t: number, phase: Phase) {
  const refine = Math.min(1, phase.refine / Math.max(1, phase.refineSteps))
  prism(c, t, phase.paid ? 1 : refine)
  c.save()
  c.globalCompositeOperation = 'lighter'
  const intensity = phase.idle ? 0.21 : phase.hot ? 1 : 0.61
  const pulse = 0.5 + 0.5 * Math.cos(t * 2.3)
  glow(c, 0, 0, 58 + pulse * 33, 126 + pulse * 23, heat, intensity * (0.3 + 0.15 * pulse))
  glow(c, 0, 0, 20, 182, ice, 0.17 + 0.09 * intensity)
  for (let i = 0; i < 520; i++) {
    const speed = 0.12 + (i % 13) * 0.004
    const f = (i * 0.61803398875 + t * speed * (phase.hot ? 1 : 0.58)) % 1
    const a = i * 2.71828 - 0.93 * t
    const d = f * 2 - 1
    const r = (9 + 149 * Math.abs(d) ** 1.5) * (0.63 + (i % 25) * 0.018)
    const [x, y] = point(a, -d * 141, r)
    const radius = (i % 7 ? 0.78 : 1.64) * (0.86 + 0.3 * Math.sin(a))
    c.globalAlpha = (1 - d * d) * intensity * (0.26 + (i % 8) / 10)
    c.fillStyle = i % 9 === 0 ? '#ffffff' : d < 0 ? heat : ice
    c.fillRect(x, y, radius, 1.58 * radius)
  }
  for (const side of [-1, 1]) {
    const top = side === -1
    const active = top ? phase.refine : phase.mine
    const color = top ? ice : heat
    const count = Math.min(30, top ? phase.refineSteps : phase.mineSteps)
    for (let i = 0; i < count; i++) {
      const a = Math.PI * (count === 1 ? 0.5 : 0.915 - (0.83 * i) / (count - 1))
      const [x, y] = point(a, top ? -141 : 135, top ? 162 : 186)
      const bright = i < active
      if (bright) glow(c, x, y, 25, 25, color, 0.89)
      c.save()
      c.globalCompositeOperation = 'source-over'
      c.globalAlpha = 0.88
      c.fillStyle = '#0a1420'
      sphere(c, x, y, 10)
      c.fill()
      c.restore()
      c.globalAlpha = bright ? 0.96 : 0.69
      c.lineWidth = bright ? 1.5 : 0.94
      c.strokeStyle = color
      sphere(c, x, y, 8.5)
      c.stroke()
      c.fillStyle = bright ? '#fffefa' : color
      sphere(c, x, y, bright ? 4.1 : 1.8)
      c.fill()
    }
  }
  c.restore()
}

export function Crucible(phase: Phase) {
  const back = useRef<HTMLCanvasElement>(null),
    front = useRef<HTMLCanvasElement>(null)
  const current = useRef(phase)
  current.current = phase
  const refresh = useRef<() => void>(() => {})
  useEffect(() => {
    const a = back.current!,
      b = front.current!
    const base = a.getContext('2d'),
      layer = b.getContext('2d')
    if (!base || !layer) return
    let timer = 0,
      scale = 0
    const start = performance.now()
    function paint() {
      window.clearTimeout(timer)
      if (!scale || !layer || document.hidden) return
      const signal = current.current
      layer.clearRect(-500, -500, 1000, 1000)
      fire(layer, signal.quiet ? 0 : (performance.now() - start) / 1000, signal)
      if (!signal.quiet && !signal.idle) timer = window.setTimeout(paint, 48)
    }
    function resize() {
      if (!base || !layer || !a.clientWidth || !a.clientHeight) return
      const dpr = Math.min(2, devicePixelRatio, 1560 / Math.max(a.clientWidth, a.clientHeight))
      const w = (a.width = b.width = Math.round(a.clientWidth * dpr))
      const h = (a.height = b.height = Math.round(a.clientHeight * dpr))
      scale = Math.min(w / 514, h / 442)
      for (const c of [base, layer]) c.setTransform(scale, 0, 0, scale, w / 2, h / 2)
      chamber(base)
      paint()
    }
    refresh.current = paint
    const observer = new ResizeObserver(resize)
    observer.observe(a)
    document.addEventListener('visibilitychange', paint)
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', paint)
    }
  }, [])
  useEffect(
    () => refresh.current(),
    [
      phase.mine,
      phase.refine,
      phase.mineSteps,
      phase.refineSteps,
      phase.hot,
      phase.paid,
      phase.quiet,
      phase.idle,
    ],
  )
  return (
    <div className="mt-core" data-idle={phase.idle} aria-hidden="true">
      <canvas ref={back} />
      <canvas ref={front} />
    </div>
  )
}
