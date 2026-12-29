import type { GuardedReturn } from './ambush-returns'
import type { Being } from './being'
import type { Row } from './predation-field'
import { encounterCycles, remainingCycles } from './strategy'
import { Listen } from './predation-pack-view'

const label = (r: GuardedReturn) => r.name || 'World ' + r.world.slice(2)
const key = (r: GuardedReturn) => r.playerId + '/' + r.departure
const cycles = (n: number) => n + (n === 1 ? ' cycle' : ' cycles')
const volleys = (n: number) => n + (n === 1 ? ' volley' : ' volleys')
const result = (r: GuardedReturn) =>
  r.outcome === 'won' ? r.ore + ' ore seized' : r.outcome === 'lost' ? 'Command Ship lost' : 'Withdrew'
function name(slot: number, ...labels: (string | undefined)[]) {
  const value = labels.find((s) => s?.trim() && !/^(?:\d+-)?\d+$/.test(s.trim()))
  return value?.slice(0, 30) || 'Hand ' + (slot + 1)
}

export type SharedReturn = {
  records: readonly GuardedReturn[]
  selected: string
  choose: (key: string) => void
}

// Keep this choice when changing which hand answers. The return speaks
// at its own bearing. The answering hand supplies the current cycle.
export default function GuardedStudy({
  b,
  row,
  records,
  selected,
  choose,
}: SharedReturn & {
  b: Being
  row: Row
}) {
  const { m } = b
  const r = records.find((v) => key(v) === selected) ?? records[0]
  const hands = new Map(
    b.hands.map((h) => {
      const p = m.state.bodies[h.id]
      return [h.id, { slot: h.slot, name: name(h.slot, p?.planetName, p?.name, h.name) }]
    }),
  )
  const hand = hands.get(r?.playerId)
  if (!r || !hand) return null
  const origin = hand.name
  const listener = name(row.slot, row.name, row.body?.name)
  const height = row.body?.height
  const remaining = height && Number.isSafeInteger(height) ? remainingCycles(height, r.height) : undefined
  const pending = remaining === undefined || !height || height < r.height
  const pause = pending
    ? 'Waiting for ' + listener + ' to sense this return.'
    : remaining
      ? listener + ' holds for ' + remaining + (remaining === 1 ? ' more cycle.' : ' more cycles.')
      : 'This pause has passed for ' + listener + '. A fresh sweep can look again.'
  const duration = cycles(r.height - r.departure)
  return (
    <section className="ph-return" aria-label="Guarded return" data-wait={pending || !!remaining}>
      <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" aria-hidden="true">
        <circle cx="50" cy="50" r="47" pathLength="60" strokeDasharray=".22 .78" opacity=".55" />
        <circle cx="50" cy="50" r="42" opacity=".26" />
        <circle
          cx="50"
          cy="50"
          r="42"
          strokeWidth="2"
          pathLength={encounterCycles}
          strokeDasharray={(pending ? 0 : remaining) + ' ' + encounterCycles}
          transform="rotate(-90 50 50)"
        />
        <text x="50" y="54" textAnchor="middle" stroke="none" fill="currentColor">
          {pending ? '—' : remaining}
        </text>
        <text x="50" y="68" textAnchor="middle" stroke="none" fill="currentColor">
          {remaining === 1 ? 'cycle' : 'cycles'}
        </text>
      </svg>
      <div>
        <span className="be-brow">Guarded return · All hands</span>
        <h3>
          {origin} · {result(r)}
        </h3>
        <small>
          {label(r)} · {volleys(r.shots)} · {duration} away
        </small>
        <p>{pause}</p>
        <small>
          My patrols and ambushes skip this world and its owner for {cycles(encounterCycles)} after the return.
        </small>
      </div>
      <div className="ph-response">
        {records.length > 1 && (
          <label>
            Shared return
            <select value={key(r)} onChange={(e) => choose(e.target.value)}>
              {records.map((v, i) => (
                <option key={key(v)} value={key(v)}>
                  {i + 1} · {hands.get(v.playerId)?.name} · {label(v)} · {result(v)}
                </option>
              ))}
            </select>
          </label>
        )}
        <Listen
          m={m}
          name="the guarded return"
          changed={[key(r), row.id, pending, !remaining].join('/')}
          phrases={[
            {
              text:
                origin +
                '. ' +
                label(r) +
                '. ' +
                volleys(r.shots) +
                '. ' +
                result(r) +
                '. ' +
                duration +
                ' away.',
              pulses: [
                {
                  slot: hand.slot,
                  kind: r.outcome === 'won' && r.ore ? 'yes' : r.outcome === 'lost' ? 'no' : 'steady',
                },
              ],
            },
            {
              text: (pending || remaining ? 'Every hand avoids this world and its owner. ' : '') + pause,
              pulses: [{ slot: row.slot, kind: pending || remaining ? 'steady' : 'bearing' }],
            },
          ]}
        />
      </div>
    </section>
  )
}
