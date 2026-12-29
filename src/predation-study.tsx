import { useState } from 'react'
import { ArrowRight, ArrowUpRight, ChevronRight, Shield } from 'lucide-react'
import type { Being } from './being'
import { num } from './model'
import type { RaidPolicy, RaidTarget } from './strategy'
import type { Forecast } from './raid-log'
import HoldStudy from './predation-study-memory'
import GuardedStudy, { type SharedReturn } from './predation-study-guarded'
import type { Row } from './predation-field'
import { changes, choice, compare, history, stricter, teach, type Journey } from './predation-history'

const at = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
function instruction(p: RaidPolicy) {
  return (
    'Risk ≤ ' +
    p.risk +
    ' · ' +
    num(p.minOre) +
    ' ore minimum · ' +
    (p.maxHomeOre == null ? 'no home cap' : num(p.maxHomeOre) + ' at home') +
    ' · yield ' +
    p.yieldBias
  )
}
function lesson(base: RaidPolicy, rule: RaidPolicy) {
  if (base.risk !== rule.risk) return 'Lower my risk from ' + base.risk + ' to ' + rule.risk
  if (base.minOre !== rule.minOre)
    return 'Raise my ore floor from ' + num(base.minOre) + ' to ' + num(rule.minOre)
  return 'Stay home above ' + num(rule.maxHomeOre!) + ' stored ore'
}
const outcome = (t: Journey) =>
  t.result.outcome === 'won'
    ? num(t.result.ore) + ' ore seized'
    : t.result.outcome === 'lost'
      ? 'Command Ship lost'
      : 'Withdrew'

