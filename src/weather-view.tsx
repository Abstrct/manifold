import { memo, useEffect, useId, useRef, useState } from 'react'
import {
  AudioLines,
  ChevronDown,
  Check,
  Clock3,
  Download,
  Droplet,
  GitFork,
  Plus,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react'
import { useMind, num } from './model'
import { locations } from './perception'
import { sound } from './hearing'
import {
  winter,
  summer,
  observeBranch,
  compare,
  validOffer,
  readOffer,
  cost,
  overlap,
  type Offer,
  type Verdict,
  type Path,
} from './weather'
import './weather.css'

const watts = (w: number) => num(w, 3) + ' W'
const choices = ['New hand', 'Neighbor', 'Both', 'Neither', 'Unsure']
function PairGlyph({ v }: { v: string }) {
  const mine = v === 'New hand' || v === 'Both'
  const theirs = v === 'Neighbor' || v === 'Both'
  if (v === 'Unsure') return <span aria-hidden>?</span>
  return (
    <svg width="28" height="16" viewBox="0 0 28 16" aria-hidden>
      <circle cx="7" cy="8" r="5" fill={mine ? 'var(--gold)' : 'none'} stroke="var(--gold)" />
      <circle cx="21" cy="8" r="5" fill={theirs ? 'var(--frost)' : 'none'} stroke="var(--frost)" />
    </svg>
  )
}
const paths = [
  ['now', 'Wake now', Droplet],
  ['elsewhere', 'Other branch', GitFork],
  ['later', 'Wake later', Clock3],
  ['feed', 'Raise supply', Plus],
] as const
const hues = { enough: '#a4fddd', short: '#ff906e', unclear: '#9fc8ec', sealed: '#ead4ad' }
type Mood = Verdict | 'sealed'

// Two light sources. Breaking the shared contour leaves one set of ribs
// open, so the decision can be felt even in the motionless field.
const Current = memo(function Current({ left, right }: { left: Mood; right: Mood }) {
  const id = useId()
  const join = left === 'enough' && right === 'enough'
  return (
    <svg className="we4-field" viewBox="0 0 920 292" aria-hidden>
      <defs>
        {['#ffc08e', '#80ddff', join ? hues.enough : hues[right]].map((h, i) => (
          <radialGradient id={id + i} key={i}>
            <stop offset="0" stopColor={h} stopOpacity=".75" />
            <stop offset=".16" stopColor={h} stopOpacity=".22" />
            <stop offset="1" stopColor={h} stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>
      {Array.from({ length: 142 }, (_, i) => (
        <circle
          key={i}
          cx={((i * 273.63) % 900) + 10}
          cy={((i * i * 159.41) % 280) + 5}
          fill="#c9ecff"
          r={i % 5 === 0 ? 1 : 0.5}
          opacity={0.2 + (i % 8) * 0.056}
        />
      ))}
      {[left, right].map((mood, i) => {
        const color = mood === 'sealed' ? (i ? '#8de2ff' : '#ffbd89') : hues[mood]
        const bend = mood === 'short' ? 54 : mood === 'unclear' ? 18 : 0
        return (
          <g key={i} transform={i ? 'translate(920 0) scale(-1 1)' : ''}>
            <ellipse cx="210" cy="146" rx="214" ry="139" fill={'url(#' + id + i + ')'} />
            {Array.from({ length: 31 }, (_, k) => {
              const y = 146 + (k - 15) * 7.3
              const d =
                'M 32 ' +
                (147 + Math.sin(k * 0.18) * 17) +
                ' C 81 ' +
                (82 + k * 6) +
                ' 94 ' +
                (268 - k * 8) +
                ' 202 146 S 355 ' +
                y +
                ' ' +
                (460 - bend) +
                ' ' +
                (146 + (k - 15) * (1.4 + bend * 0.06) + bend)
              return (
                <path
                  key={k}
                  d={d}
                  fill="none"
                  stroke={color}
                  strokeWidth={k % 6 ? 0.66 : 1.4}
                  opacity={k % 6 ? 0.29 : 0.64}
                  strokeDasharray={k % 6 ? undefined : '2 4 22 5'}
                  className={k % 6 ? '' : 'we4-stream'}
                />
              )
            })}
            {Array.from({ length: 9 }, (_, k) => (
              <ellipse
                key={k}
                cx="202"
                cy="146"
                rx={46 + k * 4.5}
                ry={92 + k * 3}
                fill="none"
                stroke={color}
                opacity={0.15 + k * 0.058}
                strokeWidth={k === 6 ? 1.35 : 0.68}
                transform={'rotate(' + (-25 + k * 7) + ' 202 146)'}
                strokeDasharray={k === 6 ? '2 8' : undefined}
              />
            ))}
            <circle cx="202" cy="146" r="49" fill={'url(#' + id + i + ')'} />
            <circle cx="202" cy="146" r={mood === 'short' ? 4 : 10} fill={color} />
            <circle cx="202" cy="146" r="17" stroke="#fff" fill="none" opacity=".85" />
            <circle cx="202" cy="146" r="32" stroke={color} strokeDasharray="3 4" fill="none" />
          </g>
        )
      })}
      <ellipse cx="460" cy="146" rx={join ? 156 : 108} ry="146" fill={'url(#' + id + 2 + ')'} />
      <path d="M460 31V111 M460 182V261" stroke={hues[right]} strokeDasharray="2 7" opacity=".82" />
      <path d="M460 111L479 146L460 181L441 146Z" stroke={hues[right]} fill="#071116" />
      {join ? (
        <path d="M451 145L458 152L469 138" stroke={hues[right]} fill="none" strokeWidth="2" />
      ) : (
        <circle cx="460" cy="146" r="5" fill={hues[right]} />
      )}
    </svg>
  )
})

type ShareProps = { now: number; live: boolean; offer?: Offer; accept: (o?: Offer) => void }
function Exchange({ now, live, offer, accept }: ShareProps) {
  const [low, setLow] = useState(''),
    [high, setHigh] = useState('')
  const [life, minutes] = useState(5)
  const [preview, prepare] = useState<Offer>()
  const [message, say] = useState('')
  const [read, show] = useState<Offer>()
  const file = useRef<HTMLInputElement>(null)
  const intake = useRef(0)
  const draft: Offer = { range: [Number(low), Number(high)], expires: now + life * 60000 }
  const eligible = low !== '' && high !== '' && validOffer(draft, now)
  const save = () => {
    if (!preview || !validOffer(preview, Date.now())) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(preview)], { type: 'application/json' }))
    a.download = 'manifold-weather.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1200)
    prepare(undefined)
  }
  function drop() {
    intake.current++
    show(undefined)
    accept(undefined)
    say('')
  }
  async function load(f: File) {
    drop()
    const rev = intake.current
    const data = f.size <= 256 ? await f.text().catch(() => '') : ''
    if (rev !== intake.current) return
    const v = readOffer(data, Date.now())
    if (v) show(v)
    else say('Missing, unreadable or expired. I cannot use this range.')
  }
  useEffect(
    () => () => {
      intake.current++
    },
    [],
  )
  const shown = offer ?? read
  return (
    <details className="we4-exchange">
      <summary>
        <ChevronDown size={15} />
        Exchange a range <span>Local files only</span>
      </summary>
      <div className="we4-pair">
        <div>
          <h3>What I can spare</h3>
          <p>
            Offer a band of spare watts after existing promises, before another 500 W rig. Agree on the branch
            outside Manifold. A saved copy can outlive the offer.
          </p>
          <div className="we4-line">
            <input
              type="number"
              placeholder="Min W"
              aria-label="Minimum spare watts"
              min="0"
              step=".001"
              value={low}
              onChange={(e) => {
                setLow(e.target.value)
                prepare(undefined)
              }}
            />
            <input
              type="number"
              placeholder="Max W"
              aria-label="Maximum spare watts"
              min="0"
              step=".001"
              value={high}
              onChange={(e) => {
                setHigh(e.target.value)
                prepare(undefined)
              }}
            />
            <select
              aria-label="Offer lifetime"
              value={life}
              onChange={(e) => {
                minutes(+e.target.value)
                prepare(undefined)
              }}
            >
              {[1, 5, 15].map((n) => (
                <option value={n} key={n}>
                  {n} min
                </option>
              ))}
            </select>
          </div>
          {preview && validOffer(preview, now) ? (
            <>
              <code>{JSON.stringify(preview)}</code>
              <div className="we4-line">
                <button onClick={save}>
                  <Download size={15} />
                  Save range
                </button>
                <button onClick={() => prepare(undefined)}>Cancel</button>
              </div>
            </>
          ) : (
            <button
              disabled={!eligible}
              onClick={() => prepare({ ...draft, expires: Date.now() + life * 60000 })}
            >
              Preview my file
            </button>
          )}
        </div>
        <div>
          <h3>What they volunteer</h3>
          <p>
            Only a range and expiry enter this room. A file cannot establish who wrote it. Use it only for the
            branch you both agreed on.
          </p>
          {!live ? (
            <p>Select a live branch above to open their file.</p>
          ) : (
            <>
              <input
                type="file"
                accept=".json,application/json"
                ref={file}
                hidden
                aria-label="Neighbor’s range"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) void load(f)
                }}
              />
              <div className="we4-line">
                {!shown ? (
                  <button onClick={() => file.current?.click()}>
                    <Upload size={15} />
                    Open range
                  </button>
                ) : (
                  <>
                    {!offer && validOffer(shown, now) && (
                      <button
                        onClick={() => {
                          if (validOffer(shown, Date.now())) {
                            accept(shown)
                            show(undefined)
                          }
                        }}
                      >
                        <Check size={15} />
                        Same branch · use range
                      </button>
                    )}
                    <button onClick={drop}>
                      <X size={14} />
                      Forget range
                    </button>
                  </>
                )}
              </div>
              <p role="status">
                {shown
                  ? validOffer(shown, now)
                    ? (offer ? 'In use' : 'Ready') + ' · expires ' + new Date(shown.expires).toLocaleTimeString()
                    : 'Range expired.'
                  : message}
              </p>
            </>
          )}
        </div>
      </div>
    </details>
  )
}

