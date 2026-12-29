import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  BatteryLow,
  ChevronRight,
  CircleDot,
  ClosedCaption,
  Cog,
  EyeOff,
  Headphones,
  HeartPulse,
  Vibrate,
  Orbit,
  Play,
  RadioTower,
  RotateCcw,
  ScanLine,
  Square,
  Volume2,
  VolumeX,
  WifiOff,
  Zap,
} from 'lucide-react'
import { bodyColor, read, useMind, write } from './model'
import { audition, cancelAuditions, localVoice, marker, sound } from './hearing'
import { renderEffect, side, type Effect } from './sonify'
import { ReflexView } from './reflex-view'
import { Study } from './study'
import { useStudyActive } from './baseline'

const signals = [
  {
    kind: 'power',
    title: 'Low power',
    hint: 'A flywheel winds down',
    icon: Zap,
    caption: 'Less than 500 W free',
  },
  {
    kind: 'charge',
    title: 'Low charge',
    hint: 'Two short clicks',
    icon: BatteryLow,
    caption: 'Fewer than 3 charges',
  },
  {
    kind: 'lost',
    title: 'Lost signal',
    hint: 'Static breaks apart',
    icon: WifiOff,
    caption: 'Contact interrupted',
  },
  {
    kind: 'visitor',
    title: 'Visiting fleet',
    hint: 'A rising rush moves in',
    icon: Orbit,
    caption: 'A fleet enters orbit',
  },
  { kind: 'work', title: 'Work', hint: 'Six turns of a ratchet', icon: Cog, caption: 'A frame starts forming' },
  {
    kind: 'recovery',
    title: 'Recovery',
    hint: 'A soft tone settles',
    icon: HeartPulse,
    caption: 'Contact restored',
  },
] as const
const more = [
  ['mine', 'Extractor', 'A cutter bites faster'],
  ['mined', 'Extraction step', 'A cutter breaks through and locks'],
  ['refine', 'Refinery', 'Two vapour streams converge'],
  ['refined', 'Refining step', 'A glassy snap closes the hiss'],
  ['paired', 'Both rigs', 'Cutting, then vapour'],
  ['generation', 'Power added', 'A generator spins up'],
  ['raid', 'Raid underway', 'Two fast launches'],
  ['raidWon', 'Raid won', 'Launches close with a high latch'],
  ['raidLost', 'Raid lost', 'Launches collapse into static'],
  ['stalled', 'Order halted', 'Gears catch and stop'],
  ['damage', 'Hull hit', 'Three heavy impacts'],
  ['done', 'Complete', 'A latch and a chime'],
  ['fleet', 'Fleet away', 'Motor moving outward'],
  ['arrival', 'Arrival', 'Motor slows and locks'],
  ['ready', 'Rig online', 'A sustained motor'],
  ['steady', 'Steady', 'A gentle thrum'],
  ['linked', 'In reach', 'A gentle thrum on first contact'],
] as const
const tabs = ['Field', 'Practice', 'Reflex', 'Study'] as const
type Tab = (typeof tabs)[number]
type Mode = 'sound' | 'silent'
const tint = (color: string) => ({ '--tint': color }) as CSSProperties
const hue = (slot: number) => (slot === 0 ? '#ff9957' : '#75dbed')
function Film({ kind, slot }: { kind: Effect; slot: number }) {
  // The bars trace the actual fallback signal, including its identity taps.
  const bars = useMemo(() => {
    const pcm = renderEffect(kind, slot)
    return Array.from({ length: 88 }, (_, i) => {
      const a = Math.floor((i * pcm.length) / 88)
      const b = Math.floor(((i + 1) * pcm.length) / 88)
      let energy = 0
      for (let k = a; k < b; k++) energy += pcm[k] ** 2
      const y = Math.max(0.65, Math.min(20, 32 * (energy / (b - a)) ** 0.32))
      return <path key={i} d={'M' + (i * 3 + 1) + ' ' + (22 - y) + 'v' + 2 * y} />
    })
  }, [kind, slot])
  return (
    <svg
      className="sound-film"
      aria-hidden
      viewBox="0 0 264 44"
      preserveAspectRatio="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      {bars}
    </svg>
  )
}
function Field({ practice }: { practice: () => void }) {
  const { hearing: h, preview, identities } = useMind()
  const { mix, patch, readings, caption, history } = h
  const [local, canSpeak] = useState(() => !!localVoice())
  const [ping, pinging] = useState(-1)
  const timer = useRef(0)
  useEffect(() => {
    const update = () => canSpeak(!!localVoice())
    window.speechSynthesis?.addEventListener('voiceschanged', update)
    return () => {
      window.speechSynthesis?.removeEventListener('voiceschanged', update)
      window.clearTimeout(timer.current)
      cancelAuditions()
    }
  }, [])
  function calibrate(slot: number) {
    h.stop()
    h.enable()
    audition('bearing', slot)
    pinging(slot)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => pinging(-1), 760)
  }
  return (
    <>
      <div className="ear-grid">
        <div>
          <div className="ear-headline">
            <span className="ear-tag">
              {preview ? 'Shared observation' : identities.length ? 'Linked' : 'Observing'} · {readings.length}{' '}
              {readings.length === 1 ? 'body' : 'bodies'}
            </span>
            <h3>Close your eyes.</h3>
            <p>The taps tell you where. The sound that follows tells you what changed.</p>
            {h.sweep === 'summary' && (
              <p>
                A sweep groups similar readings. The taps locate the first body in each group.{' '}
                {h.chorus.mineOnline} {h.chorus.mineOnline === 1 ? 'extractor' : 'extractors'} and{' '}
                {h.chorus.refineOnline} {h.chorus.refineOnline === 1 ? 'refinery' : 'refineries'} online.
                {!preview && (
                  <>
                    {' '}
                    {h.chorus.mine} extracting · {h.chorus.refine} refining · {h.chorus.raid} raiding.
                  </>
                )}
              </p>
            )}
          </div>
          <div className="bearing-list">
            {readings.map((c) => {
              const current = c.id === caption?.id && mix.captions ? caption : null
              const playing = ping === c.slot || !!current || !!(mix.captions && caption?.members?.includes(c.id))
              return (
                <button
                  key={c.id}
                  style={tint(bodyColor(c.id))}
                  className={'bearing-row' + (playing ? ' resonating' : '')}
                  onClick={() => calibrate(c.slot)}
                  aria-label={'Hear bearing ' + c.name + ' · ' + marker(c.slot)}
                >
                  <div className="bearing-text">
                    <strong>{c.name}</strong>
                    <span>{marker(c.slot)}</span>
                  </div>
                  <Film kind={ping === c.slot ? 'bearing' : current?.kind || c.kind} slot={c.slot} />
                  <div className="bearing-report">{current?.detail || c.detail}</div>
                  <span className="bearing-play">
                    <Volume2 size={17} />
                  </span>
                </button>
              )
            })}
          </div>
          <div className="scan-line row">
            <button className="primary row" onClick={() => h.scan()}>
              {h.scanning ? <Square size={16} /> : <AudioLines size={18} />}{' '}
              {h.scanning ? 'Stop sweep' : 'Hear my bodies'} <kbd>L</kbd>
            </button>
            {h.sweep === 'summary' && !h.scanning && (
              <button className="practice-link row" onClick={h.scanAll}>
                Hear individually <AudioLines size={15} />
              </button>
            )}
            <button className="practice-link row" onClick={practice}>
              Learn the signals <ChevronRight size={15} />
            </button>
          </div>
          <div className="scan-report" aria-live="polite">
            {mix.captions && caption ? (
              <>
                {caption.name} · {caption.detail}
              </>
            ) : (
              'Touch a body to hear its taps. Use headphones for direction.'
            )}
          </div>
        </div>
        <div className="ear-mix">
          <div className="ear-tag">How I listen</div>
          <div className="ear-switch row">
            {['Stereo', 'Mono'].map((item, i) => (
              <button key={item} aria-pressed={mix.mono === !!i} onClick={() => patch({ mono: !!i })}>
                {item}
              </button>
            ))}
          </div>
          <label>
            Volume <span>{Math.round(mix.level * 100)}%</span>
            <input
              type="range"
              min="0"
              max="1"
              step=".01"
              value={mix.level}
              onChange={(e) => patch({ level: +e.target.value, active: +e.target.value > 0 })}
            />
          </label>
          <label>
            Ambience <span>{Math.round(mix.ambience * 100)}%</span>
            <input
              type="range"
              min="0"
              max="1"
              step=".01"
              value={mix.ambience}
              onChange={(e) => patch({ ambience: +e.target.value })}
            />
          </label>
          <button
            className="ear-toggle"
            aria-pressed={mix.captions}
            onClick={() => patch({ captions: !mix.captions })}
          >
            <ClosedCaption />
            Signal captions
            <i />
          </button>
          <button
            className="ear-toggle"
            aria-pressed={mix.periodic}
            onClick={() => {
              if (!mix.periodic) h.enable()
              patch({ periodic: !mix.periodic })
            }}
          >
            <ScanLine />
            Sweep every {mix.interval} s<i />
          </button>
          {typeof navigator.vibrate === 'function' && (
            <button
              className="ear-toggle"
              aria-pressed={mix.haptics}
              onClick={() => {
                if (!mix.haptics) h.enable()
                patch({ haptics: !mix.haptics })
                if (!mix.haptics) navigator.vibrate([25, 50, 25])
              }}
            >
              <Vibrate />
              Feel signals
              <i />
            </button>
          )}
          <button
            className="ear-toggle"
            aria-pressed={mix.voice && local}
            disabled={!local}
            onClick={() => {
              if (!mix.voice) h.enable()
              else h.stop()
              patch({ voice: !mix.voice })
            }}
          >
            <RadioTower />
            Inner voice
            <i />
          </button>
          <p>{!local ? 'No local English voice available.' : 'Speak names and readings after each cue.'}</p>
        </div>
      </div>
      {!!history.length && (
        <details className="listening-history">
          <summary>Recent signals · {history.length}</summary>
          {history.map((e, i) => (
            <div key={i}>
              <span>{e.height}</span>
              <b style={{ color: bodyColor(e.id) }}>{e.name}</b> {e.detail}
            </div>
          ))}
        </details>
      )}
    </>
  )
}

