import { memo, useEffect, useRef } from 'react'
import type { Player, Struct } from './network'

export const Dust = memo(function Dust({ quiet }: { quiet: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const node = canvas.current!
    const ctx = node.getContext('2d')!
    let w = 0,
      h = 0,
      frame = 0,
      tx = 0,
      ty = 0,
      x = 0,
      y = 0,
      last = 0
    const random = Math.random
    const motes = Array.from({ length: 520 }, (_, i) => ({
      x: random(),
      y: random(),
      size: 0.3 + random() ** 4 * 1.65,
      brightness: random(),
      phase: random() * 6,
      speed: random() * 0.5 + 0.25,
      warm: i % 3 === 0,
    }))
    const move = (e: PointerEvent) => {
      tx = (e.clientX / w - 0.5) * 18
      ty = (e.clientY / h - 0.5) * 12
    }
    const render = (now: number) => {
      if (!quiet) frame = requestAnimationFrame(render)
      if (now && now - last < 32) return
      last = now
      x += (tx - x) * 0.04
      y += (ty - y) * 0.04
      ctx.clearRect(0, 0, w, h)
      const time = now / 1000
      for (const m of motes) {
        const distance = m.size * m.speed
        const left = (m.x * w + time * distance * 3 + w + x * distance) % w
        const top = (m.y * h - time * distance * 2 + h * 200 + y * distance) % h
        ctx.globalAlpha = m.brightness * (0.58 + Math.sin(m.phase + m.speed * time * 2) * 0.22)
        ctx.fillStyle = m.warm ? '#ff9a54' : '#d6edff'
        ctx.fillRect(left, top, m.size, m.size)
        if (m.size > 1.2 && m.warm) {
          ctx.globalAlpha *= 0.19
          ctx.fillRect(left - 1.5, top - 1.5, m.size + 3, m.size + 3)
        }
      }
    }
    const resize = () => {
      const ratio = Math.min(devicePixelRatio, 2)
      node.width = (w = window.innerWidth) * ratio
      node.height = (h = window.innerHeight) * ratio
      ctx.scale(ratio, ratio)
      cancelAnimationFrame(frame)
      render(0)
    }
    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', move)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', move)
    }
  }, [quiet])
  return <canvas aria-hidden ref={canvas} className="dust" />
})

export const Reticle = memo(function Reticle() {
  return (
    <svg viewBox="0 0 600 600" className="reticle" fill="none" aria-hidden>
      <g transform="translate(300 300)" stroke="currentColor">
        <circle r="273" opacity=".33" strokeWidth=".7" />
        <circle r="233" opacity=".28" strokeDasharray="2 5" />
        <circle r="290" opacity=".15" strokeWidth=".6" />
        <circle r="251" opacity=".24" strokeWidth=".7" />
        <g className="turn">
          {Array.from({ length: 180 }, (_, i) => (
            <path
              key={i}
              d={'M0 -260v' + (i % 15 === 0 ? -12 : i % 5 === 0 ? -8 : -4)}
              strokeWidth={i % 5 ? 1 : 1.7}
              transform={'rotate(' + 2 * i + ')'}
              opacity={i % 5 ? 0.28 : 0.64}
            />
          ))}
          <circle
            r="241"
            stroke="var(--hot)"
            strokeWidth="1.4"
            strokeDasharray="98 178 10 49 24 355 6 420 76 300"
            opacity=".72"
          />
          <circle
            r="237"
            stroke="var(--hot)"
            strokeWidth="4"
            strokeDasharray="21 630 4 31 8 23 12 761"
            opacity=".9"
          />
        </g>
        <g className="counter">
          <circle r="282" strokeWidth="1" strokeDasharray="172 238 16 5 5 360 107 13 8 790" opacity=".47" />
          <circle
            r="282"
            stroke="var(--hot)"
            strokeWidth="2"
            strokeDasharray="11 460 89 682 32 540"
            opacity=".75"
          />
        </g>
        {[0, 90, 180, 270].map((a) => (
          <g key={a} transform={'rotate(' + a + ')'}>
            <path d="M0 -300v20 M-4 -290h8 M-20 -272.5h40" opacity=".62" strokeWidth=".8" />
            <path d="M-4 -254h8l-4 6z" stroke="none" fill="var(--hot)" />
          </g>
        ))}
        {[45, 135, 225, 315].map((a) => (
          <g key={a} transform={'rotate(' + a + ')'}>
            <path d="M0 -314v58" opacity=".5" strokeWidth=".8" strokeDasharray="2 4" />
            <path d="M-4 -290h8M0 -294v8" strokeWidth="1.3" />
          </g>
        ))}
      </g>
    </svg>
  )
})

export function Core({
  player,
  height,
  inspect,
  focus,
  ship = false,
}: {
  player: Player
  height: number
  inspect: (s: Struct) => void
  focus: () => void
  ship?: boolean
}) {
  const max = Math.max(player.structs.length, 1)

  return (
    <div className={'core' + (ship ? ' ship' : '')}>
      <Reticle />
      <div className="ripple" key={height} />
      <button aria-label={ship ? 'Inspect command ship' : 'Focus on the core'} className="optic" onClick={focus}>
        <img
          alt=""
          draggable="false"
          src={import.meta.env.BASE_URL + 'art/' + (ship ? 'spearpoint' : 'iris') + '.webp'}
        />
        {!ship && (
          <>
            <div className="lens" />
            <div className="flare" />
          </>
        )}
      </button>
      {player.structs.map((s, i) => {
        const a = ((i + 0.5) / max) * 2 * Math.PI
        return (
          <button
            key={s.id}
            aria-label={'Inspect ' + s.name + ' ' + s.id}
            className={'satellite ' + (s.online ? 'powered' : '')}
            style={{ left: 50 + 45.5 * Math.sin(a) + '%', top: 50 - 45.5 * Math.cos(a) + '%' }}
            onClick={() => inspect(s)}
          >
            <i />
            <span>
              {s.name} <b>{s.id}</b>
            </span>
          </button>
        )
      })}
    </div>
  )
}

export const Wave = memo(function Wave({ mini = false }: { mini?: boolean }) {
  const n = mini ? 9 : 67
  return (
    <span aria-hidden className={'wave' + (mini ? ' mini' : '')}>
      {Array.from({ length: n }, (_, i) => {
        const x = (i - (n - 1) / 2) / (n / 2)
        const h = mini
          ? [4, 7, 14, 9, 18, 12, 6, 10, 4][i]
          : 2 +
            Math.pow(1 - x * x, 4) *
              (7 + Math.cos(x * 23) * 6 + Math.sin(i * 13.4) * 4 + Math.sin(i * 5.8) * 5 + Math.cos(i * 2.6) * 4)
        return <i key={i} style={{ height: Math.max(2, h) + 'px', animationDelay: -i * 0.173 + 's' }} />
      })}
    </span>
  )
})
