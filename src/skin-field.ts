import { laneY, layers, type Layer } from './skin'

export type Tension = {
  layer: Layer
  held: boolean
  escort: boolean
  risk: boolean
  away: boolean
  hp: number
  pull?: { x: number; y: number }
  impulse: number
  reject: boolean
}
const tau = Math.PI * 2
const { sin, cos } = Math
const plasma = '255,173,108'
const sea = '135,246,226'
const alarm = '255,124,112'
const rgba = (rgb: string, a: number) => 'rgba(' + rgb + ',' + a + ')'
type Brush = CanvasRenderingContext2D
function halo(c: Brush, x: number, y: number, r: number, color: string, a: number) {
  const fill = c.createRadialGradient(x, y, 0, x, y, r)
  fill.addColorStop(0, rgba(color, a))
  fill.addColorStop(0.24, rgba(color, a * 0.42))
  fill.addColorStop(1, rgba(color, 0))
  c.fillStyle = fill
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
}

// Draw the relief once. Projected latitude cuts sample the same perturbed
// surface as the lights, so the two hemispheres retain a ragged horizon.
function globe(seed: number, color: string) {
  const b = document.createElement('canvas')
  b.width = b.height = 800
  const c = b.getContext('2d')!
  c.translate(400, 400)
  c.rotate(seed * 0.31)
  const sphere = c.createRadialGradient(0, 0, 0, 0, 0, 301)
  sphere.addColorStop(0, '#040910')
  sphere.addColorStop(0.74, '#0b1419')
  sphere.addColorStop(0.97, rgba(color, 0.28))
  sphere.addColorStop(1, rgba(color, 0))
  c.fillStyle = sphere
  c.fillRect(-303, -303, 606, 606)
  c.globalCompositeOperation = 'lighter'
  let state = 6443 + seed
  function random() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
  for (let i = 1; i < 195; i++) {
    const p = (Math.PI * i) / 195
    const row = sin(p),
      y = cos(p)
    c.beginPath()
    for (let j = 0; j <= 246; j++) {
      const a = (Math.PI * j) / 246,
        x = cos(a) * row,
        z = sin(a) * row
      const noise =
        sin(7 * x + 3 * z + seed) * cos(7 * z - 5 * y + seed) +
        0.63 * sin(20 * z + 5 * x) * sin(8 * x - 13 * y) +
        0.31 * sin(42 * y + 3 * x) * cos(57 * z + 5 * y)
      const r = 299 + Math.max(-3, 13 * noise)
      const u = x * r,
        v = y * r
      if (j === 0) c.moveTo(u, v)
      else c.lineTo(u, v)
      if (random() > 0.39) {
        const bright = noise > 0.55 || z < 0.14
        const d = bright ? 1 + random() * 1.5 : 0.9
        c.fillStyle = rgba(color, (bright ? 0.22 : 0.06) + random() * 0.34)
        c.fillRect(u, v, d, d)
      }
    }
    c.strokeStyle = rgba(color, i % 6 ? 0.17 : 0.37)
    c.lineWidth = i % 6 ? 0.75 : 1.3
    c.stroke()
  }
  for (let i = 0; i < 15; i++) {
    c.strokeStyle = rgba(color, i % 3 ? 0.24 : 0.52)
    c.setLineDash(i % 2 ? [2, 9] : [])
    c.beginPath()
    const phase = random() * tau
    c.arc(0, 0, 318 + i * 4, phase, phase + random() * 4)
    c.stroke()
  }
  return b
}

