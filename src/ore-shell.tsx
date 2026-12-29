import { memo, useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, Clock3, History, Orbit, Pause, Play, RotateCcw, Split } from 'lucide-react'
import { useMind } from './model'
import { sound } from './hearing'
import { locations } from './perception'
import { guildNames } from './birth-model'
import {
  describeCell,
  eightDays,
  intervention,
  isMira,
  oreLandmarks,
  recordFor,
  rememberOre,
  sampleOre,
  sequence,
  type OrePrint,
  type Seam,
} from './ore-memory'
import { oreTrace } from './ore-track'
import './ore-shell.css'

const count = [0, 1, 2, 3, 4, 5]
const clock = (ms: number) => {
  const n = Math.max(0, Math.ceil(ms / 1000))
  return [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60].map((x) => String(x).padStart(2, '0')).join('∶')
}
const when = (t: number, precise = false) =>
  new Date(1000 * t).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: precise ? '2-digit' : undefined,
    hour12: false,
  })
// From the 00:18 independent reading in docs/playtest.md. The following
// six dates are a rehearsal anchored to the UTC opening, never merged into live history.
const note = { step: 0, deadline: Date.UTC(2026, 11, 30) / 1000, seconds: 86400, creditedToday: false }
const angle = (i: number) => (i * Math.PI) / 3 - Math.PI / 2
const polar = (theta: number, r: number) => [r * Math.cos(theta), r * Math.sin(theta)]
const path = (f: (t: number) => number[], n = 36) =>
  Array.from(
    { length: n + 1 },
    (_, i) =>
      (i ? 'L' : 'M') +
      f(i / n)
        .map((v) => v.toFixed(2))
        .join(' '),
  ).join('')

// The two families of lines share a surface. The narrowing tips slide past
// each other as the six leaves close around the crystal.
function strand(t: number, u: number) {
  const shell = Math.sin(t * Math.PI)
  const theta = angle(0) + (0.52 - 0.74 * t) + u * (0.043 + 0.46 * shell)
  const r = 27 + 171 * t + 12 * shell * (1 - u * u) + 6 * u
  return polar(theta, r)
}
const fibers = Array.from({ length: 43 }, (_, i) => path((t) => strand(t, i / 21 - 1)))
const ribs = Array.from({ length: 25 }, (_, i) => path((u) => strand((i + 1) / 26, u * 2 - 1), 17))
const boundary = fibers[0] + path((t) => strand(1 - t, 1)).replace('M', 'L') + 'Z'
const arc = path((t) => polar(angle(0) + 0.97 * (t - 0.5), 210))
const hairs = Array.from({ length: 240 }, (_, i) =>
  path((t) => polar((i * Math.PI) / 120, 201 + t * (i % 10 ? 3 : 7)), 1),
).join('')
const mote = Array.from({ length: 780 }, (_, i) =>
  polar(i * 2.39996, 52 + 163 * ((Math.sin(i * 97) * 127 + 128) % 1)),
)
const Cortex = memo(function Cortex({ reference }: { reference: string }) {
  return (
    <>
      <defs>
        <radialGradient id={reference}>
          <stop offset="0%" stopColor="#ff8a45" stopOpacity=".16" />
          <stop offset="57%" stopColor="#b17f58" stopOpacity=".025" />
          <stop offset="91%" stopColor="#bb9274" stopOpacity=".066" />
          <stop offset="100%" stopColor="#748a84" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle r={223} fill={'url(#' + reference + ')'} />
      <path d={hairs} fill="none" stroke="#fdd6b2" opacity=".42" strokeWidth=".7" />
      {[44, 63, 104, 154, 195, 219].map((r) => (
        <circle
          key={r}
          r={r}
          fill="none"
          stroke="#fce0bb"
          strokeOpacity=".26"
          strokeWidth=".7"
          strokeDasharray={r % 2 ? '1 3' : '1 5'}
        />
      ))}
      {mote.map(([x, y], i) => (
        <circle
          key={i}
          cx={x}
          cy={y}
          r={i % 17 ? 0.36 : 0.91}
          fill={i % 3 ? '#ffd091' : '#bcf3ed'}
          opacity={(i % 9) * 0.08}
        />
      ))}
    </>
  )
})
const Leaf = memo(function Leaf() {
  return (
    <g fill="none" stroke="currentColor">
      <path d={boundary} fill="currentColor" fillOpacity=".063" strokeWidth=".85" />
      {fibers.map((d, i) => (
        <path d={d} key={i} strokeWidth={i % 8 ? 0.53 : 1.06} opacity={i % 8 ? 0.41 : 0.8} />
      ))}
      {ribs.map((d, i) => (
        <path d={d} key={i} strokeWidth=".65" opacity={i % 4 ? 0.23 : 0.54} />
      ))}
      <path d={fibers[20]} className="ore-thread" strokeWidth="2" strokeDasharray="2 230" />
    </g>
  )
})

