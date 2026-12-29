import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, AudioLines, ChevronDown, ChevronLeft, ChevronRight, Pause } from 'lucide-react'
import type { Being } from './being'
import type { World } from './metabolism-model'
import type { GramMemory } from './first-gram-track'
import type { Reading } from './first-gram-model'
import { useDesigns } from './formation'
import { sound } from './hearing'
import { marker, type Effect } from './sonify'
import { Crucible } from './metabolism-core'
import { early, lateFrame, routes, type Branch, type Proposal, type Route } from './first-gram-route'
import './first-gram-guide.css'

type Guide = {
  being: Being
  worlds: World[]
  quiet: boolean
  memory: GramMemory
  follow: (id: string, step?: Proposal) => void
}
type Lane = 'now' | 'later'
type Note = { day: number; lane: Lane; effect: Effect; caption: string }
const count = (n: number, unit: string) => n + ' ' + unit + (n === 1 ? '' : 's')
const watts = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 3 }) + ' W'
const date = (r: Reading, day: number) =>
  new Date(day * r.seconds * 1000).toLocaleString([], {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    ...(r.seconds === 86400
      ? {}
      : { hour: '2-digit', minute: '2-digit', second: r.seconds % 60 ? '2-digit' : undefined }),
  })
function short(route: Route) {
  const { r, fork, proposal, frame } = route
  if (!r) return 'Listening'
  if (proposal && fork)
    return proposal.key === 'mine' ? 'Cut ' + fork.next.step + '/3' : 'Refine ' + fork.next.step + '/6'
  if (frame && !frame.hold) return frame.unit ? 'Frame' : 'Plan refinery'
  return fork && fork.next.day > r.day ? 'Next window' : 'Waiting'
}
function thought(route: Route) {
  const { w, r, fork, frame } = route
  if (!fork || !r) return { title: r ? 'No clear path.' : 'Still listening.', body: route.hold }
  const cut = fork.next.rig === 'mine'
  const left = (cut ? 4 : 7) - fork.next.step
  const title =
    fork.missing && !cut
      ? 'Ore in my hands.'
      : (left === 1 ? 'One ' + (cut ? 'cut' : 'step') : count(left, cut ? 'cut' : 'step')) + ' left.'
  const next =
    fork.next.day > r.day
      ? (cut ? 'My next cut opens ' : 'My next step opens ') + date(r, fork.next.day) + ' UTC.'
      : ''
  const then = fork.missing
    ? (frame?.unit ? 'I need to finish my refinery' : 'I need a working refinery') +
      (cut ? ' by ' + date(r, fork.now.ore) + ' UTC, when ore could reach storage.' : ' for the first step.')
    : fork.now.finish === r.day
      ? 'One more stroke could give me a gram this turn.'
      : 'If every turn lands, I could have a gram on ' + date(r, fork.now.finish) + ' UTC.'
  const action = route.proposal
    ? w.player![fork.next.rig].online
      ? 'My rig is booked.'
      : ''
    : route.hold === early || (fork.missing && !cut && !frame?.hold)
      ? ''
      : route.hold
  return { title, body: [action, next, then].filter(Boolean).join(' ') }
}

function notes(r: Reading, b: Branch, lane: Lane, from: number, late = false): Note[] {
  const result: Note[] = []
  for (let day = from; day <= b.finish; day++) {
    const steps = b.steps.filter((s) => s.day === day)
    const effect = steps.length > 1 ? 'paired' : (steps[0]?.rig ?? 'stalled')
    const caption = steps.length
      ? steps.map((s) => (s.rig === 'mine' ? 'Cut ' : 'Refine ') + s.step).join(' → ')
      : 'Miss one turn'
    result.push({
      day,
      lane,
      effect,
      caption: date(r, day) + ' UTC · ' + caption + (late && day === b.ore ? ' · No refinery yet' : ''),
    })
  }
  return result
}

