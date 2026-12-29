// The only things a print keeps are its dye, shape and anonymous sensations.
// No identity, note, exact quantity, location or command leaves the room.
import { mottoes, motives, type Feeling, type Motive, type Purpose } from './will'
import { point, type Effect } from './sonify'

export const inks = ['ochre', 'celadon', 'opal', 'ember', 'iris'] as const
type Ink = (typeof inks)[number]
const dyes: Record<Ink, [string, string, string]> = {
  ochre: ['#ff9362', '#88f3ea', '#fbd296'],
  celadon: ['#6ab4fc', '#adfbcc', '#90fff2'],
  opal: ['#a5f6ff', '#efbfff', '#91c8f9'],
  ember: ['#ee5989', '#f39b64', '#ffcf84'],
  iris: ['#ce97ff', '#70ecf6', '#eed9ee'],
}
export const names = {
  ochre: 'The first warmth',
  celadon: 'A breath between hands',
  opal: 'The far side of the rim',
  ember: 'Heat under the skin',
  iris: 'What the dark kept',
}
const states = ['missing', 'visitor', 'strained', 'guarding', 'forming', 'working', 'awake', 'resting'] as const
export type Trace = {
  slot: number
  state: Feeling['status']
  draw: number
  cut: number
  heat: number
  ore: number
}
export type Print = {
  when: number
  drive: Motive
  purpose: Purpose
  ink: Ink
  folds: number
  tide: number
  traces: Trace[]
}
export type Tool = Pick<Print, 'ink' | 'folds' | 'tide'>
// Finite variations survive a round trip through local browser storage.
const unit = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v * 100))) : 0)
export function impression(
  hands: Feeling[],
  drive: Motive,
  purpose: Purpose,
  tool: Tool,
  when = Date.now(),
): Print {
  const traces = hands.slice(0, 1024).map(({ slot, status, body: p }) => ({
    slot,
    state: status,
    draw: unit(p ? (p.capacity > 0 ? p.load / p.capacity : p.load > 0 ? 1 : 0) : 0),
    cut: unit(p ? p.mine.progress / Math.max(1, p.mine.required) : 0),
    heat: unit(p ? p.refine.progress / Math.max(1, p.refine.required) : 0),
    ore: unit(p ? Math.log2(1 + p.ore) / 12 : 0),
  }))
  return { when, drive, purpose, ink: tool.ink, folds: tool.folds, tide: tool.tide, traces }
}
export function readPrints(value: unknown): Print[] {
  const valid = (v: unknown, m = 0, max = 100): v is number =>
    typeof v === 'number' && Number.isSafeInteger(v) && v >= m && v <= max
  if (!Array.isArray(value)) return []
  const images: Print[] = []
  const times = new Set<number>()
  for (const v of value.slice(0, 12)) {
    if (
      !v ||
      !valid(v.when, 1, 8.64e15) ||
      !mottoes.includes(v.purpose) ||
      !motives.includes(v.drive) ||
      !inks.includes(v.ink) ||
      !valid(v.folds, 2, 12) ||
      !valid(v.tide) ||
      !Array.isArray(v.traces) ||
      !v.traces.length ||
      v.traces.length > 1024 ||
      times.has(v.when)
    )
      continue
    const entries = new Set<number>()
    const traces: Trace[] = []
    for (const t of v.traces) {
      if (
        !t ||
        !valid(t.slot, 0, 65535) ||
        entries.has(t.slot) ||
        !states.includes(t.state) ||
        ![t.draw, t.cut, t.heat, t.ore].every((n) => valid(n))
      )
        break
      entries.add(t.slot)
      traces.push({ slot: t.slot, state: t.state, draw: t.draw, cut: t.cut, heat: t.heat, ore: t.ore })
    }
    if (traces.length !== v.traces.length || traces.every((t) => t.state === 'missing')) continue
    times.add(v.when)
    images.push({
      when: v.when,
      drive: v.drive,
      purpose: v.purpose,
      ink: v.ink,
      folds: v.folds,
      tide: v.tide,
      traces,
    })
  }
  return images
}
export const surfaceSound: Record<Trace['state'], Effect> = {
  missing: 'lost',
  visitor: 'visitor',
  strained: 'power',
  guarding: 'steady',
  forming: 'work',
  working: 'work',
  awake: 'ready',
  resting: 'bearing',
}
const { sin, cos, PI, pow } = Math
const tau = PI * 2
const angle = (slot: number) => {
  const { x, y } = point(slot)
  return Math.atan2(y, x)
}
const handSize = (v: Trace) => 0.24 * v.draw + 0.25 * v.cut + 0.37 * v.heat + 0.14 * v.ore
export function printOn(ctx: CanvasRenderingContext2D, p: Print) {
  const { traces, folds, tide, purpose, drive, ink } = p
  const [warm, cool, light] = dyes[ink]
  let seed = 7823 + folds + tide
  for (const h of traces)
    seed = (seed * 31 + Math.floor(handSize(h) * 50) + states.indexOf(h.state) + h.slot * 97) >>> 0
  const rnd = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const S = ctx.canvas.width / 1000
  ctx.save()
  ctx.setTransform(S, 0, 0, S, 500 * S, 500 * S)
  const arc = (x: number, y: number, r: number, c: string, alpha: number, edge = 0) => {
    ctx.globalAlpha = alpha
    ctx.beginPath()
    ctx.arc(x, y, r, 0, tau)
    if (edge) {
      ctx.strokeStyle = c
      ctx.lineWidth = edge
      ctx.stroke()
    } else {
      ctx.fillStyle = c
      ctx.fill()
    }
  }
  const haze = (x: number, y: number, r: number, color: string, opacity: number) => {
    ctx.globalAlpha = opacity
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color)
    g.addColorStop(0.19, color + '75')
    g.addColorStop(1, color + '00')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  ctx.fillStyle = '#02070f'
  ctx.fillRect(-500, -500, 1000, 1000)
  ctx.globalCompositeOperation = 'lighter'
  haze(-58, -105, 468, cool, 0.1)
  haze(46, 127, 430, warm, 0.075)
  for (let i = 0; i < 4700; i++) {
    const q = tau * rnd(),
      r = 66 + rnd() * 420
    arc(r * cos(q), r * sin(q), 0.16 + 0.92 * pow(rnd(), 4), i % 2 ? cool : warm, rnd() * 0.33)
  }
  const a = tide / 100,
    phase = motives.indexOf(drive) * 0.31
  const breath = traces.filter((t) => t.state !== 'missing')
  const load = breath.reduce((sum, t) => sum + handSize(t), 0) / Math.max(1, breath.length) / 100
  const shift = phase + mottoes.indexOf(purpose) * 0.43 + load * 4
  // Each circular contour is the rim of an undulating membrane. Sweep a stack
  // of rims through a helical angle to give the folds depth and self-shadow.
  const lines = 200
  const n = 240 + folds * 40
  for (let i = 0; i < lines; i++) {
    const z = i / (lines - 1),
      theta = shift + z * (0.73 + 1.46 * a),
      core = 57 + 215 * z
    const span = (42 + 64 * z) * (0.25 + sin(z * PI) * 0.52 + load * 0.22)
    const X = cos(z * 4 + phase) * 48 * sin(PI * z)
    const Y = sin(z * 5 + shift) * 49 * sin(PI * z)
    const paint = ctx.createLinearGradient(-220, -150, 250, 202)
    paint.addColorStop(0, cool)
    paint.addColorStop(0.3, z < 0.49 ? light : cool)
    paint.addColorStop(0.68, warm)
    paint.addColorStop(1, light)
    ctx.strokeStyle = paint
    ctx.lineWidth = i % 24 === 0 ? 1.8 : 0.74
    ctx.globalAlpha = (0.095 + 0.14 * pow(0.5 + 0.5 * cos(z * 23), 2)) * (i % 24 === 0 ? 1.7 : 1)
    ctx.beginPath()
    for (let j = 0; j <= n; j++) {
      const u = (tau * j) / n
      const ripple =
        sin(folds * u + 1.5 * z) +
        0.37 * sin((folds + 2) * u + 4 * z + shift) +
        0.13 * cos((2 * folds + 1) * u - 7 * z)
      const q = u + theta + 0.1 * sin(folds * u + shift)
      const r = core + span * ripple * (0.49 + 0.51 * z)
      const x = X + r * cos(q),
        y = Y + r * sin(q)
      if (!j) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
    ctx.stroke()
  }
  for (const edge of [403, 433, 448]) arc(0, 0, edge, cool, 0.21, 0.66)
  for (let i = 0; i < 360; i++) {
    const q = (i * tau) / 360
    const h = i % 10 ? 2 : 8
    ctx.beginPath()
    ctx.moveTo(444 * cos(q), 444 * sin(q))
    ctx.lineTo((444 - h) * cos(q), (444 - h) * sin(q))
    ctx.lineWidth = i % 10 ? 0.61 : 1.5
    ctx.strokeStyle = cool
    ctx.globalAlpha = i % 10 ? 0.3 : 0.48
    ctx.stroke()
  }
  const repeats = Math.max(1, Math.min(30, Math.round(220 / Math.max(1, traces.length))))
  for (const h of traces) {
    const q = angle(h.slot),
      energy = handSize(h) / 100
    const color =
      h.state === 'visitor' || h.state === 'strained'
        ? '#ff837e'
        : h.state === 'working' || h.state === 'forming'
          ? light
          : h.heat > h.cut
            ? warm
            : cool
    const x = 420 * cos(q),
      y = 420 * sin(q)
    if (h.state === 'missing') {
      arc(x, y, 5, '#b2c6e2', 0.5, 1)
      continue
    }
    for (let i = 0; i < repeats; i++) {
      const v = (i + 0.5) / repeats
      ctx.beginPath()
      const curl = 0.4 + 1.3 * a + 0.5 * energy
      for (let j = 0; j <= 100; j++) {
        const u = j / 100
        const alpha = q - (1 - u) * curl - 1.27 * (1 - v) * sin(u * PI) + 0.06 * sin(3 * u * PI + v) * sin(PI * u)
        const r = 46 + 374 * u + sin((4 * u + shift + v) * 2.6) * 28 * sin(PI * u)
        if (!j) ctx.moveTo(r * cos(alpha), r * sin(alpha))
        else ctx.lineTo(r * cos(alpha), r * sin(alpha))
      }
      ctx.lineWidth = v > 0.94 ? 1.14 : 0.7
      ctx.strokeStyle = color
      ctx.globalAlpha = 0.079 + 0.21 * v * v * (0.5 + energy)
      ctx.stroke()
    }
    if (traces.length < 144) haze(x, y, 18 + 42 * energy, color, 0.38)
    arc(x, y, traces.length > 130 ? 1.6 : 3.1 + energy * 3, color, 1)
    if (traces.length < 95) arc(x, y, 9, color, 0.49, 1)
  }
  // One absence is always visible just beyond the line of living hands.
  const future = angle(Math.max(-1, ...traces.map((h) => h.slot)) + 1)
  ctx.setLineDash([2, 4])
  arc(472 * cos(future), 472 * sin(future), 11, warm, 0.89, 1.9)
  ctx.setLineDash([])
  for (let i = 0; i < 2000; i++) {
    const r = 42 + 350 * rnd(),
      q = tau * rnd()
    arc(r * cos(q), r * sin(q), 0.36 + 1.1 * rnd() ** 6, i % 3 ? light : cool, 0.09 + 0.51 * rnd())
  }
  haze(0, 0, 83, light, 0.48)
  arc(0, 0, 6, light, 1)
  arc(0, 0, 27, light, 0.51, 1.2)
  ctx.restore()
}