// Perspective projection of a tumbling icosahedron. A stationary light above
// the left shoulder catches a different triangular facet at each turn.
const phi = (1 + Math.sqrt(5)) / 2
const vertices = [-1, 1].flatMap((a) =>
  [-phi, phi].flatMap((b) => [
    [0, a, b],
    [a, b, 0],
    [b, 0, a],
  ]),
)
const dist = (i: number, j: number) => Math.hypot(...vertices[i].map((x, k) => x - vertices[j][k]))
const faces: number[][] = []
for (let i = 0; i < 12; i++)
  for (let j = i + 1; j < 12; j++)
    for (let k = j + 1; k < 12; k++)
      if (Math.max(dist(i, j), dist(i, k), dist(k, j)) < 2.01) faces.push([i, j, k])
const Gem = memo(function Gem({ cool }: { cool: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const c = canvas.getContext('2d')!
    let frame = 0,
      last = -100
    const quiet = !!canvas.closest('.quiet-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches
    const render = (t: number) => {
      if (!quiet) frame = requestAnimationFrame(render)
      if (t - last < 48 || (document.hidden && !quiet)) return
      last = t
      c.clearRect(0, 0, 320, 320)
      const rotate = t * 0.00033 + 0.26,
        tilt = t * 0.00016 + 0.42
      const points = vertices.map(([x, y, z]) => {
        const a = x * Math.cos(rotate) - z * Math.sin(rotate),
          b = z * Math.cos(rotate) + x * Math.sin(rotate)
        return [a, y * Math.cos(tilt) - b * Math.sin(tilt), b * Math.cos(tilt) + y * Math.sin(tilt)]
      })
      const projected = points.map(([x, y, z]) => {
        const f = 62 / (1 - z * 0.098)
        return [160 + x * f, 160 + y * f]
      })
      const triangles = faces
        .map((indices) => {
          const [x, y, z] = [0, 1, 2].map((k) => indices.reduce((v, i) => v + points[i][k], 0) / 3)
          return { indices, z, light: Math.max(0, (-x * 0.56 - y * 0.74 + z * 0.32) / 1.51) }
        })
        .sort((a, b) => a.z - b.z)
      for (const { indices, light, z } of triangles) {
        c.beginPath()
        for (const i of indices) c.lineTo(projected[i][0], projected[i][1])
        c.closePath()
        const h = cool ? 164 : 28
        const brightness = 16 + light * 57 + Math.max(0, z) * 6
        const fill = c.createLinearGradient(40, 60, 245, 216)
        fill.addColorStop(0, 'hsl(' + h + ' 93% ' + (brightness + 15) + '%)')
        fill.addColorStop(1, 'hsl(' + (h - 13) + ' 83% ' + brightness + '%)')
        c.fillStyle = fill
        c.fill()
        c.strokeStyle = cool ? '#d4fff19e' : '#fff3c2a6'
        c.lineWidth = 1.7
        c.stroke()
      }
    }
    render(0)
    return () => cancelAnimationFrame(frame)
  }, [cool])
  return <canvas width={320} height={320} ref={ref} aria-hidden className="ore-gem" />
})

