import type { InsideMark, InsideScene } from './inside'

type Ctx = CanvasRenderingContext2D
type End = InsideScene['next']
type Point = { x: number; y: number }
const { cos, sin, PI, abs, hypot, max, min } = Math
const turn = 2 * PI,
  unit = 400,
  steps = 48
const celadon = '#82f6d9',
  violet = '#9e8cff',
  frost = '#b4ddff',
  amber = '#ffac56',
  blush = '#ff797e',
  milk = '#ffefd6'
const clamp = (v: number) => max(0, min(1, v))
function ease(v: number) {
  const u = clamp(v)
  return u * u * (3 - 2 * u)
}
function stream(s: number) {
  return () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296
}
function surface(w: number, h = w) {
  const b = document.createElement('canvas')
  b.width = Math.ceil(w)
  b.height = Math.ceil(h)
  return b.getContext('2d')!
}
function ring(c: Ctx, x: number, y: number, r: number, a = 0, b = turn) {
  c.beginPath()
  c.arc(x, y, r, a, b)
}
function line(c: Ctx, color: string, alpha: number, width: number) {
  c.strokeStyle = color
  c.globalAlpha = alpha
  c.lineWidth = width
  c.stroke()
}
function dot(c: Ctx, x: number, y: number, r: number, color: string, alpha: number) {
  c.fillStyle = color
  c.globalAlpha = clamp(alpha)
  ring(c, x, y, r)
  c.fill()
}
const photons = new Map<string, HTMLCanvasElement>()
function light(c: Ctx, x: number, y: number, r: number, ink: string, strength: number, h = r) {
  if (strength < 0.003 || r <= 0) return
  let image = photons.get(ink)
  if (!image) {
    const g = surface(128)
    const a = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (const [p, opacity] of [
      [0, 'ff'],
      [0.08, 'b1'],
      [0.22, '64'],
      [0.5, '1b'],
      [0.76, '06'],
      [1, '00'],
    ] as const)
      a.addColorStop(p, ink + opacity)
    g.fillStyle = a
    g.fillRect(0, 0, 128, 128)
    image = g.canvas
    photons.set(ink, image)
  }
  c.globalAlpha = clamp(strength)
  c.drawImage(image, x - r, y - h, r * 2, h * 2)
}
function spark(c: Ctx, x: number, y: number, r: number, color: string, alpha: number) {
  light(c, x, y, r, color, alpha * 0.62)
  light(c, x, y, r * 1.6, color, alpha * 0.66, max(1, r * 0.042))
  dot(c, x, y, max(0.57, 0.044 * r), milk, alpha)
}

// Two passes of warped value noise make translucent, granular folds.
// Render this small and once. Fine grain lives on the near surface.
function fumes() {
  const size = 460,
    g = surface(size),
    image = g.createImageData(size, size)
  const random = stream(715),
    lattice = Float32Array.from({ length: 128 * 128 }, random)
  function noise(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y)
    const a = i & 127,
      b = (i + 1) & 127,
      r = (j & 127) * 128,
      s = ((j + 1) & 127) * 128
    const u = x - i,
      v = y - j
    return (
      (lattice[r + a] * (1 - u) + lattice[r + b] * u) * (1 - v) +
      (lattice[s + a] * (1 - u) + lattice[s + b] * u) * v
    )
  }
  for (let j = 0, k = 0; j < size; j++)
    for (let i = 0; i < size; i++, k += 4) {
      const x = i / size - 0.5,
        y = j / size - 0.5,
        r = Math.sqrt(x * x + y * y)
      const a = 2.3 * r,
        u = 7 * (x * cos(a) + y * sin(a)),
        v = 7 * (y * cos(a) - x * sin(a))
      const swell = noise(u + 3, v) * 1.1 + noise(u * 3, v * 3) * 0.31 + noise(u * 8, v * 8) * 0.12
      const p = u + swell,
        q = v - swell * 0.73
      const grain = noise(p * 28, q * 28) * 0.09 + noise(p * 76, q * 76) * 0.038
      const wave =
        noise(p * 1.6, q * 1.6) * 0.54 + noise(p * 4, q * 4) * 0.22 + noise(p * 11, q * 11) * 0.13 + grain
      const ridge = 1 / (1 + 340 * (wave - 0.59) ** 2)
      const tone = ease(0.6 + 0.4 * sin(2 * u + v) + 0.76 * y)
      const brightness =
        (0.2 + ridge * 0.8) *
        (0.1 + 1.8 * wave * wave) *
        (0.39 + grain * 9) *
        ease(r * 5.5) *
        ease((0.64 - r) * 3)
      const base = image.data
      base[k] = 2 + brightness * (14 + tone * 27)
      base[k + 1] = 4 + brightness * (41 - tone * 20)
      base[k + 2] = 8 + brightness * (53 + tone * 23)
      base[k + 3] = 255
    }
  g.putImageData(image, 0, 0)
  return g.canvas
}

