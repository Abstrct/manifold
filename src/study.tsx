import { useEffect, useMemo, useState } from 'react'
import { Activity, Download, Ear, Timer, Trash2 } from 'lucide-react'
import { useMind } from './model'
import {
  discardStudy,
  exercises,
  pairRun,
  report,
  savedPairs,
  startStudy,
  stopStudy,
  useSession,
  type Pair,
  type Summary,
  type Observation,
} from './baseline'
import './study.css'

const seconds = (ms: number | null) => (ms === null ? '—' : (ms / 1000).toFixed(2) + ' s')
const duration = (ms: number) => Math.floor(ms / 60000) + 'm ' + Math.floor((ms % 60000) / 1000) + 's'
const result = (v: Summary['sound']) => (v.cues ? v.correct + '/' + v.cues + ' · ' + seconds(v.meanMs) : '—')
const votes = (v: Summary['shadow']['live']) =>
  v.accept + v.decline + v.amend + v.pending ? [v.accept, v.decline, v.amend, v.pending].join(' / ') : '—'
const title = (bodies: number, player: boolean) =>
  (bodies === 1 ? '1 body' : bodies + ' bodies') + ' · ' + (player ? 'Playing' : 'Observing')
const sum = (s: Summary, key: keyof Summary['sources'][number]) => s.sources.reduce((n, t) => n + t[key], 0)

