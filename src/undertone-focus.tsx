import { useLayoutEffect, useMemo, useState } from 'react'
import { ArrowLeft, Ear, RotateCcw, VolumeX } from 'lucide-react'
import type { Mind } from './model'
import { recent, labels, materials } from './undertone-model'
import {
  chorus,
  accentSource,
  grid,
  voice,
  task,
  empty,
  remember,
  name,
  sight,
  keyFor,
  notable,
  options,
  source,
  visible,
  type Moment,
  type Memory,
  type Target,
  type Mode,
  type Impression,
} from './undertone-pattern'
import {
  predict,
  judge,
  question,
  calibration,
  strengths,
  resultLine,
  type Guess,
  type Result,
  type Calibration,
  type Certainty,
} from './undertone-anticipate'
import ListeningShell from './undertone-shell'
import { comparison, useAccent, type Accent, type Comparison } from './undertone-accent'
import EarMatch, { roomToListen } from './undertone-match'
import './undertone-focus.css'

type Lesson = {
  memory: Memory
  target: Target
  guess?: Guess
  results: Result[]
}
type Props = {
  moment: Moment
  guild: boolean
  family: ReadonlySet<string>
  muted: ReadonlySet<string>
  now: number
  until: number
  h: Mind['hearing']
  quiet: boolean
  audible: boolean
  back: () => void
  toggle: () => void
  summarize: (c: Calibration) => void
}
const modes: Mode[] = ['all', 'voice', 'task', 'wave', 'grid']
const names: Record<Mode, string> = { all: 'Chorus', voice: 'Voice', task: 'Task', wave: 'Wave', grid: 'Draw' }
const when = (at: number) => new Date(at).toLocaleTimeString()
const clock = (d: number) => Math.max(0, Math.ceil(d / 1000)) + ' s'
function attend(
  prev: Lesson | undefined,
  o: Moment,
  family: ReadonlySet<string>,
  muted: ReadonlySet<string>,
): Lesson {
  const memory = remember(prev?.memory ?? empty(), o, family, muted, Date.now())
  if (!prev) {
    const first = memory.history[0]
    return { memory, target: first?.page ? chorus : grid, results: [] }
  }
  if (memory === prev.memory) return prev
  const { guess, results, target } = prev
  return guess
    ? { memory, target: guess.target, results: [judge(memory.history, guess), ...results] }
    : { memory, target, results }
}
function fresh(frames: Impression[], now: number) {
  const last = frames.at(-1)!
  const page = recent(last.page, now),
    grid = recent(last.grid, now)
  if (page === last.page && grid === last.grid) return frames
  return [...frames.slice(0, -1), { ...last, page, grid }]
}
function readLabel(o: Impression, t: Target) {
  if (t.mode === 'grid' || !o.page) return name(t)
  if (t.mode === 'voice') {
    const jobs = visible(o.page, t)
    return name(t) + ' · ' + ([...new Set(jobs.map((p) => labels[p.kind]))].join(' + ') || 'Out of view')
  }
  if (t.mode === 'task') return name(t) + (visible(o.page, t).length ? '' : ' · Out of view')
  return name(t)
}
function answerLine(g: Guess, last: Impression) {
  const q = question(last, g.target)
  return name(g.target) + ' · ' + (g.yes ? q.yes : q.no) + ' · ' + g.confidence + '%'
}
function recap(r: Result) {
  return (
    <>
      <strong>
        {r.match === undefined ? 'Unanswered' : r.match ? 'I heard it coming.' : 'I was surprised.'}
      </strong>{' '}
      {r.who} · {r.expectation} · {r.confidence}% · {r.answer}
    </>
  )
}
function lesson(s: Calibration, results: Result[]) {
  if (!results.length) return null
  return (
    <details className="un-insight">
      <summary>{resultLine(s)}</summary>
      {s.total > 0 && (
        <small>
          Mean squared error · {s.error} of 100. Lower is closer. A confident miss costs more than a hesitant one.
          These are only the guesses in this exercise.
        </small>
      )}
      <ol>
        {results.map((r) => (
          <li key={r.step}>{recap(r)}</li>
        ))}
      </ol>
    </details>
  )
}

