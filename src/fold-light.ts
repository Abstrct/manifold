import { position, seat } from './nocturne-art'
import { tint, type Beat, type Nocturne } from './nocturne'
import { original, type Fold } from './nocturne-fold'

type XY = readonly [number, number]
const heart: XY = [540, 540]
const tau = Math.PI * 2
export function needle(t: number, plan: Fold, n: Nocturne) {
  const b: Beat = { kind: 'power', slot: -1, at: original(t, plan, n), state: 'rest' }
  return position(b, n)
}

// Draw only the changing light. The printed record underneath is the
// same one a listener can keep. Seat geometry matches Inhabit and sound.
export function illuminate(canvas: HTMLCanvasElement, n: Nocturne, plan: Fold, at: number, quiet: boolean) {
  const g = canvas.getContext('2d')
  if (!g) return
  const c = g
  c.clearRect(0, 0, 1080, 1080)
  c.globalCompositeOperation = 'lighter'
  function circle([x, y]: XY, radius: number, color: string, opacity: number, line = 0) {
    c.globalAlpha = Math.max(0, Math.min(1, opacity))
    c.beginPath()
    c.arc(x, y, radius, 0, tau)
    if (line) {
      c.strokeStyle = color
      c.lineWidth = line
      c.stroke()
    } else {
      c.fillStyle = color
      c.fill()
    }
  }
  function lamp([x, y]: XY, radius: number, color: string, opacity: number) {
    const light = c.createRadialGradient(x, y, 0, x, y, radius)
    light.addColorStop(0, color)
    light.addColorStop(0.34, color + '55')
    light.addColorStop(1, color + '00')
    c.fillStyle = light
    c.globalAlpha = opacity
    c.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
  }
  function thread(origin: XY, end: XY, progress: number, color: string, weight: number) {
    const [x, y] = origin,
      [u, v] = end
    const midX = (x + u + 540) / 3 - (v - y) * 0.17
    const midY = (y + v + 540) / 3 + (u - x) * 0.17
    const p = quiet ? 1 : Math.min(1, progress * 1.9)
    const a = x + (midX - x) * p,
      b = y + (midY - y) * p
    const hit: XY = [a * (1 - p) + p * (midX * (1 - p) + p * u), b * (1 - p) + p * (midY * (1 - p) + p * v)]
    c.globalAlpha = weight * 0.6
    c.lineWidth = 2
    c.strokeStyle = color
    c.beginPath()
    c.moveTo(x, y)
    c.quadraticCurveTo(a, b, ...hit)
    c.stroke()
    circle(origin, 12, color, weight, 2.4)
    circle(hit, 4.7, '#fff7ce', weight)
  }
  if (at >= plan.join) {
    const t = at - plan.join
    const heard = n.hands.filter((h) => h.state !== 'lost')
    const rise = quiet ? 1 : Math.min(1, t / 2.1)
    for (const [k, h] of heard.entries()) {
      const age = quiet ? 1 : t - (1.1 * k) / heard.length
      if (age < 0) continue
      const color = tint({ ...h, kind: 'chord', at: n.span })
      const side = seat(h.slot)
      thread(
        side,
        heart,
        age * 0.59,
        color,
        Math.min(0.8, 3 / Math.sqrt(heard.length)) * (quiet ? 0.7 : 0.55 + 0.28 * Math.cos(2.9 * age)),
      )
      lamp(side, 30, color, 0.7)
    }
    const color = heard.length ? '#a4ffe6' : '#b7c4ce'
    if (heard.length) lamp(heart, 190 * rise + 0.1, color, 0.75)
    circle(heart, 20 + rise * 40, color, 0.6, 2.4)
    circle(heart, 85 + rise * 54, color, 0.4, 1.4)
    return
  }
  for (const h of plan.strands) {
    if (at < h.from || at > h.to) continue
    const level = Math.min(0.57, (at - h.from) * 2, (h.to - at) * 3)
    const origin = seat(h.slot)
    const tip = needle(at, plan, n)
    thread(origin, tip, 1, '#72e3dc', level * 0.76)
    lamp(origin, 42, '#82ffe3', level)
  }
  const active = plan.events.filter((e) => e.at <= at && e.at > at - 1.05)
  const level = Math.min(1, 2.8 / Math.sqrt(active.length || 1))
  for (const { note, at: start } of active) {
    const u = (at - start) / 1.05
    const accent =
      note.kind === 'mine' || note.kind === 'refine' || note.kind === 'build' || note.kind === 'suspension'
    const power = level * (quiet ? 0.75 : Math.sqrt(1 - u))
    const point = position(note, n)
    const color = tint(note)
    if (note.slot >= 0) thread(point, seat(note.slot), u, color, power)
    circle(point, quiet ? 26 : 16 + u * (accent ? 94 : 37), color, power, accent ? 3 : 1.8)
    if (accent) lamp(point, 91, color, power)
  }
  const here = needle(at, plan, n)
  if (!quiet) {
    let p = here
    for (let i = 1; i <= 38; i++) {
      const q = needle(at - i * 0.015, plan, n)
      c.globalAlpha = (1 - i / 39) * 0.78
      c.lineWidth = 4.8 - i * 0.1
      c.strokeStyle = '#ffe4aa'
      c.beginPath()
      c.moveTo(...p)
      c.lineTo(...q)
      c.stroke()
      p = q
    }
  }
  lamp(here, 64, '#ffc78a', 0.93)
  circle(here, 7, '#fff9dc', 1)
  circle(here, 16, '#ffe0a3', 0.8, 2.3)
}
