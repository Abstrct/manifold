import { useEffect, useRef, useState } from 'react'
import type { Chord } from './conductor'
import type { Feeling } from './will'
import type { Relay } from './relay-cue'
import { sense, caption, colorOf } from './cadence'

type Field = {
  hands: Feeling[]
  rows: Map<string, Chord>
  current: Feeling
  relays: readonly Relay[]
  quiet: boolean
  pick: (h: Feeling) => void
}
const xFor = (index: number, count: number) => (count === 1 ? 0.5 : 0.053 + (0.894 * index) / (count - 1))
const yFor = (i: number, n: number) => 0.47 + 0.071 * Math.cos((6.283 * i) / Math.max(1, n - 1))
function paint(c: CanvasRenderingContext2D, field: Field, width: number, height: number, t: number) {
  const { relays, hands, current, rows, quiet } = field
  c.clearRect(0, 0, width, height)
  const n = hands.length
  const r = Math.min(7, Math.max(1.5, width / (n * 4)))
  const now = Date.now()
  const colors = hands.map((h) => sense(h, rows.get(h.id)))
  const bright = (x: number, y: number, r: number, color: string, l: number) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color)
    g.addColorStop(0.24, color + '62')
    g.addColorStop(1, color + '00')
    c.globalAlpha = l
    c.fillStyle = g
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  const circle = (x: number, y: number, d: number, col: string, l: number, fill = false) => {
    c.globalAlpha = l
    c.beginPath()
    c.arc(x, y, d, 0, Math.PI * 2)
    if (fill) {
      c.fillStyle = col
      c.fill()
    } else {
      c.strokeStyle = col
      c.lineWidth = 1
      c.stroke()
    }
  }
  c.globalCompositeOperation = 'lighter'
  // The central wave is the heartbeat of all the readings. A thread narrows
  // under load and gives up its motion entirely when the sensor is absent.
  const wave = (x: number) =>
    height * (0.45 + 0.043 * Math.sin(x * 8.1 + t * 0.64) + 0.018 * Math.sin(x * 27 - t * 0.87))
  for (let layer = 0; layer < 14; layer++) {
    c.beginPath()
    for (let k = 0; k <= 100; k++) {
      const u = k / 100
      const y =
        wave(u) +
        Math.sin(11 * u + layer * 0.61 + t * 0.8) * (0.55 * layer + 1.4) +
        Math.sin(u * 14 - t) * Math.sin(layer) * 4
      if (k === 0) c.moveTo(0, y)
      else c.lineTo(width * u, y)
    }
    c.globalAlpha = 0.07
    c.strokeStyle = '#72ddcc'
    c.lineWidth = 0.76
    c.stroke()
  }
  for (const [i, h] of hands.entries()) {
    const color = colors[i],
      col = colorOf[color]
    const x = width * xFor(i, n),
      y = height * yFor(i, n)
    const focus = h.id === current.id
    const work = ['patrol', 'mine', 'refine', 'working', 'forming'].includes(color)
    const depth = work ? 0.38 : color === 'strained' ? 0.34 : color === 'ready' ? 0.26 : 0.16
    const stroke = height * depth
    const shift = i * 2.39996323
    const phase = (t * (work ? 1.7 : 0.48) + shift) % 6.283
    const pi = phase / 6.283
    const awake = color !== 'missing'
    const strength = Math.max(0, Math.min(1, 1 - h.pressure))
    if (awake) {
      const count = Math.max(2, Math.min(10, Math.round(150 / n)))
      const bend = Math.min(42, (width / (n + 1)) * 0.55)
      for (let j = 0; j < count; j++) {
        const turn = phase + (j * 6.283) / count
        const a = stroke * (0.8 + 0.2 * Math.sin(turn))
        const k = bend * (0.46 + 0.54 * strength) * Math.cos(turn)
        c.beginPath()
        c.moveTo(x, y - a)
        c.bezierCurveTo(x - k, y - a * 0.6, x + k * 0.25, y - a * 0.18, x, y)
        c.bezierCurveTo(x - k * 0.25, y + a * 0.18, x + k, y + a * 0.6, x, y + a)
        c.globalAlpha = work ? 0.24 : 0.16
        c.strokeStyle = col
        c.lineWidth = 0.88
        c.stroke()
        const f = (pi + j / count) % 1
        circle(
          x + Math.sin(f * 6.283) * k * 0.31,
          y + a * (2 * f - 1),
          0.9,
          col,
          (work ? 0.95 : 0.47) * Math.sin(f * 3.141),
        )
      }
      bright(x, y, work ? 34 : focus ? 26 : 14, col, work ? 0.45 : 0.2)
      circle(x, y, r * (work ? 1.03 : 0.65), col, 0.92, true)
      if (work) circle(x, y, r + 3 + 9 * pi, col, 1 - pi)
      if (color === 'strained') circle(x, y, r + 4, col, 0.83)
    } else {
      c.setLineDash([2, 3])
      circle(x, y, r + 2, col, 0.68)
      c.setLineDash([])
    }
    if (focus) {
      circle(x, y, r + 6, '#fffcea', 0.91)
      c.fillStyle = '#e2fff9'
      c.globalAlpha = 1
      c.font = '11px monospace'
      c.textAlign = 'center'
      c.fillText(String(h.slot + 1).padStart(2, '0'), x, height - 4)
    }
  }
  // No apparent flow between hands unless a credit and its successor
  // were independently observed. A persistent thin trail records the pair.
  for (const [i, beat] of relays.entries()) {
    const age = (now - beat.at) / 1000
    const a = hands.findIndex((h) => h.id === beat.from),
      b = hands.findIndex((h) => h.id === beat.to)
    if (a < 0 || b < 0 || a === b || age < 0) continue
    const x0 = width * xFor(a, n),
      y0 = height * yFor(a, n)
    const x1 = width * xFor(b, n),
      y1 = height * yFor(b, n)
    const weight = a < b ? -1 : 1
    const cy = height * (0.46 + weight * (0.61 - i * 0.036))
    const col = beat.credit === 'refine' ? colorOf.refine : colorOf.mine
    c.beginPath()
    c.moveTo(x0, y0)
    c.quadraticCurveTo((x0 + x1) / 2, cy, x1, y1)
    c.strokeStyle = col
    c.lineWidth = i ? 1 : 1.6
    c.globalAlpha = i ? 0.16 : 0.62
    c.stroke()
    if (!quiet && age < 3.4) {
      const u = Math.min(1, age * 0.48)
      const x = x0 + (x1 - x0) * u,
        y = y0 * (1 - u) ** 2 + cy * 2 * u * (1 - u) + y1 * u * u
      const alpha = Math.min(1, 3.4 - age)
      bright(x, y, 27, col, alpha)
      circle(x, y, 3.8, '#fffdf0', alpha, true)
    }
  }
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
}
export function Cadence(field: Field) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const el = useRef(field)
  el.current = field
  const { hands, quiet, pick, rows, current, relays } = field
  const [visible, set] = useState(true)
  const active = hands.findIndex((h) => h.id === current.id)
  const stamp = quiet
    ? hands.map((h) => [h.id, sense(h, rows.get(h.id)), h.pressure.toFixed(2)].join('-')).join('/')
    : null
  useEffect(() => {
    const screen = canvas.current!
    const observer = new IntersectionObserver(([v]) => set(v.isIntersecting))
    observer.observe(screen)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!visible) return
    const screen = canvas.current!,
      ctx = screen.getContext('2d')
    if (!ctx) return
    let loop = 0,
      last = -1000
    function draw(at: number) {
      if (document.hidden) return
      if (at - last > 50) {
        const w = screen.clientWidth,
          h = screen.clientHeight
        if (w && h) {
          const d = Math.min(2, window.devicePixelRatio || 1)
          if (screen.width !== Math.round(w * d) || screen.height !== Math.round(h * d)) {
            screen.width = Math.round(w * d)
            screen.height = Math.round(h * d)
          }
          ctx!.setTransform(d, 0, 0, d, 0, 0)
          paint(ctx!, el.current, w, h, quiet ? 0 : at / 1000)
          last = at
        }
      }
      if (!quiet) loop = requestAnimationFrame(draw)
    }
    function wake() {
      cancelAnimationFrame(loop)
      last = -1000
      loop = requestAnimationFrame(draw)
    }
    const resize = new ResizeObserver(wake)
    resize.observe(screen)
    document.addEventListener('visibilitychange', wake)
    wake()
    return () => {
      cancelAnimationFrame(loop)
      resize.disconnect()
      document.removeEventListener('visibilitychange', wake)
    }
  }, [visible, quiet, stamp, quiet ? active : null, quiet ? relays[0]?.id : null])
  const text = caption(relays[0], hands)
  return (
    <div className="au-cadence">
      <canvas aria-hidden="true" ref={canvas} />
      <input
        type="range"
        min={0}
        max={Math.max(0, hands.length - 1)}
        step={1}
        value={active}
        onChange={(e) => {
          const next = hands[e.target.valueAsNumber]
          if (next) pick(next)
        }}
        aria-label="Feel each hand"
        aria-valuetext={current.name + ' · ' + sense(current, rows.get(current.id))}
      />
      {text && <p role="status">{text}</p>}
    </div>
  )
}
