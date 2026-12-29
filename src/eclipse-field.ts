import type { Cell } from './eclipse'

export interface EclipseFrame extends Cell {
  hands: number
  playback: number | null
}

const tau = Math.PI * 2
const clamp = (n: number) => Math.max(0, Math.min(1, n))
const between = (a: number, b: number, t: number) => a + (b - a) * t
function randomStream() {
  let seed = 34602
  return () => ((seed = (Math.imul(1664525, seed) + 1013904223) | 0) >>> 0) / 4294967296
}

// One deterministic field for both the granulated face and the magnetic
// loops. Build it once, then move the occluder independently of the texture.
function plasma() {
  const random = randomStream()
  const texture = document.createElement('canvas')
  const dim = (texture.width = texture.height = 920)
  const c = texture.getContext('2d')!
  const image = c.createImageData(dim, dim)
  const data = image.data
  const field = Float32Array.from({ length: 256 * 256 }, random)
  function noise(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y)
    const a = i & 255,
      b = (i + 1) & 255,
      r = (j & 255) * 256,
      s = ((j + 1) & 255) * 256
    return between(between(field[a + r], field[b + r], x - i), between(field[a + s], field[b + s], x - i), y - j)
  }
  const radius = dim / 5.6
  for (let j = 0, k = 0; j < dim; j++) {
    const y = (j - dim / 2) / radius
    for (let i = 0; i < dim; i++, k += 4) {
      const x = (i - dim / 2) / radius,
        r = Math.sqrt(x * x + y * y)
      if (r > 2.8) continue
      const sx = x * 6,
        sy = y * 6
      const curl = noise(sx, sy) + noise(sx * 2, sy * 2) * 0.5 + noise(sx * 6, sy * 6) * 0.25
      const grain = noise(sx * 14 + curl * 4, sy * 14 + curl * 2)
      const d = r - 1
      let light
      if (d <= 0) {
        const flame = noise(sx * 2 + curl, sy * 2 + curl) * 0.4 + grain * 0.6
        light = 0.86 + flame * 0.68 + 0.16 * curl - 0.12 * r + 0.45 * Math.exp(16 * d)
      } else {
        const a = Math.atan2(y, x) + 0.11 * Math.sin(x * 3 + y * 2) + 0.03 * curl
        const ca = Math.cos(a),
          sa = Math.sin(a)
        const jets =
          noise(ca * 7, sa * 7) * 0.6 + noise(ca * 32, sa * 32) * 0.55 + noise(ca * 130, sa * 130) * 0.45
        const mask = Math.max(0.1, 0.4 + 1.8 * jets * jets * jets)
        light =
          (1.6 * Math.exp(-d * 70) +
            (0.16 + 0.65 * curl) * mask * Math.exp(-d * (6 + 3 * sa * sa)) +
            (0.11 + 0.2 * ca * ca) * mask * Math.exp(-d * 2.1)) *
          (0.81 + 0.28 * grain)
      }
      const n = Math.max(0, light * (1 + 0.075 * (random() - 0.5)))
      const opacity = clamp(n * 2)
      const energy = n / Math.max(0.0001, opacity)
      data[k] = 408 * energy
      data[k + 1] = energy * (137 + 79 * n)
      data[k + 2] = energy * (44 + 57 * n + 26 * n * n)
      data[k + 3] = 255 * opacity * clamp((2.8 - r) * 1.4)
    }
  }
  c.putImageData(image, 0, 0)
  c.setTransform(radius, 0, 0, radius, dim / 2, dim / 2)
  c.globalCompositeOperation = 'lighter'
  // Filaments emerge from and fall back on paired poles.
  for (let i = 0; i < 72; i++) {
    const spread = 0.03 + random() * 0.22
    const rise = 0.025 + random() ** 3 * 0.72
    const tilt = (random() - 0.5) * 0.6
    c.save()
    c.rotate(random() * tau)
    for (let j = 0; j < 70; j++) {
      const push = rise * (1 + j / 200 + 0.06 * random())
      const edge = spread * (0.86 + random() * 0.3)
      c.lineWidth = 0.002 + random() * 0.005
      c.strokeStyle = 'rgba(255,116,56,' + (0.015 + random() * 0.07) / (1 + rise * 8) + ')'
      c.beginPath()
      c.moveTo(0.9, edge)
      c.bezierCurveTo(1 + push, edge + tilt, 1 + push * 1.1, -edge + tilt, 0.89, -edge)
      c.stroke()
    }
    c.restore()
  }
  return texture
}

let sun: HTMLCanvasElement | undefined
function disk(c: CanvasRenderingContext2D, x: number, y: number, r: number, style: string | CanvasGradient) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = style
  c.fill()
}

function flare(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
  c.save()
  c.translate(x, y)
  c.globalCompositeOperation = 'lighter'
  for (const [width, height] of [
    [0.92, 0.85],
    [1.8, 0.022],
    [0.18, 0.18],
    [0.025, 0.52],
  ]) {
    c.save()
    c.scale(width * s, height * s)
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, '#ffffdf')
    g.addColorStop(0.1, '#ffda95a0')
    g.addColorStop(0.4, '#ed8d3c44')
    g.addColorStop(1, '#ff9e3e00')
    disk(c, 0, 0, 1, g)
    c.restore()
  }
  c.restore()
}

