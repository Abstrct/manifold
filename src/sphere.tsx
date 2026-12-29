import { memo, useEffect, useRef } from 'react'

// False-colour relief for a sensed planet. Sample a three-dimensional
// density field on a sphere, with the shared core as its light source.
function draw(canvas: HTMLCanvasElement, key: string, colour: string, x: number, y: number) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  let seed = 113
  for (const letter of key) seed = Math.imul(31, seed) + letter.charCodeAt(0)
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const noise = Float32Array.from({ length: 32768 }, random)
  const hue = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16))
  const mix = (a: number, b: number, t: number) => a + (b - a) * t
  const smooth = (n: number) => n * n * (3 - 2 * n)
  const sample = (i: number, j: number, k: number) => noise[(i & 31) | ((j & 31) << 5) | ((k & 31) << 10)]
  function at(i: number, j: number, k: number) {
    const a = Math.floor(i),
      b = Math.floor(j),
      c = Math.floor(k)
    const u = smooth(i - a),
      v = smooth(j - b),
      w = smooth(k - c)
    const level = (h: number) =>
      mix(mix(sample(a, b, h), sample(a + 1, b, h), u), mix(sample(a, b + 1, h), sample(a + 1, b + 1, h), u), v)
    return mix(level(c), level(c + 1), w)
  }
  function density(i: number, j: number, k: number) {
    let h = 0,
      scale = 0.46
    for (let q = 0; q < 7; q++) {
      h += scale * at(i, j, k)
      i = i * 2.13 + 5
      j *= 2.13
      k *= 2.13
      scale *= 0.55
    }
    return h
  }
  const size = canvas.width
  const { abs, sqrt, pow, max, min } = Math
  const pix = ctx.createImageData(size, size)
  const mag = Math.hypot(x, y) || 1
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const u = ((i + 0.5) * 2) / size - 1,
        v = ((j + 0.5) * 2) / size - 1
      const r = u * u + v * v
      if (r > 1) continue
      const w = sqrt(1 - r)
      const sun = ((u * x + v * y) / mag) * 0.93 + w * 0.36
      const land = density(u * 3.2, v * 3.2, w * 3.2)
      const cloud = density(u * 4.1 + land + 6, v * 8.1 + land * 1.8, w * 5.1 - 2)
      const ice = max(0, (abs(v) - 0.71) * 2.8)
      const sea = land < 0.475
      const ground = sea ? 0.27 : 0.36 + 0.48 * abs(Math.sin((land - 0.48) * 19))
      const vapour = min(0.94, max(0, cloud - 0.5) * 3.4 + ice)
      const light = pow(max(0, sun + 0.025), 0.68)
      const rim = pow(1 - w, 2.6) * max(0.08, sun + 0.15)
      const glint = sea ? pow(max(0, ((u * x + v * y) / mag) * 0.56 + w * 0.826), 28) * 0.5 : 0
      const texture = (1 + random() * 0.18) * (light + 0.032)
      const embers = !sea && land < 0.53 && sun < 0 && random() > 0.95 ? random() * 0.6 : 0
      for (let c = 0; c < 3; c++) {
        const lit = mix(ground * hue[c], 245, vapour) * texture
        pix.data[4 * (j * size + i) + c] =
          lit + glint * hue[c] + rim * (hue[c] * 2.1 + 60) + embers * hue[c] + [3, 5, 9][c]
      }
      pix.data[4 * (j * size + i) + 3] = min(1, ((1 - r) * size) / 4) * 255
    }
  ctx.putImageData(pix, 0, 0)
}

export const Sphere = memo(function Sphere({
  id,
  colour,
  x,
  y,
  small = false,
}: {
  id: string
  colour: string
  x: number
  y: number
  small?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (canvas.current) draw(canvas.current, id, colour, -x, -y)
  }, [id, colour, x, y, small])
  const size = small ? 68 : 192
  return <canvas ref={canvas} width={size} height={size} aria-hidden />
})
