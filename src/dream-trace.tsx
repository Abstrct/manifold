import { ArrowRight, ChevronDown, X } from 'lucide-react'
import { marker } from './sonify'
import { describe, names, pressure, placeAtNight, sameHome, type Answer } from './dream-bearing'
import { margin } from './dream-memory'
import type { DreamLog, DreamReading } from './dream-log'

const at = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const rows = [
  ['State', (r: DreamReading) => names[r.state]],
  ['Ore in store', (r: DreamReading) => r.ore],
  ['Alpha', (r: DreamReading) => r.alpha + ' g'],
  ['Power', (r: DreamReading) => (r.watts === undefined ? undefined : margin(r.watts))],
  ['Buried ore', (r: DreamReading) => r.buried],
  ['Extraction', (r: DreamReading) => r.mine?.join('/')],
  ['Refining', (r: DreamReading) => r.refine?.join('/')],
] as const
type Props = {
  selected: Answer
  answers: Answer[]
  log: DreamLog
  nights: DreamLog[]
  choose: (answer: Answer) => void
  next: () => void
  dismiss: () => void
}
export function DreamTrace({ selected, answers, choose, next, dismiss, log, nights }: Props) {
  const { hand: h, name, emphasis } = selected
  const e = h.evidence,
    a = e?.opening,
    b = e?.closing
  const prior = nights.find(
    (n) =>
      n.started < log.started &&
      n.last <= log.started &&
      n.hands.some((v) => v.playerId === h.playerId && v.evidence?.closing),
  )
  const earlier = prior?.hands.find((v) => v.playerId === h.playerId)?.evidence?.closing
  const incomplete = log.interrupted || (e && e.covered < log.last - log.started)
  return (
    <section className="dm-hand" aria-label="A hand through the night">
      <div className="dm-pace">
        <label>
          <select
            aria-label="Remember a hand"
            value={h.slot}
            onChange={(event) => {
              const row = answers.find((a) => a.hand.slot === Number(event.target.value))
              if (row) choose(row)
            }}
          >
            {answers.map(({ hand, name, title }) => (
              <option key={hand.slot} value={hand.slot}>
                {name} · {title}
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </label>
        {answers.length > 1 && (
          <button className="dm-plain" title="Next hand [F]" onClick={next}>
            Next hand <ArrowRight size={16} />
          </button>
        )}
        <button className="dm-plain" onClick={dismiss}>
          <X size={15} /> All hands
        </button>
      </div>
      <p>
        {marker(h.slot)} · {pressure[emphasis]}
      </p>
      {log.working && log.rotation && <p className="dm-small">{placeAtNight(log, h)}</p>}
      {a && b && a.at < b.at ? (
        <table aria-label={name + ' first and last readings'}>
          <thead>
            <tr>
              <th scope="col">Observed</th>
              <th scope="col">First · {at(a.at)}</th>
              <th scope="col">Last · {at(b.at)}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([title, value]) => {
              const first = value(a),
                last = value(b)
              if (first === undefined && last === undefined) return null
              const comparable =
                first !== undefined &&
                last !== undefined &&
                (['State', 'Ore in store', 'Alpha', 'Power'].includes(title) || sameHome(a, b))
              return (
                <tr key={title} data-shift={comparable && first !== last}>
                  <th scope="row">{title}</th>
                  <td>{first ?? '—'}</td>
                  <td>{last ?? '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      ) : (
        <p className="dm-small">
          {b
            ? 'Only one reading · ' + at(b.at) + ' · ' + describe(b)
            : 'I have no pair of readings for this hand.'}
        </p>
      )}
      {a && b && a.world !== b.world && (
        <p className="dm-small">Different homes. The deposits and rigs belong to separate worlds.</p>
      )}
      {(!h.live || incomplete) && (
        <p className="dm-small">
          {!h.live ? 'No final signal. ' : ''}I may have missed changes while out of reach.
        </p>
      )}
      {earlier && (
        <p className="dm-small">
          Earlier watch · {new Date(earlier.at).toLocaleDateString()} · {at(earlier.at)} · {describe(earlier)}
        </p>
      )}
      <p className="dm-small">
        Short taps locate this hand. One long pulse marks a change, two signal strain, three signal loss or
        danger.
      </p>
    </section>
  )
}