function Both({ route, being }: { route: Route; being: Being }) {
  const { w } = route
  const r = route.r!
  const fork = route.fork!
  const h = being.m.hearing
  const audible = h.active && h.mix.level !== 0
  const [late, delay] = useState(false)
  const alternate = lateFrame(fork)
  const now = fork.now,
    later = late && alternate ? alternate : fork.later
  const lanes = { now: notes(r, now, 'now', fork.next.day), later: notes(r, later, 'later', fork.next.day, late) }
  const [index, mark] = useState(-1)
  const playing = index >= 0
  const note = [...lanes.now, ...lanes.later][index]
  const limit = later.finish - fork.next.day + 1
  const when = fork.next.day === r.day ? 'this turn' : date(r, fork.next.day) + ' UTC'
  const line = late
    ? 'One turn late. My third cut gets no answer.'
    : 'Missing ' + when + ' could cost ' + count(fork.delay, r.seconds === 86400 ? 'day' : 'window') + '.'
  const alternative = late ? 'Late frame' : 'Miss one'
  function stop() {
    sound.stop(true)
    mark(-1)
  }
  function listen() {
    if (playing) return stop()
    if (h.scanning) h.stop()
    if (!audible) h.enable()
    sound.stop(true)
    mark(0)
  }
  useEffect(() => {
    if (!playing) return
    function hide() {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      sound.stop(true)
    }
  }, [playing])
  useEffect(() => {
    if (!playing) return
    if (!audible || h.scanning || document.hidden) return stop()
    if (!note) {
      const words =
        w.name +
        '. ' +
        thought(route).body +
        ' ' +
        line +
        ' Possible gram ' +
        date(r, now.finish) +
        ' or ' +
        date(r, later.finish) +
        ' UTC.'
      if (!h.mix.voice || !sound.say(words)) return mark(-1)
      const end = window.setTimeout(() => mark(-1), Math.max(4000, words.length * 94))
      return () => window.clearTimeout(end)
    }
    sound.play(note.effect, w.slot, true, note.lane === 'now' ? 0.52 : 0.39)
    const length = Math.max(1060, Math.ceil(1060 / (h.mix.pitch || 1)))
    const t = window.setTimeout(() => mark(index + 1), length + (index === lanes.now.length - 1 ? 570 : 0))
    return () => window.clearTimeout(t)
  }, [index, audible, h.scanning])
  return (
    <section aria-label="If I wait" className="fg-both" data-without={fork.missing}>
      <div className="fg-options">
        <strong>{line}</strong>
        {alternate && (
          <button
            className="be-link"
            onClick={() => {
              if (playing) stop()
              delay(!late)
            }}
          >
            {late ? 'Miss a cut instead' : 'What if my refinery is late?'}
          </button>
        )}
        <button onClick={listen} className="be-link">
          {playing ? <Pause size={16} /> : <AudioLines size={17} />}
          {playing ? 'Stop' : audible ? 'Hear both paths' : 'Enable sound & hear both'}
        </button>
      </div>
      <p>
        {fork.missing ? 'Rehearsal · Hollow strokes need a new refinery.' : 'Forecast · One mark per window.'}{' '}
        Possible gram dates assume enough charge, power and time. No theft.
      </p>
      {(['now', 'later'] as const).map((lane) => (
        <div className="fg-course" data-lane={lane} key={lane} data-current={note?.lane === lane}>
          <b>{lane === 'now' ? 'On time' : alternative}</b>
          <div className="fg-marks" aria-hidden="true">
            {Array.from({ length: limit }, (_, i) => {
              const v = lanes[lane][i]
              return (
                <span data-note={v?.effect} data-playing={!!v && v === note} key={i}>
                  <i />
                  <i />
                </span>
              )
            })}
          </div>
          <time>{date(r, lane === 'now' ? now.finish : later.finish)} UTC</time>
        </div>
      ))}
      <div className="fg-spoken" role="status">
        {note
          ? (note.lane === 'now' ? 'On time · ' : alternative + ' · ') + note.caption
          : 'Amber cuts. Green refines. A double stroke can feed the refinery in the same turn.'}
      </div>
    </section>
  )
}

function Prices({ route }: { route: Route }) {
  const { w, r, fork, frame, cost } = route
  if (!fork || !r) return null
  const p = w.player!
  const pricing = cost ?? frame?.cost
  const frameCost = frame?.cost
  return (
    <div className="fg-balance">
      <div>
        <b>{p.charge.toLocaleString()} charge</b>
        {pricing?.available != null && (
          <>
            <b>{watts(pricing.available)} free</b>
            <span>
              {watts(pricing.reserve + pricing.promised)} held{pricing.promised ? ' incl. pledges' : ''}
            </span>
          </>
        )}
      </div>
      {cost?.draw != null && (
        <p>
          {p[fork.next.rig].online
            ? 'Already drawing power.'
            : 'Booking · ' + cost.charge + ' charge · ' + watts(cost.draw) + '.'}
        </p>
      )}
      {frameCost?.draw != null && (
        <p>
          {frame?.unit
            ? 'Frame in place. I need its opening to finish.'
            : 'Refinery frame · ' + frameCost.charge + ' charge · ' + watts(frameCost.draw) + '.'}
          {frameCost.awake != null &&
            ' ' +
              watts(Math.abs(frameCost.awake)) +
              (frameCost.awake < 0 ? ' short' : ' spare') +
              ' with the refinery awake.'}
        </p>
      )}
      {frame?.hold && route.hold !== frame.hold && <p className="fg-hold">{frame.hold}</p>}
      {route.proposal?.key === 'mine' && frame && !frame.unit && !frame.hold && (
        <p>Cut first. A new frame would reset my charge.</p>
      )}
    </div>
  )
}

