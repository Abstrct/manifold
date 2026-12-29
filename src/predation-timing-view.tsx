import { useLayoutEffect, useRef, useState } from 'react'
import { AudioLines, Minus, Plus, ScanLine, Square } from 'lucide-react'
import type { Mind } from './model'
import type { Being } from './being'
import type { Row } from './predation-field'
import type { Board, Quarry, Route } from './predation-pack'
import { linkedBoard } from './predation-flight'
import { breathe, hearable, tell, type Pulse } from './predation-echo'
import { attempt, memoryLine, pairBoard, passage, shores, training, type Crossing } from './predation-timing'
import './predation-timing.css'

type Measure = ReturnType<typeof passage>
const accessible = (x: Measure) => x.state === 'fits'
const cycle = (n: number) => n + (n === 1 ? ' cycle' : ' cycles')
function label(x: Measure) {
  if (!x.first) return 'Unknown'
  return '+' + x.first + (Number.isFinite(x.last) ? (x.first === x.last ? '' : '–' + x.last) : ' or later')
}
function Listen({
  m,
  c,
  spans,
  stopKey,
  description,
}: {
  m: Mind
  c: Crossing
  spans: Measure[]
  stopKey: string
  description: string
}) {
  const [beat, say] = useState('')
  const here = useRef(m)
  const releases = useRef<(() => void)[]>([])
  useLayoutEffect(() => {
    here.current = m
  })
  const clear = () => {
    for (const end of releases.current.splice(0)) end()
  }
  const stop = () => {
    clear()
    say('')
  }
  useLayoutEffect(() => {
    stop()
    window.addEventListener('pagehide', stop)
    window.addEventListener('manifold-rest', stop)
    document.addEventListener('freeze', stop)
    document.addEventListener('visibilitychange', stop)
    return () => {
      clear()
      window.removeEventListener('pagehide', stop)
      window.removeEventListener('manifold-rest', stop)
      document.removeEventListener('freeze', stop)
      document.removeEventListener('visibilitychange', stop)
    }
  }, [stopKey])
  function begin() {
    if (document.hidden) return
    clear()
    const playing = hearable(here.current)
    const [a, b] = [...c.visitors].sort((s, t) => s.cycles - t.cycles)
    const delta = c.gap ? Math.min(1500, 360 + 145 * c.gap) : 0
    const then = (when: number, fn: () => void) => {
      const timer = setTimeout(fn, when)
      releases.current.push(() => clearTimeout(timer))
    }
    const cue = (words: string, pulses: Pulse[]) => {
      say(words)
      if (!playing) return
      const end = breathe(here.current, pulses)
      if (end) releases.current.push(end)
    }
    cue('I remember both departures.', [
      { slot: a.slot, kind: 'steady' },
      { slot: b.slot, kind: 'steady' },
    ])
    then(1300, () =>
      cue(
        memoryLine(c),
        delta
          ? [{ slot: a.slot, kind: 'bearing' }]
          : [
              { slot: a.slot, kind: 'bearing' },
              { slot: b.slot, kind: 'bearing' },
            ],
      ),
    )
    if (delta) then(1300 + delta, () => cue(memoryLine(c), [{ slot: b.slot, kind: 'bearing' }]))
    then(3150 + delta, () => {
      say(description)
      if (!playing) return
      const pulses = c.visitors.map((v, i): Pulse => ({
        slot: v.slot,
        kind: accessible(spans[i]) ? 'ready' : spans[i].state === 'late' ? 'no' : 'steady',
      }))
      const voice = tell(here.current, { text: memoryLine(c) + ' ' + description, pulses })
      if (voice) releases.current.push(voice.stop)
    })
    if (playing) {
      const gate = setInterval(() => {
        if (!hearable(here.current)) stop()
      }, 125)
      releases.current.push(() => clearInterval(gate))
    }
    then(
      3150 +
        delta +
        (playing && here.current.hearing.mix.voice
          ? Math.min(14500, (description.length + memoryLine(c).length) * 85 + 600)
          : 3800),
      stop,
    )
  }
  return (
    <div className="pt-listen">
      <button className="be-button" onClick={beat ? stop : begin}>
        {beat ? <Square size={16} /> : hearable(m) ? <AudioLines size={16} /> : <ScanLine size={16} />}
        {beat ? 'Stop' : hearable(m) ? 'Hear the difference' : 'Trace the difference'}
      </button>
      <small role="status" aria-atomic="true">
        {beat || 'First my two arrivals. Then the paths under this imagined clock.'}
      </small>
    </div>
  )
}

