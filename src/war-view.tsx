import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Compass, CornerUpLeft, LockKeyhole, MoveRight, Orbit, Shield, Waypoints } from 'lucide-react'
import { useMind } from './model'
import { sound } from './hearing'
import {
  mark,
  fit,
  propose,
  compare,
  rehearsal,
  veto,
  evidence,
  disruptions,
  type Trace,
  type Disruption,
  type Toll,
  type WarRun,
} from './war'
import './war.css'

function Cost({ name, cost }: { name: string; cost: Toll }) {
  return (
    <div>
      <b>{name}</b>
      {[cost.ore, cost.missed, cost.home, cost.hull].map((v, i) => (
        <span key={i}>
          {v}
          {cost.unknown ? ' + ?' : ''}
        </span>
      ))}
    </div>
  )
}

function LiveReport({ run }: { run: WarRun }) {
  const { campaign: c } = useMind()
  return (
    <aside className="wm-ledger" aria-live="polite">
      <small>
        {run.active ? 'Conducting' : 'Last campaign'} · {new Date(run.started).toLocaleTimeString()}
      </small>
      {run.lines.map((line) => {
        const f = c.records.find((r) => r.id === line.record)
        const report = f && evidence(f, line.finished ?? Date.now())
        return (
          <div key={line.id} className="wm-message">
            <b>
              {line.name} → {line.target.name}
            </b>
            <p>
              {line.phase} · {line.reason || c.fleets[line.id]?.reason}
            </p>
            <p>
              {line.patrol?.planetId === line.target.planetId
                ? 'Patrol chose this route too.'
                : line.patrol
                  ? 'Patrol preferred ' + line.patrol.name + '. Its outcome is unknown.'
                  : 'Patrol would have held.'}
            </p>
            {line.phase === 'unresolved' && f?.departureHeight && (
              <button disabled={line.listening} onClick={() => void c.listenWar(line.id)}>
                {line.listening ? 'Listening…' : 'Listen again'}
              </button>
            )}
            {report && (
              <p>
                {report.ore ?? '?'} ore taken · {report.home ?? '?'} home loss · {report.hull ?? '?'} hull loss ·{' '}
                {report.atRisk} work windows at risk
              </p>
            )}
          </div>
        )
      })}
      <p>{run.exit || 'If the opening changes I hold, or withdraw at the first verified exit.'}</p>
      {run.active && (
        <button className="wm-cta" disabled={!!run.exit} onClick={() => c.breakWar()}>
          <CornerUpLeft size={15} />
          Bring us home
        </button>
      )}
      <p>Unverified costs stay unknown. A missed deadline alone cannot prove I lost work.</p>
    </aside>
  )
}

