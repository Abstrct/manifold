import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  AudioLines,
  ChevronRight,
  Crosshair,
  Eye,
  Pin,
  RotateCcw,
  ScanLine,
  Shield,
  Square,
} from 'lucide-react'
import type { Being } from './being'
import type { Mind } from './model'
import type { WarRun } from './war'
import type { Row } from './predation-field'
import type { Watch } from './predation-watch'
import { history } from './predation-history'
import { Net, Matrix } from './predation-net'
import { linkedBoard, launchPack, signature } from './predation-flight'
import { crossing } from './predation-timing'
import { tell, ensemble, hearable, type Breath, type Pulse } from './predation-echo'
import {
  defaults,
  bind,
  solve,
  motives,
  rehearsal,
  coordinate,
  counterplay,
  type Pair,
  type Board,
  type Pack,
  type Orders,
  type Disruption,
} from './predation-pack'
import './predation-pack.css'
const PairedVisit = lazy(() => import('./predation-visit'))
const Timing = lazy(() => import('./predation-timing-view'))

type Arm = (orders: Orders, shown: string) => boolean
type Launched = { board: Board; orders: Orders; pack: Pack }
type Props = {
  b: Being
  startTiming?: boolean
  quiet: boolean
  rows: Row[]
  watch?: Watch
  stop: () => void
  sweep: (id: string) => void
  study: (id: string) => void
}
type Readings = { board: Board; m: Mind; quiet: boolean; arm?: Arm; watching?: boolean; children?: ReactNode }
const routeName = (n: number) => (n === 1 ? '1 route' : n + ' routes')
const intent = {
  Instinct: 'Favor rank and discount risk, exposed ore and work in progress.',
  Ore: 'Find the most visible ore. Prefer lower risk when stores tie.',
  Shelter: 'Expose the least ore, then the fewest working rigs, then the least risk.',
}
export function Listen({
  m,
  phrases,
  name,
  changed,
  busy,
  hand,
}: {
  m: Mind
  phrases: Breath[]
  name: string
  changed: string
  busy?: (v: boolean) => void
  hand?: { name: string; cue: Breath }
}) {
  const [phrase, show] = useState<Breath>()
  const release = useRef<(() => void) | undefined>(undefined)
  const timer = useRef(0)
  const sounding = useRef(false)
  const latest = useRef(m)
  const script = useRef(phrases)
  const buttons = useRef<HTMLDivElement>(null)
  const ready = hearable(m)
  useLayoutEffect(() => {
    latest.current = m
    script.current = phrases
  })
  const silence = () => {
    clearTimeout(timer.current)
    release.current?.()
    release.current = undefined
  }
  const stop = () => {
    silence()
    show(undefined)
    busy?.(false)
  }
  const cue = (n: number, solo?: Breath) => {
    silence()
    // The answering hand may have advanced several cycles while the first
    // one spoke. Sample at each onset and keep its caption still as it plays.
    const next = solo ? (n === 0 ? solo : undefined) : script.current[n]
    if (!next || document.hidden) return stop()
    show(next)
    const performance = sounding.current ? tell(latest.current, next) : undefined
    release.current = performance?.stop
    const duration = performance?.spoken
      ? Math.min(15000, next.text.length * 84 + 600)
      : Math.min(5300, next.text.length * 38)
    timer.current = window.setTimeout(() => cue(n + 1, solo), Math.max(2380, duration))
  }
  const start = (one = false) => {
    if (phrase) return stop()
    sounding.current = ready
    busy?.(true)
    cue(0, one ? hand?.cue : undefined)
  }
  useLayoutEffect(() => {
    const away = () => {
      if (document.hidden) stop()
    }
    const focus = (e: FocusEvent) => {
      const d = (e.target as HTMLElement)?.closest?.('dialog, .pn-listen')
      if (d && !d.contains(buttons.current)) stop()
    }
    stop()
    document.addEventListener('visibilitychange', away)
    document.addEventListener('focusin', focus)
    document.addEventListener('freeze', stop)
    window.addEventListener('pagehide', stop)
    return () => {
      silence()
      document.removeEventListener('visibilitychange', away)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('freeze', stop)
      window.removeEventListener('pagehide', stop)
    }
  }, [changed])
  useEffect(() => {
    if (!ready) {
      sounding.current = false
      release.current?.()
      release.current = undefined
    }
  }, [ready])
  useEffect(() => {
    if (!m.hearing.mix?.voice && phrase) stop()
  }, [m.hearing.mix?.voice])
  useEffect(() => {
    if (!phrase || !sounding.current) return
    const watch = window.setInterval(() => {
      if (hearable(latest.current)) return
      sounding.current = false
      release.current?.()
      release.current = undefined
      window.clearInterval(watch)
    }, 90)
    return () => window.clearInterval(watch)
  }, [phrase])
  return (
    <div className="pn-listen" ref={buttons}>
      <button className="be-button" aria-pressed={!!phrase} disabled={!phrases.length} onClick={() => start()}>
        {phrase ? <Square size={15} /> : ready ? <AudioLines size={17} /> : <ScanLine size={17} />}
        {phrase ? 'Stop' : (ready ? 'Hear ' : 'Trace ') + name}
      </button>
      {hand && !phrase && (
        <button className="be-link" onClick={() => start(true)}>
          Feel {hand.name}
        </button>
      )}
      <small role="status" aria-atomic="true">
        {phrase?.text ?? (ready ? 'Each hand keeps its bearing.' : 'Silent · captions follow the hands.')}
      </small>
    </div>
  )
}
function Counts({ current, previous, label }: { current: Pack; previous: Pack; label: string }) {
  return (
    <div className="pn-compare">
      <div>
        <small>Formation</small>
        <small>Routes</small>
        <small>In sight</small>
        <small>Exposed</small>
        <small>Peak risk</small>
      </div>
      {(
        [
          [label, previous],
          ['Together', current],
        ] as const
      ).map(([name, v]) => {
        return (
          <div key={name}>
            <span>{name}</span>
            <b>{v.lines.length}</b>
            <b>{v.seen}</b>
            <b>{v.exposed}</b>
            <b>{v.risk}</b>
          </div>
        )
      })}
    </div>
  )
}
function Dispatch({
  m,
  arm,
  orders,
  board,
  plan,
  blocked,
}: {
  m: Mind
  arm: Arm
  orders: Orders
  board: Board
  plan: Pack
  blocked: string
}) {
  const stamp = signature(board, orders, plan)
  const down = useRef('')
  const [held, note] = useState('')
  const guard = board.hands.find((h) => h.id === orders.guard)
  const minutes = Math.min(12, ...plan.lines.map((l) => m.campaign.policy(l.hand.id).patrolMinutes ?? 12))
  return (
    <div className="pn-send">
      <div className="be-brow">My fleets · one flight</div>
      <h3>{plan.lines.length ? 'I could lose every ship I send.' : 'My ships stay home.'}</h3>
      {plan.lines.map((l) => (
        <div className="pn-route" key={l.hand.id}>
          <b>
            {l.hand.name} → {l.world.name}
          </b>
          <small>
            {l.world.id} · {l.world.ore} in sight · risk {l.world.risk} · {l.hand.ore} exposed at home
          </small>
        </div>
      ))}
      {guard && (
        <small>
          {guard.name} guards home. No substitutions. Up to {minutes} {minutes === 1 ? 'minute' : 'minutes'}.
        </small>
      )}
      <small>
        Leaving Pack or hiding this page ends my approach. A fleet already away can still lose its ship. A return
        needs a clear opening.
      </small>
      {blocked ? (
        <p className="pn-no">{blocked}</p>
      ) : (
        <button
          className="be-button be-bright"
          onPointerDown={() => (down.current = stamp)}
          onKeyDown={(e) => {
            if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) down.current = stamp
          }}
          onPointerCancel={() => (down.current = '')}
          onBlur={() => (down.current = '')}
          onClick={(e) => {
            if (!e.isTrusted) return
            const seen = down.current || (e.detail === 0 ? stamp : '')
            down.current = ''
            if (!seen || seen !== stamp || !arm(orders, seen))
              note('My opening changed. I held the flight. Read my routes again.')
          }}
        >
          Send {plan.lines.map((l) => l.hand.name).join(' and ')} once <ArrowRight size={15} />
        </button>
      )}
      {held && <small role="status">{held}</small>}
    </div>
  )
}
function BoardView({ board, m, quiet, arm, watching, children }: Readings) {
  const [initial, set] = useState(() => defaults(board))
  const [focus, select] = useState<Pair>({ hand: '', world: '' })
  const [reply, answer] = useState<Disruption | 'strongest'>()
  const [playing, animate] = useState(false)
  const orders = useMemo(() => ({ ...initial, guard: initial.guard || defaults(board).guard }), [initial, board])
  const { guard, risk, seats, minimum, pins, home } = orders
  const trial = useMemo(
    () => (reply === 'strongest' ? counterplay(board, orders) : undefined),
    [board, orders, reply],
  )
  const worst = trial?.options[0]
  const cut = reply === 'strongest' ? worst?.cut : reply
  const plan = worst?.after ?? solve(board, orders, cut)
  const previous = trial?.before ?? solve(board, orders, undefined, !cut)
  const first = plan.lines[0]
  const h =
    board.hands.find((v) => v.id === focus.hand) ??
    first?.hand ??
    board.hands.find((h) => h.worlds.length) ??
    board.hands[0]
  const q =
    h?.worlds.find((w) => w.id === focus.world) ??
    (!focus.world ? (plan.lines.find((l) => l.hand.id === h?.id)?.world ?? h?.worlds[0]) : undefined)
  const here = { hand: h?.id ?? '', world: focus.world || q?.id || '' }
  const mark = plan.chart.get(coordinate(here.hand, here.world))
  const fixed = pins.some((v) => v.hand === here.hand && v.world === here.world)
  const watchingHome = home.includes(here.hand)
  const ward = board.hands.find((v) => v.id === guard)
  const slot = ward?.slot ?? 0
  const test = board.source === 'rehearsal'
  const points = [...new Set(board.hands.flatMap((h) => h.worlds.map((q) => q.id)))]
  const sample = board.hands
    .find((v) => v.worlds.some((w) => w.id === here.world))
    ?.worlds.find((q) => q.id === here.world)
  const busy = watching || !!m.campaign.war?.active
  const adjust = (patch: Partial<Orders>) => set({ ...orders, ...patch })
  const choose = (p: Pair) => select(p)
  const head = (id: string) =>
    choose({
      hand: id,
      world:
        plan.lines.find((l) => l.hand.id === id)?.world.id ||
        board.hands.find((h) => h.id === id)?.worlds[0]?.id ||
        '',
    })
  const changed = JSON.stringify([signature(board, orders, plan), cut, here.hand, here.world, mark?.reason])
  const delta = plan.seen - previous.seen
  const gate = reply
    ? 'The reply is imagined. Clear it to use a live reading.'
    : busy
      ? 'End the current watch first.'
      : plan.issues[0] || (!plan.lines.length ? 'No open route. Inspect a hand or sweep again.' : '')
  const problem =
    cut?.type === 'world'
      ? 'Their guard returns to ' +
        (board.hands.flatMap((v) => v.worlds).find((q) => q.id === cut.id)?.name || 'the world') +
        '.'
      : cut?.type === 'branch'
        ? 'One supply branch goes dark.'
        : cut?.type === 'home'
          ? 'A visitor reaches ' + (board.hands.find((v) => v.id === cut.id)?.name || 'home') + '.'
          : ''
  const pinned = pins.length
  const lost = previous.lines.filter(
    (v) => !plan.lines.some((l) => l.hand.id === v.hand.id && l.world.id === v.world.id),
  )
  const screen = { board, pack: plan, orders, focus: here, choose }
  const solo = h
    ? {
        name: h.name,
        cue: {
          text:
            h.name +
            '. ' +
            (mark?.reason ||
              h.hold ||
              (!q
                ? 'No sighting from here.'
                : 'I could reach ' +
                  q.name +
                  '. ' +
                  q.ore +
                  ' ore in sight. Risk ' +
                  q.risk +
                  '. ' +
                  h.ore +
                  ' exposed at home.')),
          pulses: [{ slot: h.slot, kind: mark?.route ? ('ready' as const) : ('steady' as const) }],
        },
      }
    : undefined
  return (
    <>
      <div className="pn-layout">
        <div className="pn-controls">
          {children}
          <div className="pn-bias">
            <div className="pn-switch" aria-label="Preference">
              {motives.map((v) => (
                <button key={v} aria-pressed={orders.motive === v} onClick={() => adjust({ motive: v })}>
                  {v}
                </button>
              ))}
            </div>
            <small>Fill open places first. {intent[orders.motive]}</small>
          </div>
          <label>
            Keep one guard
            <select value={guard} onChange={(e) => adjust({ guard: e.target.value })}>
              {!ward && <option value={guard}>Choose a guard</option>}
              {board.hands.map((v) => (
                <option key={v.id} value={v.id} disabled={!!v.guardHold}>
                  {v.name}
                  {v.guardHold ? ' · held' : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            Fly together <b>{seats}</b>
            <input
              aria-label="Simultaneous routes"
              type="range"
              min={1}
              max={board.cap}
              value={seats}
              onChange={(e) => adjust({ seats: +e.target.value })}
            />
          </label>
          <label>
            Risk ceiling <b>{Math.min(risk, board.risk)}</b>
            <input
              aria-label="Pack risk ceiling"
              type="range"
              min={0}
              max={board.risk}
              value={Math.min(risk, board.risk)}
              onChange={(e) => adjust({ risk: +e.target.value })}
            />
          </label>
          <label>
            Minimum ore <b>{Math.max(board.minimum, minimum)}</b>
            <input
              aria-label="Minimum ore per world"
              type="range"
              min={board.minimum}
              max={Math.max(
                board.minimum + 1,
                ...board.hands.flatMap((h) => h.worlds.map((q) => Math.min(1000000, q.ore))),
                minimum,
              )}
              value={Math.max(board.minimum, minimum)}
              onChange={(e) => adjust({ minimum: +e.target.value })}
            />
          </label>
          <button
            className="be-link"
            onClick={() => {
              set(defaults(board))
              choose({ hand: '', world: '' })
              answer(undefined)
            }}
          >
            <RotateCcw size={14} /> Reset formation
          </button>
        </div>
        <section className="pn-center" aria-label="Joint formation">
          <div className="pn-legend">
            <span>{board.hands.length} hands</span>
            <b>{routeName(plan.lines.length)}</b>
            <span>{points.length} worlds</span>
          </div>
          <Net {...screen} before={previous} quiet={quiet} playing={playing} />
          <small className="pn-key">
            <i />
            Together <i />
            Fixed <i />
            {cut ? 'Before' : 'One at a time'}
          </small>
          {reply && (
            <div className="pn-what">
              <p role="status">
                {trial ? 'Strongest reply · ' : 'If · '}
                {problem || 'No routes left.'}
              </p>
              {trial && (
                <small>
                  I tried {trial.options.length} single guards. Each time I redraw before moving. The hardest
                  reply follows my choices.
                </small>
              )}
              {trial && test && board.hands.length === 8 && (
                <p className={trial.solved ? 'pn-clear' : ''} role="status">
                  {trial.solved ? 'Four routes survive every reply.' : trial.passed + ' of 4 replies covered.'}
                </p>
              )}
              <button className="be-link" onClick={() => answer(undefined)}>
                <RotateCcw size={15} /> Clear reply
              </button>
            </div>
          )}
          <Listen
            m={m}
            phrases={ensemble(previous, plan, slot, !!cut)}
            name="the pack"
            busy={animate}
            changed={changed}
            hand={solo}
          />
        </section>
        <div className="pn-choice" tabIndex={-1} id="pn-choice">
          <span className="be-brow">Shape one route</span>
          {h ? (
            <>
              <div className="pn-target">
                <select value={h.id} aria-label="Approaching hand" onChange={(e) => head(e.target.value)}>
                  {board.hands.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
                <ChevronRight size={14} />
                <select
                  value={here.world}
                  aria-label="Approach world"
                  disabled={!h.worlds.length}
                  onChange={(e) => choose({ ...here, world: e.target.value })}
                >
                  {!q && <option value={here.world}>{sample?.name || 'No sighting'}</option>}
                  {h.worlds.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <h3>
                  {mark?.reason ||
                    h.hold ||
                    (!q
                      ? 'No sighting from here'
                      : fixed
                        ? 'Fixed to this world'
                        : plan.lines.some((v) => v.hand.id === h.id && v.world.id === here.world)
                          ? 'Chosen together'
                          : 'Another opening')}
                </h3>
                {q && (
                  <small>
                    {q.ore} ore · {q.shield} shield {mark?.route && ' · ' + q.risk + ' risk'}
                  </small>
                )}
                <small>
                  {h.ore} ore at home · {h.work} working rigs
                </small>
                <small>
                  {h.branch.startsWith('independent.')
                    ? 'Independent power'
                    : h.branch.replace('relay.', 'Relay ') +
                      ' · ' +
                      h.limit +
                      (h.limit === 1 ? ' shared place' : ' shared places')}
                </small>
                {!test && h.hold && (
                  <button className="be-link" onClick={() => m.refresh(h.id)}>
                    Read this home again <RotateCcw size={14} />
                  </button>
                )}
              </div>
              <div className="pn-fix">
                <button
                  className="be-button"
                  disabled={!fixed && !mark?.route}
                  aria-pressed={fixed}
                  onClick={() => set(bind(orders, here))}
                >
                  <Pin size={15} />
                  {fixed ? 'Release route' : 'Fix this route'}
                </button>
                <button
                  className="be-link"
                  disabled={guard === h.id}
                  onClick={() =>
                    adjust({
                      home: watchingHome ? home.filter((id) => id !== h.id) : [...home, h.id],
                      pins: pins.filter((v) => v.hand !== h.id),
                    })
                  }
                >
                  <Shield size={15} />
                  {watchingHome ? 'Let ' + h.name + ' hunt' : 'Hold ' + h.name + ' home'}
                </button>
              </div>
              <div className="pn-trials">
                <span className="be-brow">Imagine a reply</span>
                <button disabled={!q} onClick={() => answer({ type: 'world', id: here.world })}>
                  A guard returns <ArrowRight size={14} />
                </button>
                <button
                  disabled={h.branch.startsWith('independent.')}
                  onClick={() => answer({ type: 'branch', id: h.branch })}
                >
                  Lose this relay <ArrowRight size={14} />
                </button>
                <button onClick={() => answer({ type: 'home', id: h.id })}>
                  Threat at home <ArrowRight size={14} />
                </button>
                <button
                  disabled={!previous.lines.length && !plan.lines.length}
                  onClick={() => answer('strongest')}
                >
                  Their strongest reply <Crosshair size={15} />
                </button>
              </div>
            </>
          ) : (
            <small>No hands in reach.</small>
          )}
          {!!pinned && (
            <button className="be-link" onClick={() => adjust({ pins: [] })}>
              Release all fixed routes · {pinned}
            </button>
          )}
          {!!plan.issues.length && (
            <p role="status" className="pn-no">
              {plan.issues[0]}
            </p>
          )}
        </div>
      </div>
      <div className="pn-summary">
        <div>
          <span className="be-brow">{cut ? 'Conditional reply' : 'Shared assignment'}</span>
          <h3>
            {delta ? (delta > 0 ? '+' : '−') + Math.abs(delta) + ' ore in sight' : plan.seen + ' ore in sight'}
          </h3>
          <p className="be-small">
            {delta
              ? cut
                ? 'Compared with the unbroken formation. '
                : 'Compared with assigning in hand order. '
              : ''}
            Visible stores can disappear. {plan.work ? plan.work + ' working rigs would be left at home. ' : ''}
            Risk is an index, never a chance of victory.
          </p>
          {lost.length > 0 && (
            <small>
              {lost
                .slice(0, 2)
                .map((v) => {
                  const next = plan.lines.find((l) => l.hand.id === v.hand.id)
                  return (
                    v.hand.name + ' would trade ' + v.world.name + ' for ' + (next?.world.name || 'home') + '.'
                  )
                })
                .join(' ')}
            </small>
          )}
        </div>
        <Counts previous={previous} current={plan} label={cut ? 'Before' : 'In order'} />
      </div>
      {trial && trial.options.length > 0 && (
        <div className="pn-branches">
          <div className="pn-row">
            <h3>One guard at a time</h3>
            <small>Hardest first · before departure</small>
          </div>
          <div>
            {trial.options.map(({ line, after, cut }) => (
              <button
                key={line.world.id}
                onClick={() => {
                  choose({ hand: line.hand.id, world: line.world.id })
                  answer(cut)
                }}
              >
                <span>Guard {line.world.name}</span>
                <b>{routeName(after.lines.length)}</b>
                <small>
                  {after.seen} seen · {after.exposed} exposed
                </small>
              </button>
            ))}
          </div>
          <small>
            These alternatives assume I can change my mind before I send. A fleet in motion never inherits another
            target.
          </small>
        </div>
      )}
      {test ? (
        <div className="pn-puzzle">
          <Crosshair size={22} />
          <div>
            <h3>{board.hands.length === 8 ? 'The fork at Kite' : 'A wider reach'}</h3>
            <p className="be-small">
              {board.hands.length === 8
                ? 'Opal can reach only Kite. Fix Vela to Kite and watch who takes Opal’s place. Release the route. Can I keep four openings against any single returning guard, expose at most three ore and keep risk at 55 or less?'
                : 'Each relay permits two departures. Stretch to twelve routes, interrupt a relay and watch which hands take up the slack.'}
            </p>
            {trial && board.hands.length === 8 ? (
              <p className={'be-small' + (trial.solved ? ' pn-clear' : '')}>
                {trial.solved
                  ? 'I can lose any one opening and keep four. Kite and Ash need Sable’s help. Grove asks more risk of Cairn.'
                  : risk > 55
                    ? 'I am risking too much. Bring the ceiling down to 55 or less.'
                    : 'Try a different risk ceiling. A hand may need its second choice.'}
              </p>
            ) : (
              <button className="be-link" onClick={() => answer('strongest')}>
                Test every guard <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      ) : (
        arm && <Dispatch m={m} arm={arm} orders={orders} board={board} plan={plan} blocked={gate} />
      )}
      <Matrix {...screen} />
    </>
  )
}
function Flight({
  run,
  b,
  release,
  reset,
  origin,
  quiet,
  study,
}: {
  run: WarRun
  b: Being
  release: () => void
  reset: () => void
  origin: Launched
  quiet: boolean
  study: Props['study']
}) {
  const { m } = b
  const c = m.campaign
  const [focus, choose] = useState<Pair>({ hand: run.lines[0].id, world: run.lines[0].target.planetId })
  const phases = Object.fromEntries(run.lines.map((l) => [l.id, l.phase]))
  const { board, orders, pack } = origin
  const charted = {
    ...board,
    hands: board.hands
      .filter((h) => h.id === run.reserve || phases[h.id])
      .map((h) => ({ ...h, worlds: h.worlds.filter((q) => run.lines.some((l) => l.target.planetId === q.id)) })),
  }
  const reports = run.lines.map((line) => {
    const result = line.record
      ? history(c.records, line.id).trips.find(
          (t) => t.f.id === line.record && t.f.destination === line.target.planetId,
        )?.result
      : undefined
    const slot = b.hands.find((h) => h.id === line.id)?.slot ?? 0
    const pulse: Pulse = {
      slot,
      kind: result
        ? result.outcome === 'won'
          ? 'yes'
          : result.outcome === 'lost'
            ? 'no'
            : 'steady'
        : line.phase === 'held' || line.phase === 'unresolved'
          ? 'steady'
          : 'bearing',
    }
    const text = result
      ? result.outcome + ' · ' + result.ore + ' seized'
      : line.phase === 'returned'
        ? 'Returned · yield unverified'
        : line.phase === 'outbound'
          ? 'Departure in progress'
          : line.phase
    return { line, result, pulse, text }
  })
  const chart = reports.map((r) => r.line.name + ' · ' + r.text).join('. ')
  return (
    <section className="pn-flight pn-deployed">
      <div className="pn-command">
        <span className="be-brow">My fleets · {run.active ? 'Live' : 'Flight ended'}</span>
        <h2>{run.exit || (run.active ? 'I watch for the return.' : 'What came home?')}</h2>
        <small>
          {m.state.bodies[run.reserve]?.planetName || 'My reserve'} guards home.{' '}
          {run.active ? Math.max(0, Math.ceil((run.until - Date.now()) / 1000)) + ' s left. ' : ''}A missing
          report has no measured yield.
        </small>
        {run.active && (
          <button className="be-button" disabled={!!run.exit} onClick={release}>
            <Square size={14} /> End approach and seek home
          </button>
        )}
        {!run.active && (
          <button className="be-button" onClick={reset}>
            Study another formation <ArrowRight size={16} />
          </button>
        )}
        <small>
          Ending the approach releases unsent lines. A departure or seizure already sent can still resolve. Check
          each fleet’s position if contact is lost.
        </small>
      </div>
      <div className="pn-center">
        <Net
          board={charted}
          orders={orders}
          pack={pack}
          before={pack}
          phases={phases}
          playing={run.active}
          focus={focus}
          choose={choose}
          quiet={quiet}
        />
        <Listen
          m={m}
          phrases={[{ text: chart, pulses: reports.map((r) => r.pulse) }]}
          name="this flight"
          changed={chart}
        />
      </div>
      <div className="pn-return">
        {reports.map(({ line, text, result }) => (
          <div key={line.id}>
            <span>
              {line.name} → {line.target.name}
            </span>
            <h3 role="status" data-phase={line.phase}>
              {text}
            </h3>
            <small>
              {line.target.ore} seen before departure · risk {line.target.risk}
            </small>
            {line.patrol && line.patrol.planetId !== line.target.planetId && (
              <small>In hand order I would have favored {line.patrol.name}.</small>
            )}
            {result ? (
              <small>
                Home loss {result.homeLoss ?? 'unknown'} · hull loss {result.hullLost ?? 'unknown'}
              </small>
            ) : (
              <small>{line.reason || 'Listening for evidence.'}</small>
            )}
            {result && !run.active && (
              <button className="be-link" onClick={() => study(line.id)}>
                Study {line.name}’s return <ArrowRight size={15} />
              </button>
            )}
            {line.phase === 'unresolved' && (
              <button className="be-link" disabled={line.listening} onClick={() => void c.listenWar(line.id)}>
                Trace return
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
function Live({ b, quiet, rows, sweep, watch, stop, study }: Props) {
  const { m } = b
  const board = linkedBoard(b, rows)
  const [focus, choose] = useState('')
  const [token, set] = useState('')
  const here = useRef<{ b: Being; token: string } | undefined>(undefined)
  const origin = useRef<Launched | undefined>(undefined)
  const current =
    rows.find((r) => r.id === focus && r.sample) ??
    rows.find((r) => r.sample && !r.hold) ??
    rows.find((r) => r.sample)
  const available = rows.filter((r) => r.sample)
  const currentRun = token && m.campaign.readPack(token)
  const release = () => {
    const room = here.current
    here.current = undefined
    if (room) room.b.m.campaign.withdrawPack(room.token)
  }
  useLayoutEffect(() => {
    if (here.current) here.current.b = b
  })
  useLayoutEffect(() => {
    const hide = () => {
      if (document.hidden) release()
    }
    window.addEventListener('pagehide', release)
    window.addEventListener('hashchange', release)
    document.addEventListener('visibilitychange', hide)
    document.addEventListener('freeze', release)
    return () => {
      window.removeEventListener('pagehide', release)
      window.removeEventListener('hashchange', release)
      document.removeEventListener('visibilitychange', hide)
      document.removeEventListener('freeze', release)
      release()
    }
  }, [])
  function arm(order: Orders, seen: string) {
    if (here.current || watch || m.campaign.war?.active) return false
    const token = 'pack.' + crypto.randomUUID()
    here.current = { b, token }
    let launched = false
    try {
      launched = launchPack(() => here.current, order, seen)
      if (launched) {
        origin.current = { board, orders: order, pack: solve(board, order) }
        set(token)
      }
      return launched
    } catch {
      return false
    } finally {
      if (!launched) release()
    }
  }
  if (currentRun && origin.current)
    return (
      <Flight
        b={b}
        run={currentRun}
        quiet={quiet}
        origin={origin.current}
        study={study}
        release={release}
        reset={() => {
          release()
          origin.current = undefined
          set('')
        }}
      />
    )
  if (m.campaign.war?.active)
    return (
      <section className="pn-flight">
        <h2>My fleets already have a course.</h2>
        <button className="be-button" onClick={() => m.open('war')}>
          Follow War <ArrowRight size={14} />
        </button>
      </section>
    )
  return (
    <BoardView board={board} m={m} quiet={quiet} arm={arm} watching={!!watch}>
      <div className="pn-sense">
        {watch ? (
          <button className="be-button" onClick={stop}>
            <Square size={13} /> Stop sensing
          </button>
        ) : available.length ? (
          <>
            <label>
              Sweep through
              <select value={current?.id} onChange={(e) => choose(e.target.value)}>
                {available.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="be-button"
              disabled={!current?.sample}
              onClick={() => current && sweep(current.id)}
            >
              <Eye size={16} /> Sweep once
            </button>
          </>
        ) : (
          <small>I need a free fleet at home to sense.</small>
        )}
        <small>
          Up to three hands share a reading. Each sighting lasts 90 seconds. Sensing never moves a fleet.
        </small>
        {rows.length < 2 && <small>To fly I need another hand on guard.</small>}
      </div>
    </BoardView>
  )
}
function Practice({ m, quiet }: { m: Mind; quiet: boolean }) {
  const [size, change] = useState<8 | 33 | 128>(8)
  const board = useMemo(() => rehearsal(size), [size])
  return (
    <BoardView key={size} m={m} quiet={quiet} board={board}>
      <div className="pn-bias">
        <span className="be-brow">Rehearsal size</span>
        <div className="pn-switch" aria-label="Size">
          {([8, 33, 128] as const).map((n) => (
            <button key={n} aria-pressed={n === size} onClick={() => change(n)}>
              {n} hands
            </button>
          ))}
        </div>
      </div>
    </BoardView>
  )
}
export function PackRoom(props: Props) {
  const { b, quiet } = props,
    { m } = b
  const [chosen, set] = useState<'practice' | 'linked' | 'visit' | 'timing'>(
    props.startTiming ? 'timing' : 'practice',
  )
  const memory = crossing(b)
  const timed = chosen === 'timing' && memory
  const mine = b.linked && m.own && !m.preview
  const live = mine && chosen === 'linked'
  const visit = mine && chosen === 'visit'
  return (
    <div className="pn-room">
      <div className="pn-head">
        <div>
          <h2 className="be-heading">
            {timed ? 'Before the guard returns.' : visit ? 'Two places at once.' : 'I hunt in parallel.'}
          </h2>
          <p className="be-small">
            {timed
              ? 'Timing rehearsal · no fleet can move here.'
              : visit
                ? 'Live visit · two guarded worlds, two visitors, one hand at home.'
                : live
                  ? 'My readings · up to two undefended worlds and one hand on guard.'
                  : 'Rehearsal · imagined worlds. I can move every line here without risking a ship.'}
          </p>
        </div>
        {mine && (
          <div className="pn-switch">
            <button
              aria-pressed={!live && !visit && !timed}
              onClick={() => {
                props.stop()
                set('practice')
              }}
            >
              Rehearsal
            </button>
            <button aria-pressed={live} onClick={() => set('linked')}>
              My fleets
            </button>
            <button
              aria-pressed={visit}
              onClick={() => {
                props.stop()
                set('visit')
              }}
            >
              Paired visit
            </button>
            {memory && (
              <button
                aria-pressed={!!timed}
                onClick={() => {
                  props.stop()
                  set('timing')
                }}
              >
                Timing
              </button>
            )}
          </div>
        )}
      </div>
      {timed ? (
        <Suspense fallback={<p role="status">Remembering the two arrivals…</p>}>
          <Timing key={timed.together} b={b} c={timed} rows={props.rows} />
        </Suspense>
      ) : visit ? (
        <Suspense fallback={<p role="status">Listening for the second shore…</p>}>
          <PairedVisit b={b} quiet={quiet} />
        </Suspense>
      ) : live ? (
        <Live {...props} />
      ) : (
        <Practice m={m} quiet={quiet} />
      )}
    </div>
  )
}
