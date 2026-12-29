import { colors, type Cluster, type Condition, type Voice } from './vast-field'

type Point = { x: number; y: number }
type Nerve = Point & { p: Point; q: Point; end: Root; voice: Voice; group: Cluster; active: boolean }
export type Root = Point & { group: Cluster; active: boolean }
type Canvas = CanvasRenderingContext2D
export type Lens = { group?: string; slot?: number; held?: readonly number[] }
export type Target = { x: number; y: number; slot?: number; group: string; label: string }
export type Reef = { width: number; height: number; roots: Root[]; nerves: Nerve[] }
const turn = Math.PI * 2
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

function series(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
function crest(x: number, depth: number) {
  return (
    0.4 -
    0.165 * Math.cos((Math.abs(x) - 0.58) * 5) +
    0.046 * Math.sin(x * 7) -
    0.033 * x +
    depth * (0.09 + 0.03 * Math.cos(9 * x)) +
    0.027 * Math.sin(14 * x + depth * 2)
  )
}
function depthLimit(y: number) {
  if (y < 0.14) return 0.14 - 0.072 * Math.tanh((0.14 - y) / 0.072)
  if (y > 0.56) return 0.56 + 0.075 * Math.tanh((y - 0.56) / 0.075)
  return y
}
// The horizontal coordinate is always a monotonic projection of the
// hand's real stereo bearing. Extra hands spread into depth, never swap sides.
export function layOut(groups: Cluster[], lens: Lens, width: number, height: number): Reef {
  const lanes = groups
    .map((group) => ({ group, pan: group.voices.reduce((n, v) => n + v.pan, 0) / group.voices.length }))
    .sort((a, b) => a.pan - b.pan)
  const roots: Root[] = [],
    nerveList: Nerve[] = []
  for (let i = 0; i < lanes.length; i++) {
    const { group, pan } = lanes[i]
    const s = lanes.length > 1 ? (2 * i) / (lanes.length - 1) - 1 : 0
    const root: Root = {
      x: width * (0.5 + 0.29 * s + 0.065 * pan),
      y: height * (0.76 - 0.1 * Math.abs(s) + 0.035 * Math.sin(s * 8.2 + 0.8)),
      group,
      active: true,
    }
    roots.push(root)
    for (const voice of group.voices) {
      const rnd = series((voice.slot + 1) * 26339)
      const x = 0.63 * voice.pan + (0.37 * Math.asin(clamp(voice.pan, -1, 1))) / (Math.PI * 0.5)
      // Depth belongs to the hand. A new arrival must not move its siblings.
      const scatter = clamp((voice.slot + 1) / 128, 0.26, 1)
      const z = clamp(0.88 * voice.depth + scatter * (rnd() - 0.5) * 1.55, -1.65, 1.65)
      const tip = {
        x: width * (0.5 + 0.444 * x),
        y: height * depthLimit(crest(x, z) + scatter * (rnd() - 0.5) * 0.12),
      }
      const curl = 0.053 * Math.cos(x * 8 + z) + 0.045 * (rnd() - 0.5)
      nerveList.push({
        ...tip,
        group,
        voice,
        active: true,
        p: { x: tip.x + width * curl, y: tip.y + height * (0.13 + (rnd() - 0.5) * 0.08) },
        q: { x: root.x + (tip.x - root.x) * 0.29 - width * curl, y: root.y - height * (0.1 + 0.19 * rnd()) },
        end: root,
      })
    }
  }
  const reef = { width, height, roots, nerves: nerveList }
  if (lens.group || lens.slot !== undefined || lens.held) refocus(reef, lens)
  return reef
}

export function refocus(reef: Reef, lens: Lens) {
  const held = lens.held && new Set(lens.held)
  for (const r of reef.roots) r.active = false
  for (const n of reef.nerves) {
    n.active =
      lens.slot !== undefined
        ? n.voice.slot === lens.slot
        : held
          ? held.has(n.voice.slot)
          : !lens.group || n.group.id === lens.group
    if (n.active) n.end.active = true
  }
}

export function nearest(scene: Reef, x: number, y: number, radius: number): Target | undefined {
  let best = radius * radius
  let target: Target | undefined
  for (const n of scene.nerves) {
    const d = (x - n.x) ** 2 + (y - n.y) ** 2
    if (d >= best) continue
    best = d
    target = { x: n.x, y: n.y, slot: n.voice.slot, group: n.group.id, label: n.voice.name }
  }
  for (const r of scene.roots) {
    const d = (x - r.x) ** 2 + (y - r.y) ** 2
    if (d >= best || d > 24 * 24) continue
    best = d
    target = { x: r.x, y: r.y, group: r.group.id, label: r.group.name }
  }
  return target
}
function glow(c: Canvas, x: number, y: number, w: number, h: number, color: string, intensity: number) {
  c.save()
  c.translate(x, y)
  c.scale(w, h)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(0.25, color + '7a')
  g.addColorStop(1, color + '00')
  c.globalAlpha = intensity
  c.fillStyle = g
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}
function circle(c: Canvas, x: number, y: number, r: number) {
  c.beginPath()
  c.arc(x, y, r, 0, turn)
}

// The large static caustics, strands and mist are independent of frame time.
// Repaint only if the bearing map or displayed state changes. The much
// smaller selection lives on another layer, below the moving signals.
export function weave(c: Canvas, scene: Reef) {
  const { width: w, height: h, nerves, roots } = scene
  const rnd = series(711731)
  const scale = clamp(Math.sqrt((w * h) / 500000), 0.6, 1.55)
  const cx = w * 0.5,
    cy = h * 0.84
  c.save()
  c.clearRect(0, 0, w, h)
  c.globalCompositeOperation = 'lighter'
  glow(c, cx, cy, w * 0.54, h * 0.5, '#0d7979', 0.39)
  glow(c, w * 0.25, h * 0.37, w * 0.32, h * 0.51, '#027897', 0.19)
  glow(c, w * 0.71, h * 0.25, w * 0.28, h * 0.52, '#5259bd', 0.21)
  for (let i = 0; i < (w * h) / 250; i++) {
    const x = rnd() * w,
      y = rnd() * h
    c.fillStyle = i % 3 ? '#c2f6ff' : '#82e2e5'
    c.globalAlpha = (0.11 + 0.43 * rnd()) * Math.sin((y / h) * Math.PI)
    const d = 0.3 + 1.1 * rnd() ** 5
    c.fillRect(x, y, d, d)
  }
  // A translucent, corrugated membrane hangs between contact points.
  const membrane = ['#2ccad7', '#4788e8', '#91e3cb', '#9886f7']
  for (let layer = 0; layer < 4; layer++) {
    const ink = membrane[layer]
    const plane = (x: number, z: number) =>
      h *
      (crest(x, layer % 2 ? 0.6 : -0.58) +
        0.04 * (layer - 1.5) +
        0.3 * z +
        0.024 * Math.sin(x * 11 + z * 4 + layer * 2))
    c.strokeStyle = ink
    for (let j = 0; j < 69; j++) {
      const z = (j / 69) ** 1.4
      c.globalAlpha = (0.012 + rnd() * 0.07) * (1 - z) ** 1.6
      c.lineWidth = (0.45 + rnd() * 0.52) * scale
      c.beginPath()
      for (let i = 0; i <= 160; i++) {
        const x = i / 80 - 1
        c.lineTo(w * (0.5 + 0.447 * x + 0.017 * z * Math.sin(x * 6)), plane(x, z))
      }
      c.stroke()
    }
    c.fillStyle = ink
    for (let i = 0; i < w * 1.72; i++) {
      const x = rnd() * 2 - 1,
        z = (rnd() - 0.45) * rnd() ** 2
      c.globalAlpha = 0.57 * rnd() ** 2
      const d = 0.45 + 1.3 * rnd() ** 4
      c.fillRect(w * (0.5 + 0.448 * x), plane(x, z), d, d)
    }
  }
  const fibers = clamp(Math.round(1900 / Math.max(nerves.length, 1)), 1, 48)
  const small = nerves.length > 170
  // On a small pane hundreds of additive strands converge. Lower their
  // brightness per pixel so individual signals still have headroom.
  const density = small ? clamp(Math.sqrt((w * h) / (nerves.length * 670)), 0.28, 1) : clamp(w / 620, 0.68, 1)
  const many = roots.length > 18
  // Woven roots project into the common reservoir of light.
  for (const root of roots) {
    const { x, y } = root
    c.strokeStyle = '#79efe2'
    const loops = clamp(Math.floor(700 / roots.length), 1, 90)
    for (let i = 0; i < loops; i++) {
      const z = rnd() - 0.5
      c.lineWidth = 0.32 + rnd() * 0.74
      c.globalAlpha = 0.018 + rnd() * 0.13
      c.beginPath()
      c.moveTo(x, y)
      c.bezierCurveTo(
        x + z * w * 0.055,
        y + 0.21 * h,
        cx + (x - cx) * 0.36 + w * 0.08 * z,
        cy - 0.17 * h * z,
        cx,
        cy,
      )
      c.stroke()
    }
  }
  for (const n of nerves) {
    const { x, y, p, q, end, voice } = n
    const missing = voice.condition === 'missing'
    const ink = colors[voice.condition]
    c.strokeStyle = ink
    const strength = density * (missing ? 0.48 : 1)
    if (missing) c.setLineDash([3, 8])
    for (let j = 0; j < (missing ? 1 : fibers); j++) {
      const z = (rnd() - 0.5) * rnd()
      const sway = h * 0.14 * z
      c.lineWidth = j === 0 ? 0.84 : 0.32 + rnd() * 0.6
      c.globalAlpha = strength * (j === 0 ? (small ? 0.23 : 0.52) : 0.018 + rnd() * 0.09)
      c.beginPath()
      c.moveTo(x, y)
      c.bezierCurveTo(
        p.x + w * 0.09 * z,
        p.y + sway * 1.7,
        q.x + (rnd() - 0.5) * w * 0.118,
        q.y - sway,
        end.x,
        end.y,
      )
      c.stroke()
    }
    if (missing) c.setLineDash([])
  }
  // Reflections on the lower edge of the field.
  glow(c, cx, cy, w * 0.39, h * 0.02, '#93ffdf', 0.34)
  for (let i = 0; i < w * 2; i++) {
    const distance = rnd() ** 2
    const x = cx + (rnd() - 0.5) * w * (0.85 - distance * 0.45),
      y = cy + distance * h * 0.145
    const amp = (1 - distance) * (1 - Math.abs(((x - cx) / w) * 2))
    c.fillStyle = i % 5 ? '#5ce8d1' : '#e1fff9'
    c.globalAlpha = amp * (0.025 + rnd() ** 5 * 0.52)
    c.fillRect(x, y, (1 + distance * 17) * rnd(), 0.35 + rnd() * 0.75)
  }
  for (const { x, y } of roots) {
    const r = (many ? 1.5 : 4.3) * scale
    glow(c, x, y, 7 * r, 7 * r, '#4edfde', 0.45)
    c.globalAlpha = 1
    c.fillStyle = '#c0fff3'
    c.beginPath()
    c.moveTo(x, y - r * 1.38)
    c.lineTo(x + r, y)
    c.lineTo(x, y + r * 1.38)
    c.lineTo(x - r, y)
    c.fill()
    if (!many) {
      c.strokeStyle = '#92f9eb'
      c.lineWidth = 0.9
      c.globalAlpha = 0.76
      circle(c, x, y, r * 2.03)
      c.stroke()
    }
  }
  for (const n of nerves) {
    const { x, y, voice } = n
    const ink = colors[voice.condition]
    const missing = voice.condition === 'missing'
    const urgent = !['calm', 'active'].includes(voice.condition)
    const r = (small ? (urgent ? 2.35 : 1.35) : 3.05) * scale
    if (!missing) {
      glow(c, x, y, 7 * r, 7 * r, ink, small ? 0.24 * Math.sqrt(density) : 0.42)
      if (!small) glow(c, x, y, 12 * r, 1.08 * r, ink, 0.32)
    }
    c.strokeStyle = ink
    if (missing || urgent || !small) {
      c.lineWidth = missing ? 1.3 : 0.85
      c.globalAlpha = urgent ? 0.98 : 0.66
      if (missing) c.setLineDash([4, 3])
      circle(c, x, y, r * (urgent ? 2.65 : 1.95))
      c.stroke()
      c.setLineDash([])
    }
    if (!missing) {
      c.fillStyle = ink
      c.globalAlpha = 1
      circle(c, x, y, r)
      c.fill()
      c.fillStyle = '#fcffff'
      circle(c, x, y, r * 0.55)
      c.fill()
    }
  }
  c.restore()
}

export function accent(c: Canvas, scene: Reef, lens: Lens) {
  const { width: w, height: h } = scene
  c.clearRect(0, 0, w, h)
  if (!lens.group && lens.slot === undefined && !lens.held) return
  const active = scene.nerves.filter((n) => n.active)
  if (!active.length) return
  c.save()
  c.globalCompositeOperation = 'lighter'
  const few = active.length <= 8
  const strands = few ? 16 : active.length < 80 ? 4 : 1
  for (const n of active) {
    const { x, y, voice, p, q, end } = n
    const ink = colors[voice.condition]
    const lost = voice.condition === 'missing'
    const random = series(9161 + n.voice.slot)
    if (lost) c.setLineDash([3, 7])
    c.strokeStyle = ink
    for (let i = 0; i < (lost ? 1 : strands); i++) {
      const z = i === 0 ? 0 : (random() - 0.5) * Math.min(82, w * 0.072)
      c.globalAlpha = i === 0 ? (few ? 0.83 : 0.51) : 0.065 + random() * 0.085
      c.lineWidth = i === 0 ? (few ? 1.65 : 1.08) : 0.68
      c.beginPath()
      c.moveTo(x, y)
      c.bezierCurveTo(p.x + z, p.y - z * 0.5, q.x - z * 0.9, q.y + z * 0.5, end.x, end.y)
      c.stroke()
    }
    if (lost) c.setLineDash([])
    const r = few ? 4.3 : active.length > 80 ? 1.8 : 3
    if (!lost) {
      glow(c, x, y, 7 * r, 7 * r, ink, 0.47)
      c.fillStyle = ink
      c.globalAlpha = 0.96
      circle(c, x, y, r)
      c.fill()
      c.fillStyle = '#f4ffff'
      circle(c, x, y, r * 0.53)
      c.fill()
    }
    if (few || lost || active.length <= 80) {
      c.globalAlpha = 0.79
      c.lineWidth = lost ? 1.3 : 0.82
      if (lost) c.setLineDash([3, 3])
      circle(c, x, y, r * (lost ? 2.83 : 2.12))
      c.stroke()
      if (lost) c.setLineDash([])
    }
  }
  // Only deliberately held hands share this seam. Leave a clear aperture
  // at a silent endpoint, even when the surrounding field is crowded.
  if (lens.held && active.length > 1) {
    active.sort((a, b) => a.x - b.x)
    c.strokeStyle = '#b5a7ff'
    c.lineWidth = 1.1
    c.globalAlpha = 0.82
    c.setLineDash([2, 4])
    for (let i = 1; i < active.length; i++) {
      const a = active[i - 1],
        b = active[i]
      const dx = b.x - a.x,
        dy = b.y - a.y
      const d = Math.hypot(dx, dy)
      if (d < 28) continue
      const u = 12 / d
      c.beginPath()
      c.moveTo(a.x + dx * u, a.y + dy * u)
      c.quadraticCurveTo(
        (a.x + b.x) * 0.5,
        (a.y + b.y) * 0.5 - Math.min(dx * 0.22, h * 0.105),
        b.x - dx * u,
        b.y - dy * u,
      )
      c.stroke()
    }
    c.setLineDash([])
  }
  for (const r of scene.roots) {
    if (!r.active) continue
    const x = r.x,
      y = r.y
    c.strokeStyle = '#8bfff2'
    c.globalAlpha = 0.64
    c.lineWidth = 1.12
    c.beginPath()
    c.moveTo(x, y)
    c.bezierCurveTo(x, y + 0.2 * h, w * 0.5 + (x - w * 0.5) * 0.37, h * 0.84, w * 0.5, h * 0.84)
    c.stroke()
    glow(c, x, y, 25, 25, '#7fffe7', 0.42)
    c.globalAlpha = 0.92
    circle(c, x, y, 8)
    c.stroke()
    c.beginPath()
    c.moveTo(x - 4, y)
    c.lineTo(x, y - 6)
    c.lineTo(x + 4, y)
    c.lineTo(x, y + 6)
    c.closePath()
    c.fillStyle = '#d4fff9'
    c.fill()
  }
  c.restore()
}
function flow(c: Canvas, n: Nerve, t: number, r: number) {
  const s = 1 - t
  const x = s * s * s * n.x + 3 * s * s * t * n.p.x + 3 * s * t * t * n.q.x + t * t * t * n.end.x
  const y = s * s * s * n.y + 3 * s * s * t * n.p.y + 3 * s * t * t * n.q.y + t * t * t * n.end.y
  c.fillRect(x - r, y - r, r * 2, r * 2)
}

export function shimmer(
  c: Canvas,
  scene: Reef,
  seconds: number,
  highlight?: number,
  hover?: Target,
  memory?: Condition,
) {
  const { nerves, width: w, height: h } = scene
  c.clearRect(0, 0, w, h)
  c.save()
  c.globalCompositeOperation = 'lighter'
  const breath = 0.5 + 0.5 * Math.sin(seconds * 0.83)
  glow(c, w * 0.5, h * 0.84, w * (0.13 + breath * 0.06), h * 0.11, '#96ffea', 0.26 + breath * 0.18)
  c.lineWidth = 0.8
  for (let band = 0; band < 5; band++) {
    c.strokeStyle = band % 2 ? '#80c6ff' : '#7cf7de'
    c.globalAlpha = 0.089 + 0.044 * Math.sin(seconds * 0.71 + band)
    c.beginPath()
    for (let i = 0; i <= 120; i++) {
      const p = i / 60 - 1
      const depth =
        0.43 * Math.sin(p * 5 - band * 0.45 + seconds * 0.5) +
        0.21 * Math.cos(p * 11 + band * 0.27 - seconds * 0.27)
      c.lineTo(w * (0.5 + p * 0.445), h * (crest(p, depth) + 0.007 * band))
    }
    c.stroke()
  }
  if (scene.roots.length <= 15)
    for (const root of scene.roots) {
      if (!root.active) continue
      const pulse = (seconds * 0.22 + root.x / w) % 1
      c.lineWidth = 0.85
      c.strokeStyle = '#a0f8e9'
      c.globalAlpha = (1 - pulse) ** 2 * 0.45
      circle(c, root.x, root.y, 10 + 18 * pulse)
      c.stroke()
    }
  const total = nerves.length
  for (const n of nerves) {
    const { voice, x, y, active } = n
    const lit = highlight === voice.slot
    if ((!active && !lit) || (voice.condition === 'missing' && !lit)) continue
    const ink = colors[voice.condition]
    const pace = 0.071 + (voice.slot % 11) / 550 + (voice.condition === 'active' ? 0.11 : 0)
    const phase = (voice.slot * 0.618033988 + seconds * pace) % 1
    if (voice.condition !== 'missing') {
      c.fillStyle = ink
      const live = lit && !memory
      const amount = live ? 21 : total > 128 ? 1 : 7
      for (let i = 0; i < amount; i++) {
        c.globalAlpha = (1 - i / amount) * (0.31 + 0.49 * Math.sin(phase * Math.PI))
        flow(c, n, (phase - i * 0.004 + 1) % 1, live ? 1.95 : total > 128 ? 0.78 : 1.22)
      }
    }
    if (lit) {
      // An old reading leaves a broken rim in its own colour. Never
      // resurrect an old flow, especially around a now silent hand.
      const rim = memory ? colors[memory] : ink
      glow(c, x, y, 47, 47, rim, memory ? 0.29 : 0.45)
      c.globalAlpha = 0.85
      c.strokeStyle = rim
      c.lineWidth = 1.2
      if (memory) c.setLineDash([4, 4])
      for (let i = 0; i < 2; i++) {
        circle(c, x, y, 14 + i * 6 + breath * 4)
        c.stroke()
      }
      if (memory) c.setLineDash([])
    }
  }
  if (hover) {
    c.strokeStyle = '#ffffff'
    c.globalAlpha = 0.87
    c.lineWidth = 0.8
    circle(c, hover.x, hover.y, 17)
    c.stroke()
  }
  c.restore()
}