function Compare({ pair }: { pair: Pair }) {
  const rows: [string, (s: Summary) => string | number | null][] = [
    ['Time in view', (s) => duration(s.visibleMs)],
    ['First check or order', (s) => seconds(s.firstMs)],
    ['Repeat checks / total', (s) => sum(s, 'repeats') + ' / ' + sum(s, 'inspections')],
    ['Orders attempted', (s) => sum(s, 'orders')],
    ['Responses / signals', (s) => s.answers + ' / ' + s.signals],
    ['Mean response', (s) => seconds(s.meanResponseMs)],
    ['Wrong-world corrections', (s) => s.corrections],
    ['Chosen pauses', (s) => s.stillness],
    ['Uncertainty / 5', (s) => s.uncertainty],
    ['Calm / 5', (s) => s.calm],
    ['By ear', (s) => result(s.sound)],
    ['Muted', (s) => result(s.silent)],
  ]
  return (
    <>
      <table className="study-grid">
        <thead>
          <tr>
            <th>Observation</th>
            <th>Before</th>
            <th>After</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{value(pair.before) ?? '—'}</td>
              <td>{pair.after ? (value(pair.after) ?? '—') : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details>
        <summary>Orders by source and shadow choices</summary>
        {[pair.before, pair.after].map(
          (s, i) =>
            s && (
              <div key={i} className="study-detail">
                <b>{i ? 'After' : 'Before'}</b>
                {s.sources.map((v, j) => (
                  <p key={j}>
                    Source {j + 1} · {v.inspections} checks · {v.orders} attempts
                  </p>
                ))}
                <p>Accept / Decline / Amend / Pending</p>
                <p>Rehearsal · {votes(s.shadow.rehearsal)}</p>
                <p>Live · {votes(s.shadow.live)}</p>
              </div>
            ),
        )}
      </details>
    </>
  )
}

function TimerReadout({ run }: { run: Observation }) {
  const [ms, set] = useState(() => run.elapsed())
  useEffect(() => {
    const interval = window.setInterval(() => set(run.elapsed()), 1000)
    return () => window.clearInterval(interval)
  }, [run])
  return (
    <div className="row study-timer">
      <Timer size={20} />
      {duration(ms)}
    </div>
  )
}

function Review({ run, changed, save }: { run: Summary; changed: boolean; save: (run: Summary) => void }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        function answer(name: string) {
          return form.get(name) ? Number(form.get(name)) : null
        }
        save({
          ...run,
          corrections: answer('corrections'),
          stillness: answer('stillness'),
          uncertainty: answer('uncertainty'),
          calm: answer('calm'),
        })
      }}
    >
      <p className="quiet">
        {changed ? 'A change of bodies ended this run. ' : ''}
        {title(run.bodies, run.player)} · {duration(run.visibleMs)}. All answers are optional.
      </p>
      <div className="study-answers">
        <label>
          Wrong-world corrections
          <input name="corrections" type="number" min="0" max="9999" placeholder="Unreported" />
        </label>
        <label>
          Pauses I chose to enjoy
          <input name="stillness" type="number" min="0" max="9999" placeholder="Unreported" />
        </label>
        {['Uncertainty', 'Calm'].map((q) => (
          <label key={q}>
            {q}
            <select name={q.toLowerCase()} defaultValue="">
              <option value="">Unreported</option>
              {[1, 2, 3, 4, 5].map((n) => (
                <option value={n} key={n}>
                  {n}
                  {n === 1 ? ' · None' : n === 5 ? ' · Very high' : ''}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <p className="notice">
        Count a correction when you meant to act elsewhere. Count a pause only when you chose to stay and listen
        or look.
      </p>
      <button className="primary" type="submit">
        Save run
      </button>
      <button className="text-link" type="button" onClick={discardStudy}>
        Discard this run
      </button>
    </form>
  )
}

function download(pairs: Pair[]) {
  const url = URL.createObjectURL(new Blob([report(pairs)], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'manifold-study.json'
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 3000)
}

export function Study() {
  const mind = useMind()
  const session = useSession()
  const [pairs, setPairs] = useState(savedPairs)
  const [index, choose] = useState(0)
  const [erasing, erase] = useState(false)
  const [problem, warn] = useState('')
  const count = mind.bodies.length || 1
  const next = pairs.find((p) => !p.after && p.before.bodies === count && p.before.player === !!mind.identity)
  const past = useMemo(() => exercises(count), [count, session.phase])
  function store(runs: Pair[]) {
    try {
      if (!runs.length) localStorage.removeItem('echo.studyPairs')
      else localStorage.setItem('echo.studyPairs', JSON.stringify(runs))
      setPairs(runs)
      choose(0)
      warn('')
      erase(false)
      discardStudy()
    } catch {
      warn('Storage unavailable. The run is still here until this page closes.')
    }
  }
  return (
    <div className="study">
      <section>
        <div className="study-caption">
          <Activity size={16} /> Private study
        </div>
        <h3>
          {session.phase === 'idle'
            ? 'How I notice'
            : session.phase === 'running'
              ? 'Observing'
              : 'Recall this run'}
        </h3>
        {session.phase === 'idle' ? (
          <>
            <p className="quiet">
              {title(count, !!mind.identity)}. Measure when I check a world, check again or send an order. Repeat
              with the same number of bodies to compare.
            </p>
            <button
              className="primary"
              onClick={() => {
                startStudy(mind)
                mind.open(null)
                mind.notify('Study running. Reopen Study to stop and review.')
              }}
            >
              {next ? 'Start retest' : 'Start baseline'}
            </button>
            <p className="notice">
              Only this browser keeps totals and optional ratings. No audio, names or command text. Reloading
              discards unfinished runs.
            </p>
          </>
        ) : session.phase === 'running' ? (
          <>
            <TimerReadout run={session.run} />
            <p className="quiet">
              Leave this panel to play. The clock pauses while the tab is hidden. A change in bodies ends the run.
            </p>
            <button className="primary" onClick={() => stopStudy()}>
              Stop and review
            </button>
            <button className="text-link" onClick={() => mind.open(null)}>
              Continue observing
            </button>
          </>
        ) : (
          <Review
            changed={session.changed}
            run={session.run}
            save={(summary) => store(pairRun(pairs, summary))}
          />
        )}
        {problem && (
          <p role="alert" className="notice problem">
            {problem}
          </p>
        )}
        {session.phase === 'idle' && !!pairs.length && (
          <div className="study-controls">
            <button className="text-link" onClick={() => download(pairs)}>
              <Download size={15} />
              Export totals
            </button>
            {erasing ? (
              <>
                <p className="notice">
                  Erase all saved study runs? Your game memories and practice history will stay.
                </p>
                <button className="secondary" onClick={() => store([])}>
                  Erase all runs
                </button>
                <button className="text-link" onClick={() => erase(false)}>
                  Keep runs
                </button>
              </>
            ) : (
              <button className="text-link" onClick={() => erase(true)}>
                <Trash2 size={15} />
                Erase runs
              </button>
            )}
          </div>
        )}
      </section>
      <section>
        <div className="study-caption">
          <Ear size={16} />
          Practice · {count === 1 ? '1 body' : count + ' bodies'}
        </div>
        <div className="study-results">
          <div>
            By ear <b>{result(past.sound)}</b>
          </div>
          <div>
            Muted <b>{result(past.silent)}</b>
          </div>
        </div>
        <p className="notice">
          Two simulated bearings. Correct cues / total and mean time per cue across practice with this many
          bodies.
        </p>
        {pairs.length ? (
          <>
            <select aria-label="Compare study runs" value={index} onChange={(e) => choose(+e.target.value)}>
              {pairs.map(({ before, after }, i) => (
                <option key={i} value={i}>
                  {i === 0 ? 'Latest' : '#' + (i + 1)} · {title(before.bodies, before.player)} ·{' '}
                  {after ? 'Paired' : 'Before'}
                </option>
              ))}
            </select>
            <Compare pair={pairs[index]} />
          </>
        ) : (
          <div className="study-instructions">
            <h3>Before and after</h3>
            <p className="quiet">
              Keep a first reading, then repeat the same tasks after practice. Try both one body and two. Each
              gets its own comparison.
            </p>
            <p className="notice">
              A repeat means revisiting the same detail within 30 seconds. A response means checking or directing
              the affected body within 30 seconds of a new signal.
            </p>
          </div>
        )}
        <p className="notice">A dash means no reading. Only you can report calm or a chosen pause.</p>
      </section>
    </div>
  )
}