function Return({ trip, trial }: { trip: Journey; trial: RaidPolicy }) {
  const { result: r, f, destination: t } = trip
  const next = choice(f, trial)
  const sample = (value: number | undefined) => (value == null ? 'Unknown' : num(value))
  return (
    <section className="pr-retold">
      <span className="be-brow">Observed return · {at(f.time)}</span>
      <h3>
        {t.name} · {outcome(trip)}
      </h3>
      <p className="be-small">
        {num(t.ore)} ore visible before departure · {num(t.shield)} shield · {t.risk} risk
      </p>
      <div className="pr-facts">
        <div>
          <small>Ore seized</small>
          <b>{sample(r.ore)}</b>
        </div>
        <div>
          <small>Lost at home</small>
          <b>{r.homeLoss == null ? 'Unknown' : '≥ ' + sample(r.homeLoss)}</b>
        </div>
        <div>
          <small>Hull damage</small>
          <b>{sample(r.hullLost)}</b>
        </div>
        <div>
          <small>Cycles away</small>
          <b>{sample(r.cycles)}</b>
        </div>
      </div>
      <p className="be-small">The rule I carried</p>
      <b>{instruction(f.policy)}</b>
      <p className="be-small">If I replay this reading</p>
      <b>
        {next?.planetId === t.planetId
          ? 'I choose the same world.'
          : next
            ? 'I would consider ' + next.name + '.'
            : 'I would hold or need a clearer reading.'}
      </b>
      <small>Only the original journey has a measured outcome. Lost production remains unknown.</small>
    </section>
  )
}
export function Study({
  b,
  row,
  watching,
  closed,
  remembered,
  guarded,
}: {
  b: Being
  row: Row
  watching: boolean
  closed: Forecast[]
  remembered?: RaidTarget
  guarded?: SharedReturn
}) {
  const { m } = b,
    c = m.campaign
  const [selected, pick] = useState(''),
    [prior, choose] = useState(''),
    [note, say] = useState('')
  const base = row.rule
  const scope = history(c.records, row.id)
  const missing =
    b.linked && row.source === 'mine'
      ? c.records.filter((r) => r.actor.id === row.id && r.disposition === 'unknown')
      : []
  const { trips } = scope
  const proposal = teach(trips, base)
  const versions = c.versions.filter((v) => v.playerId === row.id && v.policy)
  const trial = versions.find((v) => v.id === prior)?.policy ?? proposal?.rule ?? base
  const trip = trips.find((t) => t.f.id === selected) ?? trips.at(-1)
  const can =
    proposal?.adopt &&
    row.source === 'mine' &&
    !watching &&
    !row.busy &&
    !m.conductor.active &&
    !!row.body &&
    !!b.linked &&
    m.own &&
    !m.preview &&
    !!m.identities.find((i) => i.playerId === row.id)
  function apply() {
    if (!can || !proposal || !row.body || document.hidden) return
    const latest = c.policy(row.id)
    const last = m.state.bodies[row.id]
    const elapsed = Date.now() - Date.parse(m.state.time)
    if (
      !stricter(latest, proposal.rule) ||
      JSON.stringify(base) !== JSON.stringify(latest) ||
      !last ||
      last.id !== row.id ||
      last.fleetId !== row.body.fleetId ||
      !last.observedAt ||
      last.observedAt > Date.now() ||
      Date.now() - last.observedAt >= 90000 ||
      !(elapsed >= -5000 && elapsed < 20000) ||
      m.state.bodyStatus[row.id] !== 'live' ||
      c.fleets[row.id]?.enabled ||
      c.fleets[row.id]?.phase === 'scouting'
    )
      return say('The hand or its rule changed. I need a fresh reading.')
    c.configure(row.id, changes(latest, proposal.rule))
    say('Tightened for ' + row.name + '. The fleet stays still.')
    choose('')
  }
  const compareTo = compare(trips, base, trial)
  const holds = !!closed.length && <HoldStudy b={b} closed={closed} remembered={remembered} />
  const shared = guarded && <GuardedStudy b={b} row={row} {...guarded} />
  const pending = scope.open > 0 || scope.missing > 0
  return (
    <div className="pr-lessons">
      {!pending && shared}
      {!pending && holds}
      {shared && <div className="be-brow ph-ordinary">Open routes · This hand</div>}
      <div className="pr-total">
        <div>
          <b>{scope.trips.length}</b>
          <small>Confirmed returns</small>
        </div>
        <div>
          <b>{scope.wins}</b>
          <small>Wins</small>
        </div>
        <div>
          <b>{scope.losses}</b>
          <small>Losses</small>
        </div>
        <div>
          <b>{num(scope.taken)}</b>
          <small>Ore seized</small>
        </div>
        <div>
          <b>{scope.missing}</b>
          <small>Unresolved</small>
        </div>
        <div>
          <b>{scope.open}</b>
          <small>In flight</small>
        </div>
      </div>
      {missing.map((r) => (
        <div className="be-actions" key={r.id}>
          <span className="be-small">
            {at(r.time)} · {r.options.find((o) => o.planetId === r.destination)?.name || 'A lost reading'}
          </span>
          {r.departureHeight ? (
            <button
              type="button"
              className="be-button"
              disabled={!!row.busy || watching || c.checkingReturn(r.id)}
              onClick={async () => {
                const found = await c.listenReturn(r.id)
                m.notify(
                  found ? 'I remember how this ended.' : 'Still waiting for a matching return. I sent no orders.',
                )
              }}
            >
              {c.checkingReturn(r.id) ? 'Listening…' : 'Listen for a return'}
            </button>
          ) : (
            <span className="be-small">I lost the departure. I cannot tell how it ended.</span>
          )}
        </div>
      ))}
      {pending && shared}
      {pending && holds}
      <div className="pr-study">
        <section>
          <span className="be-brow">What can I change?</span>
          <h3>{proposal ? lesson(base, proposal.rule) : 'I keep my limits.'}</h3>
          <p className="be-small">
            {proposal
              ? 'On ' +
                proposal.trial.eligible +
                ' earlier journeys, the tighter rule changes ' +
                proposal.trial.harm +
                (proposal.trial.harm === 1 ? ' departure' : ' departures') +
                ' with a measured loss. I test it on later returns I set aside.'
              : trips.length < 3
                ? 'I need at least three verifiable returns for this hand. A sighting, a hold or a break in contact cannot teach me a victory.'
                : 'The earlier journeys give me no tighter rule that changes a known loss while keeping the productive routes I could compare.'}
          </p>
          {proposal && (
            <>
              <div className="pr-facts">
                <div>
                  <small>Later comparisons</small>
                  <b>{proposal.test.eligible}</b>
                </div>
                <div>
                  <small>Costly routes changed</small>
                  <b>{proposal.test.harm}</b>
                </div>
                <div>
                  <small>Productive routes changed</small>
                  <b>{proposal.test.useful}</b>
                </div>
                <div>
                  <small>Unmatched</small>
                  <b>{proposal.test.skipped}</b>
                </div>
              </div>
              <p className="be-small">
                {!proposal.adopt
                  ? 'The later journeys do not support this change. I keep it here for study.'
                  : 'This would have changed another costly departure. A different outcome is unknowable.'}
              </p>
              {proposal.adopt && (
                <button className="be-button be-bright" disabled={!can} onClick={apply}>
                  <Shield size={15} />
                  Tighten for {row.name}
                </button>
              )}
              {proposal.adopt && !can && (
                <small>End active work and wait for a fresh reading before teaching this fleet.</small>
              )}
            </>
          )}
          <p className="pr-live" role="status">
            {note}
          </p>
          <span className="be-brow">My standing rule</span>
          <b>{instruction(base)}</b>
          <small>
            {scope.scans} {scope.scans === 1 ? 'saved sweep' : 'saved sweeps'} · {versions.length}{' '}
            {versions.length === 1 ? 'saved rule' : 'saved rules'}
          </small>
          <button className="be-link" onClick={() => m.open('strategy')}>
            Fleet instructions <ArrowUpRight size={15} />
          </button>
        </section>
        <section>
          <span className="be-brow">Historical replay</span>
          <label>
            Compare against this rule
            <select value={prior} onChange={(e) => choose(e.target.value)}>
              <option value="">{proposal ? 'The proposed change' : 'My standing rule'}</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {at(v.time)} · {instruction(v.policy)}
                </option>
              ))}
            </select>
          </label>
          <p className="be-small">
            {compareTo.unchanged} unchanged · {compareTo.changed} changed · {compareTo.skipped} without a matching
            departure
          </p>
          {trip ? (
            <>
              <div className="pr-reports">
                {[...trips].reverse().map((t) => (
                  <button key={t.f.id} onClick={() => pick(t.f.id)} aria-pressed={trip.f.id === t.f.id}>
                    <span>
                      {t.destination.name}
                      <small>{at(t.f.time)}</small>
                    </span>
                    {outcome(t)}
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
              <Return trip={trip} trial={trial} />
            </>
          ) : (
            <>
              <h3>{shared ? 'No open-route return here yet.' : 'No measured return here yet.'}</h3>
              <p className="be-small">
                I can still work on a missing fact. That rehearsal stays separate from these journeys.
              </p>
              <button className="be-button" onClick={() => m.open('hunt')}>
                Rehearse a search <ArrowRight size={15} />
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