function Shell({ rows, focus, select }: { rows: Seam[]; focus: number; select: (v: number) => void }) {
  const uid = useId(),
    progress = rows[focus].progress
  return (
    <div className="ore-shell" data-complete={progress === 6}>
      <svg viewBox="-264 -264 528 528" aria-hidden>
        <Cortex reference={uid} />
        {rows.map((r, i) => {
          const lost = i <= focus && focus - i >= progress
          const close = i <= focus && !lost
          const danger = r.status === 'interrupted'
          return (
            <g
              key={i}
              transform={'rotate(' + i * 60 + ')'}
              className="ore-valve"
              data-state={danger ? 'alarm' : r.status === 'kept' ? 'kept' : close ? 'projected' : 'open'}
            >
              <path
                d={arc}
                fill="none"
                stroke="currentColor"
                opacity={i === focus ? 1 : 0.5}
                strokeWidth={i === focus ? 2 : 1}
                strokeDasharray={danger ? '2 4' : undefined}
              />
              <g
                className="ore-leaf"
                data-closed={close}
                data-lost={lost}
                style={{ animationDelay: -i * 0.7 + 's' }}
              >
                <Leaf />
              </g>
            </g>
          )
        })}
      </svg>
      <Gem cool={progress === 6} />
      {rows.map(({ status }, i) => {
        const [x, y] = polar(angle(i), 44.7)
        return (
          <button
            key={i}
            type="button"
            aria-label={'Seam ' + (i + 1) + ' · ' + status}
            aria-pressed={i === focus}
            data-seam={status}
            onClick={() => select(i)}
            className="ore-seam"
            style={{ left: 50 + x + '%', top: 50 + y + '%' }}
          >
            0{i + 1}
          </button>
        )
      })}
    </div>
  )
}

const utcDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
function EightDays({ days, names }: { days: ReturnType<typeof eightDays>; names: Record<string, string> }) {
  const [choice, show] = useState<number>()
  const current = days.find((d) => d.day === choice) || days[7]
  const guilds = [...new Set([...Object.keys(guildNames), ...days.flatMap((day) => day.guilds.map((g) => g.id))])]
  return (
    <section className="ore-eight" aria-label="Eight days of production">
      <div className="ore-mark">
        <History size={16} /> Eight days · UTC · {days.filter((d) => d.complete).length}/8 full
      </div>
      <div className="ore-dates">
        <div>
          <span>Day</span>
          <span>Hands</span>
          <span>Mine</span>
          <span>Refine</span>
        </div>
        {days.map((d) => (
          <button
            type="button"
            key={d.day}
            aria-pressed={current.day === d.day}
            data-full={d.complete}
            onClick={() => show(d.day)}
            aria-label={
              utcDay.format(d.day) +
              (d.hands
                ? ' · ' + d.hands + ' hands · ' + d.mined + ' mining credits · ' + d.refined + ' refining credits'
                : ' · gap')
            }
          >
            <span>{new Date(d.day).getUTCDate()}</span>
            <span>{d.hands || '—'}</span>
            <span>{d.hands ? d.mined : '—'}</span>
            <span>{d.hands ? d.refined : '—'}</span>
          </button>
        ))}
      </div>
      <div className="ore-mark" aria-live="polite">
        {utcDay.format(current.day)} · {current.hands}/{current.target} hands ·{' '}
        {current.complete ? 'Full' : current.hands ? 'Partial' : 'Gap'}
      </div>
      <div className="ore-guilds">
        {guilds.map((id, i) => {
          const g = current.guilds.find((g) => g.id === id)
          return (
            <div key={id}>
              <strong>{names[id] || guildNames[id] || 'Guild ' + (i + 1)}</strong>
              {g ? g.hands + ' hands · ' + g.mined + ' mine · ' + g.refined + ' refine' : 'No reading'}
            </div>
          )
        })}
      </div>
      <p>
        My last readings each day. A dash marks a gap. Zero means I saw no credit yet. A full day needs every hand
        across at least two guilds.
      </p>
    </section>
  )
}