type Shape = { rx: number; ry: number }
function proportions(scene: InsideScene): Shape {
  const { cx, cy, radius } = scene
  let x = 0,
    y = 0,
    rx = 1,
    ry = 1
  for (const p of [...scene.hands, scene.next]) {
    const nx = cos(p.angle),
      ny = sin(p.angle)
    if (abs(nx) > x) {
      x = abs(nx)
      rx = (p.x - cx) / (nx * radius)
    }
    if (abs(ny) > y) {
      y = abs(ny)
      ry = (p.y - cy) / (ny * radius)
    }
  }
  return { rx: max(1, min(rx, 3.5)), ry: max(1, min(ry, 3.5)) }
}

type Sample = { x: number; y: number; z: number; nx: number; ny: number }
function fiber(angle: number, u: number, { rx, ry }: Shape): Sample {
  // Project a curved filament through the axis of the chamber. The central
  // section is much farther away than the tip. In canvas coordinates the
  // negative offset winds clockwise from the throat to a fixed bearing.
  const v = min(1, u),
    fold = sin(PI * v)
  const radius = 0.163 + (0.837 * v) / (2.45 - 1.45 * v) + max(0, u - 1) * 2
  const root =
    (0.19 * sin(4 * angle - 0.35) + 0.174 * sin(7 * angle + 0.2) + 0.081 * sin(3 * angle + 2)) *
    (1 - ease((v - 0.16) / 0.76))
  const theta =
    angle -
    1.78 * (1 - v) ** 1.5 +
    root +
    fold * (0.12 * sin(3 * angle + v * 5) + 0.032 * sin(9 * angle + v * 8)) +
    0.44 * max(0, radius - 1)
  const r = radius + fold * (0.043 * sin(2 * angle + v * 8) + 0.018 * cos(9 * angle - v * 12))
  const sx = 1 + (rx - 1) * ease(r),
    sy = 1 + (ry - 1) * ease(r)
  const nx = cos(theta),
    ny = sin(theta)
  const z = 1 - v + 0.26 * fold * sin(3 * angle + v * 8)
  return { x: nx * r * sx, y: ny * r * sy, z, nx: -ny, ny: nx }
}

