import { useState } from 'react'
import { AudioLines, ChevronDown } from 'lucide-react'
import { maxRotation, type DreamHand, type DreamLog, type DreamRotation } from './dream-log'
import { byName, names } from './dream-bearing'
import { marker } from './sonify'

type Props = {
  hands: DreamHand[]
  rotation?: DreamRotation
  log: DreamLog | null
  recall?: (hand: DreamHand) => void
}

const count = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's')
export function LaterHands({
  later,
  first,
  choose,
  disabled,
  reserve,
  workers,
  hear,
}: {
  later: DreamHand[]
  first?: string
  choose: (id?: string) => void
  disabled: boolean
  reserve: number
  workers: number
  hear?: (hand: DreamHand) => void
}) {
  if (!later.length) return null
  const list =
    later.length <= 2
      ? later.map(byName).join(' and ')
      : byName(later[0]) + ' and ' + (later.length - 1) + ' more'
  const selected = later.find((h) => h.playerId === first)
  return (
    <div className="dm-later">
      <label>
        <input
          aria-label="Include later hands tonight"
          aria-describedby="dm-later-hands"
          type="checkbox"
          disabled={disabled}
          checked={first !== undefined}
          onChange={(e) => choose(e.target.checked ? later[0].playerId : undefined)}
        />
        <span id="dm-later-hands">
          Include <b>{list}</b> in work tonight
        </span>
      </label>
      {first !== undefined && (
        <>
          {later.length > 1 && (
            <label>
              <span>On a tie, begin with</span>
              <select
                aria-label="First hand at equal priority"
                value={first}
                disabled={disabled}
                onChange={(e) => choose(e.target.value)}
              >
                {later.map((h) => (
                  <option key={h.slot} value={h.playerId}>
                    {byName(h)}
                    {byName(h) === 'Hand ' + (h.slot + 1) ? '' : ' · hand ' + (h.slot + 1)}
                    {h.live ? '' : ' · no signal'}
                  </option>
                ))}
              </select>
            </label>
          )}
          {selected && (
            <div className="dm-first">
              {selected.live && hear && (
                <button disabled={disabled} onClick={() => hear(selected)} aria-describedby="dm-first-bearing">
                  <AudioLines size={15} /> Hear {byName(selected)}
                </button>
              )}
              <span id="dm-first-bearing" aria-live="polite">
                {marker(selected.slot)} · {names[selected.state]}
              </span>
            </div>
          )}
          <p id="dm-later-note">
            This watch only · {count(workers, 'worker')} · {reserve} W reserve plus promises.{' '}
            {later.length === 1 ? byName(later[0]) + ' goes first on a tie. ' : ''}A turn needs power and a fresh
            signal.
          </p>
        </>
      )}
    </div>
  )
}
function facts(h: DreamHand, recorded: boolean) {
  const { starts, mine, refine, builds } = h.totals
  const waiting = h.evidence?.waiting
  const list = [
    starts && count(starts, 'start'),
    mine + refine && count(mine + refine, 'credit'),
    builds && count(builds, 'frame') + ' finished',
    waiting && (waiting === 'mine' ? 'cut waiting' : 'refining waiting'),
    !h.live && (recorded ? 'no final signal' : 'no signal'),
  ].filter(Boolean)
  return list.length
    ? list.join(' · ')
    : recorded
      ? 'No start heard'
      : h.state === 'ready'
        ? 'In reach'
        : names[h.state]
}

// Only an observed start is a start, even when the watch could use a hand.
// Put the exceptions first so the new hand beyond the limit is easy to find.
export function DreamRoster({ hands, rotation, log, recall }: Props) {
  const [open, show] = useState(false)
  if (!rotation) return log?.working ? <p className="dm-small">I have no work roster for this night.</p> : null
  const { linked, workers, slots } = rotation
  const outside = linked - hands.length
  if (!workers && !outside) return null
  const recorded = !!log?.ended
  const bySlot = new Map(hands.map((h) => [h.slot, h]))
  const turn = slots.map((slot) => bySlot.get(slot)!)
  const first = rotation.extraFirst !== undefined ? bySlot.get(rotation.extraFirst) : undefined
  const still = hands.filter((h) => !slots.includes(h.slot))
  const begun = turn.filter((h) => h.totals.starts).length
  const paid = turn.filter((h) => h.totals.mine || h.totals.refine).length
  const started = begun ? count(begun, 'hand') + ' began work' : 'No starts heard'
  const remaining = still.length === 1 ? byName(still[0]) : still.length
  function group(list: DreamHand[], title: string) {
    if (!list.length) return null
    return (
      <section aria-label={title}>
        <h2>{title}</h2>
        <ul>
          {list.map((h) => {
            const name = byName(h)
            const label = (
              <>
                <b>{name}</b>
                <span id={'dm-facts-' + h.slot}>{facts(h, recorded)}</span>
              </>
            )
            return (
              <li key={h.slot} data-faint={!h.live} data-start={!!h.totals.starts}>
                {recall ? (
                  <button
                    aria-label={'Replay ' + name + ' · hand ' + (h.slot + 1)}
                    aria-describedby={'dm-facts-' + h.slot}
                    onClick={() => recall(h)}
                  >
                    {label}
                  </button>
                ) : (
                  <div>{label}</div>
                )}
              </li>
            )
          })}
        </ul>
      </section>
    )
  }
  return (
    <details className="dm-rotation" onToggle={(e) => show(e.currentTarget.open)}>
      <summary id={!log ? 'dm-rotation-plan' : undefined}>
        <span>
          {workers ? turn.length + ' in rotation' : count(hands.length, 'hand')}
          {first && (
            <>
              {' '}
              · <b>{count(turn.length - maxRotation, 'later hand')}</b>
            </>
          )}
          {!!still.length && !!workers && (
            <>
              {' '}
              · Listening only · <b>{remaining}</b>
            </>
          )}
          {!!outside && <> · {outside} outside this dream</>}
          {recorded && !still.length && <> · {started}</>}
        </span>
        <ChevronDown size={15} />
      </summary>
      {open && (
        <div className="dm-rotation-body">
          {first ? (
            <p>
              This watch includes my later hands. {byName(first)} comes first at equal priority. Up to {workers}{' '}
              at once, when conditions allow.
            </p>
          ) : (
            !!workers && (
              <p>
                Work &amp; dream includes up to {maxRotation} hands in link order. Up to {workers} at once, when
                conditions allow.
              </p>
            )
          )}
          {!!outside && <p>Only my first {hands.length} linked hands fit in this memory.</p>}
          {!!log && !!workers && (
            <p>
              In rotation · {started} ·{' '}
              {paid ? count(paid, 'hand') + ' earned credit' : 'No production credits heard'}.
            </p>
          )}
          {recall && <p>Choose a hand to replay its night.</p>}
          {group(still, 'Listening only')}
          {first && group(turn.slice(maxRotation), 'Later hands in rotation')}
          {group(first ? turn.slice(0, maxRotation) : turn, first ? 'Original rotation' : 'In rotation')}
        </div>
      )}
    </details>
  )
}
