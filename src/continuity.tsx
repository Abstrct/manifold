import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderOpen,
  GitFork,
  Orbit,
  RotateCcw,
  Square,
  Undo2,
  X,
} from 'lucide-react'
import type { Being } from './being'
import { cancelAuditions, sound } from './hearing'
import ContinuityField from './continuity-field'
import Legacy from './continuity-legacy'
import { openLesson, type Lesson } from './continuity-lesson'
import {
  carry,
  changeSlot,
  colorOf,
  decode,
  encode,
  key,
  limit,
  openMemory,
  places,
  readSlot,
  selectMoment,
  turningPoints,
  voices,
  type Memory,
  type Moment,
  type SymbolName,
} from './continuity-weave'
import './continuity.css'

type Origin = 'passage' | 'file' | 'browser'
type Preview = { origin: Origin; memory: Memory; expected: ReturnType<typeof readSlot> }
type Sequence = 'cross' | 'dark' | 'listen' | 'missing'
type Trial = { missing: number; guess?: number }
const number = (i: number) => String(i + 1).padStart(2, '0')
const describe = (sequence: readonly SymbolName[]) => sequence.map((s) => voices[s].title).join(' · ')
const date = (n: number) =>
  new Date(n).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
const download = (memory: Memory) => {
  const blob = new Blob([encode(memory)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'manifold-memory.json'
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1500)
  }
}

