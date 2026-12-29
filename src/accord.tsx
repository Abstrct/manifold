import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ChevronDown,
  CircleDot,
  Ear,
  Orbit,
  Radio,
  Square,
  Users,
  Waves,
  Wind,
  X,
} from 'lucide-react'
import { useMind, read, num } from './model'
import { readRoster, type Member } from './network'
import { iris, vela, type Plane } from './contact'
import { sound } from './hearing'
import { RemoteVoice } from './other-sound'
import { control, current, observe, occupied, playerId, ready, shift, type Pair } from './accord-sensor'
import {
  advance,
  empty,
  readLedger,
  relation,
  remember,
  witness,
  type Ledger,
  type Pulse,
  type Frame,
} from './accord-memory'
import { Circle, Exchange, Promises, familiarity, type Lens } from './accord-commons'
import AccordField, { bearing } from './accord-field'
import Trade from './accord-trade'
import ReliefWatch from './accord-relief'
import Handoff, { type MeetVoice } from './accord-handoff'
import { useParcel } from './accord-delivery'
import Council from './accord-council'
import { dismissParcel } from './accord-inbox'
import type { Letter } from './accord-transfer'
import { useReply, ReplyChoice, replyWords, ReplyTrace, replyTime, StopAnswer, voice } from './accord-reply-view'
import type { Stage } from './accord-reply'
import { UndertoneDoor } from './undertone-door'
import Between from './accord-between'
import './accord.css'

const rooms = ['Signal', 'Promises', 'Circle', 'Council', 'Relief', 'Market', 'Trade'] as const
type Room = (typeof rooms)[number]
type Beat = { at: number; pulses: Pulse[] }
const names = (key: string) => {
  const rows = read<unknown>(key, [])
  return Array.isArray(rows) ? rows.filter(playerId) : []
}
const alias = (id: string) => (id === iris.id ? iris.name : id === vela.id ? vela.name : id)
const sideLabel = (layer?: Plane) => (layer ? layer[0].toUpperCase() + layer.slice(1) : 'Unresolved')

