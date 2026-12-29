import { memo, useId, useState } from 'react'
import { Check, CornerUpLeft, Hand, MoveRight, RotateCcw, Shield, Waves } from 'lucide-react'
import { useMind } from './model'
import { sound } from './hearing'
import {
  challenges,
  choices,
  comparisons,
  explain,
  reading,
  rehearsal,
  rules,
  stops,
  type Choice,
  type Instance,
  type Rule,
} from './instinct'
import './instinct.css'

const indices = (n: number) => Array.from({ length: n }, (_, i) => i)
function hear(cue: 'bearing' | 'yes' | 'no' | 'touch', i = 0) {
  sound.play(cue, i)
}
const warm = '#ffb37a',
  ice = '#97f4dc'
const Chamber = memo(function Chamber({ data, index }: { data: Instance; index: number }) {
  const id = useId()
  const { ore, progress, active } = data
  const color = active ? warm : '#a2b9c0'
  return (
    <div className="ix-chamber">
      <svg
        role="img"
        aria-label={ore + ' ore, ' + (active ? progress + ' steps refined' : 'refinery asleep')}
        viewBox="-144 -144 288 288"
      >
        <defs>
          <radialGradient id={id}>
            <stop stopColor={color} stopOpacity=".65" />
            <stop offset=".26" stopColor={color} stopOpacity=".25" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle r="144" fill={'url(#' + id + ')'} opacity={active ? 0.38 : 0.09} />
        <g stroke={color} fill="none">
          <circle r="125" strokeDasharray="1 4.95" opacity=".36" />
          <circle r="101" strokeDasharray="1 1.64" opacity=".36" />
          {indices(72).map((n) => (
            <path
              key={n}
              transform={'rotate(' + n * 5 + ')'}
              opacity=".52"
              d={'M0 -113 V-' + (n % 6 ? 116 : 121)}
            />
          ))}
          <g className="ix-turn" data-rest={!active}>
            {indices(37).map((i) => (
              <ellipse
                key={i}
                transform={'rotate(' + (360 * i) / 37 + ')'}
                cx="0"
                cy={-34 - Math.sin((i * Math.PI * 6) / 37) * 4}
                rx={32 + 16 * Math.sin((i * Math.PI * 4) / 37)}
                ry="55"
                strokeOpacity={active ? 0.18 : 0.08}
                strokeWidth=".8"
              />
            ))}
          </g>
        </g>
        {indices(6).map((i) => (
          <g key={i} transform={'rotate(' + i * 60 + ')'}>
            <path
              d="M-44 -86 A96 96 0 0 1 44 -86"
              stroke={color}
              opacity={i < progress ? 1 : 0.22}
              fill="none"
              strokeWidth={i < progress ? 3 : 1.4}
            />
            <circle
              cy="-96"
              r="4.5"
              fill={i < progress ? color : '#0b1117'}
              stroke={color}
              opacity={i < progress ? 0.98 : 0.54}
            />
            {progress === i && active && <circle cy="-96" r="10" fill="none" stroke={ice} className="ix-throb" />}
          </g>
        ))}
        <circle r="41" fill={'url(#' + id + ')'} />
        {indices(ore).map((i) => (
          <path
            d="M0 -11 7 0 0 11 -7 0Z"
            transform={'translate(' + (i - (ore - 1) / 2) * 19 + ' 0)'}
            fill="#ffe0b1"
            key={i}
          />
        ))}
        <path
          d="M-4 -2 0 -11 4 -2 0 -5Z"
          transform={'rotate(' + (index ? -58 : 58) + ') translate(0 -127)'}
          fill={ice}
        />
      </svg>
      <strong>
        {ore} ore · {active ? progress + ' / 6' : 'Dormant'}
      </strong>
      <small>
        {active
          ? progress === 5
            ? 'One step from Alpha'
            : progress
              ? 'Refining'
              : 'Refinery just started'
          : 'Refinery asleep'}
      </small>
    </div>
  )
})

