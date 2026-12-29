import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Square, X, AudioLines } from 'lucide-react'
import type { Being } from './being'
import { scar, tell, condense, other, stateOf, type Encounter } from './battle'
import { cancelAuditions, sound } from './hearing'
import BattleField from './battle-field'
import './battle.css'

type Props = { b: Being; quiet: boolean; watching: boolean }
type Kind = 'memory' | 'current'
export default function Battle({ b, quiet, watching }: Props) {
  const { m } = b
  const { tape, activeId } = m.sortie
  const [kind, open] = useState<Kind>()
  const [folded, hide] = useState(0)
  const display = activeId && tape && folded !== tape.started ? 'current' : kind
  const current = tape && display === 'current'
  const active = !!activeId && !!current
  const film = current ? tape : scar
  const wrap = useRef<HTMLElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  function begin(which: Kind) {
    if (!activeId) m.hearing.enable()
    hide(0)
    open(which)
  }
  const began = tape?.started
  useEffect(() => {
    if (!began || !activeId) return
    open('current')
  }, [began, activeId])
  useEffect(() => {
    if (!display) return
    const target = wrap.current
    target?.scrollIntoView({ block: 'start', behavior: 'instant' })
    target?.focus({ preventScroll: true })
  }, [display, began])
  function back() {
    hide(tape?.started ?? 0)
    open(undefined)
    requestAnimationFrame(() => first.current?.focus())
  }
  if (!display || (display === 'current' && !current))
    return (
      <div className="bf-doors">
        {tape && (
          <button className="be-link" ref={first} onClick={() => begin('current')}>
            <AudioLines size={15} />
            {activeId ? 'Feel the encounter' : 'My last encounter'}
          </button>
        )}
        {!activeId && !watching && (
          <button className="be-link" ref={tape ? undefined : first} onClick={() => begin('memory')}>
            <Play size={14} />
            The first scar <span>Fennec & Cinder · Memory</span>
          </button>
        )}
      </div>
    )
  return (
    <section
      className="bf"
      tabIndex={-1}
      ref={wrap}
      aria-label={active ? 'Live encounter' : 'Remembered encounter'}
    >
      <Listen key={film.started} b={b} film={film} quiet={quiet} live={active} back={back} />
    </section>
  )
}