// A stationary underlayer of branching sheaths. Unlike the projected
// live filaments these contain no markers or signals. They continue past
// the field of view into the near walls of the body.
function sheaths(shape: Shape) {
  const w = unit * (shape.rx * 1.58 + 0.28),
    h = unit * (shape.ry * 1.62 + 0.28)
  const density = min(1, 1120 / max(w, h))
  const c = surface(2 * w * density, 2 * h * density),
    rnd = stream(5504)
  c.scale(density, density)
  c.translate(w, h)
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 19400; i++) {
    const x = (rnd() - 0.5) * 2 * w,
      y = (rnd() - 0.5) * 2 * h,
      r = hypot(x / shape.rx, y / shape.ry) / unit
    const size = 0.28 + rnd() ** 4 * 1.14
    c.fillStyle = rnd() > 0.32 ? violet : celadon
    c.globalAlpha = (0.11 + 0.63 * rnd() ** 4) * ease((r - 0.09) * 6) * ease((1.54 - r) * 2)
    c.fillRect(x, y, size, size)
  }
  for (let i = 0; i < 94; i++) {
    const a = ((i + rnd()) * turn) / 94,
      ink = sin(3 * a + 0.9 * cos(a * 4)) > 0.1 ? celadon : violet
    const path = Array.from({ length: 85 }, (_, j) => fiber(a, j / 64, shape))
    const width = 3 + rnd() ** 2 * 26
    const intensity = 0.24 + 0.76 * rnd()
    for (let k = 0; k < 15; k++) {
      const offset = (k / 14 - 0.5) * 2
      const sway = (rnd() - 0.5) * 1.58
      const phase = rnd() * turn
      const maxJ = 48 + Math.floor(37 * rnd())
      const sheen = rnd() ** 5
      const color = k % 7 === 0 ? frost : ink
      c.beginPath()
      for (let j = 0; j < maxJ; j++) {
        const p = path[j],
          q = j / 64
        const split = width * (0.24 + q) * (offset * (0.56 + 0.46 * cos(a * 3 + q * 10)) + sway * sin(PI * q * 2))
        const ripple = sin(q * 38 + phase) + 0.44 * sin(q * 65 + phase)
        const x = unit * p.x + p.nx * split + ripple,
          y = unit * p.y + p.ny * split + ripple * 0.47
        c.lineTo(x, y)
        if (rnd() < 0.074) {
          const size = rnd() ** 3 * 2.1 + 0.52
          c.globalAlpha = (0.13 + rnd() * 0.58) * intensity
          c.fillStyle = color
          c.fillRect(x - size * 0.5, y - size * 0.5, size, size)
        }
      }
      const size = 0.42 + rnd() * 0.89
      if (k % 3 !== 1 || sheen > 0.2) line(c, color, intensity * (0.056 + 0.17 * sheen), size)
      if (k === 7) line(c, color, 0.035 * intensity, 9)
    }
  }
  // Thin sectional ribs and rivets recede in perspective.
  for (let layer = 0; layer < 6; layer++) {
    const r = [0.33, 0.42, 0.63, 0.91, 1.22, 1.49][layer],
      n = 26 + layer * 7
    const cx = unit * 0.026 * sin(layer * 3),
      cy = unit * 0.045 * cos(layer * 1.7)
    const x = unit * r * (1 + (shape.rx - 1) * ease(r)),
      y = unit * r * (1 + (shape.ry - 1) * ease(r))
    for (let i = 0; i < n; i++) {
      const a = (i * turn) / n + 2.3 * r
      if (rnd() < 0.46) continue
      c.beginPath()
      c.ellipse(cx, cy, x, y, 0, a, a + (turn / n) * (0.15 + 0.9 * rnd()))
      line(c, rnd() > 0.8 ? celadon : frost, rnd() * 0.18, 0.58 + rnd())
      if (rnd() > 0.61) {
        for (let b = 0; b < 6; b++) {
          const t = a + b * 0.007,
            l = b === 0 ? 0.021 : 0.008
          c.beginPath()
          c.moveTo(cx + x * cos(t), cy + y * sin(t))
          c.lineTo(cx + x * cos(t) * (1 + l), cy + y * sin(t) * (1 + l))
          line(c, celadon, 0.19, 1)
        }
      }
    }
  }
  // Sections of the dark near wall. Each ridge has a sharp illuminated
  // edge and a falling comb of cilia. Keep the outer silhouette open.
  c.save()
  c.scale(shape.rx * unit, shape.ry * unit)
  for (let i = 0; i < 18; i++) {
    const a = (turn * (i + rnd() * 0.56)) / 18
    const rise = 0.5 + rnd() * 0.34,
      b = 1.04 + 0.25 * rnd()
    const color = i % 4 ? frost : celadon
    const width = 0.15 + 0.12 * rnd()
    c.globalCompositeOperation = 'source-over'
    c.beginPath()
    for (let j = 0; j <= 72; j++) {
      const d = (j <= 36 ? j : 72 - j) / 36
      const r = b + 0.64 * d
      const f = a + rise * (d * 0.52 + 0.36 * d * d) + (j > 36 ? width * sin(PI * d) : 0)
      c.lineTo(cos(f) * r, sin(f) * r)
    }
    c.globalAlpha = 0.46
    c.fillStyle = '#01050d'
    c.fill()
    c.globalCompositeOperation = 'lighter'
    for (let k = 0; k < 10; k++) {
      c.beginPath()
      for (let j = 0; j <= 36; j++) {
        const d = j / 36,
          r = b + 0.64 * d
        const f = a + rise * (d * 0.52 + 0.36 * d * d) + width * sin(PI * d) * (k / 10) ** 2
        c.lineTo(cos(f) * r, sin(f) * r)
        if (k === 0) {
          c.fillStyle = color
          c.globalAlpha = rnd() ** 2 * 0.58
          c.fillRect(cos(f) * r, sin(f) * r, 0.003, 0.003)
        }
      }
      line(c, color, k === 0 ? 0.24 : 0.047, k === 2 ? 0.006 : 0.0016)
    }
  }
  c.restore()
  return { image: c.canvas, w, h, shape }
}

