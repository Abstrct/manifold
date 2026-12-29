import { useEffect, useRef } from 'react'
import { point } from './sonify'
import type { DreamVoice, Emphasis, NightMix } from './dream-sound'

const tau = Math.PI * 2
type Brush = CanvasRenderingContext2D
function circle(c: Brush, x: number, y: number, r: number) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
}
function light(c: Brush, x: number, y: number, w: number, h: number, color: string) {
  c.save()
  c.translate(x, y)
  c.scale(w, h)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(1, 'transparent')
  c.fillStyle = g
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}

// A fixed landscape, redrawn only at resize or dawn. Small offsets between
// neighboring contours let the crests fold through one another like fabric.
function horizon(c: Brush, w: number, h: number, r: number, dawn: boolean) {
  let seed = 11243
  function rnd() {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
  const edge = h * 0.72
  const sky = c.createLinearGradient(0, 0, 0, h)
  for (const [y, night, day] of [
    [0, '#040812', '#0c0a17'],
    [0.4, '#0b1127', '#281732'],
    [0.68, '#172a47', '#794147'],
    [0.86, '#060d1b', '#191021'],
    [1, '#030712', '#090811'],
  ] as const)
    sky.addColorStop(y, dawn ? day : night)
  c.fillStyle = sky
  c.fillRect(0, 0, w, h)
  light(c, w * 0.3, edge, w * 0.55, h * 0.76, dawn ? '#e06d6147' : '#5842dd40')
  light(c, w * 0.79, edge, w * 0.55, h * 0.82, dawn ? '#ffb17869' : '#31bce13b')
  light(c, w / 2, edge, w * 0.55, h * 0.25, dawn ? '#ffba80ce' : '#62d4ff73')
  light(c, w / 2, edge, w * 0.34, h * 0.032, dawn ? '#ffebbcab' : '#99efff60')
  for (let i = 0; i < (w * h) / 320; i++) {
    const x = w * rnd(),
      y = h * rnd() * 0.78,
      a = rnd() ** 6
    c.fillStyle = 'rgba(212,233,255,' + (0.12 + 0.82 * a) + ')'
    c.fillRect(x, y, a + 0.52, a + 0.52)
    if (a > 0.96) light(c, x, y, 6, 6, dawn ? '#ffc38f85' : '#94c5ffa1')
  }
  for (let row = 0; row < 5; row++) {
    const drift = row * 1.72
    const color = dawn
      ? ['#ef96b1', '#ffb377', '#ffa371', '#ffcea0', '#fe926c'][row]
      : ['#7184f6', '#ad9cfa', '#6490f1', '#60dbe5', '#90a5fe'][row]
    const wave = (s: number, z: number) => {
      const x = 2 * s - 1,
        f = x * 6 + drift + z * 0.93
      const b =
        Math.sin(f) * 0.54 + Math.sin(f * 2.32 - drift + z * 0.82) * 0.21 + Math.sin(5 * x + z * 3.3) * 0.26
      return (
        edge +
        h *
          ((row - 1) * 0.052 + z * 0.165 + (0.045 + Math.pow(Math.abs(x), 0.78) * 0.215) * b - Math.abs(x) * 0.19)
      )
    }
    c.beginPath()
    for (let x = 0; x <= w + 4; x += 4) c.lineTo(x, wave(x / w, 0))
    c.lineTo(w, h)
    c.lineTo(0, h)
    c.fillStyle = dawn ? '#140f22b8' : '#040818b8'
    c.fill()
    c.globalCompositeOperation = 'lighter'
    for (let j = 0; j < 95; j++) {
      const z = (j / 95) ** 1.4
      c.strokeStyle = color
      c.lineWidth = 0.4 + rnd() * 0.45
      c.globalAlpha = (0.05 + 0.28 * rnd()) * (1 - z) ** 1.8
      c.beginPath()
      for (let x = 0; x <= w + 4; x += 3) c.lineTo(x, wave(x / w, z))
      c.stroke()
    }
    for (let j = 0; j < w * 1.7; j++) {
      const x = rnd() * w,
        z = rnd() ** 2
      c.fillStyle = j % 8 ? color : '#ffffff'
      c.globalAlpha = (1 - z) * rnd() * 0.88
      const size = 0.32 + rnd() ** 4 * 1.32
      c.fillRect(x, wave(x / w, z) + (rnd() - 0.5) * h * 0.08 * rnd(), size, size)
    }
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
  }
  const base = c.createLinearGradient(0, h * 0.73, 0, h)
  base.addColorStop(0, 'transparent')
  base.addColorStop(1, dawn ? '#090811' : '#030712')
  c.fillStyle = base
  c.fillRect(0, h * 0.72, w, h * 0.28 + 1)
  // A dark limb in the evening becomes an incandescent sphere by morning.
  c.translate(w * 0.5, h * (w < 680 ? 0.55 : 0.49))
  light(c, 0, 0, r * 1.48, r * 1.48, dawn ? '#ff994f87' : '#729eff5e')
  const size = r * 0.57
  c.shadowBlur = 22
  c.shadowColor = dawn ? '#ffb66c' : '#96f9ff'
  const disc = c.createRadialGradient(-size * 0.22, -size * 0.15, 1, 0, 0, size)
  disc.addColorStop(0, dawn ? '#fff9da' : '#080d20')
  disc.addColorStop(0.82, dawn ? '#ffcf8a' : '#101635')
  disc.addColorStop(1, dawn ? '#ffad71' : '#334d7c')
  c.fillStyle = disc
  circle(c, 0, 0, size)
  c.fill()
  c.shadowBlur = 0
  c.clip()
  if (!dawn) light(c, -size * 0.78, size * 0.38, size * 1.26, size * 1.26, '#a6f2fe87')
  for (let i = 0; i < 9400; i++) {
    c.fillStyle = 'rgba(238,244,255,' + rnd() * 0.17 + ')'
    c.fillRect((rnd() - 0.5) * 2 * size, (rnd() - 0.5) * 2 * size, 0.76, 0.76)
  }
  if (!dawn) {
    c.beginPath()
    c.arc(0, 0, size, 0, tau)
    c.arc(size * 0.115, -size * 0.108, size * 0.99, 0, tau)
    const rim = c.createLinearGradient(-size, -size * 0.9, 0, size)
    rim.addColorStop(0, '#9ba8fc')
    rim.addColorStop(0.55, '#defbff')
    rim.addColorStop(1, '#6fe4fd')
    c.fillStyle = rim
    c.fill('evenodd')
  }
}

type Field = {
  voices: DreamVoice[]
  chorus?: DreamVoice[]
  focus?: number
  cue?: { state: DreamVoice['state']; emphasis?: Emphasis }
  dawn: boolean
  sunrise?: number
  quiet: boolean
  breath?: NightMix
}
function orbit(c: Brush, r: number, t: number, { voices, focus, chorus, dawn, breath, cue }: Field) {
  const accent = dawn ? '#ffc18e' : '#89f6f6'
  c.strokeStyle = accent
  for (const [size, a] of [
    [0.63, 0.29],
    [0.81, 0.16],
    [1, 0.36],
    [1.08, 0.25],
  ]) {
    c.lineWidth = 0.6
    c.globalAlpha = a
    circle(c, 0, 0, r * size)
    c.stroke()
  }
  for (let i = 0; i < 216; i++) {
    const long = i % 9 === 0
    c.globalAlpha = long ? 0.68 : 0.27
    c.fillStyle = accent
    c.fillRect(-0.45, -1.11 * r, 1, long ? 5 : 2)
    c.rotate(tau / 216)
  }
  c.globalAlpha = 1
  if (breath?.depth) {
    const depth = breath.depth / 0.35
    const inhale = 0.5 + 0.5 * Math.sin((tau * t) / breath.seconds)
    c.save()
    c.globalCompositeOperation = 'lighter'
    c.globalAlpha = (0.25 + inhale * 0.4) * depth
    c.lineWidth = 1
    for (let i = 0; i < 5; i++) {
      circle(c, 0, 0, r * (0.57 + depth * (0.24 + 0.053 * i) * inhale))
      c.stroke()
      c.globalAlpha *= 0.6
    }
    c.restore()
  }
  const group = chorus && new Map(chorus.map((v) => [v.slot, v]))
  for (const hand of voices) {
    const heard = group?.get(hand.slot)
    const hot = focus === hand.slot
    const v = hot && cue ? { ...hand, state: cue.state } : (heard ?? hand)
    const p = point(v.slot)
    const a = Math.atan2(p.y / (v.slot < 2 ? 265 : 228), p.x / 291)
    const strength = hot ? cue?.emphasis : undefined
    const busy = ['mine', 'refine', 'build', 'credit'].includes(v.state)
    const color =
      strength === 3
        ? '#ff8888'
        : strength === 2
          ? '#ffbd71'
          : strength === 1
            ? '#83f7e3'
            : hot
              ? '#fff6d4'
              : v.state === 'visitor'
                ? '#ff96b2'
                : v.state === 'blocked'
                  ? '#ff9968'
                  : heard && v.state === 'mine'
                    ? '#99eee8'
                    : heard && v.state === 'refine'
                      ? '#ffca76'
                      : busy
                        ? '#fff0ac'
                        : v.state === 'rest'
                          ? '#a9acff'
                          : accent
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.75 + v.slot * 2.4)
    c.save()
    c.rotate(a)
    const presence = group && !heard ? 0.13 : focus != null && !hot ? 0.45 : 1
    c.globalAlpha = presence
    c.strokeStyle = color
    c.fillStyle = color
    if (v.state !== 'lost') {
      const bloom = hot ? 32 : (heard ? 24 : busy ? 15 : 8) + pulse * 7
      light(c, r, 0, bloom, bloom, color + 'aa')
      c.lineWidth = hot ? 1.65 : heard ? 1.25 : 0.7
      c.globalAlpha *= hot || heard ? 1 : busy ? 0.66 : 0.35
      c.beginPath()
      c.moveTo(r * 0.64, 0)
      c.bezierCurveTo(r * 0.8, -r * 0.09, r * 0.88, 0, r, 0)
      c.stroke()
      c.globalAlpha = presence
      circle(c, r, 0, hot ? 4.2 : (heard ? 3.3 : busy ? 2.6 : 1.6) + pulse * 0.8)
      c.fill()
      c.fillStyle = '#fff'
      circle(c, r, 0, hot ? 2.4 : 1.05)
      c.fill()
    }
    if (hot || heard || busy || v.state === 'lost') {
      c.lineWidth = 0.9
      if (hot && v.state === 'lost') c.setLineDash([3, 3])
      circle(c, r, 0, hot ? 10 : heard ? 7 : 4.8)
      c.stroke()
    }
    // Echo the long tactile returns around the selected bearing. An
    // unanswered hand keeps its empty centre, even while selected.
    for (let i = 0; i < (strength ?? 0); i++) {
      c.globalAlpha = 0.55 + 0.35 * pulse
      circle(c, r, 0, 14 + i * 4)
      c.stroke()
    }
    c.restore()
  }
}