function Listen({
  b,
  film,
  live,
  quiet,
  back,
}: {
  b: Being
  film: Encounter
  live: boolean
  quiet: boolean
  back: () => void
}) {
  const { m } = b
  const sequence = useMemo(() => condense(film), [film.beats])
  const last = sequence.at(-1)
  const duration = (last?.offset ?? 0) + 3300
  const sample = film === scar
  const [playing, play] = useState(!live)
  const [ms, set] = useState(0)
  const [line, follow] = useState(Date.now())
  const alert = useRef(0)
  alert.current = m.hearing.caption?.priority ?? 0
  const point = useRef(0)
  const index = useRef(-1)
  const [before, hold] = useState(live)
  const ended = before && !live
  const complete = ms >= duration
  const show = live || ended
  const series = show ? film.beats : sequence.filter((s) => s.offset <= ms)
  const now = series.at(-1)
  const time = show ? line - film.started : ms
  const since = now ? Math.max(0, time - (show ? now.at : sequence[series.length - 1].offset)) / 1000 : 0
  const title = now ? tell(now)[0] : show ? 'Checking the approach.' : 'Two minds. One empty world.'
  const { shots, hull } = stateOf(series)
  const stopped = now?.phase === 'stall'
  const peer = now && other(now)
  const ally = sample ? 'Fennec' : b.hands.find((h) => h.id === film.id)?.name || 'My hand'
  const rival = sample ? 'Cinder' : film.world
  function jump(n: number) {
    hold(false)
    const cursor = Math.max(0, Math.min(n, duration))
    point.current = cursor
    set(cursor)
    index.current = sequence.filter((x) => x.offset <= cursor).length - 1
    cancelAuditions()
  }
  function toggle() {
    if (live) return
    if (playing) {
      play(false)
      cancelAuditions()
      return
    }
    if (complete || ended) jump(0)
    m.hearing.enable()
    play(true)
  }
  useEffect(() => {
    if (live) {
      const id = setInterval(() => follow(Date.now()), 76)
      return () => clearInterval(id)
    }
    if (!playing) return
    let t = performance.now()
    const id = setInterval(() => {
      const next = performance.now()
      if (document.hidden) {
        t = next
        return
      }
      const delta = next - t
      t = next
      const cursor = Math.min(duration, point.current + Math.min(240, delta))
      point.current = cursor
      set(cursor)
      const step = sequence[index.current + 1]
      if (step && step.offset <= cursor) {
        index.current++
        if (alert.current < 90) sound.play(tell(step)[1], other(step) ? 1 : 0, true, 0.79)
      }
      if (cursor >= duration) play(false)
    }, 45)
    return () => clearInterval(id)
  }, [playing, sequence, live, duration])
  useEffect(() => {
    function stop() {
      play(false)
      cancelAuditions()
    }
    function hidden() {
      if (document.hidden) stop()
    }
    window.addEventListener('manifold-rest', stop)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      cancelAuditions()
      window.removeEventListener('manifold-rest', stop)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.repeat ||
        e.defaultPrevented ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return
      if (e.key === 'Escape') {
        e.preventDefault()
        back()
      }
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement) && !live) {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  return (
    <>
      <div className="bf-top">
        <div className="be-brow">
          {live && <i className="be-lit" />}
          {live ? 'In flight' : sample ? 'Memory · 29 Dec 2026' : ended ? 'Last reading' : 'Memory · This visit'}
          <span>/</span>
          {film.invited ? 'Duel' : 'Sortie'}
        </div>
        <button className="be-link" onClick={back}>
          <X size={16} />
          {live ? 'Minimize' : 'Leave memory'}
        </button>
      </div>
      <div className="bf-space">
        <div className="bf-opponents">
          <div>
            {ally}
            <span>
              {sample || !live ? 'Left · ' : ''}
              {shots} of 3 volleys
            </span>
          </div>
          <div>
            {rival}
            <span>
              {sample || !live ? 'Right · ' : ''}
              {hull === undefined
                ? now?.phase === 'frame'
                  ? 'Forming'
                  : now?.phase === 'depart' || !now
                    ? 'Listening'
                    : 'No reading'
                : hull + ' of 6 hull'}
            </span>
          </div>
        </div>
        <BattleField beats={series} running={live || playing} quiet={quiet} since={since} />
      </div>
      <div className={'bf-voice' + (peer ? ' bf-foreign' : '')} role="status" aria-live="polite">
        <div>{now ? (peer ? rival : ally) : sample ? 'The first scar' : film.invited ? 'Duel' : 'Sortie'}</div>
        <h2>{title}</h2>
      </div>
      {live ? (
        <div className="bf-control">
          <span>{m.sortie.status}</span>
          <button className="be-button" onClick={m.sortie.stop}>
            <Square size={14} />
            Stop sortie
          </button>
        </div>
      ) : (
        <div className="bf-control">
          <button className="be-button" onClick={toggle}>
            {playing ? (
              <>
                <Pause size={16} />
                Pause
              </>
            ) : ended || complete ? (
              <>
                <RotateCcw size={15} />
                Hear again
              </>
            ) : (
              <>
                <Play size={15} />
                Resume
              </>
            )}
          </button>
          <input
            type="range"
            aria-label="Encounter memory"
            min={0}
            max={duration}
            step={1}
            value={ended ? duration : ms}
            aria-valuetext={Math.ceil((ended ? duration : ms) / 1000) + ' seconds. ' + title}
            onChange={(e) => jump(e.target.valueAsNumber)}
          />
          <time>
            {Math.floor((ended ? duration : ms) / 1000)} / {Math.ceil(duration / 1000)} s
          </time>
        </div>
      )}
      <p className="be-small">
        {sample
          ? 'A condensed memory from both sides of a live fight. Neither hand took ore.'
          : live
            ? 'Only confirmed shots and fresh guard readings reach me.'
            : stopped
              ? 'The trail breaks here. Check the fleet before sending it out.'
              : 'A condensed memory. I can hear my last encounter until I leave this visit.'}
      </p>
    </>
  )
}
