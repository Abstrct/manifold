import { useEffect, useState, type CSSProperties } from 'react'
import { Crosshair, Shield, Radar, Layers, Orbit, Waves } from 'lucide-react'
import type { Player } from './network'
import { defaultRaidPolicy, raidHold, rankTargets, type RaidPolicy, type RaidTarget } from './strategy'
import { useMind, place, bodyColor, num, Label } from './model'
import { Sphere } from './sphere'
import { dutyFor, reserveFor, usePledges } from './collective'
import { canPatrol } from './campaign'
import { Debrief, Replies, Versions } from './replay'
import { delayBand, flagship } from './raid-log'
import './tactics.css'

// These positions never reach the order layer. Rehearsals reuse the same
// scoring function as a live sweep and keep their policy entirely local.
const exercise: RaidTarget[] = [
  ['Lumen', 6, 25, 0, false],
  ['Morrow', 94, 140, 2, true],
  ['Delta', 31, 60, 1, true],
  ['Pale', 180, 125, 1, false],
  ['Iris', 14, 40, 0, true],
].map(([name, ore, shield, cannons, away], i) => ({
  name: String(name),
  planetId: 'dream-' + i,
  ownerId: 'memory-' + i,
  ore: Number(ore),
  shield: Number(shield),
  cannons: Number(cannons),
  away: Boolean(away),
  guarded: i === 3,
  score: 0,
  risk: 0,
  reason: '',
}))
function FleetPlan({ p, exerciseOnly, now }: { p: Player; exerciseOnly: boolean; now: number }) {
  const { bodies, identities, memories, campaign: c, state, tasks, direct, open, assembly } = useMind()
  const id = p.id,
    f = c.fleets[id],
    active = f?.enabled
  const [dream, alter] = useState({ ...defaultRaidPolicy })
  const [inspect, select] = useState('')
  const policy = exerciseOnly ? dream : c.policy(id)
  const live = state.bodyStatus[id] === 'live' && !!p.observedAt && now - p.observedAt < 90_000
  const pledges = usePledges()
  const obligations = exerciseOnly
    ? undefined
    : { duty: dutyFor(pledges, id)?.role, watts: reserveFor(pledges, id) }
  const owner = identities.find((i) => i.playerId === id)
  const authorized = !!owner && canPatrol(owner)
  const hold =
    !exerciseOnly && !authorized ? 'I lack authority to direct this fleet.' : raidHold(p, policy, obligations)
  const hull = flagship(p)
  const busy = !!tasks[id] || assembly.frames.some((f) => f.owner.id === id)
  const windowRisk =
    !exerciseOnly &&
    p.deadline &&
    p.deadline * 1000 > now &&
    p.deadline * 1000 < (f?.expiresAt ?? now + (policy.patrolMinutes ?? 30) * 60_000)
  function adjust(patch: Partial<RaidPolicy>) {
    if (exerciseOnly) alter({ ...dream, ...patch })
    else c.configure(id, patch)
  }
  const samples = exerciseOnly ? exercise : (f?.targets ?? [])
  const targets = rankTargets(p, samples, {
    policy,
    bodies,
    identities,
    memories,
    obligations,
    now: exerciseOnly ? undefined : Date.now(),
    unavailable: exerciseOnly
      ? undefined
      : !live
        ? 'Home reading faded'
        : !authorized
          ? 'I lack authority to direct this fleet.'
          : busy
            ? 'Another task is in progress'
            : undefined,
    lessons: exerciseOnly ? [] : c.lessons,
    guarded: exerciseOnly ? [] : c.guarded,
    avoid: Object.entries(c.fleets).flatMap(([key, value]) =>
      key !== id && value.enabled && value.reserved ? [value.reserved] : [],
    ),
  })
  const current = targets.find((t) => t.planetId === inspect) || targets[0]
  const best = !exerciseOnly && (!authorized || !live || busy) ? undefined : targets.find((t) => !t.blocked)
  const scouting = f?.phase === 'scouting'
  const status = exerciseOnly ? 'Rehearsal' : f?.phase || 'At rest'
  return (
    <section className="plan" id={'raid-plan-' + id} style={{ '--bearing': bodyColor(id) } as CSSProperties}>
      <div className="approach">
        <div className="row fleet-title">
          <Sphere id={p.planetId || id} colour={bodyColor(id)} x={-60} y={40} small />
          <div>
            <h3>{place(p)}</h3>
            <small>{p.name}</small>
          </div>
          <em>{status}</em>
        </div>
        <div className="raid-facts">
          <div>
            Hull<b>{hull ? hull.hp + ' / ' + hull.maxHp : 'Unknown'}</b>
          </div>
          <div>
            Exposed<b>{num(p.ore)} ore</b>
          </div>
          <div>
            Free power<b>{num(p.capacity - p.load)} W</b>
          </div>
          <div>
            Charge<b>{Math.min(5, p.charge)} / 5</b>
          </div>
          <div>
            Refine
            <b>
              {p.refine.progress} / {p.refine.required}
            </b>
          </div>
          <div>
            Mine
            <b>
              {p.mine.progress} / {p.mine.required}
            </b>
          </div>
        </div>
        {!!windowRisk && (
          <p className="notice">
            This patrol could cross my next production deadline in {Math.ceil((p.deadline! * 1000 - now) / 60000)}{' '}
            min.
          </p>
        )}
        <label>
          Risk limit <strong>{policy.risk} / 100</strong>
          <input
            aria-label={place(p) + ' risk limit'}
            type="range"
            value={policy.risk}
            min="0"
            max="100"
            onChange={(e) => adjust({ risk: +e.target.value })}
          />
        </label>
        <label>
          Preserve hull <strong>Maximize ore</strong>
          <input
            aria-label={place(p) + ' yield preference'}
            type="range"
            value={policy.yieldBias}
            min={0}
            max={100}
            onChange={(e) => adjust({ yieldBias: +e.target.value })}
          />
        </label>
        <label className="row ore-floor">
          Minimum stored ore
          <input
            aria-label={place(p) + ' minimum ore'}
            type="number"
            min={1}
            max={1000000}
            value={policy.minOre}
            onFocus={(e) => e.target.select()}
            onChange={(e) => adjust({ minOre: Math.min(1000000, Math.max(1, Math.floor(+e.target.value))) })}
          />
        </label>
        <details className="limits">
          <summary>Home protection · {policy.patrolMinutes} min patrol</summary>
          <label>
            <input
              type="checkbox"
              checked={!!policy.protectRefinery}
              onChange={(e) => adjust({ protectRefinery: e.target.checked })}
            />{' '}
            Protect the last refinery step
          </label>
          <label>
            <input
              type="checkbox"
              checked={policy.maxHomeOre != null}
              onChange={(e) => adjust({ maxHomeOre: e.target.checked ? 0 : null })}
            />{' '}
            Limit ore exposed at home
          </label>
          {policy.maxHomeOre != null && (
            <label className="row ore-floor">
              Maximum exposed ore
              <input
                type="number"
                min={0}
                max={1000000}
                value={policy.maxHomeOre}
                onChange={(e) => adjust({ maxHomeOre: Math.min(1e6, Math.max(0, Math.floor(+e.target.value))) })}
              />
            </label>
          )}
          <label className="row ore-floor">
            Power to keep · W
            <input
              type="number"
              min={0}
              max={1000000000}
              value={policy.reserveWatts}
              onChange={(e) => adjust({ reserveWatts: Math.min(1e9, Math.max(0, Math.floor(+e.target.value))) })}
            />
          </label>
          <label className="row ore-floor">
            Patrol minutes
            <input
              type="number"
              min={1}
              max={180}
              value={policy.patrolMinutes}
              onChange={(e) => adjust({ patrolMinutes: Math.min(180, Math.max(1, Math.floor(+e.target.value))) })}
            />
          </label>
          <p className="notice">
            I hold or turn back for my reserve, exposed stores, a home visitor or a pledged watch. Pledged power
            adds to the reserve.
          </p>
        </details>
        {!exerciseOnly && <Versions id={id} />}
        {!exerciseOnly && active && f.expiresAt && (
          <p className="notice">
            {Math.max(0, Math.ceil((f.expiresAt - now) / 60000))} min left · Editing an instruction ends my
            patrol.
          </p>
        )}
        {(obligations?.duty || !!obligations?.watts) && (
          <button className="text-link" onClick={() => open('collective')}>
            Pledged · {obligations.duty || num(obligations.watts) + ' W'}
          </button>
        )}
        {!exerciseOnly && (
          <div className="row fleet-actions">
            <button
              className="secondary"
              disabled={!live || scouting || active}
              onClick={() => {
                select('')
                c.scout(id)
              }}
            >
              Scan
            </button>
            {active ? (
              <button className="primary" onClick={() => c.stop(id)}>
                Stop raids
              </button>
            ) : (
              <button
                className="primary"
                disabled={!live || !!hold || scouting || busy}
                onClick={() => c.start(id)}
              >
                Begin raids
              </button>
            )}
            {p.fleetStatus === 'away' && !active && (
              <button className="secondary" onClick={() => direct(id, 'route')}>
                Recall options
              </button>
            )}
          </div>
        )}
      </div>
      <div className="decisions">
        <div className="verdict row">
          <Crosshair size={18} />
          {!exerciseOnly && active && f.target
            ? 'I am approaching ' + f.target.name + '.'
            : best
              ? 'I favor ' + best.name + '.'
              : scouting
                ? 'I am searching for openings.'
                : targets.length
                  ? 'I will hold position.'
                  : 'No opening selected.'}
        </div>
        <div className="sweep-age">
          {exerciseOnly ? 'Imagined' : live ? 'Live body' : 'Body reading faded'}
          {!exerciseOnly &&
            current?.observedAt &&
            ' · ' +
              (now - current.observedAt > 90_000
                ? 'World reading faded'
                : 'World seen ' + Math.max(0, Math.floor((now - current.observedAt) / 1000)) + ' s ago')}
          {!exerciseOnly &&
            p.fleetStatus === 'away' &&
            f?.since &&
            ' · ' + num(Math.max(0, state.height - f.since)) + ' cycles since order'}
        </div>
        {!exerciseOnly && (f?.reason || hold || !live || busy) && (
          <p className="notice">
            {!live
              ? 'I need a clear signal.'
              : active || scouting
                ? f.reason
                : hold ||
                  tasks[id]?.name ||
                  (busy ? 'A frame is forming.' : '') ||
                  (f?.phase === 'stopped' || !targets.length ? f?.reason : '')}
          </p>
        )}
        {targets.length ? (
          <>
            <div className="decision-grid" role="group" aria-label={'Targets from ' + place(p)}>
              <div className="choice heading">
                <span>World</span>
                <span>Ore</span>
                <span>Risk</span>
                <span>Score</span>
              </div>
              {targets.map((t) => (
                <button
                  className={'choice' + (t.blocked ? ' blocked' : '')}
                  key={t.planetId}
                  aria-pressed={current === t}
                  onClick={() => select(t.planetId)}
                >
                  <span>
                    {t.blocked ? <Shield size={13} /> : <Orbit size={13} />}
                    {t.name}
                  </span>
                  <span>{num(t.ore)}</span>
                  <span>{t.risk}</span>
                  <span>{t.blocked ? 'Hold' : t.score}</span>
                </button>
              ))}
            </div>
            {current && (
              <>
                <p className="explain">
                  <b>{current.blocked || current.name}</b> · {current.reason}
                  {!current.guarded && current.shield >= 25 && ' · New opening near ' + delayBand(current.shield)}
                </p>
                <Replies p={p} t={current} />
              </>
            )}
          </>
        ) : (
          <div className="listening">
            <Radar size={42} strokeWidth={1} />
            <span>
              {scouting
                ? 'Reading rival fleets and surface defenses…'
                : 'Scan to weigh rival worlds without departing.'}
            </span>
          </div>
        )}
        <details className="counterlines">
          <summary>Hold, reinforce or withdraw</summary>
          <div>
            <b>Hold</b>
            <span>
              Keep my ship on station to guard {num(p.ore)} ore. A visiting fleet can still interrupt production.
            </span>
          </div>
          <div>
            <b>Reinforce</b>
            <span>
              Prepare hulls or assign a defender at home. Clear a friendly visit first. It can block a final
              production step.
            </span>
          </div>
          <div>
            <b>Withdraw</b>
            <span>Recall requires power and an active Command Ship. Moving spends no charge.</span>
          </div>
          <div>
            <b>Wait</b>
            <span>
              Leave instructions untouched. A patrol occupies this body and can postpone production. The yield
              forgone is unknown.
            </span>
          </div>
          {!exerciseOnly && (
            <section className="row fleet-actions">
              {(active || scouting) && (
                <button className="secondary" onClick={() => c.stop(id)}>
                  End instructions
                </button>
              )}
              <button
                className="secondary"
                disabled={!live || active || busy || !owner}
                onClick={() => direct(id, 'build')}
              >
                Reinforce
              </button>
              {hull?.online && (
                <button
                  className="secondary"
                  disabled={!live || active || busy || !owner}
                  onClick={() => direct(id, { unit: hull })}
                >
                  Defenses
                </button>
              )}
              <button className="secondary" onClick={() => open('collective')}>
                Coordinate relief
              </button>
            </section>
          )}
        </details>
      </div>
    </section>
  )
}

