import { ripples, type Ripple } from './name-call'

const { PI, sin, cos, max, min } = Math
const tau = PI * 2
type Ctx = CanvasRenderingContext2D

// A nearly transparent shell seen from within. Four ridges correspond to
// the four formants. Their phase follows the same clock as the call.
export function projectName(parts: Ripple[], motion: number, since: number, unnamed: boolean) {
  const glow = parts.map((r) => (since < r.at ? 0 : Math.exp(-6.4 * (since - r.at))))
  const swell = Math.max(...glow)
  const roll = motion * 0.058
  const pitch = -0.32 + 0.21 * sin(0.21 * motion)
  const cp = cos(pitch),
    sp = sin(pitch)
  const folds = parts.map((r, i) => ({
    wave: 2 + i,
    depth: (unnamed ? 0.018 : 0.028 + r.size * 0.081) + 0.17 * glow[i],
    offset: r.bend * tau + 0.49 * sin(motion * (0.11 + r.breath * 0.34) + i * 2.873),
    shift: 1.7 * (r.breath - 0.5),
  }))
  return (longitude: number, latitude: number) => {
    const band = sin(latitude)
    const open = cos(latitude)
    const a = longitude + 0.58 * band
    let r = 0.78 + 0.044 * sin(2 * motion - latitude * 3) + 0.07 * swell
    let y = band * 0.72
    for (const part of folds) {
      const f = part.wave * a + part.offset + band * part.shift
      r += part.depth * sin(f) * open
      y += part.depth * cos(f) * open
    }
    const x = cos(a + roll) * r * open
    const z = sin(a + roll) * r * open
    const d = cp * z - sp * y
    const scale = 3.25 / (3.65 - d)
    return { x: x * scale, y: (cp * y + sp * z) * scale, z: d }
  }
}

export function paintName(c: Ctx, w: number, h: number, name: string, motion: number, since: number) {
  const r = min(w * 0.47, h * 0.47)
  const parts = ripples(name)
  const at = projectName(parts, motion, since, !name.trim())
  c.clearRect(0, 0, w, h)
  c.save()
  c.translate(w / 2, h / 2)
  c.globalCompositeOperation = 'lighter'
  const glow = (x: number, y: number, r: number, rgb: string, k: number) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    for (const [d, v] of [
      [0, 1],
      [0.1, 0.66],
      [0.28, 0.21],
      [0.58, 0.066],
      [1, 0],
    ])
      g.addColorStop(d, 'rgba(' + rgb + ',' + k * v + ')')
    c.fillStyle = g
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  glow(0, 0, r * 1.42, '77,146,255', 0.15)
  const skip = w < 500 ? 2 : 1
  for (let i = 0; i < 146; i += skip) {
    const v = (i / 146 - 0.5) * PI
    const bright = i % 8 === 0
    const k = 0.48 + 0.52 * cos(v)
    c.beginPath()
    for (let j = 0; j <= 164; j++) {
      const pos = at((tau * j) / 164, v)
      c.lineTo(pos.x * r, pos.y * r)
    }
    c.lineWidth = bright ? 0.87 : 0.5
    c.strokeStyle =
      i % 8 < 6
        ? 'rgba(103,237,242,' + k * (bright ? 0.25 : 0.097) * skip + ')'
        : 'rgba(169,161,255,' + k * 0.13 * skip + ')'
    c.stroke()
  }
  const random = (n: number) => {
    const v = sin(n * 487.6) * 17374.004
    return v - Math.floor(v)
  }
  for (let i = 1; i < 3400; i += skip) {
    const a = random(i) * tau + motion * (0.09 + random(i + 1) * 0.25)
    const v = (random(i + 7) - 0.5) * 2.93
    const { x, y, z } = at(a, v)
    const l = i % 4 === 0 ? 1.1 + random(i + 3) * 0.65 : 1 + random(i + 3) ** 4 * 0.035
    const rad = (0.54 + random(i + 4)) * (1 + 0.52 * z)
    c.globalAlpha = max(0.035, (0.28 + 0.26 * z) * (l > 1.1 ? 0.43 : 1))
    c.fillStyle = i % 9 ? '#aeffff' : '#ffbb84'
    c.fillRect(x * r * l, y * r * l, rad, rad)
  }
  c.globalAlpha = 1
  for (const [i, part] of parts.entries()) {
    const pulse = since < part.at ? 0 : Math.exp(-6 * (since - part.at))
    const base = (i - 1.5) * 0.3 + (part.size - 0.5) * 0.15
    const az = motion * 0.13 + i * 2.4 + 0.42
    c.beginPath()
    for (let j = 0; j <= 150; j++) {
      const p = at((tau * j) / 150, base)
      c.lineTo(p.x * r, p.y * r)
    }
    c.strokeStyle = 'rgba(255,174,103,' + (0.26 + 0.58 * pulse) + ')'
    c.lineWidth = 0.85 + pulse * 2
    c.stroke()
    const pos = at(az, base)
    const x = pos.x * r,
      y = pos.y * r
    glow(x, y, 21 + pulse * r * 0.6, '255,148,73', 0.7 + pulse * 0.25)
    c.fillStyle = '#fff3da'
    c.beginPath()
    c.arc(x, y, 1.6 + 0.45 * pos.z + 2 * pulse, 0, tau)
    c.fill()
  }
  glow(0, 0, 0.16 * r, '100,242,236', 0.58)
  glow(0, 0, 0.039 * r, '241,253,255', 1)
  c.restore()
}