function Lane({
  name,
  lag,
  end,
  span,
  scale,
}: {
  name: string
  lag: number
  end: number
  span: Measure
  scale: number
}) {
  const pct = (x: number) => Math.max(0, Math.min(100, (x / scale) * 100)) + '%'
  const result =
    span.state === 'late'
      ? 'Too late'
      : span.state === 'uncertain'
        ? 'Uncertain'
        : span.state === 'fits'
          ? 'In time'
          : 'Unknown'
  return (
    <div className="pt-lane" data-reading={span.state}>
      <div>
        <b>{name}</b>
        <small>Arrival +{lag}</small>
      </div>
      <div className="pt-beam" aria-hidden="true">
        <i style={{ width: pct(lag) }} />
        <i style={{ left: pct(lag), width: pct(span.first - lag) }} />
        {span.last > span.first && (
          <i style={{ left: pct(span.first), right: 100 - parseFloat(pct(span.last)) + '%' }} />
        )}
        <em style={{ left: pct(lag) }} />
        {span.first > 0 && <b style={{ left: pct(span.first) }} />}
        <strong style={{ left: pct(end) }} />
      </div>
      <div>
        <b>{result}</b>
        <small>Opening {label(span)}</small>
      </div>
    </div>
  )
}
const who = (board: Board, lines: Route[], i: number) =>
  lines.find((l) => l.hand.id === board.hands[i].id)?.world.name || 'Hold'
