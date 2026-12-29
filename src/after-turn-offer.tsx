import { useState } from 'react'
import { ArrowUpRight, ChevronDown, Orbit, Square } from 'lucide-react'
import type { Being } from './being'
import { sound } from './hearing'
import { continuation, openTurn, type Offer } from './after-turn-guard'
import { title } from './after-turn-status'

const count = (n: number) => n + (n === 1 ? ' hand' : ' hands')
const rigs = (h: Offer['hands'][number]) => (h.mine && h.refine ? 'Mine and refine' : h.mine ? 'Mine' : 'Refine')
function OfferTurn({ being }: { being: Being }) {
  const { m, choice } = being
  const [minutes, length] = useState(30)
  const [extra, include] = useState<string[]>([])
  const [miss, failed] = useState(false)
  const offered = continuation(m, { ...choice.plan, minutes })
  if (!offered)
    return (
      <p>
        I need a clear reading, free power and one independent duty for a single window before I can follow it.
      </p>
    )
  const first = offered.hands.find((h) => h.id === offered.first.id)!
  const rest = offered.hands.filter((h) => h.id !== first.id)
  const ids = [first.id, ...extra]
  const ready = extra.every((id) => rest.some((h) => h.id === id))
  const possible = openTurn(m, offered, ids, Date.now() + minutes * 60000)
  const workers = Math.min(offered.plan.workers, ids.length)
  function begin() {
    if (!offered || !ready) return
    const placed = m.afterTurn.arm(offered, ids)
    failed(!placed)
    if (placed && m.hearing.active) sound.play('ready', being.hands.find((h) => h.id === first.id)?.slot ?? 0)
  }
  return (
    <>
      <div className="mt-next-title">
        <span className="be-brow">Gentle watch</span>
        <span>
          {first.name} · {rigs(first)}
        </span>
      </div>
      <p>
        Once I verify {first.name}’s credit, I can tend the chosen rigs across rooms. Up to{' '}
        {workers === 1 ? 'one worker' : 'two workers'} · keep {offered.plan.reserve} W beyond pledges. Quiet hours
        apply. No assembly, patrols or fuel.
      </p>
      {rest.length > 0 && (
        <details className="mt-next-list">
          <summary>
            {count(ids.length)} chosen · Include more <ChevronDown size={14} />
          </summary>
          <button
            type="button"
            className="be-link"
            onClick={() => include(extra.length ? [] : rest.map((h) => h.id))}
          >
            {extra.length ? 'Keep only ' + first.name : 'All ' + count(offered.hands.length)}
          </button>
          <div>
            {rest.map((h) => (
              <label key={h.id}>
                <input
                  type="checkbox"
                  checked={extra.includes(h.id)}
                  onChange={(e) =>
                    include(e.target.checked ? [...extra, h.id] : extra.filter((id) => id !== h.id))
                  }
                />
                <span>{h.name}</span>
                <small>{rigs(h)}</small>
              </label>
            ))}
          </div>
        </details>
      )}
      {!ready ? (
        <p role="status">
          A chosen hand changed.{' '}
          <button className="be-link" onClick={() => include([])}>
            Keep only {first.name}
          </button>
        </p>
      ) : (
        !possible && (
          <p>
            I see no other turn in reach. If it stays that way, I’ll let go after this credit.{' '}
            <button className="be-link" onClick={() => m.open('replicate')}>
              Grow another hand <ArrowUpRight size={13} />
            </button>
          </p>
        )
      )}
      <div className="mt-one">
        <button type="button" className="be-button mt-go" onClick={begin} disabled={!ready}>
          <Orbit size={15} />
          When this turn ends
        </button>
        <label className="mt-choice">
          <select aria-label="Gentle watch length" value={minutes} onChange={(e) => length(+e.target.value)}>
            {[30, 60, 90].map((n) => (
              <option key={n} value={n}>
                {n} min
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      <p>The wait counts toward these {minutes} minutes. Keep this tab awake. Reloading ends the watch.</p>
      {miss && <p role="status">My readings changed. I didn’t set a watch.</p>}
    </>
  )
}

export function AfterTurnOffer({ being, expiry }: { being: Being; expiry: (ms: number) => string }) {
  const { m, choice } = being
  const held = m.afterTurn.active
  if (held)
    return (
      <section className="mt-next" aria-label="Gentle watch terms">
        <div className="mt-next-title">
          <span className="be-brow">{title[held.phase]}</span>
          <span>
            {count(held.names.length)} · until {expiry(held.until)}
          </span>
        </div>
        <p>
          Mine and refine on existing rigs only. Keep {held.reserve} W beyond pledges.{' '}
          {held.names.length <= 4 ? held.names.join(' · ') : null}
        </p>
        {held.names.length > 4 && (
          <details className="mt-next-list">
            <summary>
              Chosen hands <ChevronDown size={14} />
            </summary>
            <div>
              {held.names.map((name, i) => (
                <span key={i}>{name}</span>
              ))}
            </div>
          </details>
        )}
        {held.phase !== 'working' && (
          <button type="button" className="be-link" onClick={m.afterTurn.stop}>
            <Square size={12} />
            Withdraw watch
          </button>
        )}
        {held.phase === 'waiting' && <p>Withdrawing leaves my original duty in place.</p>}
      </section>
    )
  if (m.conductor.active || m.duties.active !== 1 || choice.observeOnly) return null
  const duty = Object.values(m.duties.plans).find((d) => d.enabled)
  if (!duty || duty.windows !== 1) return null
  return (
    <section className="mt-next" aria-label="Gentle watch terms">
      <OfferTurn key={duty.session} being={being} />
    </section>
  )
}