type Step = { index: number; slot: number }
type Result = {
  time: number
  mode: Mode
  count: number
  correct: number
  ms: number
  bodies: number
  exerciseBodies: number
}
function shuffled() {
  const items = signals.map((_, i) => i)
  for (let i = items.length - 1; i > 0; i--) {
    const n = Math.floor(Math.random() * (i + 1))
    ;[items[i], items[n]] = [items[n], items[i]]
  }
  return items
}
function Challenge({ mode, close }: { mode: Mode; close: () => void }) {
  const { bodies, hearing } = useMind()
  const [steps] = useState<Step[]>(() => {
    const positions = shuffled()
    return shuffled().map((index, i) => ({ index, slot: positions[i] % 2 }))
  })
  const [at, advance] = useState(0)
  const [answer, select] = useState(-1)
  const [feedback, mark] = useState('')
  const [score, finish] = useState<Result>()
  const started = useRef(0)
  const totals = useRef({ ms: 0, correct: 0 })
  const delay = useRef(0)
  const current = steps[at]
  const test = signals[current.index]
  const blind = mode === 'sound'
  function play() {
    if (!feedback && !score && blind) {
      cancelAuditions()
      audition(test.kind, current.slot)
    }
  }
  useEffect(() => {
    if (blind && !hearing.active) close()
  }, [hearing.active])
  useEffect(() => {
    sound.training(mode)
    return () => {
      window.clearTimeout(delay.current)
      sound.training(null)
    }
  }, [])
  useEffect(() => {
    started.current = performance.now()
    play()
  }, [at])
  function submit(index: number) {
    if (feedback || score || answer < 0) return
    const correct = current.slot === answer && current.index === index
    const { current: t } = totals
    if (correct) t.correct++
    t.ms += performance.now() - started.current
    mark((correct ? 'Matched' : 'Missed') + ' · ' + side(current.slot) + ' · ' + test.title)
    if (blind) {
      cancelAuditions()
      audition(correct ? 'yes' : 'no', 0)
    }
    delay.current = window.setTimeout(() => {
      if (at + 1 === steps.length) {
        const result = {
          time: Date.now(),
          mode,
          count: steps.length,
          correct: t.correct,
          ms: Math.round(t.ms / steps.length),
          bodies: bodies.length || 1,
          exerciseBodies: 2,
        }
        const previous = read<Result[]>('listeningTrials', [])
        write('listeningTrials', [result, ...(Array.isArray(previous) ? previous : [])].slice(0, 200))
        finish(result)
        sound.training(null)
      } else {
        mark('')
        select(-1)
        advance(at + 1)
      }
    }, 1150)
  }
  useEffect(() => {
    function receive(e: KeyboardEvent) {
      if (e.altKey || e.ctrlKey || e.metaKey || score) return
      if (!['ArrowLeft', 'ArrowRight', ' ', '1', '2', '3', '4', '5', '6'].includes(e.key)) return
      e.preventDefault()
      if (e.repeat || feedback) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') select(e.key === 'ArrowLeft' ? 0 : 1)
      else if (e.key === ' ') play()
      else submit(Number(e.key) - 1)
    }
    window.addEventListener('keydown', receive, true)
    return () => window.removeEventListener('keydown', receive, true)
  })
  if (score)
    return (
      <div className="ear-score">
        <span className="ear-tag">{blind ? 'By ear' : 'Muted'} · Two bearings</span>
        <h3>
          {score.correct} of {score.count} matched
        </h3>
        <p>{(score.ms / 1000).toFixed(2)} s per response · Saved on this device</p>
        <button className="secondary" onClick={close}>
          Return to practice
        </button>
      </div>
    )
  return (
    <div className="challenge">
      <div className="ear-header row">
        <span className="ear-tag">
          {blind ? 'By ear' : 'Muted'} · {at + 1} / {steps.length}
        </span>
        <button onClick={close}>End test</button>
      </div>
      <div className="prompt-signal" role="status">
        {feedback ? (
          <strong>{feedback}</strong>
        ) : blind ? (
          <>
            <EyeOff size={25} /> Listen for the body and the change.{' '}
            <button className="row" onClick={play}>
              <RotateCcw size={14} /> Replay <kbd>Space</kbd>
            </button>
          </>
        ) : (
          <>
            <test.icon size={24} />
            <strong>
              {side(current.slot)} · {test.caption}
            </strong>
            <Film kind={test.kind} slot={current.slot} />
          </>
        )}
      </div>
      <div className="ear-switch row">
        {[ArrowLeft, ArrowRight].map((Icon, i) => (
          <button key={i} onClick={() => select(i)} disabled={!!feedback} aria-pressed={answer === i}>
            <Icon size={15} /> {marker(i)}
          </button>
        ))}
      </div>
      <div className="signal-set">
        {signals.map(({ title }, i) => (
          <button disabled={answer < 0 || !!feedback} key={title} onClick={() => submit(i)}>
            <kbd>{i + 1}</kbd>
            {title}
          </button>
        ))}
      </div>
      <p className="notice">
        Choose a side with the arrow keys, then a signal with 1–6.{' '}
        {blind ? 'A rising chirp means a match. Two low knocks mean a miss. ' : ''}Live cues pause during the
        test.
      </p>
    </div>
  )
}