export function Weather() {
  const m = useMind(),
    h = m.hearing
  const [, tick] = useState(0)
  const [source, pick] = useState('winter')
  const [path, route] = useState<Path>('now')
  const [fault, breakLink] = useState('clear')
  const [answers, choose] = useState<string[]>(['', ''])
  const [shown, reveal] = useState(false)
  const [repeat, play] = useState(0)
  const [raise, move] = useState(1000)
  const [offer, accept] = useState<Offer>()
  const now = Date.now()
  const exercise = source === 'winter'
  const missing = fault === 'missing'
  const branches = new Map<string, ReturnType<typeof locations>[number]>()
  for (const loc of locations(m)) {
    const id = loc.player?.substationId
    if (id && (!branches.has(id) || loc.slot === 32)) branches.set(id, loc)
  }
  const getBranch = (id: string) => {
    const loc = branches.get(id)
    return observeBranch(loc?.player, !!loc?.live, m.state.time, m.state.height, now)
  }
  const branch = exercise ? winter : getBranch(source)
  const other = Array.from(branches.keys()).find((id) => id !== source && !!getBranch(id))
  const second = exercise ? summer : other ? getBranch(other) : undefined
  const spare = exercise
    ? { range: [575, 625] as [number, number], expires: fault === 'expired' ? now - 1 : now + 60000 }
    : offer
  const reserve = exercise ? 125 : m.conductor.options.reserve
  const result = compare(missing ? undefined : branch, second, spare, path, raise, reserve, now, exercise)
  const { inside, outside, room, incoming, change } = result
  const match = inside === 'enough' && outside === 'enough'
  const correct =
    inside === 'unclear' || outside === 'unclear'
      ? 'Unsure'
      : match
        ? 'Both'
        : inside === 'enough'
          ? 'New hand'
          : outside === 'enough'
            ? 'Neighbor'
            : 'Neither'
  const ready = answers.every(Boolean)
  const clear = () => {
    choose(['', ''])
    route('now')
    reveal(false)
    move(1000)
  }
  const quiet = !h.active || h.scanning || (h.caption?.priority ?? 0) >= 70
  useEffect(() => {
    const clock = window.setInterval(() => tick((t) => t + 1), 1000)
    const expiry =
      offer && offer.expires > Date.now()
        ? window.setTimeout(() => tick((t) => t + 1), offer.expires - Date.now() + 2)
        : undefined
    return () => {
      clearInterval(clock)
      clearTimeout(expiry)
    }
  }, [offer])
  useEffect(() => {
    if (!shown || quiet || document.hidden || sound.isolated) return
    const note = (state: Verdict, slot: number) =>
      sound.play(state === 'enough' ? 'yes' : state === 'short' ? 'no' : 'lost', slot, true, 0.64)
    note(inside, 0)
    const current = () => exercise || (!!offer && validOffer(offer, Date.now()))
    const right = setTimeout(() => {
      if (!document.hidden && !sound.isolated) note(current() ? outside : 'unclear', 1)
    }, 360)
    const release = setTimeout(() => {
      if (match && current() && !sound.isolated && !document.hidden) sound.play('paired', 3, true, 0.58)
    }, 780)
    return () => {
      clearTimeout(right)
      clearTimeout(release)
    }
  }, [shown, repeat, quiet, inside, outside, path, match, offer, exercise])
  const answer = (i: number, a: string) => choose(answers.map((v, k) => (i === k ? a : v)))
  const listen = () => {
    if (!h.active) h.enable()
    play((n) => n + 1)
  }
  const sides: Mood[] = shown ? [inside, outside] : ['sealed', 'sealed']
  const headroom = room ? watts(room[0]) + ' – ' + watts(room[1]) : 'Unknown'
  const names = ['My new hand', 'Their second rig']
  const scenario = exercise
    ? 'One refinery is a step from finishing. I want to wake a new hand while they start another rig.'
    : 'I borrow only the share they volunteer. My new hand needs a ship and two rigs.'
  return (
    <section className="we4-room" aria-label="Become someone’s weather">
      <div className="we4-level">
        <div>
          <div className="we4-eyebrow">
            <Droplet size={15} />
            {exercise ? 'Rehearsal' : 'Live supply · projection'}
          </div>
          <h2>Become someone’s weather</h2>
        </div>
        <select
          aria-label="Supply to share"
          value={source}
          onChange={(e) => {
            pick(e.target.value)
            breakLink('clear')
            accept(undefined)
            clear()
          }}
        >
          <option value="winter">Winter · rehearsal</option>
          {Array.from(branches).map(([id, b]) => (
            <option key={id} value={id}>
              {b.name} · {getBranch(id) ? 'live' : 'awaiting supply'}
            </option>
          ))}
          {!exercise && !branches.has(source) && <option value={source}>Reading lost</option>}
        </select>
      </div>
      <div className="we4-window">
        <Current left={sides[0]} right={sides[1]} />
        <div className="we4-sides">
          {sides.map((state, i) => (
            <div key={i}>
              <small>{names[i]}</small>
              <strong style={{ color: hues[state] }}>
                {state === 'sealed'
                  ? i
                    ? 'Refining'
                    : 'Awakening'
                  : state === 'enough'
                    ? 'Fits'
                    : state === 'short'
                      ? 'Short'
                      : 'Unclear'}
              </strong>
              <span>
                {!shown
                  ? i
                    ? 'Right bearing'
                    : 'Left bearing'
                  : i
                    ? headroom
                    : incoming == null
                      ? 'Unknown'
                      : watts(incoming)}
              </span>
            </div>
          ))}
        </div>
      </div>
      {!shown ? (
        <div className="we4-predict">
          <h3>Whose work will fit?</h3>
          <p>{scenario} Each of us predicts whose work fits. A lit circle means enough power.</p>
          <div className="we4-line">
            {['My prediction', 'Their prediction'].map((label, i) => (
              <div role="group" aria-label={label} className="we4-choice" key={label}>
                <span>{label}</span>
                {answers[i] ? (
                  <button aria-label={'Clear ' + label} onClick={() => answer(i, '')}>
                    <Check size={14} />
                    Sealed
                    <RotateCcw size={14} />
                  </button>
                ) : (
                  <div>
                    {choices.map((a) => (
                      <button key={a} title={a} aria-label={label + ' · ' + a} onClick={() => answer(i, a)}>
                        <PairGlyph v={a} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <button className="we4-primary" disabled={!ready} onClick={() => reveal(true)}>
              Feel both sides
            </button>
          </div>
        </div>
      ) : (
        <div className="we4-result">
          <div role="status">
            <h3>{result.message}</h3>
            <p>
              {incoming != null
                ? 'My hand needs ' +
                  watts(cost + reserve) +
                  ' with reserve. Their rig needs ' +
                  watts(overlap) +
                  '. '
                : ''}
              {change != null
                ? 'Their share would change by ' + (change > 0 ? '+' : '') + watts(change) + '.'
                : ''}
            </p>
          </div>
          <div className="we4-line">
            {paths.map(([id, label, Icon]) => (
              <button key={id} aria-pressed={path === id} onClick={() => route(id)}>
                <Icon size={15} />
                {label}
              </button>
            ))}
          </div>
          {path === 'feed' && (
            <label className="we4-slider">
              Proposed input · {watts(raise)}
              <input
                type="range"
                aria-label="Proposed supply increase"
                min="0"
                max={Math.max(2000, Math.ceil((branch?.share ?? 0) / 0.9))}
                step="1"
                value={raise}
                onChange={(e) => move(+e.target.value)}
              />
            </label>
          )}
          {path === 'elsewhere' && (
            <p>
              {exercise ? 'Summer' : other ? branches.get(other)?.name : 'Waiting for a distinct branch'} · Other
              neighbors have made no promises.
            </p>
          )}
          {path === 'now' && (
            <p className="we4-bets">
              {answers.map((a, i) => (
                <span key={i}>
                  {i ? 'Theirs' : 'Mine'} · {a} {a === correct ? '✓' : ''}
                </span>
              ))}
            </p>
          )}
          {shown && exercise && path === 'later' && <p>In this rehearsal the refinery has released 500 W.</p>}
        </div>
      )}
      <div className="we4-floor">
        <div className="we4-line">
          {shown && (
            <>
              <button onClick={listen}>
                <AudioLines size={15} />
                Hear both
              </button>
              <button onClick={clear}>
                <RotateCcw size={14} />
                Predict again
              </button>
            </>
          )}
        </div>
        {exercise ? (
          <div className="we4-line">
            {['missing', 'expired'].map((f, i) => (
              <button
                key={f}
                aria-pressed={fault === f}
                onClick={() => {
                  breakLink(fault === f ? 'clear' : f)
                }}
              >
                {i ? 'Expired range' : 'Missing allocation'}
              </button>
            ))}
          </div>
        ) : offer ? (
          <button
            onClick={() => {
              accept(undefined)
              clear()
            }}
          >
            <X size={15} />
            Forget range
          </button>
        ) : (
          <small>Waiting for a range</small>
        )}
      </div>
      <Exchange
        key={source}
        now={now}
        live={!exercise}
        offer={offer}
        accept={(o) => {
          accept(o)
          clear()
        }}
      />
      <p className="we4-note">This sense only compares possibilities. It never draws power or creates a body.</p>
    </section>
  )
}
