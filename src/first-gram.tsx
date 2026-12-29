import { useEffect, useState } from 'react'
import { AudioLines, ChevronDown, Diamond, Pause } from 'lucide-react'
import type { Being } from './being'
import type { Rig } from './energy-path'
import type { World } from './metabolism-model'
import { sound } from './hearing'
import {
  expected,
  listen,
  review,
  towardAlpha,
  type Beat,
  type Reading,
  type Review,
  type Window,
} from './first-gram-model'
import { followAlpha, observeGoal, releaseGram, sense, startGram, type GramMemory } from './first-gram-track'
import './first-gram.css'

const plural = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's')
const goalName = (k: Rig) => (k === 'mine' ? 'One stored ore' : 'One gram of Alpha')
const label = (k: Rig) => (k === 'mine' ? 'Mining' : 'Refining')
const amount = (n: number) => (n / 1e6).toLocaleString(undefined, { maximumFractionDigits: 6 })
const when = (r: Reading, day = r.day, dateOnly = false) => {
  const t = new Date(day * r.seconds * 1000)
  return t.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
    year: t.getUTCFullYear() === new Date().getUTCFullYear() ? undefined : 'numeric',
    ...(r.seconds === 86400 || dateOnly
      ? {}
      : { hour: '2-digit', minute: '2-digit', second: r.seconds % 60 ? '2-digit' : undefined }),
  })
}
const time = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC' })
function headline(view: Review, k: Rig, pause: string) {
  const { gained, current, last } = view
  if (gained)
    return {
      title: k === 'mine' ? 'One ore.' : 'One gram.',
      body:
        'I felt the final step on ' +
        when(last, gained.day) +
        ' UTC. ' +
        (k === 'mine' ? 'One less buried, one more in store.' : 'One less in store, one more gram of Alpha.') +
        (pause ? ' ' + pause : ''),
    }
  if (pause) return { title: 'I remember.', body: pause + ' My last reading was ' + when(last) + ' UTC.' }
  const mine = current.path.filter((s) => s.rig === 'mine').length
  const refine = current.path.length - mine
  if (!current.path.length)
    return { title: 'Out of reach.', body: current.need + ' I can’t put a date on this yet.' }
  const title = plural(mine || refine, mine ? 'cut' : 'step') + ' left.'
  const then = mine && refine ? ' Then ' + plural(refine, 'refining step') + '.' : ''
  const end =
    current.earliest === undefined
      ? ' ' + current.need
      : ' Earliest ' + (k === 'mine' ? 'ore' : 'gram') + ' · ' + when(last, current.earliest) + ' UTC.'
  return { title, body: (mine ? 'The next ore is still buried.' : 'My refinery has ore.') + then + end }
}
export function focus(memory: GramMemory, world: World) {
  const { goal, pause } = memory
  if (!goal || memory.id !== world.id) return
  const view = review(goal)
  const { title, body } = headline(view, goal.kind, pause)
  return { view, title, body, kind: goal.kind, pause }
}
type Focus = NonNullable<ReturnType<typeof focus>>
export type NextCut = { key: Rig; hold: string; check: () => boolean }
export function oneStep(being: Being, memory: GramMemory, aim?: Focus): NextCut | undefined {
  if (!aim) return
  const { current, last } = aim.view
  const key = aim.view.gained ? aim.kind : current.next
  const next =
    last[key].last === last.day
      ? 'Already credited. My next turn opens ' + when(last, last.day + 1) + ' UTC.'
      : ''
  return {
    key,
    hold: aim.view.gained
      ? 'I reached this goal. No further step is due.'
      : aim.pause || (!current.path.length ? current.need : next),
    check: () => {
      const latest = observeGoal(being.m)
      if (
        aim.view.gained ||
        latest.pause ||
        latest.session.raw !== memory.session.raw ||
        latest.session.owner !== memory.session.owner
      )
        return false
      const r = sense(being.m, last.id)
      return (
        !!r &&
        r.world === last.world &&
        r.at === last.at &&
        r[key].ready &&
        r[key].unit === last[key].unit &&
        r[key].last !== r.day &&
        (key === 'mine' ? r.buried > Number(r.kept) : r.ore > 0)
      )
    },
  }
}