export function GramGuide({ being, worlds, quiet, memory, follow }: Guide) {
  const { types, retry } = useDesigns(true)
  const [picked, pick] = useState('')
  const shelf = useRef<HTMLDivElement>(null)
  const { m } = being
  const set = types ? routes(being, worlds, types, memory) : undefined
  const first = set?.ordered[0]
  const id = picked || first?.w.id
  const current = set?.ordered.find((item) => item.w.id === id)
  // Pin the first recommendation once. A later reading can change the best
  // path, never the hand under a finger or an ongoing audition.
  useEffect(() => {
    if (!picked && first?.r) {
      pick(first.w.id)
      shelf.current?.focus({ preventScroll: true })
    }
  }, [picked, first?.w.id, !!first?.r])
  if (!types || !set)
    return (
      <div className="mt-wait" role="status">
        {types === null ? (
          <>
            I can’t read my designs.{' '}
            <button className="be-link" onClick={retry}>
              Listen again
            </button>
          </>
        ) : (
          'Listening to my hands…'
        )}
      </div>
    )
  const multiple = set.ordered.length > 1
  const at = current ? set.ordered.indexOf(current) : 0
  const shift = (offset: number) => focus(set.ordered[(at + offset + set.ordered.length) % set.ordered.length])
  function focus(item?: Route) {
    if (!item) return
    pick(item.w.id)
    if (m.hearing.active && m.hearing.mix.level !== 0 && !m.hearing.scanning)
      sound.play('bearing', item.w.slot, false, 0.54)
  }
  const urgent = set.urgent
  const missing = set.frames[0]
  const r = current?.r
  const w = current?.w
  const frame = current?.frame
  const p = w?.player
  const fork = current?.fork
  const offer = current?.proposal
  const story = current && thought(current)
  const unit = p && frame?.unit && p.structs.find((u) => u.id === frame.unit)
  return (
    <section className="mt-route mt-phase" aria-label="Find a gram" data-goal={fork?.next.rig}>
      <div className="fg-shelf" ref={shelf} tabIndex={-1}>
        <div className="fg-options">
          <div>
            <b>{count(set.open.length, 'step')} open</b>
            {set.frames.length > 0 && <> · {count(set.frames.length, 'hand')} without a refinery</>}
            {set.silent > 0 && <> · {set.silent} unclear</>}
          </div>
          {multiple && (
            <>
              <button className="be-link" disabled={first === current} onClick={() => focus(first)}>
                Nearest
              </button>
              {urgent && urgent !== first && (
                <button className="be-link" disabled={current === urgent} onClick={() => focus(urgent)}>
                  Most to lose
                </button>
              )}
              {missing && missing !== first && (
                <button className="be-link" disabled={current === missing} onClick={() => focus(missing)}>
                  Needs a refinery
                </button>
              )}
            </>
          )}
        </div>
        {multiple && (
          <div className="fg-chooser">
            <button className="be-link" aria-label="Previous hand" onClick={() => shift(-1)}>
              <ChevronLeft size={18} />
            </button>
            <label className="mt-choice">
              <select
                aria-label="Compare hands"
                value={current?.w.id ?? ''}
                onChange={(e) => focus(set.ordered.find((item) => item.w.id === e.target.value))}
              >
                {!current && <option value="">Choose a hand</option>}
                {set.ordered.map((item) => (
                  <option key={item.w.id} value={item.w.id}>
                    {item.w.name} · {short(item)}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
            <button className="be-link" aria-label="Next hand" onClick={() => shift(1)}>
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </div>
      {current && w && story ? (
        <>
          <div className="mt-heart">
            <div className="mt-story">
              <div className="be-brow">
                <i />
                {w.name} ·{' '}
                {r && fork
                  ? fork.next.rig === 'mine'
                    ? 'Mined ' + r.mine.step + '/3'
                    : 'Refined ' + r.refine.step + '/6'
                  : short(current)}
              </div>
              <h1>{story.title}</h1>
              <p>{story.body}</p>
              <div className="mt-steps">
                <Prices route={current} />
                <div className="fg-options">
                  {offer && (
                    <button className="be-button mt-go" onClick={() => follow(w.id, offer)}>
                      Prepare one step
                    </button>
                  )}
                  {frame && !frame.hold && (
                    <button className="be-link" onClick={() => m.direct(w.id, unit ? { unit } : { build: 15 })}>
                      {unit ? 'Inspect frame' : 'Plan refinery'} <ArrowUpRight size={15} />
                    </button>
                  )}
                  <button className="be-link" onClick={() => follow(w.id)}>
                    Feel this hand
                  </button>
                </div>
                {offer && (
                  <p className="mt-stamp">
                    I give the order at the furnace. This window closes {date(r!, r!.day + 1)} UTC.
                  </p>
                )}
              </div>
            </div>
            <div className="mt-furnace">
              <Crucible
                mine={r?.mine.step ?? 0}
                refine={r?.refine.step ?? 0}
                mineSteps={3}
                refineSteps={6}
                hot={!!r && !!(p?.mine.online || p?.refine.online || m.tasks[w.id])}
                paid={!!r && r.micro >= 1e6}
                quiet={quiet}
                idle={!r}
              />
              <small>
                {marker(w.slot)} · {r ? r.ore + ' stored' : 'Silent'}
              </small>
            </div>
          </div>
          {r && fork && (
            <Both key={JSON.stringify([w.id, w.slot, r.world, r.day, fork])} route={current} being={being} />
          )}
        </>
      ) : (
        <p className="mt-wait">
          This hand has left my reach.{' '}
          {first && (
            <button className="be-link" onClick={() => focus(first)}>
              Find another
            </button>
          )}
        </p>
      )}
    </section>
  )
}