function Retrospective({ rule }: { rule: Rule }) {
  const { campaign: c, own, preview } = useMind()
  const caught = own && !preview ? c.caught : null
  const snapshot = caught?.snapshot
  const records = c.records.filter(
    (f) => f.destination && f.disposition === 'returned' && f.report && reading(f.actor),
  )
  const bad = records.filter((r) => r.report?.outcome !== 'won' || (r.report?.homeLoss ?? 0) >= r.report.ore)
  const past = bad.length ? bad : records
  if (snapshot && caught)
    return (
      <div className="ix-story">
        <div className="ix-small">Caught departure</div>
        <p>
          {caught.home} → {caught.destination}
          <br />
          {snapshot.ore} ore ·{' '}
          {snapshot.active ? snapshot.progress + ' / ' + snapshot.required : 'Refinery at rest'}
        </p>
        <strong>{stops(rule, snapshot) ? 'Would hold this fleet' : 'No added hold'}</strong>
        {!!bad.length && (
          <p>
            This instinct would have stopped {bad.filter((r) => stops(rule, reading(r.actor)!)).length} of{' '}
            {bad.length} earlier costly raids.
          </p>
        )}
      </div>
    )
  if (!past.length)
    return (
      <div className="ix-story">
        <div className="ix-small">Rehearsed loss</div>
        <p>One ore at home. Two steps left. I left, and lost my ship.</p>
        <strong>
          {stops(rule, comparisons[2][1]) ? 'This rule would hold that fleet.' : 'This rule adds no hold here.'}
        </strong>
      </div>
    )
  return (
    <div className="ix-story">
      <div className="ix-small">{bad.length ? 'Earlier mistakes' : 'Earlier returns'}</div>
      {past.slice(0, 3).map((r) => (
        <p key={r.id}>
          {r.actor.planetName || r.actor.name} · {r.report!.outcome}
          <br />
          <strong>{stops(rule, reading(r.actor)!) ? 'Would hold at home' : 'No added hold'}</strong>
        </p>
      ))}
    </div>
  )
}

export function Instinct() {
  const { campaign: c, own, preview, open } = useMind()
  const linked = own && !preview
  const [answers, mark] = useState<Choice[]>([])
  const [test, score] = useState<boolean[]>([])
  const [practice, learn] = useState<Rule[]>(['ordinary'])
  const candidate = explain(answers)
  const origin = linked ? c.caught : null
  const current = linked ? c.safeguards.rule : practice.at(-1)!
  const pair = comparisons[answers.length]
  const challenge = challenges[test.length]
  const held = candidate && challenge ? stops(candidate, challenge) : false
  function compare(choice: Choice) {
    hear('touch')
    mark([...answers, choice])
  }
  function predict(hold: boolean) {
    hear(hold === held ? 'yes' : 'no')
    score([...test, hold === held])
  }
  function reset() {
    mark([])
    score([])
  }
  const title = pair
    ? 'Which departure would I stop?'
    : !candidate
      ? 'I hear two instincts.'
      : challenge
        ? 'What will my instinct do?'
        : 'I know when to stay.'
  const canUndo = linked ? c.canUndoLesson : practice.length > 1
  return (
    <section className="ix" aria-label="Learn a protective instinct">
      <div className="ix-main">
        <div className="ix-small">
          {pair
            ? 'Comparison ' + (answers.length + 1) + ' / 3'
            : !candidate
              ? 'Inconclusive'
              : challenge
                ? 'Prediction ' + (test.length + 1) + ' / 5'
                : 'Five predictions'}{' '}
          · Rehearsal
        </div>
        <h2>{title}</h2>
        {pair ? (
          <>
            <p>
              {origin ? 'I caught ' + origin.home + ' before the flight to ' + origin.destination + '. ' : ''}Both
              ships face the same opening. Only{' '}
              {answers.length === 1 ? 'the amount of ore changes.' : 'the timing of my refinery changes.'}
            </p>
            <div className="ix-twins">
              {pair.map((data, i) => (
                <div key={i}>
                  <span className="ix-small">{i ? 'Second' : 'First'}</span>
                  <Chamber data={data} index={i} />
                </div>
              ))}
            </div>
            <div className="ix-buttons ix-choices">
              {(Object.keys(choices) as Choice[]).map((choice) => (
                <button key={choice} onClick={() => compare(choice)}>
                  {choices[choice]}
                </button>
              ))}
            </div>
            {answers.length > 0 && (
              <button className="ix-text" onClick={() => mark(answers.slice(0, -1))}>
                <CornerUpLeft size={14} />
                Change last answer
              </button>
            )}
          </>
        ) : !candidate ? (
          <>
            <p>No single rule explains all three choices. My earlier instinct stays in force.</p>
            <div className="ix-revise">
              {answers.map((answer, i) => (
                <button key={i} onClick={() => mark(answers.slice(0, i))}>
                  <CornerUpLeft size={15} />
                  <span>{['First step or last', 'One ore or two', 'Two steps in or four'][i]}</span>
                  <strong>{choices[answer]}</strong>
                </button>
              ))}
            </div>
            <button className="ix-accent" onClick={reset}>
              <RotateCcw size={15} />
              Compare again
            </button>
          </>
        ) : (
          <>
            <p>
              {rules[candidate]} {challenge ? 'Predict this rule alone. Other limits still apply in flight.' : ''}
            </p>
            {challenge ? (
              <>
                <Chamber data={challenge} index={0} />
                <div className="ix-buttons">
                  <button onClick={() => predict(true)}>
                    <Shield size={15} />
                    Stay home
                  </button>
                  <button onClick={() => predict(false)}>
                    No added hold <MoveRight size={15} />
                  </button>
                </div>
              </>
            ) : (
              <div className="ix-conclusion">
                <b>{test.filter(Boolean).length} / 5</b>
                <p>Predictions matched.</p>
              </div>
            )}
            <div className="ix-progress" role="status">
              {indices(5).map((i) => (
                <i key={i} data-match={test[i]} />
              ))}
              {test.length !== 0 && (
                <span>
                  {test.at(-1) ? 'Matched' : 'Missed'} ·{' '}
                  {stops(candidate, challenges[test.length - 1]) ? 'Stay home' : 'No added hold'}
                </span>
              )}
            </div>
            <button className="ix-text" onClick={reset}>
              <RotateCcw size={14} />
              Compare again
            </button>
          </>
        )}
      </div>
      <aside>
        <div className="ix-small">{linked ? 'My automatic patrols' : 'Practice only'}</div>
        <h3>{linked ? 'My instinct' : 'Practice instinct'}</h3>
        <p aria-live="polite">{rules[current]}</p>
        {candidate && <Retrospective rule={candidate} />}
        {candidate && (
          <button
            className="ix-accent"
            disabled={current === candidate}
            onClick={() => {
              if (linked) c.adopt(answers)
              else learn([...practice, candidate])
              hear('yes')
            }}
          >
            <Check size={15} />
            {current === candidate ? 'In place' : linked ? 'Apply to patrols' : 'Try this rule'}
          </button>
        )}
        {canUndo && (
          <button className="ix-text" onClick={() => (linked ? c.undoLesson() : learn(practice.slice(0, -1)))}>
            <CornerUpLeft size={14} />
            Undo instinct
          </button>
        )}
        <p>
          {linked
            ? 'A learned rule can only hold future departures. It cannot launch a raid or overrule existing protections.'
            : 'These choices stay inside this exercise. A linked mind can use them to protect its patrols.'}
        </p>
        {linked && (
          <>
            <button aria-pressed={c.catching} onClick={() => c.catchNext(!c.catching)}>
              <Hand size={15} />
              {c.catching ? 'Cancel catch' : 'Catch next departure'}
            </button>
            <p>
              {c.catching
                ? 'I will stop the next automatic patrol at the last safe moment and remember its choice.'
                : 'Catch one proposed raid before it leaves. That patrol will stop.'}
            </p>
          </>
        )}
        <button className="ix-text" onClick={() => open('strategy')}>
          Raid strategy <MoveRight size={14} />
        </button>
      </aside>
    </section>
  )
}

