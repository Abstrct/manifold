import { useEffect, useRef, useState, type PointerEvent as ReactPointer } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  MoonStar,
  Pause,
  Play,
  Power,
  RotateCcw,
  Volume2,
} from 'lucide-react'
import { useMind } from './model'
import { sound } from './hearing'
import {
  atClock,
  clock,
  closest,
  inside,
  price,
  rhythm,
  validPlan,
  type ShiftPlan,
  type Stamp,
  type Work,
} from './shifts'
import './shifts.css'

const day = 1440,
  tau = Math.PI * 2
const offset = (m: number, r: number) => [
  200 + r * Math.sin((tau * m) / day),
  200 - r * Math.cos((tau * m) / day),
]
const arc = (a: number, b: number, r: number) =>
  'M' +
  offset(a, r).join(' ') +
  ' A ' +
  r +
  ' ' +
  r +
  ' 0 ' +
  Number((day + b - a) % day > 720) +
  ' 1 ' +
  offset(b, r).join(' ')
const stars = Array.from({ length: 230 }, (_, n) => {
  const r = 53 + Math.sqrt(((n * 577) % 311) / 311) * 130
  const [x, y] = offset((n * 277) % day, r)
  return (
    <circle
      key={n}
      cx={x}
      cy={y}
      r={n % 5 === 0 ? 0.8 : 0.4}
      fill={n % 4 === 1 ? '#ffb782' : '#c5ede8'}
      opacity={0.22 + (n % 9) * 0.065}
    />
  )
})
const waves = Array.from({ length: 24 }, (_, n) => {
  const pts = Array.from({ length: 150 }, (_, k) => {
    const t = (k / 149) * tau
    const r =
      85 + n * 2 + 8 * Math.sin(t * 3 + n * 0.26) + 5 * Math.cos(t * 7 - n * 0.15) + 4 * Math.cos(t * 2 + n * 0.4)
    return offset((k / 149) * day, r)
      .map((n) => n.toFixed(1))
      .join(',')
  })
  return (
    <polyline
      key={n}
      points={pts.join(' ')}
      fill="none"
      stroke={n % 4 ? '#ffab78' : '#dcf4ef'}
      strokeWidth=".6"
      opacity=".18"
    />
  )
})

