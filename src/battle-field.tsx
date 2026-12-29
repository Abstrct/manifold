import { useEffect, useRef } from 'react'
import { stateOf, type Beat } from './battle'

type Frame = { beats: Beat[]; since: number; quiet: boolean; running: boolean }
const tau = Math.PI * 2
const warm = '#ffac69',
  cool = '#69f2d9'
const clamp = (n: number) => Math.min(1, Math.max(0, n))
function render(c: CanvasRenderingContext2D, s: Frame, t: number, ratio: number) {
  const narrow = ratio < 1.73
  const W = 1000,
    H = W / ratio
  const { shots, hull } = stateOf(s.beats)
  const event = s.beats.at(-1)?.phase
  const lost = s.beats.some((u) => u.phase === 'absent') && event !== 'whole'
  const coal = event === 'frame'
  const kick = (name: string) => (!s.quiet && event === name ? Math.exp(-s.since * 3) : 0)
  const recoil = kick('fire')
  const impact = kick('hull') + kick('absent')
  const y = H * 0.49
  const r = Math.min(narrow ? 160 : 133, H * 0.316)
  const left = narrow ? 212 : 236
  const right = W - left
  c.clearRect(0, 0, W, H)
  c.globalCompositeOperation = 'lighter'
  function haze(x: number, y: number, r: number, col: string, l: number) {
    if (l <= 0 || !r) return
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, col)
    g.addColorStop(0.23, col + '7c')
    g.addColorStop(1, col + '00')
    c.fillStyle = g
    c.globalAlpha = clamp(l)
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  function point(x: number, y: number, size: number, col: string, l: number) {
    c.fillStyle = col
    c.globalAlpha = clamp(l)
    c.fillRect(x - size / 2, y - size / 2, size, size)
  }
  function arc(x: number, y: number, r: number, start: number, end: number, w: number, col: string, l: number) {
    c.strokeStyle = col
    c.lineWidth = w
    c.globalAlpha = clamp(l)
    c.beginPath()
    c.arc(x, y, r, start, end)
    c.stroke()
  }
  // A sight line with time marks at the boundary of each atmosphere.
  for (let n = 0; n < 180; n++) {
    const x = ((n + 0.5) * W) / 180
    const h = n % 12 === 0 ? 6 : n % 3 === 0 ? 2 : 1
    point(x, y, 1.2, x < W / 2 ? cool : warm, 0.32)
    if (h > 1) for (const sign of [1, -1]) point(x, y + sign * h, 1.5, '#bedfff', 0.33)
  }
  const lively = !['stall', 'whole', 'broken', 'frame', 'home', 'absent', 'opening'].includes(event || '')
  for (let n = 0; n < 11; n++) {
    const k = n - 5
    c.beginPath()
    c.moveTo(left, y)
    c.bezierCurveTo(left + 205, y + k * 20, right - 200, y - k * (13 + 5 * Math.sin(t * 0.84 + n)), right, y)
    c.strokeStyle = n % 2 ? cool : warm
    c.lineWidth = n === 5 ? 1.2 : 0.76
    c.globalAlpha = lively ? 0.17 : 0.052
    c.stroke()
  }
  function lens(host: boolean) {
    const color = host ? warm : cool
    const empty = host && lost
    const health = host ? (empty ? 0 : (hull ?? 6) / 6) : 1
    const radius =
      r *
      (empty ? 0.89 : 1) *
      (1 + 0.018 * Math.sin(t * (host ? 2.31 : 1.64)) + (host ? impact : -recoil) * 0.064)
    const x = host ? right + impact * 7 : left - recoil * 13
    const fade = empty ? (coal ? 0.55 : 0.27) : 1
    const slant = host ? Math.PI : 0
    haze(x, y, r * 1.93, color, 0.108 * fade)
    if (!empty) haze(x, y, r * 0.71, color, 0.23 * health)
    for (let i = 0; i < 144; i++) {
      const a = (i / 144) * tau
      const z = i % 12 === 0 ? 1.22 : i % 3 === 0 ? 1.167 : 1.14
      c.lineWidth = i % 3 === 0 ? 1.45 : 1
      c.globalAlpha = (i % 3 === 0 ? 0.6 : 0.29) * fade
      c.strokeStyle = color
      c.beginPath()
      c.moveTo(x + radius * 1.11 * Math.cos(a), y + radius * 1.11 * Math.sin(a))
      c.lineTo(x + radius * z * Math.cos(a), y + radius * z * Math.sin(a))
      c.stroke()
    }
    // A spinning armature, projected into two orbits with different axes.
    for (let i = 0; i < 9; i++) {
      const a = (i * tau) / 9
      const step = t * (host ? 0.17 : 0.116) + a
      c.save()
      c.translate(x, y)
      c.rotate(slant + a * 0.78 + 0.16 * Math.sin(step))
      c.strokeStyle = color
      c.globalAlpha = fade * (0.1 + (i % 4 === 0 ? 0.16 : 0.02))
      c.lineWidth = i % 4 === 0 ? 1.38 : 0.87
      c.beginPath()
      c.ellipse(
        0,
        0,
        radius * (0.91 + 0.087 * Math.cos(step)),
        radius * (0.31 + 0.24 * Math.sin(step)),
        0,
        0,
        tau,
      )
      c.stroke()
      c.restore()
    }
    // Orbiting particles move with their own cage. A broken field loses
    // coherence instead of silently filling a missing hull with a prediction.
    for (let i = 0; i < 630; i++) {
      const q = Math.sin(72.352 * i) * 332.381
      const z = q - Math.floor(q)
      const phase = -t * (host ? 0.52 : 0.39) + i * 2.399963
      const ax = radius * (0.115 + z * 0.94)
      const ay = radius * (0.12 + 0.46 * z)
      const a = phase + z * 0.78
      const x0 = ax * Math.cos(a),
        y0 = ay * Math.sin(a)
      const rot = (i % 7) * 0.8 + slant + 0.13 * Math.sin(t * 0.62 + z * 9)
      const dx = x0 * Math.cos(rot) - y0 * Math.sin(rot),
        dy = x0 * Math.sin(rot) + y0 * Math.cos(rot)
      const life = 0.5 + 0.5 * Math.cos(i * 2.7 + t + z * 8)
      const separation = empty ? (coal ? 1.05 : 1.22 + z * 0.25) : 1
      point(
        x + dx * separation,
        y + dy * separation,
        1.04 + life * (i % 33 === 0 ? 2.9 : 1.13),
        color,
        fade * (0.23 + 0.51 * life),
      )
    }
    for (let i = 0; i < 6; i++) {
      const a = (i * tau) / 6 + 0.057 + slant
      const on = host ? hull !== undefined && hull > i : shots > Math.floor(i / 2)
      arc(x, y, radius * 1.012, a, a + tau / 6 - 0.108, 1.13, color, 0.19)
      if (on) arc(x, y, radius * 1.012, a, a + tau / 6 - 0.108, 3.3, color, 0.81)
      arc(
        x,
        y,
        radius * 0.34,
        a + Math.sin(t * 0.22) * 0.12,
        a + 0.67 + Math.sin(t * 0.22) * 0.12,
        1.3,
        color,
        0.45 * fade,
      )
    }
    if (!empty) {
      haze(x, y, 56, color, 0.64)
      haze(x, y, 19, color, 0.99)
      arc(x, y, 5, 0, tau, 6, '#e9fff5', 0.88)
    } else if (coal) {
      c.setLineDash([2, 8])
      arc(x, y, 26, 0, tau, 3, color, 0.82)
      c.setLineDash([])
    }
    if (!s.quiet && ((host && impact) || (!host && recoil))) {
      const a = host ? impact : recoil
      arc(x, y, radius * (0.5 + (1 - a)), 0, tau, 2.4, color, 0.62 * a)
      haze(x, y, r * 1.55, color, 0.28 * a)
    }
  }
  lens(false)
  lens(true)
  if (!s.quiet && event === 'fire' && s.since < 0.95) {
    const u = clamp((s.since - 0.18) / 0.66)
    const x = left + (right - left) * u
    const end = 1 - clamp((u - 0.63) / 0.37)
    for (let i = 0; i < 42; i++) {
      const xx = x - i * 3
      if (xx < left) break
      point(xx, y + Math.sin(i * 8 + t) * i * 0.094, 2 + 6 * (1 - i / 42), cool, (1 - i / 42) * end)
    }
    haze(x, y, 55, cool, end * 0.7)
  }
  c.globalCompositeOperation = 'source-over'
  c.globalAlpha = 1
}

