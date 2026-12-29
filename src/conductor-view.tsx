import { clock } from './shifts'
import { useState, type CSSProperties } from 'react'
import { ArrowUpRight, AudioLines, CircleStop, Orbit, Play, RadioTower, Shield, Timer } from 'lucide-react'
import { useMind, place, num, bodyColor } from './model'
import { rig, type Rig } from './energy-path'
import { productionLimit, type Chord } from './conductor'
import './conductor.css'

const phases = {
  build: 'Build',
  mine: 'Extract',
  refine: 'Refine',
  patrol: 'Patrol',
  held: 'Hold',
  ready: 'Ready',
  quiet: 'Rest',
  external: 'Busy',
}
const names = { mine: 'Extraction', refine: 'Refining' }
const name = (r: Chord) => (r.p ? place(r.p) : r.id)
const keys: Rig[] = ['mine', 'refine']
function readSlot(r: Chord, k: Rig) {
  const p = r.p
  if (!p || !r.fresh || !p.deadline || p.deadline * 1000 <= Date.now()) return
  return { slot: p[k], unit: rig(p, k) }
}
function status(r: Chord, k: Rig) {
  const result = readSlot(r, k)
  if (!result) return 'Unknown'
  const { slot, unit } = result
  const state = slot.solvedToday
    ? 'Credited'
    : !unit
      ? 'Absent'
      : !unit.built
        ? 'Forming'
        : slot.online
          ? 'Booked'
          : 'At rest'
  return state + (unit ? ' · ' + slot.progress + ' / ' + slot.required : '')
}
function Summary({ rows, observer = false }: { rows: Chord[]; observer?: boolean }) {
  const live = rows.filter((r) => r.fresh)
  const acting = live.filter((r) => r.p && r.p.fleetStatus === 'away')
  return (
    <div className="ch-stat">
      {keys.map((k) => {
        const slots = live.flatMap((r) => readSlot(r, k) ?? [])
        const solved = slots.filter((x) => x.slot.solvedToday)
        const active = slots.filter((x) => x.slot.online)
        const streaks = slots.filter((x) => x.slot.progress > 0)
        return (
          <div key={k}>
            <small>{names[k]}</small>
            <strong>
              {solved.length} <span>credited</span>
            </strong>
            <span>
              {active.length} booked · {streaks.length} in progress
            </span>
          </div>
        )
      })}
      <div>
        <small>Fleet</small>
        <strong>
          {acting.length} <span>away</span>
        </strong>
        {observer ? (
          <span>{live.filter((r) => r.p?.visitor).length} visitors</span>
        ) : (
          <span>{rows.filter((r) => r.phase === 'patrol').length} on patrol</span>
        )}
      </div>
      <div>
        <small>Contact</small>
        <strong>
          {live.length} <span>of {rows.length}</span>
        </strong>
        {observer ? (
          <span>{num(live.reduce((n, r) => n + (r.p?.ore || 0), 0))} stored ore</span>
        ) : (
          <span>{rows.filter((r) => r.task).length} active tasks</span>
        )}
      </div>
    </div>
  )
}
function Details({ r, observer = false }: { r: Chord; observer?: boolean }) {
  const { conductor: c, hearing: h, direct, campaign } = useMind()
  const { p } = r
  const policy = observer ? null : campaign.policy(r.id)
  return (
    <div className="ch-detail" style={{ '--timbre': bodyColor(r.id) } as CSSProperties}>
      <div>
        <div className="ct-row">
          <b>{name(r)}</b>
          <span>{phases[r.phase]}</span>
        </div>
        <p>{r.reason}</p>
        {!!r.forming?.length && <p>{r.forming.join(' · ')}</p>}
        {r.task && r.owned && <p>Working · {r.task}</p>}
        {p && r.fresh && (
          <>
            <p>
              {num(p.planetOre)} buried · {num(p.ore)} stored · {num(p.alpha, 6)} g Alpha
            </p>
            <p>
              {num(p.charge)} charge · {!observer && num(r.buffer || 0) + ' W protected · '}
              {r.margin != null ? num(r.margin, 3) + ' W left' : 'power unknown'}
            </p>
          </>
        )}
      </div>
      <div>
        {keys.map((k) => (
          <div key={k} className="ct-row">
            <span>{names[k]}</span>
            <span>{status(r, k)}</span>
          </div>
        ))}
        {policy && (
          <p>
            Patrol requires {policy.minOre}+ ore at risk {policy.risk} or below. Fleet policy and pledges still
            apply.
          </p>
        )}
        <div className="ch-actions">
          <button onClick={() => h.scan([r.id])}>
            <AudioLines size={14} />
            {h.scanning ? 'Stop sweep' : 'Hear'}
          </button>
          {!observer && p && (
            <button onClick={() => direct(r.id, 'body')}>
              Inspect <ArrowUpRight size={14} />
            </button>
          )}
          {!observer && c.active && (
            <button disabled={r.reason === 'Released from this chorus.'} onClick={() => c.release(r.id)}>
              Release
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function Field({
  rows,
  position,
  set,
  observer = false,
}: {
  rows: Chord[]
  position?: Chord
  set: (id: string) => void
  observer?: boolean
}) {
  return (
    <>
      <div className="ch-orchestra">
        {rows.map((r, i) => (
          <button
            type="button"
            key={r.id}
            aria-pressed={position?.id === r.id}
            aria-label={name(r) + ' · ' + phases[r.phase] + ' · ' + r.reason}
            className={(r.owned ? 'ch-active ' : '') + (r.fresh ? '' : 'ch-disconnected')}
            style={{ '--timbre': bodyColor(r.id) } as CSSProperties}
            onClick={() => set(r.id)}
          >
            <span>
              <i />
              {String(i + 1).padStart(2, '0')} · {phases[r.phase]}
            </span>
            <b>{name(r)}</b>
            <div className="ch-marks">
              {keys.map((k) => {
                const v = readSlot(r, k)
                return (
                  <span
                    key={k}
                    title={names[k] + ' · ' + status(r, k)}
                    className={
                      v?.slot.solvedToday
                        ? 'credited'
                        : v?.slot.online
                          ? 'working'
                          : v?.unit?.built
                            ? 'built'
                            : ''
                    }
                  >
                    <i
                      style={{
                        width:
                          (v?.slot.solvedToday
                            ? 100
                            : v?.slot.required
                              ? (100 * v.slot.progress) / v.slot.required
                              : 0) + '%',
                      }}
                    />
                  </span>
                )
              })}
            </div>
          </button>
        ))}
      </div>
      <p className="ch-legend">
        Left · extractor &nbsp; Right · refinery &nbsp; Solid · credit &nbsp; Stripes · booked. Counts use current
        readings. Choose a body to inspect its work.
      </p>
      {position && <Details r={position} observer={observer} />}
    </>
  )
}
function PublicChorus() {
  const { bodies, state, hearing: h } = useMind()
  const [id, set] = useState('')
  const rows: Chord[] = bodies.map((p) => {
    const fresh =
      state.bodyStatus[p.id] === 'live' &&
      !!state.bodies[p.id] &&
      !!p.observedAt &&
      Date.now() - p.observedAt < 105000
    const away = p.fleetStatus === 'away'
    const work = p.mine.online || p.refine.online
    const reason = !fresh
      ? 'Waiting for a clear signal.'
      : p.visitor
        ? 'Visitor in orbit.'
        : away
          ? 'Fleet away.'
          : work
            ? 'A rig is drawing power.'
            : 'Fleet at home.'
    return {
      id: p.id,
      p,
      fresh,
      reason,
      owned: false,
      margin: fresh ? p.capacity - p.load : undefined,
      task: '',
      score: 0,
      raid: false,
      phase: !fresh ? 'held' : p.mine.online ? 'mine' : p.refine.online ? 'refine' : away ? 'external' : 'quiet',
    }
  })
  const position = rows.find((r) => r.id === id) ?? rows[0]
  return (
    <div className="ch-director">
      <div className="ct-row">
        <div>
          <div className="ct-kicker">Shared observation · this window</div>
          <h3>Listening to the chorus.</h3>
        </div>
        <button className="ch-switch" onClick={() => h.scanAll()}>
          <AudioLines size={16} />
          {h.scanning ? 'Stop sweep' : 'Hear all'}
        </button>
      </div>
      <p>Open the dedicated Manifold profile to direct this chorus.</p>
      <Summary rows={rows} observer />
      <p className="ch-legend">
        {keys
          .map(
            (k) =>
              rows.filter((r) => r.fresh && r.p && rig(r.p, k)?.built).length +
              (k === 'mine' ? ' extractors' : ' refineries'),
          )
          .join(' · ')}{' '}
        ·{' '}
        {num(
          rows.reduce((n, r) => n + (r.fresh && r.p ? r.p.alpha : 0), 0),
          6,
        )}{' '}
        g Alpha
      </p>
      <Field rows={rows} position={position} set={set} observer />
    </div>
  )
}
export function Conductor() {
  const { conductor: c, hearing: h, open, preview, identities, bodies } = useMind()
  const { rows, options: o, active } = c
  const [selection, set] = useState('')
  const position = rows.find((r) => r.id === selection) || rows.find((r) => r.owned) || rows[0]
  if (preview && bodies.length > 2) return <PublicChorus />
  const actions = rows.filter((r) => r.task || r.owned)
  const tasks = rows.filter((r) => r.task)
  const live = rows.filter((r) => r.fresh).length
  const left = Math.max(0, Math.ceil(((c.until || 0) - Date.now()) / 60000))
  return (
    <div className="ch-director">
      <div className="ct-row">
        <div>
          <div className="ct-kicker">
            {active ? 'Live chorus · ' + left + ' min left' : 'One watch · up to 33 bodies'}
          </div>
          <h3>{active ? 'Working in concert.' : 'Conduct the chorus.'}</h3>
        </div>
        {!!rows.length && !preview && (
          <button
            className={'ch-switch ' + (active ? 'ch-withdraw' : '')}
            disabled={!active && !live}
            onClick={() => (active ? c.stop() : c.start())}
          >
            {active ? <CircleStop size={17} /> : <Play size={16} />}
            {active ? 'Stop chorus' : 'Run chorus'}
          </button>
        )}
      </div>
      {!rows.length || preview ? (
        <div className="ch-empty">
          <Orbit size={28} />
          <p>
            I need a live body to begin. Here I can schedule extraction and refining across my worlds while other
            fleets search for ore.
          </p>
          <div className="ch-actions">
            <button onClick={() => open('identity')}>
              Awaken <ArrowUpRight size={15} />
            </button>
            <button onClick={() => open('season')}>Rehearse 32 bodies</button>
          </div>
        </div>
      ) : (
        <>
          <p className="ch-notice">
            I can finish up to two existing extractor, refinery or Mobile Artillery frames at once, then activate
            and finish one step per rig each window.{' '}
            {o.patrols
              ? 'Other fleets may scout, raid and return under their own limits. '
              : 'All fleets stay out of the rotation. '}
            This watch lasts {o.minutes} minutes in this tab. Stopping leaves booked rigs on and fleets where they
            are. Orders in motion may finish.
          </p>
          <div className="ch-actions">
            <button onClick={() => open('shifts')}>
              {c.shift.plan
                ? 'Quiet hours · ' + clock(c.shift.plan.from) + ' – ' + clock(c.shift.plan.to)
                : 'Sleep in shifts'}{' '}
              <ArrowUpRight size={14} />
            </button>
            <button onClick={() => open('instinct')}>
              Teach an instinct <ArrowUpRight size={14} />
            </button>
            <button onClick={() => open('doubt')}>
              Shared risk <ArrowUpRight size={14} />
            </button>
          </div>
          {c.note && (
            <p role="status" className="ch-note">
              {c.note}
            </p>
          )}
          {identities.length > 33 && <p>Only the first 33 linked bodies take part.</p>}
          <div className="ch-limits">
            <label>
              <span>
                <Timer size={14} /> Watch
              </span>
              <select
                value={o.minutes}
                disabled={active}
                onChange={(e) => c.configure({ minutes: +e.target.value })}
              >
                {[15, 30, 60, 90].map((v) => (
                  <option value={v} key={v}>
                    {v} min
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>
                <Shield size={14} /> Reserve · W
              </span>
              <input
                aria-label="Reserve watts per body"
                type="number"
                min={0}
                max={1000000}
                value={o.reserve}
                disabled={active}
                onFocus={(e) => e.target.select()}
                onChange={(e) =>
                  c.configure({ reserve: Math.min(1e6, Math.max(0, Math.floor(+e.target.value))) })
                }
              />
            </label>
            <label>
              <span>
                <Orbit size={14} /> Production
              </span>
              <select value={o.workers} onChange={(e) => c.configure({ workers: +e.target.value })}>
                {Array.from({ length: productionLimit() }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i === 0 ? '1 body' : i + 1 + ' bodies'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>
                <RadioTower size={14} /> Patrols
              </span>
              <select
                value={o.patrols}
                disabled={active}
                onChange={(e) => c.configure({ patrols: +e.target.value })}
              >
                {[0, 1, 2, 3, 4].map((n) => (
                  <option value={n} key={n}>
                    {n === 0 ? 'Off' : n === 1 ? '1 fleet' : n + ' fleets'}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <Summary rows={rows} />
          {rows.some((r) => r.forming?.length) && (
            <p className="ch-legend">
              {rows.reduce((n, r) => n + (r.forming?.length || 0), 0)} unfinished ·{' '}
              {rows.filter((r) => r.phase === 'build').length} in assembly · I allow 30 cycles after each opening.
            </p>
          )}
          <div className="ct-row">
            <div className="ct-kicker">This window · {rows.filter((r) => r.eligible).length} ready for work</div>
            <button
              className="ct-text"
              onClick={() => h.scan((actions.length ? actions : rows).map((r) => r.id))}
            >
              <AudioLines size={15} />
              {h.scanning ? 'Stop sweep' : actions.length ? 'Hear active bodies' : 'Hear all bodies'}
            </button>
          </div>
          <Field rows={rows} position={position} set={set} />
          {!!tasks.length && (
            <div className="ch-actions">
              {tasks.map((r) => (
                <button key={r.id} onClick={() => set(r.id)}>
                  {name(r)} · {r.task}
                </button>
              ))}
            </div>
          )}
          <p className="ch-notice">
            Lowering production lets current turns finish. Each body keeps its reserve in addition to local
            pledges. Refining takes priority, then booked rigs. I rotate through the other eligible bodies, then
            stagger both rigs if only one 500 W draw fits. A missing report holds that body for review.
          </p>
          <div className="ch-actions">
            <button onClick={() => open('energy')}>
              Power & production <ArrowUpRight size={14} />
            </button>
            <button onClick={() => open('strategy')}>
              Fleet policies <ArrowUpRight size={14} />
            </button>
            <button onClick={() => open('chronicle')}>
              Review outcomes <ArrowUpRight size={14} />
            </button>
          </div>
        </>
      )}
    </div>
  )
}