function compare(view: Review, kind: Rig, pause: string) {
  const { initial, current, origin: first, last, gained } = view
  const then = initial.earliest
  const prefix = then === undefined ? 'I had no date at the start.' : 'I hoped for ' + when(first, then) + ' UTC.'
  const net = kind === 'mine' ? last.ore - first.ore : last.micro - first.micro
  const uncertain =
    !gained && net >= (kind === 'mine' ? 1 : 1e6)
      ? ' The balance grew. I couldn’t match it to a final credit.'
      : ''
  const finish = gained?.day ?? (pause ? undefined : current.earliest)
  if (finish === undefined)
    return prefix + (pause || then === undefined ? '' : ' No date in reach now.') + uncertain
  if (then === undefined) return prefix + uncertain
  const delta = finish - then
  const change =
    delta === 0
      ? gained
        ? 'It arrived on time.'
        : 'Still in reach.'
      : plural(Math.abs(delta), first.seconds === 86400 ? 'day' : 'window') + (delta > 0 ? ' later.' : ' sooner.')
  return prefix + ' ' + change + uncertain
}
const facts = {
  credit: 'credited',
  dated: 'credit dated later',
  held: 'already earned',
  miss: 'ended without credit',
  unknown: 'unknown',
  open: 'no credit seen',
}
function line(row: Window, k: Rig) {
  return (
    label(k) +
    ' ' +
    facts[row[k]] +
    (row.read ? ' · ' + row.read[k].step + '/' + (k === 'mine' ? 3 : 6) : '') +
    (row.broken[k] ? ' · ' + plural(row.broken[k], 'step') + ' lost' : '')
  )
}
function evidence(view: Review, k: Rig) {
  const { rows, gained, mine, refine, gap } = view
  const events: string[] = []
  const add = (n: number, word: string) => {
    if (n) events.push(plural(n, word))
  }
  add(mine, 'mining credit')
  add(refine, 'refining credit')
  if (!events.length) events.push('No new credits seen')
  add(gap, 'unheard window')
  if (view.misses) events.push(plural(view.misses, 'turn') + ' without ' + label(k).toLowerCase() + ' credit')
  if (view.lost) events.push(plural(view.lost, 'step') + ' lost')
  if (!gained && rows.some((row) => row.drop)) events.push('Store fell · cause unknown')
  if (rows.some((row) => row.moved)) events.push('Rigs changed')
  return events.join(' · ')
}

