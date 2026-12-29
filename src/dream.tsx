import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AudioLines,
  ChevronDown,
  EyeClosed,
  History,
  Moon,
  Pause,
  Sunrise,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { canDream } from './conductor'
import { dreamSummary, dreamVoices, type DreamMoment, type DreamLog } from './dream-log'
import { useDreamWatch, useDreamWake } from './dream-watch'
import { DreamSky } from './dream-sky'
import { localVoice, sound } from './hearing'
import { useMind } from './model'
import './dream.css'

const names = {
  mine: 'Extracting ore',
  refine: 'Refining ore',
  build: 'Frame in progress',
  blocked: 'Power uncertain or short',
  ready: 'Ready',
  rest: 'At rest',
  visitor: 'A visitor at home',
  lost: 'Out of reach',
  credit: 'Work credited',
}
const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
function duration(ms: number) {
  const minutes = Math.floor(ms / 60000)
  if (minutes < 1) return Math.floor(ms / 1000) + 's'
  return (minutes >= 60 ? Math.floor(minutes / 60) + 'h ' : '') + (minutes % 60) + 'm'
}
const signed = (n: number) => (n > 0 ? '+' : '') + n

function totals(log: DreamLog) {
  const s = dreamSummary(log)
  return [
    s.starts && s.starts + (s.starts === 1 ? ' task begun' : ' tasks begun'),
    s.mine && s.mine + (s.mine === 1 ? ' mining step' : ' mining steps'),
    s.refine && s.refine + (s.refine === 1 ? ' refining step' : ' refining steps'),
    s.builds && s.builds + ' assembled',
    s.ore && signed(s.ore) + ' ore',
    s.alpha && signed(s.alpha) + ' g Alpha',
    s.visits && s.visits + ' visits',
    s.raids && s.raids + ' raid reports',
    s.damage && s.damage + ' hull lost',
    s.interruptions && s.interruptions + ' interrupted',
    s.gaps && s.gaps + ' lost signals',
  ]
    .filter(Boolean)
    .join(' · ')
}
function memory(log: DreamLog) {
  // End on every bearing, even the ones that quietly held their ground.
  const roll: DreamMoment[] = log.hands.map((h) => ({
    slot: h.slot,
    playerId: h.playerId,
    state: h.state,
    kind: 'last',
    at: log.last,
    title: names[h.state],
    detail: h.live ? h.load + ' of ' + h.capacity + ' W drawn' : 'No final reading.',
  }))
  return [...log.moments, ...roll]
}