export default function Focus({
  moment,
  guild,
  family,
  muted,
  now,
  until,
  h,
  quiet,
  audible,
  back,
  toggle,
  summarize,
}: Props) {
  const [trial, set] = useState<Lesson>(() => attend(undefined, moment, family, muted))
  const [confidence, rate] = useState<Certainty>(75)
  const [exercise, practice] = useState<{ id: number; choice: Comparison }>()
  useLayoutEffect(() => {
    set((prev) => attend(prev, moment, family, muted))
  }, [moment.id])
  const { memory, target, guess, results } = trial
  const board = useMemo(() => calibration(results), [results])
  useLayoutEffect(() => {
    summarize(board)
  }, [board, summarize])
  const history = fresh(memory.history, now)
  const last = history.at(-1)!
  const live = source(last, target)
  const sighting = sight(history, target)
  const field = options(history, target)
  const events = notable(history)
  const questionNow = question(last, target)
  const marked = results[0]?.step === last.id ? results[0] : undefined
  const callers = [...new Set(last.page?.points.map((p) => p.voice))]
  const matching = exercise?.id === last.id && audible && callers.length >= 2 ? exercise.choice : undefined
  const stopAt = Math.min(until, last.due ?? until)
  useLayoutEffect(() => {
    if (exercise && !matching) practice(undefined)
  }, [exercise, matching])
  const selected =
    target.mode === 'voice' ? target.voice : target.mode === 'task' ? target.point.voice : undefined
  const points = last.page ? visible(last.page, target) : []
  const kind = target.mode === 'wave' && points.length ? target.kind : points[0]?.kind
  const accent: Accent = {
    turn: sighting.turn,
    ...(target.mode === 'all' ? accentSource(history, sighting.turn) : { kind, voice: selected }),
    grid: target.mode === 'grid',
    match: marked?.key === keyFor(target) ? marked.match : undefined,
  }
  const cue = last.id + '/' + keyFor(target) + '/' + sighting.turn
  const { replay, sounding, message } = useAccent(h, accent, cue, audible && !matching ? until : 0)
  const hint =
    message ||
    (!audible
      ? h.mix.still
        ? 'Stillness is on.'
        : 'Only the field moves.'
      : sighting.turn === 'unknown'
        ? 'Three dry taps · no reading'
        : target.mode === 'grid'
          ? 'Center · the weight of the guild'
          : (accent.voice ? 'Five taps · Voice ' + accent.voice + ' · ' : '') +
            (accent.kind ? materials[accent.kind] : 'Fading air'))
  const progress = last.due ? Math.min(1, Math.max(0, (last.due - now) / (last.due - last.started))) : undefined
  const left = last.due ? (now >= last.due ? 'Listening…' : 'Next in ' + clock(last.due - now)) : 'Last reading'
  const willing = !!predict(last, target, true, confidence, now) && !guess
  const match =
    target.mode === 'wave'
      ? sighting.quantity + ' / ' + target.voices.length
      : target.mode === 'task'
        ? sighting.quantity
          ? 'Here'
          : 'Away'
        : target.mode === 'grid'
          ? sighting.turn === 'higher'
            ? 'Rising'
            : sighting.turn === 'lower'
              ? 'Falling'
              : sighting.turn === 'same'
                ? 'Level'
                : 'Draw'
          : String(sighting.quantity)
  const unit =
    target.mode === 'voice'
      ? sighting.quantity === 1
        ? 'task'
        : 'tasks'
      : target.mode === 'task'
        ? 'task'
        : target.mode === 'grid'
          ? 'power'
          : sighting.quantity === 1
            ? 'voice'
            : 'voices'
  function choose(next: Target) {
    set((old) => (old.memory === memory ? { ...old, target: next } : old))
  }
  function commit(yes: boolean) {
    if (!willing || document.hidden || Date.now() >= until) return
    const g = predict(last, target, yes, confidence, Date.now())
    if (g) set((old) => (old.memory === memory && !old.guess ? { ...old, guess: g } : old))
  }
  const open = history[history.length - 1].page
  const seen = field[target.mode]
  const firstTask = points[0]
  return (
    <div className={'un-focus' + (sounding ? ' un-playing' : '')}>
      <div className="un-focus-tools">
        <button className="be-link" onClick={back}>
          <ArrowLeft size={16} /> Return to field
        </button>
        <div>
          {audible && !matching && (
            <button className="be-link" onClick={replay}>
              <RotateCcw size={15} /> Hear again
            </button>
          )}
          <button className="be-button" onClick={toggle} disabled={h.mix.still} aria-pressed={audible}>
            {audible ? <VolumeX size={16} /> : <Ear size={16} />}
            {audible ? 'Mute watch' : 'Listen'}
          </button>
        </div>
      </div>
      <div className="un-focus-body">
        <section className="un-chamber" aria-label="Trace of observed voices">
          <div className="un-shell">
            <ListeningShell
              history={history}
              target={matching ? chorus : target}
              quiet={quiet}
              speaking={sounding}
              progress={progress}
              pick={(n) => {
                if (!matching) choose(voice(n))
              }}
            />
            <div className="un-pupil">
              <b>{matching ? '1 · 2' : live ? match : '—'}</b>
              <span>{matching ? 'practice' : live ? unit : 'gap'}</span>
            </div>
          </div>
          <div className="un-trace-word">
            <span>{matching ? 'Center · listen for spacing' : hint}</span>
            <time>{left}</time>
          </div>
          {!matching && guild && target.mode !== 'grid' && callers.length >= 2 && audible && (
            <button
              className="be-link un-compare"
              disabled={!roomToListen(stopAt, now, h.mix.pitch)}
              onClick={() => {
                if (!roomToListen(stopAt, Date.now(), h.mix.pitch) || document.hidden) return
                const choice = comparison(callers, selected)
                if (choice) practice({ id: last.id, choice })
              }}
            >
              <Ear size={16} />
              Compare by ear
            </button>
          )}
          {!matching && guild && target.mode !== 'grid' && open && events.length > 0 && (
            <div className="un-incidents" role="group" aria-label="Pick out a change">
              {events.map((v) => (
                <button className="be-link" key={v.message} onClick={() => choose(v.target)}>
                  {v.message}
                </button>
              ))}
            </div>
          )}
        </section>
        {matching ? (
          <EarMatch
            choice={matching}
            h={h}
            now={now}
            callers={callers}
            until={stopAt}
            back={() => practice(undefined)}
          />
        ) : (
          <section className="un-probe" aria-label="Anticipate the next reading">
            {guild && (
              <div className="un-tabs" role="group" aria-label="Follow a pattern">
                {modes.map((mode) => (
                  <button
                    key={mode}
                    aria-pressed={target.mode === mode}
                    disabled={!field[mode].length}
                    onClick={() => {
                      if (mode === target.mode) return
                      if (mode === 'task' && selected && firstTask) choose(task(firstTask))
                      else if (mode === 'voice' && selected) choose(voice(selected))
                      else choose(field[mode][0])
                    }}
                  >
                    {names[mode]}
                  </button>
                ))}
              </div>
            )}
            <div className="un-sighting" aria-live="polite">
              <div className="be-brow">
                {live ? (
                  <>
                    {target.mode === 'grid' ? 'Public draw' : 'Cycle ' + open!.height.toLocaleString('en-US')}{' '}
                    <span>/</span> {when(live.at)}
                  </>
                ) : (
                  'Reading unavailable'
                )}
              </div>
              <h1>{sighting.summary}</h1>
              <p>{sighting.detail}</p>
            </div>
            {(target.mode === 'voice' || target.mode === 'task' || target.mode === 'wave') && (
              <select
                aria-label={'Follow one ' + names[target.mode].toLowerCase()}
                value={keyFor(target)}
                onChange={(e) => {
                  const choice = seen.find((t) => keyFor(t) === e.target.value)
                  if (choice) choose(choice)
                }}
              >
                {seen.map((t) => (
                  <option key={keyFor(t)} value={keyFor(t)}>
                    {readLabel(last, t)}
                  </option>
                ))}
              </select>
            )}
            {target.mode === 'all' && live && (
              <small>
                Touch a light to isolate one voice. A wave takes three other hands, one kind of task and the same
                start cycle.
              </small>
            )}
            {marked && (
              <div role="status" className={'un-reveal' + (marked.match === false ? ' un-surprise' : '')}>
                {recap(marked)}
              </div>
            )}
            <div className="un-future">
              {guess ? (
                <div role="status">
                  <div className="be-brow">My prediction</div>
                  <h2>{answerLine(guess, last)}</h2>
                  <small>I can explore until the next reading brings me back.</small>
                </div>
              ) : willing ? (
                <>
                  <h2>{questionNow.ask}</h2>
                  <div className="un-certainty" role="group" aria-label="My confidence">
                    <small>How sure am I?</small>
                    {strengths.map((c) => (
                      <button key={c} aria-pressed={confidence === c} onClick={() => rate(c)}>
                        {c}%
                      </button>
                    ))}
                  </div>
                  <div className="un-bet">
                    <button className="be-button" onClick={() => commit(true)}>
                      {questionNow.yes}
                    </button>
                    <button className="be-button" onClick={() => commit(false)}>
                      {questionNow.no}
                    </button>
                  </div>
                  <small>One prediction per reading. No duty or order follows.</small>
                </>
              ) : (
                <small>
                  {!last.due
                    ? 'This is the last reading of the watch.'
                    : !live
                      ? 'I need a fresh reading before I predict.'
                      : 'The next reading is underway.'}
                </small>
              )}
            </div>
            {lesson(board, results)}
            <details className="un-insight">
              <summary>How I hear this</summary>
              {guild && (
                <>
                  <p>
                    A light is one other hand on the first page of up to 100 tasks. Only started work appears. A
                    hand can carry several tasks. Every voice and machine gets a temporary number in this
                    exercise.
                  </p>
                  <p>
                    Five taps identify a single voice. Ratchet, stone, steam and engine give one visible kind of
                    work. One intake of air means an entrance. Two mean a return. The three overlapping breaths of
                    a wave mark a common start.
                  </p>
                  <p>
                    Inner rings remember earlier samples. The outer ring shows what I hear now. Fading air marks
                    an absence. A task can leave the page for many reasons. I cannot tell whether anyone is awake
                    or a task succeeded.
                  </p>
                </>
              )}
              <p>
                The center breath follows reported power. Public totals cannot identify a hand. Three dry taps
                mark missing evidence. A gap breaks the comparison.
              </p>
              <p>
                After my prediction I hear one final tap for a match or two for a surprise. All traces fade when I
                leave this exercise. It uses only this watch’s readings.
              </p>
            </details>
          </section>
        )}
      </div>
    </div>
  )
}
