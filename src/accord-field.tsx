import { useEffect, useRef } from 'react'
import { tide } from './other-sound'
import type { Plane } from './contact'

type View = {
  quiet: boolean
  left?: Plane
  right?: Plane
  near: string
  far: string
  joined: boolean
  bonds: number
  movement?: 'near' | 'far'
}
const tau = Math.PI * 2
const ice = '#80eeeb',
  ember = '#ffae70',
  white = '#fff4df'
const fraction = (id: string) => (Number(id.slice(-7).replace(/\D/g, '')) * 0.61803398875) % 1 || 0.61
export const bearing = (id: string) => 0.57 + 0.43 * fraction(id)
type Paint = CanvasRenderingContext2D

function circle(c: Paint, x: number, y: number, r: number) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
}
function light(c: Paint, x: number, y: number, r: number, color: string, alpha: number) {
  const halo = c.createRadialGradient(x, y, 0, x, y, r)
  halo.addColorStop(0, color)
  halo.addColorStop(0.24, color + '64')
  halo.addColorStop(0.64, color + '19')
  halo.addColorStop(1, color + '00')
  c.globalAlpha = alpha
  c.fillStyle = halo
  c.fillRect(x - r, y - r, r * 2, r * 2)
}
function star(c: Paint, x: number, y: number, r: number, color: string, alpha: number) {
  c.globalAlpha = alpha
  c.fillStyle = color
  circle(c, x, y, r)
  c.fill()
}
function space(w: number, h: number, d: number, r: number) {
  const c = document.createElement('canvas')
  c.width = Math.round(w * d)
  c.height = Math.round(h * d)
  const g = c.getContext('2d')!
  g.scale(d, d)
  let seed = 34130
  function random() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  light(g, w * 0.26, h * 0.5, r * 2.65, ice, 0.13)
  light(g, w * 0.74, h * 0.5, r * 2.65, ember, 0.15)
  for (let i = 0; i < 1800; i++) {
    const b = random() > 0.5,
      u = random(),
      a = random() * tau
    const x = w * (b ? 0.74 : 0.26) + Math.cos(a) * u * r * 2.4,
      y = h * 0.5 + Math.sin(a) * u * r * 1.9
    star(g, x, y, 0.22 + 0.62 * random(), b ? ember : ice, random() * 0.48)
  }
  for (let i = 0; i < 800; i++) {
    const x = random() * w,
      y = h * (0.12 + random() * 0.76)
    star(g, x, y, 0.1 + 0.6 * random(), white, 0.46 * random())
  }
  return c
}

function organism(
  c: Paint,
  x: number,
  y: number,
  r: number,
  far: boolean,
  id: string,
  layer: Plane | undefined,
  t: number,
  beat: boolean,
  links: number,
) {
  const hue = far ? ember : ice
  const spin = fraction(id) * tau
  const period = far ? tide : 3.84
  const phase = (t / period) % 1
  const intensity = layer ? 1 : 0.46
  const ring = layer === 'water' ? 7 : layer === 'air' ? 5 : far ? 4 : 3
  const now = t * 0.096 + spin
  const pulse = layer ? Math.exp(-4.2 * phase) : 0.1
  c.save()
  c.translate(x, y)
  c.strokeStyle = hue
  for (let j = 0; j < 160; j++) {
    const a = (j / 160) * tau
    const x = Math.cos(a),
      y = Math.sin(a)
    const l = r * (j % 10 === 0 ? 1.345 : j % 5 === 0 ? 1.31 : 1.288)
    c.globalAlpha = intensity * (j % 10 === 0 ? 0.62 : 0.25)
    c.lineWidth = j % 10 === 0 ? 1.1 : 0.7
    c.beginPath()
    c.moveTo(r * 1.26 * x, r * 1.26 * y)
    c.lineTo(l * x, l * y)
    c.stroke()
  }
  for (let j = 0; j < Math.min(12, links); j++) {
    const angle = now + (j * tau) / Math.min(12, links)
    star(c, r * 1.17 * Math.cos(angle), r * 1.17 * Math.sin(angle), 1.65, white, 0.9)
  }
  for (let i = 0; i < 53; i++) {
    const q = i / 52
    c.lineWidth = i % 5 === 0 ? 0.93 : 0.52
    c.strokeStyle = i % 7 === 0 ? white : hue
    c.globalAlpha = intensity * (0.115 + 0.12 * Math.pow(Math.cos(q * 4), 4))
    c.beginPath()
    for (let j = 0; j <= 96; j++) {
      const u = (j / 96) * tau
      const a = u + now + q * 1.26
      const b = q * tau
      const d =
        r *
        (0.28 +
          0.63 * q +
          0.12 * Math.sin(ring * u + b) +
          0.07 * Math.sin(2 * a + 4 * b + now * 1.3) +
          pulse * 0.075)
      const e = r * 0.16 * Math.cos(3 * u + 1.7 * b + spin + t * 0.12)
      const px = Math.cos(a) * d + Math.sin(a) * e,
        py = Math.sin(a) * d - Math.cos(a) * e
      if (j === 0) c.moveTo(px, py)
      else c.lineTo(px, py)
    }
    c.closePath()
    c.stroke()
  }
  for (let j = 0; j < 75; j++) {
    const a = now + j * 2.39996 + 0.18 * t * (j % 5)
    const radius = r * (0.39 + ((j * 0.718) % 1) * 0.715)
    const px = radius * Math.cos(a),
      py = radius * Math.sin(a)
    star(c, px, py, j % 12 === 0 ? 1.38 : 0.66, hue, intensity * 0.83)
    if (j % 12 === 0) light(c, px, py, 7, hue, 0.61 * intensity)
  }
  if (layer) {
    circle(c, 0, 0, r * (0.3 + 0.905 * phase))
    c.strokeStyle = hue
    c.globalAlpha = 0.62 * pulse
    c.lineWidth = beat ? 2 : 1
    c.stroke()
  }
  c.globalCompositeOperation = 'source-over'
  c.globalAlpha = 0.93
  c.fillStyle = far ? '#211514' : '#0b2025'
  circle(c, 0, 0, r * 0.267)
  c.fill()
  c.globalCompositeOperation = 'lighter'
  for (const rr of [0.288, 0.234, 0.168]) {
    circle(c, 0, 0, r * rr)
    c.lineWidth = rr === 0.288 ? 1.2 : 0.6
    c.strokeStyle = hue
    c.globalAlpha = intensity * 0.6
    c.stroke()
  }
  light(c, 0, 0, r * (0.53 + pulse * 0.46), hue, (0.54 + pulse * 0.36) * intensity)
  if (beat) light(c, 0, 0, r * 1.35, white, 0.25)
  star(c, 0, 0, Math.max(2, r * 0.047), white, intensity)
  c.restore()
}

