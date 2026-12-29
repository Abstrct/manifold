import { useEffect, useRef } from 'react'
import type { Instinct } from './lineage'

const tau = 2 * Math.PI
const sea = '82,246,210'
const ember = '255,149,76'
const faint = '132,166,198'
const tint = (choice?: Instinct) => (choice === 'mine' ? sea : choice === 'refine' ? ember : faint)

interface Sight {
  path: string
  focus: number
  pulse?: Instinct
  quiet: boolean
}

// Four foci on a continuous double filament. At each birth both possibilities
// leave the same point. The player's answer determines which one stays bright.
export function Filament({ path, focus, pulse, quiet }: Sight) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const view = canvas.current!
    const c = view.getContext('2d')
    if (!c) return
    const answers = path.split(',').filter(Boolean) as Instinct[]
    let w = 0,
      h = 0,
      frame = 0,
      last = 0
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const still = () => quiet || reduced.matches

    function draw(ctx: CanvasRenderingContext2D, t: number) {
      const stride = w / 4
      const y = h * 0.46
      const r = Math.min(stride * 0.15, h * 0.14)
      const wave = Math.min(stride * 0.28, h * 0.22)
      ctx.clearRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      const dot = (x: number, y: number, radius: number, alpha: number, color: string) => {
        ctx.fillStyle = 'rgb(' + color + ')'
        ctx.globalAlpha = alpha
        ctx.beginPath()
        ctx.arc(x, y, radius, 0, tau)
        ctx.fill()
      }
      const fog = (x: number, y: number, radius: number, alpha: number, color: string) => {
        const bloom = ctx.createRadialGradient(x, y, 0, x, y, radius)
        bloom.addColorStop(0, 'rgb(' + color + ')')
        bloom.addColorStop(0.34, 'rgba(' + color + ',0.28)')
        bloom.addColorStop(1, 'rgba(' + color + ',0)')
        ctx.globalAlpha = alpha
        ctx.fillStyle = bloom
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
      }
      for (let j = 0; j < 220; j++) {
        const f = (j * 0.61803399 + 0.0009 * t * (1 + (j % 5))) % 1
        dot(
          w * f,
          h * ((j * 0.51719) % 1) + 4 * Math.sin(j + t),
          0.27 + (j % 8) / 9,
          0.14 + 0.1 * Math.cos(j + t),
          j % 5 ? faint : sea,
        )
      }
      for (let i = -1; i < 4; i++) {
        const x = stride * (i + 0.5)
        const now = i === focus - 1
        const young = i >= answers.length - 1 && !now
        const kept = answers[i + 1]
        for (const sign of [-1, 1]) {
          const instinct = sign < 0 ? 'mine' : 'refine'
          const lit = now && pulse === instinct
          const color = tint(instinct)
          const strength = now ? (lit ? 1.5 : pulse ? 0.29 : 1) : young ? 0.22 : kept === instinct ? 0.83 : 0.29
          const turns = (f: number) => {
            const cone = Math.sin(Math.PI * f)
            const a = f * tau * 0.74 + t * 0.39 + i * 1.16
            return cone * (0.68 + 0.29 * Math.sin(a))
          }
          fog(x + stride * 0.5, y + sign * wave * turns(0.5), wave * 1.35, strength * 0.093, color)
          ctx.strokeStyle = 'rgb(' + color + ')'
          for (let thread = 0; thread < 20; thread++) {
            const angle = (tau * thread) / 20
            const depth = 0.5 + 0.5 * Math.sin(angle + t * 0.54)
            ctx.lineWidth = (thread % 5 === 0 ? 1.05 : 0.52) * (0.65 + depth * 0.65)
            ctx.globalAlpha = strength * (0.09 + depth * 0.19)
            ctx.beginPath()
            for (let n = 0; n <= 48; n++) {
              const f = n / 48
              const a = angle - sign * f * tau * 0.94 + t * 0.54
              const radius = 0.47 * Math.sin(Math.PI * f) + 0.074
              const z = Math.cos(a) * radius
              const offset = sign * turns(f) + radius * Math.sin(a) * (0.6 + 0.36 * Math.sin(f * tau + angle))
              ctx.lineTo(x + stride * f + wave * z * 0.15, y + wave * offset * (1 + 0.32 * z))
            }
            ctx.stroke()
          }
          for (let k = 0; k < 32; k++) {
            const f = (k * 0.618 + t * (0.043 + 0.012 * (k % 4))) % 1
            const py = y + wave * (sign * turns(f) + Math.sin(k * 17 + t) * 0.16 * Math.sin(Math.PI * f))
            dot(x + stride * f, py, k % 7 ? 0.8 : 1.6, Math.min(1, strength * 0.6), color)
          }
        }
      }
      // A small rotating shell of cilia and diffraction rings for each cell.
      for (let i = 0; i < 4; i++) {
        const active = focus === i
        const unborn = !active && i >= answers.length
        const x = (i + 0.5) * stride
        const color = tint(active && pulse ? pulse : answers[i])
        const radius = r * (active ? 1.17 : unborn ? 0.52 : 0.76) * (1 + 0.035 * Math.sin(1.8 * t - i))
        if (!unborn) {
          fog(x, y, radius * 3, active ? 0.29 : 0.15, color)
          fog(x, y, radius * 1.28, active ? 0.6 : 0.42, color)
        }
        ctx.strokeStyle = 'rgb(' + color + ')'
        ctx.lineWidth = 0.8
        ctx.globalAlpha = active ? 0.84 : 0.56
        ctx.setLineDash(unborn ? [1.8, 5.2] : [])
        ctx.beginPath()
        ctx.arc(x, y, radius * 1.2, 0, tau)
        ctx.stroke()
        ctx.setLineDash([])
        if (unborn) {
          dot(x, y, 2, 0.62, faint)
          continue
        }
        for (let j = 0; j < 7; j++) {
          const a = j * 0.42 + t * 0.16
          ctx.globalAlpha = 0.28 + 0.17 * Math.cos(a)
          ctx.beginPath()
          ctx.ellipse(
            x,
            y,
            radius * (0.88 + j * 0.025),
            radius * (0.25 + 0.56 * Math.abs(Math.sin(a))),
            a,
            0,
            tau,
          )
          ctx.stroke()
        }
        for (let j = 0; j < 96; j++) {
          const a = (j * tau) / 96 + 0.14 * t
          const u = radius * (1.28 + 0.13 * Math.sin(9 * a + 1.4 * t) + 0.18 * Math.cos(j * 8))
          dot(x + Math.cos(a) * u, y + Math.sin(a) * u, j % 6 ? 0.58 : 1.08, 0.4 + 0.25 * Math.cos(a), color)
        }
        fog(x, y, radius * 0.8, 0.92, color)
        dot(x, y, radius * 0.15, 0.93, '255,249,220')
      }
      ctx.globalAlpha = 1
    }

    function animate(now: number) {
      if (document.hidden || !w || !h) return
      if (!last || now - last >= 38 || still()) {
        last = now
        draw(c!, still() ? 0 : now / 1000)
      }
      if (!still()) frame = requestAnimationFrame(animate)
    }
    function resize() {
      cancelAnimationFrame(frame)
      const dpr = Math.min(devicePixelRatio || 1, 2)
      w = view.clientWidth
      h = view.clientHeight
      view.width = Math.round(w * dpr)
      view.height = Math.round(h * dpr)
      c!.setTransform(dpr, 0, 0, dpr, 0, 0)
      last = 0
      animate(performance.now())
    }
    const observer = new ResizeObserver(resize)
    observer.observe(view)
    document.addEventListener('visibilitychange', resize)
    reduced.addEventListener('change', resize)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      document.removeEventListener('visibilitychange', resize)
      reduced.removeEventListener('change', resize)
    }
  }, [path, focus, pulse, quiet])
  return <canvas className="ln-filament" aria-hidden="true" ref={canvas} />
}