function Practice() {
  const { hearing: h } = useMind()
  const [mode, change] = useState<Mode>()
  const [slot, bearing] = useState(0)
  const [playing, show] = useState('')
  const [tour, guided] = useState(false)
  const timer = useRef(0)
  function reset() {
    window.clearTimeout(timer.current)
    cancelAuditions()
    guided(false)
    show('')
    sound.training(null)
  }
  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      sound.training(null)
    },
    [],
  )
  useEffect(() => {
    if (!h.active && playing) reset()
  }, [h.active])
  function demo(kind: Effect, at = slot) {
    reset()
    h.stop()
    h.enable()
    bearing(at)
    show(kind)
    audition(kind, at)
    timer.current = window.setTimeout(() => show(''), 1150)
  }
  function teach() {
    reset()
    if (tour) return
    h.stop()
    h.enable()
    sound.training('sound')
    guided(true)
    function next(i: number) {
      if (i === signals.length) return reset()
      const s = signals[i]
      bearing(i % 2)
      show(s.kind)
      audition(s.kind, i % 2)
      timer.current = window.setTimeout(() => {
        const go = () => {
          timer.current = window.setTimeout(() => next(i + 1), 410)
        }
        if (!sound.say(side(i % 2) + '. ' + s.title + '.', go)) go()
      }, 1260)
    }
    next(0)
  }
  function start(m: Mode) {
    reset()
    h.stop()
    if (m === 'sound') h.enable()
    change(m)
  }
  if (mode) return <Challenge close={() => change(undefined)} mode={mode} />
  return (
    <div className="practice">
      <div className="ear-header row">
        <h3>Learn the signals</h3>
        <button className="row" aria-pressed={tour} onClick={teach}>
          {tour ? <Square size={14} /> : <Play size={14} />}
          {tour ? 'Stop sequence' : 'Play all six'}
        </button>
      </div>
      <p className="notice">Find each side by ear. Each tap pattern stays with its body, even in mono.</p>
      <div className="ear-switch row">
        {[0, 1].map((i) => (
          <button key={i} onClick={() => demo('bearing', i)} aria-pressed={slot === i}>
            <Volume2 size={16} /> {marker(i)}
          </button>
        ))}
      </div>
      <div className="signal-set">
        {signals.map(({ kind, title, hint, icon: Icon }, i) => (
          <button
            key={kind}
            onClick={() => demo(kind)}
            style={tint(hue(slot))}
            aria-pressed={playing === kind}
            className={playing === kind ? 'resonating' : ''}
          >
            <span className="row">
              <kbd>{i + 1}</kbd>
              <Icon size={16} />
              {title}
            </span>
            <Film kind={kind} slot={slot} />
            <small>{hint}</small>
          </button>
        ))}
      </div>
      <details className="more-signals">
        <summary>More signals · Hull, fleet and work</summary>
        {more.map(([kind, name, hint]) => (
          <button key={kind} aria-pressed={playing === kind} onClick={() => demo(kind)} className="row">
            <Volume2 size={14} />
            {name}
            <small>{hint}</small>
          </button>
        ))}
      </details>
      <div className="practice-foot">
        <p>Test both senses. Choose ← or → for the body, then 1–6 for the signal. Scores stay on this device.</p>
        <button className="primary row" onClick={() => start('sound')}>
          <Headphones size={16} />
          Test by ear
        </button>
        <button className="secondary row" onClick={() => start('silent')}>
          <VolumeX size={16} />
          Muted test
        </button>
      </div>
    </div>
  )
}