export function wear(canvas: HTMLCanvasElement, read: () => Tension) {
  const c = canvas.getContext('2d')
  if (!c) return
  const left = globe(1, sea),
    right = globe(8, plasma)
  const quiet = matchMedia('(prefers-reduced-motion: reduce)')
  let w = 0,
    h = 0,
    frame = 0,
    then = -100
  const size = () => {
    const rect = canvas.getBoundingClientRect()
    const scale = Math.min(2, window.devicePixelRatio || 1)
    w = rect.width
    h = rect.height
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    c.setTransform(scale, 0, 0, scale, 0, 0)
    then = -100
  }
  const fit = new ResizeObserver(size)
  fit.observe(canvas)
  size()
  let last = ''
  const draw = (at: number) => {
    frame = requestAnimationFrame(draw)
    if (!w || !h || document.hidden || at - then < 40) return
    const state = read()
    const still = quiet.matches || !!canvas.closest('.quiet-motion')
    const key = still ? JSON.stringify(state) : ''
    if (still && key === last && then >= 0) return
    last = key
    then = at
    const t = still ? 0 : at * 0.001
    const { layer, held, risk, hp, escort, away, pull } = state
    const impulse = still || !state.impulse ? 1 : Math.min(1, Math.max(0, (at - state.impulse) / 820))
    const color = held ? alarm : plasma
    c.clearRect(0, 0, w, h)
    const r = Math.min(w * 0.195, h * 0.403)
    const homeX = 0.045 * w,
      farX = 0.962 * w
    const start = 0.245 * w,
      end = 0.73 * w
    const land = laneY('Land') * h
    c.globalCompositeOperation = 'source-over'
    for (const [x, b, img] of [
      [homeX, 1, left],
      [farX, -1, right],
    ] as const) {
      const y = h * (b === 1 ? 0.54 : 0.47)
      const tint = b === 1 ? (risk ? alarm : sea) : color
      halo(c, x, y, r * 1.86, tint, 0.23)
      c.save()
      c.translate(x, y)
      c.rotate(b * t * 0.025)
      c.globalAlpha = b === 1 ? 0.94 : 0.66
      const d = r * 1.325
      c.drawImage(img, -d, -d, 2 * d, 2 * d)
      c.restore()
      c.globalCompositeOperation = 'lighter'
      halo(c, x + b * r * 0.87, y + r * 0.18, r * 0.78, tint, risk && b === 1 ? 0.7 : 0.3)
      for (let i = 0; i < 5; i++) {
        c.beginPath()
        c.ellipse(x, y, r * (1.22 + i * 0.055), r * (0.21 + i * 0.075), b * -0.47, 0, tau)
        c.strokeStyle = rgba(tint, 0.16 + i * 0.013)
        c.lineWidth = 0.7
        c.stroke()
      }
    }
    const drift = away ? 1.5 : 1
    for (const [i, band] of layers.entries()) {
      const hit = layer === band,
        line = band === 'Land' || band === 'Water'
      const y = laneY(band) * h
      const tone = hit ? color : line ? plasma : sea
      const amp = Math.min(h * 0.09, w * 0.043) * (hit ? 1.12 : 0.8)
      const base = (u: number) =>
        land + (y - land) * (0.5 - 0.5 * cos(Math.PI * u)) + (i - 1.5) * sin(Math.PI * 2 * u) * h * 0.026
      for (let j = 0; j < 26; j++) {
        const a = (j - 12.5) / 12.5
        c.beginPath()
        for (let k = 0; k <= 54; k++) {
          const u = k / 54
          const pulse = sin(Math.PI * u)
          const wave = sin(u * tau * (1.08 + i * 0.14) + a * 0.87 + t * 0.48 * drift + i * 0.63)
          const split = hit && held && u > 0.44 && u < 0.57
          const x = homeX + r * 0.72 + (end - homeX - r * 0.72) * u
          const dy = (wave * 0.77 + 0.32 * cos(a * 3.4 + t * 0.39 + u * 9 + i) + a * 0.17) * a * amp * pulse
          const py = base(u) + dy + 4 * a + (split ? sin(a * 16 + i) * amp * 0.46 : 0)
          if (!k || (split && j % 5)) c.moveTo(x, py)
          else c.lineTo(x, py)
        }
        c.lineWidth = j % 7 ? 0.6 : 1.13
        c.strokeStyle = rgba(tone, (j % 7 ? 1 : 1.76) * (hit ? 0.25 : line ? 0.137 : 0.069))
        c.stroke()
      }
      for (let j = 0; j < (hit ? 53 : 28); j++) {
        let u = (0.618 * j + t * 0.11 * drift) % 1
        if (hit && held && u > 0.45 && u < 0.56) continue
        const x = homeX + r * 0.72 + (end - homeX - r * 0.72) * u
        const py = base(u) + amp * 0.48 * sin(80 * j + u * 8) * sin(Math.PI * u)
        c.fillStyle = rgba(tone, hit ? 0.87 : 0.52)
        c.fillRect(x, py, j % 5 ? 1 : 2, 1)
      }
      halo(c, end, y, hit ? 45 : 14, tone, hit ? 0.69 : 0.22)
    }
    const targetY = laneY(layer) * h
    if (escort || hp) {
      c.save()
      c.translate(end, targetY)
      for (let i = 0; i < (escort ? 3 : 1); i++) {
        c.beginPath()
        c.ellipse(0, 0, 17 + i * 7, 26 + i * 7, 0.22, 0, tau)
        c.strokeStyle = rgba(escort ? alarm : plasma, 0.68 - 0.12 * i)
        c.lineWidth = 1.2 + i * 0.35
        c.stroke()
      }
      c.restore()
    }
    if (pull) {
      c.beginPath()
      c.moveTo(start, land)
      c.quadraticCurveTo((start + pull.x * w) * 0.5, land, pull.x * w, pull.y * h)
      c.strokeStyle = rgba(color, 0.95)
      c.lineWidth = 1.5
      c.stroke()
      halo(c, pull.x * w, pull.y * h, 42, color, 0.95)
    } else if (impulse < 1) {
      const u = state.reject ? 0.48 * sin(Math.PI * impulse) : Math.min(1, impulse * 1.43)
      const x = start + (end - start) * u,
        y = land + (targetY - land) * u * u
      halo(c, x, y, 46, color, 1 - impulse * 0.6)
      halo(c, x, y, 13, '255,248,217', 1)
      c.fillStyle = 'white'
      c.fillRect(x - 3, y - 1, 6, 2)
    }
  }
  frame = requestAnimationFrame(draw)
  return () => {
    fit.disconnect()
    cancelAnimationFrame(frame)
  }
}
