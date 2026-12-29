import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, AudioLines, Download, FolderOpen, Orbit, Square, Undo2 } from 'lucide-react'
import type { Being } from './being'
import { principles, verdicts, type Value } from './purpose-nights'
import { useOath } from './purpose-oath'
import {
  answerTo,
  decodeKept,
  dilemmas,
  encodeKept,
  encodeLesson,
  fact,
  lessonSlot,
  openLesson,
  readLesson,
  sample,
  writeLesson,
  type Dilemma,
  type Lesson,
} from './continuity-lesson'
import Fork, { glow } from './continuity-fork'
import { calls, comparison, useLessonSound } from './continuity-lesson-sound'
import './continuity-lesson.css'

type View = { kind: 'night'; id: string } | { kind: 'sample' | 'file' | 'saved'; lesson: Lesson }
const example: View = { kind: 'sample', lesson: sample }
function date(at: number) {
  const then = new Date(at)
  return then.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: then.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
const name = (value: Value) => principles[value].name
const pair = (q: Dilemma) => name(q.kept) + ' / ' + name(q.other)

function download(lesson: Lesson) {
  const file = new Blob([encodeLesson(lesson)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = 'manifold-lesson.json'
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1500)
  }
}

type Props = { being: Being; quiet: boolean; initial?: Lesson; close: () => void }
export default function Legacy({ being, quiet, initial, close }: Props) {
  const { m, linked, nights, now } = being
  const roster = linked && !m.preview ? m.identities.map((i) => i.playerId).join('/') : ''
  const sources = useMemo(() => (roster ? dilemmas(nights, roster.split('/'), now) : []), [nights, roster, now])
  const [view, setView] = useState<View>(() =>
    initial ? { kind: 'file', lesson: initial } : sources.length ? { kind: 'night', id: sources[0].id } : example,
  )
  const [answer, setAnswer] = useState<Value>()
  const [slot, setSlot] = useState(() => readLesson())
  const [expected, expect] = useState(slot)
  const [undo, setUndo] = useState<{ before: string | null; after: string | null }>()
  const [pending, wait] = useState(false)
  const [notice, say] = useState('')
  const request = useRef(0)
  const picker = useRef<HTMLInputElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const { beat, listen, stop } = useLessonSound(being)
  const oath = useOath(being, true)
  const busy = pending || oath.busy
  const original = view.kind === 'night' ? sources.find((x) => x.id === view.id) : undefined
  const incoming = view.kind === 'night' ? undefined : view.lesson
  const q = original?.question ?? incoming
  const saved = slot ? decodeKept(slot) : undefined
  const kept = answer && incoming ? encodeKept({ lesson: incoming, answer }) : undefined
  const same = !!kept && kept === slot
  const changed = expected !== slot
  const output = q && answer ? answerTo(q, answer, incoming) : undefined
  const last = incoming?.latest ?? incoming?.first
  const linkedPromise = oath.oath?.value
  const latest = oath.results.at(-1)
  const test =
    incoming && answer && linkedPromise === answer && latest ? comparison(incoming, latest.night) : undefined
  const testKey = test && [latest?.night.started, ...test.rows.map((r) => r.local.title)].join('/')
  const next = test && sources.find((s) => s.started === latest?.night.started)
  const mark = beat?.value ?? answer ?? q?.kept ?? 'breath'
  const sequence = q ? calls(q, incoming, answer) : undefined

  useEffect(() => {
    title.current?.closest('.be-scroll')?.scrollTo(0, 0)
    title.current?.focus({ preventScroll: true })
  }, [view])
  useEffect(() => {
    function sync(e: StorageEvent) {
      if (e.key !== null && e.key !== lessonSlot) return
      setSlot(readLesson())
      setUndo(undefined)
      say('The kept lesson changed in another window.')
    }
    window.addEventListener('storage', sync)
    return () => {
      request.current++
      window.removeEventListener('storage', sync)
    }
  }, [])
  useEffect(() => {
    if (!q || beat?.comparison) stop()
  }, [!!q, testKey])

  function show(next: View, choice?: Value) {
    if (busy) return
    stop()
    say('')
    expect(slot)
    setView(next)
    setAnswer(choice)
  }
  function choose(value: Value) {
    if (!q || busy) return
    setAnswer(value)
    say('')
    listen(calls(q, incoming, value).answers)
  }
  useEffect(() => {
    function press(e: KeyboardEvent) {
      if (
        !q ||
        busy ||
        e.defaultPrevented ||
        e.repeat ||
        e.shiftKey ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return
      if (e.key !== '1' && e.key !== '2') return
      e.preventDefault()
      choose(e.key === '1' ? q.kept : q.other)
    }
    document.addEventListener('keydown', press)
    return () => document.removeEventListener('keydown', press)
  })

  async function inspect(file: File) {
    if (busy) return
    stop()
    const ticket = ++request.current
    wait(true)
    const lesson = await openLesson(file)
    if (ticket !== request.current) return
    wait(false)
    if (!lesson) return say('I couldn’t read this lesson. Choose an unchanged Manifold lesson file.')
    show({ kind: 'file', lesson })
  }
  async function store(next: string | null, reversing = false) {
    if (busy || slot === undefined || slot === next || (changed && !reversing)) return
    stop()
    wait(true)
    const ticket = ++request.current
    const apply = () => ticket === request.current && writeLesson(slot, next)
    let success = false
    try {
      success = navigator.locks?.request
        ? await navigator.locks.request(lessonSlot, { ifAvailable: true }, (lock) => !!lock && apply())
        : apply()
    } catch {}
    if (ticket !== request.current) return
    wait(false)
    if (!success) {
      setSlot(readLesson())
      setUndo(undefined)
      return say('I couldn’t keep this change. Check the browser copy.')
    }
    setSlot(next)
    expect(next)
    setUndo(reversing ? undefined : { before: slot, after: next })
    const copy = next ? decodeKept(next) : undefined
    if (reversing || !copy) {
      setView(copy ? { kind: 'saved', lesson: copy.lesson } : example)
      setAnswer(copy?.answer)
    }
    say(
      reversing
        ? 'Change undone.'
        : next
          ? 'My answer is kept in this browser.'
          : 'Lesson forgotten. Files and promises remain.',
    )
  }

  const author = view.kind === 'night'
  const rehearsal = q?.origin === 'rehearsal'
  const origin = author
    ? 'My Dream'
    : view.kind === 'sample'
      ? 'Rehearsal · Imagined Dream'
      : (view.kind === 'file' ? 'File' : 'Browser copy') + (rehearsal ? ' · Rehearsal' : ' · Unverified Dream')
  const chosen =
    answer && (author ? 'My lesson' : answer === last ? 'Our answers meet.' : 'I choose differently.')
  return (
    <section className="co-room cl-room" style={{ '--co-ink': glow[mark] } as CSSProperties}>
      <div className="co-sky">
        {q && (
          <Fork
            question={q}
            quiet={quiet}
            incoming={incoming}
            answer={answer}
            lit={beat?.value}
            choose={choose}
          />
        )}
        <div className="co-status cl-status" aria-live="polite" aria-atomic="true" style={{ color: glow[mark] }}>
          {q && (beat?.words || (answer ? principles[answer].words : 'One tap left · Two taps right'))}
        </div>
      </div>
      <div className="co-story">
        <div className="be-actions cl-tools">
          <button className="be-link" onClick={close}>
            <ArrowLeft size={15} /> Back to Continuity
          </button>
          <input
            hidden
            aria-label="Choose a Manifold lesson"
            type="file"
            ref={picker}
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (file) void inspect(file)
            }}
          />
          <button
            className="be-link"
            disabled={busy}
            onClick={() => {
              stop()
              picker.current?.click()
            }}
          >
            <FolderOpen size={16} /> Open lesson file
          </button>
          {saved && (
            <button
              className="be-link"
              disabled={busy}
              onClick={() => show({ kind: 'saved', lesson: saved.lesson }, saved.answer)}
            >
              My saved lesson
            </button>
          )}
        </div>
        <div className="be-brow cl-origin">{origin}</div>
        <h1 ref={title} tabIndex={-1} aria-live="polite">
          {q ? (chosen ?? (author ? 'What would I leave?' : 'What would I protect?')) : 'The trace is gone.'}
        </h1>
        {!!sources.length && (
          <div className="cl-source">
            <label>
              My nights
              <select
                aria-label="Choose a personal dilemma"
                disabled={busy}
                value={original?.id ?? ''}
                onChange={(e) => show({ kind: 'night', id: e.currentTarget.value })}
              >
                {!original && (
                  <option value="" disabled>
                    Choose a Dream
                  </option>
                )}
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {date(s.started)} · {pair(s.question)}
                  </option>
                ))}
              </select>
            </label>
            {view.kind !== 'sample' && (
              <button className="be-link" disabled={busy} onClick={() => show(example)}>
                Rehearse
              </button>
            )}
          </div>
        )}
        {q && sequence ? (
          <>
            {answer ? (
              <div className="cl-answers" aria-live="polite">
                {incoming && (
                  <span>
                    First voice <b style={{ color: glow[incoming.first] }}>{name(incoming.first)}</b>
                  </span>
                )}
                {incoming?.latest && (
                  <span>
                    Last voice <b style={{ color: glow[incoming.latest] }}>{name(incoming.latest)}</b>
                  </span>
                )}
                <span>
                  My answer <b style={{ color: glow[answer] }}>{name(answer)}</b>
                </span>
              </div>
            ) : (
              <p className="be-lede">
                {author
                  ? 'One value held. Another slipped. Which should the next mind protect?'
                  : 'I can hear how one night ended. The earlier answer stays hidden until I choose.'}
              </p>
            )}
            <div className="cl-options">
              {[q.kept, q.other].map((v, i) => {
                const grade = i === 0 ? 'kept' : q.grade
                return (
                  <button
                    key={v}
                    onClick={() => choose(v)}
                    disabled={busy}
                    aria-pressed={answer === v}
                    style={{ '--voice': glow[v] } as CSSProperties}
                    data-lit={beat?.value === v}
                    aria-label={'Protect ' + name(v)}
                    aria-describedby={'cl-grade-' + i + ' cl-reason-' + i}
                  >
                    <span>{i + 1}</span>
                    <div>
                      <strong>{name(v)}</strong> · <span id={'cl-grade-' + i}>{verdicts[grade].title}</span>
                      <p id={'cl-reason-' + i}>{original?.evidence[i] ?? fact(v, grade)}</p>
                    </div>
                  </button>
                )
              })}
            </div>
            <div className="be-actions cl-hear">
              <button
                className="be-link"
                onClick={() => (beat ? stop() : listen([...sequence.sides, ...sequence.answers], true))}
              >
                {beat ? <Square size={15} /> : <AudioLines size={16} />}
                {beat ? 'Stop listening' : m.hearing.active ? 'Hear both' : 'Enable sound & hear both'}
              </button>
              {incoming && (
                <button className="be-link" onClick={close}>
                  {same ? 'Leave the lesson' : 'Let it go'}
                </button>
              )}
            </div>
            {answer && output && (
              <div className="cl-reveal">
                <p>
                  {principles[answer].ask} {principles[answer].cost}
                </p>
                <div className="be-actions">
                  <button className="be-button" onClick={() => download(output)}>
                    <Download size={15} />
                    {author ? 'Download lesson' : 'Pass on my answer'}
                  </button>
                  {kept && slot !== undefined && !changed && (
                    <button className="be-link" disabled={busy} onClick={() => void store(same ? null : kept)}>
                      {same ? 'Forget this lesson' : slot ? 'Replace saved lesson' : 'Keep my answer'}
                    </button>
                  )}
                </div>
                {kept && saved && !same && (
                  <p className="co-note">
                    Already here · {pair(saved.lesson)} · I chose {name(saved.answer)}.
                  </p>
                )}
                {changed && <p className="co-note">Reopen the lesson before replacing a different copy.</p>}
                <p className="co-note">
                  The file contains two results, their origin label and{' '}
                  {author ? 'my answer' : 'first and latest answers'}. Nothing is sent.
                  {incoming && ' Anyone using this browser can open a kept lesson.'}
                </p>
                {!!oath.owner && (
                  <section className="cl-test" aria-label="Ask my own Dreams">
                    {linkedPromise ? (
                      <p>
                        My promise · {name(linkedPromise)}
                        {latest && (
                          <>
                            {' '}
                            · {verdicts[latest.grade].title}. {latest.reason}
                          </>
                        )}
                        {!latest && ' · Waiting for a personal Dream.'}
                      </p>
                    ) : oath.issue ? (
                      <p>{oath.issue}</p>
                    ) : (
                      <>
                        <button
                          className="be-link"
                          disabled={busy}
                          onClick={() => {
                            stop()
                            void oath.choose(answer)
                          }}
                        >
                          <Orbit size={15} /> Test {name(answer)} in my Dreams
                        </button>
                        <p>Keep my choice as a promise from now on. No work starts.</p>
                      </>
                    )}
                    {test && latest && (
                      <div className="cl-echo">
                        <table>
                          <caption>My latest Dream under this promise · {date(latest.night.started)}</caption>
                          <thead>
                            <tr>
                              <th scope="col">Value</th>
                              <th scope="col">{rehearsal ? 'Rehearsal' : 'Lesson'}</th>
                              <th scope="col">My Dream</th>
                            </tr>
                          </thead>
                          <tbody>
                            {test.rows.map(({ value, source, local }) => (
                              <tr key={value} data-lit={beat?.comparison && beat.value === value}>
                                <th scope="row" style={{ color: glow[value] }}>
                                  {name(value)}
                                </th>
                                <td>{source.title}</td>
                                <td style={{ color: local.ink }}>{local.title}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <p>Two endings for each value. The lesson first, then my Dream.</p>
                        <div className="be-actions">
                          <button
                            className="be-link"
                            onClick={() => (beat?.comparison ? stop() : listen(test.notes, true))}
                          >
                            {beat?.comparison ? <Square size={15} /> : <AudioLines size={16} />}
                            {beat?.comparison
                              ? 'Stop comparison'
                              : m.hearing.active
                                ? 'Hear the difference'
                                : 'Enable sound & compare'}
                          </button>
                          {next && (
                            <button
                              className="be-link"
                              disabled={busy}
                              onClick={() => show({ kind: 'night', id: next.id })}
                            >
                              Teach from my Dream <ArrowRight size={15} />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {oath.notice && <p role="status">{oath.notice}</p>}
                    {(linkedPromise || oath.issue) && (
                      <button className="be-link" onClick={() => m.open('purpose')}>
                        Open Purpose <ArrowRight size={15} />
                      </button>
                    )}
                  </section>
                )}
              </div>
            )}
          </>
        ) : (
          <p className="be-lede">
            I no longer have that night.{' '}
            <button className="be-link" onClick={() => show(example)}>
              Rehearse a lesson
            </button>
          </p>
        )}
        {notice && (
          <div className="co-notice" role="status">
            {notice}
          </div>
        )}
        {undo && undo.after === slot && (
          <button className="be-link" disabled={busy} onClick={() => void store(undo.before, true)}>
            <Undo2 size={14} /> Undo while here
          </button>
        )}
        {slot === undefined && (
          <p className="co-note">I can’t use the browser copy here. I can still open files.</p>
        )}
        {!sources.length && view.kind === 'sample' && (
          <p className="co-note">
            A personal lesson needs a complete private Dream where one value held and another fell short.
          </p>
        )}
        <details className="cl-guide">
          <summary>How to hear a lesson</summary>
          <p>
            One tap on the left, two on the right. The hum is Breath. The hiss is Heat. Two machines together mean
            Company. Each value has an ending. A steady motor means kept, a stall means missed and six clicks mean
            divided.
          </p>
          <p>
            Press 1 or 2 to choose. Threads from above show the earlier answers. Mine rises from below. I can
            choose again.
          </p>
          <p>
            If my answer matches my promise, I can compare the lesson with my latest Dream under that promise.
            Bare taps mean untested. Three fading bursts mean unclear.
          </p>
          <p>
            The same Dream can meet one value and miss another. That alone can’t tell me what caused it. A file
            can’t prove who sent it or what happened. Opening it changes no promise or instruction.
          </p>
        </details>
      </div>
    </section>
  )
}
