import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { latestParcel } from './accord-inbox'
import { ArrowRight, Copy, Ear, Eye, HeartHandshake, House, Shield, Square } from 'lucide-react'
import { useMind } from './model'
import { sound } from './hearing'
import { RemoteVoice } from './other-sound'
import type { Signal } from './contact'
import type { Lens } from './accord-commons'
import { control, current, playerId, publicGet } from './accord-sensor'
import { recent, readOrbit, sameVisit, type Orbit } from './accord-orbit'
import {
  ask,
  answer,
  continuing,
  expires,
  farewell,
  note,
  present,
  readMark,
  report,
  watchKey,
  type Call,
  type Note,
  type Report,
} from './accord-call'
import { returnHome, withdrawal } from './accord-return'
import { signedMark, visibleMark } from './accord-envelope'
import { GiveMark, Inserted } from './accord-delivery'
import { ReceiveLight } from './accord-light'

type State = 'ready' | 'watching' | 'paused' | 'clear' | 'changed' | 'ended'
type Session = { call: Call; state: State; last?: Orbit; shieldReturned?: boolean }
type Mark = Awaited<ReturnType<typeof ask>>
const reading: Record<Report, string> = {
  ask: 'A request for company',
  closed: 'Shields hold. Ore credit is still blocked.',
  waiting: 'Shields down. The opening is approaching.',
  open: 'The visitor could finish a raid now.',
  unknown: 'There is a visitor. Timing is unclear.',
  clear: 'The whole orbit is clear.',
  changed: 'A different visit has begun.',
  end: 'The shared watch has ended.',
}
const lesson: [string, string, string, Signal][] = [
  [
    'Another mind calls.',
    'A visitor has arrived. Their own fleet is away. If I fly there too I could block their work longer.',
    'Watch from home',
    'visitor',
  ],
  [
    'Their shields return.',
    'Their Command Ship is home and awake. A raid cannot finish now, but ore cannot be credited while a visitor stays.',
    'Check who is still there',
    'answer',
  ],
  [
    'I recognize my own hand.',
    'In this rehearsal one of my fleets is the visitor. I can give back the space I took.',
    'Bring it home in rehearsal',
    'quiet',
  ],
  [
    'The last visitor has gone.',
    'I can tell them the orbit is clear. Only their own hand can check the rig, power and remaining time.',
    'Finish rehearsal',
    'clear',
  ],
]
function fromHere(orbit: Orbit) {
  const shield =
    orbit.cover === 'home'
      ? 'Shields up'
      : orbit.cover === 'away'
        ? 'Fleet away'
        : orbit.cover === 'offline'
          ? 'Flagship offline'
          : 'Flagship absent'
  return (
    <div className="ac-line ac-guards">
      <div>
        <small>Protection</small>
        <b>{shield}</b>
      </div>
      <div>
        <small>{orbit.count === 1 ? '1 visitor' : orbit.count + ' visitors'}</small>
        <b>{orbit.count ? 'Credit blocked' : 'Orbit clear'}</b>
      </div>
    </div>
  )
}
function outcome(o: Orbit) {
  return o.gate === 'waiting'
    ? o.remaining + ' cycles until the earliest opening at that reading.'
    : o.gate === 'closed'
      ? 'Ore stays protected while the Command Ship holds at home.'
      : o.gate === 'open'
        ? 'An opening does not prove a raid occurred.'
        : o.gate === 'clear'
          ? 'Check the rig, power, ore and deadline before resuming work.'
          : 'No reliable opening time. Check the Command Ship first.'
}
function time(c: Call, now: number) {
  const seconds = Math.max(0, Math.ceil((expires(c) - now) / 1000))
  return Math.floor(seconds / 60) + 'm ' + String(seconds % 60).padStart(2, '0') + 's'
}
function useChime() {
  const m = useMind(),
    h = m.hearing
  const hearing = useRef(h)
  hearing.current = h
  const voice = useRef<RemoteVoice | null>(null)
  useEffect(() => {
    const quiet = () => {
      voice.current?.close()
      voice.current = null
    }
    document.addEventListener('visibilitychange', quiet)
    window.addEventListener('manifold-rest', quiet)
    return () => {
      quiet()
      document.removeEventListener('visibilitychange', quiet)
      window.removeEventListener('manifold-rest', quiet)
    }
  }, [h.active])
  return (kind: Signal) => {
    const now = hearing.current
    if (document.hidden || !now.active || !sound.ctx || !sound.outer || (now.caption?.priority ?? 0) >= 70) return
    voice.current ??= new RemoteVoice(sound.ctx, sound.outer)
    voice.current.play(kind, now.mix.width, now.mix.haptics)
  }
}

