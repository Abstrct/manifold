import { tides, type NightCue } from './dream-tides'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AudioLines,
  ArrowRight,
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
import { dreamHands, dreamRotation, maxRotation, type DreamMoment, type DreamLog } from './dream-log'
import { morningLimit, passageLimit, summarizeNight } from './dream-memory'
import { answers, heldSteady, handMemory, morningPhrases, names, type Answer } from './dream-bearing'
import { DreamTrace } from './dream-trace'
import { bringToLight } from './rise'
import { dreamRoots } from './dream-archive'
import Rising from './rising'
import { firstSleep, overhang } from './sleep-hours'
import { DreamEdge, lengths, lengthName } from './dream-edge'
import { DreamRoster, LaterHands } from './dream-rotation'
import { quietOrder } from './dream-quiet'
import { DreamGram, DreamGramLimit } from './dream-gram'
import { Press, RecordPlayer, type Album } from './nocturne-view'
import { DreamBlend, readBlend } from './dream-blend'
import { DreamNights, duration } from './dream-nights'
import { useDreamWatch, useDreamWake } from './dream-watch'
import { DreamSky } from './dream-sky'
import { ageOf, gains, heard, morningGains } from './dream-return'
import { bearing } from './sonify'
import { localVoice, sound } from './hearing'
import { useMind } from './model'
import './dream.css'