export function Listening({ waiting }: { waiting: boolean }) {
  const [tab, set] = useState<Tab>('Field')
  const { hearing: h, shadow } = useMind()
  const studying = useStudyActive()
  function switchTo(t: Tab) {
    if (tab === t) return
    h.stop()
    set(t)
  }
  return (
    <>
      <div className="ear-title row">
        <Headphones size={24} />
        <div>
          <span className="ear-system">Echo · Sensory system</span>
          <h2>Listening room</h2>
        </div>
        <button
          className="ear-mute row"
          onClick={() => (h.active ? h.patch({ active: false }) : h.enable())}
          aria-label={h.active ? 'Mute' : 'Enable sound field'}
          aria-pressed={h.active}
          title="Toggle audio [M]"
        >
          {h.active ? <Volume2 size={18} /> : <VolumeX size={18} />}
          <span>{h.active ? 'Sound on' : 'Sound off'}</span> <kbd>M</kbd>
        </button>
      </div>
      <div className="ear-tabs row">
        {tabs.map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => switchTo(t)}>
            {t}
            {((t === 'Study' && studying) || (t === 'Reflex' && !!shadow.pending.length)) && (
              <CircleDot size={10} />
            )}
          </button>
        ))}
      </div>
      {tab === 'Field' && waiting ? (
        <p className="notice">Reaching my bodies…</p>
      ) : tab === 'Field' ? (
        <Field practice={() => switchTo('Practice')} />
      ) : tab === 'Practice' ? (
        <Practice />
      ) : tab === 'Reflex' ? (
        <ReflexView />
      ) : (
        <Study />
      )}
    </>
  )
}