type Handle = 'from' | 'to'
const fields = [
  ['from', 'Rest from'],
  ['to', 'Wake at'],
] as const
const operations = [
  ['production', 'Production'],
  ['assembly', 'Assembly'],
  ['patrol', 'Patrols'],
] as const
const conflicts = [
  ['wakeVisitor', 'Visitor while away'],
  ['wakeReserve', 'Reserve breached'],
  ['wakeStreak', 'Streak within 10 min of expiry'],
] as const
function Dial({
  plan,
  now,
  change,
  locked,
}: {
  plan: ShiftPlan
  now: number
  locked: boolean
  change: (k: Handle, v: number) => void
}) {
  const hold = useRef<{ pointer: number; knob: Handle } | null>(null)
  function turn(e: ReactPointer<SVGSVGElement>) {
    const kn = hold.current
    if (!kn || e.pointerId !== kn.pointer || locked) return
    const rect = e.currentTarget.getBoundingClientRect()
    const minute =
      Math.round(
        (Math.atan2(e.clientX - rect.left - rect.width / 2, rect.top + rect.height / 2 - e.clientY) / tau) * 96,
      ) * 15
    const hour = (minute + day) % day
    if (hour !== plan[kn.knob === 'from' ? 'to' : 'from']) change(kn.knob, hour)
  }
  const span = (day + plan.to - plan.from) % day
  const valid = validPlan(plan)
  const current = atClock(now)
  const [handX, handY] = offset(current, 156)
  return (
    <svg
      className="sh-dial"
      role="img"
      aria-label={'Quiet hours from ' + clock(plan.from) + ' to ' + clock(plan.to)}
      viewBox="0 0 400 400"
      onPointerMove={turn}
      onPointerUp={() => (hold.current = null)}
      onPointerCancel={() => (hold.current = null)}
      onLostPointerCapture={() => (hold.current = null)}
    >
      <defs>
        <radialGradient id="sh-dawn">
          <stop stopColor="#76cfbe" stopOpacity="0" />
          <stop offset=".56" stopColor="#ff8f4b" stopOpacity=".075" />
          <stop offset=".8" stopColor="#b47854" stopOpacity=".022" />
          <stop offset="1" stopColor="#0e0f13" stopOpacity="0" />
        </radialGradient>
        <filter id="sh-glow" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
      </defs>
      <circle cx="200" cy="200" r="190" fill="url(#sh-dawn)" />
      {stars}
      <g className="sh-breath">{waves}</g>
      {[63, 137, 156, 173].map((r, i) => (
        <circle
          key={r}
          cx="200"
          cy="200"
          r={r}
          fill="none"
          stroke={i === 2 ? '#ffb378' : '#aec1c4'}
          strokeWidth=".7"
          strokeDasharray={i === 2 ? '1 3' : '1 4'}
          opacity=".65"
        />
      ))}
      {valid && (
        <g fill="none">
          <path
            d={arc(plan.from, plan.to, 156)}
            stroke="#94e7d7"
            strokeWidth="16"
            opacity=".31"
            filter="url(#sh-glow)"
          />
          <path d={arc(plan.from, plan.to, 156)} stroke="#acf1dc" strokeWidth="2.25" />
          <path d={arc(plan.to, plan.from, 156)} stroke="#f69c68" strokeWidth="1" opacity=".54" />
        </g>
      )}
      {Array.from({ length: 144 }, (_, i) => {
        const minute = i * 10
        const active = (minute - plan.from + day) % day < span
        const [x1, y1] = offset(minute, 147)
        const [x2, y2] = offset(minute, i % 6 === 0 ? 169 : i % 3 === 0 ? 163 : 160)
        const [x, y] = offset(minute, 185)
        return (
          <g key={i}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={active ? '#9be3d6' : '#ffae75'}
              opacity={i % 6 === 0 ? 0.86 : 0.33}
              strokeWidth={i % 6 === 0 ? 1.2 : 0.6}
            />
            {i % 18 === 0 && (
              <text className="sh-hour" x={x} y={y + 4}>
                {String(i / 6).padStart(2, '0')}
              </text>
            )}
          </g>
        )
      })}
      <g transform={'rotate(' + (current / day) * 360 + ' 200 200)'}>
        <path d="M 200 130 L 200 44" stroke="#ffcb9e" strokeWidth="1" />
        <path d="M196 68 L200 60 L204 68 Z" fill="#ffcb9e" />
      </g>
      <circle cx={handX} cy={handY} r="4" fill="#ffd7b2" />
      {fields.map(([k], i) => {
        const [x, y] = offset(plan[k], 156)
        return (
          <g
            key={k}
            style={{ cursor: locked ? 'default' : 'grab' }}
            onPointerDown={(e) => {
              if (locked || e.button !== 0 || hold.current) return
              const face = e.currentTarget.ownerSVGElement!
              face.setPointerCapture(e.pointerId)
              hold.current = { knob: k, pointer: e.pointerId }
            }}
          >
            <circle cx={x} cy={y} r="17" fill="transparent" />
            <circle cx={x} cy={y} r="9" fill="#0c1a20" stroke="#bdf6e2" strokeWidth="1.5" />
            <circle cx={x} cy={y} r="4" stroke="#acf1dd" fill={i ? 'none' : '#acf1dd'} />
          </g>
        )
      })}
      <text x="200" y="192" className="sh-span">
        {valid ? Math.floor(span / 60) + 'h ' + String(span % 60).padStart(2, '0') : '—'}
      </text>
      <text x="200" y="215" className="sh-hour">
        QUIET
      </text>
      <text x="200" y="233" className="sh-hour">
        {clock(current)}
      </text>
    </svg>
  )
}