export function War() {
  const { campaign: c, own, preview, identities, state, open } = useMind()
  const linked = own && !preview
  const [live, select] = useState(!!(linked && c.war?.active))
  const [crew, choose] = useState<string[]>([])
  const [reserveId, pin] = useState('')
  const [ceiling, limit] = useState(45)
  const [trace, draw] = useState<Trace[]>(() => (live ? [] : propose(rehearsal, 'dream-2', 45)))
  const [event, inject] = useState<Disruption>('open')
  const [note, explain] = useState('')
  const drag = useRef<Trace | null>(null)
  const [, refresh] = useState(0)
  const acting = linked && live
  const run = acting ? c.war : undefined
  const busy = !!run?.active
  useEffect(() => {
    if (!acting) return
    const timer = setInterval(() => refresh((n) => n + 1), 2500)
    return () => clearInterval(timer)
  }, [acting])
  const roster = acting
    ? identities
        .map((i) => c.warRow(i.playerId))
        .sort((a, b) => Number(!!a.hold) - Number(!!b.hold) || Number(!!a.reserveHold) - Number(!!b.reserveHold))
    : []
  const team = busy
    ? [...run.lines.map((l) => l.id), run.reserve]
    : crew.length
      ? crew
      : roster.slice(0, 3).map((r) => r.id)
  const rows = acting ? team.map((id) => roster.find((r) => r.id === id)).filter((r) => !!r) : rehearsal
  const reserve = busy ? run.reserve : rows.some((r) => r.id === reserveId) ? reserveId : rows.at(-1)?.id || ''
  const scanning = acting && rows.some((r) => c.fleets[r.id]?.phase === 'scouting')
  const worlds = [...new Map(rows.flatMap((r) => r.targets).map((t) => [t.planetId, t])).values()]
  const paths = busy ? run.lines.map((l) => mark(l.id, l.target)) : trace
  const picked = paths.map((route) => {
    const r = rows.find((r) => r.id === route.id)
    const t = r?.targets.find(
      (t) => t.planetId === route.planet && t.ownerId === route.owner && t.observedAt === route.observed,
    )
    const issue = r && t ? veto(r, t, reserve, ceiling) : 'The reading changed. Trace again.'
    return { r, t, issue }
  })
  const cap = c.safeguards.limit
  const branch = acting ? picked.map((p) => p.r && state.bodies[p.r.id]?.substationId) : []
  const exceeds =
    cap !== null &&
    branch.length > 1 &&
    branch[0] &&
    branch[0] === branch[1] &&
    c.belief(branch[0], cap).available < branch.length
  const issue =
    picked.find((p) => p.issue)?.issue ||
    rows.find((r) => r.id === reserve)?.reserveHold ||
    (exceeds ? 'My supply limit only allows one of these fleets.' : undefined)
  const projections =
    !acting && paths.every((p) => p.id.startsWith('dream-')) ? compare(paths, reserve, event) : undefined
  function setup(on: boolean) {
    select(on)
    choose([])
    pin('')
    limit(45)
    draw(on ? [] : propose(rehearsal, 'dream-2', 45))
    inject('open')
    explain('')
  }
  function scan(small = false) {
    if (!acting || busy) return
    choose(team)
    draw([])
    explain(
      small
        ? 'Small haul · I check absent guards, then start with the smallest stores. Every limit still applies.'
        : '',
    )
    for (const r of rows) if (!r.reserveHold) c.scout(r.id, small)
  }
  function redraw(next: Trace[]) {
    draw(next)
    inject('open')
    explain('')
    sound.play('touch', 0)
  }
  function send() {
    if (!acting || busy || issue || !trace.length) return
    if (!c.armWar({ reserve, ceiling, trace })) explain('The opening changed. Sweep again before I leave.')
    else {
      draw([])
      explain('')
      sound.play('bearing', 3)
    }
  }
  const attacks = rows.filter((r) => r.id !== reserve && !r.hold)
  const canTrace = !!attacks.length && !scanning && !busy
  const campaign = propose(rows, reserve, ceiling)
  return (
    <section className="wm" aria-label="A war in one thought">
      <div className="wm-top">
        <div>
          <small>
            {acting ? 'My fleets' : 'Rehearsal'} · {rows.length} fleets
          </small>
          <h2>A war in one thought</h2>
        </div>
        <div className="wm-tabs">
          <button onClick={() => setup(false)} aria-pressed={!acting}>
            Rehearsal
          </button>
          {linked ? (
            <button onClick={() => setup(true)} aria-pressed={acting}>
              My fleets
            </button>
          ) : (
            <button onClick={() => open('strategy')}>
              Raid strategy <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>
      <div className="wm-split">
        <main>
          <p>Pin one fleet at home. Trace up to two routes. I can leave for each world only once.</p>
          {acting && !busy && (
            <div className="wm-picker">
              {rows.map((r, i) => (
                <select
                  key={i}
                  aria-label={'Fleet ' + (i + 1)}
                  value={r.id}
                  onChange={(e) => {
                    choose(team.map((id, j) => (i === j ? e.target.value : id)))
                    pin(i === rows.findIndex((r) => r.id === reserve) ? e.target.value : reserve)
                    redraw([])
                  }}
                >
                  {roster.map((b, n) => (
                    <option key={b.id} disabled={b.id !== r.id && team.includes(b.id)} value={b.id}>
                      {n + 1} · {b.name}
                      {b.hold ? ' · hold' : ''}
                    </option>
                  ))}
                </select>
              ))}
            </div>
          )}
          <div
            className="wm-grid"
            onPointerLeave={() => {
              drag.current = null
            }}
            onPointerUp={() => {
              drag.current = null
            }}
          >
            <div className="wm-pins">
              <small>Home</small>
              {rows.map((r) => (
                <button
                  key={r.id}
                  aria-label={'Pin ' + r.name + ' at home'}
                  aria-pressed={reserve === r.id}
                  disabled={busy || scanning}
                  onClick={() => {
                    pin(r.id)
                    redraw(propose(rows, r.id, ceiling))
                  }}
                >
                  <Shield size={16} />
                  <span>
                    {r.name}
                    <em>{r.id === reserve ? 'Reserve' : r.ore + ' ore'}</em>
                  </span>
                </button>
              ))}
            </div>
            <div className="wm-scroll">
              {!worlds.length && (
                <div className="wm-empty">
                  <Orbit size={36} />
                  <span>
                    {scanning
                      ? 'Listening for openings…'
                      : acting
                        ? 'Sweep for rival worlds.'
                        : 'Waiting for a signal.'}
                  </span>
                </div>
              )}
              {worlds.map((w) => (
                <div className="wm-world" key={w.planetId}>
                  <div className="wm-target">
                    <span>{w.name}</span>
                    <small>{w.ore} ore</small>
                  </div>
                  {rows.map((r, i) => {
                    const t = r.targets.find((o) => o.planetId === w.planetId)
                    const hold = t ? veto(r, t, reserve, ceiling) : 'No reading'
                    const n = paths.findIndex((p) => p.id === r.id && p.planet === w.planetId)
                    const selected = n !== -1
                    const danger = selected && !acting && event !== 'open'
                    const disabled = !!hold || !t || scanning || busy
                    function traceCell() {
                      if (disabled || !t) return
                      redraw(selected ? paths.filter((_, k) => k !== n) : fit(paths, mark(r.id, t)))
                    }
                    return (
                      <button
                        className="wm-cell"
                        key={r.id}
                        title={hold || t?.reason}
                        aria-label={r.name + ' to ' + w.name + ' · ' + (hold || 'risk ' + t?.risk)}
                        aria-pressed={selected}
                        aria-disabled={disabled}
                        data-closed={!!hold}
                        data-danger={danger}
                        onPointerDown={(e) => {
                          if (e.pointerType === 'mouse' && e.button === 0 && !disabled && t)
                            drag.current = mark(r.id, t)
                        }}
                        onPointerEnter={(e) => {
                          if (drag.current && e.buttons === 1 && !disabled && t)
                            redraw(fit([drag.current], mark(r.id, t)))
                        }}
                        onClick={() => (disabled ? explain(hold || 'I am verifying this line.') : traceCell())}
                      >
                        <svg aria-hidden="true" viewBox="0 0 200 92" preserveAspectRatio="none">
                          {Array.from({ length: selected ? 18 : 6 }, (_, a) => (
                            <path
                              key={a}
                              stroke="currentColor"
                              strokeWidth=".65"
                              fill="none"
                              opacity={selected ? 0.36 : 0.22}
                              d={'M0 46 Q43 ' + (46 + Math.cos(a * 1.7 + i) * 35) + ' 100 46 T200 46'}
                            />
                          ))}
                        </svg>
                        <span className="wm-orb">{hold ? <LockKeyhole size={14} /> : t?.risk}</span>
                        {selected && <em>{String(n + 1).padStart(2, '0')}</em>}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
          <div className="wm-tools">
            <label>
              Risk ceiling <strong>{busy ? run.ceiling : ceiling}</strong>
              <input
                type="range"
                aria-label="Risk ceiling"
                min="0"
                max="100"
                value={busy ? run.ceiling : ceiling}
                disabled={busy}
                onChange={(e) => {
                  limit(+e.target.value)
                  redraw(propose(rows, reserve, +e.target.value))
                }}
              />
            </label>
            {acting && (
              <>
                <button onClick={() => scan()} disabled={busy || scanning || rows.every((r) => !!r.reserveHold)}>
                  <Compass size={15} />
                  {scanning ? 'Sweeping…' : 'Sweep'}
                </button>
                <button
                  title="Sweep from the smallest ore stores first"
                  onClick={() => scan(true)}
                  disabled={busy || scanning || rows.every((r) => !!r.reserveHold)}
                >
                  Small haul
                </button>
              </>
            )}
            <button onClick={() => redraw(campaign)} disabled={!canTrace || !campaign.length}>
              <Waypoints size={15} />
              Trace best pair
            </button>
          </div>
          <p className="wm-info" role="status">
            {note ||
              (!busy && issue) ||
              (acting &&
                !busy &&
                !scanning &&
                !campaign.length &&
                worlds.length > 0 &&
                'I found no free route inside my limits. Touch a lock to hear why.') ||
              (acting && !busy && rows.find((r) => r.hold)?.hold) ||
              'Numbers show risk out of 100. A lock marks a line I cannot take.'}
          </p>
          {!acting && (
            <div className="wm-faults">
              <small>Change the first reply</small>
              <div>
                {(Object.keys(disruptions) as Disruption[]).map((key) => (
                  <button
                    key={key}
                    aria-pressed={event === key}
                    onClick={() => {
                      inject(key)
                      explain('')
                      sound.play(key === 'open' ? 'yes' : 'no', 2)
                    }}
                  >
                    {disruptions[key]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </main>
        <div className="wm-side">
          {!busy && (
            <aside>
              <small>
                {paths.length} / 2 routes · {acting ? 'Once' : 'Imagined'}
              </small>
              <h3>
                {event === 'lost'
                  ? 'One voice went quiet.'
                  : event !== 'open'
                    ? 'I hold the line.'
                    : 'Bring me home.'}
              </h3>
              {!paths.length && (
                <p>
                  {acting
                    ? 'Sweep first. Then choose routes that fit my boundary.'
                    : 'Touch a point to trace my first route.'}
                </p>
              )}
              {projections?.plan.replies.map(({ label, response }, i) => (
                <div className="wm-message" key={i}>
                  <b>{label}</b>
                  <p>
                    {response} · {i === 0 ? 'Recall if a guard returns.' : 'Withdraw if the first report fades.'}
                  </p>
                </div>
              ))}
              {projections && (
                <>
                  <div className="wm-cost">
                    <div>
                      <small>Drill</small>
                      <span>Ore</span>
                      <span>Missed</span>
                      <span>Home</span>
                      <span>Hull</span>
                    </div>
                    <Cost name="Trace" cost={projections.plan.cost} />
                    <Cost name="Patrol" cost={projections.patrols.cost} />
                  </div>
                  <p>
                    Same imagined openings. Independent patrols choose first. Count ore gained, work missed, ore
                    lost at home and hull damage. A lost report stays unknown.
                  </p>
                </>
              )}
              {acting && (
                <>
                  {picked.map(({ r, t, issue }, i) => (
                    <div key={i} className="wm-message">
                      <b>
                        {r?.name} → {t?.name || 'Unknown'}
                      </b>
                      <p>{issue || 'Hold if guard or stores change. Withdraw if I lose the other report.'}</p>
                    </div>
                  ))}
                  <button className="wm-cta" onClick={send} disabled={!trace.length || !!issue || scanning}>
                    Send once <MoveRight size={16} />
                  </button>
                  <p>
                    Up to 12 minutes in this tab. A changed opening ends the attack. At expiry any fleet still
                    away needs manual recall.
                  </p>
                  <button className="wm-link" onClick={() => open('strategy')}>
                    Raid strategy <ArrowRight size={14} />
                  </button>
                </>
              )}
            </aside>
          )}
          {run && <LiveReport run={run} />}
        </div>
      </div>
    </section>
  )
}
