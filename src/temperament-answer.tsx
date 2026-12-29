import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowRight, AudioLines, ChevronRight, Square, Undo2 } from 'lucide-react'
import type { Being } from './being'
import { marker } from './sonify'
import { roots, scars } from './lived'
import { blankTendency, calling, callings, vocation, type Calling, type Feeling } from './will'
import { examplePath, revise, traceHand, type Path, type Point } from './temperament-path'
import { voicesForRole, type Scene } from './temperament-memory'
import type { MemoryVoice } from './temperament-voice'
import './temperament-answer.css'

const voices: Record<Calling, string> = {
  mine: 'I lean toward extraction. My fleet waits if I can work.',
  refine: 'I lean toward refining stored ore. My fleet waits if I can work.',
  guard: 'My fleet stays home. I can still work on my world.',
  explore: 'My fleet stays home. I can observe routes from Hunt.',
  hunt: 'I seek an eligible patrol within the limits of my watch.',
}
const first: Record<Calling, string> = {
  mine: 'I was asked to cut stone.',
  refine: 'I was asked to refine ore.',
  guard: 'I was asked to guard home.',
  explore: 'I was asked to explore.',
  hunt: 'I was asked to hunt.',
}
const color = (point: Point) => point.notes.at(-1)!.color
const strands = Array.from({ length: 21 }, (_, i) => {
  let path = 'M50 38'
  for (let j = 0; j < 4; j++) {
    const edge = 50 + j * 100
    const d = (i - 10) * 2.8
    path +=
      ' C' +
      (edge + 30) +
      ' ' +
      (38 + d) +
      ' ' +
      (edge + 70) +
      ' ' +
      (38 + Math.round(d * Math.cos(i + j))) +
      ' ' +
      (edge + 100) +
      ' 38'
  }
  return path
})
function Thread({ path, active, touch }: { path: Path; active: number; touch: (i: number) => void }) {
  const id = useId()
  return (
    <div className="ta-path" role="group" aria-label="Hear a moment">
      <svg className="ta-flow" viewBox="0 0 500 76" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={id}>
            {path.stages.map((point, i) => (
              <stop key={i} offset={i / 4} stopColor={color(point)} />
            ))}
          </linearGradient>
        </defs>
        <g stroke={'url(#' + id + ')'} fill="none">
          {strands.map((d, i) => (
            <path d={d} key={i} opacity={i === 10 ? 0.78 : 0.18} strokeWidth={i === 10 ? 1.3 : 0.75} />
          ))}
        </g>
        <path
          className="ta-ray"
          d={strands[11]}
          fill="none"
          stroke="#fff"
          strokeWidth="2.4"
          strokeDasharray="5 395"
          pathLength="400"
          strokeLinecap="round"
        />
      </svg>
      {path.stages.map((point, i) => (
        <button
          type="button"
          key={point.name}
          aria-pressed={active === i}
          aria-label={point.name + ' · ' + point.answer}
          style={{ '--ta-ink': color(point) } as CSSProperties}
          onClick={() => touch(i)}
        >
          <span>{point.name}</span>
          <svg viewBox="-32 -32 64 64" aria-hidden="true">
            <circle r="23" fill="none" stroke="currentColor" strokeDasharray="1 6" opacity=".66" />
            <circle
              r="16.5"
              fill="#010b13"
              stroke="currentColor"
              strokeDasharray={i === 2 ? '4 4' : undefined}
              opacity=".82"
            />
            <circle className="ta-pupil" r={i === 4 ? 8 : 5.5} fill="currentColor" />
            <circle r="2.25" fill="#fff" />
          </svg>
          <b>{point.answer}</b>
        </button>
      ))}
    </div>
  )
}

