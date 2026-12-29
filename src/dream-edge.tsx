import { AudioLines, ChevronDown, Clock3 } from 'lucide-react'
import type { DreamHand, DreamRotation } from './dream-log'
import type { Mind } from './model'
import { windowEdge } from './sleep-hours'
import { sound } from './hearing'
import { useState } from 'react'

export const lengths = [1, 15, 30, 60, 240, 360, 480, 600, 720]
export const lengthName = (minutes: number) => {
  if (minutes < 60) return minutes + ' min'
  const h = Math.floor(minutes / 60),
    rest = minutes % 60
  return rest ? h + ' h ' + rest + ' min' : h === 1 ? '1 hour' : h + ' hours'
}
const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

type Props = {
  voices: DreamHand[]
  rotation: DreamRotation
  bodies: Mind['state']['bodies']
  now: number
  minutes: number
  choose: (minutes: number) => void
  listen?: () => void
  pending: boolean
}

function Horizon({ turn, wake }: { turn: number; wake: number }) {
  const hours = Math.max(4, Math.ceil(turn / 3600000), Math.ceil(wake / 3600000))
  const place = (ms: number) => ms / (hours * 3600000)
  const p = (t: number) => ({ x: 13 + t * 454, y: 81 - 225 * t * (1 - t) })
  const path = 'M13 81 Q240 -31.5 467 81'
  const rise = p(place(turn)),
    end = p(place(wake))
  return (
    <svg
      className="dm-horizon"
      viewBox="0 0 480 96"
      role="img"
      aria-label="Gold marks the opening, blue marks my wake. Each division lasts one hour."
    >
      <path d={path} stroke="#2e415b" strokeWidth="2" fill="none" />
      <path
        d={path}
        stroke="var(--glow)"
        opacity=".74"
        strokeWidth="2"
        fill="none"
        pathLength={1}
        strokeDasharray={place(wake) + ' 1'}
      />
      {Array.from({ length: hours * 4 + 1 }, (_, i) => {
        const v = p(i / (4 * hours)),
          major = i % 4 === 0
        return (
          <path
            key={i}
            d={'M' + v.x + ' ' + (v.y - 4) + 'v-' + (major ? 9 : 3)}
            stroke={major ? '#b3bad4' : '#4e607c'}
            strokeWidth={major ? 1.2 : 1}
          />
        )
      })}
      <path d={'M' + rise.x + ' ' + rise.y + ' V92'} stroke="#ffd79c" strokeDasharray="2 4" opacity=".76" />
      <circle cx="13" cy="81" r="3.4" fill="#efffff" />
      <circle cx={rise.x} cy={rise.y} r="14" fill="#ffba52" opacity=".18" />
      <circle cx={rise.x} cy={rise.y} r="5.8" fill="#ffd399" />
      <circle cx={end.x} cy={end.y} r="9" stroke="var(--glow)" strokeWidth={2} fill="none" />
      <circle cx={end.x} cy={end.y} r="2.5" fill="var(--glow)" />
    </svg>
  )
}
export function DreamEdge({ voices, rotation, bodies, minutes, now, choose, listen, pending }: Props) {
  const [open, expand] = useState(false)
  const edge = windowEdge(voices, rotation.slots, bodies, now, minutes)
  if (!edge) return null
  const horizon = minutes * 60000
  const after = Math.floor(Math.abs(edge.after) / 60000)
  const margin = after ? lengthName(after) : 'less than a minute'
  const timing =
    edge.after === 0
      ? 'I wake at the opening.'
      : 'I wake ' + margin + (edge.after < 0 ? ' before it opens.' : ' after it opens.')
  const unit = (kind: 'mine' | 'refine', mark: string) => {
    const slots = edge[kind]
    if (!slots.length) return null
    const title = slots.length + ' ' + (slots.length === 1 ? mark : kind === 'mine' ? 'cutters' : 'refineries')
    if (!listen) return <span>{title}</span>
    return (
      <button
        disabled={pending}
        type="button"
        onClick={() => {
          listen()
          void sound.dreamRecall(slots[0], kind, 0, slots.length > 1 ? slots : undefined, kind)
        }}
      >
        <AudioLines size={15} /> Hear {title}
      </button>
    )
  }
  return (
    <details className="dm-rotation dm-edge" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>
        <span>
          Next turn · <b>{time(edge.opening)}</b> · {edge.total} {edge.total === 1 ? 'hand' : 'hands'}
        </span>
        <ChevronDown size={14} />
      </summary>
      {open && (
        <div>
          <Horizon turn={edge.toEdge} wake={horizon} />
          <div className="dm-edge-clocks">
            <span>Now · {time(now)}</span>
            <span>Wake · {time(now + horizon)}</span>
          </div>
          <p aria-live="polite">{timing}</p>
          <div className="dm-first">
            {unit('mine', 'cutter')}
            {unit('refine', 'refinery')}
          </div>
          <p>
            These hands earned a step this window and still have ore to work. The next window gives them a chance.
            Power, promises and free workers still matter.
          </p>
          {edge.fit && (edge.after < 3600000 || edge.after >= 3660000) && (
            <button
              type="button"
              className="dm-fit"
              disabled={pending}
              onClick={() => {
                const next = windowEdge(voices, rotation.slots, bodies, Date.now(), minutes)
                if (next?.opening === edge.opening && next.fit) choose(next.fit)
              }}
            >
              <Clock3 size={15} /> Set duration · 1 hour past the turn
            </button>
          )}
        </div>
      )}
    </details>
  )
}
