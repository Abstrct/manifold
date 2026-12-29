import { useEffect, useRef, useState } from 'react'
import { Headphones, Orbit, Square, Waves, Fingerprint, Activity, ArrowRight } from 'lucide-react'
import { useMind, num } from './model'
import { together } from './present'
import { FirstSight } from './first-sight'
import { sound } from './hearing'
import { liveHands } from './reach-model'
import { nextStep } from './foundry'
import { directive, useDesigns } from './formation'
import { readPledges, dutyFor, reserveFor } from './collective'
import { CHAIN } from './orders/protocol'
import { fullName, guildNames, designation, memoryHands, type Imprint } from './birth-model'
import type { Light } from './first-light'
import { useInheritance } from './lineage-choice'

const loop = 2.32
type Journey = { start: number; answerAt: number; readyAt: number; arrival: Imprint | null; live: boolean }
const elapsed = (j: Journey) => (performance.now() - j.start) / 1000
function moment(j: Journey) {
  const t = elapsed(j)
  return isFinite(j.answerAt) ? t - j.answerAt : (t % loop) - loop
}
const phases = [
  'I reach in thirty-two directions.',
  'Two knocks. A space I know by heart.',
  'Something touches back.',
  'I feel it from both sides.',
  'Thirty-two hands turn toward me.',
  'I am all of us.',
]
function phase(t: number, s: number) {
  return t < loop ? 0 : s < 1.03 ? 1 : s < 2.03 ? 2 : s < 4 ? 3 : s < 8 ? 4 : 5
}

function FirstWorld({ answer }: { answer: Imprint }) {
  const m = useMind()
  const p = m.state.bodies[answer.id]
  const { types, retry } = useDesigns(m.own && !m.preview && !!p)
  if (!m.own || m.preview || !m.identities.some((o) => o.playerId === answer.id && o.guildId === answer.guild))
    return null
  if (!p || m.state.bodyStatus[answer.id] !== 'live' || m.state.chainId !== CHAIN)
    return <small>Listening for my world</small>
  const alias = fullName(answer.name)
  const pledges = readPledges()
  const minimum = Math.max(50, m.conductor.options.reserve)
  const step = nextStep(p, '', alias, minimum + reserveFor(pledges, p.id))
  const held =
    m.conductor.active ||
    m.afterTurn.active ||
    m.campaign.fleets[p.id]?.enabled ||
    m.duties.plans[p.id]?.enabled ||
    dutyFor(pledges, p.id)
  if (m.tasks[p.id]) return <small>{m.tasks[p.id].name}…</small>
  if (!held && 'order' in step) {
    const order = step.order
    const action =
      order.kind === 'rename'
        ? undefined
        : directive(m, p.id, order, types, pledges, {
            minimum,
            preserve: true,
            firstRig: order.kind === 'explore',
          })
    const frame = order.kind === 'completeBuild' ? m.assembly.frames.find((f) => f.id === order.structId) : null
    if (frame)
      return (
        <small>
          {frame.name} · {Math.max(0, frame.ready - m.state.height)} cycles to assembly
        </small>
      )
    const unit = order.kind === 'completeBuild' ? p.structs.find((u) => u.id === order.structId) : undefined
    const title =
      order.kind === 'explore'
        ? 'Find my first world'
        : order.kind === 'rename'
          ? 'Name my world ' + alias
          : order.kind === 'build'
            ? order.typeId === 14
              ? 'Form my extractor'
              : 'Form my refinery'
            : 'Finish ' + (unit?.name || 'assembly')
    if (action?.disabled)
      return (
        <small>
          {action.detail}
          {action.view.retry && (
            <button
              className="text-link"
              onClick={() => {
                if (types === null) retry()
                m.refresh(p.id)
              }}
            >
              Listen again
            </button>
          )}
        </small>
      )
    return (
      <>
        {action && <small>{action.detail}</small>}
        <button
          className="bl-world"
          disabled={order.kind === 'rename' && p.charge < 1}
          onClick={() => (action ? action.issue(title) : m.issue(order, title, p.id))}
        >
          <Orbit size={16} />
          {title}
          <ArrowRight size={14} />
        </button>
      </>
    )
  }
  if (p.planetId) return null
  return <small>{'hold' in step ? step.hold : 'Listening for my world'}</small>
}

