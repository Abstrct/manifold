import { useLayoutEffect, useRef } from 'react'
import { point } from './sonify'
import type { Hand, Verb, HandState, Projection } from './reach-types'

const { PI, sin, cos } = Math
const tau = 2 * PI
const amber = '255,148,75',
  cream = '255,233,192',
  ice = '119,255,222',
  coral = '255,104,106'
const tint: Record<HandState, string> = {
  working: cream,
  ready: amber,
  waiting: amber,
  credited: ice,
  blocked: '202,164,128',
  power: coral,
  charge: '255,192,96',
  visitor: coral,
  lost: '129,158,174',
}
// Bend every root back from its fixed bearing. In canvas coordinates this
// winds clockwise from the core to the rim, with a different arc per verb.
const arc = { Extract: 1.57, Refine: 1.12, Protect: 0.29, Replicate: 2.12 }
type Ctx = CanvasRenderingContext2D
type XY = [number, number]
type Props = {
  hands: Hand[]
  verb: Verb
  phantom: boolean
  projection: Projection
  held: boolean
  quiet: boolean
  focus: number
  onProbe: (i: number) => void
  imagine: () => void
  blind: boolean
}
const rgba = (c: string, a: number) => 'rgba(' + c + ',' + a + ')'
// Use exactly the audio bearings, undoing the map's elliptical foreshortening.
function direction(slot: number) {
  const p = point(slot)
  return Math.atan2(p.y / (slot < 2 ? 265 : 228), p.x / 291)
}
const position = (slot: number, r: number) => ({
  left: 50 + (cos(direction(slot)) * r) / 12 + '%',
  top: 50 + (sin(direction(slot)) * r) / 12 + '%',
})
function dot(c: Ctx, x: number, y: number, r: number, color: string, a: number) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = rgba(color, a)
  c.fill()
}
function glow(c: Ctx, x: number, y: number, r: number, color: string, a: number) {
  const s = c.createRadialGradient(x, y, 0, x, y, r)
  s.addColorStop(0, rgba(color, a))
  s.addColorStop(0.24, rgba(color, a * 0.39))
  s.addColorStop(0.65, rgba(color, a * 0.065))
  s.addColorStop(1, rgba(color, 0))
  c.fillStyle = s
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
}
function stroke(c: Ctx, col: string, a: number, w: number) {
  c.strokeStyle = rgba(col, a)
  c.lineWidth = w
  c.stroke()
}
function circle(c: Ctx, x: number, y: number, r: number, col: string, a: number, w: number, dash: number[] = []) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.setLineDash(dash)
  stroke(c, col, a, w)
  c.setLineDash([])
}

