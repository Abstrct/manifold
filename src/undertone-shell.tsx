import { useLayoutEffect, useMemo, useRef, type MouseEvent } from 'react'
import { visible, type Impression, type Target } from './undertone-pattern'

type Props = {
  history: Impression[]
  target: Target
  quiet: boolean
  speaking: boolean
  progress?: number
  pick: (v: number) => void
}
const tau = 2 * Math.PI
const sand = '255,186,117',
  ice = '118,234,220',
  snow = '230,248,246',
  fog = '137,171,191'
const point = (n: number, r: number) => {
  // The angular position belongs to an ephemeral voice for this watch.
  const phi = tau * ((n * 0.61803398875) % 1) - Math.PI / 2
  return { x: Math.cos(phi) * r, y: Math.sin(phi) * r }
}
const ring = (s: Impression, t: Target) => {
  if (t.mode === 'grid') {
    const ratio = s.grid && s.grid.capacity > 0 ? s.grid.load / s.grid.capacity : undefined
    return { lights: [], missing: !s.grid, ratio, lit: !!s.grid }
  }
  const page = s.page
  const ids = [...new Set(page?.points.map((j) => j.voice))]
  const hearing = new Set(page ? visible(page, t).map((p) => p.voice) : [])
  const lights = ids.map((id) => ({ id, hit: hearing.has(id) }))
  return { lights, missing: !page, ratio: undefined, lit: !!hearing.size }
}
type Trail = ReturnType<typeof ring>[]
const outer = 205
const cx = 283,
  cy = 251
function draw(
  ctx: CanvasRenderingContext2D,
  trail: Trail,
  power: boolean,
  pulse: boolean,
  progress: number | undefined,
  time: number,
) {
  const c = ctx,
    last = trail.at(-1)
  if (!last) return
  c.clearRect(-cx, -cy, cx * 2, cy * 2)
  c.globalCompositeOperation = 'lighter'
  const tint = power ? ice : sand
  const pigment = (color: string, a: number) => 'rgba(' + color + ',' + a + ')'
  function arc(r: number, color: string, level: number, start = 0, angle = tau, width = 1) {
    c.beginPath()
    c.lineWidth = width
    c.strokeStyle = pigment(color, level)
    c.arc(0, 0, r, start, start + angle)
    c.stroke()
  }
  function dot(x: number, y: number, r: number, color: string, a: number) {
    c.beginPath()
    c.fillStyle = pigment(color, a)
    c.arc(x, y, r, 0, tau)
    c.fill()
  }
  function glow(x: number, y: number, r: number, color: string, alpha: number) {
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, pigment(color, alpha))
    g.addColorStop(0.42, pigment(color, alpha * 0.32))
    g.addColorStop(1, pigment(color, 0))
    c.fillStyle = g
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  for (let i = 0; i < 120; i++) {
    const angle = (tau * i) / 120
    const width = i % 10 === 0 ? 9 : i % 5 === 0 ? 5 : 2.75
    c.beginPath()
    c.lineWidth = i % 10 === 0 ? 1.45 : 0.8
    c.strokeStyle = pigment(fog, i % 5 === 0 ? 0.63 : 0.34)
    c.moveTo(231 * Math.cos(angle), 231 * Math.sin(angle))
    c.lineTo((231 + width) * Math.cos(angle), (231 + width) * Math.sin(angle))
    c.stroke()
  }
  if (progress !== undefined) arc(226, ice, 0.72, -Math.PI / 2, tau * progress, 1.8)
  arc(226, fog, 0.16)
  const breath = 1 + 0.09 * Math.sin(time * 1.85)
  glow(0, 0, 203 * breath, last.lit ? tint : fog, pulse ? 0.15 : 0.09)
  const distortion = last.lit ? (pulse ? 23 : 15) : 4
  const focus = last.lights.filter((n) => n.hit)
  // Fine filaments are the hearing surface. Only the illuminated points
  // and the smaller concentric rings encode voices and actual readings.
  for (let f = 0; f < 24; f++) {
    const v = f / 23,
      rad = 123 + 48 * v
    const wave = distortion * (1 + Math.sin(v * 6.8) * 0.38)
    c.beginPath()
    c.strokeStyle = pigment(last.lit ? tint : fog, 0.052 + 0.042 * v)
    c.lineWidth = f % 6 === 0 ? 1.13 : 0.58
    for (let k = 0; k <= 184; k++) {
      const a = (tau * k) / 184
      const r =
        rad +
        wave *
          (0.67 * Math.sin(3 * a + 5 * v + time * 0.43) +
            0.58 * Math.cos(7 * a + v * 2.43 - time * 0.36) +
            0.26 * Math.sin(13 * a - 1.1 + v * 2.28 + time * 0.28))
      c.lineTo(r * Math.cos(a), r * Math.sin(a))
    }
    c.stroke()
  }
  for (const { id } of focus) {
    const anchor = point(id, outer)
    const strength = 1 / Math.sqrt(Math.max(1, focus.length))
    const n = focus.length > 16 ? 2 : 7
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1) - 0.5
      const d = u * 0.64 + 0.07 * Math.sin(id + time * 0.52)
      c.beginPath()
      c.moveTo(anchor.x, anchor.y)
      c.bezierCurveTo(
        0.7 * anchor.x + 0.65 * d * anchor.y,
        0.7 * anchor.y - 0.65 * d * anchor.x,
        0.5 * anchor.x - 0.55 * d * anchor.y,
        0.5 * anchor.y + 0.55 * d * anchor.x,
        0.325 * anchor.x - 0.19 * d * anchor.y,
        0.325 * anchor.y + 0.19 * d * anchor.x,
      )
      c.lineWidth = 0.86
      c.strokeStyle = pigment(tint, Math.min(0.41, 0.08 + 0.25 * strength))
      c.stroke()
    }
  }
  for (let i = 0; i < trail.length; i++) {
    const state = trail[i]
    const active = i === trail.length - 1
    const r = active ? outer : 89 + i * 7.6
    const color = state.lit ? tint : fog
    if (state.missing) c.setLineDash([2, 7])
    arc(r, color, state.missing ? 0.28 : active ? 0.45 : 0.162)
    c.setLineDash([])
    if (state.ratio !== undefined) {
      const angle = tau * Math.min(1, state.ratio)
      arc(r, color, active ? 0.97 : 0.38, -Math.PI / 2, angle, active ? 2.4 : 1.4)
      const x = Math.sin(angle) * r,
        y = -Math.cos(angle) * r
      if (active) glow(x, y, 24, color, 0.45)
      dot(x, y, active ? 4 : 2, snow, 0.9)
    }
    for (const { id, hit } of state.lights) {
      const { x, y } = point(id, r)
      if (!active && !hit) continue
      const bright = active && hit
      const isolated = bright && focus.length <= 8
      if (bright) glow(x, y, isolated ? 28 : 12, tint, isolated ? 0.5 : 0.28)
      if (isolated) {
        c.beginPath()
        c.arc(x, y, 9 * breath, 0, tau)
        c.strokeStyle = pigment(tint, 0.58)
        c.lineWidth = 0.95
        c.stroke()
      }
      dot(x, y, active ? (bright ? (isolated ? 4 : 2.65) : 2.15) : 1.65, hit ? tint : fog, bright ? 0.97 : 0.51)
      if (isolated) dot(x, y, 2.3, snow, 0.94)
    }
  }
  if (power && last.ratio === undefined) {
    c.setLineDash([1.7, 5])
    arc(outer, fog, 0.55)
    c.setLineDash([])
  }
  c.globalCompositeOperation = 'source-over'
  dot(0, 0, 67, '4,13,18', 0.96)
  arc(67, tint, 0.55)
  arc(72, tint, 0.23)
  if (last.lit) glow(0, 0, 64, tint, 0.08)
}