export function Tactics() {
  const { campaign: c, bodies, identity, state, open } = useMind()
  const [practice, rehearse] = useState(!identity)
  const [debrief, show] = useState(false)
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    const clock = setInterval(() => tick(Date.now()), 2000)
    return () => clearInterval(clock)
  }, [])
  const all = identity || bodies.length ? bodies : [state.player]
  const enabled = Object.entries(c.fleets).filter(([, f]) => f.enabled)
  return (
    <div className="strategy">
      <div className="eyebrow">
        <Waves size={17} />
        {debrief ? 'Debrief' : practice ? 'Rehearsal' : 'Standing orders'}
      </div>
      <div className="row tactics-title">
        <h2>Raid strategy</h2>
        <button className="secondary" onClick={() => show(!debrief)}>
          {debrief ? 'Fleet plans' : 'Replay decisions'}
        </button>
        {identity && !debrief && (
          <button className="secondary" onClick={() => rehearse(!practice)}>
            {practice ? 'Return to fleets' : 'Rehearse'}
          </button>
        )}
        {!!enabled.length && (
          <button className="secondary" onClick={c.stopAll}>
            Stop all · {enabled.length}
          </button>
        )}
      </div>
      {!debrief && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 16 }}>
          {identity && !practice && (
            <button className="text-link" aria-pressed={c.catching} onClick={() => c.catchNext(!c.catching)}>
              {c.catching ? 'Release the next departure' : 'Catch next departure'}
            </button>
          )}
          <button className="text-link" onClick={() => open('instinct')}>
            {c.caught ? 'Learn from ' + c.caught.home : 'Teach instinct'}
          </button>
        </div>
      )}
      {debrief ? (
        <Debrief samples={exercise} />
      ) : (
        <>
          <p className="quiet">
            {practice
              ? 'These worlds are imagined. Adjust the limits to see which opening each fleet prefers. Rehearsal leaves live orders unchanged.'
              : 'Begin raids lets a fleet seek openings, depart, seize ore and repeat. Leaving home exposes my stores. Editing, stopping or reaching the time limit ends future orders. A fleet still away needs a recall.'}
          </p>
          {all.length > 1 && (
            <div className="raid-spread" aria-label="Fleet positions">
              {all.map((p) => {
                const fleet = c.fleets[p.id]
                const reserved = fleet?.targets.find((t) => t.planetId === fleet.reserved)
                const route =
                  !practice && reserved ? '→ ' + reserved.name : p.fleetStatus === 'onStation' ? 'Home' : 'Away'
                return (
                  <button
                    key={p.id}
                    style={{ '--bearing': bodyColor(p.id) } as CSSProperties}
                    onClick={() =>
                      document.getElementById('raid-plan-' + p.id)?.scrollIntoView({ block: 'start' })
                    }
                  >
                    <b>{place(p)}</b>
                    <span>
                      {route} · {num(p.ore)} ore
                    </span>
                    <meter aria-label={place(p) + ' charge'} min={0} max={5} value={Math.min(p.charge, 5)} />
                  </button>
                )
              })}
            </div>
          )}
          {all.map((p) => (
            <FleetPlan key={p.id} p={p} exerciseOnly={practice} now={now} />
          ))}
          <Label icon={Layers}>What I remember · {c.lessons.length}</Label>
          {c.lessons.slice(0, 6).map((l) => (
            <p key={l.height + l.playerId} className="lesson">
              {bodies.find((p) => p.id === l.playerId)?.name} → {l.target.name} · {l.outcome} · {num(l.ore)} ore ·
              Cycle {num(l.height)}
            </p>
          ))}
          <p className="notice">
            I avoid allies, my own bodies, my fleet’s guild and guarded openings. I weigh exposed stores, hull
            damage, power and defenses. Risk is an estimate on a scale of 100. Past losses and poor yields make
            similar raids less attractive.
          </p>
          {!practice && (
            <p className="notice">
              Each scan samples rival worlds. I recheck a target before leaving. Keep this window open. Reloading
              ends patrols.
            </p>
          )}
        </>
      )}
    </div>
  )
}