function Answer({ path, voice }: { path: Path; voice: MemoryVoice }) {
  const [picked, pick] = useState(-1)
  const signature = JSON.stringify(path.stages)
  const previous = useRef(signature)
  const involved = voice.run?.kind === 'point' || voice.run?.kind === 'path'
  const signal = involved ? voice.signal : undefined
  useLayoutEffect(() => {
    if (previous.current === signature) return
    previous.current = signature
    if (involved) voice.stop()
    pick(-1)
  }, [signature])
  const notes = path.stages.flatMap((p) => p.notes)
  const stage = signal
    ? path.stages.findIndex((p) => p.notes.some((n) => n.spoken === signal.spoken && n.title === signal.title))
    : picked
  const observed = signal || path.stages[picked]?.notes.at(-1)
  function touch(i: number) {
    pick(i)
    voice.play('point', path.stages[i].notes)
  }
  return (
    <>
      <div className="ta-enter">
        <button
          type="button"
          className="be-link"
          disabled={!involved && (voice.blocked || (!voice.narrates && !notes.some((n) => n.effect || n.call)))}
          onClick={() => {
            pick(-1)
            if (involved) voice.stop()
            else voice.play('path', notes, true)
          }}
        >
          {involved ? <Square size={15} /> : <AudioLines size={16} />}
          {involved
            ? 'Stop listening'
            : voice.enabled
              ? 'Hear what I became'
              : 'Enable sound & hear what I became'}
        </button>
        {path.born && (
          <span>
            Born{' '}
            {new Date(path.born).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            })}
          </span>
        )}
      </div>
      <Thread path={path} active={stage} touch={touch} />
      <div className="ta-answer" data-changed={path.changed}>
        <p aria-live={voice.narrates && involved ? 'off' : 'polite'} aria-atomic="true">
          {observed ? (
            <>
              <strong style={{ color: observed.color }}>{observed.title}</strong> · {observed.detail}
            </>
          ) : (
            path.evidence
          )}
        </p>
        <p>{path.difference}</p>
      </div>
    </>
  )
}

