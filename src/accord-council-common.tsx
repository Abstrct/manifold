import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AudioLines, Check, Ear, Square, Wind } from 'lucide-react'
import { useMind } from './model'
import type { Pledge } from './collective'
import { bookKey, type Hearing } from './accord-council-book'
import { CouncilError } from './accord-council-mark'
import type { Access } from './accord-council-actions'
import { compare, invite, pause, result, since, type Echo, type Moment, type Plan } from './accord-council-breath'
import { type Scan } from './accord-council-observe'
import { meet, type Meeting } from './accord-council-watch'
import { echoKey, erase, keepEcho, recall, week } from './accord-council-echo'
import { parts, useChorus, type Sweep } from './accord-council-chorus'
import './accord-council-common.css'

export type Face = { occupied: boolean; names?: string[]; lit?: number[] }
type Session = { plan: Plan; first?: Scan; outcome?: Meeting }
type Props = { a: Access; book?: Hearing; enabled: boolean; pledges: Pledge[]; conduct: (v?: Face) => void }
const localTime = (at: number) => new Date(at).toLocaleTimeString()
const publicOnly = 'Two public moments. Other holds are reports. I cannot know what happened in between.'
const tagline = (cause: Echo['cause']) => (cause === 'home' ? 'fleets at home' : 'hands with 100 W spare')
const label = (c: string, cause: Echo['cause']) =>
  c === '+'
    ? cause === 'home'
      ? 'at home'
      : '100 W spare'
    : c === '-'
      ? cause === 'home'
        ? 'away'
        : 'under 100 W'
      : c === '?'
        ? 'unclear'
        : 'no reading'
const point = (v: string) => (v === '+' ? 'cb-here' : v === '-' ? 'cb-apart' : 'cb-lost')

function Fold({
  first,
  second,
  cause,
  names,
  pulse,
}: {
  first: Moment
  second?: Moment
  cause: Echo['cause']
  names?: string[]
  pulse?: Sweep
}) {
  const ordinal = (i: number) => names?.[i] || 'Seat ' + (i + 1)
  const story = Array.from(first.signs, (s, i) =>
    s === '.'
      ? ''
      : ordinal(i) + ', ' + label(s, cause) + (second ? ' then ' + label(second.signs[i], cause) : '') + '.',
  )
    .filter(Boolean)
    .join(' ')
  const lines = first.signs.length
  const x = (i: number) => 40 + (420 * i) / (lines - 1)
  return (
    <div className="cb-fold">
      <svg viewBox="0 0 500 92" role="img" aria-label={story}>
        <path d="M20 18H480M20 74H480" stroke="currentColor" opacity=".24" strokeDasharray="1 9" />
        {Array.from(first.signs, (s, i) => {
          const t = s === '.' ? '.' : second?.signs[i],
            both = s === '+' && t === '+'
          const here = pulse?.seats.includes(i)
          return (
            <g key={i} transform={'translate(' + x(i) + ' 0)'} className={here ? 'cb-playing' : ''}>
              {s !== '.' &&
                Array.from({ length: both ? 11 : 1 }, (_, k) => {
                  const bend = both ? (k - 5) * 6 : 0
                  return (
                    <path
                      key={k}
                      d={'M0 18 C' + bend + ' 46 ' + -bend + ' 46 0 74'}
                      stroke="currentColor"
                      opacity={both ? 0.31 : 0.36}
                      fill="none"
                      strokeDasharray={both ? undefined : '1 6'}
                    />
                  )
                })}
              {[s, t].map((v, k) => (
                <g key={k} transform={'translate(0 ' + (k ? 74 : 18) + ')'} className={point(v || '.')}>
                  <circle
                    r={v === '.' ? 2 : 12}
                    stroke="currentColor"
                    strokeDasharray={v === '?' || !v ? '3 4' : undefined}
                    opacity={v ? 1 : 0.36}
                    fill="#07131b"
                    strokeWidth={here ? 3 : 1.7}
                  />
                  {v === '+' && <circle r="5" fill="currentColor" />}
                  {v === '-' && <path d="M-5 -5L5 5M-5 5L5 -5" stroke="currentColor" strokeWidth="2.4" />}
                </g>
              ))}
            </g>
          )
        })}
      </svg>
      {!second && (
        <div aria-hidden="true" className="cb-wait">
          <span style={{ width: Math.min(100, Math.max(0, (100 * (Date.now() - first.at)) / pause)) + '%' }} />
        </div>
      )}
      <div>
        <time>{localTime(first.at)}</time>
        <span>{second ? 'Earlier · Later' : 'First reading'}</span>
        {second && <time>{localTime(second.at)}</time>}
      </div>
      {/[?-]/.test(first.signs + (second?.signs || '')) && (
        <small>
          ● {label('+', cause)}　× {label('-', cause)}　◌ unclear
        </small>
      )}
    </div>
  )
}

