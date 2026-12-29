import { useEffect, useRef, type CSSProperties } from 'react'
import { point } from './sonify'
import { mainDrive, motives, tones, type Feeling, type Motive, type Weights } from './will'

const tau = Math.PI * 2
const polar = (a: number, d: number) => [Math.cos(a) * d, Math.sin(a) * d] as const
const direction = (i: number) => (i * tau) / 6 - Math.PI / 2
const ink = (hex: string, opacity: number) =>
  hex +
  Math.round(Math.min(1, Math.max(0, opacity)) * 255)
    .toString(16)
    .padStart(2, '0')
type Pen = CanvasRenderingContext2D
function flare(p: Pen, x: number, y: number, r: number, color: string, power: number) {
  const light = p.createRadialGradient(x, y, 0, x, y, r)
  light.addColorStop(0, ink(color, power))
  light.addColorStop(0.24, ink(color, power * 0.4))
  light.addColorStop(0.59, ink(color, power * 0.085))
  light.addColorStop(1, ink(color, 0))
  p.fillStyle = light
  p.fillRect(x - r, y - r, r * 2, r * 2)
}
function dot(p: Pen, x: number, y: number, r: number, color: string) {
  p.fillStyle = color
  p.beginPath()
  p.arc(x, y, r, 0, tau)
  p.fill()
}
function arc(p: Pen, x: number, y: number, r: number, color: string, width = 1, from = 0, end = tau) {
  p.beginPath()
  p.arc(x, y, r, from, end)
  p.strokeStyle = color
  p.lineWidth = width
  p.stroke()
}
function thread(
  p: Pen,
  color: string,
  width: number,
  coords: (t: number) => readonly [number, number],
  steps = 80,
) {
  p.beginPath()
  for (let i = 0; i <= steps; i++) {
    const [x, y] = coords(i / steps)
    if (!i) p.moveTo(x, y)
    else p.lineTo(x, y)
  }
  p.strokeStyle = color
  p.lineWidth = width
  p.stroke()
}
function rng(n: number) {
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
}
// Shared winding with Reach. Strands travel from the heart clockwise, never
// changing handedness when a weight crosses zero or motion is reduced.
function vein(i: number, t: number, s: number, power: number) {
  const turn = direction(i)
  const curl = Math.pow(1 - t, 1.62)
  const swell = Math.sin(Math.PI * t)
  const size = 0.59 + 0.68 * power
  const fold = Math.sin(t * 6.7 - i * 0.64 + s * 1.65)
  const width = (0.42 + swell * 0.38) * size
  const angle = turn - 1.53 * curl + swell * (s * width + fold * 0.093) + Math.sin(t * 8.3) * 0.018
  const radius = 47 + (288 + power * 56) * t + swell * (16 * s + 0.8 * s * fold * 29 + 11 * fold)
  return polar(angle, radius)
}
// Fine stationary capillaries are drawn once per change. The overlay only
// moves a few dozen cells and the breathing light, even with 128 bearings.
function etch(p: Pen, w: Weights) {
  const r = rng(180329)
  const dominant = mainDrive(w)
  p.globalCompositeOperation = 'lighter'
  for (let j = 0; j < 1900; j++) {
    const [x, y] = polar(r() * tau, Math.sqrt(r()) * 510)
    const c = tones[motives[j % 6]]
    dot(p, x, y, r() ** 3 * 1.15 + 0.26, ink(c, 0.03 + r() * 0.38))
  }
  for (let j = 0; j < 360; j++) {
    const angle = (j * tau) / 360
    const [x, y] = polar(angle, 405)
    const [xx, yy] = polar(angle, j % 15 === 0 ? 416 : j % 5 === 0 ? 411 : 408)
    p.beginPath()
    p.moveTo(x, y)
    p.lineTo(xx, yy)
    p.strokeStyle = j % 15 === 0 ? '#b4e0ff75' : '#c9eaff37'
    p.lineWidth = j % 5 === 0 ? 1.25 : 0.8
    p.stroke()
  }
  for (let i = 0; i < 6; i++) {
    const k = motives[i],
      c = tones[k],
      power = w[k] / 100,
      active = k === dominant
    const amplitude = (active ? 1.12 : 0.81) * (0.52 + power * 0.48)
    const end = vein(i, 1, 0, power)
    const mid = vein(i, 0.68, 0, power)
    flare(p, ...mid, 172, c, 0.1 * amplitude)
    flare(p, ...end, 75, c, 0.25 * amplitude)
    thread(
      p,
      ink(c, 0.3 * amplitude),
      1.2,
      (t) => polar(direction(i), 335 + power * 56 + t * (66 - power * 56)),
      2,
    )
    const count = 161
    for (let j = 0; j <= count; j++) {
      const s = (2 * j) / count - 1
      const bit = r() ** 2
      const edge = j === 0 || j === count
      const color = ink(c, amplitude * (edge ? 0.89 : 0.052 + 0.076 * bit + 0.028 * Math.cos(s * 18)))
      const from = r() * 0.16,
        to = 0.85 + r() * 0.15
      thread(p, color, edge ? 1.45 : 0.65 + 0.65 * bit, (t) =>
        vein(i, edge ? t : from + (to - from) * t, s, power),
      )
      for (let l = 0; l < 8; l++) {
        const t = (r() + r()) / 2
        const [x, y] = vein(i, t, s + (r() - 0.5) * 0.25, power)
        const br = r() ** 5
        dot(p, x, y, 0.36 + br * 1.9, ink(c, (0.2 + br * 0.62) * amplitude))
        if (br > 0.92) flare(p, x, y, 9, c, 0.42 * amplitude)
      }
    }
    // Transverse cilia tell the difference between an open and a resting lobe.
    for (let j = 0; j < 36; j++) {
      const t = 0.2 + j / 50
      const s = j % 2 ? 1 : -1
      thread(
        p,
        ink(c, amplitude * (0.075 + (j % 3 === 0 ? 0.19 : 0))),
        0.8,
        (u) => vein(i, t - (0.14 - u * 0.14) * s, (u * 1.1 - 0.1) * s, power),
        24,
      )
      const h = vein(i, t, s, power)
      dot(p, ...h, 1.6, ink(c, amplitude * 0.9))
    }
    thread(p, ink(c, 0.78 * amplitude), 1.3, (t) => vein(i, t, 0.04, power))
    dot(p, ...end, 2.5, ink(c, active ? 0.92 : 0.61))
    arc(p, ...end, 7, ink(c, active ? 0.75 : 0.34))
    if (active) arc(p, ...end, 13, ink(c, 0.26))
  }
  const c = tones[dominant]
  flare(p, 0, 0, 176, c, 0.19)
  for (let j = 0; j < 59; j++) {
    const phase = (j / 59) * tau
    thread(
      p,
      ink(c, 0.13),
      0.92,
      (t) =>
        polar(
          t * tau,
          87 +
            9 * Math.sin(t * tau * 3 + phase) +
            9 * Math.cos(t * tau * 5 - phase) +
            5 * Math.sin(t * tau * 2 + phase),
        ),
      130,
    )
  }
}
function circulate(p: Pen, w: Weights, hands: Feeling[], sec: number, calling: boolean) {
  const c = tones[mainDrive(w)]
  const breath = (1 - Math.cos((sec * tau) / (calling ? 3.84 : 6))) / 2
  p.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 6; i++) {
    const k = motives[i],
      power = w[k] / 100
    const color = tones[k]
    const n = 2 + Math.round(power * 6)
    for (let j = 0; j < n; j++) {
      const t = (0.24 + sec * (0.065 + 0.037 * power) * (1 + 0.2 * Math.sin(j)) + (i * 0.457 + j * 0.74)) % 1
      const s = 0.88 * Math.sin(i * 0.7 + j * 2.39)
      const [x, y] = vein(i, t, s, power)
      const opacity = Math.sin(t * Math.PI) * (0.32 + power * 0.62)
      thread(p, ink(color, opacity * 0.7), 1.28, (u) => vein(i, Math.max(0, t - 0.051 * (1 - u)), s, power), 8)
      flare(p, x, y, 15, color, opacity * 0.72)
      dot(p, x, y, 1.5 + power * 0.58, ink('#fcffff', opacity))
    }
  }
  p.globalCompositeOperation = 'source-over'
  dot(p, 0, 0, 69, '#040c16')
  arc(p, 0, 0, 68, ink(c, 0.35 + 0.3 * breath))
  arc(p, 0, 0, 128, '#c4f9ef33', 0.8)
  p.globalCompositeOperation = 'lighter'
  flare(p, 0, 0, 100, c, 0.09 + 0.12 * breath)
  arc(p, 0, 0, 72 + breath * 2, c, 1.75, sec * 0.32, sec * 0.32 + 0.27)
  if (calling) arc(p, 0, 0, 72 + breath * 56, ink(c, (1 - breath) * 0.5), 1)
  const mark = (slot: number, d: number) => {
    const b = point(slot)
    return polar(Math.atan2(b.y, b.x), d)
  }
  for (const h of hands) {
    const [x, y] = mark(h.slot, 128)
    const tint =
      h.status === 'visitor' || h.status === 'strained' ? '#ff8669' : !h.body ? '#8991ae' : h.task ? '#fff5c9' : c
    const beat = 1 + Math.sin(h.slot * 0.72 + sec * (h.task ? 5 : 1.8)) * 0.22
    if (h.body) {
      flare(p, x, y, h.task ? 23 : 12, tint, beat * (h.task ? 0.72 : 0.44))
      dot(p, x, y, beat * (hands.length > 80 ? 1.7 : 3.7), tint)
    } else arc(p, x, y, 2.4, tint)
    if (h.task) arc(p, x, y, 7.7 * beat, ink(tint, 0.77))
  }
  const [x, y] = mark(1 + Math.max(-1, ...hands.map((h) => h.slot)), 148)
  p.setLineDash([3, 4])
  arc(p, x, y, 8 + breath * 3, ink('#f9d4ae', 0.52 + 0.37 * breath), 2)
  p.setLineDash([])
  p.globalCompositeOperation = 'source-over'
}

