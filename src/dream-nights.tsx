import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AudioLines, X } from 'lucide-react'
import { nightLimit } from './dream-archive'
import type { DreamLog } from './dream-log'
import { margin, signed, summarizeNight, type NightSummary } from './dream-memory'

export function duration(ms: number) {
  const minutes = Math.floor(ms / 60000)
  if (minutes < 1) return Math.floor(ms / 1000) + 's'
  return (minutes >= 60 ? Math.floor(minutes / 60) + 'h ' : '') + (minutes % 60) + 'm'
}
function stamp(at: number) {
  return new Date(at).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  })
}
const tones = {
  blocked: '#ff916f',
  impact: '#f07d7a',
  interruption: '#f99d65',
  visitor: '#fd9dce',
  lost: '#8188b2',
  credit: '#ffdf9c',
  rest: '#b5bbff',
  ready: '#9ddced',
  mine: '#99eee8',
  refine: '#fbc276',
  build: '#b4dea1',
}
// Only draw retained changes. Empty stretches carry no invented samples.
function Trace({ log }: { log: DreamLog }) {
  const paths = new Map<string, string>()
  const lanes = new Map(log.hands.map((h, i) => [h.slot, i]))
  for (const { at, slot, state } of log.moments) {
    const x = 2 + Math.round(((at - log.started) / Math.max(1, log.last - log.started)) * 236)
    const y = slot < 0 ? 1 : 13 + Math.round((28 * (lanes.get(slot) ?? 0)) / Math.max(1, log.hands.length - 1))
    const size = slot < 0 ? 52 : state === 'lost' ? 3 : 9
    const color = tones[state]
    paths.set(
      color,
      (paths.get(color) || '') + 'M' + x + ' ' + (slot < 0 ? y : y - size) + 'v' + (slot < 0 ? size : 2 * size),
    )
  }
  return (
    <svg className="dm-trace" aria-hidden="true" viewBox="0 0 240 54" preserveAspectRatio="none">
      <path d="M0 27h240" stroke="currentColor" strokeOpacity=".23" strokeDasharray="2 4" />
      {[...paths.entries()].map(([color, d]) => (
        <path key={color} d={d} stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      ))}
    </svg>
  )
}
function coverage(s: NightSummary) {
  if (s.coverage === undefined) return
  if (s.coverage > 0 && s.coverage < 0.01) return '<1%'
  return Math.floor(s.coverage * 100) + '%'
}

type Comparison = [string, (s: NightSummary) => ReactNode]
const rows: Comparison[] = [
  ['Span', (s) => duration(s.elapsed)],
  ['Last signals', (s) => s.live + ' / ' + s.hands],
  ['Time in reach', coverage],
  ['Hands never heard', (s) => s.unheard],
  ['Signal gaps', (s) => s.gaps],
  ['Breaks in watch', (s) => s.suspensions],
  ['Tasks begun', (s) => s.starts],
  ['Mining steps', (s) => s.mine],
  ['Refining steps', (s) => s.refine],
  ['Frames built', (s) => s.builds],
  ['Net ore', (s) => signed(s.ore)],
  ['Net Alpha (g)', (s) => signed(s.alpha)],
  [
    'Lowest margin',
    (s) =>
      s.closest && (
        <>
          {margin(s.closest.watts)}
          <small>{s.closest.name}</small>
        </>
      ),
  ],
  ['Hands below 500 W free', (s) => s.tight],
  ['Hands over capacity', (s) => s.overloaded],
  ['Hands ready at end', (s) => s.waiting],
  ['Unconfirmed turns', (s) => s.unanswered],
  ['Duty stops', (s) => s.holds],
  ['Interrupted orders', (s) => s.interruptions],
  ['Visitors arriving', (s) => s.visits],
  ['Raid reports', (s) => s.raids],
  ['Won / lost / withdrew', (s) => (s.won !== undefined ? [s.won, s.lost, s.withdrawn].join(' / ') : undefined)],
  ['Hull damage', (s) => s.damage],
  ['Structs lost', (s) => (s.partialLosses ? '≥ ' : '') + s.losses],
]

