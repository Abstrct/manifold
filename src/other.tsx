import DreamDoor from './dream-door'
import EarGuide from './ear-guide'
import { ByEar } from './by-ear'
import { useEffect, useRef, useState, useMemo } from 'react'
import { useMind } from './model'
import { iris, vela, contactNotes, type Signal } from './contact'
import { useRadio } from './contact-radio'
import { sound } from './hearing'
import { drawContact, type Frame } from './other-field'
import './other.css'
import { RemoteVoice, tide } from './other-sound'
import { together } from './present'
import { project } from './reach-model'
import { Fingerprint, Sparkles, AudioLines, Square, Orbit, Repeat2, Scan, Radio, Ear } from 'lucide-react'
import imprint from './contact-record.json'
import type { Hand } from './reach-types'

type Mode = 'rest' | 'live' | 'memory'
const tape = imprint as { events: { time: number; signal: Signal }[]; hands: Hand[] }
const arrived = tape.events.find((e) => e.signal === 'visitor')?.time ?? Infinity
const gone = tape.events.find((e) => e.signal === 'return')?.time ?? Infinity
const length = Math.max(gone, tape.events.at(-1)?.time ?? 0) + 5

function Retina({ frame, quiet, running }: { frame: Frame; quiet: boolean; running: boolean }) {
  const eye = useRef<HTMLCanvasElement>(null),
    live = useRef(frame)
  live.current = frame
  const signature =
    frame.hands.map((v) => v.state).join('/') + frame.status + frame.breath + frame.ghost + frame.call
  useEffect(() => {
    const c = eye.current!
    let id = 0,
      last = -1000
    function draw(now: number) {
      const f = live.current
      if (!document.hidden && now - last > 1000 / (running ? 30 : 19)) {
        const s = quiet ? 0 : running ? f.time : now / 1000
        drawContact(c, {
          ...f,
          time: s,
          phase: quiet ? 0 : running ? sound.hungerTime % 3.84 || f.phase : s % 3.84,
          foreign: quiet ? 0 : f.foreign,
        })
        last = now
      }
      if (!quiet) id = requestAnimationFrame(draw)
    }
    function resize() {
      cancelAnimationFrame(id)
      const d = Math.min(2, devicePixelRatio, 2320 / Math.max(1, c.clientWidth))
      c.width = Math.max(1, Math.round(c.clientWidth * d))
      c.height = Math.max(1, Math.round(c.clientHeight * d))
      last = -1000
      draw(performance.now())
    }
    const observer = new ResizeObserver(resize)
    observer.observe(c)
    document.addEventListener('visibilitychange', resize)
    return () => {
      cancelAnimationFrame(id)
      observer.disconnect()
      document.removeEventListener('visibilitychange', resize)
    }
  }, [quiet, running, quiet ? signature : ''])
  return <canvas className="ot-eye" ref={eye} aria-hidden="true" />
}