function Diary({ aim, forget }: { aim: Focus; forget: () => void }) {
  const [open, expand] = useState(false)
  const { view, kind } = aim
  const { first, last, rows, before } = view
  return (
    <details className="fg-diary" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>
        My readings <ChevronDown size={14} />
      </summary>
      {open && (
        <>
          <p>
            Saved {when(first, first.day, true)} at {time(first.at)} UTC · {first.buried} buried · {first.ore}{' '}
            stored · {amount(first.micro)} g Alpha. {first.mine.step}/3 mined · {first.refine.step}/6 refined.
          </p>
          {view.carried && (
            <p>
              I chose Alpha on {when(view.origin, view.origin.day, true)} at {time(view.origin.at)} UTC. I kept
              the earlier readings and measured my first hope for a gram from that turn.
            </p>
          )}
          <p>
            Last heard {when(last, last.day, true)} at {time(last.at)} UTC · {last.buried} buried · {last.ore}{' '}
            stored · {amount(last.micro)} g Alpha.
          </p>
          <ol>
            {rows.map((row) => (
              <li key={row.day}>
                <time>{when(first, row.day)} UTC</time>
                <div>
                  {!row.read && (
                    <strong>{row.span === 1 ? 'No reading. ' : plural(row.span, 'unheard window') + '. '}</strong>
                  )}
                  {line(row, 'mine')} · {line(row, 'refine')}
                  {row.pair && <b> · {row.pair === 'mine' ? '+1 ore' : '+1 g Alpha'} matched</b>}
                  {row.visitor && ' · Visitor'}
                  {row.moved && ' · Rigs changed'}
                  {!!row.drop && ' · ' + row.drop + ' fewer in store. Cause unknown.'}
                </div>
              </li>
            ))}
          </ol>
          {before && (
            <p className="fg-proof">
              <b>
                {time(before.at)} → {time(last.at)} UTC · {before.ore} → {last.ore} stored ·{' '}
                {kind === 'mine'
                  ? before.buried + ' → ' + last.buried + ' buried'
                  : amount(before.micro) + ' → ' + amount(last.micro) + ' g Alpha'}
              </b>
              {kind === 'mine'
                ? 'My third cut and one newly stored ore'
                : 'My sixth step, one less stored ore and one new gram'}{' '}
              appeared together, less than 105 seconds apart.
            </p>
          )}
          <p>
            A missing reading leaves a gap. A later dated credit can tell me when a step landed or a turn passed
            without one. I only count new credits after the opening reading.
          </p>
          <p>
            {rows.some((row) => row.drop) ? 'The store fell. That alone can’t prove theft. ' : ''}A matching yield
            needs the final credit and the expected changes in stock together. The forecast assumes enough power,
            no theft and every step in time.
          </p>
          <button className="be-link" onClick={forget}>
            Forget this path
          </button>{' '}
          Any work in progress continues.
        </>
      )}
    </details>
  )
}

