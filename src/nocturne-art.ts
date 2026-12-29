import { point } from './sonify'
import { engraving, tint, turning, type Nocturne, type Beat } from './nocturne'

const tau = Math.PI * 2
const half = 540
const digits = (n: number) => Math.round(10 * n) / 10
const xy = (a: number, r: number) => [digits(half + Math.cos(a) * r), digits(half + Math.sin(a) * r)] as const
const line = (x: number, y: number, r: number) => 'M' + digits(x - r) + ',' + y + 'h' + digits(2 * r)
function arc(u: number, cycles: number, shift = 0) {
  const theta = tau * (u * cycles - 0.25)
  return xy(theta, 109 + u * 330 + shift)
}
const fraction = (at: number, n: Nocturne) => (n.span ? Math.min(1, Math.max(0, at / n.span)) : 0)
function turns(n: Nocturne) {
  return 3 + Math.min(5, Math.sqrt(n.span / 3600) * 1.35)
}
export const position = (b: Beat, n: Nocturne) =>
  b.kind === 'chord' ? ([half, half] as const) : arc(fraction(b.at, n), turns(n))
export function seat(slot: number) {
  const { x, y } = point(slot)
  return xy(Math.atan2(y, x), 486)
}
// The angular distance between readings matters. A long quiet stretch
// leaves a long, empty groove. A crowd of signals can land on one point.
export function closest(x: number, y: number, order: Beat[], n: Nocturne) {
  let index = 0,
    score = Infinity
  for (let i = 0; i < order.length; i++) {
    const p = position(order[i], n)
    const d = Math.hypot(x - p[0], y - p[1])
    if (d < score) {
      score = d
      index = i
    }
  }
  return index
}

