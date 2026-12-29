import { useMemo, useState, useRef, useEffect } from 'react'
import {
  ArrowLeftRight,
  ChevronRight,
  Eye,
  Fingerprint,
  Focus,
  MoveRight,
  Orbit,
  Play,
  RotateCcw,
  Shield,
  Snowflake,
  Swords,
} from 'lucide-react'
import { read, write, useMind, type Mind } from './model'
import { readPlayer } from './network'
import { sound } from './hearing'
import {
  archive,
  cloud,
  duel,
  evidence,
  freeze,
  guard,
  hold,
  inspect,
  meaning,
  opening,
  publicSight,
  puzzle,
  rehearsal,
  responses,
  restore,
  richest,
  tracks,
  trials,
  type Answer,
  type Lesson,
  type Memory,
  type Opening,
  type Response,
  type Sight,
} from './rival'
import './rival.css'

function cue(m: Mind, kind: 'handoff' | 'late' | 'surprise' | 'credit', slot = 0) {
  if (m.hearing.active && !m.hearing.scanning && (!m.hearing.caption || m.hearing.caption.priority < 70))
    sound.reachEvent(kind, slot)
}
const cut = (s: string, n = 17) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const date = (t: number) =>
  new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
function observe(m: Mind) {
  const at = Date.now()
  const bodies = m.bodies.length ? m.bodies : !m.identities.length && !m.preview ? [m.state.player] : []
  const worlds = bodies.flatMap((p) => {
    if ((m.state.bodyStatus[p.id] ?? m.state.status) !== 'live') return []
    const s = publicSight(p, at)
    return s ? [s] : []
  })
  return freeze('worlds', at, m.campaign.policy(m.state.player.id), worlds)
}
const stars = Array.from({ length: 400 }, (_, i) => {
  const x = (i * 2281.7) % 690,
    y = 156 + (Math.sin(i * 8.28) * 101 + Math.cos(i * 2.91) * 41)
  return (
    <circle
      key={i}
      cx={x}
      cy={y}
      r={i % 13 === 0 ? 1.05 : 0.5}
      fill={i % 7 === 0 ? '#ffbb82' : '#acceca'}
      opacity={0.11 + (i % 9) * 0.07}
    />
  )
})
// Meridian traces projected from a sphere. The two minds turn in opposition.
function Iris({ x, reverse }: { x: number; reverse: boolean }) {
  const color = reverse ? '#9fe4ce' : '#ffad77'
  return (
    <g transform={'translate(' + x + ' 155) scale(' + (reverse ? -1 : 1) + ' 1)'}>
      <circle r="132" fill={'url(#rv-' + (reverse ? 'sea' : 'ember') + ')'} />
      {[73, 89, 102, 122].map((r, i) => (
        <circle
          key={r}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={i === 1 ? 0.9 : 0.5}
          opacity={0.22 + i * 0.06}
          strokeDasharray={i === 1 ? '2 6' : '1 4'}
        />
      ))}
      <g className="rv-turn" fill="none" stroke={color}>
        {Array.from({ length: 45 }, (_, i) => {
          const angle = (i * Math.PI) / 45
          return (
            <ellipse
              key={i}
              rx={18 + Math.sin(angle) * 56}
              ry={9 + Math.sin(angle * 0.75) * 39}
              strokeWidth=".55"
              opacity={0.15 + Math.sin(2 * angle) ** 2 * 0.3}
              transform={'rotate(' + i * 4 + ') translate(10 -3)'}
            />
          )
        })}
      </g>
      {Array.from({ length: 84 }, (_, i) => (
        <path
          key={i}
          d={i % 7 === 0 ? 'M91 0h11' : 'M96 0h2'}
          stroke={color}
          opacity={i % 7 === 0 ? 0.76 : 0.22}
          transform={'rotate(' + (i * 360) / 84 + ')'}
        />
      ))}
      <circle r="22" fill="#060e13" opacity=".85" />
      <circle r="13" fill="none" stroke={color} opacity=".65" />
      <circle r="5" fill={color} />
    </g>
  )
}
function Mirror({ flipped, seen, held }: { flipped: boolean; seen: boolean; held: boolean }) {
  return (
    <svg className="rv-mirror" viewBox="0 0 690 310" aria-hidden>
      <defs>
        {['#8decce', '#ff9f69'].map((color, i) => (
          <radialGradient key={color} id={'rv-' + (i ? 'ember' : 'sea')}>
            <stop stopColor={color} stopOpacity=".33" />
            <stop offset=".52" stopColor={color} stopOpacity=".06" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>
      {stars}
      <g transform={flipped ? 'translate(690 0) scale(-1 1)' : ''}>
        <Iris x={152} reverse={false} />
        <Iris x={538} reverse />
        {Array.from({ length: 22 }, (_, i) => (
          <path
            key={i}
            fill="none"
            stroke={i % 3 ? '#e2996a' : '#8fe9d0'}
            opacity={seen ? 0.27 : 0.14}
            d={
              'M 173 155 C 287 ' +
              (35 + i * 11) +
              ' 390 ' +
              (290 - i * 13) +
              ' ' +
              (seen && held ? 384 : 516) +
              ' 155'
            }
            strokeWidth=".7"
          />
        ))}
        <path
          className={seen ? 'rv-trace' : ''}
          d={'M177 155H' + (seen && held ? 385 : 514)}
          stroke={seen ? '#ffc193' : '#d1ac89'}
          strokeDasharray={seen ? '2 7' : '1 9'}
          strokeWidth={seen ? 2 : 1}
        />
        {seen && held && (
          <g fill="none" stroke="#acfae0">
            {[0, 1, 2, 3, 4].map((i) => (
              <path key={i} opacity={1 - i * 0.17} d={'M409 80 Q' + (355 + i * 12) + ' 155 409 230'} />
            ))}
          </g>
        )}
      </g>
    </svg>
  )
}

function Trial({ memory, storage }: { memory: Memory; storage: string }) {
  const m = useMind()
  const [rule, choose] = useState<Response>('predict')
  const [report, result] = useState<ReturnType<typeof trials>>()
  const [proposal, save] = useState(() => read<Response | null>(storage, null))
  const test = () => {
    // Draw only after the player commits to a defence. A retest gets a fresh set.
    const report = trials(memory.policy, rule, Math.floor(Math.random() * 4294967296))
    result(report)
    cue(m, report.pass ? 'credit' : 'late')
  }
  function retain(v: Response | null) {
    save(v)
    write(storage, v)
  }
  return (
    <div className="rv-trial">
      <div>
        <div className="rv-tag">Eight unseen formations</div>
        <h3>Would I fall for it again?</h3>
        <p>
          I can keep one ship home. Can I stop more openings than guarding the richest store? Each intruder may
          value ore differently.
        </p>
      </div>
      <div>
        <div className="rv-row">
          <select
            aria-label="Defence to test"
            value={rule}
            onChange={(e) => {
              choose(e.target.value as Response)
              result(undefined)
            }}
          >
            {Object.entries(responses).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </select>
          <button className="rv-go" onClick={test}>
            {report ? 'New trials' : 'Test defence'} <ChevronRight size={15} />
          </button>
        </div>
        {report && (
          <div role="status" className="rv-tests">
            <div className="rv-marks">
              {report.fights.map((f, i) => (
                <i
                  key={i}
                  title={!f.threat ? 'No opening' : f.response === f.threat ? 'Intercepted' : 'Missed'}
                  data-move={!f.threat ? 'hold' : f.response === f.threat ? 'caught' : 'slipped'}
                />
              ))}
            </div>
            <p>
              {report.after} of {report.total} openings stopped · richest first stopped {report.before}.{' '}
              {report.pass
                ? 'This defence improved on the baseline.'
                : report.total < 4
                  ? 'Too few openings to learn.'
                  : 'No improvement. I keep my old rule.'}
            </p>
            {report.pass && proposal !== rule && (
              <button onClick={() => retain(rule)}>
                Keep as a proposal <MoveRight size={14} />
              </button>
            )}
          </div>
        )}
        {proposal && Object.hasOwn(responses, proposal) && (
          <p className="rv-note">
            Rehearsal proposal · {responses[proposal]}. My orders stay unchanged.{' '}
            <button onClick={() => retain(null)}>Forget</button>
          </p>
        )}
      </div>
    </div>
  )
}
function recallOpening(key: string) {
  const move = read<Opening | null>(key, null)
  const memory = restore(move?.memory)
  if (move && memory && opening(memory).some((t) => !t.blocked && t.planetId === move.target))
    return { memory, target: move.target }
}
export function Rival() {
  const m = useMind()
  return <Contest key={m.identities[0]?.playerId ?? 'witness'} />
}
function Contest() {
  const m = useMind()
  const key = 'rival.v1.' + (m.identities[0]?.playerId ?? 'witness')
  const [pinned, pin] = useState(() => restore(read<Memory | null>(key, null)))
  const [kept, keep] = useState(() => recallOpening(key + '.move'))
  const [memory, setMemory] = useState<Memory>(() => kept?.memory ?? pinned ?? rehearsal)
  const [source, select] = useState(kept ? 'move' : pinned ? 'frozen' : 'lesson')
  const [model, setModel] = useState('original')
  const [flip, swap] = useState(false)
  const [guarded, defend] = useState<string | undefined>()
  const [pick, attack] = useState<string | undefined>(kept?.target)
  const [shown, show] = useState(false)
  const [pass, repeat] = useState(0)
  const [message, tell] = useState('')
  const sight = observe(m)
  const worlds = memory.worlds
  const prior = opening(memory)
  const match = duel(memory, guarded, pick)
  const versions = m.campaign.versions
    .filter((v) => m.identities.some((i) => i.playerId === v.playerId))
    .slice(0, 20)
  const current = m.campaign.policy(m.state.player.id)
  function mount(next: Memory, source: string, move?: string) {
    setMemory(next)
    select(source)
    setModel('original')
    defend(undefined)
    attack(move)
    show(false)
    swap(false)
    tell('')
  }
  function reset(which: string) {
    if (which === 'lesson') mount(rehearsal, which)
    if (which === 'frozen' && pinned) mount(pinned, which)
    if (which === 'worlds' && sight.worlds.length) mount(sight, which)
    if (which === 'move' && kept) mount(kept.memory, which, kept.target)
  }
  function changeDoctrine(which: string) {
    const p = which === 'current' ? current : versions.find((v) => v.id === which)?.policy
    if (!p) return reset(source)
    setModel(which)
    setMemory(freeze(memory.source, memory.at, p, worlds))
    attack(undefined)
    defend(undefined)
    show(false)
    tell('')
  }
  function challenge() {
    repeat(shown ? pass + 1 : 1)
    show(true)
    tell('')
    cue(
      m,
      match.denied ? 'surprise' : match.planned ? 'handoff' : 'late',
      Math.max(
        0,
        worlds.findIndex((w) => w.planetId === match.planned?.planetId),
      ),
    )
  }
  function remember() {
    if (!match.planned) return
    const move = { memory, target: match.planned.planetId }
    keep(move)
    write(key + '.move', move)
    tell('I will face this opening when I return.')
  }
  const response = worlds.find((t) => t.planetId === guarded)
  const move = worlds.find((t) => t.planetId === pick)
  const defence = response ? 'Guard ' + response.name : 'As I was'
  const foe = move ? 'Take ' + move.name : 'Follow doctrine'
  const subtitle =
    memory.source === 'rehearsal'
      ? 'Mira · rehearsal'
      : date(memory.at) + ' · ' + worlds.length + ' public sights'
  return (
    <section className="rv" aria-label="Raid your former self">
      <div className="rv-head">
        <div>
          <div className="rv-tag">
            <Fingerprint size={14} /> {subtitle}
          </div>
          <h2>Raid your former self</h2>
        </div>
        <div className="rv-row">
          <label>
            Worlds
            <select aria-label="Worlds to reconstruct" value={source} onChange={(e) => reset(e.target.value)}>
              <option value="lesson">Mira · rehearsal</option>
              <option value="worlds" disabled={!sight.worlds.length}>
                {m.identities.length ? 'My worlds' : 'Public worlds'} · {sight.worlds.length}
              </option>
              {pinned && <option value="frozen">Frozen watch</option>}
              {kept && <option value="move">Recurring move</option>}
            </select>
          </label>
          <label>
            Intruder
            <select aria-label="Intruder doctrine" value={model} onChange={(e) => changeDoctrine(e.target.value)}>
              <option value="original">
                {source === 'lesson' ? 'Old doctrine' : source === 'worlds' ? 'At first sight' : 'Saved doctrine'}
              </option>
              <option value="current">Present doctrine</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {date(v.time)} · risk {v.policy.risk}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="rv-arena">
        <div className="rv-space">
          <div className={'rv-sides' + (flip ? ' rv-flip' : '')}>
            <div>
              <span>Old self</span>
              <strong>{foe}</strong>
            </div>
            <div>
              <span>Present self</span>
              <strong>{flip && !shown ? 'Response hidden' : defence}</strong>
            </div>
          </div>
          <Mirror key={pass} flipped={flip} seen={shown && !!match.planned} held={match.denied} />
          <button
            className="rv-swap"
            onClick={() => {
              swap(!flip)
              show(false)
              tell('')
              cue(m, 'handoff')
            }}
          >
            <ArrowLeftRight size={15} /> Swap sides
          </button>
        </div>
        <div className="rv-choice">
          <div className="rv-tag">
            {flip ? <Swords size={14} /> : <Shield size={14} />} {flip ? 'Through old eyes' : 'Through my eyes'}
          </div>
          <h3>{flip ? 'Where would I strike?' : 'Where would I stay?'}</h3>
          <p>
            {flip
              ? 'Choose an opening or let the old instinct decide. I cannot see the defence yet.'
              : 'Keep one Command Ship at home or let the reconstruction stand. My past self has already chosen.'}
          </p>
          <div className="rv-worlds">
            <button
              className="rv-pick"
              aria-pressed={!(flip ? pick : guarded)}
              onClick={() => {
                flip ? attack(undefined) : defend(undefined)
                show(false)
                tell('')
              }}
            >
              {flip ? 'Follow doctrine' : 'Keep current defences'}
              <i />
            </button>
            {worlds.map((w) => {
              const option = prior.find((p) => p.planetId === w.planetId)!
              const mark = flip ? option.blocked : !w.away ? 'At home' : ''
              return (
                <button
                  className="rv-pick"
                  key={w.planetId}
                  disabled={!!mark}
                  aria-pressed={w.planetId === (flip ? pick : guarded)}
                  title={mark || option.reason}
                  onClick={() => {
                    flip ? attack(w.planetId) : defend(w.planetId)
                    show(false)
                    tell('')
                  }}
                >
                  <span>{cut(w.name)}</span>
                  <small>{mark || w.ore + ' ore · ' + w.shield + ' shield'}</small>
                  <i />
                </button>
              )
            })}
          </div>
          <button className="rv-go" onClick={challenge}>
            {shown ? <RotateCcw size={15} /> : <Play size={14} />}
            {shown ? 'Repeat opening' : 'Play opening'}
          </button>
        </div>
      </div>
      <div className="rv-echo" aria-live="polite">
        <div>
          <div className="rv-tag">Opening · {shown ? 'pass ' + pass : 'sealed'}</div>
          <h3>
            {!shown
              ? 'I know what I knew then.'
              : !match.planned
                ? 'I stayed home.'
                : match.planned.name + (match.denied ? ' · intercepted' : ' · exposed')}
          </h3>
          <p>
            {!shown
              ? 'Only the public shape of each world reaches my old self. My next move stays hidden.'
              : match.planned
                ? match.planned.ore +
                  ' ore · risk ' +
                  match.planned.risk +
                  ' of ' +
                  memory.policy.risk +
                  '. ' +
                  (match.denied
                    ? 'Keeping my ship home closes this line. ' +
                      (match.next
                        ? 'A fresh look favours ' + match.next.name + '.'
                        : 'No alternative clears my limits.')
                    : 'This approach stayed open. No capture is implied.')
                : prior[0]?.blocked || 'No opening reached me.'}
          </p>
        </div>
        <div>
          <div className="rv-tag">
            Frozen limits · {memory.policy.risk} risk · {memory.policy.minOre} ore · {memory.policy.yieldBias}{' '}
            yield bias
          </div>
          <p className="rv-note">
            I lend the intruder a full hull, 500 W spare and empty stores. Every move stays in rehearsal.
          </p>
          <div className="rv-row">
            <button
              onClick={() => {
                pin(memory)
                write(key, memory)
                tell('Doctrine and sights frozen together in this browser.')
              }}
            >
              <Snowflake size={14} /> Freeze doctrine
            </button>
            {shown && match.planned && (
              <button onClick={remember}>
                <Orbit size={14} /> Keep this move
              </button>
            )}
            {kept && (
              <button
                onClick={() => {
                  keep(undefined)
                  write(key + '.move', null)
                  if (source === 'move') reset('lesson')
                  tell('Recurring move forgotten.')
                }}
              >
                Forget move
              </button>
            )}
          </div>
          {message && <p className="rv-note">{message}</p>}
        </div>
      </div>
      <Trial key={source + model + memory.at} memory={memory} storage={key + '.proposal'} />
    </section>
  )
}

const clues = {
  guard: 'Did the guard return?',
  visitor: 'Is the orbit occupied?',
  store: 'Is the ore still there?',
}
type Proof = { index: number; answer?: Answer; source: 'tape' | 'fresh' | 'silence' }
type Grid = ReturnType<typeof cloud>
const lineCount = (g: Grid) => g.reduce((sum, options) => sum + options.size, 0)
function Beam({
  lesson,
  before,
  after,
  index,
  done,
}: {
  lesson: Lesson
  before: Grid
  after: Grid
  index: number
  done: boolean
}) {
  const ends = [
    ...lesson.questions.map((q) => ({ id: q.world.planetId, name: q.world.name })),
    { id: hold, name: 'Hold' },
  ]
  const focus = ends[index].id
  const cyan = '#91edcf',
    orange = '#ffb57d'
  function y(i: number) {
    return 42 + i * 47
  }
  function destination(i: number) {
    return 42 + i * (235 / (ends.length - 1))
  }
  return (
    <svg className="rv-cloud" viewBox="0 0 690 320" aria-hidden>
      <defs>
        <linearGradient id="rv-haze">
          <stop stopColor="#96e4d6" stopOpacity="0" />
          <stop offset=".46" stopColor="#a5efdd" stopOpacity=".7" />
          <stop offset="1" stopColor="#ffa45e" stopOpacity="0" />
        </linearGradient>
      </defs>
      {stars}
      <g fill="none" stroke="url(#rv-haze)" opacity=".36">
        {Array.from({ length: 44 }, (_, i) => (
          <ellipse
            key={i}
            cx="343"
            cy="158"
            rx={123 + 32 * Math.sin(i * 0.12)}
            ry={36 + 44 * Math.abs(Math.sin(i * 0.15))}
            transform={'rotate(' + (i * 0.9 - 20) + ' 346 158)'}
            strokeWidth=".6"
          />
        ))}
      </g>
      {tracks.map((name, i) => {
        const y1 = y(i)
        return (
          <g key={name}>
            {ends.map(({ id }, j) => {
              const was = before[i].has(id),
                is = after[i].has(id),
                lit = id === focus
              if (!was && !is) return null
              const d = 'M148 ' + y1 + ' C 335 ' + y1 + ' 348 ' + destination(j) + ' 547 ' + destination(j)
              return (
                <g key={id} stroke={is ? (lit ? orange : cyan) : '#8597a1'} fill="none">
                  <path
                    d={d}
                    opacity={is ? (lit ? 0.85 : 0.36) : 0.19}
                    strokeWidth={is ? (lit ? 1.8 : 1) : 0.7}
                    strokeDasharray={is ? '' : '2 8'}
                  />
                  {is && lit && (
                    <path d={d} className="rv-trace" strokeWidth="3" strokeDasharray="2 23" opacity=".9" />
                  )}
                </g>
              )
            })}
            <text x="120" y={y1 + 4} textAnchor="end">
              {name}
            </text>
            <circle cx="145" cy={y1} r="5" fill="#12272a" stroke={cyan} />
            {done && after[i].size === 1 && (
              <circle cx="145" cy={y1} r="10" fill="none" stroke={cyan} opacity=".76" />
            )}
          </g>
        )
      })}
      {ends.map(({ id, name }, i) => {
        const k = destination(i),
          lit = id === focus,
          color = lit ? orange : id === hold ? '#91a0a6' : cyan
        return (
          <g key={id}>
            {lit && <circle cx="547" cy={k} r="18" stroke={color} strokeDasharray="2 4" fill="none" />}
            <circle cx="547" cy={k} r={lit ? 10 : 6} stroke={color} fill="#0f1b1f" />
            <circle cx="547" cy={k} r="2" fill={color} />
            <text x="572" y={k + 4} style={{ fill: color }}>
              {cut(name, 12)}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
function Study({ lesson }: { lesson: Lesson }) {
  const m = useMind()
  const [selected, select] = useState(0)
  const [proof, show] = useState<Proof>()
  const [pending, look] = useState(false)
  const question = lesson.questions[selected]
  const ticket = useRef(0)
  useEffect(
    () => () => {
      ticket.current++
    },
    [],
  )
  const baseline = richest(lesson)
  const before = useMemo(() => cloud(lesson), [lesson])
  const result = useMemo(() => (proof ? inspect(lesson, proof.index, proof.answer) : null), [lesson, proof])
  // Same sealed scene, same budget. A fresh read has no counterfactual
  // observation unless the chosen target was itself richest.
  const comparison = useMemo(() => {
    if (!proof || !proof.answer) return
    if (proof.index === baseline) return result
    if (proof.source === 'tape') return inspect(lesson, baseline, evidence(lesson.questions[baseline]))
  }, [lesson, proof, result, baseline])
  const after = result?.after ?? before
  function finish(p: Proof) {
    show(p)
    look(false)
    const change = p.answer ? inspect(lesson, selected, p.answer) : undefined
    cue(m, !change ? 'late' : change.holds ? 'surprise' : change.settled ? 'credit' : 'handoff', selected)
  }
  async function readNow() {
    if (pending || proof || !lesson.real) return
    const id = ++ticket.current
    look(true)
    let answer: Answer | undefined
    try {
      const player = await readPlayer(question.world.ownerId)
      const fresh = publicSight(player, Date.now())
      if (fresh) answer = evidence(question, fresh)
    } catch {
      /* Silence is a spent observation, never evidence of an open orbit. */
    }
    if (id === ticket.current) finish({ index: selected, source: 'fresh', answer })
  }
  const chosen = question.world
  return (
    <>
      <div className="rv-arena">
        <div className="rv-space">
          <div className="rv-sides">
            <div>
              <span>Six instincts</span>
              <strong>{lineCount(after)} possible lines</strong>
            </div>
            <div>
              <span>One sight</span>
              <strong>{pending ? 'Listening…' : proof ? 'Spent' : 'Available'}</strong>
            </div>
          </div>
          <Beam lesson={lesson} index={selected} before={before} after={after} done={!!proof?.answer} />
          <p className="rv-legend">
            Each thread is a possible first choice. A ring means only one choice remains. <b>Hold</b> means stay
            home.
          </p>
        </div>
        <div className="rv-choice">
          <div className="rv-tag">
            <Focus size={14} /> {proof ? 'After the reading' : 'Choose one unknown'}
          </div>
          <h3>{proof ? (proof.answer ? meaning(proof.answer) : 'No answer.') : clues[question.fact]}</h3>
          <div className="rv-worlds">
            {lesson.questions.map(({ world, fact }, i) => (
              <button
                key={world.planetId}
                className="rv-pick rv-question"
                disabled={!!proof || pending}
                aria-pressed={i === selected}
                onClick={() => select(i)}
              >
                <span>
                  {cut(world.name)} <small>{world.ore} ore</small>
                  <em>{clues[fact]}</em>
                </span>
                <i />
              </button>
            ))}
          </div>
          {!proof ? (
            <div className="rv-actions">
              <button
                className="rv-go"
                onClick={() => finish({ index: selected, source: 'tape', answer: evidence(question) })}
                disabled={pending}
              >
                <Eye size={15} /> Inspect fact
              </button>
              {lesson.real && (
                <button onClick={readNow} disabled={pending}>
                  {pending ? 'Listening…' : 'Read now'}
                </button>
              )}
              <button disabled={pending} onClick={() => finish({ index: selected, source: 'silence' })}>
                Simulate silence
              </button>
            </div>
          ) : (
            <button className="rv-go" onClick={() => show(undefined)}>
              <RotateCcw size={14} /> New hunt
            </button>
          )}
        </div>
      </div>
      <div className="rv-echo" aria-live="polite">
        {proof && result ? (
          <>
            <div>
              <div className="rv-tag">
                {chosen.name} ·{' '}
                {proof.source === 'fresh'
                  ? 'fresh sight'
                  : proof.source === 'tape'
                    ? lesson.label
                    : 'signal rehearsal'}
              </div>
              <h3>
                {!proof.answer
                  ? 'The possibilities stay open.'
                  : result.closed + ' lines closed · ' + result.settled + ' settled'}
              </h3>
              <p>
                {!proof.answer
                  ? 'I spent the sight. I learned nothing. No path becomes safer through silence.'
                  : result.holds +
                    ' settled on holding. ' +
                    (result.opened ? result.opened + ' new possibilities appeared. ' : '') +
                    (result.settled
                      ? 'A settled instinct has a single response across all remaining cases.'
                      : 'I still need evidence to settle any undecided instincts.')}
              </p>
            </div>
            <div>
              <div className="rv-tag">Richest first · {lesson.questions[baseline].world.name}</div>
              <h3>
                {comparison
                  ? comparison.closed + ' lines closed · ' + comparison.settled + ' settled'
                  : 'No matching observation'}
              </h3>
              <p>
                {!proof.answer
                  ? 'I have no answer to compare. The quiet tells me nothing about the richest store.'
                  : !comparison
                    ? 'A second fresh reading would exceed my budget. I leave the comparison unknown.'
                    : selected === baseline
                      ? 'I followed the richest store. Both choices spent the same sight.'
                      : 'Each path used one sight from the same frozen scene. ' +
                        (result.settled !== comparison.settled
                          ? result.settled > comparison.settled
                            ? 'My question settled more decisions.'
                            : 'The richest store settled more decisions.'
                          : 'The same number of decisions settled.')}
              </p>
            </div>
          </>
        ) : (
          <>
            <div>
              <div className="rv-tag">Curiosity · one fact per path</div>
              <h3>Can I change my mind?</h3>
              <p>
                Inspect one hidden fact. I compare the choices it settles with spending that same sight on the
                richest store.
              </p>
            </div>
            <div>
              <div className="rv-tag">Two possibilities per contact</div>
              <p>
                A guard or an absent fleet. An empty orbit or a visitor. Stores intact or empty. I count the paths
                under each combination, without assigning odds.
              </p>
            </div>
          </>
        )}
      </div>
      <details className="rv-readings">
        <summary>Read the six decisions</summary>
        {tracks.map((name, i) => {
          const names = (routes: Set<string>) =>
            [...routes]
              .map((id) =>
                id === hold ? 'Hold' : lesson.questions.find((q) => q.world.planetId === id)?.world.name,
              )
              .join(' · ')
          return (
            <div key={name}>
              <strong>{name}</strong>
              <span>{names(before[i])}</span>
              {proof && (
                <span>{names(after[i]) === names(before[i]) ? 'Unchanged' : '→ ' + names(after[i])}</span>
              )}
            </div>
          )
        })}
      </details>
      <p className="rv-note">
        {lesson.real
          ? 'Inspect fact reads the frozen encounter. Read now asks for one fresh profile and uses only the selected fact. Other observations stay frozen.'
          : 'Mira is a teaching encounter. Its hidden readings are fixed so I can compare different questions.'}{' '}
        Ore is the last known count. All routes are hypothetical. No fleet moves.
      </p>
    </>
  )
}

export function Hunt() {
  const m = useMind()
  const [lesson, set] = useState(() => puzzle(rehearsal))
  const [source, select] = useState('lesson')
  const [turn, reset] = useState(0)
  const sight = observe(m)
  const records = useMemo(
    () =>
      m.campaign.records
        .flatMap((f) => {
          if (!m.identities.some((i) => i.playerId === f.actor.id)) return []
          const value = archive(f)
          return value ? [{ id: f.id, label: date(f.time), value }] : []
        })
        .slice(0, 18),
    [m.campaign.records, m.identities],
  )
  function change(k: string) {
    const value =
      k === 'lesson'
        ? puzzle(rehearsal)
        : k === 'worlds' && sight.worlds.length
          ? puzzle(sight)
          : records.find((r) => r.id === k)?.value
    if (!value) return
    set(value)
    select(k)
    reset((n) => n + 1)
  }
  return (
    <section className="rv" aria-label="Hunt the missing fact">
      <div className="rv-head">
        <div>
          <div className="rv-tag">
            <Orbit size={14} />
            {lesson.label} · {lesson.questions.length} contacts
          </div>
          <h2>Hunt the missing fact</h2>
        </div>
        <div className="rv-row">
          <label>
            Encounter
            <select value={source} aria-label="Encounter" onChange={(e) => change(e.target.value)}>
              <option value="lesson">Mira · rehearsal</option>
              <option value="worlds" disabled={!sight.worlds.length}>
                Reflected worlds · {Math.min(5, sight.worlds.length)}
              </option>
              {records.map((r) => (
                <option key={r.id} value={r.id}>
                  Sweep · {r.label}
                </option>
              ))}
            </select>
          </label>
          {source === 'worlds' && (
            <button disabled={!sight.worlds.length} onClick={() => change('worlds')}>
              <RotateCcw size={14} /> Refresh scene
            </button>
          )}
        </div>
      </div>
      <Study lesson={lesson} key={turn} />
    </section>
  )
}