// Cache the fine strands separately. No random walk or geometry allocation in the animation loop.
function anatomy(slots: number[], verb: Verb, next: number) {
  const face = document.createElement('canvas')
  face.width = face.height = 1200
  const c = face.getContext('2d')!
  let seed = 612
  function rnd() {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  c.translate(600, 600)
  c.globalCompositeOperation = 'lighter'
  glow(c, 8, 5, 580, '75,91,97', 0.24)
  glow(c, -68, 74, 520, '223,90,40', 0.13)
  for (let i = 0; i < 4300; i++) {
    const a = rnd() * tau,
      r = 76 + 524 * rnd(),
      k = rnd()
    dot(
      c,
      r * cos(a),
      r * sin(a),
      0.4 + k * 1.05,
      rnd() > 0.6 ? ice : amber,
      k * 0.58 * Math.min(1, (609 - r) / 125),
    )
  }
  for (const r of [112, 136, 457, 504, 539])
    circle(c, 0, 0, r, cream, 0.2, r === 539 ? 1.8 : 1, r === 539 ? [1, 12] : [0.8, 4])
  for (let i = 0; i < 256; i++) {
    const v = direction(0) + (i * tau) / 256,
      r = 511 + (i % 8 === 0 ? 18 : 6)
    c.beginPath()
    c.moveTo(511 * cos(v), 511 * sin(v))
    c.lineTo(r * cos(v), r * sin(v))
    stroke(c, ice, 0.32, i % 8 === 0 ? 2 : 1)
  }
  const curves = new Map<number, XY[]>()
  for (const i of [...slots, next]) {
    // Reflect the whole braid (including its ripples) about the horizontal
    // axis. Reflect the input as well so each fingertip stays over its sound.
    const v = -direction(i),
      ghost = i === next
    function path(t: number, offset = 0, skew = 0): XY {
      const b = sin(t * PI),
        a = v + arc[verb] * (1 - t) ** 1.35 + 0.16 * b * sin(4 * v + t * 5)
      const r = 92 + (ghost ? 438 : 388) * t + 34 * cos(a * 5 + 6 * t) * b
      const braid = offset * (8 + 82 * b) * (0.6 + 0.4 * cos(2 * v + 4 * t))
      const f = a + braid / (r + 5) + skew * 0.07 * b
      const z = r + b * (80 * cos(3 * a + offset * 2 + t * 10) + 31 * offset * sin(t * tau + v) + skew * 28)
      return [z * cos(f), -z * sin(f)]
    }
    curves.set(
      i,
      Array.from({ length: 129 }, (_, j) => path(j / 128)),
    )
    if (ghost) continue
    for (let j = 0; j < 32; j++) {
      const offset = (j / 31 - 0.5) * 2,
        rough = 1.9 * rnd(),
        skew = (rnd() - 0.5) * 0.54
      const color = rnd() > 0.91 ? '180,230,245' : rnd() > 0.7 ? cream : amber
      c.beginPath()
      for (let k = 0; k <= 100; k++) {
        const [x, y] = path(k / 100, offset, skew),
          jag = rough * sin(k * 0.37 + j * 0.9)
        c.lineTo(x + jag, y + jag * (rnd() - 0.5))
        if (rnd() < 0.04) {
          c.fillStyle = rgba(color, rnd() * 0.67)
          c.fillRect(x, y, 1.7, 1.7)
        }
      }
      stroke(c, color, 0.071 + 0.12 * rnd() ** 6, 0.72 + rnd() * 0.92)
    }
  }
  for (let n = 0; n < 18; n++) {
    c.beginPath()
    for (let k = 0; k <= 200; k++) {
      const a = (k * tau) / 200,
        r = 83 + 8 * sin(a * 4 + n * 0.08) + 3 * sin(7 * a + n * 0.29) + n * 0.62
      c.lineTo(cos(a) * r, sin(a) * r)
    }
    stroke(c, n % 3 ? amber : cream, 0.23, 1.75)
  }
  return { face, curves }
}
function render(c: Ctx, t: number, field: ReturnType<typeof anatomy>, p: Props, next: number, pull: number) {
  const { projection, phantom, focus } = p
  c.clearRect(-600, -600, 1200, 1200)
  c.drawImage(field.face, -600, -600)
  c.save()
  c.globalCompositeOperation = 'lighter'
  const pulse = (1 + sin(t / 430)) / 2
  for (let i = 0; i <= p.hands.length; i++) {
    const hand = p.hands[i],
      slot = hand?.slot ?? next,
      pts = field.curves.get(slot)!
    const { state, steps } = hand ?? {},
      ghost = !hand,
      active = focus === slot
    const drains = hand && phantom && projection.outcome === 'supply' && projection.affected.includes(hand.id)
    const ink = ghost ? ice : drains ? coral : tint[state]
    const broken = state === 'lost' || state === 'blocked' || drains
    const vibrating = state === 'working'
    const tension = ghost
      ? phantom
        ? 1
        : 0.08
      : broken
        ? 0.15
        : active || vibrating
          ? 1
          : steps == null
            ? 0.32
            : 1 / (1 + steps * 0.3)
    const [x, y] = pts[128]
    c.beginPath()
    for (let k = 0; k <= 128; k++) {
      const [x, y] = pts[k]
      const weight = sin((PI * k) / 128) * pull * tension
      const quiver = vibrating ? sin(k * 0.4 + t * 0.052) * 3 * weight : 0
      const z = 1 - weight * 0.18
      c.lineTo(x * z + quiver, y * z + quiver)
    }
    if ((ghost && !phantom) || broken) c.setLineDash([4, 12])
    stroke(
      c,
      ink,
      ghost && !phantom ? 0.42 : 0.18 + tension * 0.36 + pull * 0.18,
      ghost ? 2.8 : 1 + 1.6 * tension,
    )
    if (active || pull > 0 || (ghost && phantom)) stroke(c, ink, 0.055 * tension, 11)
    c.setLineDash([])
    if (!broken && (!ghost || phantom)) {
      const u = (t * (vibrating ? 0.00053 : 0.00012) + slot * 0.347) % 1
      const k = Math.floor(128 * u)
      const [xx, yy] = pts[k],
        z = 1 - sin((PI * k) / 128) * pull * tension * 0.18
      const a = (0.3 + 0.7 * tension) * sin(u * PI) ** 2
      if (a > 0.08) glow(c, xx * z, yy * z, 29, ink, 0.5 * a)
      dot(c, xx * z, yy * z, 3.6, cream, a)
    }
    glow(
      c,
      x,
      y,
      ghost ? 72 : active ? 64 : 39,
      ink,
      ghost && !phantom ? 0.17 : 0.27 + tension * (0.23 + pull * 0.35),
    )
    circle(c, x, y, ghost ? 19 : active ? 19 : 10, ink, 0.9, ghost ? 2.3 : 1.65, ghost || broken ? [5, 5] : [])
    if (!ghost && slot === 32 && !broken) circle(c, x, y, 23 + pulse * 3, ice, 0.88, 2.4)
    if (!ghost || phantom) {
      if (state === 'lost') {
        c.beginPath()
        c.moveTo(x - 5, y - 5)
        c.lineTo(x + 5, y + 5)
        c.moveTo(x + 5, y - 5)
        c.lineTo(x - 5, y + 5)
        stroke(c, ink, 1, 2)
      } else if (state === 'blocked' || state === 'waiting' || drains) {
        c.fillStyle = rgba(ink, 0.95)
        c.fillRect(x - 5, y - 1.6, 10, 3.2)
      } else dot(c, x, y, ghost ? 8 : 4.5, ink, 1)
      if (vibrating || state === 'visitor' || state === 'power' || state === 'charge' || state === 'credited')
        circle(c, x, y, 15 + pulse * 4, ink, 0.88, 2, state === 'credited' ? [1, 4] : [])
    }
  }
  glow(c, 0, 0, 166, amber, 0.26 + pull * 0.27)
  circle(c, 0, 0, 55 + pull * 11, amber, 0.57, 1.6)
  circle(c, 0, 0, 47 + pull * 9, cream, 0.73, 4, [1, 3.1])
  glow(c, 0, 0, 60 + pull * 19, amber, 0.56 + pulse * 0.28)
  // Carry the missing beat into the pupil in still and silent modes, too.
  if (p.held) {
    dot(c, -25, 0, 6, cream, 1)
    dot(c, -2, 0, 6, cream, 1)
    if (!phantom && p.hands.length === 33 && p.hands.some((h) => h.slot === 32 && h.state !== 'lost'))
      dot(c, 23, 0, 10, ice, 1)
    else if (!phantom) circle(c, 23, 0, 9, ice, 0.94, 2, [3, 4])
    else if (projection.outcome === 'body') dot(c, 23, 0, 10, ice, 1)
    else if (projection.outcome === 'turn') {
      dot(c, 19, -5, 5, ice, 1)
      dot(c, 28, 5, 5, ice, 1)
    } else if (projection.outcome === 'supply') {
      c.beginPath()
      c.moveTo(13, -10)
      c.lineTo(34, 12)
      stroke(c, coral, 1, 5)
    } else for (const y of [-10, 0, 10]) dot(c, 23, y, 3, ice, 1)
  } else dot(c, 0, 0, 6, cream, 1)
  c.restore()
}
export function Organ(p: Props) {
  const ref = useRef<HTMLCanvasElement>(null),
    latest = useRef(p)
  useLayoutEffect(() => {
    latest.current = p
  })
  const slots = p.hands.map((h) => h.slot)
  const next = Math.max(-1, ...slots) + 1
  const key = slots.join('/')
  const changes = p.quiet
    ? [
        p.held,
        p.phantom,
        p.focus,
        p.projection.outcome,
        p.projection.affected.join(','),
        ...p.hands.map((h) => h.state + '/' + h.steps),
      ].join('/')
    : ''
  const cache = useRef<ReturnType<typeof anatomy> | undefined>(undefined)
  useLayoutEffect(() => {
    cache.current = anatomy(slots, p.verb, next)
  }, [key, p.verb])
  useLayoutEffect(() => {
    const c = ref.current!.getContext('2d')!
    c.setTransform(1, 0, 0, 1, 600, 600)
    let frame = 0,
      last = -100,
      pull = 0
    const draw = (t: number) => {
      if (!p.quiet) frame = requestAnimationFrame(draw)
      if (document.hidden || t - last < 33) return
      last = t
      pull += ((latest.current.held ? 1 : 0) - pull) * (p.quiet ? 1 : 0.25)
      render(c, t, cache.current!, latest.current, next, pull)
    }
    const resume = () => {
      if (p.quiet && !document.hidden) draw(last + 100)
    }
    document.addEventListener('visibilitychange', resume)
    draw(0)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [key, p.verb, p.quiet, changes])
  return (
    <div className="rch-organ" data-held={p.held} data-phantom={p.phantom}>
      <canvas width="1200" height="1200" ref={ref} aria-hidden />
      {!p.blind &&
        p.hands.map((h) => (
          <button
            key={h.slot}
            style={position(h.slot, 480)}
            className="rch-tip"
            aria-pressed={p.focus === h.slot}
            aria-label={h.name + ' · ' + h.state}
            title={h.name + ' · ' + h.state}
            onClick={() => p.onProbe(h.slot)}
          />
        ))}
      <button
        className="rch-tip rch-next"
        style={position(next, 530)}
        aria-label="Feel the empty place"
        onClick={p.imagine}
      >
        <span>{String(p.hands.length + 1).padStart(2, '0')}</span>
      </button>
    </div>
  )
}
