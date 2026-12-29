import { useState, useEffect, type CSSProperties } from 'react'
import {
  Activity,
  Orbit,
  Zap,
  Flame,
  CalendarDays,
  SatelliteDish,
  TimerReset,
  ChevronRight,
  RefreshCw,
  Route,
  ArrowRight,
} from 'lucide-react'
import { useMind, bodyColor, place, num, Meter, Label } from './model'
import type { Player } from './network'
import { reserveFor, usePledges } from './collective'
import { condition, defaultRule, slotsFor, type Rule } from './energy'
import { directive, useDesigns } from './formation'
import { readVow } from './last-ore'
import {
  forecast,
  rig,
  powerMap,
  producerPath,
  suppliers,
  type Station,
  type Rig,
  type PowerMap,
} from './energy-path'
import './energy.css'

const w = (watts: number) => num(watts, 3) + ' W'
const signed = (watts: number) => (watts > 0 ? '+' : '') + w(watts)
const hours = (unix: number) =>
  new Date(unix).toLocaleString('en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  }) + ' UTC'
function ticker(s: number) {
  if (s <= 0) return 'Awaiting a new window'
  return Math.floor(s / 3600) + 'h ' + String(Math.floor(s / 60) % 60).padStart(2, '0') + 'm left'
}
const kinds: Rig[] = ['mine', 'refine']
const names = { mine: 'Extractor', refine: 'Refinery' }
const supplyName = (id: string) =>
  (({ '1': 'Body', '0': 'Guild', '3': 'Reactor', '4': 'Substation', '10': 'Provider' })[id.split('-')[0]] ||
    'Source') +
  ' ' +
  id

function DutyEditor({ p, owned, pledged, now }: { p: Player; owned: boolean; pledged: number; now: number }) {
  const m = useMind()
  const { duties, direct, open, state, assembly, campaign, tasks } = m
  const { types } = useDesigns(owned && !m.preview && !p.planetId)
  const [draft, change] = useState<Rule>({
    ...defaultRule,
    mode: rig(p, 'mine')?.built && rig(p, 'refine')?.built ? 'both' : rig(p, 'refine')?.built ? 'refine' : 'mine',
  })
  const plan = duties.plans[p.id]
  const active = !!plan?.enabled
  const policy = active ? plan : draft
  const explore =
    owned && !p.planetId
      ? directive(m, p.id, { kind: 'explore' }, types, undefined, { minimum: policy.reserve, preserve: true })
      : undefined
  const slots = slotsFor(p, policy)
  const reserve = policy.reserve + pledged
  const bound = slots.length === (policy.mode === 'both' ? 2 : 1)
  const fresh = state.bodyStatus[p.id] === 'live'
  const blocked =
    tasks[p.id]?.name ||
    (campaign.fleets[p.id]?.enabled ? 'Fleet patrol' : '') ||
    (assembly.frames.some((f) => f.owner.id === p.id) ? 'Assembly' : '')
  const expiry =
    p.deadline && p.windowSeconds ? 1000 * (p.deadline + (policy.windows - 1) * p.windowSeconds) : undefined
  return (
    <div className="energy-split">
      <div>
        <Label icon={Activity}>Work on {place(p)}</Label>
        <div className="flow-deposits">
          <span>
            Buried <b>{num(p.planetOre)}</b>
          </span>
          <ChevronRight />
          <span>
            Stored <b>{num(p.ore)}</b>
          </span>
          <ChevronRight />
          <span>
            Alpha <b>{num(p.alpha, 6)} g</b>
          </span>
        </div>
        {kinds.map((kind) => {
          const s = rig(p, kind),
            slot = p[kind],
            guard = condition(p, kind, reserve, now)
          const status = slot.solvedToday
            ? 'Credited'
            : s?.online
              ? 'Booked'
              : !s
                ? 'Absent'
                : s.built
                  ? 'At rest'
                  : 'Forming'
          return (
            <div className="energy-rig" key={kind}>
              <div className="row">
                <h3>{names[kind]}</h3>
                <span>
                  {slot.progress} / {slot.required}
                </span>
                <small>{status}</small>
              </div>
              <div className="duty-steps" aria-hidden>
                {Array.from({ length: Math.min(30, slot.required) }, (_, i) => (
                  <i
                    key={i}
                    className={i < slot.progress ? 'credited' : i === slot.progress && s?.online ? 'active' : ''}
                  />
                ))}
              </div>
              <p>
                {guard || blocked || (s?.online ? 'I can finish this step.' : 'I can book this rig for 500 W.')}
              </p>
              {owned && p.planetId && (
                <div className="row duty-actions">
                  {s?.built && !active && !guard && !blocked && (
                    <button
                      className="secondary"
                      disabled={!fresh}
                      onClick={() => duties.start(p.id, { ...draft, windows: 1, mode: kind })}
                    >
                      {s.online ? 'Finish step' : 'Activate & ' + kind}
                    </button>
                  )}
                  <button
                    className="text-link"
                    onClick={() => direct(p.id, s ? { unit: s } : { build: kind === 'mine' ? 14 : 15 })}
                  >
                    {s ? 'Inspect ' + s.id : 'Build ' + names[kind]} <ChevronRight size={14} />
                  </button>
                </div>
              )}
            </div>
          )
        })}
        {explore && (
          <>
            <p className="notice">{explore.detail}</p>
            <button
              className="secondary"
              disabled={explore.disabled}
              onClick={() => explore.issue('Exploring a world')}
            >
              Explore a world
            </button>
          </>
        )}
        {!owned && (
          <button className="text-link" onClick={() => open('identity')}>
            Awaken to direct work <ArrowRight size={14} />
          </button>
        )}
        {p.visitor && (
          <p className="energy-alert">
            A visitor blocks both submissions, even behind a shield. A booking still draws 500 W. I wait for a
            clear approach.
          </p>
        )}
      </div>
      <div className="duty-form">
        <Label icon={TimerReset}>Production duty</Label>
        <div className="energy-options">
          {(['mine', 'refine', 'both'] as const).map((mode) => (
            <button
              key={mode}
              disabled={active}
              aria-pressed={policy.mode === mode}
              onClick={() => change({ ...draft, mode })}
            >
              {mode === 'both' ? 'Both rigs' : names[mode]}
            </button>
          ))}
        </div>
        {policy.mode === 'both' && (
          <label>
            First in line
            <select
              value={policy.first}
              disabled={active}
              onChange={(e) => change({ ...draft, first: e.target.value as Rule['first'] })}
            >
              <option value="nearest">Nearest payout</option>
              <option value="mine">Extraction</option>
              <option value="refine">Refining</option>
            </select>
          </label>
        )}
        <div className="duty-limits">
          <label>
            Preserve watts
            <input
              type="number"
              value={policy.reserve}
              disabled={active}
              min={0}
              max={1000000000}
              onFocus={(e) => e.target.select()}
              onChange={(e) =>
                change({ ...draft, reserve: Math.max(0, Math.min(1000000000, Math.floor(+e.target.value))) })
              }
            />
          </label>
          <label>
            Windows
            <select
              disabled={active}
              value={policy.windows}
              onChange={(e) => change({ ...draft, windows: +e.target.value })}
            >
              {Array.from({ length: 14 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i === 0 ? 'This one' : i + 1 + ' windows'}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="energy-brief">
          {bound ? slots.map((s) => s.id).join(' + ') : 'Build the selected rigs first.'}{' '}
          {pledged > 0 ? 'Plus ' + w(pledged) + ' pledged. ' : ''}
          {expiry ? 'Ends ' + hours(active ? plan.until : expiry) + '.' : 'Window unavailable.'}
        </p>
        <p>
          I can activate and finish one step per selected rig per window. Each activation uses two cycles of
          charge and books 500 W. I keep the reserve, yield to patrols and pause for visitors.
        </p>
        {plan && (
          <p role="status" className="duty-report">
            {plan.reason} {plan.credits > 0 ? plan.credits + ' verified.' : ''}
          </p>
        )}
        <button
          className={active ? 'secondary' : 'primary'}
          disabled={!active && (!owned || !fresh || !bound || !expiry || expiry <= now)}
          onClick={() => (active ? duties.stop(p.id) : duties.start(p.id, draft))}
        >
          {active ? 'Stop duty' : 'Start duty'}
        </button>
        <p>
          Keep this tab open. Stop cancels unsent work and leaves bookings in place. Reloading ends the duty. A
          step already sent may still finish.
        </p>
      </div>
    </div>
  )
}

function Calendar({ p, keep }: { p: Player; keep: boolean }) {
  const [incident, simulate] = useState<'clear' | 'visitor' | 'miss'>('clear')
  const [index, choose] = useState(1)
  const possible = keep ? { ...p, planetOre: Math.max(0, p.planetOre - 1) } : p
  const base = producerPath(possible)
  const projected = producerPath(
    possible,
    incident === 'clear' ? -1 : index,
    incident === 'miss' ? 'mine' : 'both',
  )
  const payout = (path: typeof base) => path.findIndex((x) => x.earned > 0) + 1
  const date = (i: number) =>
    p.deadline && p.windowSeconds ? hours((p.deadline + i * p.windowSeconds) * 1000) : 'Window ' + (i + 1)
  const change = (x: string) =>
    x === 'paid' ? '◆' : x === 'miss' ? '×' : x === 'idle' ? '–' : x === 'kept' ? '✓' : x
  return (
    <section className="energy-calendar">
      <Label icon={CalendarDays}>Fourteen windows · rehearsal</Label>
      <div className="energy-options">
        {(['clear', 'visitor', 'miss'] as const).map((k) => (
          <button key={k} aria-pressed={incident === k} onClick={() => simulate(k)}>
            {k === 'clear' ? 'Clear run' : k === 'visitor' ? 'Visitor stays' : 'Miss extraction'}
          </button>
        ))}
      </div>
      <div className="energy-days">
        <span>Window</span>
        {projected.map((_, i) => (
          <button
            key={i}
            aria-label={'Window ' + (i + 1) + ' ends ' + date(i)}
            aria-pressed={i === index}
            title={date(i)}
            onClick={() => choose(i)}
          >
            {i + 1}
          </button>
        ))}
        {kinds.map((key) => (
          <div className="energy-band" key={key}>
            <span>{names[key]}</span>
            {projected.map((v, i) => (
              <button
                key={i}
                className={/^(paid|miss|idle|kept)$/.test(v.marks[key]) ? v.marks[key] : ''}
                title={date(i)}
                aria-label={names[key] + ' window ' + (i + 1) + ' · ' + v.marks[key]}
                aria-pressed={i === index}
                onClick={() => choose(i)}
              >
                {change(v.marks[key])}
              </button>
            ))}
          </div>
        ))}
      </div>
      <p className="energy-brief">
        Window {index + 1} · {date(index)} · {projected[index].ore} stored ore · +{projected[index].earned} g
        Alpha
      </p>
      <p>
        {incident === 'visitor'
          ? 'A visiting fleet holds both submissions until expiry. Bookings still draw power. '
          : incident === 'miss'
            ? 'A missed extraction breaks only its own streak. '
            : ''}
        {payout(base) !== payout(projected) && payout(base)
          ? 'A clear run first pays Alpha in window ' + payout(base) + '. '
          : ''}
        {payout(projected)
          ? 'First new Alpha in window ' + payout(projected) + '.'
          : 'No new Alpha within fourteen windows.'}{' '}
        Choose any column to move the incident.
      </p>
      <p>
        ◆ payout · ✓ earned already · × missed · – no input. Assumes both rigs, enough power and time, and no
        stolen ore. A miss resets the affected streak. A payout can feed the next rig in the same window.
      </p>
    </section>
  )
}

function Sources({ node, map, height }: { node: Station; map: PowerMap; height: number }) {
  const providers = map.providers.filter((x) => x.substationId === node.id)
  return (
    <div className="energy-sources">
      <div className="row">
        <b>Substation {node.id}</b>
        <span>{w(node.capacity)} in</span>
      </div>
      {node.feeds.map((f) => (
        <div className="energy-link" key={f.id}>
          <div className="row">
            <Route size={14} />
            <span>
              {supplyName(f.source)} · {f.type}
            </span>
            <b>{w(f.watts)}</b>
          </div>
          <Meter progress={f.watts / Math.max(1, node.capacity)} />
          {f.agreement && (
            <p>
              Provider {f.agreement.providerId} · agreement {f.agreement.id} ·{' '}
              {num(Math.max(0, f.agreement.endBlock - height))} cycles left
            </p>
          )}
        </div>
      ))}
      {!node.feeds.length && <p>No incoming allocation visible.</p>}
      {providers.map((x) => (
        <p key={x.id}>
          Provider {x.id} draws from here · {x.closing ? 'closing' : 'listed'}
        </p>
      ))}
      <p>
        {num(node.count)} links · {w(node.load)} allocated onward ·{' '}
        {node.cap ? w(node.cap) + ' limit per link' : 'uncapped'}
        {node.closing ? ' · closing' : ''}
      </p>
    </div>
  )
}

function BranchMap({ map, p, now, pledged }: { map: PowerMap; p: Player; now: number; pledged: number }) {
  const { station, upstream } = map
  const { bodies, state, open, identity, duties } = useMind()
  const [added, add] = useState(1)
  const [drop, lose] = useState('')
  const [reserve, protect] = useState(0)
  const sources = suppliers(station)
  const loss = sources.find((s) => s.id === drop)
  const projected = forecast(station, added, loss?.watts)
  const near = forecast(station, 0) === station.share
  const residents = (bodies.length ? bodies : [p]).filter((b) => b.substationId === station.id)
  const pledges = usePledges()
  const req = projected - reserve
  const usable = (b: Player, share: number) =>
    (b.personalCapacity ?? 0) +
    share -
    b.load -
    reserveFor(pledges, b.id) -
    (duties.plans[b.id]?.enabled ? duties.plans[b.id].reserve : 0)
  const critical = sources
    .map((source) => {
      const lower = forecast(station, 0, source.watts)
      const affected = residents.filter((b) => usable(b, station.share) >= 0 && usable(b, lower) < 0)
      return { source, affected }
    })
    .find((x) => x.affected.length)
  return (
    <div className="energy-split">
      <div>
        <div className="energy-branch row">
          <SatelliteDish size={28} />
          <div>
            <h3>{w(station.share)} per link</h3>
            <p>
              Observed {Math.max(0, Math.floor((now - map.at) / 1000))}s ago · {num(station.count)} connections
            </p>
          </div>
        </div>
        <Sources node={station} map={map} height={state.height} />
        {upstream.length > 0 && (
          <details>
            <summary>
              Trace {upstream.length} upstream {upstream.length === 1 ? 'station' : 'stations'}
            </summary>
            {upstream.map((node) => (
              <Sources key={node.id} node={node} map={map} height={state.height} />
            ))}
          </details>
        )}
        <p>
          Each station takes 90% of its input, subtracts outward allocations and divides the rest equally. A cap
          can narrow each share.
        </p>
        {(map.partial || !near) && (
          <p className="energy-alert">
            Partial path. Some sources or connections may have changed. The scenario uses known inputs only.
          </p>
        )}
      </div>
      <div className="duty-form">
        <div className="energy-brief">Forecast on this branch</div>
        {critical && (
          <p className="energy-alert">
            Losing {supplyName(critical.source.id)} alone puts {critical.affected.map(place).join(', ')} below
            demand or reserve.
          </p>
        )}
        <label>
          Extra connections <b>{added}</b>
          <input type="range" min={0} max={32} value={added} onChange={(e) => add(+e.target.value)} />
        </label>
        <label>
          Rehearse supply loss
          <select value={drop} onChange={(e) => lose(e.target.value)}>
            <option value="">Keep all sources</option>
            {sources.map((f, i) => (
              <option key={f.id} value={f.id}>
                {!i ? 'Largest visible · ' : ''}
                {f.id} · −{w(f.watts)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Reserve per new body · W
          <input
            type="number"
            value={reserve}
            min={0}
            max={1000000000}
            onFocus={(e) => e.target.select()}
            onChange={(e) => protect(Math.min(1000000000, Math.max(0, Math.floor(+e.target.value))))}
          />
        </label>
        <div className="energy-projection">
          <b>{w(projected)}</b> per link <span>{signed(projected - station.share)}</span>
        </div>
        <p>
          {req >= 1075
            ? 'A new body can run both rigs and a ship.'
            : req >= 575
              ? 'One rig at a time with a ship.'
              : req >= 75
                ? 'A ship fits. No production rig.'
                : req >= 25
                  ? 'Only a bare body fits.'
                  : 'Too little power for a new body and this reserve.'}
        </p>
        {residents.map((person) => {
          const margin = usable(person, projected)
          return (
            <div className="energy-resident row" key={person.id}>
              <span>{place(person)}</span>
              <b className={margin < 0 ? 'energy-alert' : ''}>{signed(margin)} free</b>
            </div>
          )
        })}
        <p>
          {pledged ? w(pledged) + ' pledged here. ' : ''}Includes personal generation, duty reserves and local
          pledges. Joining can use a different entry station. Unknown loads elsewhere stay outside this forecast.
        </p>
        {identity && (
          <button className="text-link" onClick={() => open('replicate')}>
            Compare guild supplies <ArrowRight size={14} />
          </button>
        )}
      </div>
    </div>
  )
}

function Power({ p, owned, pledged, now }: { p: Player; owned: boolean; pledged: number; now: number }) {
  const { direct } = useMind()
  const [map, setMap] = useState<PowerMap | null>()
  const [rev, again] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setMap(undefined)
    if (p.substationId)
      powerMap(p.substationId, controller.signal)
        .then((m) => {
          if (!controller.signal.aborted) setMap(m)
        })
        .catch(() => {
          if (!controller.signal.aborted) setMap(null)
        })
    return () => controller.abort()
  }, [p.substationId, rev])
  const units = p.structs.filter((x) => [20, 21, 22].includes(x.type))
  return (
    <>
      <div className="energy-head row">
        <Label icon={Zap}>Power paths</Label>
        {p.substationId && (
          <button className="text-link" disabled={map === undefined} onClick={() => again((v) => v + 1)}>
            <RefreshCw size={14} /> Trace again
          </button>
        )}
      </div>
      {!p.substationId ? (
        <p>{p.substationId === '' ? 'I have no substation.' : 'I need a current reading to trace my supply.'}</p>
      ) : map?.station.id === p.substationId ? (
        <BranchMap key={map.at} map={map} p={p} pledged={pledged} now={now} />
      ) : map === null ? (
        <p className="energy-alert">
          The power path is out of reach. With unchanged sources and more connections, each share may fall between
          0 and {w(p.supplyShare || 0)}. I cannot identify the fault.
        </p>
      ) : (
        <p role="status">Tracing the branch…</p>
      )}
      <Label icon={Flame}>Personal generation · {num(p.alpha, 6)} g Alpha</Label>
      <p>
        One gram makes 2 kW in a Field Generator drawing 500 W, 5 kW in a Continental Power Plant drawing 10 kW,
        or 10 kW in a World Engine drawing 100 kW. The draw continues while awake, even when empty. Only Burn
        spends Alpha, permanently. Losing the machine ends its supply.
      </p>
      {owned && p.planetId && (
        <div className="row duty-actions">
          {units.length ? (
            units.map((u) => (
              <button key={u.id} className="text-link" onClick={() => direct(p.id, { unit: u })}>
                {u.name} · {u.online ? 'Plan fuel' : 'Inspect'} <ArrowRight size={14} />
              </button>
            ))
          ) : (
            <button className="text-link" onClick={() => direct(p.id, { build: 20 })}>
              Plan a Field Generator <ArrowRight size={14} />
            </button>
          )}
        </div>
      )}
    </>
  )
}

export function Energy() {
  const { state, bodies, identities, preview, duties, refresh, open, scoped } = useMind()
  const [id, look] = useState(scoped ?? '')
  const [now, tick] = useState(Date.now)
  const pledges = usePledges()
  const all = bodies.length ? bodies : [state.player]
  const p = all.find((x) => x.id === id) || all[0]
  const owned = !preview && identities.some((i) => i.playerId === p.id)
  const keep = owned && readVow(p) != null
  const pledged = reserveFor(pledges, p.id)
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="energy-page" style={{ '--world': bodyColor(p.id) } as CSSProperties}>
      <div className="energy-head row">
        <h3>Power & production</h3>
        {duties.active > 0 && (
          <button className="secondary" onClick={duties.stopAll}>
            Stop duties · {duties.active}
          </button>
        )}
      </div>
      <div className="energy-places">
        {all.map((b) => {
          const free =
            b.capacity -
            b.load -
            reserveFor(pledges, b.id) -
            (duties.plans[b.id]?.enabled ? duties.plans[b.id].reserve : 0)
          return (
            <button
              key={b.id}
              aria-pressed={p.id === b.id}
              onClick={() => look(b.id)}
              style={{ '--world': bodyColor(b.id) } as CSSProperties}
            >
              <span>
                <Orbit size={15} /> {place(b)}
              </span>
              <b className={free < 0 ? 'energy-alert' : ''}>{signed(free)}</b>
              <small>{duties.plans[b.id]?.enabled ? duties.plans[b.id].phase : 'after pledges'}</small>
            </button>
          )
        })}
      </div>
      <div className="energy-instruments">
        <div>
          <small>Supply</small>
          <b>{w(p.capacity)}</b>
        </div>
        <div>
          <small>Demand</small>
          <b>{w(p.load)}</b>
        </div>
        <div>
          <small>Charge</small>
          <b>{num(p.charge)} cycles</b>
        </div>
        <div>
          <small>{p.deadline ? hours(p.deadline * 1000) : 'Deadline'}</small>
          <b>{p.deadline ? ticker(p.deadline - now / 1000) : 'Unknown'}</b>
        </div>
        <button aria-label="Refresh body" className="icon-button" onClick={() => refresh(p.id)}>
          <RefreshCw size={16} />
        </button>
      </div>
      <p>
        {owned ? '' : 'Observation only · '}
        {p.observedAt
          ? Math.max(0, Math.round((now - p.observedAt) / 1000)) + 's since reading'
          : 'Recorded signal'}{' '}
        · {p.name}
        {p.personalCapacity != null &&
          ' · ' + w(p.personalCapacity) + ' personal + ' + w(p.supplyShare || 0) + ' shared'}
        {pledged > 0 && ' · ' + w(pledged) + ' pledged'}
      </p>
      <DutyEditor key={'work.' + p.id} p={p} owned={owned} pledged={pledged} now={now} />
      {keep && (
        <button className="text-link" onClick={() => open('last-ore')}>
          One ore stays underground · Revisit my vow <ArrowRight size={14} />
        </button>
      )}
      <Calendar key={'calendar.' + p.id} p={p} keep={keep} />
      <Power key={'path.' + p.id} p={p} owned={owned} pledged={pledged} now={now} />
    </div>
  )
}
