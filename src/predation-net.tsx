import { useId, useMemo } from 'react'
import { Shield, Pin, ChevronLeft, ChevronRight } from 'lucide-react'
import type { WarLine } from './war'
import { coordinate, type Board, type Pack, type Pair, type Orders, type Route } from './predation-pack'

export type Selection = { hand: string; world: string }
type Props = { board: Board; orders: Orders; pack: Pack; focus: Selection; choose: (p: Selection) => void }
const matches = (p: Pair, v: Route) => p.hand === v.hand.id && p.world === v.world.id
const code = (n: number) => String(n + 1).padStart(2, '0')
const byWorld = (board: Board) => {
  const all = new Map<string, Board['hands'][number]['worlds'][number]>()
  for (const hand of board.hands)
    for (const q of hand.worlds) if (!all.has(q.id) || all.get(q.id)!.at < q.at) all.set(q.id, q)
  return [...all.values()].sort((a, b) => b.ore - a.ore || a.id.localeCompare(b.id))
}
function unique<T extends { id: string }>(list: (T | undefined)[], n: number) {
  const map = new Map<string, T>()
  for (const item of list) if (item && !map.has(item.id) && map.size < n) map.set(item.id, item)
  return [...map.values()]
}
function Swarm() {
  const dust = useMemo(
    () =>
      Array.from({ length: 220 }, (_, i) => {
        const wind = Math.PI * 2 * i * 0.6180339,
          r = 45 + 188 * (((i * 547) % 229) / 229)
        return (
          <circle
            key={i}
            cx={400 + Math.cos(wind) * r * 1.56}
            cy={250 + Math.sin(wind) * r}
            r={i % 13 ? 0.76 : 1.5}
            opacity={0.1 + (i % 7) / 15}
          />
        )
      }),
    [],
  )
  return (
    <g fill="currentColor">
      {dust}
      {Array.from({ length: 6 }, (_, i) => (
        <ellipse
          key={i}
          cx="400"
          cy="250"
          rx={74 + i * 52}
          ry={50 + i * 35}
          fill="none"
          stroke="currentColor"
          opacity=".17"
          strokeDasharray={i % 2 ? '1 9' : '6 9 1 9'}
        />
      ))}
      <path d="M400 18V482 M30 250H770" stroke="currentColor" strokeDasharray="2 5" opacity=".26" />
    </g>
  )
}
function Threads({ a, b, index }: { a: number; b: number; index: number }) {
  const seed = index * 3.61
  const paths = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => {
        const spread = (i - 6.5) * 4.3
        const x = 202 + Math.sin(i * 4.32 + seed) * 113
        const y = 600 + Math.cos(i * 13.6 + seed) * 94
        const lift = Math.cos(seed + i * 2.49) * 17
        const d =
          'M12 ' + a + ' C' + x + ' ' + (a + spread + lift) + ' ' + y + ' ' + (b + spread - lift) + ' 788 ' + b
        return (
          <g key={i}>
            <path d={d} strokeWidth={i % 2 ? 0.9 : 0.54} opacity={0.24 - Math.abs(spread) / 165} />
            {i % 2 === 0 && (
              <path
                d={d}
                className="pn-dust"
                strokeDasharray="0.28 26 0.45 6 0.16 17 0.4 86"
                strokeWidth={i % 3 ? 1.55 : 2}
                strokeDashoffset={i * 7}
                pathLength={330}
              />
            )}
          </g>
        )
      }),
    [a, b, seed],
  )
  return <>{paths}</>
}
function Node({ x, y, color, lit }: { x: number; y: number; color: string; lit: boolean }) {
  return (
    <g transform={'translate(' + x + ' ' + y + ')'} stroke={color} strokeLinecap="round">
      <path d="M0 0l.03 .03" strokeWidth={lit ? 21 : 13} opacity=".08" />
      <path d="M0 0l.03 .03" strokeWidth={lit ? 13 : 9} opacity={lit ? 0.55 : 0.33} />
      <path d="M0 0l.03 .03" strokeWidth={lit ? 11 : 7} stroke="#0a2029" />
      <path d="M0 0l.03 .03" strokeWidth={lit ? 7 : 4} />
      {lit && <path d="M0 0l.03 .03" strokeWidth={3} stroke="white" />}
    </g>
  )
}
export function Net({
  board,
  pack,
  orders,
  focus,
  choose,
  before,
  playing,
  quiet,
  phases,
}: Props & { before: Pack; playing: boolean; quiet: boolean; phases?: Record<string, WarLine['phase']> }) {
  const id = useId().replace(/:/g, '')
  const hands = board.hands
  const worlds = byWorld(board)
  const current = hands.find((h) => h.id === focus.hand)
  const paths = pack.lines
  const ward = hands.find((h) => h.id === orders.guard)
  const team = unique(
    [current, ...paths.map((v) => v.hand), ward, ...before.lines.map((v) => v.hand), ...hands],
    Math.max(8, paths.length + 2),
  ).sort((a, b) => a.slot - b.slot)
  const coast = unique(
    [
      worlds.find((q) => q.id === focus.world),
      ...paths.map((v) => v.world),
      ...before.lines.map((v) => v.world),
      ...(current?.worlds ?? []),
      ...worlds,
    ],
    Math.max(8, paths.length + 1),
  ).sort((a, b) => b.ore - a.ore || a.id.localeCompare(b.id))
  const handY = (n: number) => (500 * (n + 0.5)) / team.length
  const worldY = (n: number) => (500 * (n + 0.5)) / coast.length
  const link = (hi: number, qi: number, wind = 0) => {
    const a = handY(hi),
      b = worldY(qi)
    return 'M12 ' + a + ' C328 ' + (a + wind) + ' 472 ' + (b + wind) + ' 788 ' + b
  }
  const traces = team.flatMap((h, i) =>
    coast.map((q, j) => {
      const available = pack.chart.get(coordinate(h.id, q.id))?.route
      const selected = focus.hand === h.id && focus.world === q.id
      if (phases) return null
      if (!available && !selected) return null
      return (
        <path
          key={coordinate(h.id, q.id)}
          d={link(i, j)}
          className={
            selected ? (available ? 'pn-aim' : 'pn-cut') : focus.hand === h.id ? 'pn-possible' : 'pn-maybe'
          }
        />
      )
    }),
  )
  const old = before.lines.map((line, i) => {
    if (paths.some((l) => l.hand.id === line.hand.id && l.world.id === line.world.id)) return null
    const a = team.findIndex((h) => h.id === line.hand.id),
      b = coast.findIndex((q) => q.id === line.world.id)
    if (a < 0 || b < 0) return null
    return <path key={i} className="pn-old" d={link(a, b)} />
  })
  return (
    <div
      className={'pn-net' + (playing && !quiet ? ' pn-pulse' : '')}
      style={{ minHeight: Math.max(phases ? 4 : 7, team.length, coast.length) * 46 }}
    >
      <div className="pn-rim pn-launch">
        {team.map((h) => {
          const flight = paths.find((l) => l.hand.id === h.id)
          const mark = h.id === ward?.id
          return (
            <button
              key={h.id}
              className={(flight?.pinned ? 'pn-fixed' : flight ? 'pn-open' : '') + (mark ? ' pn-watch' : '')}
              onClick={() =>
                choose({
                  hand: h.id,
                  world:
                    flight?.world.id || h.worlds.find((q) => q.id === focus.world)?.id || h.worlds[0]?.id || '',
                })
              }
              aria-pressed={h.id === focus.hand}
              aria-label={
                'Read ' +
                h.name +
                ' · ' +
                (mark ? 'reserve' : flight ? 'to ' + flight.world.name : pack.waits.get(h.id) || 'hold')
              }
            >
              <span>{mark ? <Shield size={13} /> : flight?.pinned ? <Pin size={12} /> : code(h.slot)}</span>
              <b>{h.name}</b>
            </button>
          )
        })}
      </div>
      <svg viewBox="0 0 800 500" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={'pn' + id}>
            <stop stopColor="#40e4b1" />
            <stop offset=".5" stopColor="#c3ffee" />
            <stop offset="1" stopColor="#7ed5ff" />
          </linearGradient>
          <linearGradient id={'pa' + id}>
            <stop stopColor="#ffa565" />
            <stop offset=".6" stopColor="#fff3bb" />
            <stop offset="1" stopColor="#ffbd71" />
          </linearGradient>
          <radialGradient id={'sky' + id}>
            <stop stopColor="#94ffe3" stopOpacity=".12" />
            <stop offset=".25" stopColor="#6cffe0" stopOpacity=".06" />
            <stop offset=".6" stopColor="#459adf" stopOpacity=".04" />
            <stop offset="1" stopColor="#3587e9" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="400" cy="250" rx="440" ry="290" fill={'url(#sky' + id + ')'} />
        <Swarm />
        <g fill="none">
          {traces}
          {old}
          {paths.map((l, index) => {
            const hi = team.findIndex((h) => h.id === l.hand.id),
              qi = coast.findIndex((q) => q.id === l.world.id)
            const phase = phases?.[l.hand.id]
            const stopped = phase === 'held' || phase === 'unresolved'
            const stroke = stopped ? '#ffa79f' : 'url(#' + (l.pinned ? 'pa' : 'pn') + id + ')'
            const active = matches(focus, l)
            return (
              <g key={l.hand.id} stroke={stroke} opacity={active || playing ? 1 : 0.8} data-phase={phase}>
                {!stopped && <Threads a={handY(hi)} b={worldY(qi)} index={index} />}
                <path d={link(hi, qi)} strokeWidth={active ? 11 : 7} opacity={active ? 0.08 : 0.04} />
                <path
                  d={link(hi, qi)}
                  strokeWidth={active ? 1.9 : 1.1}
                  strokeDasharray={stopped ? '3 8' : undefined}
                />
                {!stopped && (
                  <path
                    className="pn-sparks"
                    d={link(hi, qi)}
                    strokeWidth={active ? 3.8 : 2.8}
                    strokeDasharray="1 19 3 58"
                    strokeDashoffset={index * 17}
                    pathLength={225}
                  />
                )}
              </g>
            )
          })}
        </g>
        {team.map((h, i) => {
          const line = paths.find((l) => l.hand.id === h.id)
          return (
            <Node
              key={h.id}
              x={12}
              y={handY(i)}
              lit={focus.hand === h.id || !!line}
              color={line?.pinned ? '#ffc188' : line ? '#8dfed9' : h.id === orders.guard ? '#a7c8ff' : '#54707a'}
            />
          )
        })}
        {coast.map((q, i) => {
          const line = paths.find((l) => l.world.id === q.id)
          return (
            <Node
              key={q.id}
              x={788}
              y={worldY(i)}
              lit={focus.world === q.id || !!line}
              color={line?.pinned ? '#ffc188' : line ? '#8cd7ff' : '#54707a'}
            />
          )
        })}
      </svg>
      <div className="pn-rim pn-land">
        {coast.map((q) => {
          const line = paths.find((l) => l.world.id === q.id)
          return (
            <button
              key={q.id}
              className={line?.pinned ? 'pn-fixed' : line ? 'pn-open' : ''}
              onClick={() => choose({ hand: focus.hand, world: q.id })}
              aria-pressed={focus.world === q.id}
              aria-label={'Inspect ' + q.name + ' · ' + q.ore + ' ore'}
            >
              <b>{q.name}</b>
              <span>{q.ore}</span>
            </button>
          )
        })}
        {!coast.length && <small>No sightings</small>}
      </div>
    </div>
  )
}
export function Matrix({ board, pack, focus, choose }: Props) {
  const hands = board.hands
  const current = hands.findIndex((h) => h.id === focus.hand)
  const start = 8 * Math.floor(Math.max(current, 0) / 8)
  const team = hands.slice(start, start + 8)
  const worlds = byWorld({ ...board, hands: team })
  const page = (index: number) => choose({ hand: hands[index].id, world: hands[index]?.worlds[0]?.id || '' })
  const point = (p: Pair) => {
    choose(p)
    document.getElementById('pn-choice')?.focus()
  }
  return (
    <section className="pn-matrix" aria-label="All approaches">
      <div className="pn-row">
        <h3>Every approach</h3>
        {hands.length > 8 && (
          <div className="pn-row">
            <button disabled={!start} onClick={() => page(start - 8)} aria-label="Earlier hands">
              <ChevronLeft size={18} />
            </button>
            <small>
              {start + 1} – {start + team.length} of {hands.length}
            </small>
            <button disabled={start + 8 >= hands.length} onClick={() => page(start + 8)} aria-label="Later hands">
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </div>
      <small>Select a cell to shape the route. Rank above, risk below. A dash means no reading.</small>
      <div className="pn-board" role="region" aria-label="Every approach" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Hand</th>
              {worlds.map((q) => (
                <th key={q.id} scope="col">
                  {q.name}
                  <small>{q.ore} ore</small>
                </th>
              ))}
              <th scope="col">Assignment</th>
            </tr>
          </thead>
          <tbody>
            {team.map((h) => {
              const line = pack.lines.find((l) => l.hand.id === h.id)
              return (
                <tr key={h.id}>
                  <th scope="row">
                    <button
                      onClick={() => choose({ hand: h.id, world: line?.world.id || h.worlds[0]?.id || '' })}
                    >
                      {h.name}
                    </button>
                  </th>
                  {worlds.map((q) => {
                    const m = pack.chart.get(coordinate(h.id, q.id))
                    const selected = q.id === focus.world && h.id === focus.hand
                    const label = h.name + ' to ' + q.name
                    const flight = line?.world.id === q.id
                    return (
                      <td key={q.id}>
                        {m ? (
                          <button
                            aria-pressed={selected}
                            aria-label={
                              label +
                              ' · ' +
                              (m.reason || 'rank ' + m.route!.world.rank + ', risk ' + m.route!.world.risk) +
                              (flight ? ', chosen' : '')
                            }
                            className={
                              flight ? (line.pinned ? 'pn-fixed' : 'pn-good') : m.reason ? 'pn-held' : 'pn-free'
                            }
                            onClick={() => point({ hand: h.id, world: q.id })}
                          >
                            {m.reason ? (
                              '×'
                            ) : (
                              <>
                                {m.route?.world.rank}
                                <small>{m.route?.world.risk}</small>
                              </>
                            )}
                          </button>
                        ) : (
                          '–'
                        )}
                      </td>
                    )
                  })}
                  <td>{line?.world.name || pack.waits.get(h.id)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