const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
function totals(log: DreamLog) {
  const s = summarizeNight(log)
  return [
    s.starts && s.starts + (s.starts === 1 ? ' task begun' : ' tasks begun'),
    gains(s),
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
function memory(log: DreamLog, sequence: readonly NightCue[]) {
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
  return [...sequence, ...roll]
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
  const switching = m.preview && !!m.identities.length
  const voices = log?.hands ?? (!switching && (owned || m.preview) ? dreamHands(m) : [])
  const live = voices.filter((v) => v.state !== 'lost').length
  const [first, chooseFirst] = useState<string>()
  const [lesson, favor] = useState<string>()
  const balance =
    !log && owned
      ? quietOrder(
          m.identities.map((i) => i.playerId),
          watch.nights,
          Date.now(),
        )
      : undefined
  useEffect(() => {
    if (lesson && (lesson !== balance?.key || (!pending && watch.error))) favor(undefined)
  }, [balance?.key, pending, watch.error])
  // Ties change only for the single watch the player selects. The room
  // remounts on a change of link order, including a later reconnection.
  useEffect(() => {
    if (log || (!pending && watch.error)) chooseFirst(undefined)
  }, [log?.started, pending, watch.error])
  const ready = owned && !m.conductor.active && canDream(m, Date.now(), first !== undefined)
  const [minutes, setMinutes] = useState(480)
  const [keep, setKeep] = useState(false)
  const [dark, shade] = useState(false)
  const [cursor, select] = useState(-1)
  const [playing, play] = useState(false)
  const [every, detail] = useState(false)
  const [brief, setBrief] = useState(false)
  const [handSlot, selectHand] = useState<{ slot: number; after?: string }>()
  const [rise, setRise] = useState<number>()
  const [crossed, complete] = useState(false)
  const [tuning, tune] = useState(readBlend)
  const [mixOpen, mixer] = useState(false)
  const [preview, audition] = useState(false)
  const [browsing, browse] = useState(false)
  const [album, load] = useState<Album>()
  const [together, lift] = useState<number>()
  const [spokenRise, tell] = useState(false)
  const rising = morning && log.started === together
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
  const screenHeld = useDreamWake(!mac && keep && running ? log.until : 0)
  const held = mac ? watch.macHeld : screenHeld
  const rows = useMemo(() => (morning ? answers(log) : []), [morning, log])
  const order = useMemo(
    () => rows.map((r) => r.hand.slot).sort((a, b) => bearing(a) - bearing(b) || a - b),
    [rows],
  )
  const hand = rows.find((r) => r.hand.slot === handSlot?.slot)
  const joined = useMemo(() => (morning ? tides(log.moments) : []), [morning, log])
  const canGather = morning && !brief && !hand && rise === undefined && joined.length < log.moments.length
  const tape: NightCue[] = useMemo(
    () => (morning ? (hand ? handMemory(log, hand) : memory(log, every ? log.moments : joined)) : []),
    [morning, log, hand, every, joined],
  )
  const passages = useMemo(() => (morning ? morningPhrases(log, rows) : []), [morning, log, rows])
  const length = brief ? passages.length : tape.length
  const moment = brief ? undefined : tape[cursor]
  const passage = brief ? passages[cursor] : undefined
  const title = useRef<HTMLHeadingElement>(null)
  const beganWithSound = useRef(h.active)
  const ownedSound = useRef(false)
  const level = h.mix.level
  const mode = morning ? 'dawn' : running ? 'night' : 'evening'
  const logName = (e: DreamMoment) =>
    e.kind === 'tide' ? 'Together' : rows.find((v) => v.hand.slot === e.slot)?.name || 'All hands'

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
    if (album) return
    if (running || preview)
      sound.dream(voices.map(({ slot, state, load, capacity }) => ({ slot, state, load, capacity, tuning })))
    else if (!morning) sound.dream([])
  }, [running, voices, tuning, preview, morning, album])
  useEffect(() => {
    if (!preview) return
    if (muted || !live || running || morning) {
      audition(false)
      return
    }
    const end = () => audition(false)
    const timer = window.setTimeout(end, 20000)
    document.addEventListener('visibilitychange', end)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', end)
    }
  }, [preview, muted, !!live, running, morning])
  function shape(open: boolean) {
    if (!open) audition(false)
    mixer(open)
  }
  function listen() {
    if (preview) return audition(false)
    if (!live || muted || running || morning || pending) return
    enable()
    audition(true)
  }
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
    watch.begin(
      minutes,
      work,
      work ? first : undefined,
      mac && keep,
      work && balance && lesson === balance.key ? balance.order : undefined,
    )
  }
  function wake() {
    chooseFirst(undefined)
    shape(false)
    shade(false)
    watch.finish()
  }
  function leave() {
    if (running || pending) return wake()
    if (morning) heard(log)
    m.open(null)
  }
  function pause() {
    play(false)
    h.stop()
    sound.dream([])
  }
  function rewind() {
    pause()
    setRise(undefined)
    complete(false)
    selectHand(undefined)
    setBrief(false)
    select(-1)
    expand(false)
  }
  function resetPlayback() {
    shape(false)
    detail(false)
    rewind()
    setNarrate(false)
    browse(false)
  }
  useEffect(() => {
    // Another window can forget a memory while I'm listening to it.
    if (
      !log &&
      (brief ||
        playing ||
        narrate ||
        cursor !== -1 ||
        open ||
        handSlot !== undefined ||
        rise !== undefined ||
        crossed)
    )
      resetPlayback()
    if (browsing && !watch.nights.length) browse(false)
  }, [log?.started, watch.nights.length])
  function review(record: DreamLog | undefined) {
    if (!record) return
    resetPlayback()
    watch.review(record)
  }
  function recall(i: number, fast = brief) {
    select(i)
    if (fast) return
    const beat = tape[i]
    if (beat && !muted && (beat.slot >= 0 || beat.tide))
      sound.dreamRecall(beat.slot, beat.state, beat.emphasis, beat.tide)
  }
  function focus(row: Answer, after?: string) {
    rewind()
    if (!muted) enable()
    selectHand({ slot: row.hand.slot, after })
    select(0)
    play(true)
  }
  useEffect(() => {
    if (hand && rise === undefined) title.current?.scrollIntoView({ block: 'start' })
  }, [!!hand, rise === undefined])
  function nextHand(delta = 1) {
    if (!rows.length) return
    const i = hand ? rows.indexOf(hand) : -1
    focus(rows[(i + delta + rows.length) % rows.length])
  }
  function sunrise() {
    if (!morning || !order.length) return
    rewind()
    if (rise !== undefined) return
    if (!muted) enable()
    window.scrollTo(0, 0)
    title.current?.focus({ preventScroll: true })
    selectHand({ slot: order[0] })
    setRise(0)
    select(0)
    play(true)
  }
  function afterDawn(room: 'become' | 'metabolism') {
    if (!morning) return
    heard(log)
    resetPlayback()
    m.open(room)
  }
  function gather() {
    if (!morning || !log.hands.length) return
    tell(narrate)
    heard(log)
    resetPlayback()
    if (!muted) enable()
    lift(log.started)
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
    if (rise !== undefined) select(Math.max(0, cursor))
    else select(cursor >= 0 && cursor < length - 1 ? cursor + 1 : 0)
    play(true)
  }
  useEffect(() => {
    if (morning && playing) heard(log)
  }, [playing, log?.started])
  useEffect(() => {
    if (!playing || (!moment && !passage)) return
    let done = false
    let voiced = false
    let timer: number | undefined
    function advance() {
      if (done) return
      done = true
      if (cursor + 1 < length) return select(cursor + 1)
      if (rise !== undefined) {
        if (rise + 1 < order.length) {
          setRise(rise + 1)
          selectHand({ slot: order[rise + 1] })
          select(0)
          return
        }
        // Close with the actual last field. Missing hands stay silent.
        if (rise < order.length && passages.length) {
          setRise(order.length)
          selectHand(undefined)
          setBrief(true)
          select(passages.length - 1)
          return
        }
        rewind()
        complete(true)
        return
      }
      play(false)
    }
    const reading =
      moment?.spoken ??
      (moment
        ? moment.kind === 'last'
          ? logName(moment) + '. ' + moment.title + '.'
          : time(moment.at) + '. ' + logName(moment) + '. ' + moment.title + '. ' + moment.detail
        : passage!.spoken)
    if (!muted && moment && (moment.slot >= 0 || moment.tide))
      sound.dreamRecall(moment.slot, moment.state, moment.emphasis, moment.tide)
    if (!muted && passage?.lead) sound.dreamRecall(passage.lead.slot, passage.lead.state, passage.emphasis)
    function finishVoice() {
      if (done || voiced) return
      voiced = true
      window.clearTimeout(timer)
      if (!passage || cursor + 1 < length) return advance()
      sound.hush()
      sound.dream(passage.voices)
      timer = window.setTimeout(advance, 3900)
    }
    // A kept path can outlive the watch. Only the dedicated hand replay
    // carries its time-stamped update. Sunrise and the saved tape stay intact.
    const after = hand && cursor + 1 === length && handSlot?.after
    const spoken = narrate && !muted && sound.nameMemory(after ? reading + ' ' + after : reading, finishVoice)
    if (passage && !muted && !spoken) sound.dream(passage.voices)
    if (!spoken)
      timer = window.setTimeout(
        advance,
        passage
          ? 3900
          : hand
            ? Math.max(2300, 1750 / (h.mix.pitch || 1))
            : moment?.kind === 'last'
              ? 920
              : moment?.slot === -1
                ? 2400
                : 1650,
      )
    else if (passage && !voiced) timer = window.setTimeout(finishVoice, passage.first ? 3900 : passageLimit)
    return () => {
      done = true
      window.clearTimeout(timer)
      if (spoken) sound.hush()
      if (passage) sound.dream([])
    }
  }, [playing, cursor, moment, passage, muted, narrate, rise, handSlot])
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
        lift(undefined)
        if (running || pending) wake()
        if (morning) pause()
        m.stopAll()
        return
      }
      if (browsing && watch.nights.length) return
      if (album || rising) return
      if (e.key === 'Escape') {
        e.preventDefault()
        if (dark && morning) shade(false)
        else if (hand || rise !== undefined) rewind()
        else if (mixOpen && !running) shape(false)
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
      if (e.key.toLowerCase() === 'f' && morning) nextHand()
      if (e.key.toLowerCase() === 'r' && morning) sunrise()
      if (e.key.toLowerCase() === 'w' && morning) gather()
      if (e.key.toLowerCase() === 'y' && morning) afterDawn('become')
      if (hand && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault()
        nextHand(e.key === 'ArrowLeft' ? -1 : 1)
      }
      if (e.code === 'Space' && !(e.target instanceof Element && e.target.closest('button, summary'))) {
        e.preventDefault()
        if (running) shade(true)
        if (morning && length) replay()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  if (rising)
    return (
      <Rising
        night={log}
        rows={rows}
        quiet={quiet}
        muted={muted}
        speaking={spokenRise}
        toggle={toggle}
        back={() => {
          lift(undefined)
          window.requestAnimationFrame(() => title.current?.focus())
        }}
        enter={(t) => {
          bringToLight(dreamRoots(m), t)
          lift(undefined)
          m.open('inhabit')
        }}
      />
    )
  if (album && !running)
    return (
      <RecordPlayer
        album={album}
        pitch={h.mix.pitch}
        muted={muted}
        toggle={toggle}
        enable={enable}
        quiet={quiet}
        back={() => {
          load(undefined)
          window.requestAnimationFrame(() => title.current?.focus())
        }}
      />
    )
  if (dark)
    return (
      <button
        className="dm-black"
        data-started={log?.started}
        data-private={owned}
        aria-label="Reveal Dreaming"
        onClick={() => shade(false)}
        autoFocus
      />
    )
  const busy = Object.keys(m.tasks).length
  const ongoing = !!(
    busy ||
    m.conductor.active ||
    m.duties.active ||
    m.assembly.frames.length ||
    Object.values(m.campaign.fleets).some((f) => f.enabled)
  )
  const doing = log?.working
  const rotation = log ? log.rotation : owned ? dreamRotation(m, voices, true, first) : undefined
  const byId = new Map(voices.map((h) => [h.playerId, h]))
  const later =
    !log && owned && new Set(m.identities.map((i) => i.playerId)).size === m.identities.length
      ? m.identities
          .slice(maxRotation, voices.length)
          .map((i) => byId.get(i.playerId)!)
          .filter(Boolean)
      : []
  const started = log?.started ?? Date.now()
  const until = log?.until ?? started + minutes * 60000
  const homeHint =
    !log && owned && !ongoing && voices.length === 1 && voices[0].live
      ? firstSleep(m.state.bodies[voices[0].playerId], until)
      : undefined
  const existingClock = overhang(m.conductor.active, m.conductor.until)
  const lead = rows[0]
  const count = log ? log.moments.length + log.discarded : 0
  const still = !!(morning && heldSteady(log, rows))
  const age = watch.saved && ageOf(watch.saved)
  const { status } = watch
  const missing = switching
    ? 'My profile changed. Reopen Manifold to reconnect.'
    : status.watching
      ? 'A watch is running in another window. Wake there to hear its ending.'
      : status.unconfirmed
        ? 'I found an open watch. I can’t tell if another window is still listening.'
        : status.incomplete
          ? 'Some nights belong to hands that haven’t reconnected. I’ll keep them private.'
          : status.unreadable
            ? 'Part of my night memory is unreadable. I left it untouched.'
            : ''
  const warnings =
    watch.error ||
    (watch.volatile ? 'I can only remember this watch until the next one starts or this page closes.' : message)
  const wakeWarning = mac && keep && watch.error
  return (
    <div
      className="dream"
      data-private={owned}
      data-started={log?.started}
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
      <DreamSky
        voices={voices}
        focus={
          !log
            ? rotation?.extraFirst
            : (moment?.slot ?? hand?.hand.slot ?? (passage?.first ? passage.lead?.slot : undefined))
        }
        cue={
          moment ??
          (passage?.first && passage.lead ? { state: passage.lead.state, emphasis: passage.emphasis } : undefined)
        }
        chorus={passage?.voices}
        quiet={quiet}
        dawn={morning}
        sunrise={
          rise === undefined || !order.length
            ? undefined
            : Math.min(1, (rise + Math.max(0, cursor) / Math.max(1, length)) / order.length)
        }
        breath={running || preview ? tuning : undefined}
      />
      <div className="dm-controls">
        <div className="dm-kicker">
          {morning ? (
            <>
              {rise === order.length
                ? 'Sunrise · All hands'
                : rise !== undefined
                  ? 'Sunrise · ' + (rise + 1) + ' of ' + order.length
                  : time(started) + ' — ' + time(log.last) + ' · ' + duration(log.last - started) + ' span'}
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
        {wakeWarning && (
          <p role="status" className="dm-warning">
            {wakeWarning}
          </p>
        )}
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
                    {moment.kind !== 'change' || hand?.at ? time(moment.at) + ' · ' : ''}
                    {logName(moment)} · {moment.title}
                  </p>
                  <span>{moment.detail}</span>
                </>
              ) : crossed ? (
                <>
                  <p>
                    Sunrise · {live} of {order.length} in reach at the last reading.
                  </p>
                  <span>{morningGains(log)}</span>
                </>
              ) : (
                <>
                  <p>
                    {lead?.emphasis
                      ? lead.name + ' · ' + lead.title
                      : still
                        ? 'The quiet held.'
                        : count
                          ? 'I remember ' + count + (count === 1 ? ' change.' : ' changes.')
                          : 'No changes reached me.'}
                  </p>
                  <span>
                    {!!lead?.emphasis && count > 0 && count + (count === 1 ? ' change · ' : ' changes · ')}
                    {totals(log) ||
                      (still
                        ? live + (live === 1 ? ' hand stayed' : ' hands stayed') + ' in reach between readings.'
                        : live + ' of ' + log.hands.length + ' in reach at the last reading.')}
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
                  : rise !== undefined || (cursor >= 0 && cursor < length - 1)
                    ? 'Continue'
                    : hand
                      ? 'Hear this hand'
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
                aria-label={hand ? 'Hand memory' : 'Night memory'}
                type="range"
                min={0}
                disabled={rise === order.length}
                max={length}
                value={cursor + 1}
                onChange={(e) => {
                  pause()
                  if (!muted) enable()
                  const position = Number(e.target.value) - 1
                  recall(position)
                  const lead = brief && passages[position]?.lead
                  if (!muted && lead) sound.dreamRecall(lead.slot, lead.state, passages[position].emphasis)
                }}
              />
              {!hand && rise === undefined && (
                <button onClick={() => expand(!open)} aria-expanded={open}>
                  {canGather && !every ? 'Replay list' : 'All moments'} <ChevronDown size={15} />
                </button>
              )}
            </div>
            {hasVoice && (
              <label className="dm-voice">
                <input type="checkbox" checked={narrate} onChange={(e) => setNarrate(e.target.checked)} />
                Speak names and changes during replay
              </label>
            )}
            <p className="dm-small">
              {log.working ? 'On duty' : 'Listening only'} · {new Date(started).toLocaleDateString()} ·{' '}
              {rise !== undefined
                ? 'Each hand in turn, from left to right.'
                : hand
                  ? 'Readings and changes I kept for this hand.'
                  : brief
                    ? 'One feeling at a time, then all my hands together.'
                    : 'Changes in order, then each hand’s last signal.'}
              {canGather && !every && <> Nearby power changes travel together.</>}
              {log.working && (
                <>
                  <br />
                  Anything that answered after the watch ended is outside this memory.
                </>
              )}
            </p>
            <div className="dm-pace dm-playback">
              {canGather && (
                <button
                  className="dm-plain"
                  onClick={() => {
                    rewind()
                    detail(!every)
                  }}
                >
                  <AudioLines size={15} />
                  {every ? 'Gather power shifts' : 'Hear each shift'}
                </button>
              )}
              {!hand && rise === undefined && rows.length > 0 && (
                <button className="dm-plain" title="Follow a hand [F]" onClick={() => nextHand()}>
                  <AudioLines size={15} /> Follow a hand
                </button>
              )}
              {rows.length > 1 && (
                <button className="dm-plain" title="Sunrise through every hand [R]" onClick={sunrise}>
                  <Sunrise size={15} />
                  {rise !== undefined ? 'End sunrise' : 'Sunrise'}
                </button>
              )}
              <button className="dm-plain" title="Rise together [W]" onClick={gather}>
                <Sparkles size={15} /> Rise together
              </button>
              <button className="dm-plain" title="Next desire [Y]" onClick={() => afterDawn('become')}>
                Next desire <ArrowRight size={15} />
              </button>
            </div>
            {!hand && rise === undefined && owned && !log.public && (
              <>
                {watch.saved?.started === log.started && (
                  <DreamGram rows={rows} recall={focus} enter={() => afterDawn('metabolism')} />
                )}
                <DreamRoster
                  key={log.started}
                  hands={voices}
                  rotation={rotation}
                  log={log}
                  recall={(h) => {
                    const entry = rows.find((r) => r.hand.slot === h.slot)
                    if (entry) focus(entry)
                  }}
                />
              </>
            )}
            {hand && (
              <DreamTrace
                selected={hand}
                answers={rows}
                choose={focus}
                next={() => nextHand()}
                dismiss={rewind}
                log={log}
                nights={watch.nights}
              />
            )}
            {log.discarded > 0 && (
              <p className="dm-warning">{log.discarded} earlier changes are no longer available individually.</p>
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
                  {existingClock}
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
            {owned && <DreamRoster hands={voices} rotation={rotation} log={log} />}
          </>
        ) : (
          <>
            {watch.saved ? (
              <div className="dm-carry" data-age={age} data-broken={watch.saved.interrupted}>
                <button
                  className="dm-last"
                  data-started={watch.saved.started}
                  disabled={pending}
                  onClick={() => review(watch.saved)}
                >
                  <History size={16} />
                  Last dream · {time(watch.saved.started)}
                </button>
                <p>
                  {age === 'future'
                    ? 'Ahead of this clock'
                    : age === 'older'
                      ? 'Older memory'
                      : watch.saved.public
                        ? 'Public chorus'
                        : 'My last watch'}{' '}
                  · {new Date(watch.saved.last).toLocaleDateString()} ·{' '}
                  {watch.saved.interrupted ? 'Interrupted at ' : 'Last reading '}
                  {time(watch.saved.last)}
                </p>
                <strong>{morningGains(watch.saved)}</strong>
              </div>
            ) : (
              <p className="dm-line">
                {!live
                  ? 'I’m listening for a live signal.'
                  : owned
                    ? 'I can rest in many places at once.'
                    : 'Each hand has a place in the dark.'}
              </p>
            )}
            <div className="dm-length">
              <label>
                <Moon size={16} />
                <select
                  aria-label="Dream duration"
                  disabled={pending}
                  value={minutes}
                  onChange={(e) => setMinutes(+e.target.value)}
                >
                  {(lengths.includes(minutes) ? lengths : [...lengths, minutes].sort((a, b) => a - b)).map(
                    (n) => (
                      <option value={n} key={n}>
                        {lengthName(n)}
                      </option>
                    ),
                  )}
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
            {owned && <DreamRoster hands={voices} rotation={rotation} log={null} />}
            {owned && rotation && !ongoing && (
              <DreamEdge
                voices={voices}
                bodies={m.state.bodies}
                now={started}
                rotation={rotation}
                minutes={minutes}
                pending={pending}
                choose={setMinutes}
                listen={muted ? undefined : enable}
              />
            )}
            {balance && (
              <div className="dm-later dm-quiet">
                <label>
                  <input
                    type="checkbox"
                    checked={lesson === balance.key}
                    aria-describedby="dm-fewer"
                    disabled={pending || ongoing}
                    onChange={(e) => favor(e.target.checked ? balance.key : undefined)}
                  />
                  <b>Quieter hands first on ties</b>
                </label>
                <span id="dm-fewer">
                  {balance.nights === 1 ? 'In one recent Dream' : 'Across ' + balance.nights + ' recent Dreams'},
                  I heard {balance.low.value} to {balance.high.value} steps per hand. Tonight, if two hands are
                  equally ready, let the one with fewer steps go first.
                </span>
                <div className="dm-first">
                  {[balance.low, balance.high].map((group) => {
                    const hands = group.ids.flatMap((id) => byId.get(id) ?? [])
                    if (!hands.length) return null
                    const label =
                      (hands.length === 1 ? hands[0].name : hands.length + ' hands') +
                      ' · ' +
                      group.value +
                      (group.value === 1 ? ' step' : ' steps') +
                      (hands.length > 1 ? ' each' : '')
                    return muted ? (
                      <span key={group.value}>{label}</span>
                    ) : (
                      <button
                        type="button"
                        key={group.value}
                        disabled={pending}
                        title={hands.length > 8 ? 'Eight bearings across this group' : undefined}
                        onClick={() => {
                          enable()
                          void sound.dreamRecall(
                            hands[0].slot,
                            'rest',
                            0,
                            hands.length > 1 ? hands.map((h) => h.slot) : undefined,
                          )
                        }}
                      >
                        <AudioLines size={14} /> Hear {label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            {!!later.length && (
              <LaterHands
                later={later}
                first={first}
                choose={chooseFirst}
                disabled={pending || ongoing}
                hear={
                  muted
                    ? undefined
                    : (hand) => {
                        enable()
                        void sound.dreamRecall(hand.slot, hand.state, 0)
                      }
                }
                reserve={m.conductor.options.reserve}
                workers={Math.min(2, m.conductor.options.workers)}
              />
            )}
            {owned && rotation && rotation.linked > rotation.slots.length && (
              <DreamGramLimit hands={voices} rotation={rotation} pending={pending} />
            )}
            <div className="dm-actions">
              {owned && (
                <button
                  className="dm-primary"
                  disabled={
                    !ready || pending || !rotation || (first !== undefined && rotation.extraFirst === undefined)
                  }
                  aria-describedby={
                    rotation ? (first ? 'dm-rotation-plan dm-later-note' : 'dm-rotation-plan') : undefined
                  }
                  onClick={() => begin(true)}
                >
                  <Moon />
                  {first === undefined ? 'Work & dream' : 'Work & dream · ' + voices.length + ' hands'}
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
              {homeHint ||
                (owned
                  ? ready
                    ? first
                      ? 'I’ll take turns mining, refining and finishing existing frames.'
                      : 'I’ll take turns mining, refining and finishing frames. Up to ' +
                        Math.min(2, m.conductor.options.workers) +
                        ' at once.'
                    : ongoing
                      ? existingClock
                      : 'I need a fresh signal and a free watch to take on work.'
                  : 'I can hear these hands. Only their own mind can give them work.')}
              <br />
              {pending && keep && mac
                ? 'Checking whether this Mac can stay awake…'
                : 'Keep this window open and your device awake.'}{' '}
              {mac ? 'Leave the lid up.' : ''}
            </p>
            {homeHint && !pending && (
              <button className="dm-plain" onClick={() => m.open('inhabit')}>
                Back to my hand <ArrowRight size={15} />
              </button>
            )}
          </>
        )}
        {!morning && (
          <DreamBlend
            open={mixOpen}
            show={shape}
            running={running}
            mix={tuning}
            set={tune}
            preview={preview}
            listen={listen}
            ready={!!(live && !pending)}
            muted={muted}
          />
        )}
        {!running && !morning && missing && (
          <p className="dm-warning" role="status">
            {missing}
          </p>
        )}
        {!running && !browsing && (
          <Press
            log={morning ? log : undefined}
            disabled={pending || playing}
            open={(a) => {
              pause()
              shape(false)
              load(a)
            }}
          />
        )}
        {!running && watch.saved && (
          <div className="dm-remember">
            <button
              className="dm-browse"
              disabled={pending}
              onClick={() => {
                pause()
                shape(false)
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
        {warnings && !wakeWarning && (
          <p role="status" className="dm-warning">
            {warnings}
          </p>
        )}
      </div>
    </div>
  )
}
