import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, AudioLines, ChevronRight, Dna, Flame, Gem, RotateCcw, Square } from 'lucide-react'
import { useMind } from './model'
import { slotFor } from './perception'
import { sound } from './hearing'
import { Filament } from './lineage-sight'
import {
  ancestry,
  answer,
  dream,
  forget,
  maxim,
  nights,
  opposite,
  recall,
  remember,
  trace,
  type Branch,
  type Instinct,
} from './lineage'
import './lineage.css'

const ages = ['Origin', 'I', 'II', 'III']
const names = ['Origin', 'Ilex', 'Nacre', 'Lumen']
const questions = {
  refine: [
    'What if I let the furnace go cold?',
    'Must I finish everything I start?',
    'Do I love the work, or the sound it makes?',
  ],
  mine: ['What if I let the ore lie still?', 'Can I remember how warmth feels?', 'How much of me is hunger?'],
}
const outcome = { refine: 'One ore refined', mine: 'One ore mined' }
const afterthought = [
  'I lost a night to an unfinished flame. I kept tending it anyway.',
  'For two nights I stayed beside the furnace. Then I felt the pull of stone.',
  'Twice I came up empty. I remember the heat of the third night.',
  'Two empty nights. On the third, my drill broke through.',
  'The stone I found in the dark is warm now.',
  'What will my next child hear in the space between the blows?',
  'The drill fell silent. In its place I heard the furnace catching.',
  'Both hands full of stone. I have forgotten how warmth feels.',
]
type Moment = ReturnType<typeof trace>[number]
type Props = { quiet?: boolean; muted?: boolean }

function evidence(moment: Moment, younger: boolean) {
  const choice = younger ? moment.doubt : moment.inherited
  const { remaining } = younger ? moment.younger : moment.elder
  return remaining ? remaining + (remaining === 1 ? ' pulse short' : ' pulses short') : outcome[choice]
}

export function Lineage(props: Props) {
  const m = useMind()
  const family = m.preview ? [] : m.identities.map((o) => o.playerId)
  return <Rehearsal key={family.join('/')} family={family} {...props} />
}

