import { useState } from 'react'
import { Layers } from 'lucide-react'
import { Label, useMind, place, num } from './model'
import type { Player } from './network'
import { rankTargets, defaultRaidPolicy, type RaidPolicy, type RaidTarget } from './strategy'
import { appraisal, branches, capture, delayBand, replay, review, stances, type Forecast } from './raid-log'

const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
const rule = (p: RaidPolicy) =>
  'Risk ' +
  p.risk +
  ' · yield ' +
  p.yieldBias +
  ' · minimum ' +
  p.minOre +
  ' ore · expose ' +
  (p.maxHomeOre ?? 'any') +
  ' · ' +
  (p.reserveWatts ?? 0) +
  ' W · ' +
  (p.patrolMinutes ?? 30) +
  ' min' +
  (p.protectRefinery ? ' · guard refinery' : '')

export function Replies({ p, t }: { p: Player; t: RaidTarget }) {
  return (
    <details className="counterlines">
      <summary>Rehearse six replies · {t.name}</summary>
      <p>
        New opening near {delayBand(t.shield)} if unguarded. My return time is unknown. These are possible
        futures.
      </p>
      {branches(p, t).map(([event, effect, exit]) => (
        <div key={event}>
          <b>{event}</b>
          <span>
            {effect} <em>{exit}</em>
          </span>
        </div>
      ))}
    </details>
  )
}

export function Versions({ id }: { id: string }) {
  const { campaign: c } = useMind()
  const versions = c.versions.filter((v) => v.playerId === id)
  if (!versions.length) return null
  return (
    <details className="counterlines">
      <summary>Earlier instructions · {versions.length}</summary>
      {versions.map((v) => (
        <div key={v.id}>
          <span>
            {when(v.time)}
            <br />
            {rule(v.policy)}
          </span>
          {JSON.stringify(c.policy(id)) === JSON.stringify(v.policy) ? (
            <b>Current</b>
          ) : (
            <button className="secondary" onClick={() => c.configure(id, v.policy)}>
              Restore rule
            </button>
          )}
        </div>
      ))}
      <p>Restoring a rule ends this patrol. Only a new order will send the fleet.</p>
    </details>
  )
}

// A sealed exercise. The result enters the illustrated return report only.
// There are no order or account callbacks in this replay.
export function story(template: Player, options: RaidTarget[]) {
  const frame = (name: string, n: number) => {
    const fleetId = '9-' + n,
      planetId = '2-' + n
    const rig = { online: true, solvedToday: false, progress: n === 1 ? 5 : 0, required: 6 }
    const p: Player = {
      ...template,
      id: '1-' + n,
      name,
      planetName: name,
      planetId,
      fleetId,
      fleetLocation: planetId,
      fleetStatus: 'onStation',
      guildId: '',
      visitor: '',
      height: 100,
      ore: n === 1 ? 6 : 0,
      load: 200,
      capacity: 600,
      charge: 5,
      refine: rig,
      mine: { ...rig, progress: 0 },
      structs: [
        {
          id: '5-' + n,
          name: 'Command Ship',
          type: 1,
          locationId: fleetId,
          hp: 6,
          maxHp: 6,
          built: true,
          online: true,
          ambit: 'space',
          slot: 0,
          draw: 0,
        },
      ],
    }
    const v = { id: 'practice-' + n, playerId: p.id, policy: { ...defaultRaidPolicy, yieldBias: 70 }, time: 0 }
    const ctx = { policy: v.policy, avoid: [], identities: [], bodies: [], memories: [], lessons: [] }
    const ranked = rankTargets(
      p,
      options.filter((t) => ['Delta', 'Pale'].includes(t.name)),
      ctx,
    )
    const pick = ranked.find((t) => !t.blocked)
    const initial = capture(
      p,
      ranked,
      v,
      100,
      pick ? 'departed' : 'hold',
      pick?.reason || ranked.find((t) => !t.guarded)?.blocked || 'Hold',
      undefined,
      pick?.planetId,
      0,
    )
    if (!pick) return initial
    const lesson = { target: pick, outcome: 'won' as const, height: 184, ore: 4 }
    const nextRisk = rankTargets(p, [pick], { ...ctx, lessons: [lesson] })[0].risk
    return review(
      { ...initial, departureHeight: 101 },
      { ...p, height: 184 },
      { outcome: 'won', height: 184, ore: 4, nextRisk },
    )
  }
  const a = frame('Vesper', 1),
    b = frame('Caelum', 2)
  const optionsOnly = {
    ...b,
    id: 'three',
    options: rankTargets(b.actor, options, {
      policy: b.policy,
      bodies: [],
      identities: [],
      avoid: [],
      lessons: [],
      memories: [],
    }),
    destination: undefined,
    report: undefined,
    disposition: 'scan' as const,
  }
  return [b, a, optionsOnly]
}

