import { memo, useEffect, useId, useRef, useState } from 'react'
import {
  ArrowRight,
  AudioLines,
  ChevronRight,
  OctagonX,
  Radio,
  Repeat2,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react'
import { read, useMind, write } from './model'
import { sound } from './hearing'
import {
  begin,
  contributed,
  correct,
  countFor,
  dictionary,
  move,
  opposite,
  role,
  senses,
  turn,
  validSeed,
  type Move,
  type Seat,
  type Sense,
  type Sign,
  type Visit,
} from './gesture'
import './gesture.css'

const words = 'pressure.v1'
const randomSeed = () => Math.floor(Math.random() * 9)
const signName = (s: Sense) => (s === 'power' ? 'Refinery' : 'Fleet')
const describe = (s: Sense, n: number) =>
  s === 'power' ? 'Refine on beat ' + n : 'Cross in ' + n + (n === 1 ? ' beat' : ' beats')
const counts = [1, 2, 3]
const marks = [1, 2, 3, 4, 5]
const nerves = Array.from({ length: 30 }, (_, i) => {
  const f = i - 14.5
  return (
    'M 0 ' +
    (125 + f * 3) +
    ' C 92 ' +
    (125 + f * 1.5) +
    ' 116 ' +
    (125 + f * 10) +
    ' 211 ' +
    (125 + f * 5) +
    ' S 341 ' +
    (125 - f * 2) +
    ' 430 ' +
    (125 + f * 0.7)
  )
})
const Cell = memo(function Cell({ side }: { side: Sense }) {
  const id = useId()
  return (
    <g className={'ge4-' + side} transform={side === 'fleet' ? 'translate(900) scale(-1 1)' : undefined}>
      <defs>
        <radialGradient id={id}>
          <stop stopColor="currentColor" stopOpacity=".85" />
          <stop offset=".1" stopColor="currentColor" stopOpacity=".22" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      {nerves.map((d, i) => (
        <path
          key={i}
          d={d}
          stroke="currentColor"
          strokeWidth={i % 6 === 0 ? 1.4 : 0.7}
          opacity={i % 6 === 0 ? 0.56 : 0.19}
          fill="none"
        />
      ))}
      <circle cx="211" cy="125" r="128" fill={'url(#' + id + ')'} />
      <g transform="translate(211 125)">
        {Array.from({ length: 19 }, (_, i) => (
          <ellipse
            key={i}
            rx={57 + i * 1.5}
            ry={25 + i * 1.6}
            fill="none"
            stroke="currentColor"
            opacity={0.14 + (0.47 * (i % 5)) / 5}
            strokeWidth={i % 5 === 0 ? 1.7 : 0.9}
            transform={'rotate(' + i * 10 + ')'}
          />
        ))}
        <circle r="91" fill="none" stroke="currentColor" strokeWidth="1.7" strokeDasharray="1 8" />
        <circle r="11" fill="currentColor" />
        <circle r="5" fill="white" />
      </g>
    </g>
  )
})
function Membrane({ sense, count }: { sense?: Sense; count: number }) {
  return (
    <svg className="ge4-field" data-sense={sense} viewBox="0 0 900 250" aria-hidden>
      <Cell side="power" />
      <Cell side="fleet" />
      {Array.from({ length: count || 1 }, (_, i) => (
        <ellipse
          key={i}
          cx="450"
          cy="125"
          fill="none"
          rx={11 + i * 5}
          ry={22 + i * 15}
          stroke={count ? '#fff5dc' : '#829caa'}
          strokeWidth="1.7"
        />
      ))}
      <circle cx="450" cy="125" r="4" fill="#ffeaca" />
    </svg>
  )
}
function Pulse({ n, lit = 0 }: { n: number; lit?: number }) {
  return (
    <span className="ge4-pulse" aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <i key={i} className={i < lit ? 'ge4-lit' : ''} />
      ))}
    </span>
  )
}