// A lens of glassy strands, scored with dark shutters.
function iris() {
  const c = surface(900),
    rnd = stream(3139)
  c.translate(450, 450)
  c.globalCompositeOperation = 'lighter'
  const n = 1320
  for (let i = 0; i < n; i++) {
    const a = ((i + rnd()) * turn) / n
    const phase = rnd() * turn
    const range = 64 + 144 * rnd() ** 2 + 56 * (0.5 + 0.5 * cos(a * 7))
    const start = 121 + sin(a * 5) * 6 + 4 * sin(a * 9) + rnd() ** 3 * 28
    const caustic = 0.35 + 0.65 * (0.5 + 0.5 * cos(a * 11 + 1.7 * sin(a * 4)))
    const pulse = rnd() ** 4
    const ink = sin(a * 3 + 0.3 * cos(a * 12)) > 0.1 ? (i % 4 ? celadon : frost) : i % 4 ? violet : '#8174ff'
    c.beginPath()
    for (let j = 0; j <= 26; j++) {
      const d = j / 26
      const r = start + range * d
      const f = a + 0.72 * d - 0.34 * d * d + 0.025 * sin(d * 9 + phase) + 0.018 * sin(a * 23 + d * 8)
      const x = r * cos(f),
        y = r * sin(f)
      c.lineTo(x, y)
      if (rnd() < 0.048) {
        const w = 0.35 + 2.7 * rnd() ** 4
        c.globalAlpha = 0.15 + 0.63 * rnd()
        c.fillStyle = ink
        c.fillRect(x, y, w, w)
      }
    }
    line(c, ink, caustic * (0.033 + 0.2 * pulse), 0.45 + rnd() * 1.65)
    if (i % 23 === 0) line(c, ink, 0.045, 9)
    if (i % 15 === 0) light(c, cos(a) * start, sin(a) * start, 83, ink, 0.193 * caustic)
  }
  for (let i = 0; i < 78; i++) {
    const a = (i * turn) / 78
    c.beginPath()
    c.arc(0, 0, 132 + rnd() * 9, a, a + 0.053)
    line(c, i % 7 === 0 ? milk : frost, 0.28 + rnd() * 0.49, 0.7 + 2 * rnd())
  }
  for (let i = 0; i < 38; i++) {
    c.beginPath()
    for (let j = 0; j <= 192; j++) {
      const a = (j * turn) / 192
      const r = 116 + 0.43 * i + 5 * sin(5 * a + i * 0.068) + 2 * sin(11 * a + i * 0.22)
      c.lineTo(cos(a) * r, sin(a) * r)
    }
    line(c, i % 8 === 0 ? milk : i % 3 ? celadon : violet, 0.08 + rnd() * 0.12, 1.7)
  }
  return c.canvas
}

