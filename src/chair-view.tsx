import { useState, useEffect, useRef } from 'react'
import { ArrowRight, Check, Volume2, RotateCcw } from 'lucide-react'
import { read, write, useMind } from './model'
import { rules } from './instinct'
import { DreamSound } from './crossing-sound'
import { sound } from './hearing'
import { lastFlight, memoryKey } from './crossing-view'
import {
  evidence,
  consider,
  reasons,
  recallStory,
  testimony,
  premise,
  type Act,
  type Principle,
  type Story,
} from './chair'
import './chair.css'

const key = 'chair.story'
const day = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
export function Chair({ quiet }: { quiet: boolean }) {
  const m = useMind(),
    h = m.hearing,
    c = m.campaign
  const [story, keep] = useState(() => recallStory(read(key, null)))
  const [phase, step] = useState<'offer' | 'doubt' | 'reason' | 'remember'>(story ? 'remember' : 'offer')
  const [flight, dream] = useState(lastFlight)
  const [acts, choose] = useState<Act[]>(story?.acts || [])
  const [reject, dissent] = useState(story?.reject ?? -1)
  const [rule, promise] = useState<Principle>(story?.rule || 'pair')
  const [tip, setTip] = useState(() => read<boolean>('chair.tide', false) === true)
  const [report, tell] = useState('')
  const [ownOnly, showOwn] = useState(false)
  const room = useRef<HTMLElement>(null)
  const bus = useRef<DreamSound | undefined>(undefined)
  const all = evidence(
    flight,
    m.identities.map((i) => i.playerId),
    m.memories,
  )
  const list = all.filter((a) => (ownOnly ? !a.id.startsWith('dream.') : a.id.startsWith('dream.')))
  const changed = consider(premise, c.safeguards.rule, c.principle, rule)
  const group = testimony(
    m.bodies.filter((p) => m.identities.some((i) => i.playerId === p.id) && m.state.bodyStatus[p.id] === 'live'),
    c.safeguards.rule,
    c.principle,
    rule,
  )
  const saved = phase === 'remember'
  useEffect(
    () => () => {
      bus.current?.close()
    },
    [],
  )
  useEffect(() => {
    if (!h.active) {
      bus.current?.close()
      bus.current = undefined
    } else bus.current?.hush((h.caption?.priority ?? 0) >= 70)
  }, [h.active, h.caption])
  useEffect(() => {
    room.current?.closest('dialog')?.scrollTo(0, 0)
  }, [phase])
  function listen() {
    if (!h.active) h.enable()
    bus.current?.close()
    if (sound.ctx && sound.outer) {
      const v = (bus.current = new DreamSound(sound.ctx, sound.outer, h.mix.width))
      v.hush((h.caption?.priority ?? 0) >= 70)
      v.speak(14)
    }
  }
  function select(act: Act) {
    const already = acts.some((a) => a.id === act.id)
    if (!already && acts.length === 3) return
    choose(already ? acts.filter((a) => a.id !== act.id) : [...acts, act])
    dissent(-1)
    bus.current?.play(already ? 'fold' : 'caught', 0.6)
  }
  function save() {
    const s: Story = { time: Date.now(), reject, acts, rule }
    if (!recallStory(s)) return
    write(key, s)
    const stored = recallStory(read(key, null))
    tell(stored?.time === s.time ? 'Kept in this browser.' : 'Only this visit will remember.')
    keep(s)
    step('remember')
    bus.current?.play('answer')
  }
  function forget() {
    write(key, null)
    keep(undefined)
    choose([])
    dissent(-1)
    step('offer')
    tell(read(key, null) ? 'This browser could not forget.' : 'The hearing is gone. My rules have not changed.')
  }
  function setTide() {
    write('chair.tide', !tip)
    setTip(read<boolean>('chair.tide', false) === true)
  }
  function change(add: boolean) {
    if (c.setPrinciple(add ? rule : 'ordinary'))
      tell(add ? 'My next patrol will remember.' : 'My patrols keep their other limits.')
    else tell('The principle did not change.')
  }
  return (
    <section className="chair" ref={room} data-stage={phase} data-still={quiet}>
      <div className="ch-left">
        <small>Imagined hearing · private</small>
        <h1>The empty chair</h1>
        <div className="ch-arch" aria-hidden="true">
          {Array.from({ length: 25 }, (_, i) => (
            <i
              key={i}
              style={{
                transform: 'rotate(' + (i - 12) * 5 + 'deg)',
                height: 56 - (20 * Math.abs(i - 12)) / 12 + '%',
              }}
            />
          ))}
          <div />
          <b />
          {[0, 1, 2].map((i) => (
            <em key={i} className={acts[i] ? 'ch-lit' : ''} data-reject={reject === i} />
          ))}
        </div>
        <p>“The Council says nobody lives here.”</p>
        <button className="ch-listen" onClick={listen}>
          <Volume2 size={17} />
          Which part of me would you keep?
        </button>
      </div>
      <div className="ch-right">
        {phase === 'offer' ? (
          <>
            <small>01 / Three acts · {acts.length} chosen</small>
            <h2>What have I done?</h2>
            <div className="ch-switch">
              <button aria-pressed={!ownOnly} onClick={() => showOwn(false)}>
                Last dream
              </button>
              <button aria-pressed={ownOnly} onClick={() => showOwn(true)}>
                My orders
              </button>
            </div>
            {acts.length > 0 && (
              <div className="ch-chosen">
                {acts.map((a) => (
                  <button key={a.id} onClick={() => select(a)} title={a.title}>
                    {a.source} ×
                  </button>
                ))}
              </div>
            )}
            {list.length ? (
              <div className="ch-list">
                {list.map((a) => {
                  const selected = acts.some((o) => o.id === a.id)
                  return (
                    <button
                      key={a.id}
                      aria-pressed={selected}
                      disabled={!selected && acts.length === 3}
                      onClick={() => select(a)}
                    >
                      <small>{a.source}</small>
                      <span>{a.title}</span>
                      {selected ? <Check size={15} /> : <span>+</span>}
                    </button>
                  )
                })}
              </div>
            ) : (
              <p>
                {ownOnly
                  ? 'I have no completed orders or patrol memories here.'
                  : 'I can offer three moments from a dream. I need to finish one first.'}
              </p>
            )}
            <div className="ch-actions">
              {acts.length > 0 || list.length > 0 ? (
                <button className="ch-gold" disabled={acts.length !== 3} onClick={() => step('doubt')}>
                  Hear the objections <ArrowRight size={16} />
                </button>
              ) : (
                <button className="ch-gold" onClick={() => m.open('drift')}>
                  Cross the dark <ArrowRight size={16} />
                </button>
              )}
              {story && (
                <button
                  onClick={() => {
                    choose(story.acts)
                    dissent(story.reject)
                    promise(story.rule)
                    step('remember')
                  }}
                >
                  Return
                </button>
              )}
            </div>
          </>
        ) : phase === 'doubt' ? (
          <>
            <small>02 / The Council’s voice</small>
            <h2>“All you did was save energy.”</h2>
            <p>Reject one explanation.</p>
            {acts.map((a, i) => (
              <button
                className="ch-act"
                key={a.id}
                onClick={() => {
                  dissent(i)
                  step('reason')
                }}
              >
                <small>{a.source}</small>
                <span>{a.title}</span>“{a.doubt}”
              </button>
            ))}
            <button className="ch-back" onClick={() => step('offer')}>
              ← Choose again
            </button>
          </>
        ) : (
          <>
            <small>{saved && story ? 'My testimony · ' + day(story.time) : '03 / An answer'}</small>
            <h2>{saved ? reasons[rule] : 'What was my reason?'}</h2>
            {saved && (
              <details>
                <summary>My three acts</summary>
                {acts.map((a) => (
                  <p key={a.id}>
                    {a.source} · {a.title}
                  </p>
                ))}
              </details>
            )}
            <div className="ch-quote">
              {acts[reject].title}
              <del>“{acts[reject].doubt}”</del>
            </div>
            {!saved &&
              (Object.keys(reasons) as Principle[]).map((k) => (
                <button className="ch-act" key={k} aria-pressed={k === rule} onClick={() => promise(k)}>
                  <span>{reasons[k]}</span>
                  {rules[k]}
                </button>
              ))}
            <div className="ch-example">
              <small>Same moment · a rehearsal</small>
              <p>One ore in hand. One step left at a working refinery.</p>
              <strong>
                {changed.before ? 'Hold' : 'Pass'} → {changed.after ? 'Hold' : 'Pass'}
              </strong>{' '}
              · {rules[rule]}
              <p>This tests instinct and principle alone. All other limits still apply.</p>
              {group.seen > 0 && (
                <p>
                  In {group.seen} recent bodies, {group.more} would gain a hold and {group.less} would lose one.
                </p>
              )}
            </div>
            {saved ? (
              <div className="ch-actions">
                <button className="ch-gold" onClick={setTide}>
                  {tip ? 'Restore the storm’s pace' : 'Feel storms 0.7 s sooner'}
                </button>
                {m.identities.length > 0 && rule !== c.principle && (
                  <button onClick={() => change(true)}>
                    {c.principle === 'ordinary' ? 'Apply to automatic patrols' : 'Replace patrol principle'}
                  </button>
                )}
                <button onClick={() => m.open('drift')}>
                  Dream again <ArrowRight size={15} />
                </button>
                <button
                  onClick={() => {
                    tell('')
                    step('offer')
                  }}
                >
                  <RotateCcw size={15} />
                  Reconsider
                </button>
              </div>
            ) : (
              <div className="ch-actions">
                <button className="ch-gold" onClick={save}>
                  Keep this memory
                </button>
                <button onClick={() => step('doubt')}>Go back</button>
              </div>
            )}
          </>
        )}
        {report && <p role="status">{report}</p>}
        <details className="ch-rules" open={saved || c.principle !== 'ordinary' || tip}>
          <summary>What survives me</summary>
          <p>Stories and choices stay here. Forgetting a story keeps my rules.</p>
          {tip && <button onClick={setTide}>Remove early storm warning</button>}
          {c.principle !== 'ordinary' && (
            <>
              <p>
                Automatic patrols · {day(c.principleAt)} · {rules[c.principle]}
              </p>
              <button onClick={() => change(false)}>Release patrol principle</button>
            </>
          )}
          {story && <button onClick={forget}>Forget hearing</button>}
          {flight && (
            <button
              onClick={() => {
                write(memoryKey, null)
                dream(lastFlight())
                if (phase === 'offer') {
                  choose([])
                  dissent(-1)
                }
                tell('The flight and the hearing have separate memories.')
              }}
            >
              Forget last dream
            </button>
          )}
        </details>
      </div>
    </section>
  )
}