type Link = { channel: BroadcastChannel; seat: Seat; peer: string; id: string; room: string }
type Page = 'home' | 'pair' | 'host' | 'join' | 'visit' | 'teach' | 'gone'

export function Gesture() {
  const { hearing: h } = useMind()
  const [page, view] = useState<Page>('home')
  const [visit, show] = useState<Visit>(() => begin(randomSeed()))
  const current = useRef(visit)
  const [covered, cover] = useState(false)
  const [book, learn] = useState(() => dictionary(read(words, [])))
  const [lesson, teach] = useState<Sign>()
  const [guess, guessBeat] = useState<number>()
  const [mute, silence] = useState(false)
  const [lit, light] = useState<{ sense: Sense; n: number }>()
  const [held, press] = useState(0)
  const [code, enter] = useState('')
  const [explanation, note] = useState('')
  const link = useRef<Link | null>(null)
  const fingers = useRef<{ key: number; start: number } | undefined>(undefined)
  const ticking = useRef<number | undefined>(undefined)
  const timers = useRef<number[]>([])
  const joinWait = useRef<number | undefined>(undefined)
  const audio = useRef(h)
  audio.current = h
  const stopTone = () => {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
    light(undefined)
  }
  function lift() {
    window.clearInterval(ticking.current)
    fingers.current = undefined
    press(0)
  }
  function knock(sense: Sense) {
    if (!document.hidden && (audio.current.caption?.priority ?? 0) < 70 && audio.current.active && !mute)
      sound.play('bearing', sense === 'power' ? 0 : 12, false, 0.88)
  }
  function signal(sense: Sense, n: number) {
    stopTone()
    for (let i = 0; i < n; i++)
      timers.current.push(
        window.setTimeout(() => {
          if (document.hidden) return
          light({ sense, n: i + 1 })
          knock(sense)
        }, i * 350),
      )
    timers.current.push(window.setTimeout(() => light(undefined), n * 350 + 240))
  }
  const paired = link.current?.seat
  const seat = paired ?? turn(visit)
  const me = role(visit, seat)
  const their = role(visit, opposite(seat))
  const own = senses(visit)[me]
  const incoming = visit.signs[opposite(seat)]
  const reveal = visit.stage === 'reveal'
  const waiting = !!paired && !reveal && seat !== turn(visit)
  const sending = visit.stage === 'offer' || visit.stage === 'answer'
  const privateView = page === 'visit' && !waiting && !covered && !reveal
  const passed = correct(visit)
  const finished = passed && visit.index === 2
  const pairable = typeof BroadcastChannel !== 'undefined' && typeof crypto.randomUUID === 'function'
  function disconnect(announce = true) {
    const l = link.current
    if (l) {
      if (announce && l.peer) l.channel.postMessage({ from: l.id, to: l.peer, type: 'stop' })
      l.channel.close()
      link.current = null
    }
    window.clearTimeout(joinWait.current)
  }
  function reset(to: Page = 'home', announce = true) {
    disconnect(announce)
    lift()
    stopTone()
    current.current = begin(randomSeed())
    show(current.current)
    cover(false)
    enter('')
    teach(undefined)
    guessBeat(undefined)
    note('')
    view(to)
  }
  function apply(game: Visit, local = false) {
    const prev = current.current
    current.current = game
    lift()
    stopTone()
    show(game)
    view('visit')
    cover(local && game.stage !== 'reveal' && (prev.stage === 'reveal' || turn(prev) !== turn(game)))
  }
  function send(action: Move) {
    const l = link.current
    const old = current.current
    const player = l?.seat ?? seat
    if (covered || visit.revision !== old.revision) return
    const updated = move(old, player, old.revision, action)
    if (updated === old) return
    if (l) l.channel.postMessage({ type: 'move', revision: old.revision, action, from: l.id, to: l.peer })
    apply(updated, !l)
  }
  function pair(seat: Seat) {
    if (link.current || !pairable) return
    const id = crypto.randomUUID()
    const room = seat === 'A' ? String(100000 + Math.floor(Math.random() * 900000)) : code
    if (!/^\d{6}$/.test(room)) return
    let channel: BroadcastChannel
    try {
      channel = new BroadcastChannel('echo.pressure.local.' + room)
    } catch {
      note('Local tabs cannot connect here. Pass the screen instead.')
      return
    }
    const l: Link = { channel, seat, peer: '', room, id }
    link.current = l
    view(seat === 'A' ? 'host' : 'join')
    channel.onmessage = ({ data: d }) => {
      if (
        link.current !== l ||
        !d ||
        typeof d !== 'object' ||
        typeof d.from !== 'string' ||
        d.from.length !== 36 ||
        d.from === id
      )
        return
      if (!l.peer && seat === 'A' && d.type === 'join') {
        l.peer = d.from
        const game = begin(randomSeed())
        channel.postMessage({ type: 'start', from: id, to: l.peer, seed: game.seed })
        apply(game)
        return
      }
      if (d.to !== id) return
      if (!l.peer && seat === 'B' && d.type === 'start' && validSeed(d.seed)) {
        window.clearTimeout(joinWait.current)
        l.peer = d.from
        apply(begin(d.seed))
        return
      }
      if (l.peer !== d.from) return
      if (d.type === 'stop') return reset('gone', false)
      if (d.type !== 'move') return
      const next = move(current.current, opposite(seat), d.revision, d.action)
      if (next !== current.current) {
        if (next.stage === 'halt') reset('gone', false)
        else apply(next)
      }
    }
    if (seat === 'B') {
      channel.postMessage({ type: 'join', from: id })
      joinWait.current = window.setTimeout(() => {
        if (link.current === l && !l.peer) {
          reset('pair')
          note('No answer. Check the code and use the same browser profile.')
        }
      }, 6000)
    }
  }
  useEffect(() => {
    function hidden() {
      if (document.hidden) {
        lift()
        stopTone()
      }
    }
    function leave() {
      reset('gone')
    }
    function changed(event: StorageEvent) {
      if (event.key === 'echo.' + words || event.key === null) learn(dictionary(read(words, [])))
    }
    window.addEventListener('storage', changed)
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('storage', changed)
      window.clearInterval(ticking.current)
      timers.current.forEach((t) => window.clearTimeout(t))
      disconnect()
    }
  }, [])
  useEffect(() => {
    if (privateView) {
      if (incoming && visit.stage !== 'depart') signal(their, incoming)
      else if (!incoming) signal(me, own)
    }
  }, [privateView, visit.revision])
  function remember(which: Seat) {
    const sign = contributed(visit, which)
    if (!sign) return
    const result = dictionary([...dictionary(read(words, book)), sign])
    learn(result)
    write(words, result)
  }
  function startPress(key: number) {
    if (fingers.current) return
    stopTone()
    const start = performance.now()
    fingers.current = { key, start }
    let count = 1
    press(count)
    knock(me)
    ticking.current = window.setInterval(() => {
      const next = countFor(performance.now() - start)
      if (count === next) return
      count = next
      press(count)
      knock(me)
      if (count === 3) window.clearInterval(ticking.current)
    }, 32)
  }
  function release(key: number) {
    if (!fingers.current || fingers.current.key !== key) return
    const n = countFor(performance.now() - fingers.current.start)
    lift()
    send({ kind: 'sign', value: n })
  }
  const caption =
    page === 'visit'
      ? reveal
        ? 'Two accounts'
        : covered
          ? 'Private handoff'
          : waiting
            ? 'Waiting for the other hand'
            : me === 'power'
              ? 'I hear the refinery'
              : 'I see the fleet'
      : page === 'teach'
        ? 'Teach a sign'
        : page === 'gone'
          ? 'The visit ended'
          : 'Invent a language'
  const quiet = !h.active || mute
  const tabs = page === 'pair' || page === 'host' || page === 'join'
  return (
    <section className="ge4-room" aria-label="Invent a language">
      <div className="ge4-bar">
        <div>
          <div className="ge4-label">
            <Waves size={15} />{' '}
            {page === 'visit'
              ? 'Visit ' + (visit.index + 1) + ' / 3 · ' + (paired ? 'Two tabs' : 'Pass & play')
              : 'Two minds · Signal rehearsal'}
          </div>
          <h2>{caption}</h2>
        </div>
        <div className="ge4-tools">
          <button
            aria-label={quiet ? 'Listen to signs' : 'Mute signs'}
            onClick={() => {
              stopTone()
              if (quiet && !h.active) h.enable()
              silence(!quiet)
            }}
          >
            {quiet ? <VolumeX size={16} /> : <Volume2 size={16} />}
            {quiet ? 'Listen' : 'Mute signs'}
          </button>
          {(page === 'visit' || page === 'host' || page === 'join') && (
            <button className="ge4-stop" onClick={() => reset('gone')}>
              <OctagonX size={16} />
              Emergency stop
            </button>
          )}
        </div>
      </div>
      <div className="ge4-stage">
        <Membrane sense={lit?.sense ?? (privateView ? me : lesson?.sense)} count={held || lit?.n || 0} />
        {page === 'home' && (
          <>
            <div className="ge4-sides">
              <div>
                <span>Power</span>
                <b>Refinery beat</b>
                <p>4, 5 or 6</p>
              </div>
              <div>
                <span>Fleet</span>
                <b>Transit time</b>
                <p>1, 2 or 3 beats</p>
              </div>
            </div>
            <h3>One sign between us.</h3>
            <p>
              My visitor must clear orbit just as I refine. Leave early and I lose cover. Leave late and the
              refinery stalls. Each of us knows half the timing.
            </p>
            <div className="ge4-controls">
              <button
                className="ge4-hot"
                onClick={() => {
                  apply(begin(randomSeed()))
                  cover(true)
                }}
              >
                Pass &amp; play <ArrowRight size={16} />
              </button>
              {pairable && (
                <button onClick={() => view('pair')}>
                  <Radio size={16} />
                  Pair two tabs
                </button>
              )}
            </div>
            <p className="ge4-caption">
              Two people · Three changing visits · Each sends one sign. No game orders.
            </p>
          </>
        )}
        {tabs && (
          <>
            <h3>
              {page === 'host'
                ? 'My pairing code'
                : page === 'join'
                  ? 'Listening for the other tab…'
                  : 'A local channel'}
            </h3>
            <p>
              Use this room in two tabs of the same browser profile. Only exercise signals and choices pass
              between tabs. Both can leave at any time.
            </p>
            {page === 'host' ? (
              <strong className="ge4-code">{link.current?.room}</strong>
            ) : page === 'pair' ? (
              <div className="ge4-controls">
                <button className="ge4-hot" onClick={() => pair('A')}>
                  Make a code
                </button>
                <span>or</span>
                <input
                  aria-label="Pairing code"
                  inputMode="numeric"
                  placeholder="6 digits"
                  maxLength={6}
                  value={code}
                  onChange={(e) => enter(e.target.value.replace(/\D/g, ''))}
                />
                <button disabled={code.length !== 6} onClick={() => pair('B')}>
                  Join tab
                </button>
              </div>
            ) : null}
            <p role="status">{explanation}</p>
            <div className="ge4-controls">
              <button onClick={() => reset()}>Cancel</button>
            </div>
          </>
        )}
        {page === 'gone' && (
          <>
            <h3 role="alert">The signal has stopped.</h3>
            <p>
              Our private readings and this visit’s gestures are gone. Any signs we chose to keep stay in the
              dictionary.
            </p>
            <div className="ge4-controls">
              <button onClick={() => reset()}>Return to language</button>
            </div>
          </>
        )}
        {page === 'visit' && (covered || waiting) && (
          <>
            <h3 role="status">
              {covered ? 'Pass to mind ' + turn(visit) : 'Mind ' + opposite(seat) + ' has the turn.'}
            </h3>
            <p>
              {covered
                ? 'Keep your reading to yourself. Share one pressure gesture.'
                : 'My partner can send one sign. I can leave at any time.'}
            </p>
            {covered && (
              <div className="ge4-controls">
                <button className="ge4-hot" onClick={() => cover(false)}>
                  Take my sense <ChevronRight size={16} />
                </button>
              </div>
            )}
          </>
        )}
        {privateView && (
          <>
            <div className="ge4-senses">
              <button className={'ge4-' + me} onClick={() => signal(me, own)}>
                <span>
                  Mind {seat} · {signName(me)}
                </span>
                <strong>{describe(me, own)}</strong>
                <Pulse n={own} lit={lit?.sense === me ? lit.n : 0} />
                <span>
                  <AudioLines size={14} /> Repeat reading
                </span>
              </button>
              {incoming > 0 && (
                <button className={'ge4-' + their} onClick={() => signal(their, incoming)}>
                  <span>Their sign · {signName(their)}</span>
                  <strong>
                    {incoming} {incoming === 1 ? 'pulse' : 'pulses'}
                  </strong>
                  <Pulse n={incoming} lit={lit?.sense === their ? lit.n : 0} />
                  <span>
                    <AudioLines size={14} /> Repeat sign
                  </span>
                </button>
              )}
            </div>
            {sending ? (
              <div className="ge4-send">
                <h3>{incoming ? 'Answer with one sign.' : 'Give my timing a shape.'}</h3>
                <p>Hold for one, two or three pulses. Release to send. Or choose a pattern.</p>
                <div className="ge4-controls">
                  <button
                    className="ge4-pad"
                    aria-label="Hold to send pressure"
                    onPointerDown={(e) => {
                      if (e.isPrimary && e.button === 0) {
                        e.currentTarget.setPointerCapture(e.pointerId)
                        startPress(e.pointerId)
                      }
                    }}
                    onPointerUp={(e) => release(e.pointerId)}
                    onPointerCancel={lift}
                    onLostPointerCapture={lift}
                    onKeyDown={(e) => {
                      if (e.key === ' ' || e.key === 'Enter') {
                        e.preventDefault()
                        if (!e.repeat) startPress(-1)
                      }
                    }}
                    onKeyUp={(e) => {
                      if (e.key === ' ' || e.key === 'Enter') {
                        e.preventDefault()
                        release(-1)
                      }
                    }}
                    onBlur={lift}
                  >
                    {held ? (
                      <Pulse n={3} lit={held} />
                    ) : (
                      <>
                        <Waves size={18} />
                        Hold
                      </>
                    )}
                  </button>
                  {counts.map((n) => (
                    <button
                      key={n}
                      aria-label={'Send ' + n + (n === 1 ? ' pulse' : ' pulses')}
                      className="ge4-pattern"
                      onClick={() => send({ kind: 'sign', value: n })}
                    >
                      <Pulse n={n} />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <h3>On which beat do we part?</h3>
                <p>
                  Choose the refinery beat minus transit time. Your partner’s choice stays hidden until both
                  decide.
                </p>
                <div className="ge4-controls">
                  {marks.map((n) => (
                    <button
                      className="ge4-number"
                      key={n}
                      aria-label={'Depart on beat ' + n}
                      onClick={() => send({ kind: 'pick', value: n })}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}
        {page === 'visit' && reveal && (
          <>
            <h3 role="status">
              {finished
                ? 'Three visits in harmony.'
                : passed
                  ? 'We moved together.'
                  : visit.picks.A !== visit.picks.B
                    ? 'Our signs meant different things.'
                    : visit.picks.A < senses(visit).depart
                      ? 'We left too soon.'
                      : 'We missed the refinery.'}
            </h3>
            <p>
              Refine on {senses(visit).power} · Cross in {senses(visit).fleet} · Leave on {senses(visit).depart}
              <br />A chose {visit.picks.A} · B chose {visit.picks.B}
            </p>
            <div className="ge4-controls">
              {(['A', 'B'] as const).map((which) => {
                const sign = contributed(visit, which)!
                const kept = book.some(
                  (s) => s.sense === sign.sense && s.beats === sign.beats && s.pulses === sign.pulses,
                )
                return (
                  <button
                    key={which}
                    className={'ge4-' + sign.sense}
                    disabled={kept || (!!paired && which !== seat)}
                    onClick={() => remember(which)}
                  >
                    <Pulse n={sign.pulses} />
                    {kept ? 'Kept' : paired && which !== seat ? 'Their sign' : 'Keep ' + which} ·{' '}
                    {describe(sign.sense, sign.beats)}
                  </button>
                )
              })}
            </div>
            <p className="ge4-caption">Keeping a sign replaces its previous meaning on this browser.</p>
            <div className="ge4-controls">
              {!finished && (!paired || seat === 'A') && (
                <>
                  <button className="ge4-hot" onClick={() => send({ kind: 'swap' })}>
                    <Repeat2 size={16} />
                    Swap senses
                  </button>
                  <button onClick={() => send({ kind: 'next' })}>{passed ? 'Next visit' : 'Retry visit'}</button>
                </>
              )}
              {!finished && seat === 'B' && paired && <span>Mind A chooses the next visit.</span>}
              <button onClick={() => reset()}>{finished ? 'Finish visits' : 'End visits'}</button>
            </div>
          </>
        )}
        {page === 'teach' && lesson && (
          <>
            <h3>What does this {signName(lesson.sense).toLowerCase()} sign mean?</h3>
            <p>Let a third mind read the pattern. Then reveal the meaning you kept.</p>
            <div className="ge4-controls">
              <button className={'ge4-' + lesson.sense} onClick={() => signal(lesson.sense, lesson.pulses)}>
                <Pulse n={lesson.pulses} lit={lit?.n} />
                <AudioLines size={15} />
                Replay sign
              </button>
            </div>
            <div className="ge4-controls">
              {counts.map((i) => {
                const n = i + (lesson.sense === 'power' ? 3 : 0)
                return (
                  <button key={n} disabled={guess !== undefined} onClick={() => guessBeat(n)}>
                    {describe(lesson.sense, n)}
                  </button>
                )
              })}
            </div>
            {guess !== undefined && (
              <p role="status">
                {guess === lesson.beats ? 'We understand each other.' : 'A different reading.'}{' '}
                {describe(lesson.sense, lesson.beats)}.
              </p>
            )}
            <div className="ge4-controls">
              <button onClick={() => reset()}>Back to dictionary</button>
            </div>
          </>
        )}
      </div>
      {page === 'home' && book.length > 0 && (
        <div className="ge4-book">
          <div className="ge4-bar">
            <div className="ge4-label">Our dictionary · Kept on this browser</div>
            <button
              onClick={() => {
                learn([])
                write(words, [])
              }}
            >
              Forget signs
            </button>
          </div>
          <div className="ge4-controls">
            {book.map((s) => (
              <button
                key={s.sense + s.beats}
                className={'ge4-' + s.sense}
                onClick={() => {
                  teach(s)
                  view('teach')
                  signal(s.sense, s.pulses)
                }}
              >
                <Pulse n={s.pulses} />
                Teach · {describe(s.sense, s.beats)} <ChevronRight size={14} />
              </button>
            ))}
          </div>
        </div>
      )}
      {page === 'home' && (
        <details className="ge4-how">
          <summary>How to read a visit</summary>
          <p>
            One of you holds the refinery timing, from four to six beats. The other holds a return flight of one
            to three beats. Invent a pattern for each reading. Both choose when the visitor leaves. A refinery on
            beat six with two beats of travel needs departure on beat four.
          </p>
          <p>
            Power sounds low on your left. Flights sound high on your right. Count the bars in silence. Retry a
            missed visit, change who feels power, or keep a meaningful sign and teach it by passing the screen.
          </p>
        </details>
      )}
    </section>
  )
}