type Props = { b: Being; h?: Feeling; events: Scene[]; choose: (id: string) => void; voice: MemoryVoice }
export default function Inheritance({ b, h, events, choose, voice }: Props) {
  const { m, self, adjust, linked, hands, history, choice } = b
  const [rehearse, show] = useState(false)
  const [learning, tryLearn] = useState(false)
  const [earlier, expand] = useState(false)
  const [last, undo] = useState<{ before?: Calling; after?: Calling }>()
  const [message, notice] = useState('')
  const own = linked && !m.preview
  const practice = !own || rehearse
  function example(on: boolean) {
    voice.stop()
    show(on)
    tryLearn(false)
  }
  const picker = h && (
    <label className="tp-pick">
      Listen within
      <select value={h.id} onChange={(e) => choose(e.target.value)}>
        {hands.map((a) => (
          <option key={a.id} value={a.id}>
            {own ? a.slot + 1 + ' · ' + a.name : 'Hand ' + (a.slot + 1)}
          </option>
        ))}
      </select>
    </label>
  )
  if (practice) {
    const path = examplePath(learning)
    function tryAnswer(learn: boolean) {
      tryLearn(learn)
      voice.play('single', examplePath(learn).stages[4].notes)
    }
    return (
      <div className="ta-room">
        {!own && h && (
          <>
            {picker}
            <div className="tp-line">
              {h.body ? 'I can hear this hand. Its memories are private.' : 'I can only feel its place.'}
              <span>{marker(h.slot)}</span>
            </div>
          </>
        )}
        <h2>I can become different.</h2>
        <p className="be-small">
          Rehearsal · Mica and Flint are imagined. Mica asked Flint to cut stone. Then two visitors reached
          Flint’s world.
        </p>
        <Answer path={path} voice={voice} />
        <div className="be-actions">
          <button className="be-button" aria-pressed={!learning} onClick={() => tryAnswer(false)}>
            Keep the cutter
          </button>
          <button className="be-button" aria-pressed={learning} onClick={() => tryAnswer(true)}>
            Let Flint learn
          </button>
        </div>
        <p className="be-small">{path.after} Nothing is saved.</p>
        <div className="be-actions">
          {own ? (
            <button className="be-link" onClick={() => example(false)}>
              Back to my hand
            </button>
          ) : (
            <button className="be-link" onClick={() => m.open('identity')}>
              Awaken my own mind <ArrowRight size={16} />
            </button>
          )}
          <button className="be-link" onClick={() => m.open('lineage')}>
            Rehearse in Lineage
          </button>
        </div>
      </div>
    )
  }
  if (!h)
    return (
      <p>
        I can’t reach this hand.{' '}
        {hands.length > 0 && (
          <button className="be-link" onClick={() => choose(hands[0].id)}>
            Choose {hands[0].name}
          </button>
        )}
        <button className="be-link" onClick={() => m.open('inhabit')}>
          Feel its place
        </button>
      </p>
    )
  const path = traceHand(b, h, events)!
  const kin = new Map(hands.map((x) => [x.id, x]))
  const ancestry = path.born ? roots(h.id, self.ancestry, new Set(kin.keys())) : [h.id]
  const t = history[h.id] || blankTendency()
  const relief = h.body && calling(h, t, self.weights)
  const fixed = self.roles[h.id]
  const active = choice.plan.roles?.[h.id]
  const live = !!h.body && h.body.id === h.id && m.identities.some((i) => i.playerId === h.id)
  const adopt = (next?: Calling, reversing = false) => {
    if (!live || next === fixed || (reversing && last?.after !== fixed)) return
    voice.stop()
    let kept = false
    adjust((prev) => {
      const roles = revise(prev.roles, h.id, fixed, next)
      if (!roles) return {}
      kept = true
      return { roles }
    })
    if (!kept) {
      undo(undefined)
      return notice('My calling changed or I ran out of room. Check this hand again.')
    }
    undo(reversing ? undefined : { before: fixed, after: next })
    notice(reversing ? 'Change undone.' : 'I changed this hand’s preference.')
    const role = next || relief?.role
    if (role)
      voice.play('single', [
        {
          ...voicesForRole[role],
          title: next ? 'My choice' : 'My instinct',
          detail: vocation[role],
          spoken: (next ? 'Choice. ' : 'Instinct. ') + vocation[role] + '.',
          slot: h.slot,
        },
      ])
  }
  return (
    <div className="ta-room">
      <h2>{path.born ? first[self.ancestry[h.id].inherited] : 'I can become different.'}</h2>
      {picker}
      <div className="tp-line">
        {ancestry.length > 4 && (
          <button aria-expanded={earlier} onClick={() => expand(!earlier)}>
            {earlier ? 'Close family' : '+' + (ancestry.length - 2) + ' earlier'}
          </button>
        )}
        {(ancestry.length > 4 && !earlier ? ancestry.slice(-2) : ancestry).map((id, i) => (
          <button key={id} onClick={() => choose(id)}>
            {i > 0 && <ChevronRight size={15} />}
            {kin.get(id)?.name}
          </button>
        ))}
        <span>{marker(h.slot)}</span>
      </div>
      <Answer path={path} voice={voice} />
      {relief && (
        <p className="be-small">
          {t.losses
            ? 'I stay close after a loss.'
            : relief.role === 'hunt' && t.returning && !t.ore
              ? 'I remember a successful raid.'
              : relief.why}
        </p>
      )}
      <div className="tp-calls" role="group" aria-label="My future calling">
        <button disabled={!live} aria-pressed={!fixed} onClick={() => adopt()}>
          Learn
        </button>
        {callings.map((role) => (
          <button key={role} disabled={!live} aria-pressed={fixed === role} onClick={() => adopt(role)}>
            {vocation[role]}
          </button>
        ))}
      </div>
      <p className="be-small">
        {path.after} {live && !choice.observeOnly && active && voices[active]}
      </p>
      {message && (!last || fixed === last.after) && (
        <span className="ta-change" role="status">
          {message}
          {live && last && fixed === last.after && (
            <button className="be-link" onClick={() => adopt(last.before, true)}>
              <Undo2 size={14} /> Undo calling
            </button>
          )}
        </span>
      )}
      <div className="be-actions">
        <button className="be-button" onClick={() => m.open('autonomy')}>
          {m.conductor.active ? 'See my watch' : 'Set my watch'} <ChevronRight size={15} />
        </button>
        {!path.born && (
          <button className="be-link" onClick={() => example(true)}>
            Rehearse a child’s choice
          </button>
        )}
        <button className="be-link" onClick={() => m.open('lineage')}>
          Rehearse in Lineage
        </button>
      </div>
      <details className="ta-guide">
        <summary>What did I learn?</summary>
        <p>
          {scars(t)} {t.mine} {t.mine === 1 ? 'cut' : 'cuts'} · {t.refine} refining{' '}
          {t.refine === 1 ? 'step' : 'steps'} · {t.returning} successful {t.returning === 1 ? 'raid' : 'raids'}
        </p>
        <p>
          I hear the parent and child by their present names when both are in reach. The first calling stays as it
          was. The next sound is a memory I kept here.
        </p>
        <p>
          {voice.local
            ? 'Local voice names each sound for this visit. The words of private notes stay silent.'
            : 'A local English voice can name each sound when one is available.'}{' '}
          A missing sound leaves space.
        </p>
        <p>
          If I forgot keeps the same body and desires. Only the remembered outcomes fall away. Instinct brings
          them back. The last sound is a preference for a future watch. No work starts here.
        </p>
        <p>
          Learn releases a fixed calling. Turn on learning in Instinct to follow remembered outcomes. A fixed
          Guardian or Seeker also holds this fleet back from paired raids.
        </p>
        <p>
          The cutter knocks. The furnace hisses. A guardian sounds twice, a hunter strikes and a seeker sweeps
          outward. Lineage has separate rehearsals for cutting and refining.
        </p>
      </details>
    </div>
  )
}