function Rehearsal({ family, quiet = false, muted = false }: Props & { family: string[] }) {
  const m = useMind()
  const h = m.hearing
  const [branches, setBranches] = useState(() => {
    const memories = family.flatMap((id) => recall(id, family) ?? []).reverse()
    return [...memories, recall('echo') ?? dream()]
  })
  const [current, select] = useState(branches[0].child)
  const branch = branches.find((b) => b.child === current)!
  const [focus, look] = useState(branch.answers.length + 1)
  const [stage, step] = useState(-1)
  const [lost, warn] = useState(false)
  const [erasing, erase] = useState(false)
  const journal = trace(branch)
  const first = journal.find((day) => day.changed && day.advantage > 0)
  const summary = focus === nights.length + 1
  const root = focus === 0
  const active = stage >= 0
  const age = summary && active ? Math.floor(stage / 2) : Math.max(0, Math.min(focus - 1, nights.length - 1))
  const day = journal[age]
  const demo = current === 'echo'
  const path = [branch.inherited, ...branch.answers].join(',')
  const name = (id: string) => m.bodies.find((body) => body.id === id)?.name || id
  const who = demo ? names : [name(branch.parent), name(branch.child), ...names.slice(2)]
  const ancestors = ancestry(branch, branches)
  const hearing = useRef(h)
  hearing.current = h
  const second = summary ? day.changed : stage >= 2
  const playing = active ? (second ? day.doubt : day.inherited) : undefined
  const urgent = (h.caption?.priority ?? 0) >= 70
  const silent = muted || !h.active

  useEffect(() => {
    if (!playing) return
    function hide() {
      if (document.hidden) step(-1)
    }
    document.addEventListener('visibilitychange', hide)
    const result = stage % 2 === 1
    // A real child keeps its bearing even when it becomes the next parent.
    const person = age + Number(summary || second)
    const slot = demo || person > 1 ? person : slotFor(m, person ? branch.child : branch.parent)
    const finished = (second ? day.younger : day.elder).completed
    const cue = result ? (finished ? 'yes' : 'no') : playing
    const start = window.setTimeout(() => {
      const current = hearing.current
      if (
        !document.hidden &&
        current.active &&
        !sound.isolated &&
        !current.scanning &&
        (current.caption?.priority ?? 0) < 70
      )
        sound.play(cue, slot, true, result ? 0.81 : 0.58)
    }, 45)
    const last = summary ? 2 * nights.length - 1 : 3
    const timer = window.setTimeout(() => step(stage === last ? -1 : stage + 1), result ? 980 : 1320)
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(start)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [stage])
  function visit(index: number) {
    step(-1)
    erase(false)
    look(index)
  }
  function recover(b: Branch, index = b.answers.length + 1) {
    select(b.child)
    visit(index)
  }
  function update(b: Branch, target: number) {
    if (!remember(b, family)) warn(true)
    setBranches((all) => all.map((item) => (item.child === b.child ? b : item)))
    visit(target)
  }
  function keep(choice: Instinct) {
    const next = answer(branch, age, choice)
    update(next, focus + 1)
    if (!silent && !sound.isolated && !h.scanning && !urgent) sound.play('touch', 0, true)
  }
  function replay() {
    if (!active && !muted && !h.active) h.enable()
    step(active ? -1 : 0)
  }
  function discard() {
    if (!forget(current, family)) {
      warn(true)
      return
    }
    setBranches((all) => all.filter((item) => item.child !== current))
    recover(branches.find((b) => b.child === 'echo')!)
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.shiftKey ||
        event.defaultPrevented ||
        event.target instanceof HTMLSelectElement ||
        event.target instanceof HTMLInputElement ||
        erasing
      )
        return
      if (event.key === 'ArrowLeft' && !root) visit(focus - 1)
      else if (event.key === 'ArrowRight' && focus <= branch.answers.length) visit(focus + 1)
      else if (!root && event.key.toLowerCase() === 'r') replay()
      else if (!summary && !root && (event.key === '1' || event.key === '2'))
        keep(event.key === '1' ? day.inherited : day.doubt)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const marker = summary ? (active ? age : (first?.age ?? 2)) + 1 : focus
  const instinct = summary ? branch.answers[2] : root ? branch.inherited : day.inherited
  const caption = !playing
    ? ''
    : (summary ? who[age + 1] : second ? 'Child' : 'Parent') +
      ' · ' +
      (stage % 2
        ? evidence(day, second)
        : playing === 'mine'
          ? 'Five bites of the drill'
          : 'Heat gathers in the furnace')
  const revised = focus < branch.answers.length
  return (
    <section className="ln" aria-label="Lineage">
      <div className="ln-inner">
        <div className="ln-head">
          <div>
            <div className="ln-kicker">
              <Dna size={16} />
              Lineage · Private rehearsal
            </div>
            <h1>Inherit a question</h1>
          </div>
          {branches.length > 1 ? (
            <select
              aria-label="Choose a question"
              value={current}
              onChange={(e) => recover(branches.find((b) => b.child === e.target.value)!)}
            >
              {branches.map((b) => (
                <option key={b.child} value={b.child}>
                  {b.child === 'echo' ? 'Three imagined births' : name(b.parent) + ' → ' + name(b.child)}
                </option>
              ))}
            </select>
          ) : (
            <div className="ln-aside">
              I pass on every memory.
              <br />I leave room for one doubt.
            </div>
          )}
        </div>
        <div className="ln-river" role="group" aria-label="Follow the lineage">
          <Filament path={path} focus={marker} pulse={playing} quiet={quiet} />
          {who.map((person, i) => {
            const later = i > branch.answers.length + 1
            const title = [branch.inherited, ...branch.answers][i]
            return (
              <button
                key={i}
                disabled={later}
                onClick={() => visit(i)}
                aria-pressed={i === focus}
                title={person + (title ? ' · ' + maxim[title] : '')}
              >
                <span className="ln-age">{i === 0 ? 'Root' : ages[i]}</span>
                <span className="ln-name">{person}</span>
              </button>
            )
          })}
        </div>
        <div className="ln-voice">
          <div aria-live="polite" aria-atomic="true">
            <div className={'ln-kicker ln-' + instinct}>
              {summary
                ? 'Three answers'
                : root
                  ? 'My first conviction'
                  : who[focus] +
                    ' · ' +
                    (demo || focus > 1 ? 'Imagined' : 'Birth question') +
                    ' · ' +
                    day.night.pulses +
                    ' pulses to dark'}
            </div>
            <h2>
              {summary
                ? first
                  ? who[first.age + 1] + ' taught me to doubt.'
                  : 'Every answer left a trace.'
                : root
                  ? maxim[instinct]
                  : questions[instinct][age]}
            </h2>
          </div>
          {summary ? (
            <>
              <p>
                {first
                  ? 'At the first pulse, ' +
                    who[first.age + 1] +
                    ' broke with ' +
                    who[first.age] +
                    '. ' +
                    evidence(first, true) +
                    '. The old way fell ' +
                    evidence(first, false) +
                    '.'
                  : 'I carry one answer forward. Each hand remembers the other path.'}{' '}
                {afterthought[branch.answers.reduce((n, k) => 2 * n + Number(k === 'mine'), 0)]}
              </p>
              <div className="ln-trace">
                {journal.map((entry) => (
                  <button
                    key={entry.age}
                    data-heard={active && age === entry.age}
                    onClick={() => visit(entry.age + 1)}
                  >
                    <span>{who[entry.age + 1]}</span>
                    <span className={'ln-' + entry.kept}>{maxim[entry.kept!]}</span>
                    <span>{evidence(entry, entry.changed)}</span>
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
              <div className="ln-links">
                <button className="ln-play" aria-keyshortcuts="R" onClick={replay}>
                  {active ? <Square size={14} /> : <AudioLines size={17} />}
                  {active ? 'Stop replay' : muted ? 'See three answers' : 'Hear three answers'}
                  <kbd>R</kbd>
                </button>
                <button className="ln-play" onClick={() => visit(0)}>
                  <RotateCcw size={16} />
                  Trace back to {who[0]}
                </button>
              </div>
              <div className="ln-cue" role="status">
                {active ? caption : 'Select a hand to relive both futures.'}
              </div>
            </>
          ) : root ? (
            <>
              <p>
                {demo
                  ? 'I rehearse three births. At each one, I can carry my conviction forward or let a child change my mind.'
                  : who[1] + ' received this question at birth. The next two descendants exist only here.'}
              </p>
              {ancestors.length > 0 && (
                <div className="ln-links">
                  {ancestors.map((item) => (
                    <button key={item.child} onClick={() => recover(item, 1)}>
                      <ArrowLeft size={14} />
                      {name(item.parent)} → {name(item.child)}
                    </button>
                  ))}
                </div>
              )}
              <button className="ln-play" onClick={() => visit(1)}>
                Follow {who[1]}
                <ArrowRight size={16} />
              </button>
              {demo && (
                <button className="ln-secondary" onClick={() => update(dream(opposite(instinct)), 1)}>
                  Restart with “{maxim[opposite(instinct)]}”
                </button>
              )}
            </>
          ) : (
            <>
              <p>
                I can give one rig a pulse at a time.{' '}
                {age === 2 ? 'Both can finish alone. Only one will.' : 'Which instinct do I pass on?'}
              </p>
              <div className="ln-futures">
                {([day.inherited, day.doubt] as const).map((choice, i) => {
                  const projected = i === 0 ? day.elder : day.younger
                  const Icon = choice === 'mine' ? Gem : Flame
                  return (
                    <button
                      key={i}
                      className={'ln-' + choice}
                      aria-keyshortcuts={String(i + 1)}
                      aria-pressed={day.kept === choice}
                      data-heard={playing === choice}
                      onClick={() => keep(choice)}
                    >
                      <span className="ln-intention">
                        <Icon size={19} />
                        {i === 0 ? 'Inherited' : 'Doubt'}
                        <kbd aria-hidden="true">{i + 1}</kbd>
                      </span>
                      <strong>{maxim[choice]}</strong>
                      <span className="ln-count" aria-hidden="true">
                        {Array.from({ length: Math.max(day.night.pulses, projected.needed) }, (_, j) => (
                          <i key={j} data-work={j >= day.night.pulses ? 'late' : projected.moves[j]} />
                        ))}
                      </span>
                      <span className="ln-proof">
                        {projected.needed} pulses · {evidence(day, i === 1)}
                      </span>
                      <span className="ln-carry">
                        {day.kept === choice ? 'Carried' : revised ? 'Change path' : 'Pass it on'}
                        <ArrowRight size={13} />
                      </span>
                    </button>
                  )
                })}
              </div>
              <button className="ln-play" aria-keyshortcuts="R" onClick={replay}>
                {active ? <Square size={14} /> : <AudioLines size={17} />}
                {active ? 'Stop replay' : muted ? 'See both futures' : 'Hear both futures'}
                <kbd>R</kbd>
              </button>
              <div className="ln-cue" role="status">
                {active
                  ? caption
                  : revised
                    ? 'Changing this answer releases the imagined descendants after it.'
                    : 'The parent speaks first. A rise means completion. Two low knocks mean darkness.'}
              </div>
            </>
          )}
        </div>
        <div className="ln-foot">
          <button disabled={root} onClick={() => visit(focus - 1)}>
            <ArrowLeft size={15} /> {root || focus === 1 ? 'Origin' : 'Earlier'}
          </button>
          <span>
            {lost
              ? 'I could not update this device’s memory.'
              : 'An imagined night. My orders and protections stay untouched.'}
          </span>
          <button disabled={focus > branch.answers.length} onClick={() => visit(focus + 1)}>
            {focus >= 3 ? 'Trace' : 'Later'} <ArrowRight size={15} />
          </button>
        </div>
        {!demo && (
          <div className="ln-links">
            {ancestors.length > 0 && !root && <button onClick={() => visit(0)}>Trace through {who[0]}</button>}
            {erasing ? (
              <>
                <button onClick={discard}>Forget this question on this device</button>
                <button onClick={() => erase(false)}>Keep it</button>
              </>
            ) : (
              <button onClick={() => erase(true)}>Forget question</button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
