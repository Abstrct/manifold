import { hearts, beatAt, ease, saturate, seats, duration } from './awakening-time'
// A magnetic surface traced in cylindrical coordinates. The winding count,
// depth of the pleats, aperture and perspective vary independently.
type Ink = CanvasRenderingContext2D
type Layer = HTMLCanvasElement
const { cos, sin, pow, PI, exp, sqrt, min, max } = Math,
  tau = PI * 2
function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
const cold = ['#7deee5', '#588ddd', '#50d6db', '#d8fff0', '#43a4bd', '#459bed']
const gold = ['#ff9947', '#eb4d2a', '#ffba72', '#fff1be', '#ed7640', '#ff6148']
function aura(c: Ink, x: number, y: number, r: number, hue: string, v: number) {
  if (v <= 0 || r <= 0) return
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, hue)
  g.addColorStop(0.093, hue + '96')
  g.addColorStop(0.3, hue + '43')
  g.addColorStop(0.64, hue + '10')
  g.addColorStop(1, hue + '00')
  c.fillStyle = g
  c.globalAlpha = min(1, v)
  c.fillRect(x - r, y - r, r * 2, r * 2)
}
function spark(c: Ink, x: number, y: number, r: number, pal: string[], v: number) {
  if (v < 0.002) return
  aura(c, x, y, 21 * r, pal[2], v * 0.39)
  aura(c, x, y, 6 * r, pal[0], v * 0.88)
  aura(c, x, y, 2.7 * r, pal[3], v)
  c.fillStyle = '#fffef6'
  c.globalAlpha = min(1, v)
  c.beginPath()
  c.arc(x, y, r * 0.68, 0, tau)
  c.fill()
}
function stroke(c: Ink, color: string, v: number, w: number) {
  c.globalAlpha = min(1, v)
  c.lineWidth = w
  c.strokeStyle = color
  c.stroke()
}
function surface(w: number, h: number) {
  const image = document.createElement('canvas')
  image.width = w
  image.height = h
  const ink = image.getContext('2d')!
  ink.globalCompositeOperation = 'lighter'
  ink.translate(w / 2, h / 2)
  return { image, ink }
}
// The halo is built from two translucent basins. Threads turn over the
// rim at different angles, so near tangencies appear as bright ridges.
function silk(warm: boolean, veil: boolean) {
  const { image, ink: c } = surface(2048, 1536)
  c.scale(1.92, 1.92)
  const rand = random(warm ? 511 : 55),
    p = warm ? gold : cold
  if (warm) c.rotate(PI)
  for (let row = 0; row < (veil ? 7 : 11); row++) {
    const base = row * 0.52 + (warm ? 0.54 : 0)
    for (let f = 0; f < 59; f++) {
      const a = f / 58,
        t = a + row,
        off = rand() * 0.6
      const col = p[(row + Math.floor(rand() * 3)) % p.length]
      c.beginPath()
      let ox = 0,
        oy = 0
      for (let j = 0; j <= 338; j++) {
        const u = j / 338,
          b = u * PI * 1.34 + PI * 0.38
        const s = sin(u * PI)
        const phi = b * 2.8 + base + sin(2 * b + base) * 0.87 + a * 0.94
        const z = (0.62 + 0.34 * sin(b * 3 + 0.5)) * sin(phi) + 0.32 * cos(1.6 * b + t)
        const rib = (veil ? 40 : 56) * cos(phi) + sin(4 * b + base) * 19 + sin(b * 7 + t * 0.61) * 7
        const r = (veil ? 236 : 250) + rib + 16 * cos(b * 2 + t * 0.43) + a * 6 + off
        const x0 = r * cos(b) + 27 * sin(phi - b),
          y0 = r * sin(b) * 0.756 + 42 * z
        const scale = 1 / (1 - 0.21 * z)
        const x = x0 * scale * (1.05 + 0.06 * cos(base)),
          y = y0 * scale - 22 * cos(b) + 6 * cos(t * 0.3)
        c.lineTo(x, y)
        if (rand() < 0.25 * s) {
          const mist = rand() ** 4 * 33 + 1.3
          c.globalAlpha = (0.045 + rand() ** 4 * 0.53) * s
          c.fillStyle = rand() > 0.87 ? p[3] : col
          const sz = 0.33 + rand() ** 4 * 1.45
          c.fillRect(x + mist * (rand() - 0.5), y + mist * (rand() - 0.5), sz, sz)
        }
        if (j > 0 && rand() < 0.022 * s) {
          c.globalAlpha = rand() * 0.5 * s
          c.fillStyle = p[3]
          c.fillRect((x + ox) / 2, (y + oy) / 2, 0.62, 0.65)
        }
        ox = x
        oy = y
      }
      stroke(c, col, (veil ? 0.014 : 0.026) + 0.049 * rand() ** 3, 0.38 + rand() * 0.44)
    }
  }
  // Omit open ends, leaving a long soft overlap at the poles.
  c.globalCompositeOperation = 'destination-in'
  const fade = c.createLinearGradient(-145, 0, 155, 0)
  fade.addColorStop(0, '#000')
  fade.addColorStop(0.6, '#0009')
  fade.addColorStop(1, '#0000')
  c.globalAlpha = 1
  c.fillStyle = fade
  c.fillRect(-540, -410, 1080, 820)
  return image
}
function sky() {
  const { image, ink: c } = surface(2320, 1490),
    rand = random(961)
  c.scale(2, 2)
  for (let i = 0; i < 14800; i++) {
    const x = (rand() - 0.5) * 1160,
      y = (rand() - 0.5) * 745
    const d = sqrt(x * x + y * y),
      v = (0.085 + rand() ** 5 * 0.66) * ease((d - 65) / 163),
      p = x > 0 ? gold : cold
    if (i % 104 === 0) aura(c, x, y, rand() * 16, p[0], v * 0.85)
    c.globalAlpha = v
    c.fillStyle = p[i % 6]
    const sw = 0.28 + rand() ** 9 * 1.1
    c.fillRect(x, y, sw, sw)
  }
  for (let i = 0; i < 2200; i++) {
    const a = rand() * tau,
      b = 213 + rand() ** 0.8 * 292
    const x = b * cos(a),
      y = sin(a) * b * 0.75 + x * 0.11 + sin(x / 65) * 27
    const pal = x > 0 ? gold : cold
    aura(c, x, y, 12 + rand() ** 3 * 110, pal[i % 6], 0.003 + rand() * 0.01)
  }
  // Taper dust at the edges of the cached plane on long, narrow screens.
  c.globalCompositeOperation = 'destination-in'
  const g = c.createLinearGradient(0, -372, 0, 372)
  for (const [key, col] of [
    [0, '#0000'],
    [0.16, '#000'],
    [0.84, '#000'],
    [1, '#0000'],
  ] as const)
    g.addColorStop(key, col)
  c.globalAlpha = 1
  c.fillStyle = g
  c.fillRect(-580, -373, 1160, 746)
  const span = c.createLinearGradient(-580, 0, 580, 0)
  span.addColorStop(0, '#0000')
  span.addColorStop(0.15, '#000')
  span.addColorStop(0.85, '#000')
  span.addColorStop(1, '#0000')
  c.fillStyle = span
  c.fillRect(-580, -373, 1160, 746)
  return image
}
let layers: Layer[] | undefined
function heavens(c: Ink, t: number, mag: number, light: number, px: number, py: number) {
  const bank = layers!
  c.save()
  c.translate(px * 7, py * 5)
  c.rotate(sin(t * 0.071) * 0.058)
  c.scale(mag, mag)
  for (let i = 1; i <= 4; i++) {
    const warm = i % 2 === 0,
      side = warm ? 1 : -1,
      veil = i > 2
    c.save()
    c.translate(px * side * 8, py * side * 4)
    c.rotate(side * (veil ? 0.183 : -0.107) * sin(t * 0.18 + i * 0.63))
    const radius = 1 + sin(t * 0.39 + i) * 0.043
    c.scale(radius, 1 + sin(0.31 * t + i) * 0.067)
    c.globalAlpha = light * (veil ? 0.53 : 0.84)
    c.drawImage(bank[i], -533.33, -400, 1066.66, 800)
    c.restore()
  }
  for (let i = 0; i < 64; i++) {
    const a = t * (i % 3 === 0 ? -0.024 : 0.017) + i * 2.4
    const r = 224 + 41 * sin(t * 0.36 + i) + 12 * cos(a * 5)
    const x = cos(a) * r * 1.14,
      y = sin(a) * r * 0.83 + 23 * sin(3 * a - t * 0.18)
    spark(c, x, y, i % 6 === 0 ? 1.6 : 0.78, x > 0 ? gold : cold, light * (0.52 + 0.43 * sin(i + t * 0.9)))
  }
  c.restore()
}
function web(c: Ink, t: number, r: number, strength: number, ready: boolean) {
  // 33 moving ribbons. The projected depth affects both size and colour.
  const rand = random(471)
  for (let k = 0; k < 33; k++) {
    const p = (k * tau) / 33,
      w = sin(p + t * 0.22)
    c.beginPath()
    let last = false
    for (let i = 0; i <= 190; i++) {
      const a = (i / 190) * tau
      const b = p + t * 0.255 + sin(a * 2 - t * 0.31) * 1.8 + a * 3
      const z = sin(b),
        d = (r * (1 + cos(b) * 0.235)) / (1 - 0.126 * z)
      const x = cos(a) * d * 1.14 + z * r * 0.055
      const y = sin(a) * d * (ready ? 0.71 : 0.8) + r * (0.13 * z + 0.08 * sin(a * 3 + t * 0.29))
      if (!last) c.moveTo(x, y)
      else c.lineTo(x, y)
      last = true
      if (rand() < 0.071) {
        c.fillStyle = x > 0 ? gold[3] : cold[3]
        c.globalAlpha = strength * (0.08 + rand() * 0.44)
        c.fillRect(x, y, 1.15, 1.15)
      }
    }
    stroke(c, k % 3 === 1 ? '#fff3cc' : '#97ebf3', (0.068 + 0.044 * w) * strength, 0.58)
  }
}
function node(c: Ink, x: number, y: number, r: number, pal: string[], v: number, t: number) {
  if (v < 0.002 || r <= 0) return
  c.save()
  c.translate(x, y)
  c.rotate(t * 0.17)
  for (let i = 0; i < 7; i++) {
    c.beginPath()
    c.ellipse(0, 0, r * (1.25 + i * 0.12), r * (0.64 + 0.34 * cos(i * 2 + t)), t * 0.16 + i * 1.47, 0, tau)
    stroke(c, pal[i % 6], v * 0.48, 0.54)
  }
  c.restore()
  spark(c, x, y, r * 0.22, pal, v)
}
function awakening(c: Ink, t: number, px: number, py: number) {
  const pulse = beatAt(t)
  const opening = ease((t - 0.68) / 0.52)
  const spread = ease((t - 6.91) / 9.22)
  const whole = ease((t - 14.66) / 3.35)
  const dark = ease((t - 22.92) / 1.78)
  const first = opening * (1 - ease((t - 9) / 5))
  const wake = ease((t - 29.28) / 0.24)
  const lit = 1 - dark
  const movement = t * 0.49 + 2.2
  if (first > 0) {
    const r = 1 + ease((t - 0.79) / 3.3) * 0.58
    aura(c, -28, 0, (190 + 70 * pulse) * r, cold[2], 0.33 * first)
    for (let j = 0; j < 2; j++) {
      const q = seats[j]
      const life = ease((t - q.start) / 0.62) * first
      if (!life) continue
      const x = (j === 0 ? -1 : 1) * ease((t - 1.75) / 2.8) * 116
      const y = j === 0 ? -10 : 10
      c.save()
      c.translate(x, y)
      c.scale(0.4 + life * 0.1 + pulse * 0.045, 0.55 + life * 0.12)
      c.rotate((j === 0 ? 1 : -1) * t * 0.1)
      c.globalAlpha = life * 0.92
      c.drawImage(layers![j === 0 ? 1 : 2], -533, -400, 1066, 800)
      c.restore()
      for (const at of hearts) {
        const a = (t - at) / 1.64
        if (a <= 0 || a >= 1 || at < q.start) continue
        c.beginPath()
        c.arc(x, y, 13 + 155 * sqrt(a), 0, tau)
        stroke(c, (j ? gold : cold)[3], life * (1 - a) ** 2 * 0.53, 0.65)
      }
      node(c, x, y, 22 + pulse * 13, j ? gold : cold, life, t)
    }
  }
  if (t >= 8) {
    const mag = 0.79 + spread * 0.25 + sin(t * 0.7) * 0.036 + pulse * 0.035
    if (whole * lit > 0.001) {
      heavens(c, movement, mag * (0.85 + 0.09 * whole), whole * lit * 0.88, px, py)
      web(c, movement, 177 * mag, whole * lit, false)
    }
    const expansion = ease((t - 7.7) / 2.6)
    const rare = 1 - ease((t - 26.4) / 2.5)
    const radius = (134 + 112 * spread) * mag
    const fragment = saturate((t - 22.8) / 4.18)
    const progress = 1 - ease((t - 15.5) / 4.4)
    for (let j = 0; j < 33; j++) {
      const v = seats[j],
        d = t - v.start
      if (d < 0) continue
      const emerge = ease(d / 0.84),
        ripple = exp(-d * 2.23),
        a = v.angle
      const z = sin(a * 3 + movement + j * 1.178) * progress * 0.77 + cos(t * 0.33 + a * 2) * 0.21
      const size = 1 / (1 - 0.44 * z)
      const th = a + progress * (1 - emerge) * 1.77
      const span = radius * size * (0.28 + 0.72 * emerge) * (1 + fragment * (0.19 + (j % 4) * 0.45))
      const x = cos(th) * span,
        y = sin(th) * span * 0.78 + 37 * z * progress
      const pal = x > 0 ? gold : cold
      const bright = expansion * (1 - dark * 0.66) * rare * min(1, d * 11)
      if (!bright) continue
      const shine = sin(t * 1.1 + j * 2.3) * 0.17 + 0.79
      for (let l = 0; l < 7; l++) {
        c.beginPath()
        c.moveTo(0, 0)
        c.bezierCurveTo(
          -y * 0.9,
          x * 0.76,
          x * 1.15 - y * 0.46 + 17 * cos(l / 5 + t + j),
          y * 1.1 + x * 0.43 + 19 * sin(l / 3 + t + j),
          x,
          y,
        )
        stroke(c, pal[l % 6], bright * lit * (0.103 + ripple * 0.31), 0.7)
      }
      const o = 4.6 + 6 * ripple + (0.6 + pulse * 1.25) * whole
      node(c, x, y, o * size, pal, bright * shine, t * 0.85 + j)
      spark(c, x, y, size * (0.94 + 4 * ripple + 1.28 * pulse), pal, bright)
    }
  }
  const core = opening * ease((t - 7.5) / 3) * lit + 0.13 * dark + wake * 0.62
  spark(c, 0, 0, (3 + 5 * pulse) * (0.81 + wake * 0.25), cold, core)
  if (wake) {
    const dt = t - 29.5
    aura(c, 0, 0, 135 + dt * 74, cold[2], 0.22 * wake)
    for (let i = 0; i < 3; i++) {
      const s = (dt - 0.5 * i) / 2.55
      if (s > 0 && s < 1) {
        c.beginPath()
        c.arc(0, 0, 9 + 196 * sqrt(s), 0, tau)
        stroke(c, cold[3], (1 - s) * 0.65, 0.78)
      }
    }
    heavens(c, t, 0.37 + ease(dt / 3) * 0.48, ease(dt / 2.7) * 0.55, px, py)
  }
}
export function drawAwakening(
  el: HTMLCanvasElement,
  time: number,
  ready: boolean,
  px = 0,
  py = 0,
  still = false,
  pose = 0,
) {
  const c = el.getContext('2d', { alpha: false })!
  if (!layers) layers = [sky(), silk(false, false), silk(true, false), silk(false, true), silk(true, true)]
  const w = el.width,
    h = el.height
  const unit = min(w / (w / h < 0.85 ? 567 : 854), h / 610)
  const t = still
    ? ready
      ? 0
      : time < 0.8
        ? 0
        : time < 4.17
          ? 3.15
          : time < 8.6
            ? 6.6
            : time < 16.6
              ? 13.8
              : time < 23.8
                ? 18.3
                : time < 29.45
                  ? 26
                  : 31.2
    : time
  const light = ready ? 1 : still ? 0 : 1 - ease(t / 0.75)
  const depth = ready ? 1 : 0.1 + ease((t - 0.84) / 13) * 0.9 - ease((t - 23) / 1.62) * 0.89
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
  c.fillStyle = '#020509'
  c.fillRect(0, 0, w, h)
  c.save()
  c.translate(w / 2, h * 0.441)
  c.scale(unit, unit)
  c.globalCompositeOperation = 'lighter'
  c.globalAlpha = min(1, depth + light)
  c.drawImage(layers[0], -580 + px * 10, -372 + py * 12, 1160, 745)
  if (light > 0) {
    const mag = 1 + (1 - light) * 0.56
    heavens(c, t + pose, mag, light, px, py)
    web(c, t + pose, 216 * mag, light * 0.94, true)
    c.save()
    c.scale(1, 0.11)
    aura(c, -249, -30, 273, cold[1], 0.26 * light)
    aura(c, 236, -30, 258, gold[1], 0.22 * light)
    c.restore()
    c.globalCompositeOperation = 'source-over'
    c.scale(1, 0.633)
    const shadow = c.createRadialGradient(0, 0, 65, 0, 0, 224)
    shadow.addColorStop(0, '#020509')
    shadow.addColorStop(0.62, '#020509e1')
    shadow.addColorStop(1, '#02050900')
    c.globalAlpha = light
    c.fillStyle = shadow
    c.fillRect(-226, -226, 452, 452)
  }
  if (!ready && t > 0.68) {
    c.globalCompositeOperation = 'lighter'
    awakening(c, t, px, py)
  }
  c.restore()
  if (!ready && time > duration - 0.58) {
    c.fillStyle = '#020509'
    c.globalAlpha = ease((time - duration + 0.58) / 0.58)
    c.fillRect(0, 0, w, h)
  }
}
