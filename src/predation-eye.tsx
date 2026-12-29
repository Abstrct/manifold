import { useEffect, useRef } from 'react'
import type { Row } from './predation-field'
import type { RaidTarget } from './strategy'

const tau = Math.PI * 2
type Pupil = {
  quiet: boolean
  rows: Row[]
  row: Row | undefined
  target?: RaidTarget
  scanning: boolean
  pick: (id: string) => void
}
const aqua = '#92f9de',
  gold = '#ffb97e',
  rose = '#ff8889',
  slate = '#6e91a8'
const color = (t: RaidTarget) =>
  t.blocked ? (/faded|incomplete/i.test(t.blocked) ? slate : t.guarded || t.occupied ? rose : gold) : aqua
function position(n: number, index: number) {
  const a = (tau * index) / n - 0.5 * Math.PI
  return [50 + 40 * Math.cos(a), 50 + 40 * Math.sin(a)]
}
function draw(c: CanvasRenderingContext2D, v: Pupil, time: number) {
  const w = 600,
    center = 300
  c.clearRect(0, 0, w, w)
  c.save()
  c.translate(center, center)
  c.globalCompositeOperation = 'lighter'
  const focus = v.target ? color(v.target) : v.scanning ? aqua : gold
  const breath = 0.5 + 0.5 * Math.cos((tau * time) / 3.84)
  const radius = 66 + breath * 7
  let seed = 29121
  const rand = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  function glow(x: number, y: number, r: number, col: string, gain: number) {
    const fill = c.createRadialGradient(x, y, 0, x, y, r)
    fill.addColorStop(0, col)
    fill.addColorStop(0.26, col + '5b')
    fill.addColorStop(0.72, col + '17')
    fill.addColorStop(1, col + '00')
    c.fillStyle = fill
    c.globalAlpha = gain
    c.fillRect(x - r, y - r, r * 2, r * 2)
  }
  function orb(x: number, y: number, r: number, col: string, alpha: number, fill = false) {
    c.beginPath()
    c.arc(x, y, r, 0, tau)
    c.globalAlpha = alpha
    c.lineWidth = 1
    if (fill) {
      c.fillStyle = col
      c.fill()
    } else {
      c.strokeStyle = col
      c.stroke()
    }
  }
  function line(x: number, y: number, dx: number, dy: number, col: string, gain: number, size: number) {
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(dx, dy)
    c.strokeStyle = col
    c.globalAlpha = gain
    c.lineWidth = size
    c.stroke()
  }
  function point(r: number, a: number) {
    return [Math.cos(a) * r, Math.sin(a) * r]
  }
  glow(0, 0, 290, focus, 0.13)
  for (let j = 0; j < 1550; j++) {
    const rr = Math.sqrt(rand()) * 298
    if (rr < radius) continue
    const [x, y] = point(rr, rand() * tau)
    const size = 0.17 + 0.75 * rand()
    c.fillStyle = j % 3 === 0 ? gold : aqua
    c.globalAlpha = 0.13 + rand() * 0.52
    c.fillRect(x, y, size, size)
  }
  for (const rr of [126, 181, 191, 215, 267]) orb(0, 0, rr, rr === 191 ? aqua : slate, rr === 191 ? 0.28 : 0.24)
  for (let j = 0; j < 180; j++) {
    const a = (tau * j) / 180
    const [x, y] = point(192, a),
      [X, Y] = point(j % 5 === 0 ? 205 : 197, a)
    line(x, y, X, Y, slate, j % 5 === 0 ? 0.75 : 0.45, 1)
  }
  for (let j = 0; j < 420; j++) {
    const a = (tau * j) / 420 + 0.049 * time
    const rr = radius + rand() * 10
    const r = rr + 29 + 48 * rand() + 13 * Math.sin(7 * a) + 12 * Math.cos(3 * a + time * 0.19)
    const [x, y] = point(rr, a),
      [X, Y] = point(r, a + rand() * 0.44)
    const [u, v] = point(rr + 15, a + rand() * 0.31)
    c.beginPath()
    c.moveTo(x, y)
    c.quadraticCurveTo(u, v, X, Y)
    c.lineWidth = 0.45 + rand()
    c.strokeStyle = j % 4 === 0 ? aqua : focus
    c.globalAlpha = 0.097 + rand() * 0.32
    c.stroke()
    if (j % 9 === 0) orb(X, Y, 1.28, focus, 0.69, true)
  }
  for (let j = 0; j < 9; j++) {
    c.beginPath()
    c.globalAlpha = 0.28
    c.lineWidth = 0.7
    c.strokeStyle = j % 3 === 0 ? focus : gold
    for (let n = 0; n <= 144; n++) {
      const a = (n * tau) / 144
      const r =
        radius +
        11 +
        1.45 * j +
        (9 + j) * Math.sin(5 * a - 0.25 * time + 0.16 * j) +
        4 * Math.cos(a * 11 - time * 0.32)
      const [x, y] = point(r, a)
      if (n) c.lineTo(x, y)
      else c.moveTo(x, y)
    }
    c.stroke()
  }
  const hands = v.rows
  for (const [i, r] of hands.entries()) {
    const a = (i * tau) / hands.length - tau / 4
    const selected = r.id === v.row?.id
    const [x, y] = point(181, a)
    const col =
      r.source === 'missing'
        ? slate
        : r.source === 'public'
          ? gold
          : r.targets.some((t) => !t.blocked)
            ? aqua
            : r.hold
              ? rose
              : gold
    orb(x, y, selected ? 5 : 2.4, col, selected ? 1 : 0.76, true)
    glow(x, y, selected ? 20 : 9, col, selected ? 0.86 : 0.49)
    if (selected) {
      orb(x, y, 9, col, 0.83)
      const [u, v] = point(radius, a)
      line(x, y, u, v, col, 0.32, 1)
    }
  }
  const items = v.row?.targets || []
  for (const [j, t] of items.entries()) {
    const [x, y] = position(items.length, j).map((i) => 6 * i - 300),
      chosen = v.target?.planetId === t.planetId
    const a = Math.atan2(y, x)
    const col = color(t)
    const count = chosen ? 24 : 6
    for (let k = 0; k < count; k++) {
      const u = k / count
      const [mx, my] = point(158, a - 0.6 + 1.1 * u)
      const [sx, sy] = point(66, a - 0.9 + 0.7 * u)
      c.beginPath()
      c.moveTo(sx, sy)
      c.quadraticCurveTo(mx, my, x, y)
      c.lineWidth = chosen ? 1.1 : 0.77
      c.globalAlpha = chosen ? 0.26 : 0.14
      c.strokeStyle = col
      c.stroke()
      if (chosen && k % 5 === 0) {
        const s = (time * 0.23 + u) % 1,
          p = 1 - s
        orb(
          sx * p * p + 2 * mx * s * p + x * s * s,
          sy * p * p + 2 * my * p * s + y * s * s,
          1.7,
          col,
          0.86,
          true,
        )
      }
    }
    glow(x, y, chosen ? 65 : 42, col, chosen ? 0.43 : 0.21)
  }
  if (v.scanning) {
    const a = tau * (time / 4.8)
    for (let i = 0; i < 36; i++) {
      const [x, y] = point(190, a - i * 0.018)
      line(0, 0, x, y, aqua, (36 - i) * 0.0025, 3)
    }
    const [x, y] = point(265, a)
    line(0, 0, x, y, aqua, 0.56, 1)
  }
  c.globalCompositeOperation = 'source-over'
  orb(0, 0, radius - 4, '#040a10', 1, true)
  c.globalCompositeOperation = 'lighter'
  orb(0, 0, radius - 4, focus, 0.96)
  orb(0, 0, 45, focus, 0.25)
  orb(0, 0, 39, focus, 0.56)
  glow(0, 0, 91, focus, 0.39 + 0.22 * breath)
  glow(0, 0, 28, '#ffe6c0', 0.59)
  orb(0, 0, 5, '#ffffff', 0.96, true)
  c.restore()
}