type Conduit = {
  angle: number
  x: number
  y: number
  points: Sample[]
  screen: Float32Array
}
type Chamber = {
  shape: Shape
  walls: ReturnType<typeof sheaths>
  plate?: ReturnType<typeof backdrop>
  paths: Map<number, Conduit>
}
const chambers = new WeakMap<Ctx, Chamber>()
let haze: HTMLCanvasElement | undefined, lens: HTMLCanvasElement | undefined
// Cache the two large static light passes at the display's own pixel grid.
// The frame loop can copy them at an integer offset, without resampling or
// additive blending every pixel twice. Bound the storage on large displays.
function backdrop(c: Ctx, s: InsideScene, { shape, walls }: Chamber) {
  const { w, h, cx, cy, radius } = s
  const px = c.canvas.width,
    py = c.canvas.height
  const cap = min(1, Math.sqrt(5800000 / (px * py)))
  const sx = (px / w) * cap,
    sy = (py / h) * cap
  const pad = Math.ceil(0.025 * radius)
  const g = surface((w + 2 * pad) * sx, (h + 2 * pad) * sy)
  g.scale(sx, sy)
  g.translate(cx + pad, cy + pad)
  const xsize = max(w - cx, cx) * 2.16,
    ysize = max(h - cy, cy) * 2.16
  const k = radius / unit
  haze ??= fumes()
  g.drawImage(haze, -xsize * 0.5, -ysize * 0.5, xsize, ysize)
  g.globalCompositeOperation = 'lighter'
  g.globalAlpha = 0.97
  const a = (walls.w * k * shape.rx) / walls.shape.rx
  const b = (walls.h * k * shape.ry) / walls.shape.ry
  g.drawImage(walls.image, -a, -b, a * 2, b * 2)
  return { w, h, cx, cy, radius, px, py, pad, sx, sy, image: g.canvas }
}
function conduit(cache: Chamber, mark: End, s: InsideScene) {
  const old = cache.paths.get(mark.slot)
  const x = (mark.x - s.cx) / s.radius,
    y = (mark.y - s.cy) / s.radius
  if (old && old.x === x && old.y === y && old.angle === mark.angle) return old
  const points = Array.from({ length: steps + 1 }, (_, k) => fiber(mark.angle, k / steps, cache.shape))
  // Keep the exact hit and sound position even on a subpixel canvas.
  points[steps].x = x
  points[steps].y = y
  points[steps].z = 0
  const next = { angle: mark.angle, x, y, points, screen: new Float32Array(2 * points.length) }
  cache.paths.set(mark.slot, next)
  return next
}
const working = (hand?: InsideMark) => !!hand?.work || hand?.state === 'working'
function pigment(hand: InsideMark, sense: InsideScene['sense']) {
  const { state } = hand
  if (state === 'lost') return '#94a5c4'
  if (state === 'hurt' || state === 'visitor' || state === 'power') return blush
  if (sense === 'power')
    return hand.strain == null ? violet : hand.strain > 0.68 ? blush : hand.strain > 0.46 ? amber : celadon
  if (working(hand)) return amber
  if (state === 'forming') return frost
  if (state === 'guarding' || state === 'away') return violet
  if (sense === 'hunger') return hand.ore ? amber : hand.rig ? celadon : violet
  return state === 'idle' ? violet : celadon
}
const phase = (x: number) => x - Math.floor(x)
const sparse = (s: InsideScene) => 1 - ease((s.hands.length - 1) / 8)
function link(
  c: Ctx,
  cache: Chamber,
  s: InsideScene,
  mark: End,
  t: number,
  offset: Point,
  strength: number,
  ink: string,
) {
  const hand = mark === s.next ? undefined : (mark as InsideMark)
  const lost = hand?.state === 'lost',
    ghost = !hand
  const active = s.focus === mark.slot
  const work = working(hand)
  const room = sparse(s)
  // Preserve packet positions at full precision. At high counts only
  // the central line needs every other vertex, with bloom on focus.
  const dense = !active && s.hands.length > 64 && !lost && !ghost
  const { points, screen } = conduit(cache, mark, s)
  const scale = s.radius / 400
  const rhythm = s.quiet ? 0 : sin(t * 1.22 + mark.angle * 3)
  const dilation = 1 + 0.025 * rhythm
  for (let j = 0; j <= steps; j++) {
    const m = points[j],
      q = j / steps
    const depth = m.z * s.radius
    const curve =
      (active ? 1.7 : 0.6) * depth * 0.021 * sin(t * (work ? 4.8 : 0.96) + q * 13 + mark.angle * 2) * q
    const r = s.radius * (1 + (dilation - 1) * m.z)
    screen[j * 2] = r * m.x + offset.x * m.z + m.nx * curve
    screen[j * 2 + 1] = r * m.y + offset.y * m.z + m.ny * curve
  }
  c.beginPath()
  let gap = true
  for (let j = 0; j <= steps; j += dense ? 2 : 1) {
    if ((lost && ((j > 21 && j < 36) || j % 6 === 0)) || (ghost && j % 4 < 2)) {
      gap = true
      continue
    }
    const x = screen[2 * j],
      y = screen[2 * j + 1]
    if (gap) c.moveTo(x, y)
    else c.lineTo(x, y)
    gap = false
  }
  const bright = active || work
  const height = active ? 0.87 : work ? 0.68 : ghost ? 0.7 : lost ? 0.62 : 0.5 + room * 0.32
  const width = (active ? 1.72 : dense ? 0.81 : work ? 1.14 : s.hands.length < 48 ? 0.92 : 0.8) + 0.74 * room
  const lit = height * strength
  if (!dense && !ghost && (bright || room)) {
    if (active || room) line(c, ink, lit * 0.045, 14 * min(1.5, scale))
    line(c, ink, lit * 0.12, 6 * min(1.3, scale))
  }
  line(c, ink, lit, width)
  if (lost) {
    for (const j of [21, 36]) dot(c, screen[j * 2], screen[j * 2 + 1], 1.35, ink, strength * 0.67)
    return
  }
  if (ghost) return
  // One body still has a complex anatomy. Resolve the fine braid within
  // each sheath while there is space between its neighbours.
  if (s.hands.length < 12 || active || (bright && s.hands.length < 64)) {
    const braid = 1 + Math.round(6 * room)
    for (let l = -braid; l <= braid; l++) {
      if (l === 0) continue
      c.beginPath()
      for (let j = 0; j <= steps; j += 2) {
        const q = j / steps
        const phase = q * 11 + mark.angle * 4 + t * 0.23 + (abs(l) - 1) * 0.22
        const delta = scale * q * (1 - q) * (19 + 23 * sin(phase)) * (l / braid) * (1 + room * 2.7)
        const p = points[j]
        c.lineTo(screen[2 * j] + p.nx * delta, screen[2 * j + 1] + p.ny * delta)
      }
      line(c, l % 3 === 0 ? frost : ink, lit * (0.28 - 0.1 * room), 0.81)
    }
  }
  function pass(u: number, r: number, k: number) {
    const j = min(steps - 1, Math.floor(u * steps)),
      i = 2 * j
    const q = u * steps - j
    const x = screen[i] + (screen[i + 2] - screen[i]) * q,
      y = screen[i + 1] + (screen[i + 3] - screen[i + 1]) * q
    const a = k * strength * sin(u * PI) ** 0.64
    if (!dense || k >= 0.9) light(c, x, y, r, work ? amber : ink, a * 0.86)
    dot(c, x, y, max(0.62, r * 0.095), milk, a)
  }
  if (s.pulse != null && !s.quiet) pass(clamp(s.pulse), active ? 41 : 25, 1.14)
  // Trails encode the current task only. The advancing arcs round a
  // terminal below are separate, measured progress.
  const speed = hand.work === 'raid' ? 0.36 : work ? 0.255 : 0.059
  const u = phase(mark.slot * 0.381966 + t * speed + 0.28)
  pass(u, bright ? 19 : 10 + room * 12, bright ? 0.95 : 0.6 + 0.27 * room)
  if (hand.work === 'refine') pass(1 - u, 17, 0.86)
  else if (hand.work === 'mine') {
    pass(phase(u - 0.039), 12, 0.81)
    pass(phase(u - 0.073), 9, 0.65)
  } else if (bright || room) pass(phase(u + 0.43), 11, bright ? 0.85 : room * 0.62)
}