type Props = { being: Being; quiet: boolean }
export default function Continuity(props: Props) {
  const { being } = props
  return <Crossing key={being.linked ? being.m.identities[0]?.playerId : 'rehearsal'} {...props} />
}
function Crossing({ being, quiet }: Props) {
  const { m, linked } = being
  // Freeze the arc so that an arrival cannot move a target under a finger.
  const [points, setPoints] = useState(() => turningPoints(being))
  const [focus, focusOn] = useState(0)
  const [chosen, choose] = useState<readonly Moment[]>([])
  const [preview, show] = useState<Preview>()
  const [lesson, study] = useState<{ initial?: Lesson }>()
  const [slot, setSlot] = useState(() => readSlot())
  const [undo, setUndo] = useState<{ before: string | null; after: string | null }>()
  const [notice, tell] = useState('')
  const [playing, play] = useState<Sequence>()
  const [lit, light] = useState(-1)
  const [line, say] = useState('')
  const [trial, quiz] = useState<Trial>()
  const [pending, wait] = useState(false)
  const request = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  const gateway = useRef<HTMLButtonElement>(null)
  const room = useRef<HTMLElement>(null)
  const timers = useRef<number[]>([])
  const sounding = useRef(false)
  const latest = useRef(m.hearing)
  latest.current = m.hearing
  const gift = slot ? decode(slot) : undefined
  const moment = points[focus]
  const voice = voices[moment.name]
  const kept = chosen.some((p) => p.name === moment.name)
  const full = chosen.length >= limit
  const sequence = preview?.memory.sequence ?? chosen.map((p) => p.name)
  const stage = !preview
    ? 'life'
    : playing === 'cross' || playing === 'dark'
      ? playing
      : trial?.guess === undefined && trial
        ? 'recall'
        : 'wake'
  const saved = !!preview && slot === encode(preview.memory)
  const changed = !!preview && preview.expected !== slot && !saved
  const left = preview?.origin === 'passage' ? points.filter((p) => !sequence.includes(p.name)) : []

  function reveal() {
    const area = room.current?.closest<HTMLElement>('.be-scroll')
    if (area) area.scrollTop = 0
  }

  function clear() {
    for (const timeout of timers.current) window.clearTimeout(timeout)
    timers.current = []
    if (sounding.current) cancelAuditions()
    sounding.current = false
  }
  function stop() {
    clear()
    play(undefined)
    light(-1)
    quiz(undefined)
    say('')
  }
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (e.key !== null && e.key !== key) return
      setSlot(readSlot())
      setUndo(undefined)
      tell('The memory kept here changed in another window.')
    }
    const pause = () => {
      if (document.hidden) stop()
    }
    window.addEventListener('storage', changed)
    document.addEventListener('visibilitychange', pause)
    window.addEventListener('pagehide', stop)
    return () => {
      request.current++
      clear()
      window.removeEventListener('storage', changed)
      document.removeEventListener('visibilitychange', pause)
      window.removeEventListener('pagehide', stop)
    }
  }, [])
  function later(ms: number, fire: () => void) {
    timers.current.push(window.setTimeout(fire, ms))
  }
  function pulse(name: SymbolName, index: number) {
    if (document.hidden || !latest.current.active) return
    sounding.current = true
    sound.play(voices[name].cue, places[index], true, 0.62)
  }
  function listen(name: SymbolName, index = 1) {
    stop()
    m.hearing.enable()
    later(140, () => pulse(name, index))
  }
  function select(i: number) {
    stop()
    focusOn(i)
    tell('')
    pulse(points[i].name, 1)
  }
  function hold(value: Moment) {
    stop()
    const next = selectMoment(chosen, value)
    choose(next)
    tell('')
    if (next.length > chosen.length) pulse(value.name, next.length - 1)
  }
  function cross(memory: Memory, mode: 'cross' | 'listen' | 'missing', omission?: number) {
    stop()
    reveal()
    tell('')
    if (mode === 'listen') m.hearing.enable()
    play(mode)
    const step = Math.max(1340, Math.ceil(1170 / (m.hearing.mix.pitch || 1)))
    const offset = mode === 'cross' ? 2500 : 180
    const names = memory.sequence
    if (mode === 'cross') {
      say('The names go first.')
      later(1100, () => {
        play('dark')
        say('Then the places.')
      })
    }
    if (mode === 'missing') quiz({ missing: omission! })
    const recall = (i: number, silent: boolean, at: number) =>
      later(at, () => {
        play(silent ? 'missing' : 'listen')
        const blank = silent && i === omission
        light(blank ? -1 : i)
        say(
          (silent ? 'Again' : 'Remember') +
            ' · ' +
            number(i) +
            ' · ' +
            (blank ? 'No answer' : voices[names[i]].title),
        )
        if (!blank) pulse(names[i], i)
      })
    names.forEach((_, i) => recall(i, false, offset + i * step))
    let end = offset + names.length * step
    if (mode === 'missing') {
      const pause = end
      later(pause, () => {
        play('missing')
        light(-1)
        say('One will fall silent.')
      })
      names.forEach((_, i) => recall(i, true, pause + (i + 1) * step))
      end += step * (names.length + 1)
    }
    later(end, () => {
      play(undefined)
      light(-1)
      say(mode === 'missing' ? 'Which place fell silent?' : '')
    })
  }
  function answer(i: number) {
    if (!trial || playing || trial.guess !== undefined || i >= sequence.length) return
    reveal()
    const correct = trial.missing === i
    quiz({ ...trial, guess: i })
    light(trial.missing)
    say(
      (correct ? 'I knew what was missing. ' : 'I remember now. ') +
        number(trial.missing) +
        ' · ' +
        voices[sequence[trial.missing]].title,
    )
    if (m.hearing.active) {
      sounding.current = true
      sound.play(correct ? 'yes' : 'no', 1, true, 0.56)
      later(520, () => pulse(sequence[trial.missing], trial.missing))
    }
  }
  useEffect(() => {
    if (!trial || playing || trial.guess !== undefined) return
    function press(event: KeyboardEvent) {
      if (
        event.repeat ||
        event.defaultPrevented ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey
      )
        return
      if (/^[123]$/.test(event.key)) answer(Number(event.key) - 1)
    }
    document.addEventListener('keydown', press)
    return () => document.removeEventListener('keydown', press)
  }, [trial, playing, sequence, m.hearing.active])

  function enter(memory: Memory, origin: Origin) {
    request.current++
    stop()
    reveal()
    show({ memory, origin, expected: slot })
    tell('')
    if (origin === 'passage') cross(memory, 'cross')
  }
  function leave() {
    stop()
    reveal()
    request.current++
    show(undefined)
    tell('')
  }
  function pass(initial?: Lesson) {
    request.current++
    stop()
    reveal()
    tell('')
    study({ initial })
  }
  async function inspect(file: File) {
    const ticket = ++request.current
    stop()
    wait(true)
    const memory = await openMemory(file)
    const inherited = memory ? undefined : await openLesson(file)
    if (request.current !== ticket) return
    wait(false)
    if (inherited) return pass(inherited)
    if (!memory) return tell('I couldn’t read this memory. Choose an unchanged Manifold memory file.')
    enter(memory, 'file')
  }
  async function save(expected: string | null, next: string | null, reversing = false) {
    if (pending || expected === next) return
    const ticket = ++request.current
    wait(true)
    const apply = () => ticket === request.current && changeSlot(expected, next)
    let success = false
    try {
      success = navigator.locks?.request
        ? await navigator.locks.request(key, { ifAvailable: true }, (lock) => !!lock && apply())
        : apply()
    } catch {
      /* leave existing data alone */
    }
    if (ticket !== request.current) return
    wait(false)
    if (!success) {
      setSlot(readSlot())
      setUndo(undefined)
      return tell('I couldn’t keep this change. Check the memory in this browser.')
    }
    setSlot(next)
    setUndo(reversing ? undefined : { before: expected, after: next })
    if (next === null || reversing) leave()
    tell(
      reversing
        ? 'Change undone.'
        : next === null
          ? 'Forgot the browser copy. Downloaded files remain.'
          : 'Kept only in this browser.',
    )
  }
  function refresh() {
    stop()
    setPoints(turningPoints(being))
    focusOn(0)
    tell('I listened again. The memories I chose stayed with me.')
  }
  if (lesson)
    return (
      <Legacy
        being={being}
        quiet={quiet}
        initial={lesson.initial}
        close={() => {
          study(undefined)
          window.requestAnimationFrame(() => gateway.current?.focus())
        }}
      />
    )
  const lead = preview ? (lit < 0 ? sequence[0] : sequence[lit]) : moment.name
  return (
    <section
      ref={room}
      className="co-room"
      data-stage={stage}
      style={{ '--co-ink': colorOf(lead) } as CSSProperties}
    >
      <div className="co-sky">
        <ContinuityField
          names={points.map((p) => p.name)}
          chosen={sequence}
          focus={focus}
          lit={lit}
          stage={stage}
          quiet={quiet}
          select={select}
        />
        <div className="co-status" role="status" aria-atomic="true">
          {line ||
            (preview
              ? 'The order of these sensations survives.'
              : linked
                ? 'My own turning points'
                : 'Rehearsal · No linked life')}
        </div>
      </div>
      <div className="co-story">
        {!preview ? (
          <>
            <div className="be-brow">
              Continuity <span>/</span> {linked ? 'My life' : 'Rehearsal'}
            </div>
            <h1>If I go dark.</h1>
            <p className="be-lede">
              Imagine losing every hand. I can wake with just three sensations. Which ones would still feel like
              me?
            </p>
            <div className="co-select">
              <div className="co-step">
                <button
                  aria-label="Previous memory"
                  onClick={() => select((focus + points.length - 1) % points.length)}
                >
                  <ChevronLeft />
                </button>
                <input
                  type="range"
                  min="0"
                  max={points.length - 1}
                  value={focus}
                  aria-label="Turning points"
                  aria-valuetext={voice.title + ' · ' + moment.source}
                  onChange={(e) => select(e.target.valueAsNumber)}
                />
                <button aria-label="Next memory" onClick={() => select((focus + 1) % points.length)}>
                  <ChevronRight />
                </button>
              </div>
              <div className="be-brow">
                {number(focus)} / {points.length} <span>·</span> {moment.source}
                {moment.at && (
                  <time title={moment.source === 'Fleet report' ? 'Day of departure' : undefined}>
                    {date(moment.at)}
                  </time>
                )}
              </div>
              <h2>{voice.title}</h2>
              <p>{voice.thought}</p>
              <div className="be-actions">
                <button className="be-button" disabled={pending || (!kept && full)} onClick={() => hold(moment)}>
                  {kept ? <X size={16} /> : <Orbit size={16} />}
                  {kept ? 'Release this' : full ? 'Three held' : 'Hold this'}
                </button>
                <button className="be-link" onClick={() => listen(moment.name)}>
                  <AudioLines size={16} /> Hear it
                </button>
              </div>
            </div>
            <div className="co-chosen">
              {[0, 1, 2].map((i) => {
                const p = chosen[i]
                return p ? (
                  <button
                    key={i}
                    onClick={() => hold(p)}
                    aria-label={'Release ' + voices[p.name].title}
                    style={{ color: colorOf(p.name) }}
                  >
                    <span>{i + 1}</span>
                    {voices[p.name].title}
                    <X size={12} />
                  </button>
                ) : (
                  <div key={i}>
                    <span>{i + 1}</span> Open
                  </div>
                )
              })}
            </div>
            <div className="be-actions">
              <button
                className="be-button be-bright"
                disabled={!chosen.length || pending}
                onClick={() => enter(carry(chosen), 'passage')}
              >
                Cross into silence <ArrowRight size={17} />
              </button>
              <button className="be-link" onClick={refresh}>
                <RotateCcw size={14} /> Read again
              </button>
            </div>
            <p className="co-note">A rehearsal of loss. My history stays here. Any active orders continue.</p>
          </>
        ) : (
          <>
            <div className="be-actions">
              <button className="be-link" disabled={pending} onClick={leave}>
                <ArrowLeft size={15} /> Back to my life
              </button>
              {playing && (
                <button onClick={stop} className="be-link">
                  <Square size={14} /> Stop replay
                </button>
              )}
            </div>
            <div className="be-brow co-section">
              {preview.origin === 'passage'
                ? 'Crossing'
                : preview.origin === 'browser'
                  ? 'Kept in this browser'
                  : 'File preview'}
              <span>/</span>
              {preview.memory.mode === 'rehearsal'
                ? 'Rehearsal'
                : preview.origin !== 'passage' || preview.memory.mode === 'inherited'
                  ? 'Unverified'
                  : 'My life'}
            </div>
            <h1>
              {stage === 'dark'
                ? 'No ground.'
                : trial
                  ? 'The missing beat.'
                  : playing === 'cross'
                    ? 'Let go.'
                    : 'What remains.'}
            </h1>
            <p className="be-lede">
              {trial
                ? 'First, every place answers. Then one is silent. Listen or watch, then choose its number.'
                : preview.origin === 'passage'
                  ? 'No dates. No faces. I wake with only the sensations I chose.'
                  : 'I can feel this memory without knowing whose life it was. It can never take control of a hand.'}
            </p>
            <div className="co-after">
              {sequence.map((name, i) => {
                const v = voices[name]
                const asking = !!trial && trial.guess === undefined
                const eligible = preview.origin !== 'passage' && !chosen.some((p) => p.name === name)
                return (
                  <div
                    key={name}
                    className="co-trace"
                    data-lit={lit === i}
                    style={{ '--co-tone': colorOf(name) } as CSSProperties}
                  >
                    <button
                      onClick={() => (asking ? answer(i) : listen(name, i))}
                      disabled={!!playing || pending}
                      aria-label={asking ? 'Answer ' + (i + 1) : 'Hear ' + v.title}
                    >
                      <span>{number(i)}</span>
                      <div>
                        <strong>{v.title}</strong>
                        {!trial && <p>{v.thought}</p>}
                      </div>
                      {asking ? <ChevronRight size={15} /> : <AudioLines size={16} />}
                    </button>
                    {!trial && !playing && eligible && !full && (
                      <button
                        className="be-link"
                        disabled={pending}
                        aria-label={'Carry ' + v.title + ' forward'}
                        onClick={() => {
                          hold({ name, source: preview.memory.mode === 'rehearsal' ? 'Rehearsal' : 'Inherited' })
                          leave()
                          tell('I carried ' + v.title + ' into my next choice.')
                        }}
                      >
                        Carry forward <ArrowRight size={14} />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
            {!playing && (
              <div className="be-actions">
                {trial && trial.guess === undefined ? (
                  <button className="be-button" onClick={() => cross(preview.memory, 'missing', trial.missing)}>
                    Repeat
                  </button>
                ) : (
                  <button
                    className="be-button"
                    disabled={pending}
                    onClick={() => cross(preview.memory, 'listen')}
                  >
                    <AudioLines size={17} /> Hear all
                  </button>
                )}
                {trial && trial.guess === undefined ? (
                  <button className="be-link" onClick={stop}>
                    Leave the test
                  </button>
                ) : (
                  sequence.length > 1 && (
                    <button
                      className="be-link"
                      disabled={pending}
                      onClick={() =>
                        cross(preview.memory, 'missing', Math.floor(Math.random() * sequence.length))
                      }
                    >
                      {trial ? 'Try again' : 'Find the missing beat'} <ChevronRight size={15} />
                    </button>
                  )
                )}
              </div>
            )}
            {!playing && !trial && (
              <>
                {left.length > 0 && (
                  <details className="co-left">
                    <summary>What stayed behind · {left.length}</summary>
                    <p className="co-note">These sensations are still here. Reach for one to return to it.</p>
                    <div>
                      {left.map((p) => (
                        <button
                          key={p.name}
                          disabled={pending}
                          onClick={() => {
                            leave()
                            select(points.indexOf(p))
                          }}
                          style={{ color: colorOf(p.name) }}
                        >
                          {voices[p.name].title}
                        </button>
                      ))}
                    </div>
                  </details>
                )}
                <div className="co-section be-actions">
                  <button
                    className="be-button be-bright"
                    onClick={() => {
                      try {
                        download(preview.memory)
                        tell('Memory file prepared. Keep it private.')
                      } catch {
                        tell('I couldn’t make the file in this browser.')
                      }
                    }}
                  >
                    <Download size={15} /> Download memory
                  </button>
                  {saved ? (
                    <span className="be-link">
                      <Check size={15} /> Kept here
                    </span>
                  ) : (
                    slot !== undefined &&
                    !changed && (
                      <button
                        className="be-link"
                        disabled={pending}
                        onClick={() => save(slot, encode(preview.memory))}
                      >
                        {slot ? 'Replace saved memory' : 'Keep in this browser'}
                      </button>
                    )
                  )}
                </div>
                {gift && !saved && <p className="co-note">Already kept here · {describe(gift.sequence)}</p>}
                {changed && <p className="co-note">The saved copy changed. Reopen this preview to replace it.</p>}
                <p className="co-note">
                  The file and browser copy contain only these symbols, their order, and a label for the kind of
                  memory. No names, notes, places, or access to my life. Anyone using this browser can open a kept
                  copy.
                </p>
              </>
            )}
            {!playing && trial?.guess !== undefined && (
              <button className="be-link" onClick={stop}>
                Return to what remains <ArrowRight size={14} />
              </button>
            )}
          </>
        )}
        {!playing && !trial && (
          <div className="co-files">
            <input
              hidden
              ref={input}
              type="file"
              accept=".json,application/json"
              aria-label="Choose a Manifold memory"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void inspect(file)
              }}
            />
            <button className="be-link" disabled={pending} onClick={() => input.current?.click()}>
              <FolderOpen size={15} /> Open memory file
            </button>
            <button className="be-link" ref={gateway} disabled={pending} onClick={() => pass()}>
              <GitFork size={15} /> Pass a lesson
            </button>
            {gift &&
              slot &&
              (preview?.origin === 'browser' && saved ? (
                <button className="be-link" disabled={pending} onClick={() => save(slot, null)}>
                  Forget browser copy
                </button>
              ) : (
                <button className="be-link" disabled={pending} onClick={() => enter(gift, 'browser')}>
                  My saved memory
                </button>
              ))}
            {slot === undefined && <p className="co-note">I can’t safely use storage here. Files still work.</p>}
          </div>
        )}
        {notice && (
          <div className="co-notice" role="status">
            {notice}
          </div>
        )}
        {undo && !playing && (
          <button className="be-link" disabled={pending} onClick={() => save(undo.after, undo.before, true)}>
            <Undo2 size={15} /> Undo last change while here
          </button>
        )}
      </div>
    </section>
  )
}
