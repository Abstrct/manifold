import { useMemo, useState } from 'react'
import { Crosshair, ScanLine, Square } from 'lucide-react'
import type { Being } from './being'
import type { Row } from './predation-field'
import { num } from './model'
import { explain, fits, limits, options, lesson, recall, type Terms, type Option } from './ambush'
import type { useAmbush } from './ambush-watch'
import './ambush.css'

type Control = ReturnType<typeof useAmbush>
// The corner is the intersection of both limits. A cross inside that
// corner is still protected by a separate hold, explained beside the plot.
function Window({ choices, terms, ceiling }: { choices: Option[]; terms: Terms; ceiling: number }) {
  const peak = Math.max(1, ceiling, ...choices.map((o) => o.target.risk))
  const richest = Math.max(1, terms.minOre, ...choices.map((o) => o.target.ore))
  const x = (ore: number) => 11 + (314 * Math.log2(1 + ore)) / Math.log2(1 + richest)
  const y = (exposure: number) => 94 - (82 * exposure) / peak
  const left = x(terms.minOre)
  const top = y(terms.risk)
  const first = choices.find((v) => !v.why)
  return (
    <div className="am-map" aria-hidden="true">
      <svg viewBox="0 0 336 106" fill="none">
        <path d="M 2 103 H 334 V 2" stroke="currentColor" opacity=".25" />
        <path
          d="M 2 29 H 334 M 2 54 H 334 M 2 79 H 334 M 85 2 V 103 M 168 2 V 103 M 251 2 V 103"
          stroke="currentColor"
          opacity=".14"
          strokeDasharray="1 3"
        />
        <rect x={left} y={top} width={334 - left} height={103 - top} fill="currentColor" opacity=".09" />
        <path
          d={'M 2 ' + top + ' H 334 M ' + left + ' 2 V 103'}
          stroke="currentColor"
          opacity=".55"
          strokeDasharray="3 3"
        />
        <path d={'M ' + left + ' 103 V ' + top + ' H 334'} stroke="currentColor" />
        {choices.map(({ target: t, why }) => (
          <g key={t.planetId} transform={'translate(' + x(t.ore) + ' ' + y(t.risk) + ')'}>
            {why ? (
              <path d="M -3 -3 L 3 3 M -3 3 L 3 -3" stroke="#f7ac8c" strokeWidth="1.6" />
            ) : (
              <circle r={3} fill="currentColor" />
            )}
          </g>
        ))}
        {first && <circle cx={x(first.target.ore)} cy={y(first.target.risk)} r="8" stroke="currentColor" />}
      </svg>
      <small>Lower exposure ↓ · more ore → · × held</small>
    </div>
  )
}
export function Ambush({
  b,
  row,
  watch,
  small,
  select,
  study,
}: {
  b: Being
  row: Row
  watch: Control
  small: boolean
  select: (world: string) => void
  study?: () => void
}) {
  const { m } = b
  const bounds = limits(row, b.choice.plan)
  const [floor, more] = useState(String(bounds.minOre))
  const [risk, cap] = useState(bounds.risk)
  const memory = useMemo(() => watch.last?.memory ?? recall(row.id), [watch.last, row.id, m.sortie.activeId])
  const active = watch.active
  const terms = active?.terms ?? {
    minOre: Number(floor),
    risk: Math.min(bounds.risk, risk),
    reserve: bounds.reserve,
  }
  const valid = fits(terms, bounds)
  const choices = valid
    ? options(
        row,
        terms,
        Date.now(),
        0,
        new Set(m.identities.map((i) => i.playerId)),
        new Set(m.identities.map((i) => i.guildId)),
        memory,
      )
    : []
  const ready = choices.find((v) => !v.why)
  const flight = !!m.sortie.activeId
  const [recent, ...older] = memory
  const heard = (!watch.last?.memory || recent?.outcome === 'held') && watch.last?.text
  return (
    <section className="am" aria-label="Ambush" data-active={!!active}>
      <div className="am-order">
        <div className="be-brow">
          <ScanLine size={17} /> Ambush · {row.name}
        </div>
        <h3>{active ? 'I wait for one guard.' : 'What is worth the risk?'}</h3>
        <p className="be-small">
          For five minutes, seek a lone land guard at 25 shield. Inspect the richest match in the first suitable
          sweep. If it closes, stay home.
        </p>
        <div className="am-limits">
          <label>
            Ore floor
            <input
              type="number"
              inputMode="numeric"
              min={bounds.minOre}
              max={1000000}
              step={1}
              disabled={!!active || flight}
              value={active ? String(terms.minOre) : floor}
              onChange={(e) => more(e.target.value)}
            />
          </label>
          <label>
            Exposure ≤ {terms.risk}
            <input
              type="range"
              min={0}
              max={bounds.risk}
              value={terms.risk}
              aria-label="Maximum exposure"
              disabled={!!active || flight || !bounds.risk}
              onChange={(e) => cap(Number(e.target.value))}
            />
          </label>
        </div>
        <small>
          {num(terms.reserve)} W held plus promises · {small ? 'Smaller' : 'Larger'} stores first. Exposure is an
          index out of 100. I can only tighten my limits.
        </small>
        {!valid && <small>Choose a whole ore floor between {num(bounds.minOre)} and 1,000,000.</small>}
        {!!choices.length && choices.every(({ target: t }) => Number.isFinite(t.risk)) && (
          <Window choices={choices} terms={terms} ceiling={bounds.risk} />
        )}
      </div>
      <div className="am-line">
        {active ? (
          <>
            <div className="be-brow">
              Sweep {active.rounds} of 4 · {Math.max(0, Math.ceil((active.until - Date.now()) / 1000))} s left
            </div>
            <div className="am-phases" aria-hidden="true">
              {[1, 2, 3, 4].map((i) => (
                <i key={i} data-seen={i <= active.rounds} />
              ))}
            </div>
          </>
        ) : (
          <div className="be-brow">If I used these limits now</div>
        )}
        {!active && !!choices.length && (
          <div className="am-options">
            {choices.map(({ target: t, why }) => (
              <button
                type="button"
                key={t.planetId}
                onClick={() => select(t.planetId)}
                data-chosen={ready?.target === t}
              >
                <span>
                  {t.name} · {num(t.ore)} ore · {t.risk} exposure
                </span>
                <small>
                  {why || (ready?.target === t ? 'First to inspect' : 'Behind a richer or safer line')}
                </small>
              </button>
            ))}
          </div>
        )}
        {!active && !choices.length && valid && (
          <p className="be-small">
            {row.targets.length ? explain(choices) : 'I can start without a sighting.'} Only a fresh sweep after I
            start can move me.
          </p>
        )}
        <p className="be-small">
          Up to four sweeps. One real visit can last another eight minutes and fire three volleys. I could lose
          the fleet. Leaving this view ends my search. After departure use Stop sortie.
        </p>
        {heard && (
          <p className="am-heard" role="status">
            {heard}
          </p>
        )}
        {active ? (
          <button type="button" className="be-button" onClick={watch.stop}>
            <Square size={15} /> Stop ambush
          </button>
        ) : (
          <>
            {watch.hold && <small>{watch.hold}</small>}
            <button
              type="button"
              className="be-button am-arm"
              disabled={!valid || !!watch.hold || flight}
              onClick={() => watch.arm(terms, small)}
            >
              <Crosshair size={16} /> Ambush once with {row.name}
            </button>
          </>
        )}
      </div>
      {recent && !flight && (
        <div className="am-past">
          <div className="be-brow">Last attempt · {recent.world}</div>
          <p className="be-small">
            {num(recent.seen)} ore seen · floor {num(recent.floor)} · exposure {recent.risk} of {recent.ceiling} ·{' '}
            {recent.outcome === 'unknown'
              ? 'volley count uncertain'
              : recent.shots + (recent.shots === 1 ? ' confirmed volley' : ' confirmed volleys')}
            . {lesson(recent, terms)}
          </p>
          {study && (
            <button className="be-link" onClick={study}>
              Study shared returns
            </button>
          )}
          {older.length > 0 && (
            <details>
              <summary>Compare earlier attempts</summary>
              {older.map((r) => (
                <p className="be-small" key={r.when}>
                  {r.world} · {num(r.seen)} ore · {r.risk} exposure · {lesson(r, terms)}
                </p>
              ))}
            </details>
          )}
        </div>
      )}
    </section>
  )
}
