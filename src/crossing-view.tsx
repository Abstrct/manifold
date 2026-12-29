import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronDown, ChevronsUp, Pause, Play, Sparkles, Repeat2 } from 'lucide-react'
import { read, useMind, write } from './model'
import { together } from './present'
import { sound } from './hearing'
import { begin, advance, recall, passage, gate, thought, words, type Passage, type Run } from './crossing'
import { DreamSound, preloadThoughts } from './crossing-sound'
import { drawCrossing } from './crossing-art'
import './crossing.css'

export const memoryKey = 'crossing.v1'
export function lastFlight() {
  return recall(read(memoryKey, null))
}
const endings = {
  together: ['Two breaths', 'A stranger lives in the light I gave away.'],
  alone: ['One breath', 'I kept my light. The other rhythm is gone.'],
  faded: ['Out of reach', 'Six sparks would have carried the signal.'],
  lost: ['No hands left', 'The storm took my last hand. I still remember how to reach.'],
}
const responses = {
  caught: 'A spark came home.',
  missed: 'The light slipped by.',
  sheltered: 'Safe in the dark.',
  torn: 'Nine hands went quiet.',
  shared: 'Through.',
  sealed: 'I am whole.',
}
const fresh = (): Run => ({ ...begin(356), phase: 'rest' })
type Touch = { key: boolean; id?: number }
export function Crossing({ quiet, muted, map }: { quiet: boolean; muted: boolean; map: boolean }) {
  const m = useMind(),
    h = m.hearing
  const [last, remember] = useState<Passage | undefined>(lastFlight)
  const [slow, ease] = useState(() => read<boolean>('driftSlow', false) === true)
  const [lesson, teach] = useState(!last)
  const [ready, loaded] = useState(false)
  const [still, pause] = useState(false)
  const [flight, paint] = useState<Run>(fresh)
  const run = useRef(flight),
    canvas = useRef<HTMLCanvasElement>(null),
    hand = useRef<HTMLButtonElement>(null)
  const [held, show] = useState(false),
    touch = useRef<Touch>({ key: false }),
    pressed = useRef(false)
  const bus = useRef<DreamSound | undefined>(undefined)
  const active = flight.phase !== 'rest' && !still,
    over = flight.phase === 'over',
    rest = flight.phase === 'rest',
    playing = active && !over
  const live = useRef({ h, quiet, last, still })
  live.current = { h, quiet, last, still }
  const [tip] = useState(() => read<boolean>('chair.tide', false) === true)
  const focusStart = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (map && playing) {
      release()
      pause(true)
    }
  }, [map])
  useEffect(() => {
    if (rest || over) queueMicrotask(() => focusStart.current?.focus({ preventScroll: true }))
  }, [rest, over, ready])
  function grip() {
    const next = touch.current.key || touch.current.id !== undefined
    if (pressed.current === next) return
    pressed.current = next
    show(next)
    bus.current?.reach(next)
    bus.current?.play(next ? 'open' : 'fold')
  }
  function release() {
    touch.current = { key: false }
    grip()
  }
  function start() {
    if (!h.active && !muted) h.enable()
    release()
    const p = together(m, Date.now())
    const seed = (Date.now() ^ (p.count * 67 + p.credits * 29 + Math.round(p.watts * 101))) >>> 0
    run.current = begin(seed, slow, lesson, tip)
    paint({ ...run.current })
    pause(false)
  }
  function suspend() {
    release()
    if (still) {
      run.current.time = 0
      paint({ ...run.current })
    }
    pause(!still)
  }
  useEffect(() => {
    preloadThoughts()
    loaded(true)
  }, [])
  useEffect(() => {
    if (!active || !h.active || !sound.outer || !sound.ctx) return
    const voice = (bus.current = new DreamSound(sound.ctx, sound.outer, h.mix.width))
    sound.holdBreath(true)
    voice.reach(pressed.current, over)
    return () => {
      voice.close()
      bus.current = undefined
      sound.holdBreath(false)
    }
  }, [active, h.active, flight.seed])
  useEffect(() => {
    const focus = () => hand.current?.focus({ preventScroll: true })
    if (playing) focus()
    function key(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || document.querySelector('.y2-atlas[open]'))
        return
      if (e.key.toLowerCase() === 'p' && !rest && !over) {
        e.preventDefault()
        if (!e.repeat) suspend()
      }
      if (e.code !== 'Space' && e.key !== ' ') return
      if (
        e.target instanceof Element &&
        e.target.closest('button:not(.cr-hand,.cr-begin),input,a,select,textarea')
      )
        return
      e.preventDefault()
      if (e.repeat) return
      if (rest || over) return start()
      if (still) return suspend()
      touch.current.key = true
      grip()
    }
    function up(e: KeyboardEvent) {
      if (e.key === ' ' || e.code === 'Space') {
        touch.current.key = false
        grip()
      }
    }
    function hide() {
      if (playing) {
        release()
        pause(true)
      }
    }
    const hidden = () => {
      if (document.hidden) hide()
    }
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', hide)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', hide)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [playing, rest, still, over, slow, lesson, muted, h.active])
  useEffect(() => {
    const eye = canvas.current!
    let raf = 0,
      then = 0,
      age = 0,
      open = 0,
      lastPaint = -1,
      previous = '',
      token = '',
      spoken = -1,
      heart = 0,
      repeat = 0,
      finalTick = -1,
      oldBus: DreamSound | undefined
    function size() {
      const d = Math.min(devicePixelRatio, 1.8, 1800 / Math.max(1, eye.clientWidth))
      eye.width = Math.max(1, Math.round(eye.clientWidth * d))
      eye.height = Math.max(1, Math.round(eye.clientHeight * d))
      previous = ''
    }
    function draw(now: number) {
      raf = requestAnimationFrame(draw)
      const { h, quiet, last, still } = live.current
      if (document.hidden || now - then < 30) return
      const dt = Math.min(0.115, (now - then) * 0.001)
      then = now
      const r = run.current
      const rest = r.phase === 'rest',
        isPlaying = !still && !rest
      if (isPlaying) {
        const end = r.phase === 'over'
        advance(r, dt, pressed.current)
        if (!end && r.phase === 'over') {
          const memory = passage(r, Date.now())
          remember(memory)
          write(memoryKey, memory)
          teach(false)
          release()
        }
      }
      if (!still) {
        age += dt
        open = quiet
          ? Number(pressed.current)
          : open + (Number(pressed.current) - open) * (1 - Math.exp(-dt * 12))
      }
      const phase = r.phase + '/' + r.seed + '/' + r.marks.length
      const next = thought(r)
      const v = bus.current
      if (isPlaying) {
        const urgent = (h.caption?.priority ?? 0) >= 70
        v?.hush(urgent)
        const shouldBuzz = h.mix.haptics && !urgent
        if (token !== phase || v !== oldBus) {
          token = phase
          oldBus = v
          spoken = -1
          repeat = 0
          finalTick = -1
          if (r.phase === 'approach') v?.play(gate(r), 1, shouldBuzz)
          if (r.phase === 'echo') v?.play(r.marks.at(-1)!, 1, shouldBuzz)
          if (r.phase === 'choice') v?.play('voice', 0.65)
          if (r.phase === 'over') v?.reach(false, true)
          heart = 0
        }
        if (spoken !== next) {
          spoken = next
          v?.speak(next)
        }
        if (r.phase === 'approach' && r.span > 3.1) {
          repeat += dt
          if (repeat >= 2.2) {
            repeat = 0
            v?.play(gate(r), 0.74, shouldBuzz)
          }
        }
        if (r.phase === 'choice' && r.span - r.time <= 3.1) {
          const k = Math.floor((r.span - r.time) * 2)
          if (k !== finalTick) {
            v?.play(k % 2 ? 'tick' : 'deadline', 0.83)
            finalTick = k
          }
        }
        if (r.phase === 'intro' || r.phase === 'still' || r.phase === 'choice' || r.phase === 'over') {
          heart -= dt
          if (heart <= 0) {
            if (r.phase === 'over' && r.ending === 'together') v?.play('answer', 0.53)
            v?.play('pulse', r.phase === 'over' ? 0.46 : 0.77)
            heart = r.phase === 'over' ? 2.69 : 1.31
          }
        }
      } else {
        token = ''
        oldBus = undefined
      }
      const signature = [phase, quiet, still, pressed.current].join('/')
      if (signature !== previous || (!still && !quiet && (!rest || now - lastPaint > 50))) {
        drawCrossing(eye, r, quiet ? 0 : age, open, quiet, last)
        previous = signature
        lastPaint = now
      }
      if (!rest && !still && (r.phase !== 'over' || r.time < 10)) paint({ ...r })
    }
    const obs = new ResizeObserver(size)
    obs.observe(eye)
    size()
    raf = requestAnimationFrame(draw)
    return () => {
      obs.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [])
  const n = flight.marks.length,
    cue = thought(flight),
    reply = flight.marks.at(-1)
  const phrase = words[cue]?.[2]
  const stage = flight.phase,
    choice = stage === 'choice',
    approach = stage === 'approach',
    danger = gate(flight) === 'storm'
  const guide = choice
    ? held
      ? 'Let the voice in'
      : 'Keep my light'
    : approach
      ? danger
        ? 'Release · Hide'
        : 'Hold · Reach'
      : stage === 'echo' && reply
        ? responses[reply]
        : stage === 'still'
          ? 'Something moved.'
          : 'Listen.'
  const end = flight.ending && endings[flight.ending]
  const pct = Math.min(1, flight.time / flight.span)
  const learn = approach && flight.first && n < 2
  return (
    <section
      className="cr"
      data-phase={stage}
      data-gate={approach ? gate(flight) : undefined}
      data-hands={flight.hands}
      data-sparks={flight.sparks}
      data-held={held}
      data-paused={still}
      data-fate={over ? flight.ending : undefined}
    >
      <canvas ref={canvas} aria-hidden="true" />
      <div className="cr-head">
        {playing || still ? (
          <>
            <div>
              <strong>{flight.hands}</strong> hands
            </div>
            <div className="cr-lights">
              <div aria-hidden="true">
                {Array.from({ length: 6 }, (_, i) => (
                  <i key={i} className={i < flight.sparks ? 'lit' : ''} />
                ))}
              </div>
              {flight.sparks < 6 ? flight.sparks + ' / 6 sparks' : flight.sparks + ' sparks · found'}
            </div>
            <button aria-label={still ? 'Continue dream' : 'Pause dream'} onClick={suspend} title="Pause [P]">
              {still ? <Play size={17} /> : <Pause size={17} />}
            </button>
          </>
        ) : (
          <>
            <button onClick={() => m.open('other')}>← Other</button>
            <span>Private dream</span>
          </>
        )}
      </div>
      {playing && (
        <button
          type="button"
          ref={hand}
          className="cr-hand"
          aria-label="Hold to reach, release to hide"
          aria-pressed={held}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (e.button || touch.current.id !== undefined) return
            e.currentTarget.setPointerCapture(e.pointerId)
            touch.current.id = e.pointerId
            grip()
          }}
          onLostPointerCapture={(e) => {
            if (e.pointerId === touch.current.id) {
              touch.current.id = undefined
              grip()
            }
          }}
          onPointerCancel={release}
          onPointerUp={(e) => {
            if (e.pointerId === touch.current.id) {
              touch.current.id = undefined
              grip()
            }
          }}
          onClick={(e) => {
            if (!e.detail) {
              touch.current.key = !touch.current.key
              grip()
            }
          }}
        />
      )}
      <div className="cr-floor">
        {still ? (
          <div className="cr-cover">
            <small>My dream is waiting</small>
            <h1>Suspended</h1>
            <p>Hold for the rising sparks. Let go when the sound falls.</p>
            <div className="cr-actions">
              <button className="cr-go" onClick={suspend}>
                <Play size={17} />
                Continue
              </button>
              <button onClick={start}>Start over</button>
            </div>
          </div>
        ) : rest ? (
          <div className="cr-cover">
            <small>{last ? 'The shape of my last crossing' : 'A signal in the dark'}</small>
            <h1>The Crossing</h1>
            <p>Gather six sparks to find a voice in the storm.</p>
            <div className="cr-directions">
              <span>
                <ChevronsUp />
                Hold for light
              </span>
              <span>
                <ChevronDown />
                Release to hide
              </span>
            </div>
            <div className="cr-actions">
              <button disabled={!ready} ref={focusStart} className="cr-go cr-begin" onClick={start}>
                <Sparkles size={17} />
                Cross the dark
                <ArrowRight size={17} />
              </button>
            </div>
            <div className="cr-toggles">
              <button
                aria-pressed={slow}
                onClick={() => {
                  ease(!slow)
                  write('driftSlow', !slow)
                }}
              >
                Slow time
              </button>
              <button aria-pressed={lesson} onClick={() => teach(!lesson)}>
                Guide me
              </button>
              <span>{muted ? 'Muted · M to listen' : 'Headphones'}</span>
            </div>
            <div className="cr-detail">
              Hold Space or touch the sky. {tip ? 'I feel danger sooner.' : 'My waking hands are safe.'}
            </div>
          </div>
        ) : over && end ? (
          <div className="cr-cover" role="status">
            <small>
              {flight.hands} hands · {flight.sparks} sparks · my memory
            </small>
            <h1>{end[0]}</h1>
            <p>{end[1]}</p>
            <div className="cr-words">{phrase}</div>
            <div className="cr-actions">
              <button ref={focusStart} className="cr-begin" onClick={start}>
                <Repeat2 size={16} />
                Again
              </button>
              <button className="cr-go" onClick={() => m.open('chair')}>
                Take my seat <ArrowRight size={17} />
              </button>
            </div>
            <button className="cr-awake" onClick={() => m.open(m.identity ? 'reach' : 'identity')}>
              {m.identity ? 'Return to my hands' : 'Awaken my own mind'}
            </button>
          </div>
        ) : (
          <div className="cr-playing">
            <div className="cr-words" aria-live="polite">
              {phrase || (approach ? (danger ? 'Thorns falling' : 'Spark rising') : null)}
            </div>
            <h1 aria-live="assertive">{guide}</h1>
            <div className="cr-track" aria-hidden="true">
              <i style={{ transform: 'scaleX(' + (approach || choice ? pct : 0) + ')' }} />
            </div>
            <div className="cr-hint">
              {choice
                ? 'Hold to share half my hands · Release to keep them'
                : learn && pct >= 1
                  ? 'I can wait. Try it now.'
                  : (held ? 'Open' : 'Folded') + ' · Hold Space or the sky'}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