function usePair(
  own: string,
  peer: string,
  local: string[],
  enabled: boolean,
  close: boolean,
  record: boolean,
  save: Lens['save'],
) {
  const [frame, set] = useState<Frame | null>(null),
    [beat, hit] = useState<Beat>(),
    [lost, lose] = useState(false)
  const [attempt, again] = useState(0)
  const wake = useRef<() => void>(() => {})
  const fast = useRef(close)
  fast.current = close
  const key = local.join('/')
  useEffect(() => {
    let before: Frame | null = null,
      timer = 0,
      active: AbortController | null = null
    set(null)
    hit(undefined)
    lose(false)
    if (!enabled) return
    async function scan() {
      if (document.hidden) return
      const turn = new AbortController()
      active = turn
      try {
        const pair = await observe(own, peer, local, turn.signal)
        if (turn.signal.aborted || document.hidden) return
        const result = advance(before, pair)
        if (record) {
          const original = readLedger(),
            next = witness(original, result, Date.now())
          if (next !== original) save(next)
        }
        if (result.pulses.length) hit({ at: Date.now(), pulses: result.pulses })
        set(result)
        before = result
        lose(false)
      } catch {
        if (turn.signal.aborted || document.hidden) return
        if (before) hit({ at: Date.now(), pulses: [{ kind: 'uncertain', side: 'far' }] })
        set(null)
        before = null
        lose(true)
      }
      if (active === turn) active = null
      timer = window.setTimeout(scan, before ? (fast.current || before.caller ? 3800 : 9400) : 25000)
    }
    function stop() {
      active?.abort()
      active = null
      clearTimeout(timer)
      before = null
    }
    function visibility() {
      stop()
      set(null)
      hit(undefined)
      lose(false)
      if (!document.hidden) void scan()
    }
    document.addEventListener('visibilitychange', visibility)
    wake.current = () => {
      if (active || document.hidden) return
      clearTimeout(timer)
      void scan()
    }
    void scan()
    return () => {
      wake.current = () => {}
      stop()
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [own, peer, key, enabled, record, attempt])
  return { frame, beat, lost, retry: () => again((v) => v + 1), nudge: () => wake.current() }
}

function useVoices(hear: boolean, beat: Beat | undefined, peer: string, present: boolean, across: boolean) {
  const { hearing: h } = useMind()
  const voice = useRef<RemoteVoice | null>(null)
  const urgent = (h.caption?.priority ?? 0) >= 70
  const playing = hear && h.active && !document.hidden
  const width = h.mix.width
  useEffect(() => {
    if (!playing || !sound.ctx || !sound.outer) return
    const v = new RemoteVoice(sound.ctx, sound.outer)
    voice.current = v
    const hide = () => {
      if (document.hidden) v.close()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      v.close()
      voice.current = null
      document.removeEventListener('visibilitychange', hide)
    }
  }, [playing, peer, width])
  useEffect(() => voice.current?.level(urgent), [playing, peer, width, urgent])
  useEffect(() => {
    if (!playing) return
    if (!present) voice.current?.rest()
    else voice.current?.play(across ? 'tide' : 'presence', width * bearing(peer))
  }, [playing, peer, present, across, width])
  // A call made by the far player must sound from their side too.
  useEffect(() => {
    if (!playing || !beat || Date.now() - beat.at >= 3000) return
    for (const p of beat.pulses) {
      const side = p.side === 'near' ? -1 : bearing(peer)
      voice.current?.play(p.kind, (p.kind === 'call' ? -1 : 1) * width * side, h.mix.haptics && !urgent)
    }
  }, [beat])
}

// The rehearsal is deliberately independent of observation and all game
// commands. The learner plays both halves, even with no player connected.
const lesson: [Plane, Plane, string, string?, Pulse?][] = [
  ['land', 'land', 'I can ask a question with two rising taps.', 'Call from air'],
  ['air', 'land', 'I hold still. Listen to the other side.', undefined, { side: 'near', kind: 'call' }],
  [
    'air',
    'water',
    'Three uneven taps reach back. I can let go.',
    'Return to land',
    { side: 'far', kind: 'answer' },
  ],
  ['land', 'water', 'One beat fades before the other.', undefined, { side: 'near', kind: 'clear' }],
  ['land', 'land', 'Now I wait for them to call.', undefined, { side: 'far', kind: 'clear' }],
  ['land', 'air', 'The first two taps came from outside me.', 'Answer from water', { side: 'far', kind: 'call' }],
  ['water', 'air', 'I gave them the third tap.', undefined, { side: 'near', kind: 'answer' }],
  ['water', 'land', 'Their beat folds away. I can rest too.', 'Return to land', { side: 'far', kind: 'clear' }],
  ['land', 'land', 'I know the difference now.', 'Return to the living pair', { side: 'near', kind: 'clear' }],
]
const imagined: Partial<Record<number, Stage>> = {
  4: 'armed',
  5: 'calling',
  6: 'together',
  7: 'folding',
  8: 'complete',
}
function useLesson(auto: boolean) {
  const [step, move] = useState(-1),
    [echo, tone] = useState<Beat>()
  useEffect(() => {
    const entry = lesson[step]
    if (!entry) {
      tone(undefined)
      return
    }
    if (entry[4]) tone({ at: Date.now(), pulses: [entry[4]] })
    if (!entry[3] || (auto && step < 8)) {
      const timer = window.setTimeout(() => move(step + 1), 2600)
      return () => clearTimeout(timer)
    }
  }, [step, auto])
  return { step, echo, move, practice: step >= 0 }
}

type PickPair = {
  own: string
  peer: string
  guild: string
  local: string[]
  muted: string[]
  choose: (a: string, b: string) => void
  silence: (id: string) => void
  close: () => void
}
function Choose(a: PickPair) {
  const m = useMind()
  const [query, search] = useState(''),
    [rows, list] = useState<Member[] | null>()
  const known = names('voices.' + a.own + '.' + a.guild + '.known')
  useEffect(() => {
    let active = true
    if (!a.guild) return
    void readRoster(a.guild)
      .then((r) => {
        if (active) list(r)
      })
      .catch(() => {
        if (active) list(null)
      })
    return () => {
      active = false
    }
  }, [a.guild])
  const choices = (rows ?? [])
    .filter(
      (r) =>
        playerId(r.id) &&
        r.guildId === a.guild &&
        r.id !== a.own &&
        !a.local.includes(r.id) &&
        !a.muted.includes(r.id) &&
        (r.id + ' ' + r.name).toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((x, y) => Number(known.includes(y.id)) - Number(known.includes(x.id)))
  const id = query.trim()
  const canFind = playerId(id) && !a.local.includes(id) && id !== a.own && !a.muted.includes(id)
  return (
    <div className="ac-choose">
      <div className="ac-line">
        <h3>Find a voice</h3>
        <button aria-label="Close voice selection" onClick={a.close}>
          <X size={18} />
        </button>
      </div>
      <div className="ac-split">
        <section>
          <div className="ac-tag">Within</div>
          <p>I lend a voice to one hand. The others keep working.</p>
          {!!m.identities.length && !m.preview ? (
            <label>
              Hand to signal from
              <select value={a.own} onChange={(e) => a.choose(e.target.value, a.peer)}>
                {m.identities.map((i) => (
                  <option key={i.playerId} value={i.playerId}>
                    {m.state.bodies[i.playerId]?.name || alias(i.playerId)} · {i.playerId}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <button onClick={() => m.open('identity')}>
              Link a hand <ArrowRight size={15} />
            </button>
          )}
          {playerId(a.peer) && !a.muted.includes(a.peer) && !!a.guild && (
            <button onClick={() => a.silence(a.peer)}>Silence {a.peer}</button>
          )}
          {a.muted.map((v) => (
            <button key={v} onClick={() => a.silence(v)}>
              Unmute {v}
            </button>
          ))}
        </section>
        <section>
          <div className="ac-tag">Beyond</div>
          <label>
            Guild name or public player ID
            <input
              type="search"
              value={query}
              placeholder="Find a name or 1-…"
              maxLength={48}
              onChange={(e) => search(e.target.value)}
              onKeyDown={(e) => {
                if (canFind && e.key === 'Enter') a.choose(a.own, id)
              }}
            />
          </label>
          {canFind && (
            <button className="ac-primary" onClick={() => a.choose(a.own, id)}>
              Listen for {id}
            </button>
          )}
          {!!a.guild && rows === undefined && <small>Gathering guild names…</small>}
          {rows === null && <small>I lost the roster. A public player ID still works.</small>}
          {Array.isArray(rows) && !choices.length && !canFind && <small>No separate voice here.</small>}
          {choices.slice(0, 8).map((r) => (
            <button className="ac-option" key={r.id} onClick={() => a.choose(a.own, r.id)}>
              <span>
                {r.name}
                <small>{r.id}</small>
              </span>
              <ArrowRight size={15} />
            </button>
          ))}
        </section>
      </div>
    </div>
  )
}

const nextVerb = (ambit: Plane | undefined) =>
  ambit === 'land' ? 'Return to land' : ambit === 'water' ? 'Answer from water' : 'Call from air'
function thought(f: Frame | null, pair: Pair | null, lost: boolean) {
  if (!pair) return lost ? 'I lose them in the quiet.' : 'I listen past my own pulse.'
  if (pair.near.visitor || pair.far.visitor) return 'Another fleet is in orbit.'
  if (f?.done) return 'Two rhythms, back at rest.'
  if (f?.answered) return 'For a moment, our rhythms touch.'
  if (!pair.near.contact || !pair.far.contact) return 'I can feel a grid, but a ship is missing.'
  if (pair.near.contact.layer === 'air') return 'My question hangs in the air.'
  if (pair.far.contact.layer === 'air') return 'Their ship is in the air.'
  if (pair.far.contact.layer === 'water') return 'I feel them in the water.'
  if (pair.near.contact.layer === 'water') return 'My answer travels through water.'
  return 'Where do I end and you begin?'
}
type Entry = Omit<PickPair, 'close'> & {
  quiet: boolean
  meeting: boolean
  meet: (open: boolean) => void
  voice?: MeetVoice
  pickVoice: (value: MeetVoice) => void
  linked: boolean
  room: Room
  enter: (r: Room) => void
  picker: boolean
  pick: (open: boolean) => void
  delivery?: Letter
  deliver: (v?: Letter) => void
}
function Encounter(a: Entry) {
  const m = useMind(),
    { own, peer, local, muted, linked, room, enter, picker, pick, meeting, meet } = a
  const [listening, hear] = useState(false)
  const parcel = useParcel()
  const tray = meeting || !!parcel
  const [book, load] = useState<Ledger>(() => (linked ? readLedger() : empty()))
  const [pending, wait] = useState<{ at: number; ambit: string } | null>(null)
  const [clock, tick] = useState(0)
  const [demo, imagine] = useState('')
  const { practice, echo, step, move } = useLesson(!!demo)
  const allowed = playerId(peer) && peer !== own && !local.includes(peer) && !muted.includes(peer)
  const active = allowed && !practice && room !== 'Trade' && room !== 'Council' && !tray
  function save(b: Ledger) {
    if (!linked || !remember(b)) return false
    load(b)
    return true
  }
  useEffect(() => {
    const timer = window.setInterval(() => tick((v) => v + 1), 650)
    const storage = (e: StorageEvent) => {
      if (linked && (e.key === 'echo.accord.1' || !e.key)) load(readLedger())
    }
    window.addEventListener('storage', storage)
    return () => {
      window.removeEventListener('storage', storage)
      clearInterval(timer)
    }
  }, [linked])
  const { frame, beat, lost, retry, nudge } = usePair(
    own,
    peer,
    local,
    active,
    !!pending || listening,
    linked,
    save,
  )
  const now = Date.now()
  const pair = active && frame && current(frame.pair, now) ? frame.pair : null
  const seen = relation(book, own, allowed ? peer : '')
  const entry = lesson[step]
  const left = entry?.[0] ?? pair?.near.contact?.layer,
    right = entry?.[1] ?? pair?.far.contact?.layer
  const across = (left === 'air' && right === 'water') || (left === 'water' && right === 'air')
  const rhythm = practice ? echo : beat
  const audible = !tray && listening && m.hearing.active
  const reply = useReply(
    {
      m,
      own,
      peer,
      local,
      frame,
      enabled: active && linked && room === 'Signal' && !picker && !pending,
      audible: audible && m.hearing.mix.level > 0,
    },
    listen,
    () => hear(false),
    nudge,
  )
  const friend = voice(pair?.far.name || alias(peer))
  const stage =
    demo && practice
      ? imagined[step]
      : reply.active && reply.answer?.stage !== 'ended'
        ? reply.answer?.stage
        : undefined
  const words = stage ? replyWords(stage, demo || reply.answer?.name || friend, !!demo) : undefined
  useVoices(audible, rhythm, peer, !!right, !!pair?.far.contact?.there)
  useEffect(() => {
    if (!m.hearing.active) hear(false)
  }, [m.hearing.active])
  useEffect(() => {
    if (
      pending &&
      ((pair && pair.at > pending.at && left === pending.ambit && !m.tasks[own]) || now - pending.at > 30000)
    )
      wait(null)
  }, [pending, frame, clock])
  const can =
    linked && allowed && !practice && !pending && !reply.active && !reply.waiting
      ? shift(m, own, peer, pair, now)
      : undefined
  function signal() {
    if (!can || reply.occupied() || !reply.manual()) return
    const order = shift(m, own, peer, pair, Date.now())
    if (!order || order.structId !== can.structId || order.ambit !== can.ambit || document.hidden) return
    reply.reset()
    wait({ at: Date.now(), ambit: order.ambit })
    m.issue(order, nextVerb(order.ambit), own)
  }
  function listen() {
    if (!m.hearing.active || !m.hearing.mix.level) m.hearing.enable()
    hear(true)
  }
  function leave() {
    reply.silence()
    move(-1)
    imagine('')
    hear(false)
  }
  function rehearse(automatic: boolean) {
    if (reply.occupied() || pending) return
    reply.reset()
    imagine(automatic ? friend : '')
    listen()
    move(automatic ? 4 : 0)
  }
  const showPair = () => {
    reply.silence()
    pick(true)
  }
  const introductions = () => {
    reply.silence()
    meet(true)
  }
  const select = (id: string) => {
    enter('Signal')
    if (id !== peer) a.choose(own, id)
  }
  const delivery =
    a.delivery?.mine === own && a.delivery.peer === peer && a.delivery.room === room && a.delivery.until > now
      ? a.delivery
      : undefined
  const lens: Lens = {
    own,
    peer,
    linked,
    pair,
    now,
    book,
    save,
    local,
    muted,
    select,
    delivery,
    discard: () => a.deliver(),
  }
  const close = () => {
    if (parcel) dismissParcel(parcel)
    meet(false)
  }
  function moveTo(mine: string, other: string, r: Room) {
    leave()
    pick(false)
    enter(r)
    a.choose(mine, other)
    close()
  }
  const label = practice
    ? 'Rehearsal · no ships move'
    : !allowed
      ? 'Quiet'
      : lost
        ? 'Out of reach'
        : pair
          ? linked
            ? 'Live · ' + familiarity(seen.word)
            : 'Live · observing'
          : 'Seeking'
  const hint = !allowed
    ? 'Choose a public player outside my own hands.'
    : !linked
      ? 'I can observe this pair. Link a hand to signal.'
      : !ready(m, own, now)
        ? 'This hand needs a fresh reading.'
        : occupied(m, own)
          ? 'This hand has work in progress. Choose a free hand to signal.'
          : pending
            ? 'Waiting for my ship to move.'
            : !can
              ? 'I need two healthy ships at home, with clear orbits.'
              : 'I move only my Command Ship at home. Others can see its movement.'
  const water =
    !practice &&
    !reply.active &&
    linked &&
    (left === 'water' ||
      (!pair &&
        can?.ambit === 'land' &&
        m.state.bodies[own]?.structs.find((s) => s.id === can.structId)?.ambit === 'water'))
  const message =
    words?.[0] ??
    entry?.[2] ??
    (water ? 'My ship is still in water.' : !allowed ? 'I leave this space open.' : thought(frame, pair, lost))
  const guidance =
    words?.[1] ??
    (water
      ? can?.ambit === 'land'
        ? 'I can return to land by hand.'
        : 'I will not move again on my own. ' + hint
      : can && left === 'air' && right === 'land'
        ? 'Hold this note until ' + friend + ' answers from water.'
        : can && left === 'air' && right === 'water'
          ? friend + ' answered from water. Return to land and listen for them to follow.'
          : hint)
  return (
    <section className={'ac-room' + (room === 'Signal' ? '' : ' ac-compact')} aria-label="Accord">
      <header>
        <div className="ac-title">
          <h2>Accord</h2>
          {!tray && (
            <button onClick={introductions}>
              <Users size={15} /> Meet
            </button>
          )}
        </div>
        {!tray && (
          <nav aria-label="Accord">
            {rooms.map((r) => (
              <button
                key={r}
                aria-pressed={room === r}
                onClick={() => {
                  if (room !== r) reply.silence()
                  if (practice || r === 'Trade' || r === 'Relief' || r === 'Council') leave()
                  enter(r)
                  pick(false)
                }}
              >
                {r}
              </button>
            ))}
          </nav>
        )}
      </header>
      {tray && (
        <Handoff
          key={parcel?.serial ?? 0}
          own={own}
          choice={a.voice}
          pick={a.pickVoice}
          local={local}
          now={now}
          parcel={parcel}
          close={close}
          signal={(mine, other) => moveTo(mine, other, 'Signal')}
          place={(v) => {
            moveTo(v.mine, v.peer, v.room)
            a.deliver(v)
          }}
        />
      )}
      <div hidden={tray} className="ac-space">
        {room === 'Council' ? (
          <Council {...lens} foreground={!tray} quiet={a.quiet} chooseHand={(id) => a.choose(id, peer)} />
        ) : room === 'Trade' ? (
          <Trade own={own} quiet={a.quiet} now={now} foreground={!tray} />
        ) : picker ? (
          <Choose
            {...a}
            silence={(id) => {
              pick(false)
              a.silence(id)
            }}
            choose={(id, other) => {
              pick(false)
              a.choose(id, other)
            }}
            close={() => pick(false)}
          />
        ) : (
          <>
            <div className="ac-scene">
              <AccordField
                quiet={a.quiet}
                near={own}
                far={peer}
                left={left}
                right={right}
                joined={across}
                bonds={practice ? 0 : seen.kept + seen.meetings.length}
                movement={rhythm && now - rhythm.at < 1800 ? rhythm.pulses[0]?.side : undefined}
              />
              {stage && <ReplyTrace stage={stage} quiet={a.quiet} />}
              <span className={'ac-state' + (reply.active ? ' ar-clock' : '')} data-live={!!pair}>
                <i />
                {reply.active && reply.answer ? (
                  <span role="timer">One answer · {replyTime(reply.answer.until)} left</span>
                ) : (
                  label
                )}
              </span>
              <div className="ac-endpoints">
                {(['near', 'far'] as const).map((side) => {
                  const mine = side === 'near',
                    id = mine ? own : peer
                  const data = pair?.[side],
                    margin = data?.margin
                  return (
                    <button key={side} onClick={showPair} disabled={practice}>
                      <small>
                        {mine ? (linked ? 'Within' : 'First voice') : 'Beyond'} · {id || 'Choose'}
                      </small>
                      <span>
                        {practice ? (mine ? 'My beat' : 'Their beat') : data?.name || alias(id) || 'Find a voice'}{' '}
                        <ChevronDown size={14} />
                      </span>
                      <small>
                        {sideLabel(mine ? left : right)}
                        {margin != null ? ' · ' + (margin >= 0 ? '+' : '') + num(margin, 1) + ' W' : ''}
                      </small>
                    </button>
                  )
                })}
              </div>
            </div>
            {room === 'Signal' ? (
              <section className="ac-signal">
                <h3 aria-live="polite">{message}</h3>
                <p>
                  {practice && !demo
                    ? 'The near voice sounds from the left. The far voice keeps its own time on the right.'
                    : guidance}
                </p>
                <div className="ac-actions">
                  {practice ? (
                    entry[3] &&
                    (!demo || step === 8) && (
                      <button
                        className="ac-primary"
                        onClick={() => (step === lesson.length - 1 ? leave() : move(step + 1))}
                      >
                        {entry[3]} <ArrowRight size={16} />
                      </button>
                    )
                  ) : reply.active ? (
                    <StopAnswer stop={reply.stop} />
                  ) : !allowed ? (
                    <button className="ac-primary" onClick={showPair}>
                      Find a voice <Users size={16} />
                    </button>
                  ) : can ? (
                    <button className="ac-primary" disabled={!reply.manual()} onClick={signal}>
                      {can.ambit === 'air' ? (
                        <Wind size={16} />
                      ) : can.ambit === 'water' ? (
                        <Waves size={16} />
                      ) : (
                        <Orbit size={16} />
                      )}
                      {nextVerb(can.ambit)}
                    </button>
                  ) : lost ? (
                    <button onClick={retry}>
                      <Radio size={16} />
                      Seek again
                    </button>
                  ) : linked ? (
                    <button onClick={() => m.refresh(own)}>
                      <CircleDot size={16} />
                      Sense again
                    </button>
                  ) : (
                    <button className="ac-primary" onClick={() => m.open('identity')}>
                      Link a hand <ArrowRight size={16} />
                    </button>
                  )}
                  {(allowed || practice) && (
                    <button
                      onClick={
                        audible
                          ? () => {
                              reply.silence()
                              hear(false)
                            }
                          : listen
                      }
                      aria-pressed={audible}
                    >
                      {audible ? <Square size={15} /> : <Ear size={16} />}
                      {audible ? 'Stop listening' : 'Hear both'}
                    </button>
                  )}
                  {!reply.active && (
                    <button
                      className="ac-soft"
                      disabled={!!pending || reply.waiting}
                      onClick={practice ? leave : () => rehearse(false)}
                    >
                      {practice ? 'End rehearsal' : 'Rehearse the rhythm'}
                    </button>
                  )}
                </div>
                {!practice && allowed && !pending && (
                  <ReplyChoice reply={reply} name={friend} meet={introductions} demo={() => rehearse(true)} />
                )}
                {!practice && (
                  <p className="ac-key">
                    <span>
                      <Wind size={14} /> Air · two rising taps
                    </span>
                    <span>
                      <Waves size={14} /> Water · three uneven taps
                    </span>
                    <span>
                      <Orbit size={14} /> Land · fold back
                    </span>
                  </p>
                )}
                {!practice && (
                  <small>Movement alone cannot tell me their intent. A mark carries their promise.</small>
                )}
                {!practice && !pending && !reply.active && (
                  <div className="ab-doors">
                    {!tray &&
                      !listening &&
                      !reply.waiting &&
                      !frame?.caller &&
                      !water &&
                      can?.ambit !== 'land' &&
                      (!linked || ((!left || left === 'land') && (!right || right === 'land'))) && (
                        <Between quiet={a.quiet} />
                      )}
                    <UndertoneDoor />
                  </div>
                )}
              </section>
            ) : room === 'Promises' ? (
              <Promises {...lens} />
            ) : room === 'Circle' ? (
              <Circle {...lens} />
            ) : room === 'Relief' ? (
              <ReliefWatch
                {...lens}
                foreground={!tray}
                circle={() => enter('Circle')}
                promises={() => enter('Promises')}
                choose={showPair}
              />
            ) : (
              <Exchange {...lens} />
            )}
          </>
        )}
      </div>
    </section>
  )
}

export default function Accord({ quiet }: { quiet: boolean }) {
  const m = useMind()
  const [chosen, choose] = useState<{ own: string; peer: string }>()
  const [meeting, meet] = useState(false)
  const [speaker, pickVoice] = useState<MeetVoice>()
  const [room, enter] = useState<Room>('Signal')
  const [picker, pick] = useState(false)
  const [delivery, deliver] = useState<Letter>()
  useEffect(() => {
    if (!delivery) return
    const timer = window.setTimeout(
      () => deliver((old) => (old === delivery ? undefined : old)),
      Math.max(1, delivery.until - Date.now()),
    )
    return () => window.clearTimeout(timer)
  }, [delivery])
  const [, sync] = useState(0)
  useEffect(() => {
    const change = (e: StorageEvent) => {
      if (!e.key || e.key === 'echo.bodyBearings' || e.key?.startsWith('echo.voices.')) sync((v) => v + 1)
    }
    window.addEventListener('storage', change)
    return () => window.removeEventListener('storage', change)
  }, [])
  const ids = m.identities.map((i) => i.playerId)
  const local = [...new Set([...ids, ...names('bodyBearings')])]
  const own = chosen?.own ?? (ids.includes(vela.id) ? vela.id : ids[0] || vela.id)
  const owner = m.identities.find((i) => i.playerId === own)
  const linked = !!m.identity && !!owner && control(owner) && !m.preview
  const guild = owner?.guildId || ''
  const key = 'voices.' + own + '.' + guild + '.muted'
  const muted = names(key)
  const peer =
    chosen?.peer ?? [iris.id, vela.id].find((v) => v !== own && !local.includes(v) && !muted.includes(v)) ?? ''
  const allowed = playerId(peer) && !local.includes(peer) && !muted.includes(peer) && peer !== own
  function silence(id: string) {
    const prior = names(key)
    const next = prior.includes(id) ? prior.filter((i) => i !== id) : [...prior, id]
    try {
      localStorage.setItem('echo.' + key, JSON.stringify(next))
      sync((v) => v + 1)
    } catch {
      m.notify('I could not save this silence.')
    }
  }
  return (
    <Encounter
      key={[own, peer, guild, linked, allowed, muted.join(',')].join('/')}
      meeting={meeting}
      meet={meet}
      voice={speaker}
      pickVoice={pickVoice}
      room={room}
      enter={(r) => {
        if (room !== r) deliver(undefined)
        enter(r)
      }}
      delivery={delivery}
      deliver={(value) => deliver((prior) => value ?? (prior === delivery ? undefined : prior))}
      picker={picker}
      pick={pick}
      quiet={quiet}
      own={own}
      peer={peer}
      local={local}
      muted={muted}
      guild={guild}
      linked={linked}
      choose={(id, other) => {
        deliver(undefined)
        pickVoice((prior) => (prior?.playerId === id ? prior : undefined))
        choose({ own: id, peer: other })
      }}
      silence={silence}
    />
  )
}
