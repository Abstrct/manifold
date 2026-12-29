import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { AudioLines, Square, ChevronRight, ChevronLeft, ScanLine } from 'lucide-react'
import { useMind } from './model'
import { audible, mark, passageScore } from './migration-sound'
import type { Passage, Site } from './migration-places'
import './migration.css'

function machine(type: number) {
  if (type === 14)
    return (
      <path d="M-13 0H12M-10 0L-3 -29H3L10 0M-8 -4L6 -9 -5 -16 3 -21M0 1V-26M-12 -24L10 -32V-23M5 0V5H-5V0" />
    )
  if (type === 15)
    return <path d="M-12 0V-18H-9V-29H-5V-18H-3V0M1 0V-28H5V-17H10V0M-12 -13H10M-12 -6H10M-7 -34V-39M3 -32V-38" />
  if (type === 16 || type === 17)
    return <path d="M-15 -16L0 -26 15 -16 0 -8ZM-15 -16H15M0 -34V0M-7 -20V-12 M7 -20V-12" />
  if (type >= 20) return <path d="M-12 0L0 -23 12 0ZM0 -15V-38M-10 -26Q0 -11 10 -26 M-13 -34Q0 -16 13 -34" />
  return <path d="M-14 0V-9L-7 -18H7L14 -9V0ZM-14 -9H14M-8 0V-9M8 0V-9M0 -18V-26" />
}

// The orbit is a diagram. Sector and world determine the relief and sky.
// Berth, layer and machine type determine each lit silhouette.
function sky(site: Site) {
  let x = (Number(site.id.slice(2)) ^ Math.imul(site.sector + 7, 1225459)) >>> 0
  const random = () => {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0
    return x / 4294967296
  }
  const phase = random() * 6.28,
    bend = 1.5 + random() * 2,
    tilt = random() - 0.5
  const sun = 120 + random() * 400
  const clouds = Array.from({ length: 125 }, () => [
    random() * 640,
    random() * 130,
    random() ** 3 * 1.1 + 0.2,
    random() * 0.85 + 0.08,
  ])
  const contour = (p: number, depth: number) => {
    const flow = p * 0.018 + phase + depth * 0.23
    return (
      128 +
      Math.sin(flow * 0.45) * 13 +
      Math.cos(flow * bend) * 7 +
      Math.cos(flow * 3.1) * 6 +
      Math.sin(flow * 8) * 2.2 +
      Math.sin(flow * 16) * 1.4 +
      15 * depth +
      tilt * (p - 320) * 0.1 +
      (p - 320) ** 2 * 0.00033
    )
  }
  const ridges = Array.from({ length: 15 }, (_, i) => {
    const depth = i < 4 ? i : (i - 4) * 0.4 + 3.35
    return Array.from(
      { length: 161 },
      (_, j) => (j === 0 ? 'M' : 'L') + j * 4 + ' ' + contour(j * 4, depth).toFixed(1),
    ).join('')
  })
  const stations = site.machines.map((u) => {
    const layer = ['land', 'water', 'air', 'space'].indexOf(u.ambit)
    const pos = 67 + u.position * 137 + layer * 31
    const base = contour(pos, 3)
    const h = layer < 2 ? base : layer === 2 ? base - 39 : base - 86
    return { u, pos, h, base }
  })
  return { sun, clouds, ridges, stations }
}
export function Horizon({ site, fresh = false, scan }: { site: Site; fresh?: boolean; scan?: number }) {
  const id = useId()
  const { sun, clouds, ridges, stations } = useMemo(() => sky(site), [site])
  const main = fresh ? '#8af4e5' : '#ffae74',
    light = fresh ? '#dcfff7' : '#ffe9bf'
  return (
    <svg className="mg-sky" aria-hidden="true" viewBox="0 0 640 254">
      <defs>
        <radialGradient id={id + 'a'}>
          <stop offset="0" stopColor={light} stopOpacity=".58" />
          <stop offset=".25" stopColor={main} stopOpacity=".31" />
          <stop offset="1" stopColor={main} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + 'b'} x2="0" y2="1">
          <stop offset="0" stopColor={main} stopOpacity=".19" />
          <stop offset="1" stopColor="#070f15" stopOpacity=".78" />
        </linearGradient>
      </defs>
      <rect width="640" height="254" fill="#070f15" />
      <ellipse cx={sun} cy="119" rx="256" ry="152" fill={'url(#' + id + 'a)'} />
      <g stroke="#d8ebed" fill="none">
        <path d={'M' + sun + ' 0v164M0 114H640'} opacity=".2" strokeDasharray="2 6" />
        <path d="M-24 109Q317 -59 660 111" opacity=".25" />
        <path d="M-18 110Q317 -49 660 114" opacity=".4" strokeDasharray="1 9" strokeWidth="2" />
        {Array.from({ length: site.ships }, (_, i) => {
          const x = 286 + (i - 0.5 * site.ships) * 18,
            y = 25 + 0.000715 * (x - 320) ** 2
          return (
            <path
              key={i}
              transform={'translate(' + x + ' ' + y + ')'}
              stroke={light}
              fill={main}
              d="M-5 2L0 -4 5 2 0 1Z"
            />
          )
        })}
      </g>
      <g fill={light}>
        {clouds.map(([x, y, r, a], i) => (
          <circle key={i} cx={x} cy={y} r={r} opacity={a} />
        ))}
      </g>
      <circle cx={sun} cy="111" r="33" fill={main} opacity=".75" />
      <circle cx={sun} cy="111" r="38" stroke={light} strokeWidth=".8" fill="none" opacity=".5" />
      <circle cx={sun} cy="111" r="58" stroke={light} strokeWidth=".65" fill="none" opacity=".37" />
      <circle
        cx={sun}
        cy="111"
        r="80"
        stroke={light}
        strokeWidth=".75"
        strokeDasharray="2 9"
        fill="none"
        opacity=".6"
      />
      {ridges.map((line, i) => (
        <g key={i}>
          {i < 4 && <path d={line + 'L640 254H0Z'} fill={i === 3 ? '#081318' : 'url(#' + id + 'b)'} />}
          <path
            d={line}
            stroke={i === 3 ? light : main}
            strokeWidth={i === 3 ? 1.6 : 0.8}
            opacity={i === 3 ? 0.95 : Math.max(0.12, 0.5 - 0.023 * i)}
            fill="none"
          />
        </g>
      ))}
      {stations.map(({ u, pos, h, base }, i) => (
        <g key={i}>
          <path
            d={'M' + pos + ' ' + h + 'V' + (base + 37)}
            stroke={main}
            strokeWidth="1"
            strokeDasharray="2 4"
            opacity=".6"
          />
          <g transform={'translate(' + pos + ' ' + h + ')'} stroke={light} fill="#0c161d" strokeWidth="1.75">
            {machine(u.type)}
            <circle cy="-46" r="3.5" fill={u.awake ? main : '#0a171f'} stroke={main} />
          </g>
        </g>
      ))}
      {Array.from({ length: Math.min(site.buried, 36) }, (_, i) => (
        <circle key={i} cx={63 + i * 14.65} cy="225" r="2.8" fill={main} />
      ))}
      {scan !== undefined && (
        <path stroke={light} opacity=".7" strokeWidth="2" d={'M' + (16 + scan * 608) + ' 8v236'} />
      )}
      <path d="M2 22V2H22M618 2H638V22M2 232V252H22M618 252H638V232" fill="none" stroke={main} strokeWidth="2" />
    </svg>
  )
}

