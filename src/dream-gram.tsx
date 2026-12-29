import { useMemo } from 'react'
import { ArrowRight, AudioLines, Diamond } from 'lucide-react'
import { closed, review, type Goal, type Review } from './first-gram-model'
import { useGramMemory } from './first-gram-track'
import { useMind } from './model'
import { locations } from './perception'
import type { Answer } from './dream-bearing'
import { byName } from './dream-bearing'
import type { DreamHand, DreamRotation } from './dream-log'

const date = (ms: number) =>
  new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: new Date(ms).getUTCFullYear() === new Date(Date.now()).getUTCFullYear() ? undefined : 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: ms % 60000 ? '2-digit' : undefined,
    hourCycle: 'h23',
    timeZone: 'UTC',
  }) + ' UTC'

// This follows the saved goal, which could have changed after the recording
// ended. Never turn a forecast, an ore delta or a Dream pulse into a yield.
export function gramAtDawn(view: Review, kind: Goal['kind'], pause: string, now: number, task?: string) {
  const { current, last, gained, rows } = view
  const rig = current.next
  const mine = rig === 'mine'
  const due = current.path[0]
  const step = last[rig]
  const credited = last.day === step.last
  const end = (last.day + 1) * last.seconds * 1000
  const proof = gained
    ? kind === 'mine'
      ? 'One ore matched'
      : 'One gram matched'
    : mine
      ? step.step + '/3 mined'
      : step.step + '/6 refined'
  const next = () => {
    if (gained) return 'I felt the final step and the change in stores together on ' + date(last.at) + '.'
    if (pause) return pause + ' Last heard ' + date(last.at) + '.'
    if (now >= end) return 'A new window opened. I need a fresh reading.'
    if (!due) return current.need
    if (credited) return 'Credited. The next ' + (mine ? 'cut' : 'refining step') + ' opens ' + date(end) + '.'
    if (last.visitor) return 'A fleet is here. Check this hand before work.'
    if (task === (mine ? 'Extracting ore' : 'Refining ore')) return 'In progress. I’m listening for a credit.'
    const action = (mine ? 'Cut ' : 'Refining step ') + due.step
    return action + ' due by ' + date(end) + '.'
  }
  const detail = next()
  const recent = rows.at(-1)!
  const lost = view.lost ? view.lost + (view.lost === 1 ? ' step lost' : ' steps lost') : ''
  const gaps = view.gap ? view.gap + (view.gap === 1 ? ' window unheard' : ' windows unheard') : ''
  const extra =
    gained || pause || now >= end
      ? ''
      : recent.drop
        ? 'My store fell. I can’t tell why.'
        : current.need && due
          ? current.need
          : lost || gaps
            ? 'On this path · ' + [lost, gaps].filter(Boolean).join(' · ') + '.'
            : ''
  return { proof, detail: extra ? detail + ' ' + extra : detail }
}

// If the hand I care about falls outside tonight's roster, tell me before
// I take a watch. The path can still keep readings independently of Dream.
export function DreamGramLimit({
  hands,
  rotation,
  pending,
}: {
  hands: DreamHand[]
  rotation: DreamRotation
  pending: boolean
}) {
  const m = useMind()
  const { goal, id } = useGramMemory(m)
  if (!goal || !id || closed(goal) || !m.identities.some((i) => i.playerId === id)) return null
  const h = hands.find((h) => h.playerId === id)
  if (h && rotation.slots.includes(h.slot)) return null
  return (
    <p className="dm-gram-limit">
      {h
        ? 'This watch can’t work on my path with ' + byName(h) + '. Include later hands to offer a turn.'
        : 'My saved path lies beyond the hands in this dream.'}{' '}
      <button disabled={pending} onClick={() => m.open('metabolism')}>
        Check Metabolism
      </button>
    </p>
  )
}

export function DreamGram({
  rows,
  recall,
  enter,
}: {
  rows: Answer[]
  recall: (entry: Answer, after: string) => void
  enter: () => void
}) {
  const m = useMind()
  const { goal, id, pause } = useGramMemory(m)
  const view = useMemo(() => goal && review(goal), [goal])
  if (!goal || !id || !view || !m.identities.some((i) => i.playerId === id)) return null
  const hand = locations(m).find((h) => h.id === id)
  if (!hand) return null
  const name =
    hand.player?.planetId && hand.player.planetId !== view.last.world ? 'Hand ' + (hand.slot + 1) : hand.name
  const row = rows.find((r) => r.hand.playerId === id)
  const { proof, detail } = gramAtDawn(view, goal.kind, pause, Date.now(), m.tasks[id]?.name)
  function night() {
    if (!row) return
    const words = 'My saved path at ' + date(Date.now()) + '. ' + proof.replace('/', ' of ') + '. ' + detail
    recall(row, words)
  }
  return (
    <section className="dm-gram" aria-label="My saved path now">
      <span>
        <Diamond size={13} />
        Now · {goal.kind === 'mine' ? 'Stored ore' : 'One gram of Alpha'}
      </span>
      <h2>
        {name} · {proof}
      </h2>
      <p>{detail}</p>
      <div className="dm-pace">
        <button className="dm-plain" onClick={enter}>
          Open Metabolism <ArrowRight size={15} />
        </button>
        {row && (
          <button
            className="dm-plain"
            onClick={night}
            title="With narration, I’ll read the next turn after this hand’s night."
          >
            <AudioLines size={15} /> This hand’s night
          </button>
        )}
      </div>
    </section>
  )
}
