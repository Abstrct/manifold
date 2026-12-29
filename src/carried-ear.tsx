import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, AudioLines, Check } from 'lucide-react'
import type { BecomingRoom, Mind } from './model'
import { useInstinctRelay } from './listener'
import { point } from './sonify'
import {
  calm,
  carry,
  follow,
  mayHear,
  possible,
  working,
  type Ear,
  type Passage,
  type Thread,
} from './carried-ear-watch'
import './carried-ear.css'

type Choice = {
  room: BecomingRoom
  ear?: Ear
  latest?: Passage
  choose: (on: boolean) => void
}
const Listening = createContext<Choice | null>(null)

// Only Becoming owns this memory. Audio is rendered inside the current
// room. A view with no calm layer cannot accidentally play the marks.
export function CarriedEar({ m, room, children }: { m: Mind; room: BecomingRoom; children: ReactNode }) {
  const [saved, save] = useState<Thread>()
  const thread = follow(saved, m, room, Date.now())
  useLayoutEffect(() => {
    if (thread !== saved) save(thread)
  }, [thread, saved])
  useLayoutEffect(() => {
    const end = () => save(undefined)
    window.addEventListener('pagehide', end)
    window.addEventListener('manifold-rest', end)
    return () => {
      window.removeEventListener('pagehide', end)
      window.removeEventListener('manifold-rest', end)
    }
  }, [])
  const choose = (on: boolean) => {
    if (!on) save(undefined)
    else if (!document.hidden && (room === 'autonomy' || room === 'inhabit')) save(carry(m, Date.now()))
  }
  const ear = thread?.ended ? undefined : thread?.ear
  return <Listening.Provider value={{ room, ear, latest: thread?.latest, choose }}>{children}</Listening.Provider>
}

export function useCarriedEar() {
  return useContext(Listening)
}

export function useCalmEar(m: Mind, resting: boolean, ambientStop?: () => void) {
  const choice = useCarriedEar()
  const ear = choice?.ear
  const enabled = !!(choice && ear && calm(choice.room) && resting && !m.conductor.shift.active)
  const wait = useRef(0)
  const stop = useInstinctRelay(m, enabled, {
    ambient: ambientStop,
    accept: (event) => !!ear && event.at >= wait.current && mayHear(ear, m, event, Date.now()),
  })
  useLayoutEffect(() => {
    if (!enabled) return
    // Manual exploration takes precedence even when an action does not
    // cause a rendering update (touching the same bearing twice, for one).
    function listenCloser() {
      wait.current = Date.now() + 1450
      stop()
    }
    window.addEventListener('pointerdown', listenCloser, true)
    window.addEventListener('keydown', listenCloser, true)
    window.addEventListener('pagehide', listenCloser)
    window.addEventListener('manifold-rest', listenCloser)
    document.addEventListener('visibilitychange', listenCloser)
    return () => {
      window.removeEventListener('pointerdown', listenCloser, true)
      window.removeEventListener('keydown', listenCloser, true)
      window.removeEventListener('pagehide', listenCloser)
      window.removeEventListener('manifold-rest', listenCloser)
      document.removeEventListener('visibilitychange', listenCloser)
      stop()
    }
  }, [enabled, ear, stop])
}

const stamp = (at: number, seconds = false) =>
  new Date(at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: seconds ? '2-digit' : undefined,
  })

const nextTurn = {
  mine: 'extract',
  refine: 'refine',
  assembly: 'finish assembly',
  frame: 'build',
  rest: 'rest a rig',
}
function Trace({ latest: e }: { latest: Passage }) {
  const a = point(e.first)
  const b = point(e.second)
  return (
    <div className="ce-trace">
      <svg viewBox="-335 -335 670 670" fill="none" aria-hidden="true">
        <circle r="282" stroke="currentColor" strokeDasharray="10 32" strokeWidth="30" opacity=".55" />
        <path d={'M' + a.x + ' ' + a.y + ' Q0 0 ' + b.x + ' ' + b.y} stroke="currentColor" strokeWidth="16" />
        <circle cx={a.x} cy={a.y} r="32" fill="currentColor" opacity=".7" />
        <circle cx={b.x} cy={b.y} r="46" fill="currentColor" />
        <circle cx={b.x} cy={b.y} r="25" fill="#f8fffa" />
      </svg>
      <div>
        <small>
          {e.where} · <time dateTime={new Date(e.at).toISOString()}>{stamp(e.at, true)}</time>
        </small>
        {e.from} earned {e.credit === 'mine' ? 'a cut' : 'a refining step'}. {e.to} took a turn to{' '}
        {nextTurn[e.next]}.
      </div>
    </div>
  )
}

export function KeepListening({ m, busy = false }: { m: Mind; busy?: boolean }) {
  const choice = useCarriedEar()
  const hint = useId()
  if (!choice) return null
  const { latest, ear, choose } = choice
  const now = Date.now()
  const available = possible(m, now)
  const single = !available && working(m, now) && m.conductor.rows.length === 1
  if (!latest && !available && !single) return null
  const h = m.hearing
  const quiet =
    !h.active || !h.mix.level
      ? 'Sound is off.'
      : h.mix.still || m.conductor.shift.active
        ? 'I am keeping quiet.'
        : ''
  return (
    <div className="ce" role="group" aria-label="While I wander">
      {latest && <Trace latest={latest} />}
      {(available || single) && (
        <>
          <div className="ce-actions">
            {available && (
              <button
                type="button"
                aria-pressed={!!ear}
                aria-describedby={hint}
                disabled={busy}
                onClick={() => choose(!ear)}
              >
                {ear ? <Check size={15} /> : <AudioLines size={15} />} Keep listening
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => m.open('undertone')}>
              Hear a guild <ArrowUpRight size={14} />
            </button>
          </div>
          <div id={hint} className="ce-words">
            {single
              ? 'I can listen to others while this hand works.'
              : ear
                ? 'Soft for the earned step. Stronger as the next hand begins. Until ' + stamp(ear.until) + '.'
                : 'Carry handoffs into quiet moments in Inhabit, Desire and Undertone for this watch.'}
            {quiet && ' ' + quiet}
          </div>
        </>
      )}
    </div>
  )
}