export default function BattleField(props: Frame) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const state = useRef(props)
  state.current = props
  useEffect(() => {
    const el = canvas.current!,
      ctx = el.getContext('2d')
    if (!ctx) return
    let frame = 0,
      last = -1000
    const loop = (at: number) => {
      const f = state.current
      if (!document.hidden && at - last >= 1000 / 28) {
        last = at
        const width = el.clientWidth,
          height = el.clientHeight
        if (width > 0 && height > 0) {
          const d = Math.min(devicePixelRatio || 1, 2)
          if (el.width !== Math.round(width * d) || el.height !== Math.round(height * d)) {
            el.width = Math.round(width * d)
            el.height = Math.round(height * d)
          }
          ctx.setTransform(el.width / 1000, 0, 0, el.width / 1000, 0, 0)
          render(ctx, f, f.quiet ? 0 : at / 1000, el.width / el.height)
        }
      }
      if (f.running && !f.quiet) frame = requestAnimationFrame(loop)
    }
    const update = () => {
      cancelAnimationFrame(frame)
      last = -1000
      frame = requestAnimationFrame(loop)
    }
    update()
    const resize = new ResizeObserver(update)
    resize.observe(el)
    document.addEventListener('visibilitychange', update)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [props.running, props.quiet, props.beats.length])
  return <canvas ref={canvas} aria-hidden="true" />
}
