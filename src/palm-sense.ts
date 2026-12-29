import type { InsideScene, InsideMark } from './inside'
import type { DreamVoice } from './dream-sound'

export type Finger = { id: number; x: number; y: number }
export type Palm = ReturnType<typeof gatherHands>
type Place = InsideScene['next']
type Material = DreamVoice['state'] | 'absence'
export function material(m: InsideMark): Material {
  if (m.state === 'lost') return 'lost'
  if (m.state === 'visitor') return 'visitor'
  if (m.state === 'power') return 'blocked'
  if (m.scar > 0 || m.state === 'hurt') return 'impact'
  if (m.work === 'mine' || m.work === 'refine' || m.work === 'build') return m.work
  if (m.state === 'forming') return 'build'
  if (m.state === 'away' || m.work === 'raid') return 'ready'
  return m.rig || m.work || m.state === 'ready' ? 'ready' : 'rest'
}
const between = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
const clip = (x: number) => Math.max(0, Math.min(1, x))

// Convert the projected ellipse to a circle before measuring angle. The
// first fifth is whole, the outer tenth resolves a single bearing. Each
// place belongs to the closest finger that reaches it, even on overlap.
export function gatherHands(s: InsideScene, input: Finger[]) {
  const axes = [...s.hands, s.next]
  function axis(x: boolean) {
    for (const p of axes) {
      const c = x ? Math.cos(p.angle) : Math.sin(p.angle)
      if (Math.abs(c) > 0.12) {
        const r = Math.abs((x ? p.x - s.cx : p.y - s.cy) / c)
        if (r > 0) return r
      }
    }
    return Math.max(1, s.radius)
  }
  const rx = axis(true),
    ry = axis(false)
  const fingers = input.slice(0, 10).map((q) => {
    const x = (q.x - s.cx) / rx,
      y = (q.y - s.cy) / ry
    const angle = Math.atan2(y, x)
    const d = Math.min(1, Math.hypot(x, y))
    const span = clip((0.9 - d) / 0.7) ** 1.45 * Math.PI
    const nearest = axes.reduce((best, p) => (between(p.angle, angle) < between(best.angle, angle) ? p : best))
    return {
      id: q.id,
      x: s.cx + d * Math.cos(angle) * rx,
      y: s.cy + d * Math.sin(angle) * ry,
      angle,
      span,
      nearest,
      d,
    }
  })
  const caught: {
    mark: Place
    state: Material
    finger: (typeof fingers)[number]
    weight: number
    strain: number
  }[] = []
  for (const m of axes) {
    let best = Infinity,
      chosen
    for (const f of fingers) {
      const offset = between(m.angle, f.angle)
      if (f.nearest !== m && (offset > f.span || f.span === 0)) continue
      const score = offset / Math.PI + 0.42 * (1 - f.d)
      if (score < best) {
        best = score
        chosen = f
      }
    }
    if (chosen) {
      const hand = 'state' in m ? (m as InsideMark) : undefined
      const weight =
        chosen.d < 0.2 || chosen.nearest === m
          ? 1
          : 1 - 0.58 * clip(between(chosen.angle, m.angle) / Math.max(0.001, chosen.span))
      caught.push({
        mark: m,
        state: hand ? material(hand) : 'absence',
        finger: chosen,
        weight,
        strain: clip(hand?.strain ?? 0),
      })
    }
  }
  const present = caught.filter((p) => p.state !== 'absence' && p.state !== 'lost')
  const lost = caught.filter((p) => p.state === 'lost').length
  const hollow = caught.some((p) => p.state === 'absence')
  return { fingers, caught, present, lost, hollow, rx, ry }
}

export function byKey(s: InsideScene, direction: number, slot?: number): Finger {
  const rim = [...s.hands, s.next].sort((a, b) => a.angle - b.angle)
  const index = rim.findIndex((h) => h.slot === slot)
  const next = index < 0 ? s.next : rim[(index + direction + rim.length) % rim.length]
  return { id: -1, x: next.x, y: next.y }
}