function facet(c: Ctx, s: InsideScene, mark: End, weight: number, ink: string, t: number, base: number) {
  const hand = mark === s.next ? undefined : (mark as InsideMark)
  const lost = hand?.state === 'lost',
    active = mark.slot === s.focus,
    ghost = !hand
  const work = working(hand)
  const dense = !active && s.hands.length > 64
  const crest =
    !s.quiet && s.pulse != null ? ease((s.pulse - 0.7) / 0.21) * (1 - ease((s.pulse - 0.91) / 0.09)) : 0
  const x = mark.x - s.cx,
    y = mark.y - s.cy
  const r = base * (ghost ? 1.35 : active ? 1.23 : work ? 1.07 : 1)
  const energy = (active ? 1 : weight) * (0.88 + 0.12 * sin(t * 1.9 + mark.angle * 5))
  c.save()
  c.translate(x, y)
  c.rotate(mark.angle)
  if (active || ghost || (!lost && work && !dense))
    light(c, 0, 0, r * (active ? 12 : 6), ink, energy * (active ? 0.85 : ghost ? 0.44 : 0.64))
  if (active) {
    c.lineCap = 'round'
    for (let i = 0; i < 3; i++) {
      const angle = (turn * i) / 3 + t * 0.3
      ring(c, 0, 0, r + 8, angle, angle + 1.48)
      line(c, ink, 0.83, 1.4)
    }
    ring(c, 0, 0, r + 12)
    line(c, ink, 0.17, 0.73)
  }
  if (ghost) {
    c.globalCompositeOperation = 'source-over'
    dot(c, 0, 0, r * 1.12, '#03060c', 1)
    c.globalCompositeOperation = 'lighter'
    const n = r < 5 ? 5 : 12
    for (let i = 0; i < n; i++) {
      const a = (i * turn) / n
      ring(c, 0, 0, r, a, a + PI / n)
      line(c, ink, weight, 0.8 + base * 0.11)
    }
    if (r >= 5) {
      ring(c, 0, 0, r * 1.37)
      line(c, ink, 0.18 * weight, 0.68)
      for (const k of [-1, 1]) {
        c.beginPath()
        c.moveTo(r * 0.3, k * 0.6 * r)
        c.lineTo(0, k * 0.33 * r)
        c.lineTo(-r * 0.3, k * 0.6 * r)
        line(c, ink, 0.65 * weight, 1)
      }
    }
  } else if (lost) {
    // Two separated shell fragments. The gap stays dark on a sweep.
    c.globalCompositeOperation = 'source-over'
    dot(c, 0, 0, r, '#03060c', 1)
    c.globalCompositeOperation = 'lighter'
    for (const k of [-1, 1]) {
      const a = (k * PI) / 2
      ring(c, 0, k * r * 0.2, r, a - 1.11, a + 1.11)
      line(c, ink, weight, 1.32)
    }
  } else {
    light(c, 0, 0, r * 4.2, ink, energy * 0.76)
    if (!dense && (work || active || crest > 0))
      spark(c, 0, 0, r * (work ? 3 : 2), ink, energy * (0.56 + crest * 0.4))
    ring(c, 0, 0, r)
    line(c, ink, 0.76 * weight, max(0.78, 0.14 * r))
    dot(c, 0, 0, r * 0.39, ink, weight)
    dot(c, 0, 0, r * 0.21, milk, 0.93 * weight)
    if (crest > 0) {
      ring(c, 0, 0, r * (1.2 + crest))
      line(c, milk, 0.73 * weight * crest, 1.26)
    }
    if (work) {
      const angle = t * 1.8 + mark.angle
      ring(c, 0, 0, r * 1.44, angle, angle + 3.7)
      line(c, milk, 0.76 * weight, 1.2)
    }
    if (s.sense === 'hunger') {
      if (hand.cut) {
        ring(c, 0, 0, r + 3, -PI * 0.5, -PI * 0.5 + clamp(hand.cut) * turn)
        line(c, amber, 0.95 * weight, 1.68)
      }
      if (hand.heat) {
        ring(c, 0, 0, r + 6, -PI * 0.5, -PI * 0.5 + clamp(hand.heat) * turn)
        line(c, celadon, 0.95 * weight, 1.68)
      }
    }
    if (s.sense === 'power' && hand.strain != null) {
      c.beginPath()
      c.moveTo(r + 4, 0)
      c.lineTo(r + 5 + base * 3 * clamp(hand.strain), 0)
      line(c, ink, 0.99 * weight, 1.5)
    }
    if (hand.scar > 0 && s.sense !== 'hunger') {
      ring(c, 0, 0, r + 3, -0.5 * PI, -0.5 * PI + turn * clamp(hand.scar))
      line(c, blush, 0.94 * weight, 1.75)
    }
    // Unfinished structures can be seen at rest. Only witnessed work
    // gets the moving collar above. A visitor points in, a fleet out.
    if (hand.state === 'forming' && !work) {
      for (const k of [-1, 1]) {
        c.beginPath()
        c.moveTo(0, k * 1.34 * r)
        c.lineTo(k * 1.34 * r, k * 1.34 * r)
        c.lineTo(k * 1.34 * r, 0)
        line(c, ink, weight, 1)
      }
    } else if (hand.state === 'guarding') {
      ring(c, 0, 0, 1.57 * r, -1.02, 1.02)
      line(c, ink, weight, 1.55)
    } else if (hand.state === 'visitor' || hand.state === 'away') {
      const end = hand.state === 'visitor' ? 2.44 : 1.54
      c.beginPath()
      c.moveTo(end * r, -0.92 * r)
      c.lineTo((3.98 - end) * r, 0)
      c.lineTo(end * r, 0.92 * r)
      line(c, ink, weight, 1.4)
    }
  }
  c.restore()
}