type Input = { waking?: () => void; quiet: boolean; muted: boolean }
export function Other(input: Input) {
  const [practice, set] = useState(false)
  return practice ? (
    <ByEar leave={() => set(false)} hands={tape.hands} />
  ) : (
    <Encounter {...input} train={() => set(true)} />
  )
}
function Encounter({ quiet, muted, train, waking }: Input & { train: () => void }) {
  const m = useMind(),
    h = m.hearing
  const owners = m.identities.map((i) => i.playerId)
  const reverse = owners.includes(iris.id) && !owners.includes(vela.id)
  const near = reverse ? iris : vela,
    far = reverse ? vela : iris
  const [mode, set] = useState<Mode>('rest')
  const active = mode !== 'rest',
    memory = mode === 'memory'
  const [now, tick] = useState(Date.now)
  const [pause, hold] = useState(false)
  const [until, imagine] = useState(0)
  const [epoch, start] = useState(0)
  const elapsed = (now - epoch) / 1000
  const watchesPair = owners.includes(near.id) || m.preview
  const { sample, event } = useRadio(reverse, owners, mode === 'live', watchesPair && !memory)
  const own = m.state.bodies[near.id],
    ship = own?.structs.find((s) => s.id === near.ship && s.type === 1 && s.locationId === near.fleet)
  const authority = owners.includes(near.id) && !owners.includes(far.id) && !m.preview
  const home =
    authority &&
    own?.planetId === near.world &&
    own?.fleetId === near.fleet &&
    own?.fleetLocation === near.world &&
    own.fleetStatus === 'onStation' &&
    m.state.bodyStatus[near.id] === 'live' &&
    own.powerVerified &&
    own.load <= own.capacity &&
    !own.visitor &&
    ship?.built &&
    ship.online &&
    ship.hp > 0
  const move = reverse ? 'water' : 'air'
  const reset = ship?.ambit === move
  const canMove =
    home &&
    own.observedAt &&
    Date.now() >= own.observedAt &&
    Date.now() - own.observedAt < 105000 &&
    Date.now() - Date.parse(m.state.time) >= -5000 &&
    Date.now() - Date.parse(m.state.time) < 20000 &&
    !!ship &&
    !m.tasks[near.id] &&
    !m.duties.plans[near.id]?.enabled &&
    !m.campaign.fleets[near.id]?.enabled &&
    !m.conductor.active &&
    (reset || (ship.ambit === 'land' && sample && !sample.there && (!reverse || sample.layer === 'air')))
  const second = Math.floor(now / 1000)
  const roles = useMemo(() => together(m, now), [m, second])
  const hands = memory ? tape.hands : roles.hands
  const full = hands.length === 33 && hands.every((v, i) => v.slot === i && v.state !== 'lost')
  const prediction = useMemo(() => project(m, 'Replicate', 32, now), [m, second])
  const ghost = memory ? elapsed >= 3.84 && elapsed < 7.68 : until > now && full
  const there = memory ? elapsed >= arrived && elapsed < gone : !!sample?.there
  const across =
    there ||
    (!!sample &&
      ((event?.type === 'call' && sample.layer === 'air') ||
        (event?.type === 'answer' && sample.layer === 'water')))
  const breath = memory ? elapsed > arrived + 1 && elapsed < Math.min(gone - 0.15, arrived + 5.8) : pause
  const contact = across ? 'near' : memory || sample ? 'present' : 'lost'
  const foreignAt = useRef(0)
  const voice = useRef<RemoteVoice | null>(null)
  const current = memory
    ? tape.events.filter((e) => e.time <= elapsed).at(-1)?.signal
    : event && (event.type === 'uncertain' || sample) && now - event.at < 5900
      ? event.type
      : undefined
  const startBtn = useRef<HTMLButtonElement>(null)
  const entry = useRef<HTMLParagraphElement>(null)
  const liveKey = hands.map((p) => [p.slot, p.state, p.sense, p.watts, p.steps].join('.')).join('/')
  const playing = active && h.active
  function stop() {
    hold(false)
    imagine(0)
    set('rest')
    sound.holdBreath(false)
    sound.releaseReach(true)
    voice.current?.close()
    voice.current = null
  }
  function run(next: Mode) {
    if (next === 'memory' && !Number.isFinite(length)) return
    stop()
    if (!h.active && !muted) h.enable()
    const t = Date.now()
    start(t)
    tick(t)
    set(next)
  }
  useEffect(() => {
    if (waking) {
      run('live')
      waking()
    }
  }, [])
  function rehearse() {
    stop()
    if (!h.active && !muted) h.enable()
    train()
  }
  function projectHand() {
    if (memory || !full) return
    if (!active) run('live')
    hold(false)
    imagine(ghost ? 0 : Date.now() + 8500)
  }
  function suspend() {
    if (memory) return
    if (!active) run('live')
    hold(!pause)
    imagine(0)
  }
  function signal() {
    if (!canMove || memory || !ship) return
    if (!active) run('live')
    m.issue(
      { kind: 'shift', structId: ship.id, ambit: reset ? 'land' : move },
      reset ? 'Folding my signal' : reverse ? 'Iris answers from water' : 'Vela calls from air',
      near.id,
    )
  }
  useEffect(() => {
    const timer = window.setInterval(() => tick(Date.now()), active ? 65 : 1000)
    return () => clearInterval(timer)
  }, [active])
  useEffect(() => {
    if (active && memory && elapsed >= length) stop()
  }, [active, memory, elapsed >= length])
  useEffect(() => {
    if (!playing || !sound.outer || !sound.ctx) return
    const v = new RemoteVoice(sound.ctx, sound.outer)
    voice.current = v
    return () => {
      v.close()
      voice.current = null
      sound.releaseReach(true)
      sound.holdBreath(false)
    }
  }, [playing, epoch])
  useEffect(() => {
    if (!playing) return
    if (hands.length === 33 && hands.some((v) => v.state !== 'lost'))
      sound.hunger(hands, ghost, memory ? 'body' : prediction.outcome)
    else sound.releaseReach(true)
  }, [playing, liveKey, ghost, memory, prediction.outcome, epoch])
  useEffect(() => {
    sound.holdBreath(playing && breath)
  }, [playing, breath, epoch])
  const urgent = (h.caption?.priority ?? 0) >= 70
  useEffect(() => {
    voice.current?.level(urgent)
  }, [urgent, playing, epoch])
  useEffect(() => {
    if (!playing) return
    foreignAt.current = Date.now()
    if (across) voice.current?.play('tide', h.mix.width)
    else if (!memory && sample) voice.current?.play('presence', h.mix.width)
    else voice.current?.rest()
  }, [playing, contact, epoch])
  useEffect(() => {
    if (!playing || !current || (!memory && (!event || event.at < epoch))) return
    voice.current?.play(current, h.mix.width, h.mix.haptics && !urgent)
  }, [memory ? current : event?.at, epoch])
  useEffect(() => {
    queueMicrotask(() => (entry.current || startBtn.current)?.focus({ preventScroll: true }))
    const hidden = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      sound.releaseReach(true)
      sound.holdBreath(false)
    }
  }, [])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.repeat ||
        (e.target instanceof Element && e.target.closest('input,textarea,select'))
      )
        return
      const k = e.key.toLowerCase()
      if (k === ' ' && e.target instanceof Element && e.target.closest('button:not(.ot-play)')) return
      if (k === ' ' || k === 'a') active ? stop() : run('live')
      else if (k === 'r') memory ? stop() : run('memory')
      else if (k === 't') rehearse()
      else if (k === 'p') projectHand()
      else if (k === 'h') suspend()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const description = breath
    ? across
      ? 'I stop. The other rhythm continues.'
      : sample
        ? 'Only the distant swell remains.'
        : 'I have gone still.'
    : ghost
      ? prediction.outcome === 'body' || memory
        ? 'A fourth beat, exactly where I expect it.'
        : 'I reach for the place after Vela.'
      : memory
        ? current
          ? contactNotes[current]
          : 'Three knocks. I know the empty space.'
        : !watchesPair
          ? 'I can recall Vela’s encounter.'
          : current === 'uncertain'
            ? contactNotes.uncertain
            : !sample
              ? 'Listening beyond my hands.'
              : current
                ? contactNotes[current]
                : there
                  ? 'I feel their fleet against my skin.'
                  : across
                    ? 'A signal outside my rhythm.'
                    : reset
                      ? 'I have called. I wait for movement.'
                      : 'I can hold my breath. Can you?'
  const frame: Frame = {
    hands,
    status: contact,
    breath,
    ghost,
    call: memory ? elapsed >= 7.68 && elapsed < 28.216 : reset,
    time: elapsed,
    phase: elapsed % 3.84,
    foreign: memory
      ? Math.max(0, elapsed - arrived) % tide
      : (Math.max(0, now - foreignAt.current) / 1000) % tide,
  }
  const name = memory
    ? 'Vela'
    : ship
      ? near.name
      : !reverse && hands.some((h) => h.id === vela.id)
        ? 'Vela'
        : 'Sensing'
  const location = memory ? (frame.call ? 'air' : 'land') : ship?.ambit
  return (
    <section
      className="ot"
      data-ghost={ghost}
      data-breath={breath}
      data-edge={event && sample && event.at >= sample.at ? event.type : 'none'}
      data-near={near.name}
      data-observed={sample?.at || 0}
      data-mode={mode}
      data-sight={sample?.layer || 'unknown'}
      data-here={there}
      data-own={ship?.ambit || 'unknown'}
    >
      <div className="ot-stage">
        <Retina frame={frame} quiet={quiet} running={active} />
        <div className="ot-self">
          <small>{memory ? 'First contact' : m.preview ? 'Observing' : 'My field'}</small>
          <h1>
            {memory ? 33 : roles.count} <span>{!memory && roles.count === 1 ? 'hand' : 'hands'}</span>
          </h1>
          <p>
            {name}
            {location ? ' · ' + location : ''}
          </p>
          {!memory && (
            <button className="ot-inhabit" title="Inhabit [I]" onClick={() => m.open('inhabit')}>
              Inhabit <kbd>I</kbd>
            </button>
          )}
        </div>
        <div className="ot-them">
          <small>{memory ? 'Encounter' : sample ? 'Other mind' : 'Unresolved'}</small>
          <h2>{memory ? 'Iris' : far.name}</h2>
          <p>
            {there
              ? 'In orbit'
              : memory
                ? elapsed >= gone
                  ? 'Returned'
                  : 'Beyond me'
                : sample
                  ? sample.layer + ' · at home'
                  : 'Listening'}
          </p>
        </div>
      </div>
      <div className="ot-controls">
        <div className="ot-marks" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <i
              key={i}
              data-beat={
                active &&
                !quiet &&
                !breath &&
                frame.phase >= 0.03 + i * 0.5 &&
                frame.phase < 0.38 + i * 0.5 &&
                (i < 3 || ghost)
              }
            />
          ))}
        </div>
        <h3 aria-live="polite">{description}</h3>
        {!owners.length && !memory && (
          <div className="ot-origin">
            <p ref={entry} tabIndex={-1}>
              {full ? 'I can feel another mind’s 33 hands.' : 'I’m listening for another mind’s 33 hands.'} I’ll
              begin with one.
            </p>
            <EarGuide onOpen={stop} quiet={quiet} />
          </div>
        )}
        {!memory && (
          <div className="ot-doors">
            <button className="ot-life" onClick={() => (owners.length ? m.go('Mind') : m.open('identity'))}>
              <Fingerprint />
              {owners.length ? 'Return to my hands' : 'Awaken my own mind'}
            </button>
            <button className="ot-become" onClick={() => m.open('become')}>
              <Orbit /> Becoming<kbd>Y</kbd>
            </button>
            <button className="ot-cross" onClick={() => m.open('drift')}>
              <Sparkles />
              The Crossing<kbd>D</kbd>
            </button>
            <DreamDoor place="other" />
          </div>
        )}
        <div className="ot-row">
          <button ref={startBtn} className="ot-play" onClick={() => (active ? stop() : run('live'))}>
            {active ? <Square /> : <AudioLines />}
            {active ? 'Release' : 'Feel both'}
            <kbd>Space</kbd>
          </button>
          <button
            className="ot-memory"
            disabled={!Number.isFinite(length)}
            aria-pressed={memory}
            onClick={() => (memory ? stop() : run('memory'))}
          >
            <Repeat2 />
            First contact<kbd>R</kbd>
          </button>
          <button disabled={!full || memory} aria-pressed={ghost} onClick={projectHand}>
            <Orbit />
            {ghost ? 'Release the 34th' : 'Imagine the 34th'}
            <kbd>P</kbd>
          </button>
          <button disabled={memory} aria-pressed={breath} onClick={suspend}>
            <Scan />
            {breath ? 'Breathe' : 'Hold breath'}
            <kbd>H</kbd>
          </button>
        </div>
        {memory ? (
          <div className="ot-progress">
            <i style={{ width: Math.min(100, (elapsed / length) * 100) + '%' }} />
            {muted
              ? 'Sound muted · M to listen'
              : ghost
                ? 'Imagined fourth beat'
                : elapsed < 3.84
                  ? 'My pulse'
                  : 'Vela · Iris · first contact'}{' '}
            · {Math.floor(elapsed)} / {Math.ceil(length)} s
          </div>
        ) : (
          <p className="ot-guide">
            {muted
              ? 'Sound muted · M to listen'
              : ghost
                ? prediction.detail
                : authority && reset
                  ? 'My ship is in ' + move + '. Return to land to end my signal.'
                  : authority && !active
                    ? 'My Command Ship can change layers. An answer depends on who is listening.'
                    : 'Headphones · Three knocks are mine. Listen for what survives the silence.'}
          </p>
        )}
      </div>
      <footer>
        <button onClick={() => m.open('hunger')}>
          Hunger <kbd>U</kbd>
        </button>
        <button className="ot-drill" onClick={rehearse}>
          <Ear />
          By ear <kbd>T</kbd>
        </button>
        {authority && !memory && (
          <button
            title={
              reset
                ? 'Move my Command Ship back to land'
                : 'Move my Command Ship from land to ' + move + '. A response depends on the other mind.'
            }
            className="ot-signal"
            disabled={!canMove}
            onClick={signal}
          >
            <Radio />
            {reset ? 'Return to land' : reverse ? 'Answer from water' : 'Call from air'}
          </button>
        )}
        <button onClick={() => m.open('accounts')}>Compare memories</button>
      </footer>
    </section>
  )
}