export function DesireOrgan({
  weights,
  hands,
  quiet,
  calling,
  choose,
  listen,
}: {
  weights: Weights
  hands: Feeling[]
  quiet: boolean
  calling: boolean
  choose: (k: Motive) => void
  listen: () => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const latest = useRef({ hands, calling })
  latest.current = { hands, calling }
  const drive = mainDrive(weights)
  const signature = quiet ? hands.map((h) => h.slot + h.status).join('/') + calling : ''
  const shape = motives.map((k) => weights[k]).join('/')
  useEffect(() => {
    const canvas = ref.current!
    const p = canvas.getContext('2d')
    if (!p) return
    const plate = document.createElement('canvas')
    let frame = 0,
      last = -Infinity,
      visible = true
    function paint(ms: number) {
      if (!visible || document.hidden || !plate.width || !p) return
      if (ms - last >= 32) {
        last = ms
        p.setTransform(1, 0, 0, 1, 0, 0)
        p.clearRect(0, 0, canvas.width, canvas.height)
        p.drawImage(plate, 0, 0)
        const f = canvas.width / 1000
        p.setTransform(f, 0, 0, f, canvas.width / 2, canvas.width / 2)
        circulate(p, weights, latest.current.hands, quiet ? 1 : ms / 1000, latest.current.calling)
      }
      if (!quiet) frame = requestAnimationFrame(paint)
    }
    function resume() {
      cancelAnimationFrame(frame)
      last = -Infinity
      paint(performance.now())
    }
    function resize() {
      const size = Math.max(1, Math.min(1800, Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio))))
      canvas.width = canvas.height = plate.width = plate.height = size
      const bg = plate.getContext('2d')!
      bg.setTransform(size / 1000, 0, 0, size / 1000, size / 2, size / 2)
      etch(bg, weights)
      resume()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      resume()
    })
    io.observe(canvas)
    document.addEventListener('visibilitychange', resume)
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
      io.disconnect()
      document.removeEventListener('visibilitychange', resume)
    }
  }, [shape, quiet, signature])
  return (
    <div className="be-organ" role="group" aria-label="My six desires">
      <canvas ref={ref} aria-hidden="true" />
      {motives.map((k, i) => {
        const [x, y] = polar(direction(i), 44.6)
        return (
          <button
            type="button"
            aria-label={'Favor ' + k}
            key={k}
            onClick={() => choose(k)}
            className="be-petal"
            aria-pressed={drive === k}
            style={{ left: 50 + x + '%', top: 50 + y + '%', '--tone': tones[k] } as CSSProperties}
          >
            <span>{k}</span>
            <small>{weights[k]}</small>
          </button>
        )
      })}
      <button
        className="be-pulse"
        aria-label={calling ? 'Release my hands' : 'Feel all hands'}
        aria-pressed={calling}
        onClick={listen}
      >
        <b>{hands.length || '·'}</b>
        <span>{calling ? 'Release' : 'Feel'}</span>
      </button>
    </div>
  )
}