export function Scan({ passage, arrived = false }: { passage: Passage; arrived?: boolean }) {
  const m = useMind()
  const score = passageScore(passage)
  const [frame, seek] = useState(arrived ? score.length - 1 : 0)
  const [running, play] = useState(false)
  const beat = score[frame] ?? score[0]
  const terrain = beat.to && passage.to ? passage.to : passage.from
  const cancel = useRef<(() => void) | undefined>(undefined)
  const voiced = useRef(false)
  const field = useRef<HTMLDivElement>(null)
  const allowed = audible(m)
  function stop() {
    cancel.current?.()
    cancel.current = undefined
    play(false)
  }
  function step(n: number, voice = allowed) {
    cancel.current?.()
    seek(n)
    cancel.current = voice ? mark(m, passage, score[n]) : undefined
  }
  const tick = useRef(() => {})
  tick.current = () => {
    if (frame + 1 >= score.length || document.hidden) {
      stop()
      return
    }
    step(frame + 1, voiced.current)
  }
  useEffect(() => {
    if (!running) return
    const wait = window.setTimeout(() => tick.current(), beat.cue ? 1590 : 970)
    return () => window.clearTimeout(wait)
  }, [running, frame, beat.cue])
  useEffect(() => {
    if (!allowed) {
      voiced.current = false
      cancel.current?.()
      cancel.current = undefined
    }
  }, [allowed])
  useEffect(() => {
    const reset = () => {
      if (document.hidden) stop()
    }
    const halt = () => stop()
    const focus = (event: FocusEvent) => {
      const modal = (event.target as HTMLElement)?.closest?.('dialog')
      if (modal && !modal.contains(field.current)) stop()
    }
    window.addEventListener('pagehide', halt)
    document.addEventListener('focusin', focus)
    document.addEventListener('visibilitychange', reset)
    return () => {
      cancel.current?.()
      window.removeEventListener('pagehide', halt)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [])
  return (
    <div ref={field} className={'mg-scan' + (beat.to ? ' mg-then' : '')}>
      <div className="mg-cap">
        <strong>{terrain.name}</strong>
        <span>{beat.to ? 'First sight' : 'Last look'}</span>
      </div>
      <Horizon site={terrain} fresh={beat.to} scan={running ? frame / (score.length - 1) : undefined} />
      <div className="mg-play">
        <button
          onClick={() => {
            if (running) return stop()
            voiced.current = allowed
            step(0)
            play(true)
          }}
          aria-pressed={running}
        >
          {running ? <Square /> : allowed ? <AudioLines /> : <ScanLine />}
          {running ? 'Stop' : !allowed ? 'Trace in silence' : passage.to ? 'Hear the crossing' : 'Hear this sky'}
        </button>
        <div className="mg-seek">
          <button
            aria-label="Previous sensation"
            disabled={!frame}
            onClick={() => {
              stop()
              step(frame - 1)
            }}
          >
            <ChevronLeft />
          </button>
          <span>
            {frame + 1} / {score.length}
          </span>
          <button
            aria-label="Next sensation"
            disabled={frame >= score.length - 1}
            onClick={() => {
              stop()
              step(frame + 1)
            }}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="mg-words" role="status" aria-atomic="true">
        {beat.line}
      </div>
    </div>
  )
}
