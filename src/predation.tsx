import Battle from './battle-view'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ChartNoAxesCombined,
  ChevronRight,
  Eye as EyeIcon,
  Radio,
  Shield,
  Square,
  Waypoints,
} from 'lucide-react'
import { num, read } from './model'
import { CHAIN } from './orders/protocol'
import type { Being } from './being'
import { delayBand } from './raid-log'
import type { RaidTarget } from './strategy'
import { sound } from './hearing'
import { answers, candidate, field, positions, pressure, sightings, team, type Row } from './predation-field'
import { player, stamped } from './predation-history'
import { useSurvey } from './predation-watch'
import { useAmbush } from './ambush-watch'
import { Ambush } from './ambush-view'
import Eye from './predation-eye'
import Challenge from './challenge-view'
import { DuelView } from './duel-view'
import { Study } from './predation-study'
import { holds, sameView } from './predation-study-holds'
import { PackRoom } from './predation-pack-view'
import { crossing, memoryLine } from './predation-timing'
import './predation.css'

type Props = { being: Being; quiet: boolean }
type Mode = 'Openings' | 'Pack' | 'Replies' | 'Lessons'
const time = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const place = (row: Row) =>
  row.slot +
  1 +
  ' · ' +
  ([row.name, row.body?.name].find((label) => label && !/^(?:\d+-)?\d+$/.test(label.trim())) ||
    'Hand ' + (row.slot + 1))
const count = (row: Row) => row.targets.filter((v) => !v.blocked).length
const status = (row: Row) =>
  !row.body
    ? 'No reading'
    : row.source === 'public'
      ? 'Public'
      : row.busy
        ? 'Occupied'
        : row.hold
          ? 'Hold'
          : count(row)
            ? count(row) + ' open'
            : row.sample
              ? 'Can sense'
              : 'Resting'

function Home({ row, now }: { row: Row; now: number }) {
  const result = pressure(row, now)
  if (!result) return null
  return (
    <>
      <div className="pr-facts">
        <div>
          <small>Hull</small>
          <b>{result.hull || 'Unknown'}</b>
        </div>
        <div>
          <small>At home</small>
          <b>{num(result.exposed)} ore</b>
        </div>
        <div>
          <small>Free power</small>
          <b>{result.free == null ? 'Unknown' : num(result.free, 2) + ' W'}</b>
        </div>
        <div>
          <small>Charge</small>
          <b>{result.charge == null ? 'Unknown' : result.charge + ' / 5'}</b>
        </div>
      </div>
      {!!result.atRisk && (
        <p className="be-small">{result.atRisk} active jobs could cross a deadline during this patrol.</p>
      )}
    </>
  )
}

