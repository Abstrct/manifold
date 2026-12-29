import { useEffect, useMemo, useRef, useState } from 'react'
import { ScanLine, Eclipse as Halo, CircleStop, ChevronLeft, ChevronRight, Radio, Ear } from 'lucide-react'
import { useMind } from './model'
import { sound } from './hearing'
import { dials, dial, quarters, exercise, nearer, imprint, type Cell, type Dayprint } from './eclipse'
import { forgetEclipse, glimpse, observeEclipse, useEclipseLog } from './eclipse-capture'
import { paintEclipse, type EclipseFrame } from './eclipse-field'
import { speak, touch, duration, slice, totality } from './eclipse-sound'
import './eclipse.css'

function Sky({ frame, quiet }: { frame: EclipseFrame; quiet: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const current = useRef(frame)
  const art = useRef<ReturnType<typeof paintEclipse>>(undefined)
  current.current = frame
  useEffect(() => {
    art.current = paintEclipse(canvas.current!, () => current.current, quiet)
    return () => art.current?.dispose()
  }, [quiet])
  useEffect(() => art.current?.redraw(), [frame])
  return <canvas aria-hidden="true" ref={canvas} />
}

const shortDate = (t: number) =>
  new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const names = ['Mines', 'Refiners', 'Patrols']
const weekSize = quarters * 7
const cycle = (n: number) => (n + weekSize) % weekSize

function Signals({ time, sealed, seek }: { time: number; sealed: boolean; seek: (next: number) => void }) {
  const q = time % quarters,
    day = time - q
  const tracks = useMemo(() => {
    const cells = dials.map((i) => exercise(day + i, sealed))
    return names.map((_, i) => ({
      path: cells.map(({ motors }, x) => (motors[i] ? 'M' + (x + 0.5) + ',0v' + motors[i] : '')).join(''),
      open: cells.map(({ motors }, x) => (motors[i] ? '' : 'M' + (x + 0.5) + ',0v11')).join(''),
    }))
  }, [day, sealed])
  const current = exercise(time, sealed)
  const meaning =
    current.state === 'lost'
      ? 'Lost contact'
      : current.state === 'danger'
        ? 'Incoming fleet'
        : current.state === 'rest'
          ? 'All 33 resting'
          : current.motors.reduce((s, n) => s + n) + ' turning'
  return (
    <div className="ec5-signals">
      <div className="ec5-names">
        {names.map((name, k) => (
          <span key={name}>
            {name}
            <b>{current.motors[k] || '·'}</b>
          </span>
        ))}
      </div>
      <div className="ec5-track">
        {tracks.map((t, k) => (
          <svg key={k} aria-hidden="true" viewBox="0 0 96 11" preserveAspectRatio="none">
            <path d={t.open} stroke="currentColor" opacity=".16" strokeWidth=".99" />
            <path d={t.path} stroke="currentColor" strokeWidth=".42" />
          </svg>
        ))}
        <div className="ec5-line" style={{ left: ((q + 0.5) * 100) / 96 + '%' }} />
        <input
          type="range"
          min={0}
          max={95}
          step={1}
          value={q}
          aria-label="Trace the day"
          aria-valuetext={'Day ' + (1 + day / quarters) + ' at ' + dial(q) + '. ' + meaning}
          onKeyDown={(e) => {
            if (e.key === 'PageUp' || e.key === 'PageDown') {
              e.preventDefault()
              seek(cycle(time + (e.key === 'PageUp' ? -quarters : quarters)))
            }
          }}
          onChange={(e) => seek(day + Number(e.target.value))}
        />
      </div>
    </div>
  )
}

function describe(c: Cell) {
  if (c.state === 'lost') return ['I lost contact with a hand.', 'Static. I cannot call this rest.']
  if (c.state === 'danger')
    return ['Something is closing in.', 'Three sharp pulses. A fleet breaks the silence in rehearsal.']
  if (c.state === 'rest')
    return ['I can hear my own shape.', 'All 33 hands are home. Feel the last day pass in eleven seconds.']
  const count = c.motors.reduce((s, n) => s + n)
  return [
    count === 1
      ? 'One hand still turning.'
      : c.motors.filter(Boolean).length === 1
        ? count + ' hands still ' + (c.motors[0] ? 'mining.' : c.motors[1] ? 'refining.' : 'on patrol.')
        : count + ' hands still turning.',
    'Slide through seven days. Find a gap across all three traces.',
  ]
}

type Art = { print: Dayprint; hands: number }
function Print({ print, t }: { print: Dayprint; t: number }) {
  const pos = Math.floor(t / slice)
  return (
    <div className="ec5-print" aria-hidden="true">
      {print.map((v, i) => (
        <div key={i} data-light={pos === i} data-past={pos > i}>
          {v ? v.map((n, k) => <i key={k} style={{ height: Math.min(54, n * 4.2 + 2) }} />) : <small>×</small>}
        </div>
      ))}
    </div>
  )
}

export function Eclipse({ quiet }: { quiet: boolean }) {
  const m = useMind()
  const h = m.hearing
  const log = useEclipseLog()
  const [watch, tab] = useState(false)
  const [time, move] = useState(9)
  const [sealed, close] = useState(false)
  const [probes, track] = useState(new Set<number>())
  const [seen, mark] = useState(false)
  const [art, enter] = useState<Art | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [interrupted, flag] = useState(false)
  const [forgetFailed, failed] = useState(false)
  const noise = useRef<ReturnType<typeof speak>>(undefined)
  const action = useRef<HTMLButtonElement>(null)
  const playing = useRef(false)
  const [, tick] = useState(Date.now)
  const now = Date.now()
  const current = useMemo(() => glimpse(m, now), [m, Math.floor(now / 1000)])
  const linked = m.own && !m.preview && m.identities.length >= 2
  const alert = h.scanning || (h.caption?.priority ?? 0) >= 70
  const blocked =
    alert ||
    !!(
      m.own &&
      !m.preview &&
      m.hearing.readings.some((r) => r.kind === 'visitor' || (r.kind === 'power' && r.priority === 100))
    )
  useEffect(() => {
    // The same keyboard gesture returns from playback and starts another
    // pass. Leave focus alone if the player moved up to the mixer.
    if (art || (playing.current && document.activeElement === document.body))
      action.current?.focus({ preventScroll: true })
    playing.current = !!art
  }, [art])
  useEffect(() => {
    if (!watch) return
    const timer = window.setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [watch])
  useEffect(() => {
    function stop() {
      noise.current?.()
      noise.current = undefined
      if (document.hidden) enter(null)
    }
    document.addEventListener('visibilitychange', stop)
    return () => {
      document.removeEventListener('visibilitychange', stop)
      stop()
    }
  }, [])
  useEffect(() => {
    if (blocked || !h.active) {
      noise.current?.()
      noise.current = undefined
    }
    if (blocked && art) {
      flag(true)
      enter(null)
    }
  }, [blocked, h.active, art])
  // The live pulse and every foreground cue stay on the outer bus.
  useEffect(() => {
    if (!art || !h.active || blocked) return
    const stop = speak({ state: 'rest', motors: [0, 0, 0] }, art.hands, h.mix, art.print, elapsed)
    if (!stop) return
    sound.holdBreath(true)
    return () => {
      stop()
      sound.holdBreath(false)
    }
  }, [art, h.active, blocked])
  const beat = Math.floor(elapsed / 1050)
  useEffect(() => {
    if (!art || blocked || !h.mix.haptics || document.hidden) return
    const v = art.print[Math.floor((beat * 1050) / slice)]
    if (beat * 1050 >= totality) navigator.vibrate?.(touch.rest)
    else if (!v) navigator.vibrate?.(touch.lost)
    else navigator.vibrate?.([18, 100, 8 + Math.round(50 * Math.min(1, v.reduce((a, b) => a + b) / art.hands))])
  }, [art, beat, h.mix.haptics, blocked])
  useEffect(() => {
    if (!art) return
    const start = performance.now()
    const timer = window.setInterval(() => {
      const t = performance.now() - start
      if (t >= duration) {
        enter(null)
      } else setElapsed(t)
    }, 100)
    return () => clearInterval(timer)
  }, [art])

  function halt() {
    enter(null)
    noise.current?.()
    noise.current = undefined
    flag(false)
  }
  function play(piece: Art) {
    halt()
    if (blocked || document.hidden) return
    setElapsed(0)
    enter(piece)
  }
  function seek(next: number) {
    halt()
    move(next)
    const sample = exercise(next, sealed)
    if (sample.state === 'rest') mark(true)
    if (blocked || document.hidden) return
    noise.current = speak(sample, 33, h.mix)
    if (h.mix.haptics) navigator.vibrate?.(touch[sample.state])
  }
  const day = Math.floor(time / quarters)
  const reading = exercise(time, sealed)
  const found = reading.state === 'rest'
  const [title, help] = describe(reading)
  const memory = log.memory
  const hours = memory?.print.filter(Boolean).length
  const inShadow = elapsed >= totality
  const hour = art?.print[Math.floor(elapsed / slice)]
  const observation = linked && current.hands === m.identities.length
  const observer = m.state.player
  const reserve = observer.capacity - observer.load
  const activeRigs = Number(observer.mine.online) + Number(observer.refine.online)
  const readingAge = now - Date.parse(m.state.time)
  const publicView =
    !m.preview &&
    !m.identities.length &&
    m.state.status === 'live' &&
    observer.powerVerified &&
    observer.observedAt &&
    observer.observedAt <= now &&
    now - observer.observedAt < 105_000 &&
    readingAge >= -5000 &&
    readingAge < 20000 &&
    observer.height >= m.state.height &&
    observer.height <= m.state.height + 1
  const liveTitle = !linked
    ? 'I need two linked hands.'
    : !observation || current.state === 'lost'
      ? 'A reading is missing.'
      : current.state === 'danger'
        ? 'A warning takes priority.'
        : current.state === 'work'
          ? 'The machinery turns.'
          : 'All hands appear still.'
  const frame: EclipseFrame = art
    ? {
        hands: art.hands,
        motors: hour || [0, 0, 0],
        state: inShadow ? 'rest' : hour ? 'work' : 'lost',
        playback: elapsed / duration,
      }
    : watch
      ? observation
        ? { ...current, playback: null }
        : { state: 'lost', hands: 0, motors: [0, 0, 0], playback: null }
      : { ...reading, hands: 33, playback: null }
  const active = !!log.until

  return (
    <section
      className="ec5"
      data-mode={art ? 'print' : watch ? 'watch' : 'hunt'}
      data-tone={frame.state}
      aria-label="The eclipse"
    >
      <div className="ec5-space">
        <Sky frame={frame} quiet={quiet} />
        <div className="ec5-over">
          <div>
            <small>
              {watch
                ? art
                  ? 'Captured interval'
                  : 'Observation'
                : sealed
                  ? 'Unbroken week · rehearsal'
                  : 'Rehearsal · 33 hands'}
            </small>
            <h1>The eclipse</h1>
          </div>
          <div className="ec5-modes">
            <button
              onClick={() => {
                halt()
                tab(false)
              }}
              aria-pressed={!watch}
            >
              Hunt
            </button>
            <button
              onClick={() => {
                halt()
                tick(Date.now())
                tab(true)
              }}
              aria-pressed={watch}
            >
              My watch{(active || memory) && <span> ●</span>}
            </button>
          </div>
        </div>
      </div>
      <div className="ec5-below">
        {art ? (
          <>
            <div role="status">
              <small>{watch ? 'Captured · ' + art.hands + ' hands' : 'Rehearsal · day ' + (day + 1)}</small>
              <h3>{inShadow ? 'Only the pulse remains.' : 'A day passes through me.'}</h3>
              <p>
                {inShadow
                  ? 'Two beats. A space. Two beats.'
                  : 'One surge per hour of work. Static marks an unseen hour.'}
              </p>
            </div>
            <Print print={art.print} t={elapsed} />
            <button ref={action} className="ec5-go" onClick={halt}>
              <CircleStop size={17} />
              Return
            </button>
          </>
        ) : watch ? (
          <>
            <div role="status">
              <small>
                {active ? 'Watching this tab' : 'My watch'}
                {observation ? ' · ' + current.hands + ' hands' : ''}
              </small>
              <h3>{liveTitle}</h3>
              <p>
                {!linked
                  ? 'Only linked hands can tell me when their work is done.'
                  : active
                    ? 'I wait for work, then two fresh readings of every hand at rest. Duties continue.'
                    : 'Watch for the first shared rest after work. Duties continue.'}
              </p>
            </div>
            {publicView && (
              <p className="ec5-public">
                One public signal · {Math.abs(reserve).toLocaleString()} W {reserve < 0 ? 'short' : 'free'} ·{' '}
                {activeRigs} {activeRigs === 1 ? 'rig' : 'rigs'} online
              </p>
            )}
            {observation && current.state === 'work' && (
              <p className="ec5-public">
                {current.motors[0]} mining · {current.motors[1]} refining · {current.motors[2]} on other duties
              </p>
            )}
            {memory && (
              <div className="ec5-memory">
                <span>
                  {shortDate(memory.at)} · {memory.hands} hands · {hours} of 24 hours observed
                  {log.saved === false ? ' · This visit only' : ''}
                </span>
                <button ref={action} disabled={blocked} onClick={() => play(memory)}>
                  Replay
                </button>
                <button onClick={() => failed(!forgetEclipse())}>Forget</button>
                {forgetFailed && <p role="status">I could not clear this memory from this device.</p>}
              </div>
            )}
            <div className="ec5-controls">
              {linked || active ? (
                <button className="ec5-go" onClick={() => observeEclipse(active ? undefined : m)}>
                  <Radio size={16} />
                  {active ? 'End watch' : 'Begin watch'}
                </button>
              ) : (
                <button className="ec5-go" onClick={() => tab(false)}>
                  Return to rehearsal
                </button>
              )}
            </div>
            {(linked || active) && (
              <p className="ec5-privacy">
                Up to seven days while visible. Reloading or changing hands ends the watch. One local memory of
                hourly peaks replaces the last. Missing contact or a warning breaks the interval.
              </p>
            )}
          </>
        ) : (
          <>
            <div className="ec5-reading" role="status">
              <h3>{sealed && probes.size === 14 && reading.state === 'work' ? 'I let the week pass.' : title}</h3>
              <p>
                {!sealed || reading.state !== 'work'
                  ? help
                  : probes.size === 14
                    ? 'Every silence costs a hand its work. I leave them turning.'
                    : 'Find the closest approach in a week without a shared rest.'}
              </p>
            </div>
            <div className="ec5-days">
              <small>Day</small>
              <div className="ec5-week">
                {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                  <button
                    key={d}
                    aria-label={'Day ' + (d + 1)}
                    aria-pressed={day === d}
                    onClick={() => seek(d * quarters + (time % quarters))}
                  >
                    {d + 1}
                  </button>
                ))}
              </div>
              <div className="ec5-when">
                <button onClick={() => seek(cycle(time - 1))} aria-label="Previous quarter hour">
                  <ChevronLeft size={15} />
                </button>
                <time>{dial(time)}</time>
                <button onClick={() => seek(cycle(time + 1))} aria-label="Next quarter hour">
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
            <Signals time={time} sealed={sealed} seek={seek} />
            <div className="ec5-controls">
              {!h.active && !blocked && (
                <button className="ec5-ear" onClick={h.enable}>
                  <Ear size={17} />
                  Listen as I move
                </button>
              )}
              {seen && (
                <button
                  className="ec5-change"
                  onClick={() => {
                    halt()
                    close(!sealed)
                    track(new Set())
                    move(9)
                  }}
                >
                  {sealed ? 'Return to open week' : 'Try a week without rest'}
                </button>
              )}
              <button
                ref={action}
                className="ec5-go"
                disabled={found && blocked}
                onClick={() => {
                  if (found) return play({ print: imprint(time), hands: 33 })
                  const next = nearer(time, sealed)
                  if (sealed) track((visited) => new Set(visited).add(next))
                  seek(next)
                }}
              >
                {found ? (
                  <>
                    <Halo size={18} />
                    {h.active ? 'Hear the eclipse' : 'Enter totality'}
                  </>
                ) : (
                  <>
                    <ScanLine size={17} />
                    Next opening
                  </>
                )}
              </button>
            </div>
          </>
        )}
        {interrupted || blocked ? (
          <p role="status" className="ec5-notice">
            {h.scanning
              ? 'Listening to the sweep.'
              : blocked
                ? 'A warning takes priority.'
                : 'I stopped to listen. You can start again.'}
          </p>
        ) : null}
      </div>
    </section>
  )
}