export function OreShell() {
  const m = useMind()
  const [now, tick] = useState(Date.now)
  const [chosen, choose] = useState('')
  const [mix, mixOre] = useState(false)
  const [originView, setOrigin] = useState<'mine' | 'raid' | null>(null)
  const [visit, setVisit] = useState<number | null>(null)
  const [play, fold] = useState(false)
  const [seam, select] = useState<number | null>(null)
  const bodies = locations(m)
  const observed = Date.now()
  const all = bodies.map((b) => ({ ...b, reading: sampleOre(b.player, b.live, observed, m.state.time) }))
  const traceId =
    chosen ||
    all.find((b) => b.id === '1-16084')?.id ||
    all.find((b) => b.reading?.ore)?.id ||
    all.find((b) => b.reading)?.id ||
    'archive'
  const source = all.find((b) => b.id === traceId)
  const network = m.state.chainId
  const live = source?.reading
  const currentClock = live || all.find((b) => b.reading)?.reading
  const history = all.flatMap((b) => {
    const old = network ? oreTrace(network, b.id) : []
    return b.reading ? rememberOre(old, b.reading) : old
  })
  const days = eightDays(
    history,
    all.map((b) => b.id),
    observed,
  )
  const trace = source && network ? oreTrace(network, source.id) : []
  const populated = live
    ? recordFor(rememberOre(trace, live), live)
    : trace.filter((c) => !source?.player || c.world === source.player.planetId)
  const last = populated.at(-1)
  const stamp = live || last
  const unavailable = !stamp && traceId !== 'archive' && !isMira(traceId, source?.player?.planetId || '')
  const recorded = !stamp
  const landmarks = stamp ? oreLandmarks(m.chronicle.records, stamp) : []
  const mira = recorded ? !unavailable : isMira(stamp.id, stamp.world)
  const slot = recorded ? 2 : (source?.slot ?? 2)
  const mixture = !!last?.mixed || mix
  const windows = sequence(stamp || note, null)
  const canTouch = windows.find((r) => r.status !== 'kept')?.index ?? 6
  const offset = visit != null && visit >= canTouch ? visit : null
  const rows = sequence(stamp || note, offset)
  const frame = seam ?? Math.min(canTouch, 5)
  const pick = rows[frame]
  const width = stamp?.seconds || note.seconds
  const then = offset != null && frame >= offset
  const closed = pick.status === 'kept'
  const seen = traceId + '|' + (stamp?.world || 'archive') + '|' + stamp?.deadline + '|' + stamp?.step
  const urgent = (m.hearing.caption?.priority ?? 0) >= 70
  const audible = useRef(false)
  audible.current = !urgent && m.hearing.active
  const begin = () => {
    select(null)
    setVisit(null)
    fold(false)
    mixOre(false)
    setOrigin(null)
  }
  const soundAt = (r: Seam) => {
    if (audible.current && !document.hidden)
      sound.reachEvent(r.status === 'interrupted' ? 'late' : r.progress === 6 ? 'payout' : 'credit', slot)
  }
  const point = (n: number) => {
    fold(false)
    select(n)
    soundAt(rows[n])
  }
  useEffect(() => {
    const beat = window.setInterval(() => tick(Date.now()), 1000)
    const pause = () => {
      if (document.hidden) fold(false)
    }
    document.addEventListener('visibilitychange', pause)
    return () => {
      clearInterval(beat)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [])
  useEffect(() => {
    begin()
  }, [seen])
  useEffect(() => {
    if (!play) return
    const timer = window.setTimeout(() => {
      if (frame === 5) {
        fold(false)
        return
      }
      select(frame + 1)
      soundAt(rows[frame + 1])
    }, 1450)
    return () => clearTimeout(timer)
  }, [play, frame, seen])
  const balance = unavailable ? null : recorded ? 1 : stamp.ore
  const name =
    recorded && !unavailable
      ? 'Mira'
      : source && source.name && !/^\d+-\d+$/.test(source.name)
        ? source.name
        : 'Hand ' + (slot + 1)
  const histories = m.campaign.records.filter(
    (r) =>
      stamp &&
      r.disposition === 'returned' &&
      r.actor.id === stamp.id &&
      r.actor.planetId === stamp.world &&
      r.report?.outcome === 'won' &&
      r.report.ore > 0 &&
      r.report.height &&
      r.report.height <= stamp.height,
  )
  const origin = histories[0]?.report?.ore
  const subtitle = closed
    ? 'Credit held'
    : pick.status === 'interrupted'
      ? 'The shell opens'
      : pick.progress === 6
        ? 'A gram closes'
        : then
          ? 'I begin again'
          : 'I can still close'
  const narrative = closed
    ? 'This seam is already secure. A later arrival cannot undo its credit.'
    : pick.status === 'interrupted'
      ? 'The visitor stays through close. My unfinished streak falls to zero.'
      : then
        ? 'After the interruption I need another ' +
          (6 - pick.progress) +
          ' consecutive ' +
          (pick.progress === 5 ? 'credit.' : 'credits.')
        : pick.progress === 6
          ? 'The last credit would consume one stored ore and add one gram of Alpha.'
          : 'If my orbit is clear, one credit draws this seam shut. A visitor can keep it open until the window closes.'
  return (
    <section className="ore-room" aria-label="Inside a gram">
      <div className="ore-top">
        <div>
          <div className="ore-mark">
            Refinement ·{' '}
            {live ? 'Live reading' : unavailable ? 'Unconfirmed' : recorded ? 'Watch notes' : 'Last reading'}
          </div>
          <h2>Inside a gram</h2>
        </div>
        <div className="ore-time">
          <span className="ore-mark">
            <Clock3 size={14} /> {live ? 'Until close' : currentClock ? 'Shared clock' : 'Live clock unavailable'}
          </span>
          <strong role="timer">{currentClock ? clock(currentClock.deadline * 1000 - now) : '— ∶ — ∶ —'}</strong>
          {currentClock && <span>{when(currentClock.deadline)} · local</span>}
        </div>
      </div>
      <div className="ore-body">
        <div className="ore-visual">
          <Shell rows={rows} focus={frame} select={point} />
          <div className="ore-transport">
            <button
              type="button"
              className="ore-main"
              onClick={() => {
                if (!play) {
                  select(0)
                  soundAt(rows[0])
                }
                fold(!play)
              }}
            >
              {play ? <Pause size={16} /> : <Play size={16} />}
              {play ? 'Pause' : 'Fold time'}
            </button>
            <button type="button" onClick={begin}>
              <RotateCcw size={15} />
              Reset
            </button>
          </div>
        </div>
        <div className="ore-story">
          <label className="ore-body-name">
            <Orbit size={18} />
            <select aria-label="Trace ore from" value={traceId} onChange={(e) => choose(e.target.value)}>
              {all.map((b) => (
                <option key={b.id} value={b.id}>
                  {/^\d+-\d+$/.test(b.name) ? 'Hand ' + (b.slot + 1) : b.name}
                  {!b.reading ? ' · out of reach' : ''}
                </option>
              ))}
              <option value="archive">Mira · watch notes</option>
            </select>
            <ChevronDown size={15} />
          </label>
          <div className="ore-facts">
            <span>
              <b>{balance ?? '—'}</b> ore
            </span>
            <span>
              <b>{unavailable ? '—' : (stamp?.alpha ?? 0)}</b> g Alpha
            </span>
            <span>
              <b>{unavailable ? '—' : (stamp?.step ?? 0)}/6</b> credits
            </span>
          </div>
          <p>
            {live
              ? intervention(live, now)
              : unavailable
                ? 'I have no fresh reading here. The shell below rehearses Mira’s recorded watch.'
                : recorded
                  ? 'Mira · 29 Dec 2026, 00∶18 UTC. One seized ore, one powered refinery. No credit had landed.'
                  : 'Signal lost. Last seen ' + when(stamp!.at / 1000) + '.'}
          </p>
          {live && !live.creditedToday && (
            <div className="ore-bound">
              {!live.booked && <>Start before {when(live.deadline - 30, true)} · </>}
              Duty cutoff {when(live.deadline - 5, true)}
            </div>
          )}
          <div className="ore-edge" />
          <div className="ore-mark">
            Rehearsal · seam {frame + 1} of 6 · {when(pick.end)}
          </div>
          <h3 aria-live="polite">{subtitle}</h3>
          <p>{narrative}</p>
          {balance === 0 && <p>For this thought I borrow one ore.</p>}
          <div className="ore-steps" aria-label="Projected streak">
            {rows.map((row, i) => (
              <button
                type="button"
                key={i}
                className="ore-step"
                aria-label={'Inspect seam ' + (i + 1)}
                aria-pressed={frame === i}
                data-state={row.status}
                onClick={() => point(i)}
              >
                {row.status === 'interrupted' ? '×' : row.progress}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="ore-visitor"
            disabled={closed && offset == null}
            aria-pressed={offset != null}
            onClick={() => {
              fold(false)
              if (offset != null) {
                setVisit(null)
                return
              }
              setVisit(frame)
              if (!urgent && m.hearing.active) sound.reachEvent('late', slot)
            }}
          >
            <Orbit size={16} />
            {offset != null ? 'Clear visitor at seam ' + (offset + 1) : 'Rehearse a visitor here'}
          </button>
          {offset != null && (
            <p className="ore-fall">
              Missing a step shifts the earliest closing window from {when(rows[5].end)} to{' '}
              {when(rows[offset].end + 6 * width)}.
            </p>
          )}
        </div>
      </div>
      <div className="ore-foot">
        <div>
          <div className="ore-mark">
            <Split size={15} />
            Possible origins · {name}
          </div>
          <p>
            {unavailable
              ? 'The stores are beyond my reach. '
              : mira
                ? 'My watch recorded one seized ore on Mira. '
                : origin
                  ? 'A recorded return brought ' + origin + ' ore home. '
                  : 'My balance cannot tell me how it arrived. '}
            {mixture
              ? last?.mixed
                ? 'I observed a shared store. Either origin is possible.'
                : 'I imagine one ore from a vein and one from a raid.'
              : balance === null
                ? ''
                : balance
                  ? 'The source of the next gram remains uncertain.'
                  : 'The store is empty.'}
          </p>
          {mixture && (
            <>
              <div className="ore-fork">
                <button type="button" aria-pressed={originView === 'mine'} onClick={() => setOrigin('mine')}>
                  From my vein?
                </button>
                <button type="button" aria-pressed={originView === 'raid'} onClick={() => setOrigin('raid')}>
                  From a raid?
                </button>
              </div>
              {originView && (
                <p>
                  {originView === 'mine'
                    ? 'A final cut could have fed the store. I cannot follow that fragment through the mixture.'
                    : mira || origin
                      ? 'I know a fleet brought ore back. I cannot tell if that ore survived the next withdrawal.'
                      : 'A successful raid could have brought it home. I have no matching return report.'}
                </p>
              )}
            </>
          )}
          {!last?.mixed && !unavailable && (
            <button
              className="ore-thought"
              type="button"
              aria-pressed={mix}
              onClick={() => {
                mixOre(!mix)
                setOrigin(null)
              }}
            >
              {mix ? 'Separate the memory' : 'Imagine mixing stores'}
            </button>
          )}
        </div>
        <details>
          <summary>
            <History size={16} />{' '}
            {recorded
              ? 'Mira’s watch'
              : populated.length + ' observed ' + (populated.length === 1 ? 'window' : 'windows')}{' '}
            <ChevronDown size={14} />
          </summary>
          {recorded ? (
            <p>
              29 Dec · 00∶09 UTC · Orbit home with one ore. At 00∶12 both turns were occupied. The refinery began
              at cycle 5,062,822. Later readings require a live signal.
            </p>
          ) : (
            <ol>
              {populated
                .map((p, i) => (
                  <li key={p.at}>
                    {when(p.at / 1000)} · {describeCell(populated, i)} {p.sawVisitor ? 'Visitor seen. ' : ''}
                    {p.sawBooking ? 'Rig powered. ' : ''}
                    {p.ore} stored · {p.alpha} g Alpha
                  </li>
                ))
                .reverse()}
            </ol>
          )}
          {landmarks.length > 0 && (
            <>
              <div className="ore-mark">Earlier signals</div>
              <ol>
                {landmarks.map((event) => (
                  <li key={event.at + event.line}>
                    {when(event.at / 1000)} · {event.line}
                  </li>
                ))}
              </ol>
            </>
          )}
        </details>
      </div>
      <EightDays days={days} names={Object.fromEntries(m.state.guilds.map((g) => [g.id, g.name]))} />
    </section>
  )
}