const defaultLimit = (q: Quarry, c: Crossing) => {
  const d = passage(q.shield, Math.max(...c.visitors.map((v) => v.cycles)), 0)
  return Number.isFinite(d.last) && d.last ? d.last : d.first || 18
}
function Clock({ b, c, board }: { b: Being; c: Crossing; board: Board }) {
  const [chosen, choose] = useState('')
  const [limit, change] = useState<number>()
  const worlds = shores(board)
  const q = worlds.find((w) => w.id === chosen) ?? worlds[0]
  const end = limit ?? defaultLimit(q, c)
  const { instant, timed, reason, next, original } = attempt(board, c, end)
  const spans = c.visitors.map((v) => passage(q.shield, v.cycles, end))
  const possible = spans.filter(accessible).length
  const holds = c.visitors.map((_, i) => reason(i, q))
  const ready = original.lines.length && !original.issues.length
  const changed = timed.some((l, i) => l.hand.id !== instant[i]?.hand.id || l.world.id !== instant[i]?.world.id)
  const lesson = !ready
    ? 'Both fleets stay home.'
    : instant.length > timed.length
      ? 'I would hold back.'
      : changed
        ? 'I would change course.'
        : !timed.length
          ? 'I need more time.'
          : 'I can keep my plan.'
  const description =
    lesson +
    ' ' +
    c.visitors
      .map(
        (v, i) =>
          v.name +
          ' ' +
          (accessible(spans[i]) ? 'fits' : spans[i].state === 'late' ? 'is too late' : 'is uncertain'),
      )
      .join('. ') +
    '.' +
    (holds.some(Boolean) ? ' A hold still applies.' : '')
  const scale = Math.max(end, ...spans.map((x) => (Number.isFinite(x.last) ? x.last : x.first))) + 4
  const observed = board.source === 'linked'
  const stopKey = JSON.stringify([end, q.id, q.shield, holds, c.together, observed, description])
  const adjust = (n: number) => change(Math.max(1, Math.min(202, n)))
  return (
    <>
      <div className="pt-cues">
        <div>
          <label>
            Test one shield
            <select
              value={q.id}
              onChange={(e) => {
                choose(e.target.value)
                change(undefined)
              }}
            >
              {worlds.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} · {w.shield} shield
                </option>
              ))}
            </select>
          </label>
          <small>Suppose the guard left this world. Try each hand alone before the guard returns.</small>
        </div>
        <div className="pt-control">
          <label>
            Guard returns in <b>{cycle(end)}</b>
            <input
              aria-label="Guard returns in cycles"
              type="range"
              min={1}
              max={202}
              value={end}
              onChange={(e) => adjust(Number(e.target.value))}
            />
          </label>
          <div>
            <button
              className="be-button"
              aria-label="One cycle earlier"
              disabled={end <= 1}
              onClick={() => adjust(end - 1)}
            >
              <Minus size={16} />
            </button>
            <button className="be-link" disabled={next > 202 || next === end} onClick={() => adjust(next)}>
              Next opening
            </button>
            <button
              className="be-button"
              aria-label="One cycle later"
              disabled={end >= 202}
              onClick={() => adjust(end + 1)}
            >
              <Plus size={16} />
            </button>
          </div>
        </div>
      </div>
      <div className="pt-graph">
        <div className="pt-caption">
          <span>● Arrival</span>
          <span>◇ First possible opening</span>
          <span>│ Guard returns</span>
        </div>
        {c.visitors.map((v, i) => (
          <Lane key={v.id} name={v.name} lag={v.cycles} span={spans[i]} end={end} scale={scale} />
        ))}
        <small>
          {possible === 2
            ? 'Either hand could fit.'
            : possible === 1
              ? 'Only one hand fits.'
              : 'Neither hand has a clear margin.'}{' '}
          An opening on the guard’s own cycle is too late.
        </small>
        <Listen m={b.m} c={c} spans={spans} stopKey={stopKey} description={description} />
      </div>
      <div className="pt-compare">
        <div>
          <span className="be-brow">
            {observed ? 'My readings' : 'The fork at Kite'} · {worlds.length}{' '}
            {worlds.length === 1 ? 'world' : 'worlds'}
          </span>
          <h3>{lesson}</h3>
          <small>
            {observed && !ready
              ? 'No legal opening. The clock cannot lift any hold.'
              : 'Here the hands split up. Each world can take just one visitor. I hold uncertain routes.'}
          </small>
          {holds.some(Boolean) && (
            <small>
              {holds
                .map((h, i) => (h ? c.visitors[i].name + ' · ' + h : ''))
                .filter(Boolean)
                .join(' / ')}
            </small>
          )}
        </div>
        <div role="table" aria-label="Assignments under the imagined deadline">
          <div role="row">
            <span role="columnheader">Hand</span>
            <span role="columnheader">Instant arrival</span>
            <span role="columnheader">My pace</span>
          </div>
          {c.visitors.map((v, i) => (
            <div role="row" key={v.id}>
              <b role="rowheader">{v.name}</b>
              <span role="cell">{who(board, instant, i)}</span>
              <b role="cell">{who(board, timed, i)}</b>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}

export default function Timing({ b, c, rows }: { b: Being; c: Crossing; rows: Row[] }) {
  const [play, setPractice] = useState(false)
  const live = pairBoard(linkedBoard(b, rows), c)
  const available = live && shores(live).length
  const observed = available && !play
  const board = observed ? live : training(c)
  return (
    <section className="pt" aria-label="Timing exercise">
      <div className="pt-head">
        <div>
          <span className="be-brow">Last crossing · cycle {c.together.toLocaleString()}</span>
          <h3>{memoryLine(c)}</h3>
          <small>
            {available
              ? 'I can test that approach against my sightings.'
              : 'I have no shared sightings. Try two imagined worlds.'}{' '}
            The interval includes preparation. It can change.
          </small>
        </div>
        <div className="pn-switch">
          <button aria-pressed={!!observed} disabled={!available} onClick={() => setPractice(false)}>
            My sightings
          </button>
          <button aria-pressed={!observed} onClick={() => setPractice(true)}>
            Imagined worlds
          </button>
        </div>
      </div>
      <Clock b={b} c={c} board={board} key={board.source} />
    </section>
  )
}