export default function Eye(v: Pupil) {
  const canvas = useRef<HTMLCanvasElement>(null),
    current = useRef(v)
  current.current = v
  const items = v.row?.targets || []
  const key = v.quiet
    ? [
        v.row?.id,
        v.target?.planetId,
        v.scanning,
        v.rows.map((r) => r.source + (r.hold ? '!' : '') + r.targets.some((t) => !t.blocked)).join('/'),
        items.map((t) => t.planetId + color(t)).join('/'),
      ].join(':')
    : ''
  useEffect(() => {
    const el = canvas.current!,
      c = el.getContext('2d')
    if (!c) return
    let frame = 0,
      last = -500
    const render = (now: number) => {
      if (document.hidden) return
      if (now - last >= 65) {
        last = now
        draw(c, current.current, v.quiet ? 0 : now / 1000)
      }
      if (!v.quiet) frame = requestAnimationFrame(render)
    }
    const reset = () => {
      cancelAnimationFrame(frame)
      el.width = el.height = Math.max(1, Math.min(1460, Math.round(el.clientWidth * devicePixelRatio)))
      c.setTransform(el.width / 600, 0, 0, el.height / 600, 0, 0)
      last = -500
      render(performance.now())
    }
    const watcher = new ResizeObserver(reset)
    watcher.observe(el)
    document.addEventListener('visibilitychange', reset)
    return () => {
      watcher.disconnect()
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [v.quiet, key])
  return (
    <div className="pr-eye">
      <canvas ref={canvas} aria-hidden="true" />
      {items.map((t, index) => {
        const [x, y] = position(items.length, index)
        return (
          <button
            type="button"
            key={t.planetId}
            style={{ left: x + '%', top: y + '%', color: color(t) }}
            aria-label={'Consider ' + t.name}
            onClick={() => v.pick(t.planetId)}
            aria-pressed={t.planetId === v.target?.planetId}
          >
            {String(index + 1).padStart(2, '0')}
          </button>
        )
      })}
    </div>
  )
}