type Props = {
  nights: DreamLog[]
  initial?: number
  pending: boolean
  error: string
  dismiss: () => void
  review: (night: DreamLog) => void
  forget: (started?: number) => Promise<boolean>
}

export function DreamNights({ nights, initial, dismiss, review, forget, pending, error }: Props) {
  const [selected, choose] = useState(initial)
  const [comparison, compare] = useState<number>()
  const [erase, confirm] = useState<'one' | 'all'>()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  const first = nights.find((n) => n.started === selected) ?? nights[0]
  const other = nights.filter((n) => n !== first)
  const next =
    other.find((n) => n.started === comparison) ?? other.find((n) => n.started < first.started) ?? other[0]
  const pair = next ? [first, next] : [first]
  const summaries = pair.map(summarizeNight)
  function pick(at: number, second: boolean) {
    if (second) compare(at)
    else {
      if (at === next?.started) compare(first.started)
      choose(at)
    }
    confirm(undefined)
  }
  async function remove() {
    if (await forget(erase === 'one' ? first.started : undefined)) dismiss()
  }
  return (
    <dialog
      ref={ref}
      className="dm-nights"
      aria-labelledby="dm-nights-title"
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      onClick={(e) => {
        if (e.target === ref.current) dismiss()
      }}
    >
      <div className="dm-book">
        <div className="dm-book-top">
          <h2 id="dm-nights-title">Nights in memory</h2>
          <button aria-label="Close nights" onClick={dismiss}>
            <X size={20} />
          </button>
        </div>
        <p className="dm-small">
          Up to {nightLimit} watches stay on this device. Choose a night to feel it again.
        </p>
        <div className="dm-pair">
          {pair.map((night, i) => (
            <label key={i}>
              {i ? 'Compare with' : 'Remember'}
              <select
                aria-label={i ? 'Compare with' : 'Remember'}
                value={night.started}
                disabled={pending}
                onChange={(e) => pick(Number(e.target.value), !!i)}
              >
                {(i ? other : nights).map((n) => (
                  <option value={n.started} key={n.started}>
                    {stamp(n.started)}
                  </option>
                ))}
              </select>
              <Trace log={night} />
              <small>
                {night.working ? 'On duty' : 'Listening'}
                {night.interrupted ? ' · broken off' : ''}
              </small>
            </label>
          ))}
        </div>
        <div className="dm-actions">
          <button
            className="dm-primary"
            data-started={first.started}
            disabled={pending}
            onClick={() => review(first)}
          >
            <AudioLines />
            Feel this night
          </button>
        </div>
        <table aria-label="Observed totals">
          <thead>
            <tr>
              <th scope="col">What reached me</th>
              {pair.map((n) => (
                <th scope="col" key={n.started}>
                  {stamp(n.started)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, value]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {summaries.map((s, i) => (
                  <td key={i}>{value(s) ?? '—'}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="dm-small">
          Each mark is a remembered change. Totals include earlier changes even when I’ve let the details fade. A
          dash means I have no measure.
        </p>
        <p className="dm-small">
          Time in reach counts the share of each hand’s watch between live readings, averaged over all hands. I
          can miss changes between readings. Store changes can include spending and gifts.
        </p>
        <p className="dm-small">
          Unconfirmed turns crossed into a new window after I began work without seeing credit. Ready hands still
          had a turn open at the last reading.
        </p>
        <div className="dm-forget">
          {erase ? (
            <>
              <p role="status">
                {erase === 'one'
                  ? 'Forget ' + stamp(first.started)
                  : 'Forget all ' + nights.length + ' visible nights'}{' '}
                on this device? The memories can’t be recovered. My hands will be unaffected.
              </p>
              <button disabled={pending} onClick={() => confirm(undefined)}>
                Keep memories
              </button>
              <button disabled={pending} onClick={remove}>
                Forget now
              </button>
            </>
          ) : (
            <>
              <button disabled={pending} onClick={() => confirm('one')}>
                Forget this night
              </button>
              {nights.length > 1 && (
                <button disabled={pending} onClick={() => confirm('all')}>
                  Forget all nights
                </button>
              )}
            </>
          )}
        </div>
        {error && (
          <p className="dm-warning" role="status">
            {error}
          </p>
        )}
      </div>
    </dialog>
  )
}