type Player = { beats: Beat[]; index: number; sentence: string; original: boolean }
function Replay({ being, w, aim }: { being: Being; w: World; aim: Focus }) {
  const h = being.m.hearing
  const [player, play] = useState<Player>()
  const beats = player?.beats || listen(aim.view, aim.kind, !aim.pause)
  const beat = player?.beats[player.index]
  const { last, origin: first } = aim.view
  const changed =
    first.day !== last.day ||
    !!aim.view.mine ||
    !!aim.view.refine ||
    aim.view.initial.earliest !== aim.view.current.earliest
  function stop() {
    play(undefined)
    sound.stop(true)
  }
  function start(original = false) {
    if (player) return stop()
    if (h.scanning) h.stop()
    h.enable()
    sound.stop(true)
    const hope = aim.view.initial.earliest
    const sentence = original
      ? hope === undefined
        ? 'I couldn’t see a date.'
        : 'I hoped for ' + goalName(aim.kind).toLowerCase() + ' on ' + when(first, hope) + ' UTC.'
      : aim.title + ' ' + aim.body
    play({
      beats: original ? expected(aim.view, true) : beats,
      index: 0,
      sentence: w.name + '. ' + sentence,
      original,
    })
  }
  useEffect(() => {
    if (!player) return
    if (!h.active || h.scanning || document.hidden) {
      stop()
      return
    }
    if (!beat) {
      if (!h.mix.voice || !sound.say(player.sentence)) {
        play(undefined)
        return
      }
      const id = window.setTimeout(() => play(undefined), Math.max(4000, player.sentence.length * 94))
      return () => window.clearTimeout(id)
    }
    sound.play(beat.tone, w.slot, true, beat.future ? 0.44 : 0.7)
    const t = window.setTimeout(
      () => play({ ...player, index: player.index + 1 }),
      Math.max(1060, Math.ceil(1060 / (h.mix.pitch || 1))),
    )
    return () => window.clearTimeout(t)
  }, [player, h.active, h.scanning])
  useEffect(() => {
    if (!player) return
    const hidden = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      sound.stop(true)
    }
  }, [!!player])
  const caption = beat
    ? (player?.original ? 'First hope' : beat.future ? 'Possible' : 'Memory') +
      ' · ' +
      when(last, beat.day) +
      ' · ' +
      beat.caption
    : player
      ? player.sentence
      : aim.view.gained
        ? 'Final credit and stock matched.'
        : beats.some((b) => b.future)
          ? 'Firm clicks are credits. Soft strokes are possible.'
          : 'Only my saved readings.'
  return (
    <div className="fg-replay">
      <div className="fg-strip" aria-hidden="true">
        {beats.map((b, i) => (
          <i key={i} data-sound={b.tone} data-lit={i === player?.index} data-later={b.future} />
        ))}
      </div>
      <div className="fg-hear">
        <button className="be-link" onClick={() => start()}>
          {player ? <Pause size={16} /> : <AudioLines size={17} />}
          {player ? 'Stop' : h.active ? 'Hear path' : 'Enable sound & hear'}
        </button>
        {!player && h.active && changed && (
          <button className="be-link" onClick={() => start(true)}>
            Hear first hope
          </button>
        )}
        <span role="status">{caption}</span>
      </div>
    </div>
  )
}
export function GramElsewhere({
  being,
  memory,
  other,
  choose,
}: {
  being: Being
  memory: GramMemory
  other?: World
  choose: (id: string) => void
}) {
  const [note, report] = useState('')
  if (!memory.goal || !memory.id) return null
  return (
    <div className="fg-line">
      <span>
        First gram · {goalName(memory.goal.kind)}. {note || memory.pause}
      </span>
      {other ? (
        <button className="be-link" onClick={() => choose(other.id)}>
          Return to {other.name}
        </button>
      ) : (
        <button className="be-link" onClick={async () => report(await releaseGram(being.m, memory.session))}>
          Forget this path
        </button>
      )}
    </div>
  )
}
export function FirstGram({
  being,
  memory,
  aim,
  w,
  pin,
}: {
  being: Being
  memory: GramMemory
  aim?: Focus
  w: World
  pin: () => void
}) {
  const [note, report] = useState('')
  const { m } = being
  const { session, problem } = memory
  if (!being.linked || !session.owner || (memory.goal && !aim)) return null
  const reading = !aim && sense(m, w.id)
  const carry = aim?.kind === 'mine' && !aim.pause && sense(m, w.id)
  const remember = async (kind: Rig) => {
    pin()
    if (reading) report(await startGram(m, session, reading, kind))
  }
  const forget = async () => report(await releaseGram(m, session))
  return (
    <section className="first-gram" aria-label="First gram" onFocusCapture={pin} onPointerDownCapture={pin}>
      {!aim ? (
        <div className="fg-line">
          <div>
            <strong>
              <Diamond size={15} /> First gram
            </strong>
            <span>
              {note ||
                problem ||
                (reading
                  ? 'Save ' + w.name + '’s readings here across visits. No work starts.'
                  : 'I need a current reading of this hand’s production and stores.')}
            </span>
          </div>
          {session.raw === null ? (
            <div className="fg-pick">
              <button className="be-link" disabled={!reading} onClick={() => remember('mine')}>
                Remember ore
              </button>
              <button className="be-link" disabled={!reading} onClick={() => remember('refine')}>
                Remember a gram
              </button>
            </div>
          ) : (
            session.raw !== undefined && (
              <button className="be-link" onClick={forget}>
                Clear saved path
              </button>
            )
          )}
        </div>
      ) : (
        <>
          <div className="fg-progress">
            <div>
              <strong>
                <Diamond size={15} /> {goalName(aim.kind)}
              </strong>
              <p>{compare(aim.view, aim.kind, aim.pause)}</p>
              <p>{evidence(aim.view, aim.kind)}</p>
            </div>
            <Replay key={aim.kind} being={being} w={w} aim={aim} />
          </div>
          {carry && session.goal && towardAlpha(session.goal, carry) && (
            <div className="fg-pick">
              <button className="be-link" onClick={async () => report(await followAlpha(m, session, carry))}>
                Keep going to Alpha
              </button>
              <span>Keep my readings and follow the next gram. No work starts.</span>
            </div>
          )}
          <Diary aim={aim} forget={forget} />
          {note && <p role="status">{note}</p>}
        </>
      )}
    </section>
  )
}
