import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AudioLines,
  ChevronDown,
  EyeClosed,
  History,
  Moon,
  Pause,
  Sparkles,
  Sunrise,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { canDream } from './conductor'
import { dreamVoices, type DreamMoment, type DreamLog } from './dream-log'
import { distillNight, morningLimit, passageLimit, signed, summarizeNight } from './dream-memory'
import { DreamNights, duration } from './dream-nights'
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
function totals(log: DreamLog) {
  const s = summarizeNight(log)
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
    s.losses && (s.partialLosses ? '≥ ' : '') + s.losses + (s.losses === 1 ? ' Struct lost' : ' Structs lost'),
    s.overloaded && s.overloaded + ' over capacity',
    s.interruptions && s.interruptions + ' interrupted',
    s.unanswered && s.unanswered + ' unconfirmed',
    s.waiting && s.waiting + ' ready at the end',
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
    detail: !h.live
      ? 'No final reading.'
      : h.evidence && !h.evidence.powerKnown
        ? 'Power uncertain.'
        : h.load + ' of ' + h.capacity + ' W drawn',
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
  const [brief, setBrief] = useState(false)
  const [browsing, browse] = useState(false)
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
  const passages = useMemo(() => (morning ? distillNight(log) : []), [morning, log])
  const length = brief ? passages.length : tape.length
  const moment = brief ? undefined : tape[cursor]
  const passage = brief ? passages[cursor] : undefined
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
  }, [mode, dark, log?.started])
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
    resetPlayback()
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
  function pause() {
    play(false)
    h.stop()
    sound.dream([])
  }
  function rewind() {
    pause()
    setBrief(false)
    select(-1)
    expand(false)
  }
  function resetPlayback() {
    rewind()
    setNarrate(false)
    browse(false)
  }
  useEffect(() => {
    // Another window can forget a memory while I'm listening to it.
    if (!log && (brief || playing || narrate || cursor !== -1 || open)) resetPlayback()
    if (browsing && !watch.nights.length) browse(false)
  }, [log?.started, watch.nights.length])
  function review(record: DreamLog) {
    resetPlayback()
    watch.review(record)
  }
  function recall(i: number, fast = brief) {
    select(i)
    if (fast) return
    const beat = tape[i]
    if (beat && !muted && beat.slot >= 0) sound.dreamRecall(beat.slot, beat.state)
  }
  function firstLight() {
    rewind()
    if (brief) return
    if (!muted) enable()
    setBrief(true)
    select(0)
    play(true)
  }
  function replay() {
    if (playing) return pause()
    if (!muted) enable()
    recall(cursor >= 0 && cursor < length - 1 ? cursor + 1 : 0)
    play(true)
  }
  useEffect(() => {
    if (!playing || (!moment && !passage)) return
    let done = false
    let voiced = false
    let timer: number | undefined
    function advance() {
      if (done) return
      done = true
      if (cursor + 1 >= length) play(false)
      else recall(cursor + 1)
    }
    const reading = moment
      ? moment.kind === 'last'
        ? logName(moment) + '. ' + moment.title + '.'
        : time(moment.at) + '. ' + logName(moment) + '. ' + moment.title + '. ' + moment.detail
      : passage!.spoken
    if (!muted && passage?.lead) sound.dreamRecall(passage.lead.slot, passage.lead.state)
    function finishVoice() {
      if (done || voiced) return
      voiced = true
      window.clearTimeout(timer)
      if (!passage || cursor + 1 < length) return advance()
      sound.hush()
      sound.dream(passage.voices)
      timer = window.setTimeout(advance, 3900)
    }
    const spoken = narrate && !muted && sound.nameMemory(reading, finishVoice)
    if (passage && !muted && !spoken) sound.dream(passage.voices)
    if (!spoken)
      timer = window.setTimeout(
        advance,
        passage ? 3900 : moment?.kind === 'last' ? 920 : moment?.slot === -1 ? 2400 : 1650,
      )
    else if (passage && !voiced) timer = window.setTimeout(finishVoice, passageLimit)
    return () => {
      done = true
      window.clearTimeout(timer)
      if (spoken) sound.hush()
      if (passage) sound.dream([])
    }
  }, [playing, cursor, moment, passage, muted, narrate])
  useEffect(() => {
    if (!playing || !brief) return
    const timer = window.setTimeout(pause, morningLimit)
    return () => window.clearTimeout(timer)
  }, [brief, playing])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.repeat || e.altKey || e.metaKey || e.ctrlKey) return
      if (e.shiftKey && e.key.toLowerCase() === 'x') {
        e.preventDefault()
        if (running || pending) wake()
        if (morning) pause()
        m.stopAll()
        return
      }
      if (browsing && watch.nights.length) return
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
      if (e.key.toLowerCase() === 'b' && morning) firstLight()
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        if (running) shade(true)
        if (morning && length) replay()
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
    watch.error ||
    (watch.volatile ? 'I can only remember this watch until the next one starts or this page closes.' : message)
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
      <DreamSky voices={voices} focus={moment?.slot} chorus={passage?.voices} quiet={quiet} dawn={morning} />
      <div className="dm-controls">
        <div className="dm-kicker">
          {morning ? (
            <>
              {time(started)} — {time(log.last)} · {duration(log.last - started)} span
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
            <div className="dm-report" aria-live={narrate ? 'off' : 'polite'} aria-atomic="true">
              {passage ? (
                <>
                  <p>{passage.title}</p>
                  <span>{passage.detail}</span>
                </>
              ) : moment ? (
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
              <button className="dm-primary" disabled={!length} onClick={replay}>
                {playing ? <Pause /> : <AudioLines />}
                {playing
                  ? 'Pause'
                  : cursor >= 0 && cursor < length - 1
                    ? 'Continue'
                    : brief
                      ? 'Feel it again'
                      : 'Feel the night'}
              </button>
              <button title="Short memory [B]" onClick={firstLight}>
                {brief ? <History /> : <Sparkles />}
                {brief ? 'Full memory' : 'Under a minute'}
              </button>
              <button
                onClick={() => {
                  resetPlayback()
                  watch.reset()
                }}
              >
                <Moon />
                Dream again
              </button>
            </div>
            <div className="dm-scrub">
              <span>
                {Math.max(0, cursor + 1)} / {length}
              </span>
              <input
                aria-label="Night memory"
                type="range"
                min={0}
                max={length}
                value={cursor + 1}
                onChange={(e) => {
                  pause()
                  if (!muted) enable()
                  const position = Number(e.target.value) - 1
                  recall(position)
                  const lead = brief && passages[position]?.lead
                  if (!muted && lead) sound.dreamRecall(lead.slot, lead.state)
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
              {log.working ? 'On duty' : 'Listening only'} · {new Date(started).toLocaleDateString()} ·{' '}
              {brief
                ? 'One feeling at a time, then all my hands together.'
                : 'Changes in order, then each hand’s last signal.'}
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
                    aria-current={!brief && i === cursor}
                    onClick={() => {
                      pause()
                      setBrief(false)
                      if (!muted) enable()
                      recall(i, false)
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
          </>
        )}
        {!running && watch.saved && (
          <div className="dm-remember">
            {!morning && (
              <button className="dm-last" disabled={pending} onClick={() => review(watch.saved)}>
                <History size={17} />
                Last dream · {time(watch.saved.started)}
              </button>
            )}
            <button
              className="dm-browse"
              disabled={pending}
              onClick={() => {
                pause()
                browse(true)
              }}
            >
              {morning && <History size={17} />}
              Nights in memory · {watch.nights.length}
            </button>
          </div>
        )}
        {browsing && !running && watch.saved && (
          <DreamNights
            nights={watch.nights}
            initial={log?.started}
            pending={pending}
            error={watch.error}
            dismiss={() => browse(false)}
            review={review}
            forget={async (started) => {
              const done = await watch.forget(started)
              if (done && (started === undefined || log?.started === started)) resetPlayback()
              return done
            }}
          />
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