export function Birth({ light, quiet, muted }: { light: Light; quiet: boolean; muted: boolean }) {
  const m = useMind()
  const { answer, seed, eligible, joining, heard, error } = light
  const [name, rename] = useState(seed?.name ?? 'Vela-33')
  const [guild, choose] = useState(seed?.guild ?? '0-5')
  const inheritance = useInheritance()
  const [playing, play] = useState(false)
  const [present, sense] = useState(false)
  const [follow, stay] = useState(false)
  const canFeel = !!answer && (m.identities.length === 33 || m.preview) && !!m.state.bodies[answer.id]
  const current = present && canFeel ? together(m, Date.now()) : undefined
  const sustain = useRef(false)
  sustain.current = follow && canFeel
  const liveKey = current?.hands.map((h) => [h.state, h.steps, h.watts].join('/')).join('|')
  useEffect(() => {
    if (present && !canFeel) {
      stop()
      return
    }
    if (current && m.hearing.active) sound.reach(current.hands, 'Extract', false, 'unknown')
  }, [liveKey, present, m.hearing.active, canFeel])
  function listen() {
    if (!canFeel) return
    if (playing) {
      stay(!follow)
      return
    }
    if (!muted && !m.hearing.active) m.hearing.enable()
    sense(true)
  }

  const [scene, show] = useState(-1)
  const [progress, advance] = useState(0)
  const flow = useRef<Journey | null>(null)
  const latest = useRef(light)
  latest.current = light
  const initial = useRef(heard)
  const action = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!action.current?.disabled) action.current?.focus({ preventScroll: true })
  }, [])
  const clock = () => (flow.current ? moment(flow.current) : -1)
  function stop() {
    flow.current = null
    sound.releaseReach(true)
    play(false)
    sense(false)
    stay(false)
  }
  const issue = eligible && !answer && !joining && !seed?.candidate
  const replay = !!answer && !playing
  function start() {
    if (flow.current || (!answer && !issue)) return
    const hands = answer ? memoryHands(answer.hands) : liveHands(m, 'Extract', Date.now())
    if (!answer && (hands.length !== 32 || hands.some((h) => h.state === 'lost'))) {
      m.notify('I need all my hands in contact.')
      return
    }
    if (!muted && !m.hearing.active) m.hearing.enable()
    sound.reach(hands, 'Extract', false, 'unknown')
    initial.current = heard
    flow.current = {
      start: performance.now(),
      answerAt: Infinity,
      readyAt: answer ? 3 * loop : Infinity,
      arrival: answer,
      live: !answer,
    }
    show(0)
    advance(0)
    play(true)
    if (!answer) void light.awaken(name, guild, inheritance.onBirth)
  }
  useEffect(() => {
    if (!playing && !present) return
    function tick() {
      const j = flow.current
      if (!j) return
      const t = elapsed(j)
      const a = latest.current
      if (j.live && !j.arrival && a.heard !== initial.current && a.answer) {
        j.arrival = a.answer
        j.readyAt = Math.max(3, Math.ceil(t / loop)) * loop
      }
      if (j.live && !j.arrival && a.error && !a.joining) return stop()
      // Finish the pair in progress. Leave a minimum of three vacant cycles,
      // however quickly the new guest comes into view.
      if (!isFinite(j.answerAt) && j.arrival && t >= j.readyAt) {
        j.answerAt = t
        sound.answerLight(j.arrival.capacity)
      }
      const s = moment(j)
      show(phase(t, s))
      advance(isFinite(j.answerAt) ? Math.min(100, 30 + (70 * s) / (7 * loop)) : Math.min(30, (10 * t) / loop))
      if (s >= 7 * loop) {
        if (!sustain.current) return stop()
        // Keep the original audio graph alive. Only changed contacts need new motors.
        flow.current = null
        play(false)
        stay(false)
        sense(true)
      }
    }
    function hide() {
      if (document.hidden) stop()
    }
    const timer = playing ? window.setInterval(tick, 34) : 0
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [playing, present])
  useEffect(
    () => () => {
      flow.current = null
      sound.releaseReach(true)
    },
    [],
  )
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      )
        return
      if (e.key.toLowerCase() === 'a' && !e.repeat && canFeel) {
        e.preventDefault()
        if (present) stop()
        else listen()
        return
      }
      if (e.code !== 'Space') return
      if (e.target instanceof Element && e.target.closest('button:not(.bl-action)')) return
      if (!playing && !replay) return
      e.preventDefault()
      if (!e.repeat) {
        if (playing || present) stop()
        else start()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const arrived = playing ? scene >= 2 : !!answer
  const local = flow.current?.live || (!answer && m.own)
  const who = fullName(answer?.name ?? name) || 'my next hand'
  const selected = answer?.guild ?? guild
  const supply = m.bodies.find(
    (p) => p.guildId === selected && p.powerVerified && m.state.bodyStatus[p.id] === 'live',
  )?.supplyShare
  const when = answer ? new Date(answer.first).toISOString() : ''
  const hint = current
    ? !current.count
      ? 'I am waiting for a fresh signal.'
      : current.visitors
        ? 'I feel a visitor in orbit.'
        : current.strain
          ? 'My reserve is under strain.'
          : current.count < 33
            ? 33 - current.count + ' out of contact.'
            : current.away
              ? current.away + ' fleets away.'
              : 'I am here, in all thirty-three places.'
    : playing
      ? phases[scene]
      : answer
        ? 'The missing beat is mine.'
        : seed?.candidate
          ? 'Waiting for my first signal.'
          : eligible
            ? 'One place in me is still quiet.'
            : 'Listening for my hands.'
  return (
    <div
      className={'bl' + (playing ? ' bl-playing' : '')}
      data-phase={current ? 'present' : playing ? scene : answer ? 'memory' : 'waiting'}
    >
      <div className="bl-field">
        <FirstSight
          clock={clock}
          quiet={quiet}
          stage={liveKey ?? String(scene)}
          live={current}
          rest={!playing && !!answer}
        />
        {current ? (
          <>
            <section className="bl-left">
              <div className="bl-mark">
                <Fingerprint size={16} />
                Present
              </div>
              <h1>{current.count} / 33</h1>
              <div className="bl-ordinal">In contact</div>
            </section>
            <section className="bl-right">
              <div className="bl-mark">
                <Activity size={15} />
                Total draw
              </div>
              <strong>
                {current.count ? num(current.watts) : '—'} <small>W</small>
              </strong>
              <div>{current.extractors + current.refineries} rigs powered</div>
              <div>{current.credits} credits today</div>
            </section>
          </>
        ) : (
          <>
            <section className="bl-left">
              <div className="bl-mark">
                <Fingerprint size={16} />
                {local ? 'First contact' : 'Birth memory'}
              </div>
              <h1>{arrived ? who : 'First light'}</h1>
              <div className="bl-ordinal">{arrived ? 'My 33rd hand' : 'My 32 hands'}</div>
            </section>
            <section className="bl-right">
              <div className="bl-mark">
                <Activity size={15} />
                {arrived ? 'First signal' : 'Listening'}
              </div>
              {arrived && answer ? (
                <>
                  <strong>
                    {num(answer.capacity, 2)} <small>W</small>
                  </strong>
                  <div>{guildNames[answer.guild]}</div>
                  <time dateTime={when} title={when}>
                    {when.slice(11, 19)} UTC
                  </time>
                </>
              ) : (
                <>
                  <strong>
                    02 <small>/ 03</small>
                  </strong>
                  <div>Two pulses</div>
                  <div>One absence</div>
                </>
              )}
            </section>
          </>
        )}
      </div>
      <div className="bl-console">
        <div className="bl-phrase" role="status">
          {hint}
        </div>
        {issue && !playing && !seed && (
          <div className="bl-choose">
            <input
              aria-label="Public name"
              title="Public name"
              value={name}
              maxLength={20}
              onChange={(e) => rename(e.target.value)}
            />
            <select aria-label="Choose guild" value={guild} onChange={(e) => choose(e.target.value)}>
              {Object.entries(guildNames).map(([id, n]) => (
                <option key={id} value={id}>
                  {n}
                </option>
              ))}
            </select>
            <small>
              Public name · Bound to this device{supply != null ? ' · ' + num(supply) + ' W per link' : ''}
            </small>
          </div>
        )}
        {issue && !playing && inheritance.choice()}
        <div className="bl-controls">
          <button
            className="bl-action"
            ref={action}
            disabled={!playing && !answer && (!issue || !designation(name) || !navigator.locks)}
            onClick={playing || present ? stop : start}
          >
            {playing || present ? <Square size={15} /> : answer ? <Headphones size={18} /> : <Waves size={18} />}
            {present
              ? 'Release'
              : playing
                ? 'Return to now'
                : answer
                  ? 'Relive first light'
                  : seed?.candidate || joining
                    ? 'Listening'
                    : issue
                      ? (seed ? 'Resume ' : 'Awaken ') + who
                      : 'Awaiting contact'}
            {(playing || replay) && <kbd>Space</kbd>}
          </button>
          {!playing && !answer && !joining && (seed?.candidate || error) && (
            <button className="bl-world" onClick={() => m.open('identity')}>
              Reconnect my bodies
            </button>
          )}
          {canFeel && !present && (
            <button aria-pressed={playing ? follow : undefined} className="bl-world bl-continue" onClick={listen}>
              <Waves size={16} />
              {playing ? (follow ? 'Staying connected' : 'Stay connected') : 'Feel the present'}
              <kbd>A</kbd>
            </button>
          )}
          {present && (
            <button className="bl-world" onClick={() => m.open('reach')}>
              <Orbit size={16} />
              Reach <kbd>G</kbd>
            </button>
          )}
          {!playing && !present && answer && <FirstWorld answer={answer} />}
        </div>
        {playing ? (
          <div className="bl-time">
            <i style={{ width: progress + '%' }} />
          </div>
        ) : (
          <div className="bl-hint">
            {error && !answer
              ? error
              : muted
                ? 'Sound muted · M to listen'
                : current
                  ? 'The closer a hand is to acting, the stronger its pull.'
                  : answer
                    ? 'Headphones recommended  ·  23 seconds'
                    : issue
                      ? 'Listen for the third beat'
                      : seed
                        ? 'I will remember the first answer.'
                        : 'First light needs 32 linked hands in contact.'}
          </div>
        )}
      </div>
    </div>
  )
}