// A deliberately separate, unsendable interruption rehearsal.
const example: Stamp[] = [
  {
    at: 0,
    kind: 'observed',
    before: 'Ember has a production turn.',
    after: 'I can feel the cutter. I have no credit yet.',
  },
  { at: 2000, kind: 'credit', before: 'Ember releases the turn.', after: 'One step credited. No ore arrived.' },
  { at: 4000, kind: 'taken', before: 'Leto is next.', after: 'I offer the turn. No movement observed yet.' },
  {
    at: 38000,
    kind: 'gap',
    before: 'I last felt Leto 34 seconds ago.',
    after: 'Permission withdrawn. Leto’s outcome is unknown. I will not repeat the order.',
  },
].reverse() as Stamp[]
const effect = {
  opened: 'handoff',
  taken: 'handoff',
  observed: 'handoff',
  credit: 'credit',
  held: 'late',
  wake: 'surprise',
  closed: 'recovery',
  gap: 'lost',
} as const
function Recall({ records }: { records: Stamp[] }) {
  const m = useMind()
  const [practice, tryIt] = useState(!records.length)
  const [selected, select] = useState<Stamp | null>(null)
  const [playing, play] = useState(false)
  const [after, reveal] = useState(false)
  const scenes = practice ? example : records
  const index = selected && scenes.includes(selected) ? scenes.indexOf(selected) : closest(scenes)
  const scene = scenes[index]
  function jump(i: number) {
    select(scenes[i])
    play(false)
    reveal(false)
  }
  useEffect(() => {
    if (!playing || !scene) return
    if (m.hearing.active && !m.hearing.scanning && (!m.hearing.caption || m.hearing.caption.priority < 70))
      sound.reachEvent(effect[scene.kind], 0)
    const next = window.setTimeout(() => reveal(true), 1400)
    const end = window.setTimeout(() => play(false), 2800)
    return () => {
      clearTimeout(next)
      clearTimeout(end)
    }
  }, [scene, playing])
  return (
    <div className="sh-replay">
      <div className="sh-label">Before I woke</div>
      <div className="sh-select">
        <button
          disabled={!records.length}
          aria-pressed={!practice}
          onClick={() => {
            jump(0)
            select(null)
            tryIt(false)
          }}
        >
          Last watch
        </button>
        <button
          aria-pressed={practice}
          onClick={() => {
            jump(0)
            select(null)
            tryIt(true)
          }}
        >
          Rehearse a gap
        </button>
      </div>
      {scene && (
        <>
          <div className="sh-log">
            <div>
              <small>
                {practice ? 'Rehearsal · ' + scene.at / 1000 + ' s' : new Date(scene.at).toLocaleTimeString()} ·{' '}
                {scene.kind}
              </small>
              <p>{scene.before}</p>
            </div>
            <ArrowRight size={16} />
            <div>
              <small>What followed</small>
              <p>{playing && !after ? 'Listening…' : scene.after}</p>
            </div>
          </div>
          <div className="sh-play">
            <button
              aria-label="Earlier moment"
              disabled={index === scenes.length - 1}
              onClick={() => jump(index + 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              onClick={() => {
                select(scene)
                reveal(false)
                play(!playing)
              }}
            >
              {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? 'Pause' : 'Replay'}
            </button>
            <button aria-label="Later moment" disabled={index === 0} onClick={() => jump(index - 1)}>
              <ChevronRight size={16} />
            </button>
            <button onClick={() => jump(closest(scenes))}>
              <RotateCcw size={14} />
              Closest call
            </button>
            <span>
              {scenes.length - index} / {scenes.length}
            </span>
          </div>
        </>
      )}
    </div>
  )
}

export function Shifts() {
  const m = useMind(),
    c = m.conductor,
    { shift } = c
  const [draft, edit] = useState<ShiftPlan>(shift.plan ?? rhythm)
  const [now, update] = useState(Date.now)
  const [saved, tell] = useState(false)
  const linked = m.identities.length > 0 && !m.preview
  const locked = c.active
  useEffect(() => {
    const pulse = window.setInterval(() => update(Date.now()), 1000)
    return () => clearInterval(pulse)
  }, [])
  useEffect(() => {
    if (!locked) return
    edit(shift.plan ?? rhythm)
    tell(false)
  }, [locked, shift.plan])
  const change = (k: keyof ShiftPlan, v: number | boolean) => {
    if (locked) return
    edit((old) => ({ ...old, [k]: v }))
    tell(false)
  }
  const valid = validPlan(draft)
  const end = c.until ?? now + c.options.minutes * 60000
  const { atRisk, opportunities, limits } = price(draft, c.rows, now, end)
  const count = (k: Work) => opportunities[k]
  const quiet = valid && inside(draft, now)
  const deferred = operations.filter(([k]) => !draft[k]).map(([k, label]) => label.toLowerCase())
  return (
    <section className="shifts" aria-label="Sleep in shifts">
      <div className="sh-grid">
        <div className="sh-promise">
          <span className="sh-label">
            <MoonStar size={15} />
            {!linked
              ? 'Rehearsal'
              : shift.active
                ? 'Quiet watch'
                : shift.wake
                  ? 'Awake · limits held'
                  : shift.plan
                    ? 'Rhythm saved'
                    : 'Local time'}
          </span>
          <h2>Sleep in shifts</h2>
          <p>My hands can take turns while the rest of me listens for trouble.</p>
          <div className="sh-time">
            {fields.map(([k, label]) => (
              <label key={k}>
                {label}
                <input
                  type="time"
                  disabled={locked}
                  value={clock(draft[k])}
                  onChange={(e) => {
                    if (!e.target.value) return
                    const [h, m] = e.target.value.split(':').map(Number)
                    change(k, h * 60 + m)
                  }}
                />
              </label>
            ))}
          </div>
          {!valid ? (
            <p role="alert">Choose two different times.</p>
          ) : (
            <p className="sh-note">
              {locked
                ? 'The watch keeps the hours it began with.'
                : 'Drag the two pale rings or enter local times.'}
            </p>
          )}
          {linked && !locked && (
            <button
              className="sh-save"
              disabled={!valid}
              onClick={() => {
                shift.setPlan(draft)
                tell(true)
              }}
            >
              Use for my next watch <ArrowRight size={16} />
            </button>
          )}
          {linked && shift.plan && (
            <button
              className="sh-cancel"
              onClick={() => {
                shift.revoke()
                tell(false)
                edit(rhythm)
              }}
            >
              <Power size={14} />
              {locked ? 'Revoke this watch' : 'Clear rhythm'}
            </button>
          )}
          {linked && (
            <button className="sh-link" onClick={() => m.open('chorus')}>
              Open Chorus <ArrowRight size={14} />
            </button>
          )}
          <p role="status" className="sh-note">
            {!linked
              ? 'Explore the rhythm here. Linked hands can apply it to Chorus.'
              : locked && !shift.plan
                ? 'This watch has no quiet hours.'
                : shift.wake?.reason ||
                  (saved
                    ? 'Saved in this tab. Start Chorus when ready.'
                    : 'Each watch needs your command. Keep this tab awake.')}
          </p>
        </div>
        <Dial plan={draft} now={now} locked={locked} change={change} />
        <div className="sh-terms">
          <h3>While I rest</h3>
          {operations.map(([k, label]) => (
            <button
              key={k}
              role="switch"
              aria-checked={draft[k]}
              disabled={locked}
              onClick={() => change(k, !draft[k])}
            >
              <i />
              {label}
              <small>{draft[k] ? 'Allow' : 'Defer'}</small>
            </button>
          ))}
          <h3>Wake me for</h3>
          {conflicts.map(([k, label]) => (
            <button
              key={k}
              role="switch"
              aria-checked={draft[k]}
              disabled={locked}
              onClick={() => change(k, !draft[k])}
            >
              <i />
              {label}
            </button>
          ))}
          <p className="sh-note">
            <Volume2 size={13} /> A wake restores routine sounds when hearing is on. My work limits stay in place.
            Danger and lost contact still reach me.
          </p>
        </div>
      </div>
      <div className="sh-reading">
        <div>
          <span className="sh-label">{quiet ? 'Inside quiet hours' : 'Outside quiet hours'}</span>
          <h3>
            {deferred.length ? 'I would defer ' + deferred.join(', ') + '.' : 'All my duties may continue.'}
          </h3>
          {linked ? (
            <p>
              {operations
                .filter(([k]) => !draft[k])
                .map(([k, label]) => count(k) + ' ' + label.toLowerCase())
                .join(' · ') || 'No duties deferred'}
              {deferred.length ? ' opportunities visible now. ' : '. '}
              {atRisk ? atRisk + ' ready rigs could miss this window. ' : ''}
              {valid && operations.some(([k]) => limits[k] < end) && !quiet
                ? 'The next quiet interval overlaps this watch. '
                : ''}
              These are current choices. Another turn may never open.
            </p>
          ) : (
            <p>
              {
                m.bodies.filter(
                  (p) =>
                    m.state.bodyStatus[p.id] === 'live' && p.powerVerified && (p.mine.online || p.refine.online),
                ).length
              }{' '}
              hands show powered rigs. Their private turns are unknown.
            </p>
          )}
          <p className="sh-note">
            Quiet hours only constrain Chorus. Independent work keeps its own limits. A gap over 30 seconds ends a
            scheduled watch. Check returning fleets and pending orders before restarting.
          </p>
        </div>
        <Recall records={shift.records} />
      </div>
    </section>
  )
}