type Props = { quiet: boolean; muted: boolean; message: string }
export default function Dream({ quiet, muted, message }: Props) {
  const m = useMind(),
    h = m.hearing
  const watch = useDreamWatch()
  const { log, pending } = watch
  const running = !!log && !log.ended
  const morning = !!log?.ended
  const owned = !!m.identities.length && !m.preview
  const voices = log?.hands ?? (owned || m.preview ? dreamVoices(m) : [])
  const live = voices.filter((v) => v.state !== 'lost').length
  const ready = owned && !m.conductor.active && canDream(m)
  const [minutes, setMinutes] = useState(480)
  const [keep, setKeep] = useState(false)
  const [dark, shade] = useState(false)
  const [cursor, select] = useState(-1)
  const [playing, play] = useState(false)
  const [narrate, setNarrate] = useState(false)
  const [hasVoice, setVoice] = useState(false)
  useEffect(() => {
    if (!morning) return
    const refresh = () => setVoice(!!localVoice())
    refresh()
    window.speechSynthesis?.addEventListener?.('voiceschanged', refresh)
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', refresh)
  }, [morning])
  const [open, expand] = useState(false)
  const [touch, bump] = useState(0)
  const mac = !!window.manifoldAwake
  const held = useDreamWake(keep && running ? log.until : 0)
  const tape = useMemo(() => (morning ? memory(log) : []), [morning, log])
  const moment = tape[cursor]
  const title = useRef<HTMLHeadingElement>(null)
  const beganWithSound = useRef(h.active)
  const ownedSound = useRef(false)
  const level = h.mix.level
  const mode = morning ? 'dawn' : running ? 'night' : 'evening'
  const logName = (e: DreamMoment) => log?.hands.find((v) => v.slot === e.slot)?.name || 'All hands'

  useEffect(() => {
    h.stop()
    sound.dream([])
    return () => {
      if (!beganWithSound.current && ownedSound.current) h.patch({ active: false })
      sound.dream(null)
    }
  }, [])
  useEffect(() => {
    if (!dark) {
      window.scrollTo(0, 0)
      title.current?.focus({ preventScroll: true })
    }
  }, [mode, dark])
  useEffect(() => {
    if (!running || dark) return
    const timer = window.setTimeout(() => shade(true), 30000)
    return () => window.clearTimeout(timer)
  }, [running, dark, touch])
  useEffect(() => {
    if (!running) return
    sound.dream(log.hands)
  }, [running, log])
  function enable() {
    ownedSound.current = true
    h.enable()
  }
  function toggle() {
    if (!muted) h.patch({ active: false })
    else enable()
  }
  function begin(work: boolean) {
    if (!muted) enable()
    watch.begin(minutes, work)
  }
  function wake() {
    shade(false)
    watch.finish()
  }
  function leave() {
    if (running || pending) return wake()
    m.open(null)
  }
  function recall(i: number) {
    select(i)
    const beat = tape[i]
    if (beat && !muted && beat.slot >= 0) sound.dreamRecall(beat.slot, beat.state)
  }
  function replay() {
    if (playing) {
      play(false)
      h.stop()
      return
    }
    if (!muted) enable()
    recall(cursor >= 0 && cursor < tape.length - 1 ? cursor + 1 : 0)
    play(true)
  }
  useEffect(() => {
    if (!playing || !moment) return
    function advance() {
      if (cursor + 1 >= tape.length) play(false)
      else recall(cursor + 1)
    }
    const reading =
      moment.kind === 'last'
        ? logName(moment) + '. ' + moment.title + '.'
        : time(moment.at) + '. ' + logName(moment) + '. ' + moment.title + '. ' + moment.detail
    const spoken = narrate && !muted && sound.nameMemory(reading, advance)
    if (spoken) return () => sound.hush()
    const timer = window.setTimeout(advance, moment.kind === 'last' ? 920 : moment.slot < 0 ? 2400 : 1650)
    return () => window.clearTimeout(timer)
  }, [playing, cursor, moment, muted, narrate])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.repeat || e.altKey || e.metaKey || e.ctrlKey) return
      if (e.shiftKey && e.key.toLowerCase() === 'x') {
        e.preventDefault()
        if (running || pending) wake()
        m.stopAll()
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        if (dark && morning) shade(false)
        else leave()
        return
      }
      if (dark && e.key.toLowerCase() === 'm') {
        toggle()
        return
      }
      if (dark) {
        e.preventDefault()
        shade(false)
        return
      }
      if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return
      if (e.key.toLowerCase() === 'm') toggle()
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        if (running) shade(true)
        if (morning && tape.length) replay()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  if (dark)
    return <button className="dm-black" aria-label="Reveal Dreaming" onClick={() => shade(false)} autoFocus />
  const busy = Object.keys(m.tasks).length
  const ongoing = !!(
    busy ||
    m.conductor.active ||
    m.duties.active ||
    m.assembly.frames.length ||
    Object.values(m.campaign.fleets).some((f) => f.enabled)
  )
  const doing = log?.working
  const started = log?.started ?? Date.now()
  const until = log?.until ?? started + minutes * 60000
  const warnings =
    watch.error || (watch.volatile ? 'I can only remember this night while this page stays open.' : message)
  return (
    <div
      className="dream"
      data-phase={mode}
      onPointerDown={() => running && bump((n) => n + 1)}
      onKeyDown={() => running && bump((n) => n + 1)}
    >
      <div className="dm-top">
        <span className="dm-brand">
          <img src="./mark.svg" width="29" height="29" alt="" />
          MANIFOLD
        </span>
        <div className="dm-audio">
          <button onClick={toggle} aria-label="Sound" title="Sound [M]" aria-pressed={!muted}>
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
          <input
            aria-label="Volume"
            type="range"
            min="0"
            max="1"
            step=".01"
            value={level}
            onChange={(e) => {
              const value = Number(e.target.value)
              ownedSound.current = true
              h.patch({ active: !!value, level: value })
            }}
          />
        </div>
        <button
          onClick={leave}
          aria-label={running ? 'End Dreaming' : pending ? 'Cancel' : 'Leave Dreaming'}
          title="Escape"
        >
          <X />
        </button>
      </div>
      <DreamSky voices={voices} focus={moment?.slot} quiet={quiet} dawn={morning} />
      <div className="dm-controls">
        <div className="dm-kicker">
          {morning ? (
            <>
              {time(started)} — {time(log.last)} · {duration(log.last - started)} observed
            </>
          ) : (
            <>
              <i /> {live} / {voices.length} in reach ·{' '}
              {owned ? (running ? (doing ? 'On duty' : 'Listening') : 'My hands') : 'Public chorus'}
            </>
          )}
        </div>
        <h1 tabIndex={-1} ref={title}>
          {morning ? 'First light' : running ? 'I am dreaming.' : 'Dreaming'}
        </h1>
        {morning ? (
          <>
            <div className="dm-report">
              {moment ? (
                <>
                  <p>
                    {time(moment.at)} · {logName(moment)} · {moment.title}
                  </p>
                  <span>{moment.detail}</span>
                </>
              ) : (
                <>
                  <p>
                    {log.moments.length
                      ? 'I remember ' +
                        (log.moments.length + log.discarded) +
                        ' ' +
                        (log.moments.length + log.discarded === 1 ? 'change' : 'changes') +
                        ' across ' +
                        log.hands.length +
                        (log.hands.length === 1 ? ' hand.' : ' hands.')
                      : 'No changes reached me.'}
                  </p>
                  <span>
                    {totals(log) || live + ' of ' + log.hands.length + ' in reach at the last reading.'}
                  </span>
                </>
              )}
            </div>
            {log.interrupted && (
              <p className="dm-warning">The dream broke off. I only know what reached me by {time(log.last)}.</p>
            )}
            <div className="dm-actions">
              <button className="dm-primary" disabled={!tape.length} onClick={replay}>
                {playing ? <Pause /> : <AudioLines />}
                {playing ? 'Pause' : cursor >= 0 && cursor < tape.length - 1 ? 'Continue' : 'Feel the night'}
              </button>
              <button
                onClick={() => {
                  play(false)
                  h.stop()
                  select(-1)
                  expand(false)
                  setNarrate(false)
                  watch.reset()
                }}
              >
                <Moon />
                Dream again
              </button>
            </div>
            <div className="dm-scrub">
              <span>
                {Math.max(0, cursor + 1)} / {tape.length}
              </span>
              <input
                aria-label="Night memory"
                type="range"
                min={0}
                max={tape.length}
                value={cursor + 1}
                onChange={(e) => {
                  play(false)
                  if (!muted) enable()
                  recall(Number(e.target.value) - 1)
                }}
              />
              <button onClick={() => expand(!open)} aria-expanded={open}>
                All moments <ChevronDown size={15} />
              </button>
            </div>
            {hasVoice && (
              <label className="dm-voice">
                <input type="checkbox" checked={narrate} onChange={(e) => setNarrate(e.target.checked)} />
                Speak names and changes during replay
              </label>
            )}
            <p className="dm-small">
              {log.working ? 'On duty' : 'Listening only'} · {new Date(started).toLocaleDateString()} · Changes in
              order, then each hand’s last signal.
              {log.working && (
                <>
                  <br />I stopped unsent work. Some answers may still be on their way.
                </>
              )}
            </p>
            {log.discarded > 0 && (
              <p className="dm-warning">{log.discarded} earlier changes remain in the totals only.</p>
            )}
            {open && (
              <div className="dm-history">
                {tape.map((entry, i) => (
                  <button
                    key={i}
                    aria-current={i === cursor}
                    onClick={() => {
                      play(false)
                      if (!muted) enable()
                      recall(i)
                    }}
                  >
                    <time>{time(entry.at)}</time>
                    <span>
                      {logName(entry)} · {entry.title}
                      <small>{entry.detail}</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </>
        ) : running ? (
          <>
            <p className="dm-line">
              {doing ? (busy ? busy + ' working now.' : 'I’m watching for the next opening.') : 'I’m listening.'}{' '}
              {log.moments.length + log.discarded}{' '}
              {log.moments.length + log.discarded === 1 ? 'change' : 'changes'} remembered.
            </p>
            <div className="dm-actions">
              <button onClick={() => shade(true)} className="dm-primary">
                <EyeClosed />
                Go dark
              </button>
              <button onClick={wake}>
                <Sunrise />
                Wake now
              </button>
            </div>
            <p className="dm-small">
              {!doing && ongoing && (
                <>
                  My existing duties continue when I wake.
                  <br />
                </>
              )}
              Until {time(log.until)} · I’ll go dark after 30 seconds. Tap to return.
              <br />
              {keep
                ? held
                  ? mac
                    ? 'Keeping this Mac awake.'
                    : 'Keeping this screen awake.'
                  : 'Stay with me. I couldn’t keep this device awake.'
                : 'Keep the window open and this device awake.'}
            </p>
          </>
        ) : (
          <>
            <p className="dm-line">
              {!live
                ? 'I’m listening for a live signal.'
                : owned
                  ? 'I can rest in many places at once.'
                  : 'Each hand has a place in the dark.'}
            </p>
            <div className="dm-length">
              <label>
                <Moon size={16} />
                <select
                  aria-label="Dream duration"
                  disabled={pending}
                  value={minutes}
                  onChange={(e) => setMinutes(+e.target.value)}
                >
                  {[1, 15, 30, 60, 240, 360, 480, 600, 720].map((n) => (
                    <option value={n} key={n}>
                      {n < 60 ? n + ' min' : n === 60 ? '1 hour' : n / 60 + ' hours'}
                    </option>
                  ))}
                </select>
              </label>
              <span>until {time(until)}</span>
              {(mac || navigator.wakeLock) && (
                <label>
                  <input
                    type="checkbox"
                    checked={keep}
                    disabled={pending}
                    onChange={(e) => setKeep(e.target.checked)}
                  />
                  Keep {mac ? 'Mac' : 'screen'} awake
                </label>
              )}
            </div>
            <div className="dm-actions">
              {owned && (
                <button className="dm-primary" disabled={!ready || pending} onClick={() => begin(true)}>
                  <Moon />
                  Work &amp; dream
                </button>
              )}
              <button
                className={!owned ? 'dm-primary' : ''}
                disabled={!live || pending}
                onClick={() => begin(false)}
              >
                <AudioLines />
                Listen only
              </button>
            </div>
            <p className="dm-small">
              {owned
                ? ready
                  ? 'I’ll take turns mining, refining and finishing frames. Up to ' +
                    Math.min(2, m.conductor.options.workers) +
                    ' at once.'
                  : ongoing
                    ? 'Listening leaves my existing duties running.'
                    : 'I need a fresh signal and a free watch to take on work.'
                : 'I can hear these hands. Only their own mind can give them work.'}
              <br />
              Keep this window open and your device awake. {mac ? 'Leave the lid up.' : ''}
            </p>
            {watch.saved && (
              <button className="dm-last" disabled={pending} onClick={watch.review}>
                <History size={17} />
                Last dream · {time(watch.saved.started)}
              </button>
            )}
          </>
        )}
        {warnings && (
          <p role="status" className="dm-warning">
            {warnings}
          </p>
        )}
      </div>
    </div>
  )
}