export default function ListeningShell({ history, target, quiet, speaking, progress, pick }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const trace = useMemo(() => history.map((s) => ring(s, target)), [history, target])
  const power = target.mode === 'grid'
  const latest = useRef({ trace, power, speaking, progress, quiet })
  latest.current = { trace, power, speaking, progress, quiet }
  const refresh = useRef<(() => void) | undefined>(undefined)
  useLayoutEffect(() => {
    const canvas = ref.current,
      c = canvas?.getContext('2d')
    if (!canvas || !c) return
    let frame = 0,
      last = -100,
      ready = true
    const redraw = (at: number) => {
      if (!ready || document.hidden) return
      if (at - last > 49) {
        const { trace, power, speaking, progress, quiet } = latest.current
        draw(c, trace, power, speaking, progress, quiet ? 0 : at / 1000)
        last = at
      }
      if (!latest.current.quiet) frame = requestAnimationFrame(redraw)
    }
    const restart = () => {
      cancelAnimationFrame(frame)
      last = -100
      redraw(performance.now())
    }
    refresh.current = restart
    const fit = () => {
      const ratio = Math.min(2.2, devicePixelRatio || 1)
      const w = Math.round(canvas.clientWidth * ratio),
        h = Math.round(canvas.clientHeight * ratio)
      if (!w || !h || (canvas.width === w && canvas.height === h)) return
      canvas.width = w
      canvas.height = h
      c.setTransform(canvas.width / (2 * cx), 0, 0, canvas.height / (2 * cy), canvas.width / 2, canvas.height / 2)
      restart()
    }
    fit()
    const resize = new ResizeObserver(fit)
    resize.observe(canvas)
    const sight = new IntersectionObserver(([entry]) => {
      ready = entry.isIntersecting
      restart()
    })
    sight.observe(canvas)
    return () => {
      resize.disconnect()
      sight.disconnect()
      refresh.current = undefined
      cancelAnimationFrame(frame)
    }
  }, [])
  useLayoutEffect(() => refresh.current?.(), [trace, progress, speaking, quiet])
  function find(e: MouseEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - box.left) * 2 * cx) / box.width - cx,
      y = ((e.clientY - box.top) * 2 * cy) / box.height - cy
    let distance = 19,
      best = 0
    for (const l of trace.at(-1)?.lights || []) {
      const pos = point(l.id, outer)
      const d = Math.hypot(pos.x - x, pos.y - y)
      if (d < distance) {
        best = l.id
        distance = d
      }
    }
    if (best) pick(best)
  }
  return <canvas ref={ref} aria-hidden="true" onClick={find} />
}