function throat(c: Ctx, s: InsideScene, t: number, drift: Point, shape: Shape) {
  const k = s.radius
  const pulse = s.quiet ? 1 : (s.pulse ?? 1)
  const answer = 1 - ease(pulse * 2.9)
  const breath = 0.5 + 0.5 * sin(0.91 * t)
  const scale = 1 + 0.035 * breath + answer * 0.18
  const x = drift.x,
    y = drift.y
  c.save()
  c.translate(x, y)
  if (s.pulse != null && !s.quiet) {
    const u = clamp(s.pulse)
    c.beginPath()
    for (let j = 0; j <= 144; j++) {
      const p = fiber((j * turn) / 144, u, shape)
      c.lineTo(p.x * k + x * (p.z - 1), p.y * k + y * (p.z - 1))
    }
    line(c, celadon, 0.25 * sin(u * PI), 1.2)
    line(c, celadon, 0.046 * sin(u * PI), 13)
  }
  const r = k * scale
  light(c, 0, 0, r * 0.6, violet, 0.22)
  c.save()
  c.rotate(0.105 * t)
  c.globalCompositeOperation = 'source-over'
  c.globalAlpha = 1
  c.drawImage(lens!, -0.58 * r, -0.58 * r, 1.16 * r, 1.16 * r)
  c.restore()
  c.globalCompositeOperation = 'source-over'
  const p = 0.141 * r
  dot(c, 0, 0, p, '#010406', 1)
  c.globalCompositeOperation = 'lighter'
  const beam =
    s.sense === 'hunger'
      ? amber
      : s.sense === 'touch'
        ? violet
        : s.sense === 'absence'
          ? frost
          : s.sense === 'power' && s.hands.some((p) => p.state === 'power')
            ? blush
            : celadon
  light(c, 0, 0, p * 2, beam, 0.14)
  // Looking through the rotating iris at progressively smaller apertures.
  for (let j = 0; j < 7; j++) {
    const q = phase(j / 7 + t * 0.052)
    const depth = 0.87 * (1 - q) ** 1.4 + 0.074
    const a = t * 0.12 + q * 11
    const dx = -x * q * 0.86,
      dy = -y * q * 0.86
    ring(c, dx, dy, p * depth)
    line(c, j % 2 ? frost : beam, 0.33 * sin(q * PI), 0.58)
    ring(c, dx, dy, p * depth, a, a + 2.62)
    line(c, j % 2 ? violet : beam, 0.38 * sin(q * PI), 1.12)
  }
  const tick = 0.16 * t
  for (let j = 0; j < 60; j++) {
    const a = tick + (turn * j) / 60
    c.beginPath()
    c.moveTo(p * 0.92 * cos(a), p * 0.92 * sin(a))
    const size = j % 5 === 0 ? 0.79 : 0.86
    c.lineTo(p * size * cos(a), p * size * sin(a))
    line(c, beam, j % 5 === 0 ? 0.86 : 0.49, 1)
  }
  ring(c, 0, 0, p)
  line(c, frost, 0.87, 1.13)
  light(c, -x * 0.86, -y * 0.86, p * (0.98 + 0.4 * breath), beam, 0.6 + answer * 0.4)
  spark(c, -x * 0.86, -y * 0.86, p * 0.63, beam, 1)
  dot(c, -x * 0.86, -y * 0.86, p * (0.069 + answer * 0.126), milk, 1)
  c.restore()
}

