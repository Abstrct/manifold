import { useEffect, useRef } from 'react'
import { point } from './sonify'
import type { Fire } from './first-fire'
type Brush = CanvasRenderingContext2D
const tau = Math.PI * 2
const teal = '#65fce2',
  gold = '#ffae60',
  ice = '#89c2ff',
  lost = '#ff886c'

function light(c: Brush, x: number, y: number, r: number, color: string, a: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(0.25, color + '55')
  g.addColorStop(1, color + '00')
  c.globalAlpha = a
  c.fillStyle = g
  c.fillRect(x - r, y - r, r * 2, r * 2)
}
function ring(c: Brush, x: number, y: number, r: number, color: string, a: number, w = 1) {
  c.globalAlpha = a
  c.strokeStyle = color
  c.lineWidth = w
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.stroke()
}
function draw(c: Brush, f: Fire, stage: number, t: number) {
  const current = stage === 0 ? f.pick.running : stage === 1 ? f.pick.alone : f.warm
  const on = current >= 0
  const color = on ? (stage === 2 ? gold : teal) : stage === 1 ? ice : lost
  c.clearRect(-270, -226, 540, 452)
  c.globalCompositeOperation = 'lighter'
  const pulse = 1 + 0.03 * Math.sin(t * 2)
  const r = on ? (50 + Math.min(Math.log1p(current / 250000) * 6, 34)) * pulse : 38 * pulse
  light(c, 0, 0, 204, color, on ? 0.24 : 0.1)
  ring(c, 0, 0, 189, color, 0.17)
  for (let i = 0; i < 192; i++) {
    const a = (tau * i) / 192
    const d = 195 + (i % 16 === 0 ? 9 : i % 4 === 0 ? 4 : 0)
    c.lineWidth = i % 4 === 0 ? 1.35 : 1
    c.strokeStyle = color
    c.globalAlpha = i % 4 === 0 ? 0.56 : 0.28
    c.beginPath()
    c.moveTo(192 * Math.cos(a), 192 * Math.sin(a))
    c.lineTo(d * Math.cos(a), d * Math.sin(a))
    c.stroke()
  }
  for (const h of f.group) {
    const p = point(h.slot)
    const a = Math.atan2(p.y, p.x),
      own = h.id === f.id
    const x = 181 * Math.cos(a),
      y = 181 * Math.sin(a)
    const active = own ? on : stage === 0 ? h.running >= 0 : h.alone >= 0
    const ink = own ? color : active ? teal : ice
    if (active) {
      for (let n = 0; n < (own ? 12 : 4); n++) {
        c.beginPath()
        c.lineWidth = n % 4 === 0 ? 1.1 : 0.6
        c.strokeStyle = ink
        c.globalAlpha = own ? 0.46 : 0.23
        let u = 0,
          v = 0
        const pos = 1 - ((t * 0.39 + n * 0.31 + h.slot * 0.617) % 1)
        for (let i = 0; i <= 40; i++) {
          const j = i / 40
          const theta =
            a -
            (1 - j) * (1 - j) * 1.54 +
            Math.sin(j * Math.PI) * (0.22 * Math.sin(0.88 * t + n + h.slot + j * 5) + 0.2 * Math.cos(n * 3.21))
          const d = r + (181 - r) * j
          const px = d * Math.cos(theta),
            py = d * Math.sin(theta)
          c.lineTo(px, py)
          if (i === Math.round(pos * 40)) {
            u = px
            v = py
          }
        }
        c.stroke()
        if (n % 4 === 0) light(c, u, v, own ? 7 : 4, ink, 0.95)
      }
      light(c, x, y, own ? 26 : 12, ink, 0.86)
    }
    ring(c, x, y, own ? 7 : 3.7, ink, active ? 1 : 0.47, 1.4)
    if (own) ring(c, x, y, 11, ink, 0.85, 0.8)
  }
  // Narrow, inclined field lines curve round the dark interior. Each
  // filament passes in front once and falls into shadow on its return.
  for (let k = 0; k < (on ? 62 : 27); k++) {
    const a = (tau * k) / 61 - t * 0.15
    const w = r * (0.84 + 0.31 * Math.sin(7 * a + 0.65 * t) + 0.19 * Math.sin(k * 1.43))
    const d = r * (0.47 + 0.29 * Math.sin(k * 3.74 + t * 0.37))
    c.beginPath()
    c.ellipse(0, 0, Math.abs(w), d, a, 0.5, 5.89)
    c.strokeStyle = color
    c.globalAlpha = (on ? 0.26 : 0.14) * (0.64 + 0.36 * Math.sin(k * 7.51 + t))
    c.lineWidth = k % 3 === 0 ? 1.15 : 0.7
    c.stroke()
  }
  let seed = 713
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  c.fillStyle = color
  for (let i = 0; i < 950; i++) {
    const angle = tau * rand() - t * 0.11
    const spread = rand()
    const s = r * (0.78 + spread * spread * 2.1) + 6 * Math.sin(angle * 7 + t * 0.48)
    const d = rand() * 1.4 + 0.36
    c.globalAlpha = (on ? 0.87 : 0.45) * (1 - spread * 0.83)
    c.fillRect(s * Math.cos(angle), s * Math.sin(angle), d, d)
  }
  ring(c, 0, 0, 28 * pulse, color, on ? 0.88 : 0.3, 1)
  ring(c, 0, 0, 23, color, 0.38, 1)
  light(c, 0, 0, on ? 74 : 26, color, on ? 0.77 : 0.3)
  light(c, 0, 0, on ? 23 : 10, color, 0.9)
  ring(c, 0, 0, on ? 4 : 2, '#fff7eb', on ? 1 : 0.61, 3)
}
export function Ember({ fire, stage, quiet }: { fire: Fire; stage: number; quiet: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const live = useRef({ fire, stage })
  useEffect(() => {
    live.current = { fire, stage }
    if (quiet) {
      const c = ref.current?.getContext('2d')
      if (c) {
        c.setTransform(2, 0, 0, 2, 540, 452)
        draw(c, fire, stage, 0)
      }
    }
  }, [fire, stage, quiet])
  useEffect(() => {
    if (quiet) return
    const c = ref.current?.getContext('2d')
    if (!c) return
    c.setTransform(2, 0, 0, 2, 540, 452)
    let frame = 0,
      last = -100
    const paint = (t: number) => {
      if (t - last > 38 && !document.hidden) {
        last = t
        draw(c, live.current.fire, live.current.stage, t / 1000)
      }
      frame = requestAnimationFrame(paint)
    }
    paint(performance.now())
    return () => cancelAnimationFrame(frame)
  }, [quiet])
  return <canvas aria-hidden ref={ref} width={1080} height={904} />
}