export function Debrief({ samples }: { samples: RaidTarget[] }) {
  const { campaign: c, state, identities } = useMind()
  const live = c.records.filter((r) => identities.some((i) => i.playerId === r.actor.id))
  const examples = story(state.player, samples)
  const [id, choose] = useState('')
  const f = [...live, ...examples].find((r) => r.id === id) ?? live[0] ?? examples[0]
  const demo = examples.includes(f)
  return (
    <section className="raid-review">
      <label>
        Return to an earlier decision
        <select value={f.id} onChange={(e) => choose(e.target.value)}>
          {live.map((r) => (
            <option key={r.id} value={r.id}>
              {place(r.actor)} · {r.report?.outcome || r.disposition} · {when(r.time)}
            </option>
          ))}
          <option value={examples[0].id}>Rehearsal · Caelum returned with 4</option>
          <option value={examples[1].id}>Rehearsal · Vesper held at home</option>
          <option value={examples[2].id}>Rehearsal · five rival worlds</option>
        </select>
      </label>
      <p className="notice">
        {demo ? 'Imagined encounter. ' : ''}No instructions leave this replay. Every strategy sees only what was
        visible at departure.
      </p>
      <Comparison key={f.id} f={f} demo={demo} />
    </section>
  )
}

function Comparison({ f, demo }: { f: Forecast; demo: boolean }) {
  const { campaign: c } = useMind()
  const [version, set] = useState('')
  const [change, edit] = useState<Partial<RaidPolicy>>({})
  const past = demo
    ? []
    : c.versions.filter((v) => v.playerId === f.actor.id && v.time <= f.time && v.id !== f.version)
  const base = past.find((v) => v.id === version)?.policy ?? f.policy
  const trial = { ...base, ...change }
  const target = f.options.find((t) => t.planetId === f.destination)
  const r = f.report
  const [inspected, inspect] = useState('')
  const options = replay(f, trial)
  const current = options.find((t) => t.planetId === inspected) ?? options[0]
  const variants = [
    ['Recorded', f.policy],
    ...Object.entries(stances).map(([name, patch]) => [name, { ...f.policy, ...patch }]),
    ['My revision', trial],
  ] as [string, RaidPolicy][]
  return (
    <>
      <h3>
        {place(f.actor)} · {target?.name ?? (f.disposition === 'hold' ? 'Held at home' : 'Surveyed')}
      </h3>
      <p className="lesson">{rule(f.policy)}</p>
      <div className="raid-facts">
        <div>
          Ore in sight<b>{target ? num(target.ore) : '—'}</b>
        </div>
        <div>
          Seized<b>{r ? num(r.ore) : '—'}</b>
        </div>
        <div>
          Exposed<b>{num(f.actor.ore)}</b>
        </div>
        <div>
          Home loss<b>{r?.homeLoss != null ? '≥ ' + num(r.homeLoss) : 'Unknown'}</b>
        </div>
        <div>
          Hull lost<b>{r?.hullLost != null ? num(r.hullLost) + ' HP' : 'Unknown'}</b>
        </div>
        <div>
          Time away<b>{r?.cycles != null ? num(r.cycles) + ' cycles' : 'Unknown'}</b>
        </div>
      </div>
      <p>{appraisal(f)}</p>
      {target && r?.nextRisk != null && (
        <p className="notice">
          Risk at the same opening moved from {target.risk} to {r.nextRisk} after this report. My limits stayed
          fixed. Work forgone is unknown.
        </p>
      )}
      <Label icon={Layers}>Run the same opening again</Label>
      {past.length > 0 && (
        <label>
          Earlier rule
          <select
            value={version}
            onChange={(e) => {
              set(e.target.value)
              edit({})
            }}
          >
            <option value="">Recorded instructions</option>
            {past.map((v) => (
              <option key={v.id} value={v.id}>
                {when(v.time)} · {rule(v.policy)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="raid-variations">
        <label>
          Trial risk · {trial.risk}
          <input
            type="range"
            min={0}
            max={100}
            value={trial.risk}
            onChange={(e) => edit({ ...change, risk: +e.target.value })}
          />
        </label>
        <label>
          Trial yield · {trial.yieldBias}
          <input
            type="range"
            min={0}
            max={100}
            value={trial.yieldBias}
            onChange={(e) => edit({ ...change, yieldBias: +e.target.value })}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={!!trial.protectRefinery}
            onChange={(e) => edit({ ...change, protectRefinery: e.target.checked })}
          />{' '}
          Protect final refinement
        </label>
      </div>
      <div className="raid-matrix">
        {variants.map(([name, policy]) => {
          const rows = replay(f, policy)
          const pick = rows.find((t) => !t.blocked)
          return (
            <div key={name}>
              <b>{name}</b>
              <span>
                Risk {policy.risk} · yield {policy.yieldBias}
                {policy.maxHomeOre != null ? ' · expose ≤ ' + policy.maxHomeOre : ''}
              </span>
              <strong>{pick?.name || 'Hold'}</strong>
              <small>
                {pick
                  ? 'Risk ' + pick.risk + ' · ' + pick.ore + ' in sight'
                  : rows.find((t) => !t.constraint)?.blocked || rows[0]?.blocked || f.reason}
              </small>
            </div>
          )
        })}
      </div>
      {!!options.length && (
        <>
          <p className="notice">
            Inspect any alternative under my revision. A different move has no observed outcome.
          </p>
          <div className="raid-alternatives">
            {options.map((t) => (
              <button key={t.planetId} aria-pressed={t === current} onClick={() => inspect(t.planetId)}>
                {t.name} · {t.blocked || 'score ' + t.score}
              </button>
            ))}
          </div>
          <p className="lesson">{current.reason}</p>
          <Replies p={f.actor} t={current} />
        </>
      )}
    </>
  )
}