function dust(c: Ctx, s: InsideScene, t: number, drift: Point) {
  for (let i = 0; i < 225; i++) {
    const z = phase(i * 0.05871 - t * 0.013),
      r = s.radius * (0.2 + 1.82 * (1 - z) ** 2)
    const angle = i * 2.4 - z * 1.1
    const x = cos(angle) * r + drift.x * (4 * z - 3),
      y = sin(angle) * r + drift.y * (4 * z - 3)
    const size = 0.45 + 2.25 * (1 - z) ** 3
    const alpha = sin(z * PI) * (0.46 + 0.29 * sin(i * 0.7 + t * 0.88))
    const ink = i % 3 === 0 ? violet : celadon
    if (i % 9 === 0) light(c, x, y, 4 + size * 4, ink, alpha * 0.67)
    c.fillStyle = ink
    c.globalAlpha = alpha
    c.fillRect(x, y, size, size)
  }
}

export function paint(c: Ctx, s: InsideScene, t: number) {
  const { w, h, radius, quiet, cx, cy } = s
  if (!w || !h || !radius || !c.canvas.width || !c.canvas.height) return
  const shape = proportions(s)
  let chamber = chambers.get(c)
  // Resize a little by stretching the wall plate. Only a substantial change
  // to the aspect ratio justifies growing a new branching structure.
  if (
    !chamber ||
    abs(shape.rx - chamber.walls.shape.rx) > 0.18 ||
    abs(shape.ry - chamber.walls.shape.ry) > 0.18
  ) {
    chamber = { shape, walls: sheaths(shape), paths: new Map() }
    chambers.set(c, chamber)
  } else if (abs(shape.rx - chamber.shape.rx) > 1e-5 || abs(shape.ry - chamber.shape.ry) > 1e-5) {
    chamber.shape = shape
    chamber.paths.clear()
    chamber.plate = undefined
  }
  if (quiet) t = 0
  const dx = quiet ? 0 : (0.047 * s.drift.x + 0.008 * sin(t * 0.29)) * radius
  const dy = quiet ? 0 : (0.047 * s.drift.y + 0.009 * cos(t * 0.35)) * radius
  const drift = { x: dx, y: dy }
  let sky = chamber.plate
  if (
    !sky ||
    sky.w !== w ||
    sky.h !== h ||
    sky.px !== c.canvas.width ||
    sky.py !== c.canvas.height ||
    sky.radius !== radius ||
    sky.cx !== cx ||
    sky.cy !== cy
  )
    sky = chamber.plate = backdrop(c, s, chamber)
  const { sx, sy, image, pad } = sky
  c.save()
  c.globalCompositeOperation = 'source-over'
  c.globalAlpha = 1
  lens ??= iris()
  const parallax = quiet ? 0 : radius * 0.0094
  c.drawImage(
    image,
    Math.round((s.drift.x * parallax - pad) * sx) / sx,
    Math.round((s.drift.y * parallax - pad) * sy) / sy,
    image.width / sx,
    image.height / sy,
  )
  c.translate(cx, cy)
  c.globalCompositeOperation = 'lighter'
  dust(c, s, t, drift)
  const focus = s.hands.find((v) => v.slot === s.focus) ?? (s.focus === s.next.slot ? s.next : undefined)
  function weight(p: End, h: number) {
    const glow = max('state' in p && p.state === 'lost' ? 0.47 : 0, 0.24 + 0.76 * clamp(h))
    if (!focus) return glow
    if (focus.slot === p.slot) return 1
    const d = ((p.x - focus.x) ** 2 + (p.y - focus.y) ** 2) / (radius * radius)
    return clamp((0.58 + 0.72 / (1 + 13 * d)) * glow)
  }
  for (const p of s.hands) link(c, chamber, s, p, t, drift, weight(p, p.strength), pigment(p, s.sense))
  const pending = weight(s.next, s.sense === 'absence' ? 1 : 0.85)
  link(c, chamber, s, s.next, t, drift, pending, celadon)
  throat(c, s, t, drift, shape)
  const base = max(2, min(radius * 0.025, 8, (radius * 2.24) / max(12, s.hands.length))) * (1 + 0.95 * sparse(s))
  // A new bearing bisects an existing gap. Reduce the radius at just
  // this junction to avoid erasing the adjacent hand under the hollow.
  let empty = max(4.4, base)
  for (const p of s.hands) {
    const space = max(1.3, 0.36 * hypot(p.x - s.next.x, p.y - s.next.y))
    empty = min(empty, space)
    facet(c, s, p, weight(p, p.strength), pigment(p, s.sense), t, min(base, space))
  }
  facet(c, s, s.next, pending, celadon, t, empty)
  c.restore()
}
