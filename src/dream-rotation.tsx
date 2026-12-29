import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { maxRotation, type DreamHand, type DreamLog, type DreamRotation } from './dream-log'
import { byName, names } from './dream-bearing'

type Props = {
  hands: DreamHand[]
  rotation?: DreamRotation
  log: DreamLog | null
  recall?: (hand: DreamHand) => void
}

const count = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's')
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
          {!!workers && (
            <p>
              Work &amp; dream includes up to {maxRotation} hands in link order. Up to {workers} at once, when
              conditions allow.
            </p>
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
          {group(turn, 'In rotation')}
        </div>
      )}
    </details>
  )
}