function Fibers({ limit, withdrawn, change }: { limit: number; withdrawn: boolean; change: () => void }) {
  const model = rehearsal(limit, withdrawn)
  const id = useId()
  return (
    <div className="ix-fan" data-lost={withdrawn}>
      <svg viewBox="0 0 680 336" aria-hidden="true">
        <defs>
          <radialGradient id={id}>
            <stop stopColor={ice} stopOpacity=".65" />
            <stop offset=".15" stopColor={ice} stopOpacity=".21" />
            <stop offset="1" stopColor={ice} stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="340" cy="168" r="165" opacity={withdrawn ? 0.07 : 0.56} fill={'url(#' + id + ')'} />
        {model.plans.map(({ fleet, exposed }, i) => {
          const col = exposed ? warm : withdrawn ? '#8e9ba3' : ice
          const y = 48 + 80 * (i % 4),
            x = i < 4 ? 44 : 636
          const dir = i < 4 ? 1 : -1
          const route = (j: number) =>
            'M' +
            x +
            ' ' +
            y +
            ' C' +
            (x + dir * (128 + Math.sin(j) * 42)) +
            ' ' +
            (y + Math.cos(j) * 35) +
            ' ' +
            (340 - dir * (131 + Math.sin(j * 2) * 36)) +
            ' ' +
            (168 + Math.cos(j * 2) * 53) +
            ' 340 168'
          return (
            <g key={fleet}>
              <g fill="none" stroke={col} opacity={withdrawn ? 0.28 : 1}>
                {indices(21).map((j) => (
                  <path key={j} d={route(j)} opacity=".18" strokeWidth=".75" />
                ))}
                <path
                  d={route(3)}
                  strokeWidth="1.8"
                  strokeDasharray={withdrawn ? '1 8' : exposed ? '11 4' : '2 4'}
                  className={exposed ? 'ix-running' : ''}
                />
                <circle cx={x} cy={y} r="27" opacity=".56" strokeDasharray="1 3" />
                <circle cx={x} cy={y} r="21" opacity=".68" />
              </g>
              <text x={x} y={y + 5} fill={col} textAnchor="middle">
                {String(i + 1).padStart(2, '0')}
              </text>
              <text x={x} y={y + 43} fill={col} textAnchor="middle">
                {exposed ? 'Test' : 'Hold'}
              </text>
            </g>
          )
        })}
      </svg>
      <button
        aria-pressed={withdrawn}
        aria-label={withdrawn ? 'Restore supply reading' : 'Drop supply reading'}
        onClick={change}
      >
        <Waves size={23} />
        {withdrawn ? 'Restore' : 'Drop'}
      </button>
    </div>
  )
}