function paint(c: Paint, w: number, h: number, r: number, v: View, t: number) {
  const { left, right, joined } = v
  const a = w * 0.26,
    b = w * 0.74,
    y = h * 0.5,
    between = b - a
  c.save()
  c.globalCompositeOperation = 'lighter'
  const both = !!(left && right)
  const active = joined || left === 'air' || right === 'air'
  const tint = c.createLinearGradient(a, y, b, y)
  tint.addColorStop(0, ice)
  tint.addColorStop(0.5, joined ? white : '#c6c2d0')
  tint.addColorStop(1, ember)
  c.strokeStyle = tint
  for (let i = 0; i < 53; i++) {
    const u = i / 52
    const spread = r * (u - 0.5) * (joined ? 1 : 1.75)
    const wave = r * (0.42 * Math.sin(u * 6.43 + t * 0.42) + 0.32 * Math.cos(u * 12.63 - t * 0.21))
    const s = spread + wave,
      d = -spread + wave * 0.87
    c.globalAlpha = (both ? 1 : 0.38) * (joined ? 0.28 : active ? 0.18 : 0.108)
    c.lineWidth = i % 7 === 1 ? 1 : 0.52
    c.beginPath()
    c.moveTo(a, y)
    c.bezierCurveTo(a + 0.36 * between, y + s, b - 0.36 * between, y + d, b, y)
    c.stroke()
    const travel = (t * 0.067 * (1 + u) + i * 0.731) % 1
    const q = i % 2 === 0 ? travel : 1 - travel,
      p = 1 - q
    const px = a + between * (1.08 * p * p * q + 1.92 * p * q * q + q * q * q),
      py = y + 3 * p * p * q * s + 3 * p * q * q * d
    star(c, px, py, active ? 1.05 : 0.7, i % 2 === 0 ? ice : ember, both ? 0.86 : 0.25)
    if (active && i % 7 === 1) light(c, px, py, 6.8, white, 0.45)
  }
  if (joined) light(c, w * 0.5, y, r * 0.7, white, 0.27)
  organism(c, a, y, r, false, v.near, left, t, v.movement === 'near', v.bonds)
  organism(c, b, y, r, true, v.far, right, t, v.movement === 'far', v.bonds)
  c.restore()
}

export default function AccordField(view: View) {
  const canvas = useRef<HTMLCanvasElement>(null),
    current = useRef(view)
  current.current = view
  const signature = view.quiet ? JSON.stringify(view) : ''
  useEffect(() => {
    const el = canvas.current!,
      ctx = el.getContext('2d')
    if (!ctx) return
    let id = 0,
      last = -1000,
      sky: HTMLCanvasElement,
      w = 1,
      h = 1,
      r = 1
    const draw = (now: number) => {
      if (document.hidden) return
      if (now - last >= 50) {
        last = now
        ctx.clearRect(0, 0, w, h)
        ctx.drawImage(sky, 0, 0, w, h)
        paint(ctx, w, h, r, current.current, view.quiet ? 1.3 : now / 1000)
      }
      if (!view.quiet) id = requestAnimationFrame(draw)
    }
    const resize = () => {
      cancelAnimationFrame(id)
      w = Math.max(el.clientWidth, 1)
      h = Math.max(el.clientHeight, 1)
      const d = Math.min(devicePixelRatio, 2, 2300 / w)
      r = Math.min(w * 0.144, h * 0.304)
      el.width = Math.round(w * d)
      el.height = Math.round(h * d)
      ctx.setTransform(d, 0, 0, d, 0, 0)
      sky = space(w, h, d, r)
      last = -1000
      draw(performance.now())
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    document.addEventListener('visibilitychange', resize)
    return () => {
      cancelAnimationFrame(id)
      observer.disconnect()
      document.removeEventListener('visibilitychange', resize)
    }
  }, [signature, view.quiet])
  return <canvas ref={canvas} className="ac-field" aria-hidden="true" />
}
