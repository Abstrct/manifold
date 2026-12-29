import { useEffect, useRef, type CSSProperties } from 'react'
import { AudioLines, Pause, Plus, X } from 'lucide-react'
import { colors, labels, type Voice } from './vast-field'
import { held, additions, limit, type Member, type Star } from './vast-stars'
import type { Memory } from './vast-memory'

const status = (v: Voice) => (v.condition === 'active' ? v.task : labels[v.condition])
function change(then: Voice, now: Voice) {
  if (status(then) !== status(now)) return status(then) + ' → ' + status(now)
  if (then.task !== now.task) return then.task + ' → ' + now.task
  return 'Supply changed'
}
const stamp = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})
const count = (n: number) => n + (n === 1 ? ' hand' : ' hands')

type Props = {
  memory: Memory
  list: Member[]
  plan: ReturnType<typeof additions>
  notice: string
  here: string
  elsewhere: boolean
  together: boolean
  reading?: { label: string; voice?: Voice; memory?: boolean }
  playing: boolean
  keep: () => void
  store: (next: Star[], line: string) => Promise<void>
  contrast: () => void
  pick: (item: { slot?: number; group?: string }) => void
}

export function Constellation({
  memory,
  list,
  plan,
  notice,
  here,
  elsewhere,
  together,
  reading,
  playing,
  keep,
  store,
  contrast,
  pick,
}: Props) {
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  const n = list.length
  const changed = list.filter((m) => m.changed).length
  const saving = !!memory.issue
  const soundLabel = elsewhere ? 'Compare here' : 'Hear then and now'
  const moment = reading?.memory && list.find((m) => m.saved.slot === reading.voice?.slot)?.saved.at
  const ready = list.filter((m) => m.located && m.now.id).length
  const eligible = !!plan.extra.length && !plan.reason && !saving
  function refresh() {
    const now = Date.now()
    const next = list.map((m) =>
      m.located && m.now.id ? (additions([], [m.now], now).extra[0] ?? m.saved) : m.saved,
    )
    void store(next, 'Refreshed ' + count(ready) + '. Silent places keep their memory.')
  }
  return (
    <section aria-label="My constellation" className="vs-stars" ref={panel}>
      <div className="vs-star-top">
        <div>
          <h2>
            My constellation{' '}
            <span>
              {n} / {limit}
            </span>
          </h2>
          <p>
            {n
              ? (changed
                  ? count(changed) + (changed === 1 ? ' has' : ' have') + ' changed. '
                  : 'The same voices. ') + 'Their places stay with me across groups.'
              : 'Keep up to eight hands together in this browser. Each keeps its own bearing.'}
          </p>
        </div>
        <div className="vs-actions">
          {!together && (
            <button className="be-button" disabled={!eligible} onClick={keep} title="Remember selection [P]">
              <Plus size={15} /> {eligible ? 'Keep ' + count(plan.extra.length) : 'Keep selection'}
            </button>
          )}
          {!!n && (
            <>
              <button
                className="be-button"
                title="Focus constellation [C]"
                onClick={() => pick(together ? {} : { group: held })}
              >
                {together ? 'Whole field' : 'Bring together'}
              </button>
              <button
                className="be-button vs-hear"
                title="Compare [V]"
                disabled={playing && !reading}
                onClick={contrast}
              >
                {reading ? <Pause size={16} /> : <AudioLines size={17} />}{' '}
                {reading ? 'Stop comparison' : soundLabel}
              </button>
            </>
          )}
        </div>
      </div>
      {!!n && (
        <ol>
          {list.map(({ saved, then, now, located, changed }) => (
            <li
              key={saved.id}
              style={{ '--signal': colors[now.condition] } as CSSProperties}
              data-dark={now.condition === 'missing'}
              aria-current={
                reading?.voice?.slot === saved.slot &&
                (!reading.voice.subject || reading.voice.subject === saved.id)
                  ? 'step'
                  : undefined
              }
            >
              <button
                type="button"
                aria-label={
                  'Focus ' +
                  now.name +
                  '. ' +
                  (located ? status(then) + ' then. ' + status(now) + ' now.' : 'Outside this field.') +
                  (changed && status(then) === status(now) ? ' ' + change(then, now) + '.' : '') +
                  ' Remembered ' +
                  stamp.format(saved.at)
                }
                onClick={() => pick({ group: held, slot: saved.slot })}
                title={'Remembered ' + stamp.format(saved.at) + ' · ' + status(then)}
              >
                <i />
                <span>
                  <b>{now.name}</b>
                  <small>{!located ? 'Outside this field' : changed ? change(then, now) : status(now)}</small>
                </span>
              </button>
              <button
                type="button"
                aria-label={'Release ' + now.name}
                title="Release this place"
                onClick={() =>
                  void store(
                    memory.stars.filter((s) => s.id !== saved.id),
                    'One place released.',
                  )
                }
              >
                <X size={15} />
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="vs-star-foot">
        {reading ? (
          <p aria-hidden="true">
            {reading.label}
            {moment && ' · ' + stamp.format(moment)}
            {reading.voice && (
              <span>
                {reading.voice.name} · {status(reading.voice)}
              </span>
            )}
          </p>
        ) : (
          <p role="status">
            {memory.issue || notice || (!together && (plan.reason || 'Selected · ' + here))}
            {!!n && (
              <span>
                {elsewhere
                  ? 'One tap · constellation. Two · ' + here + '.'
                  : 'One tap · as remembered. Two · now.'}
              </span>
            )}
          </p>
        )}
        <div>
          {!!n && (
            <button className="be-link" disabled={!ready} onClick={refresh}>
              Refresh memory
            </button>
          )}
          {memory.canClear && (
            <button
              className="be-link"
              onClick={() => void store([], 'Constellation released. My callings are unchanged.')}
            >
              Clear constellation
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