export function Doubt() {
  const { campaign: c, own, preview, bodies } = useMind()
  const linked = own && !preview
  const [limit, setLimit] = useState(c.safeguards.limit ?? 1)
  const [withdrawn, drop] = useState(false)
  const [source, select] = useState('')
  const branches = [...new Set(bodies.flatMap((b) => (b.substationId ? [b.substationId] : [])))]
  const branch = branches.includes(source) ? source : branches[0]
  const names = (id: string) => bodies.filter((p) => p.substationId === id)
  const member = names(branch)
  const belief = branch ? c.belief(branch, limit) : undefined
  const test = rehearsal(limit, withdrawn)
  const moving = test.plans.filter((p) => p.exposed).length
  const active = c.safeguards.limit
  return (
    <section className="ix" aria-label="Shared supply risk">
      <div className="ix-main">
        <div className="ix-small">Eight possible departures · Rehearsal</div>
        <h2>How wrong can I be?</h2>
        <p>Eight fleets trust the same supply. Touch its pulse to take the reading away.</p>
        <Fibers
          limit={limit}
          withdrawn={withdrawn}
          change={() => {
            hear(withdrawn ? 'yes' : 'no')
            drop(!withdrawn)
          }}
        />
        <div className="ix-summary" aria-live="polite">
          <strong>{moving} testing</strong>
          <span>{8 - moving} holding</span>
          <span>{test.before.evidence} shared reading</span>
        </div>
        <p>
          {withdrawn
            ? 'All eight hold. Independent work can continue.'
            : 'Ten copies of one report still count as a single observation.'}
        </p>
        <label className="ix-risk">
          Fleets I will expose per branch <b>{limit}</b>
          <input
            type="range"
            min="0"
            max="8"
            value={limit}
            aria-label="Exposure per branch"
            onChange={(e) => {
              const next = +e.target.value
              setLimit(next)
              hear('bearing', next)
            }}
          />
        </label>
      </div>
      <aside>
        <div className="ix-small">{linked ? 'My supply' : 'Observed supply'}</div>
        <h3>
          {branches.length} {branches.length === 1 ? 'branch' : 'branches'}
        </h3>
        {branch ? (
          <>
            <select value={branch} aria-label="Inspect supply branch" onChange={(e) => select(e.target.value)}>
              {branches.map((id, i) => (
                <option value={id} key={id}>
                  Branch {i + 1} · {names(id).length} hands
                </option>
              ))}
            </select>
            <div className="ix-story">
              <strong>
                {belief!.exposed} exposed · {belief!.available} places left
              </strong>
              <p>{belief!.reason || 'My current readings agree.'} This estimate uses the selected limit.</p>
              <details>
                <summary>Hands on this branch</summary>
                <div className="ix-worlds">
                  {member.map((b, i) => (
                    <span key={b.id}>{b.planetName || 'Hand ' + (i + 1)}</span>
                  ))}
                </div>
              </details>
            </div>
          </>
        ) : (
          <p>Waiting for a supply reading.</p>
        )}
        {linked ? (
          <>
            <p aria-live="polite">
              {active === null ? 'No extra departure limit.' : 'Current limit · ' + active + ' per branch.'} Each
              automatic patrol checks its own branch here. Existing flights continue.
            </p>
            <button className="ix-accent" disabled={limit === active} onClick={() => c.limitBranch(limit)}>
              <Shield size={15} />
              Apply to patrols
            </button>
            {c.canUndoLimit && (
              <button className="ix-text" onClick={c.undoLimit}>
                <CornerUpLeft size={14} />
                Undo limit
              </button>
            )}
            {active !== null && (
              <button className="ix-text" onClick={() => c.limitBranch(null)}>
                Remove extra limit
              </button>
            )}
            <p>Applies in this tab. Manual sorties remain independent.</p>
          </>
        ) : (
          <p>A linked mind can apply this limit to automatic patrols. Nothing here sends a fleet.</p>
        )}
      </aside>
    </section>
  )
}
