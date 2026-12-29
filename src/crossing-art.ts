import { fraction, gate, type Run, type Passage } from './crossing'

type Ink = CanvasRenderingContext2D
const { sin, cos, PI, pow, min, max, abs, sqrt } = Math,
  tau = PI * 2
const frost = ['#63e4cb', '#58d4ff', '#98ffe9', '#9794ff', '#78f2f4']
const light = ['#ffba54', '#ffa060', '#ffe8ad', '#ff783e', '#ffdb9c']
const pain = ['#ff262e', '#ff5043', '#ff388a', '#ff6540', '#ff434a']
function layer(w: number, h = w) {
  const image = document.createElement('canvas')
  image.width = w
  image.height = h
  const c = image.getContext('2d')!
  c.translate(w / 2, h / 2)
  c.globalCompositeOperation = 'lighter'
  return { image, c }
}
function halo(c: Ink, x: number, y: number, r: number, col: string, a: number) {
  if (a <= 0.001 || r <= 0.1) return
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, col)
  g.addColorStop(0.08, col + 'a0')
  g.addColorStop(0.27, col + '41')
  g.addColorStop(0.6, col + '10')
  g.addColorStop(1, col + '00')
  c.globalAlpha = min(1, a)
  c.fillStyle = g
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
}
function gleam(c: Ink, x: number, y: number, r: number, col: string, a = 1) {
  halo(c, x, y, 20 * r, col, a * 0.37)
  halo(c, x, y, 6 * r, col, a)
  halo(c, x, y, 2.8 * r, '#fffadc', a)
  c.globalAlpha = a
  c.fillStyle = '#fffcec'
  c.beginPath()
  c.arc(x, y, 0.64 * r, 0, tau)
  c.fill()
}
function line(c: Ink, col: string, a: number, w: number) {
  c.strokeStyle = col
  c.lineWidth = w
  c.globalAlpha = min(1, max(0, a))
  c.stroke()
}
function lay(c: Ink, image: HTMLCanvasElement, w: number, a: number) {
  c.globalAlpha = min(1, max(0, a))
  c.drawImage(image, -w / 2, (-w * image.height) / image.width / 2, w, (w * image.height) / image.width)
}
// Two caustic sheets, pleated and seen edge-on, with a second, much thinner
// filament folded through their wake. Precompute instead of blurring each frame.
function horizon() {
  const { image, c } = layer(2400, 1540),
    rand = fraction(724)
  c.scale(1.5, 1.5)
  halo(c, -270, -105, 580, '#385dfd', 0.55)
  halo(c, 295, 60, 560, '#8a39bd', 0.49)
  halo(c, 0, 0, 385, '#6b8aff', 0.52)
  for (let i = 0; i < 12500; i++) {
    const x = rand() * 1600 - 800,
      y = (rand() - 0.5) * 1000
    const d = rand() ** 5
    if (i % 109 === 0) gleam(c, x, y, 0.9, frost[i % 5], 0.7)
    c.fillStyle = frost[i % 5]
    c.globalAlpha = 0.05 + d * 0.72
    c.fillRect(x, y, 0.4 + d, 0.4 + d)
  }
  for (const side of [-1, 1]) {
    const col =
      side < 0 ? ['#39aba8', '#4892ee', '#6993fa', '#9962ef'] : ['#c586fc', '#9161fd', '#5689fa', '#d65ba3']
    for (let k = 0; k < 555; k++) {
      const z = rand(),
        p = rand() - 0.5,
        v = rand(),
        h = (z - 0.5) * 130
      c.beginPath()
      for (let j = 0; j < 215; j++) {
        const u = j / 214,
          a = 3.75 * u + 0.8 * z
        const x = side * (3 + u * 867)
        const y =
          (55 * sin(5 * u + z * 0.62) +
            32 * cos(10 * u + 0.6 + z) +
            9 * sin(26 * u + z) +
            h * (0.25 + u) +
            46 * cos(a + 1.3) * sin(6 * z + u * 4) +
            p * 12 +
            u * 20) *
            -side +
          40 * sin(5 * u + z) * u
        const yy = (y - 10 + v * 5 * cos(22 * u)) * min(1, u * 16)
        c.lineTo(x, yy)
        if (rand() < 0.06) {
          c.fillStyle = col[k % 4]
          c.globalAlpha = 0.08 + rand() * 0.48
          const b = rand() ** 7 * 1.12 + 0.35
          c.fillRect(x + rand() * 5, yy + (rand() - 0.5) * rand() * 123, b, b)
        }
      }
      line(c, col[k % 4], 0.011 + v * 0.044, 0.28 + v * 0.46)
    }
  }
  return image
}
// Each passage has two silhouettes. A scalloped sunflower turns into
// saw teeth. The outer filaments curl back around the openings.
function aperture(hurt: boolean) {
  const { c, image } = layer(1460),
    rand = fraction(hurt ? 345 : 721),
    colors = hurt ? pain : light
  c.scale(2, 2)
  const n = hurt ? 23 : 12
  for (let j = 0; j < 175; j++) {
    const u = rand(),
      z = rand() - 0.5,
      d = rand() - 0.5
    c.beginPath()
    for (let i = 0; i <= 1100; i++) {
      const a = (i * tau) / 1100
      const w = ((a * n) / tau + 1 + 0.14 * z + u * 0.095) % 1
      const tooth = hurt ? pow(w, 5) : 0.5 + 0.5 * sin(w * tau)
      const r =
        201 +
        d * 5 +
        (hurt ? 40 * z + tooth * (z * 26 - 93 * u) : 10 * z + u * tooth * 44 + 10 * sin(3 * a + u * 5))
      const t = a + 0.045 * sin(n * a + u * 2) * z + (hurt ? tooth * 0.045 : 0.056 * u)
      const x = cos(t) * r,
        y = sin(t) * r
      c.lineTo(x, y)
      if (rand() < 0.072) {
        const f = 0.45 + rand() ** 5 * 1.8
        const q = 1 + (rand() - 0.4) * rand() * 0.45
        c.globalAlpha = rand() * 0.55
        c.fillStyle = colors[j % 5]
        c.fillRect(x * q, y * q, f, f)
      }
    }
    line(c, colors[j % 5], 0.018 + rand() ** 2 * 0.085, 0.44 + rand() * 0.64)
  }
  for (let j = 0; j < n; j++) {
    const a = ((j + 0.25) * tau) / n,
      x = cos(a) * 210,
      y = sin(a) * 210
    halo(c, x, y, 148, colors[j % 5], 0.25)
    if (!hurt) gleam(c, x, y, 3.7, colors[j % 5], 0.98)
    else {
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(cos(a + 0.04) * 132, sin(a + 0.04) * 132)
      line(c, '#ff9473', 0.52, 1.35)
    }
  }
  return image
}
// The last flight becomes a personal seal. Each barb of the seal belongs to
// one gate. Where a hand folded, its barb points back toward the centre.
export function seal(c: Ink, marks: Passage['marks'], radius: number, t: number) {
  if (!marks.length) return
  c.save()
  c.scale(radius / 100, radius / 100)
  c.rotate(t * 0.044)
  const rand = fraction(15832)
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i],
      out = m === 'caught' || m === 'torn' || m === 'shared',
      hurt = m === 'torn' || m === 'missed'
    const col = hurt ? pain : out ? light : frost
    const r = (out ? 105 : 42) + 7 * sin(i * 3.39 + t * 0.56)
    c.save()
    c.rotate((i * tau) / marks.length)
    for (let j = 0; j < 29; j++) {
      const d = rand(),
        y = (d - 0.5) * 9
      c.beginPath()
      c.moveTo(0, -r)
      c.bezierCurveTo(54 * d, y - 84, 35 - y, -60, 69 + 9 * d, -20 - d * 21)
      c.bezierCurveTo(64, 26, 8 + y, 0, 0, -r)
      line(c, col[j % 5], 0.055, 0.44)
    }
    gleam(c, 0, -r, 1.85, col[i % 5])
    c.restore()
  }
  c.restore()
}
let sky: HTMLCanvasElement | undefined, rose: HTMLCanvasElement | undefined, thorns: HTMLCanvasElement | undefined
export function drawCrossing(
  canvas: HTMLCanvasElement,
  r: Run,
  t: number,
  lift: number,
  quiet: boolean,
  last?: Passage,
) {
  const c = canvas.getContext('2d')!,
    w = canvas.width,
    h = canvas.height
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
  c.fillStyle = '#03040b'
  c.fillRect(0, 0, w, h)
  const rest = r.phase === 'rest',
    over = r.phase === 'over',
    choice = r.phase === 'choice',
    echo = r.phase === 'echo'
  const s = min(h / 743, w / 880) * 1.04
  const u = min(r.time / r.span, 1),
    mark = r.marks.at(-1)
  const red = mark === 'torn',
    burst = echo && !quiet ? max(0, 1 - r.time * 1.55) : 0
  const open = rest ? 0.62 + 0.14 * sin(t * 1.05) : over ? 0.52 : lift
  const storm = gate(r) === 'storm'
  const a = quiet ? 0 : t
  c.save()
  c.translate(w / 2, h * (rest || over ? 0.343 : 0.44))
  c.scale(s, s)
  c.globalCompositeOperation = 'lighter'
  sky ??= horizon()
  c.save()
  c.rotate(0.14 * sin(0.15 * a) - 0.215)
  lay(c, sky, max((w / s) * 1.23, 1660), 0.93)
  c.restore()
  const rand = fraction(r.seed)
  const zoom = rest || over ? 0.052 : 0.211
  for (let i = 0; i < 635; i++) {
    const b = rand() * tau,
      z = (rand() + a * zoom) % 1,
      q = rand(),
      d = 63 + (q * 180 + 180) * z * z
    const x = cos(b) * d * 2.13,
      y = sin(b) * d * 1.42
    const length = 1 + (0.015 + open * 0.06) * z * z
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x * length, y * length)
    line(c, frost[i % 5], sin(z * PI) * (0.22 + q * 0.4), 0.58 + z * q * 1.5)
  }
  // A cold crescent with a hot rim. Occult the star plane behind the moon.
  const radius = rest || over ? 68 : 48
  halo(c, 0, 0, radius * 4.4, '#5488ff', 0.58)
  c.globalCompositeOperation = 'source-over'
  const shade = c.createRadialGradient(-18, -24, 0, 0, 0, radius)
  shade.addColorStop(0, '#04030b')
  shade.addColorStop(0.86, '#080b22')
  shade.addColorStop(1, '#2a3060')
  c.fillStyle = shade
  c.globalAlpha = 1
  c.beginPath()
  c.arc(0, 0, radius, 0, tau)
  c.fill()
  c.globalCompositeOperation = 'lighter'
  c.save()
  c.rotate(0.24 * sin(0.4 * a) + 0.32)
  for (let j = 0; j < 21; j++) {
    c.beginPath()
    c.arc(-1 - j * 0.041, -1.7, radius + j * 0.17, 0.83, 3.56)
    line(c, '#bdf4ff', 0.14, 0.98)
  }
  gleam(c, -radius * 0.78, radius * 0.6, 3.7, '#68caff')
  c.restore()
  if ((rest && last) || over) seal(c, over ? r.marks : last!.marks, 145, a)
  if (r.phase === 'approach' || choice) {
    const v = quiet ? 0.91 : 1 / (3.7 - 2.7 * u)
    const target = quiet ? 1 : min(1, 0.34 + u * 2.8)
    c.save()
    c.rotate(a * (storm ? -0.22 : 0.166))
    if (storm || choice) {
      thorns ??= aperture(true)
      lay(c, thorns, 912 * v, target)
    }
    if (!storm) {
      rose ??= aperture(false)
      c.rotate(a * -0.22)
      lay(c, rose, (choice ? 630 : 794) * v, target)
      gleam(c, 0, 0, 7 + 4 * v, '#ff9b22')
    }
    c.restore()
  } else if (!rest && !over) {
    gleam(c, 0, 0, 2.7 + burst * 8, red ? '#ff3c1b' : '#8aedff')
  }
  if (over && r.ending === 'together') {
    gleam(c, -22, -9, 4.6, '#64efff')
    gleam(c, 23, 10, 5.25, '#ff9943', 0.8 + 0.19 * cos(a * 3.3))
  } else if (rest || over) gleam(c, 0, 0, 4.2, '#62cdff')
  if (burst > 0) {
    const d = 1 - burst
    const col = red ? pain : mark === 'caught' || mark === 'shared' ? light : frost
    if (red) halo(c, 0, 0, 860, '#ff2033', 0.56 * burst)
    for (let i = 0; i < 310; i++) {
      const b = i * 2.399,
        d1 = 160 + rand() * 50 + d * (150 + rand() * 520)
      const x = cos(b) * d1,
        y = sin(b) * d1
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x * (1 + 0.1 * burst), y * (1 + 0.1 * burst))
      line(c, col[i % 5], burst, rand() * 3)
    }
  }
  // Body in the foreground. Interleaved ranks withdraw symmetrically when
  // hurt. Separate dorsal and ventral strands turn out of plane as I open.
  const width = min((w / s) * 0.51, 810)
  for (let i = 0; i < 33; i++) {
    if ((i * 13) % 33 >= r.hands) continue
    const side = i % 2 ? 1 : -1,
      b = (Math.floor(i / 2) + 0.5) / 17,
      seed = i * 7.31,
      flap = sin(a * 1.6 + seed)
    const ang = (b - 0.5) * (1.52 + open * 1.78) + 0.14 + 0.13 * sin(a * 0.79 + seed)
    const d = (rest || over ? 274 : 125 + open * 160) + flap * 12 + 15 * sin(seed * 2)
    const x = cos(ang) * side * d,
      y = sin(ang) * d,
      scale = 1 + 0.15 * flap
    const hue = frost[i % 5]
    const x1 = x + side * (96 + 55 * sin(a * 0.9 + i * 0.64)),
      y1 = y + sin(ang + 1.4 * sin(seed)) * 99
    const x2 = width * side * (0.37 + 0.58 * cos(1.32 * ang) + 0.12 * sin(a + seed)),
      y2 = y * 1.67 + 60 * sin(seed + a * 0.54)
    const x3 = side * width * (1.1 + 0.48 * cos(ang)),
      y3 = sin(ang) * 598 + 50 * flap
    for (let k = -4; k <= 4; k++) {
      c.beginPath()
      c.moveTo(x, y)
      c.bezierCurveTo(x1 - k * 3, y1 + 3 * k * flap, x2 + k * 2, y2 + k * 13, x3, y3 + k * 9)
      line(c, hue, k === 0 ? 0.46 : 0.061, k === 0 ? 1.14 : 0.62)
    }
    for (let j = 0; j < 46; j++) {
      const p = (rand() + a * 0.33) % 1,
        e = 1 - p
      const xx = e ** 3 * x + 3 * p * e * e * x1 + 3 * p * p * e * x2 + p ** 3 * x3
      const yy = e ** 3 * y + 3 * p * e * e * y1 + 3 * p * p * e * y2 + p ** 3 * y3
      c.globalAlpha = rand() * 0.74
      c.fillStyle = hue
      c.fillRect(xx, yy + (rand() - 0.5) * 48 * p, 1.2, 1.2)
    }
    gleam(c, x, y, scale * (2.7 + open * 0.96), hue)
  }
  c.restore()
}