function sentence(
  first: Moment,
  cause: Echo['cause'],
  n: number,
  second?: Moment,
  where?: Sweep,
  names?: string[],
) {
  if (where?.seats.length === 1) {
    const i = where.seats[0]
    return (
      (names?.[i] || 'Seat ' + (i + 1)) + ' · ' + label((second && where.part ? second : first).signs[i], cause)
    )
  }
  const count = Array.from(first.signs).filter((s) => s === '+').length
  return count + ' of ' + n + ' matched the first reading.'
}

export default function Common({ a, book, enabled, pledges, conduct }: Props) {
  const m = useMind()
  const mine = a.mine,
    now = Date.now()
  const [saved, store] = useState(() => recall(mine))
  const [message, say] = useState('')
  const [session, show] = useState<Session>()
  const [memory, remember] = useState(false)
  const replaying = useRef(memory)
  replaying.current = memory
  const task = useRef<AbortController | undefined>(undefined)
  const { play, stop, pulse, tip } = useChorus(m, enabled)
  const active = !!session && !session.outcome
  const prospect = book && invite(book, mine, pledges, now)
  const first = session?.first,
    finish = session?.outcome,
    echo = finish?.echo
  const source = finish?.names || first?.names
  const names = useMemo(
    () =>
      source?.map((v, i) => (v && source.indexOf(v) !== source.lastIndexOf(v) ? v + ' · seat ' + (i + 1) : v)),
    [source],
  )
  const playing = !!pulse
  const currentEcho = saved && now >= saved.second.at && now - saved.second.at < week ? saved : undefined
  const kept = !!echo && JSON.stringify(echo) === JSON.stringify(currentEcho)
  function silence() {
    stop()
    if (!task.current) return
    task.current.abort()
    task.current = undefined
    show(undefined)
    say('I let this breath go. My own duty keeps its time.')
  }

  useLayoutEffect(() => {
    conduct({ occupied: active || playing, names, lit: memory ? undefined : pulse?.seats })
    return () => conduct()
  }, [active, playing, names, pulse, memory, conduct])
  useLayoutEffect(() => {
    if (!enabled) silence()
  }, [enabled])
  useLayoutEffect(() => {
    const change = (e: StorageEvent) => {
      if (e.key === null || e.key === bookKey(mine)) silence()
      if (e.key === null || e.key === echoKey(mine)) {
        if (replaying.current) stop()
        store(recall(mine))
      }
    }
    const hide = () => {
      if (document.hidden) silence()
    }
    window.addEventListener('storage', change)
    window.addEventListener('manifold-rest', silence)
    window.addEventListener('pagehide', silence)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.removeEventListener('storage', change)
      window.removeEventListener('manifold-rest', silence)
      window.removeEventListener('pagehide', silence)
      document.removeEventListener('visibilitychange', hide)
      silence()
    }
  }, [mine])
  useLayoutEffect(() => {
    if (!currentEcho) {
      if (replaying.current) stop()
      erase(mine, 0)
    }
  }, [mine, currentEcho])

  async function begin() {
    if (!book || !enabled || !prospect?.ready || task.current || document.hidden || !a.current()) return
    stop()
    const ctl = new AbortController(),
      plan = prospect.plan
    task.current = ctl
    const audible =
      m.hearing.active && m.hearing.mix.level > 0 && !m.hearing.mix.still && !m.conductor.shift?.active
    const guard: Access = {
      mine,
      current: () => (!ctl.signal.aborted && !document.querySelector('dialog[open]') ? a.current() : undefined),
    }
    remember(false)
    show({ plan })
    say('')
    try {
      const done = await meet(guard, book, plan, ctl.signal, (first) => {
        if (ctl.signal.aborted || !guard.current()) return
        show({ plan, first })
        if (audible) play([{ cause: plan.cause, signs: first.signs }])
      })
      if (ctl.signal.aborted) return
      if (!guard.current()) throw Error('The Council is gone')
      show({ plan, outcome: done })
      if (audible) play([parts(done.echo)[1]])
    } catch (e) {
      if (ctl.signal.aborted) return
      stop()
      show(undefined)
      say(e instanceof CouncilError ? e.message : 'I could not get two fresh readings. I let this breath go.')
    } finally {
      ctl.abort()
      if (task.current === ctl) task.current = undefined
    }
  }
  function save() {
    if (!echo || !enabled || !a.current()) return
    const ok = keepEcho(mine, echo)
    store(recall(mine))
    say(ok ? '' : 'I could not keep this memory on this device.')
  }
  function replay(e: Echo, past: boolean) {
    if (!enabled || task.current || !a.current()) return
    remember(past)
    play(parts(e), true)
  }
  const pulseOnly = playing && memory
  const showMemory = !active && !!currentEcho && !kept
  const choice = !!book && (book.passed || !!session)
  const remaining = first ? Math.ceil((first.at + pause - now) / 1000) : 0
  const openSound = !m.hearing.mix.still && !m.conductor.shift?.active
  const status = active
    ? !first
      ? 'I reach for the first breath.'
      : remaining > 0
        ? 'I wait for the second.'
        : 'Listening for the return…'
    : echo
      ? result(echo)
      : ''
  const current = echo?.first || first
  const changed = book && session && finish ? since(book, session.plan, names || [], pledges, now) : ''
  if (!choice && !showMemory && !message) return null
  return (
    <section className="cb" aria-label="A common breath">
      {choice && book && (
        <>
          <div className="cb-top">
            <Wind size={17} />
            {echo ? (compare(echo).resolved ? 'We answered together' : 'A gap in the return') : 'A common breath'}
            {first && remaining > 0 && <span aria-hidden="true">{remaining}s</span>}
          </div>
          {status && <strong role="status">{status}</strong>}
          {changed && (
            <small role="status" className="cb-change">
              {changed}
            </small>
          )}
          {current && session && (
            <>
              <Fold
                first={current}
                second={echo?.second}
                names={names}
                cause={session.plan.cause}
                pulse={memory ? undefined : pulse}
              />
              <small>
                {!echo || (!memory && pulse?.seats.length === 1)
                  ? sentence(current, session.plan.cause, session.plan.places.length, echo?.second, pulse, names)
                  : publicOnly}
              </small>
            </>
          )}
          {!current && !active && prospect?.ready && (
            <>
              <p>Can the same {book.quorum} hands answer twice, including mine?</p>
              <small>
                I check for {tagline(book.proposal.cause)} among {prospect.plan.places.length} hands. Two public
                readings, 30 seconds apart. Our marks stay here.{' '}
                {!openSound
                  ? 'I am keeping quiet.'
                  : m.hearing.active && m.hearing.mix.level > 0
                    ? 'Each hand answers from its seat.'
                    : 'Sound is off. Use the sound button to listen.'}
              </small>
            </>
          )}
          {!active && !echo && prospect && !prospect.ready && <small>{prospect.reason}</small>}
          <div className="cc-row">
            {active ? (
              <button onClick={silence}>
                <Square size={14} /> Stop this breath
              </button>
            ) : playing && !memory ? (
              <button onClick={stop}>
                <Square size={14} /> Stop sound
              </button>
            ) : (
              <>
                {prospect?.ready && (
                  <button
                    className={echo ? '' : 'cb-join'}
                    disabled={!enabled || playing}
                    onClick={() => void begin()}
                  >
                    <AudioLines size={16} />
                    {echo ? 'Read the hands again' : 'Hold a common breath'}
                  </button>
                )}
                {echo && (
                  <button disabled={!enabled || playing || !openSound} onClick={() => replay(echo, false)}>
                    <Ear size={14} /> Hear both moments
                  </button>
                )}
              </>
            )}
            {echo && /[+-]/.test(echo.first.signs + echo.second.signs) && !kept && (
              <button onClick={save} disabled={!enabled}>
                {currentEcho ? 'Replace memory' : 'Keep this breath'}
              </button>
            )}
          </div>
          {active && (
            <small>Count seat taps. A rising hum matches, a double knock differs. Taps alone mean unclear.</small>
          )}
          {echo && !kept && /[+-]/.test(echo.first.signs + echo.second.signs) && (
            <small>One local memory for seven days. No names or marks.</small>
          )}
          {kept && (
            <small>
              <Check size={12} /> Kept on this device · up to seven days.
            </small>
          )}
        </>
      )}
      {showMemory && currentEcho && (
        <div className="cb-record">
          <div className="cb-top">
            Memory · {currentEcho.cause === 'home' ? 'Home' : '100 W'} ·{' '}
            {new Date(currentEcho.second.at).toLocaleString()}
          </div>
          <strong>{result(currentEcho)}</strong>
          <Fold
            first={currentEcho.first}
            second={currentEcho.second}
            cause={currentEcho.cause}
            pulse={pulseOnly ? pulse : undefined}
          />
          <small>Two earlier readings from this device. A reported hold could have ended in between.</small>
          <div className="cc-row">
            {pulseOnly ? (
              <button onClick={stop}>
                <Square size={14} /> Stop sound
              </button>
            ) : (
              <button disabled={!enabled || playing || !openSound} onClick={() => replay(currentEcho, true)}>
                <Ear size={14} /> Hear memory
              </button>
            )}
          </div>
        </div>
      )}
      {currentEcho && !active && (
        <button
          className="ac-soft"
          onClick={() => {
            if (!a.current()) return
            if (pulseOnly) stop()
            say(
              erase(mine, currentEcho.made)
                ? kept
                  ? 'I erased the saved copy. These readings fade when I leave.'
                  : ''
                : 'I could not erase this memory.',
            )
            store(recall(mine))
          }}
        >
          Erase memory
        </button>
      )}
      {tip && <small>{tip}</small>}
      {message && <small role="status">{message}</small>}
    </section>
  )
}