function Replies({ row, target, select }: { row: Row; target: RaidTarget; select: (s: string) => void }) {
  const paths = answers(row, target)
  const alternatives = positions(row)
  return (
    <div className="pr-branches">
      <div className="pr-span">
        <h3>What if they move first?</h3>
        <small>Possible replies · no work released</small>
      </div>
      <div className="pr-option-list">
        {paths.map((v) => (
          <div key={v.reply} className="pr-variant">
            <b>
              <i data-ready={v.open} />
              {v.reply}
            </b>
            <p>
              {v.reason}
              <small>{v.cost}</small>
            </p>
            <div>
              {v.exit}
              {v.alternate && (
                <button className="be-link" onClick={() => select(v.alternate!.planetId)}>
                  Study {v.alternate.name} <ChevronRight size={14} />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="pr-span">
        <h3>One sight, three rules</h3>
        <small>Ranked alternatives · no wider risk limit</small>
      </div>
      <div className="pr-rule-grid">
        {alternatives.map((v) => (
          <div key={v.name}>
            <span className="be-brow">{v.name}</span>
            <h3>{v.first?.name || 'Stay home'}</h3>
            <small>
              Risk ≤ {v.rule.risk} · {num(v.rule.minOre)} ore floor · yield {v.rule.yieldBias}
            </small>
            <p>
              {v.first ? num(v.first.ore) + ' ore visible · ' + v.first.risk + ' risk' : v.ranked[0]?.blocked}
            </p>
            {v.first && (
              <button className="be-link" onClick={() => select(v.first!.planetId)}>
                Trace this line <ChevronRight size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function Matrix({
  rows,
  row,
  target,
  choose,
}: {
  rows: Row[]
  row: Row
  target: RaidTarget
  choose: (r: Row, t: RaidTarget) => void
}) {
  const show = [
    row,
    ...rows.filter(
      (r) => r.id !== row.id && r.targets.some((t) => row.targets.some((v) => v.planetId === t.planetId)),
    ),
  ]
  return (
    <section className="pr-matrix">
      <div className="pr-span">
        <h3>One field, many hands</h3>
        <small>Rank / risk · closed approaches carry no rank</small>
      </div>
      <div className="pr-table" tabIndex={0} role="region" aria-label="Approaches within each hand’s limits">
        <table>
          <thead>
            <tr>
              <th scope="col">Through</th>
              {row.targets.map((t, i) => (
                <th key={t.planetId} scope="col">
                  <small>{String(i + 1).padStart(2, '0')}</small>
                  {t.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {show.map((r) => (
              <tr key={r.id}>
                <th scope="row">{place(r)}</th>
                {row.targets.map((t) => {
                  const q = r.targets.find((v) => v.planetId === t.planetId && v.ownerId === t.ownerId)
                  return (
                    <td key={t.planetId}>
                      {q ? (
                        <button
                          data-open={!q.blocked}
                          aria-pressed={r.id === row.id && q.planetId === target.planetId}
                          onClick={() => choose(r, q)}
                          title={q.blocked || q.reason}
                          aria-label={
                            r.name +
                            ' to ' +
                            q.name +
                            ' · ' +
                            (q.blocked || 'rank ' + q.score + ' · risk ' + q.risk)
                          }
                        >
                          {q.blocked ? (
                            <>
                              <Shield size={13} />
                              {q.guarded ? 'Guard' : q.occupied ? 'Visitor' : 'Hold'}
                            </>
                          ) : (
                            q.score + ' / ' + q.risk
                          )}
                        </button>
                      ) : (
                        <small>Unseen</small>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Witness({ b, rows, now }: { b: Being; rows: Row[]; now: number }) {
  const changes = sightings(
    b.m.campaign.records,
    rows.map((r) => r.id),
    now,
  )
  if (!changes.length) return null
  const newest = changes[0]
  return (
    <details className="pr-archive">
      <summary>
        {changes.length} distinct world readings · {newest.t.name} · {newest.change}
      </summary>
      <p className="be-small">I compare separate moments. I cannot see what happened in between.</p>
      {changes.slice(0, 12).map(({ t, change, previous }) => (
        <div className="pr-change" key={t.planetId + '/' + t.observedAt}>
          <b>{t.name}</b>
          <span>{num(t.ore)} ore</span>
          <span>{change}</span>
          <small>
            {previous ? time(previous) + ' → ' : ''}
            {time(t.observedAt!)}
          </small>
        </div>
      ))}
    </details>
  )
}

export default function Predation({ being: b, quiet }: Props) {
  const { m } = b
  const [focus, choose] = useState(b.newcomer || b.m.sortie.activeId || ''),
    [world, select] = useState(''),
    [mode, tab] = useState<Mode>('Openings')
  const [small, prefer] = useState(false)
  const [timing, startTiming] = useState(false)
  const [returnKey, chooseReturn] = useState('')
  const lastPair = crossing(b)
  const now = Date.now()
  const inventory = read<unknown>('bodyBearings', [])
  const rows = field(b, now, Array.isArray(inventory) ? inventory.filter(player) : [])
  const mine = b.linked && m.own && !m.preview
  const row = rows.find((r) => r.id === focus) ?? candidate(rows)
  const target = row?.targets.find((t) => t.planetId === world) ?? row?.targets[0]
  const group = row ? team(rows, row.id) : []
  const { run, start, stop, ending } = useSurvey(rows, b)
  const ambush = useAmbush(b, row, !!run)
  const watching = !!run || !!ambush.active
  const scanning = !!run?.seats.some((s) => m.campaign.fleets[s.id]?.phase === 'scouting')
  const observed = useRef('')
  const room = useRef<HTMLElement>(null)
  const guarded = useRef<HTMLDivElement>(null)
  const top = () => room.current?.scrollIntoView({ block: 'start' })
  const fresh = row?.targets.find((t) => stamped(t, now))
  const views = rows.filter((r) => r.body).length
  const seen = new Set(rows.flatMap((r) => r.targets.map((t) => t.planetId))).size
  const reachable = new Set(rows.flatMap((r) => r.targets.filter((t) => !t.blocked).map((t) => t.planetId))).size
  const full = !!(target && row?.source === 'mine')
  const panel: Mode =
    mode === 'Pack'
      ? 'Pack'
      : mode === 'Lessons' && mine
        ? 'Lessons'
        : mode === 'Replies' && full
          ? 'Replies'
          : 'Openings'
  useEffect(() => {
    if (!focus && row?.body) choose(row.id)
  }, [focus, row?.id, !!row?.body])
  useEffect(() => {
    if (!run || !row || !run.seats.some((s) => s.id === row.id) || !fresh || fresh.observedAt! < run.start) return
    const marker = run.tag + '/' + fresh.observedAt
    if (observed.current === marker) return
    observed.current = marker
    if (!document.hidden && m.hearing.active && (m.hearing.caption?.priority ?? 0) < 70)
      sound.play(count(row) ? 'ready' : 'steady', row.slot, false, 0.65)
  }, [run?.tag, fresh?.observedAt, row?.id])
  function pick(id: string, planet = '') {
    if (id !== row?.id) ambush.stop()
    choose(id)
    select(planet)
    if (planet) top()
    if (run && !run.seats.some((s) => s.id === id)) stop()
    if (panel === 'Replies' && !planet) tab('Openings')
  }
  function turn(p: Mode, timed = false) {
    startTiming(timed)
    if (p !== 'Openings') ambush.stop()
    tab(p)
    top()
    if (p === 'Lessons' || p === 'Pack' || panel === 'Pack') stop()
  }
  const current = target && stamped(target, now)
  const local =
    mine &&
    row &&
    (panel === 'Openings' || panel === 'Lessons') &&
    m.state.chainId === CHAIN &&
    read<string>('active', '') === 'linked' &&
    m.identities.some((h) => h.playerId === row.id)
  const closed = local ? holds(m.campaign.records, row.id, now) : []
  const members = new Set(m.identities.map((h) => h.playerId))
  const hands = new Set(b.hands.map((h) => h.id))
  const returns = local
    ? (m.campaign.guarded ?? []).filter((v) => members.has(v.playerId) && hands.has(v.playerId))
    : []
  const remembered = target && closed.some((f) => f.options.some((t) => sameView(t, target))) ? target : undefined
  const headline = !mine
    ? 'What do they see in me?'
    : !row?.body
      ? 'I wait for a clear signal.'
      : scanning
        ? 'I feel along the edge.'
        : !row.targets.length
          ? 'Where will they open?'
          : !current
            ? 'The trail has cooled.'
            : count(row) === 0
              ? 'I can afford to wait.'
              : count(row) === 1
                ? 'I see one opening.'
                : 'I see ' + count(row) + ' openings.'
  const heading = (
    <div className="pr-top">
      <span className="be-brow">
        <b>Hunt</b> <span>/</span> {mine ? 'My hands' : 'Public observation'} · {views} of {rows.length} in reach
      </span>
      <nav aria-label="Hunt">
        {(['Openings', 'Pack', 'Replies', 'Lessons'] as const).map((item) => (
          <button
            key={item}
            disabled={(item === 'Replies' && !full) || (item === 'Lessons' && !mine)}
            aria-pressed={panel === item}
            onClick={() => turn(item)}
          >
            {item}
          </button>
        ))}
      </nav>
    </div>
  )
  if (panel === 'Pack')
    return (
      <section className="be-page pr-room" aria-label="Hunt" ref={room}>
        {heading}
        <PackRoom
          b={b}
          startTiming={timing}
          quiet={quiet}
          rows={rows}
          watch={run}
          sweep={(id) => start(id, small, false)}
          stop={stop}
          study={(id) => {
            pick(id)
            turn('Lessons')
          }}
        />
      </section>
    )
  return (
    <section className="be-page pr-room" aria-label="Hunt" ref={room}>
      {heading}
      {b.choice && <Battle b={b} quiet={quiet} watching={watching} />}
      <div className={'pr-main' + (panel !== 'Openings' ? ' pr-short' : '')}>
        <div className="pr-select">
          <h2 className="be-heading">
            {panel === 'Lessons'
              ? closed.length
                ? 'Why did I stay?'
                : returns.length
                  ? 'What did we bring home?'
                  : 'Which loss should change me?'
              : panel === 'Replies'
                ? 'I rehearse their answer.'
                : headline}
          </h2>
          {panel === 'Openings' && lastPair && (
            <div>
              <small>{memoryLine(lastPair)}</small>
              <button className="be-link" onClick={() => turn('Pack', true)}>
                Test my timing <ArrowRight size={15} />
              </button>
            </div>
          )}
          {panel === 'Replies' && row && target ? (
            <label>
              World seen by {row.name}
              <select aria-label="Reply world" value={target.planetId} onChange={(e) => select(e.target.value)}>
                {row.targets.map((t) => (
                  <option key={t.planetId} value={t.planetId}>
                    {t.name} · {t.ore} ore · {t.shield} shield
                  </option>
                ))}
              </select>
            </label>
          ) : (
            !!row && (
              <label>
                {mine ? 'Read through' : 'Observed world'}
                <select value={row.id} onChange={(e) => pick(e.target.value)}>
                  {rows.map((r) => (
                    <option key={r.id} value={r.id}>
                      {place(r)} · {status(r)}
                    </option>
                  ))}
                </select>
              </label>
            )
          )}
          {panel === 'Openings' && (
            <>
              {row && <Home row={row} now={now} />}
              {mine && row ? (
                <>
                  {!!row.hold && !ambush.active && <p className="be-small">{row.hold}</p>}
                  {ending && (
                    <p role="status" className="be-small">
                      {ending}
                    </p>
                  )}
                  {ambush.active ? (
                    <div className="pr-watch">
                      <p>Ambush · {ambush.active.rounds} of 4 sweeps · one chance</p>
                      <button className="be-button" onClick={ambush.stop}>
                        <Square size={14} /> End watch
                      </button>
                    </div>
                  ) : run ? (
                    <div className="pr-watch">
                      <p role="status">
                        {run.repeat
                          ? 'Watch · ' + Math.max(0, Math.ceil((run.until - now) / 1000)) + ' s left'
                          : 'One sweep'}{' '}
                        · {run.seats.length} {run.seats.length === 1 ? 'hand' : 'hands'}
                      </p>
                      <small>
                        {scanning
                          ? 'Reading…'
                          : run.rounds + (run.rounds === 1 ? ' round requested' : ' rounds requested')}{' '}
                        · {run.small ? 'Smaller stores first' : 'Larger stores first'}
                      </small>
                      <button className="be-button" onClick={stop}>
                        <Square size={14} />
                        Stop sensing
                      </button>
                    </div>
                  ) : group.length ? (
                    <div className="pr-watch">
                      <div className="pr-actions">
                        <button className="be-button be-bright" onClick={() => start(row.id, small, false)}>
                          <EyeIcon size={16} />
                          Sweep once
                        </button>
                        <button className="be-button" onClick={() => start(row.id, small, true)}>
                          <Radio size={16} />
                          Watch 5 min
                        </button>
                      </div>
                      <label className="pr-check">
                        <input type="checkbox" checked={small} onChange={(e) => prefer(e.target.checked)} />
                        Smaller stores first
                      </label>
                      <small>
                        {group.length} {group.length === 1 ? 'hand' : 'hands'} · up to four sweeps while I stay
                        here. No fleet moves.
                      </small>
                    </div>
                  ) : (
                    <button className="be-link" onClick={() => m.refresh(row.id)}>
                      Sense home again <ArrowRight size={15} />
                    </button>
                  )}
                  {b.choice && (
                    <button
                      className="be-link"
                      onClick={() => {
                        guarded.current?.scrollIntoView({ block: 'start' })
                        guarded.current?.focus({ preventScroll: true })
                      }}
                    >
                      Challenge or ambush <ArrowRight size={15} />
                    </button>
                  )}
                </>
              ) : (
                <>
                  <p className="be-small">I can study public worlds. A linked hand can scout beyond them.</p>
                  <button className="be-button be-bright" onClick={() => m.open('identity')}>
                    Link a hand <ArrowRight size={15} />
                  </button>
                </>
              )}
            </>
          )}
        </div>
        {panel === 'Openings' && (
          <>
            <div className="pr-organ">
              <Eye quiet={quiet} rows={rows} row={row} target={target} scanning={scanning} pick={select} />
              <small>
                {mine
                  ? seen
                    ? (seen === 1 ? '1 world seen' : seen + ' worlds seen') +
                      ' · ' +
                      (reachable ? reachable + (reachable === 1 ? ' opening' : ' openings') : 'no open line')
                    : 'No worlds in view'
                  : 'Reflected worlds · no authority'}
              </small>
            </div>
            <section className="pr-sight">
              {target && row ? (
                <>
                  <span className="be-brow">
                    {!current ? 'Aged reading' : mine ? 'Observed' : 'Public'} · {time(target.observedAt!)}
                  </span>
                  <label>
                    World
                    <select
                      value={target.planetId}
                      onChange={(e) => select(e.target.value)}
                      aria-label="Observed world details"
                    >
                      {row.targets.map((t, i) => (
                        <option key={t.planetId} value={t.planetId}>
                          {String(i + 1).padStart(2, '0')} · {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="pr-facts">
                    <div>
                      <small>Visible ore</small>
                      <b>{num(target.ore)}</b>
                    </div>
                    <div>
                      <small>Shield</small>
                      <b>{num(target.shield)}</b>
                    </div>
                    <div>
                      <small>Cannons</small>
                      <b>{target.partialSurface ? 'Unknown' : num(target.cannons)}</b>
                    </div>
                    <div>
                      <small>Escorts here</small>
                      <b>{target.escorts ?? 'Unknown'}</b>
                    </div>
                  </div>
                  <p className="pr-conclusion">
                    {mine
                      ? target.blocked || 'Possible approach'
                      : target.guarded
                        ? 'Command Ship on station'
                        : target.occupied
                          ? 'Another fleet in orbit'
                          : 'No active guard seen'}
                  </p>
                  {mine ? (
                    <>
                      <p className="be-small">{target.reason}</p>
                      <small>
                        {target.blocked
                          ? 'This line has no rank.'
                          : 'Rank ' + target.score + ' · risk ' + target.risk + ' of ' + row.rule.risk + '.'}{' '}
                        {target.shield < 25
                          ? 'There is no opening at this shield.'
                          : 'An unguarded opening at this shield may take ' + delayBand(target.shield) + '.'}{' '}
                        The return time is unknown.
                      </small>
                      <button className="be-link" onClick={() => turn('Replies')}>
                        <Waypoints size={16} />
                        Rehearse their replies <ArrowRight size={15} />
                      </button>
                      {remembered && !watching && (
                        <button className="be-link" onClick={() => turn('Lessons')}>
                          <Shield size={16} /> Study this hold <ArrowRight size={15} />
                        </button>
                      )}
                    </>
                  ) : (
                    <p className="be-small">
                      These are public readings. I cannot tell whether this player is watching.
                    </p>
                  )}
                </>
              ) : (
                <>
                  <span className="be-brow">My blind side</span>
                  <h3>{scanning ? 'I test each signal.' : 'I have no rival in sight.'}</h3>
                  <p className="be-small">
                    {row?.reason ||
                      'A world can be rich and impossible to reach. I look for its owner, guard, stores and visitors before I weigh an opening.'}
                  </p>
                  <small>
                    Each point around the iris is one hand. Numbered worlds appear when I have a reading.
                  </small>
                </>
              )}
              <button className="be-link" onClick={() => m.open('hunt')}>
                Hunt a missing fact <ArrowUpRight size={15} />
              </button>
            </section>
          </>
        )}
      </div>
      {panel === 'Lessons' && row ? (
        <Study
          key={row.id}
          b={b}
          row={row}
          watching={!!run}
          closed={closed}
          remembered={remembered}
          guarded={returns.length ? { records: returns, selected: returnKey, choose: chooseReturn } : undefined}
        />
      ) : (
        <>
          {panel === 'Replies' && row && target ? (
            <>
              <div className="pr-span">
                <span className="be-brow">
                  {current ? 'Observed' : 'Aged reading'} · {time(target.observedAt!)} · {target.name}
                </span>
                {run && (
                  <button className="be-button" onClick={stop}>
                    <Square size={14} />
                    Stop sensing
                  </button>
                )}
                <button className="be-link" onClick={() => turn('Openings')}>
                  Back to the field <ArrowRight size={15} />
                </button>
              </div>
              <Replies
                row={row}
                target={target}
                select={(id) => {
                  select(id)
                  top()
                }}
              />
            </>
          ) : mine && row && target ? (
            <Matrix rows={rows} row={row} target={target} choose={(r, t) => pick(r.id, t.planetId)} />
          ) : null}
          {mine && b.choice && row && panel === 'Openings' && (
            <div key={row.id} ref={guarded} tabIndex={-1}>
              {!ambush.active && (
                <Challenge b={b} row={row} watching={watching} selected={world} choose={select} />
              )}
              <Ambush
                b={b}
                row={row}
                watch={ambush}
                small={small}
                select={(id) => pick(row.id, id)}
                study={
                  returns.length && !watching
                    ? () => {
                        chooseReturn('')
                        turn('Lessons')
                      }
                    : undefined
                }
              />
              <DuelView b={b} row={row} watching={watching} />
            </div>
          )}
          {mine && <Witness b={b} rows={rows} now={now} />}
          <footer>
            <div>
              <span className="be-brow">My next decision</span>
              <p className="be-small">
                Risk measures exposure from 0 to 100. Only a confirmed return tells me what I took.
              </p>
            </div>
            <div className="pr-actions">
              <button className="be-button" onClick={() => m.open('autonomy')}>
                <Radio size={15} />
                Set patrol limits
              </button>
              <button className="be-button" onClick={() => m.open('war')}>
                <Waypoints size={15} />
                Coordinate fleets
              </button>
              {mine && (
                <button className="be-link" onClick={() => turn('Lessons')}>
                  <ChartNoAxesCombined size={15} />
                  Review returns
                </button>
              )}
            </div>
          </footer>
        </>
      )}
    </section>
  )
}