export function DreamSky(props: Field) {
  const back = useRef<HTMLCanvasElement>(null),
    twilight = useRef<HTMLCanvasElement>(null),
    front = useRef<HTMLCanvasElement>(null)
  const data = useRef(props),
    repaint = useRef<() => void>(() => {})
  data.current = props
  useEffect(() => {
    const el = front.current!,
      bg = back.current!
    let w = 0,
      h = 0,
      r = 0,
      scale = 1,
      timer = 0
    function frame() {
      window.clearTimeout(timer)
      const c = el.getContext('2d')
      if (!c || document.hidden) return
      c.setTransform(scale, 0, 0, scale, 0, 0)
      c.clearRect(0, 0, w, h)
      c.translate(w / 2, h * (w < 680 ? 0.55 : 0.49))
      orbit(c, r, props.quiet ? 0 : performance.now() / 1000, data.current)
      if (!props.quiet) timer = window.setTimeout(frame, 90)
    }
    function resize() {
      w = el.clientWidth
      h = el.clientHeight
      if (!w || !h) return
      r = Math.min(w * 0.389, h * (w < 680 ? 0.316 : 0.377), 270)
      scale = Math.min(devicePixelRatio, 2, 3200 / w)
      bg.width = el.width = Math.round(w * scale)
      bg.height = el.height = Math.round(h * scale)
      const c = bg.getContext('2d')
      if (!c) return
      c.scale(scale, scale)
      horizon(c, w, h, r, props.dawn)
      const night = twilight.current
      if (night) {
        night.width = bg.width
        night.height = bg.height
        const overlay = night.getContext('2d')
        if (overlay) {
          overlay.scale(scale, scale)
          horizon(overlay, w, h, r, false)
        }
      }
      frame()
    }
    repaint.current = frame
    const resizeWatch = new ResizeObserver(resize)
    resizeWatch.observe(el)
    document.addEventListener('visibilitychange', frame)
    return () => {
      document.removeEventListener('visibilitychange', frame)
      resizeWatch.disconnect()
      window.clearTimeout(timer)
    }
  }, [props.dawn, props.quiet, props.sunrise !== undefined])
  const key = props.voices.map((v) => v.slot + v.state).join('/')
  useEffect(() => {
    repaint.current()
  }, [key, props.focus, props.chorus, props.cue?.state, props.cue?.emphasis])
  return (
    <div className="dm-sky" aria-hidden="true">
      <canvas ref={back} />
      {props.sunrise !== undefined && (
        <canvas
          ref={twilight}
          style={{ opacity: 1 - props.sunrise, transition: props.quiet ? 'none' : 'opacity 1.8s linear' }}
        />
      )}
      <canvas ref={front} />
    </div>
  )
}