export function paintEclipse(canvas: HTMLCanvasElement, frame: () => EclipseFrame, still: boolean) {
  const c = canvas.getContext('2d')
  if (!c) return
  const texture = (sun ??= plasma())
  const rand = randomStream()
  const stars = Array.from({ length: 940 }, () => [rand(), rand(), rand(), rand()])
  let last = 0,
    position = -1,
    id = 0
  let size = 0,
    w = 0,
    h = 0,
    scale = 1
  function draw(now: number) {
    if (!c || document.hidden || !size) return
    const f = frame()
    const rest = f.state === 'rest'
    const current = f.motors[0] + f.motors[1] + f.motors[2]
    const workload = clamp(current / Math.max(1, f.hands))
    const life = f.playback
    const target =
      life !== null
        ? still
          ? 0
          : 0.56 * (1 - clamp(life / 0.67)) ** 2
        : rest
          ? 0
          : f.state === 'lost'
            ? 0.71
            : f.state === 'danger'
              ? 0.99
              : 0.16 + 0.8 * workload
    if (position < 0 || still) position = target
    else position = between(position, target, 1 - Math.exp(-Math.max(0, now - last) / 160))
    const phase = still ? 0 : now * 0.00012
    last = now
    c.setTransform(scale, 0, 0, scale, 0, 0)
    c.clearRect(0, 0, w, h)
    for (const [x, y, r, a] of stars) {
      const bright = 0.1 + 0.54 * r * r * (0.71 + 0.29 * Math.sin(phase * 6 + a * 18))
      c.fillStyle = 'rgba(224,220,208,' + bright + ')'
      c.fillRect(x * w, y * h, 0.45 + a, 0.45 + a)
    }
    c.setTransform(scale * size, 0, 0, scale * size, scale * w * 0.5, scale * h * 0.5)
    c.globalCompositeOperation = 'lighter'
    c.save()
    c.rotate(-0.32 + 0.018 * Math.sin(phase))
    c.drawImage(texture, -2.8, -2.8, 5.6, 5.6)
    c.restore()
    c.globalCompositeOperation = 'source-over'
    const dx = position * 0.92,
      dy = -position * 0.39
    const shade = c.createRadialGradient(dx - 0.96, dy + 0.4, 0, dx - 0.96, dy + 0.4, 2)
    shade.addColorStop(0, '#321b16')
    shade.addColorStop(0.24, '#0c090b')
    shade.addColorStop(0.68, '#030509')
    shade.addColorStop(0.99, '#060e15')
    shade.addColorStop(1, '#18303b')
    disk(c, dx, dy, 1.001, shade)
    c.lineWidth = 0.005
    c.strokeStyle = '#9edcf339'
    c.stroke()
    // Diamond contact on the upper limb at the last instant of occultation.
    const edge = Math.acos(position * 0.5) + 0.4
    flare(c, Math.cos(edge), -Math.sin(edge), 0.09 + 0.34 * (1 - clamp(position * 2)))
    if (position < 0.08) flare(c, -0.42, 0.91, (0.08 - position) * 2 + 0.01)
    c.lineWidth = 1 / size
    const accent = f.state === 'danger' ? '#ff9274' : f.state === 'lost' ? '#acc8e0' : '#ffdfa9'
    const total = Math.min(64, f.hands)
    const lit = Math.round(workload * total)
    for (let i = 0; i < total; i++) {
      const theta = ((i + 0.5) / total) * tau - Math.PI * 0.5
      const active = i < lit
      const tone = f.state === 'danger' || f.state === 'lost' ? accent : active ? '#ffc685' : '#bad8eb'
      c.save()
      c.rotate(theta)
      c.strokeStyle = tone + 'ab'
      c.beginPath()
      c.moveTo(1.325, 0)
      c.lineTo(1.35 + (active ? 0.1 + Math.sin(phase * 9 + i) * 0.04 : 0), 0)
      c.stroke()
      disk(c, 1.305, 0, active ? 0.024 : 0.015, '#0a0b0fb5')
      disk(c, 1.305, 0, active ? 0.014 : 0.009, tone)
      c.restore()
    }
    c.lineWidth = 0.65 / size
    if (f.state === 'lost') c.setLineDash([0.04, 0.08])
    for (let i = 0; i < 3; i++) {
      const r = 1.53 + i * 0.088
      c.beginPath()
      c.arc(0, 0, r, 0, tau)
      c.strokeStyle = accent + (f.state === 'danger' ? 'cb' : '51')
      c.stroke()
      const n = f.motors[i]
      if (n) {
        const a = (i === 1 ? -1 : 1) * phase * (1 + i * 0.55) + 2.9 * i
        c.beginPath()
        c.arc(0, 0, r, a, a + 0.38)
        c.strokeStyle = accent + 'b3'
        c.stroke()
        disk(c, Math.cos(a) * r, Math.sin(a) * r, 0.016, accent)
      }
    }
    c.setLineDash([])
  }
  function tick(now: number) {
    if (still) return
    if (now - last >= 40) draw(now)
    id = requestAnimationFrame(tick)
  }
  function resize() {
    w = canvas.clientWidth
    h = canvas.clientHeight
    scale = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(2600000 / (w * h || 1)))
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    size = Math.min(w * 0.276, h * 0.272)
    draw(performance.now())
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  const visible = () => draw(performance.now())
  document.addEventListener('visibilitychange', visible)
  resize()
  tick(performance.now())
  return {
    redraw: () => {
      if (still) draw(performance.now())
    },
    dispose: () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', visible)
      cancelAnimationFrame(id)
    },
  }
}