type Props = Lens & { circle: () => void; promises: () => void; choose: () => void; foreground: boolean }
export default function ReliefWatch(a: Props) {
  const m = useMind(),
    { own, peer } = a,
    now = Date.now()
  const actor = m.identities.find((w) => w.playerId === own)
  const enabled = !!(
    a.linked &&
    !m.preview &&
    actor &&
    control(actor) &&
    playerId(peer) &&
    peer !== own &&
    !a.local.includes(peer) &&
    !a.muted.includes(peer)
  )
  const available = enabled && a.pair?.near.id === own && a.pair.far.id === peer && current(a.pair, now)
  const visitor = available && a.pair?.near.visitor === true
  const [watch, set] = useState<Session>()
  const [out, offer] = useState<Mark>()
  const [incoming, input] = useState('')
  const [trust, heard] = useState<Note>()
  const [feedback, say] = useState('')
  const [busy, wait] = useState(false)
  const [moving, sent] = useState(false)
  const [lessonStep, practice] = useState(-1)
  const fromFriend = a.delivery?.text ?? incoming
  useEffect(() => {
    if (a.delivery) {
      practice(-1)
      input('')
      say('')
    }
  }, [a.delivery])
  const chime = useChime()
  const line = lesson[lessonStep]
  const call = watch?.call
  const hosting = call?.host === own
  const ended = watch?.state === 'ended' || (!!call && !present(call, now))
  const currentWatch = a.foreground && !!call && !ended && watch?.state === 'watching'
  const last = watch?.last
  const fresh = !!last && recent(last, now)
  const evidence = last && fresh && watch?.state !== 'paused' && !ended ? last : undefined
  const alive = useRef(true)
  const turn = useRef<AbortController | null>(null)
  const sight = useRef<AbortController | null>(null)
  const samples = useRef(0)
  const state = useRef({ watch, m, enabled, foreground: a.foreground })
  state.current = { watch, m, enabled, foreground: a.foreground }

  function stop(why: string, closed = false) {
    turn.current?.abort()
    turn.current = null
    sight.current?.abort()
    wait(false)
    set((w) => (w ? { ...w, state: closed ? 'ended' : w.state === 'watching' ? 'paused' : w.state } : w))
    say(why)
    if (closed) offer(undefined)
  }
  useLayoutEffect(() => {
    if (!a.foreground && (turn.current || state.current.watch?.state === 'watching'))
      stop('I paused for the introduction. A return already sent can still arrive.')
    return () => {
      turn.current?.abort()
      sight.current?.abort()
    }
  }, [a.foreground])
  useEffect(() => {
    alive.current = true
    const rest = () => stop('I stopped sensing. A return already sent can still arrive.')
    const visibility = () => {
      if (document.hidden) rest()
    }
    const storage = (e: StorageEvent) => {
      const session = state.current.watch
      if (session && (e.key === null || e.key === watchKey) && !continuing(session.call, Date.now()))
        stop('This watch ended elsewhere.', true)
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('manifold-rest', rest)
    window.addEventListener('storage', storage)
    return () => {
      alive.current = false
      turn.current?.abort()
      sight.current?.abort()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('manifold-rest', rest)
      window.removeEventListener('storage', storage)
    }
  }, [])
  useEffect(() => {
    if (!call || watch?.state === 'ended') return
    if (!enabled || !present(call, now)) stop('The watch ended. It cannot repeat.', true)
  }, [call, ended, enabled, watch?.state])
  useEffect(() => {
    if (!currentWatch || !call || !enabled) return
    const halt = new AbortController()
    sight.current = halt
    const remaining = expires(call) - Date.now()
    if (remaining <= 0) {
      stop('This watch has ended.', true)
      return
    }
    const end = window.setTimeout(() => stop('Five minutes have passed. The watch has ended.', true), remaining)
    const timer = window.setTimeout(
      async () => {
        if (document.hidden || halt.signal.aborted || !state.current.foreground || latestParcel()) return
        if (!continuing(call, Date.now()) || ++samples.current > 30)
          return stop('I reached the end of this watch.', true)
        try {
          const next = await readOrbit(call.host, call.world, halt.signal, publicGet)
          if (
            halt.signal.aborted ||
            document.hidden ||
            !alive.current ||
            !state.current.foreground ||
            latestParcel()
          )
            return
          if (!continuing(call, Date.now()) || next.height < call.height || (last && next.height < last.height))
            throw Error()
          const changed = !sameVisit(call, next)
          const closed = next.cover === 'home' && last && last.cover !== 'home'
          if (changed) turn.current?.abort()
          if (!last || changed || next.gate !== last.gate || closed)
            chime(!next.front ? 'clear' : changed ? 'uncertain' : next.gate === 'closed' ? 'answer' : 'visitor')
          set({
            call,
            last: next,
            state: changed ? (next.front ? 'changed' : 'clear') : 'watching',
            shieldReturned: !!closed || watch?.shieldReturned,
          })
        } catch {
          if (!halt.signal.aborted) {
            stop('I lost the orbit. Resume only after a fresh reading.')
            chime('uncertain')
          }
        }
      },
      last ? 10000 : 0,
    )
    return () => {
      halt.abort()
      window.clearTimeout(end)
      window.clearTimeout(timer)
    }
  }, [watch, currentWatch, enabled])

  async function run(job: (signal: AbortSignal) => Promise<void>, failure: string) {
    if (!enabled || !a.foreground || latestParcel() || document.hidden || turn.current) return
    const work = new AbortController()
    turn.current = work
    wait(true)
    say('')
    try {
      await job(work.signal)
    } catch {
      if (alive.current && !work.signal.aborted) say(failure)
    } finally {
      if (turn.current === work) {
        turn.current = null
        if (alive.current) wait(false)
      }
    }
  }
  function start() {
    if (!actor || !visitor || !a.pair || call) return
    const site = a.pair.near.world
    void run(async (signal) => {
      const orbit = await readOrbit(own, site, signal, publicGet)
      signal.throwIfAborted()
      const mark = await ask(actor, peer, orbit)
      signal.throwIfAborted()
      note(mark.note)
      samples.current = 1
      heard(undefined)
      offer(mark)
      set({ call: mark.note, state: 'watching', last: orbit })
      chime('call')
      say('My watch began. Share the mark if I want company.')
    }, 'I could not verify this visit and its arrival. Wait for a fresh reading.')
  }
  function accept() {
    void run(async (signal) => {
      const incomingMark = await readMark(signedMark(fromFriend), own, peer, a.local, call)
      signal.throwIfAborted()
      note(incomingMark)
      input('')
      a.discard()
      if (incomingMark.kind === 'end') {
        heard(undefined)
        stop('The other hand has ended this watch.', true)
        chime('quiet')
      } else if (incomingMark.kind === 'ask') {
        samples.current = 0
        heard(undefined)
        set({ call: incomingMark, state: 'ready' })
        say('They asked me to witness this visit. Joining keeps my fleet where it is.')
        chime('call')
      } else {
        heard(incomingMark)
        say(
          !call
            ? 'I recognize their answer. The original watch stays where I left it.'
            : watch?.state === 'paused'
              ? 'I recognize their answer. Resume the watch to compare it.'
              : 'I recognize their answer. I keep my own reading beside it.',
        )
        chime('call')
      }
    }, 'I cannot use this mark. Check the two voices, the visit and the time. I ignore repeats.')
  }
  function send(ending: boolean) {
    if (!actor || !call || (!ending && (hosting || !evidence))) return
    void run(async (signal) => {
      if (!continuing(call, Date.now())) throw Error()
      const mark = ending ? await farewell(actor, call) : await answer(actor, call, evidence!)
      signal.throwIfAborted()
      if (!continuing(call, Date.now())) throw Error()
      if (ending) {
        note(mark.note)
        sight.current?.abort()
        set((w) => (w ? { ...w, state: 'ended' } : w))
      }
      offer(mark)
      say(ending ? 'I stopped. Give them this ending to stop their watch early.' : 'My answer is ready to share.')
    }, 'I need a current reading and an open request.')
  }
  function recall() {
    if (!call || !currentWatch || !evidence || moving) return
    sent(true)
    void run(async (signal) => {
      const receipt = await returnHome(
        () => state.current.m,
        own,
        call,
        evidence,
        signal,
        () => {
          const latest = state.current
          return (
            latest.enabled &&
            latest.foreground &&
            !latestParcel() &&
            latest.watch?.state === 'watching' &&
            latest.watch.call.id === call.id &&
            !!latest.watch.last &&
            sameVisit(call, latest.watch.last) &&
            recent(latest.watch.last, Date.now())
          )
        },
      )
      if (!alive.current || signal.aborted) return
      m.refresh(own)
      say(
        receipt.status === 'confirmed'
          ? 'My fleet returned. I will check the orbit again.'
          : receipt.status === 'rejected'
            ? 'My return was refused. Check this fleet.'
            : 'I am still waiting for the fleet. I will not repeat the return.',
      )
    }, 'The return paused. Check my own fleet before moving again.')
  }
  function copy(text: string) {
    if (!navigator.clipboard?.writeText) return say('Select the mark and copy it by hand.')
    void navigator.clipboard
      .writeText(text)
      .then(() => say('Copied. Send it privately if I choose.'))
      .catch(() => say('Select the mark and copy it by hand.'))
  }
  function reset() {
    stop('')
    offer(undefined)
    set(undefined)
    heard(undefined)
    input('')
    sent(false)
  }
  const permitted = call && currentWatch && evidence && !moving && withdrawal(m, own, call, evidence, now)
  const phase = watch?.state
  const canReport = call && !hosting && evidence && (currentWatch || phase === 'clear' || phase === 'changed')
  const heading = ended
    ? 'This watch has ended.'
    : phase === 'ready'
      ? 'They asked for a witness.'
      : phase === 'paused'
        ? 'My watch is resting.'
        : call && evidence
          ? reading[report(call, evidence)]
          : phase === 'clear'
            ? 'I last saw a clear orbit. My watch stopped.'
            : phase === 'changed'
              ? 'The visitor changed. My watch stopped.'
              : call
                ? 'Listening for this visit…'
                : visitor
                  ? 'I can ask someone to stay with me.'
                  : !available
                    ? 'I can keep watch with another mind.'
                    : 'There is room to breathe.'
  const route = enabled ? own + ' · ' + peer : 'Two independent minds'
  return (
    <div className="ac-split ac-relief">
      <section>
        <div className="ac-tag">
          {line
            ? 'Rehearsal · no orders'
            : call
              ? (hosting ? 'My orbit' : 'Their orbit') + ' · ' + call.world
              : route}
        </div>
        <h3 aria-live="polite">{line ? line[0] : heading}</h3>
        {line ? (
          <>
            <p>{line[1]}</p>
            <div className="ac-actions">
              <button
                className="ac-primary"
                onClick={() => {
                  const next = lessonStep + 1
                  practice(lesson[next] ? next : -1)
                  if (lesson[next]) chime(lesson[next][3])
                }}
              >
                {line[2]} <ArrowRight size={15} />
              </button>
              <button onClick={() => practice(-1)}>Leave rehearsal</button>
            </div>
          </>
        ) : (
          <>
            {!!call && !ended && (
              <div className="ac-line">
                <div>
                  <small>Requested by</small>
                  <b>{call.host}</b>
                </div>
                <div>
                  <small>{currentWatch ? 'Watching' : 'Request open'}</small>
                  <b>{time(call, now)} left</b>
                </div>
              </div>
            )}
            {evidence && call && (
              <>
                {fromHere(evidence)}
                {evidence.capacity && (
                  <small>
                    {evidence.capacity === evidence.count
                      ? 'No room for another visitor.'
                      : evidence.capacity - evidence.count + ' of ' + evidence.capacity + ' visitor places open.'}
                  </small>
                )}
                <p>{outcome(evidence)}</p>
                {watch?.shieldReturned && !!evidence.count && (
                  <small>Their shields returned. The last visitor still has to leave.</small>
                )}
                {evidence.front !== call.front && !!evidence.front && (
                  <small>Another fleet is first. This watch has stopped.</small>
                )}
                {trust && (
                  <div className="ac-vow">
                    <b>Their reading · {reading[trust.kind]}</b>
                    <small>
                      {Math.max(0, Math.floor((now - trust.at) / 1000))} s ago ·{' '}
                      {evidence.height >= trust.cycle
                        ? report(call, evidence) === trust.kind
                          ? 'My latest reading agrees.'
                          : 'My reading differs.'
                        : 'Waiting to compare.'}
                    </small>
                  </div>
                )}
              </>
            )}
            {!call && (
              <>
                <p>
                  {visitor
                    ? 'My own online Command Ship at home protects the ore. A friend can check the timing and tell me when the last visitor leaves.'
                    : 'When a visitor arrives, I can ask one other mind for five minutes of attention. A second fleet would keep the orbit blocked.'}
                </p>
                <div className="ac-actions">
                  {visitor && (
                    <button className="ac-primary" onClick={start} disabled={busy}>
                      <HeartHandshake size={16} /> Ask and watch · 5 min
                    </button>
                  )}
                  {!enabled && (
                    <button onClick={a.choose}>
                      Choose voices <ArrowRight size={15} />
                    </button>
                  )}
                  {enabled && (
                    <button onClick={a.circle}>
                      <Shield size={15} /> Choose ally protection <ArrowRight size={14} />
                    </button>
                  )}
                  <button
                    onClick={() => {
                      practice(0)
                      chime('visitor')
                    }}
                  >
                    Rehearse relief
                  </button>
                </div>
              </>
            )}
            {call && (
              <div className="ac-actions">
                {!ended && (phase === 'ready' || phase === 'paused') && (
                  <button
                    className="ac-primary"
                    disabled={busy}
                    onClick={() => {
                      if (!continuing(call, Date.now())) return stop('The request expired.', true)
                      say('')
                      set({ call, state: 'watching' })
                    }}
                  >
                    <Eye size={16} />
                    {phase === 'ready' ? 'Stand watch' : 'Resume watch'}
                  </button>
                )}
                {permitted && (
                  <button disabled={busy} className="ac-primary" onClick={recall}>
                    <House size={16} />
                    {hosting ? 'Recall my home guard' : 'Withdraw my visiting fleet'}
                  </button>
                )}
                {canReport && (
                  <button disabled={busy} onClick={() => send(false)}>
                    Prepare my answer
                  </button>
                )}
                {currentWatch && (
                  <button onClick={() => stop('I stopped sensing. Time still passes.')}>
                    <Square size={13} /> Pause here
                  </button>
                )}
                {!ended && (
                  <button disabled={busy} onClick={() => send(true)}>
                    End and prepare farewell
                  </button>
                )}
                {ended && <button onClick={reset}>Leave this watch</button>}
              </div>
            )}
            {call && !ended && (
              <small>
                {currentWatch && !hosting && evidence && evidence.front !== '9-' + own.slice(2)
                  ? 'I keep my fleet out of their orbit. '
                  : ''}
                Only my own free, powered fleet can be called home. Leaving stops this watch. Hiding pauses it. An
                order already sent may still arrive.
              </small>
            )}
          </>
        )}
        {!m.hearing.active && (
          <button className="ac-soft" onClick={() => m.hearing.enable()}>
            <Ear size={16} /> Hear the watch
          </button>
        )}
      </section>
      <section>
        <div className="ac-tag">{line ? 'Listen together' : 'A private handoff'}</div>
        {line ? (
          <>
            <h3>Three sounds to know.</h3>
            <p>
              A flutter marks the visitor. Three rising taps mean shields hold. A falling sound means the last
              visitor is gone.
            </p>
            <small>These events are imagined. No mark is shared and neither fleet moves.</small>
          </>
        ) : (
          <>
            <p>
              Only the chosen pair can use these marks. Anyone who sees one can read the identities, world,
              visitor, timing and observation. Share privately. Nothing is sent for me.
            </p>
            {!call && trust && present(trust, now) && continuing(trust, now) && (
              <div className="ac-note">
                <b>Their reading · {reading[trust.kind]}</b>
                <small>
                  {trust.world} · {Math.round((now - trust.at) / 1000)} s ago. A single observation. No watch
                  resumed.
                </small>
              </div>
            )}
            {out && present(out.note, now) && (
              <div className="ac-note">
                <GiveMark
                  text={out.text}
                  until={expires(out.note)}
                  available={() => out.note.kind === 'end' || continuing(out.note, Date.now())}
                />
                <details className="ac-raw">
                  <summary>Show mark for manual copying</summary>
                  <label>
                    {out.note.kind === 'ask'
                      ? 'My request'
                      : out.note.kind === 'end'
                        ? 'My farewell'
                        : 'My observation'}
                    <textarea
                      readOnly
                      value={visibleMark(out.text)}
                      rows={2}
                      onFocus={(e) => e.currentTarget.select()}
                      spellCheck={false}
                    />
                  </label>
                </details>
                <button onClick={() => copy(visibleMark(out.text))}>
                  <Copy size={15} /> Copy mark
                </button>
              </div>
            )}
            {!ended && enabled && (
              <>
                {!a.delivery && !call && <ReceiveLight disabled={busy} />}
                {a.delivery ? (
                  <Inserted letter={a.delivery} discard={a.discard} />
                ) : (
                  <label>
                    Their relief mark
                    <textarea
                      maxLength={600}
                      rows={2}
                      value={incoming}
                      spellCheck={false}
                      autoComplete="off"
                      onChange={(e) => input(visibleMark(e.target.value))}
                      placeholder={call ? 'Paste their answer or farewell' : 'Paste a request or farewell'}
                    />
                  </label>
                )}
                <button disabled={busy || !fromFriend.trim()} onClick={accept}>
                  Read relief mark
                </button>
              </>
            )}
            {!call && enabled && (
              <button className="ac-soft" onClick={a.promises}>
                Offer a home watch instead <ArrowRight size={14} />
              </button>
            )}
            <small>
              Reading a mark never starts a watch or gives control. A farewell takes effect here when I read it.
            </small>
          </>
        )}
        <div className="ac-message" role="status">
          {busy ? 'Listening for a response…' : feedback}
        </div>
      </section>
    </div>
  )
}