function star(x: number, y: number, w: number) {
  return line(x, y, w * 2.3) + 'M' + x + ',' + digits(y - w * 4) + 'v' + digits(w * 8)
}
const rgb = ['#96c1ec', '#a39afe', '#84f4dd', '#eac18f', '#eaffff']
function seedFor(n: Nocturne) {
  let s = 376438
  for (const c of engraving(n)) s = Math.imul(s ^ c.charCodeAt(0), 16777619) >>> 0
  return { next: () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296, phase: s % 1024 }
}
function makePlate(n: Nocturne, save: boolean) {
  const random = seedFor(n)
  const next = random.next
  const phase = random.phase / 33
  const loops = turns(n)
  const marks = n.notes.map((note) => ({ color: tint(note), hot: turning(note), u: fraction(note.at, n) }))
  const glow = (id: string, color: string, light: string) =>
    '<radialGradient id="' +
    id +
    '"><stop stop-color="' +
    light +
    '"/><stop offset=".13" stop-color="' +
    color +
    '" stop-opacity=".8"/><stop offset=".41" stop-color="' +
    color +
    '" stop-opacity=".22"/><stop offset="1" stop-color="' +
    color +
    '" stop-opacity="0"/></radialGradient>'
  const light = (x: number, y: number, r: number, id: string, o = 1) =>
    '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="url(#' + id + ')" opacity="' + o + '"/>'
  const paths: string[] = []
  const ink = (d: string, color: string, width: number, o: number) => {
    if (d)
      paths.push(
        '<path d="' +
          d +
          '" stroke="' +
          color +
          '" fill="none" stroke-width="' +
          width +
          '" opacity="' +
          o +
          '" stroke-linecap="round"/>',
      )
  }
  const draw = (k: number, f: (i: number) => string) => Array.from({ length: k }, (_, i) => f(i)).join('')
  const ring = (r: number, color: string, alpha: number, dash = '') =>
    paths.push(
      '<circle cx="540" cy="540" r="' +
        r +
        '" fill="none" stroke="' +
        color +
        '" opacity="' +
        alpha +
        '" stroke-width="1.3" stroke-dasharray="' +
        (dash || 'none') +
        '"/>',
    )
  paths.push(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1080" width="1080" height="1080">' +
      (save ? '<metadata id="manifold-nocturne-1">' + engraving(n) + '</metadata>' : '') +
      '<title>Manifold · Nocturne · ' +
      n.hands.length +
      ' hands</title><defs>' +
      glow('deep', '#122e4a', '#213047') +
      glow('sun', '#fc9d56', '#fffcd1') +
      glow('sea', '#4fd8eb', '#d7fffe') +
      glow('star', '#8a7aff', '#fff') +
      '<linearGradient id="ice" x2=".74" y2="1"><stop stop-color="#b199ed"/><stop offset=".35" stop-color="#88a0e4"/><stop offset=".7" stop-color="#54d8d9"/><stop offset="1" stop-color="#fad98e"/></linearGradient></defs>',
  )
  if (save) paths.push('<rect width="1080" height="1080" fill="#050812"/>')
  paths.push(light(512, 516, 535, 'deep', 0.76))
  for (let j = 0; j < 4; j++)
    ink(
      draw(171, () => {
        const a = next() * tau
        const [x, y] = xy(a, Math.sqrt(next()) * 503)
        return line(x, y, 0.1 + next() * 0.5)
      }),
      rgb[j],
      j === 2 ? 1.7 : 1,
      0.32 + j * 0.08,
    )
  // Light passes across ridges carved by the actual changes.
  const width = 720
  const agitation = new Float32Array(width + 1)
  for (const m of marks) {
    const center = Math.round(m.u * width)
    for (let j = Math.max(0, center - 11); j <= Math.min(width, center + 11); j++)
      agitation[j] = Math.min(19, agitation[j] + (m.hot ? 13 : 1.5) * Math.exp(-(((j - center) / 4) ** 2)))
  }
  const ridge = (i: number) => {
    const u = i / width
    return 2 + Math.pow((1 + Math.sin(phase + u * 49) * Math.cos(u * 11 + phase)) * 0.5, 4) * 10 + agitation[i]
  }
  for (let j = 0; j < 17; j++) {
    const scale = (j - 8) / 8
    const trace = draw(width + 1, (i) => {
      const u = i / width
      const d =
        scale * (ridge(i) * (0.72 + 0.28 * Math.sin(i * 0.103 + scale * 1.8)) + 2) +
        1.9 * Math.sin(i * 0.145 + phase + scale * 2.4)
      const [x, y] = arc(u, loops, d)
      return (i ? 'L' : 'M') + x + ',' + y
    })
    ink(trace, 'url(#ice)', j === 8 ? 1.8 : 0.88, j === 8 ? 0.9 : 0.06 + 0.25 * (1 - Math.abs(scale)))
  }
  for (let k = 0; k < 3; k++)
    ink(
      draw(810, () => {
        const u = next(),
          i = Math.floor(u * width)
        const [x, y] = arc(u, loops, (next() - 0.5) * (ridge(i) * 3.7 + 18))
        return line(x, y, 0.01 + next() ** 3)
      }),
      rgb[k],
      k === 1 ? 1.4 : 0.92,
      0.34 + k * 0.09,
    )
  for (const j of [0, 1]) {
    ink(
      draw(360, (i) => {
        if (j ? i % 6 : i % 6 === 0) return ''
        const angle = (tau * i) / 360
        return 'M' + xy(angle, 463) + 'L' + xy(angle, j ? (i % 30 ? 475 : 483) : 467)
      }),
      j ? '#bae0fe' : '#9aa4ca',
      j ? 1.7 : 1,
      j ? 0.55 : 0.32,
    )
  }
  for (const r of [74, 84, 448, 496]) ring(r, '#9aacf3', 0.32, r === 84 ? '2 6' : r === 496 ? '1 7' : '')
  for (const h of n.hands) {
    const [x, y] = seat(h.slot)
    const color =
      h.state === 'visitor' || h.state === 'blocked'
        ? '#ff997e'
        : h.state === 'lost'
          ? '#8793a8'
          : h.state === 'mine' || h.state === 'refine'
            ? '#ffd792'
            : '#a3f0ef'
    paths.push(light(x, y, 16, 'sea', h.state === 'lost' ? 0 : 0.48))
    paths.push(
      '<circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="' +
        (3.7 + h.pressure * 0.42) +
        '" stroke="' +
        color +
        '" fill="' +
        (h.state === 'lost' ? '#060915' : color) +
        '"/>',
    )
  }
  for (const hot of [false, true]) {
    const colors = new Map<string, string>()
    for (const m of marks) {
      if (hot !== m.hot) continue
      const [x, y] = arc(m.u, loops)
      const d = colors.get(m.color) || ''
      colors.set(m.color, d + line(x, y, hot ? 0.45 : 0.35))
      if (hot) {
        const type = m.color === '#ffd591' ? 'sun' : m.color === '#86f8e5' ? 'sea' : 'star'
        paths.push(light(x, y, 38, type, 0.77))
        ink(star(x, y, 4 + next() * 2), m.color, 1.12, 0.83)
        paths.push(
          '<circle cx="' + x + '" cy="' + y + '" r="7.3" fill="none" stroke="' + m.color + '" opacity=".9"/>',
        )
      }
    }
    for (const [color, d] of colors) ink(d, color, hot ? 7 : 3.6, hot ? 1 : 0.52)
  }
  paths.push(light(half, half, 113, 'sea', 0.96), light(half, half, 39, 'sun', 0.81))
  ring(54, '#b0faff', 0.57, '1 3')
  ring(61, '#b0faff', 0.31)
  ink(line(half, half, 0.18), '#fffff0', 14, 1)
  if (save)
    paths.push(
      '<g font-family="monospace" font-size="13" fill="#b3ccdb" letter-spacing="3"><text x="46" y="51">MANIFOLD</text><text x="1034" y="51" text-anchor="end">NOCTURNE</text><text x="46" y="1035">' +
        n.hands.length +
        (n.hands.length === 1 ? ' HAND' : ' HANDS') +
        '</text><text x="1034" y="1035" text-anchor="end">MANIFOLD.YOU/#DREAM</text></g>',
    )
  paths.push('</svg>')
  return paths.join('')
}
export function plate(n: Nocturne) {
  return makePlate(n, false)
}
export function souvenir(n: Nocturne) {
  return makePlate(n, true)
}
