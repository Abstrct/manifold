import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { AudioLines, ChevronDown, Crosshair, Pause, RotateCcw, Settings2, Waves } from 'lucide-react'
import type { Being } from './being'
import { sound } from './hearing'
import { marker } from './sonify'
import { callings, maxHands, vocation, type Calling } from './will'
import { VastCanvas } from './vast-canvas'
import {
  applyCalling,
  cluster,
  colors,
  hearHand,
  imagine,
  inNeed,
  labels,
  prepareCalling,
  sweep,
  type Change,
  type Drill,
  type Grouping,
  type Voice,
} from './vast-field'
import './vast.css'

type Scale = 0 | 128 | 512 | 1024
type Pick = { group?: string; slot?: number }
type Score = { slots: number[]; step: number }
const sizes: Scale[] = [0, 128, 512, 1024]
const counts = (n: number, unit: string) => n + ' ' + unit + (n === 1 ? '' : 's')
const margin = (n: number) =>
  Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 3 }) + (n < 0 ? ' W short' : ' W free')

function CallingControl({ being, voices, open }: { being: Being; voices: Voice[]; open: boolean }) {
  const { self, adjust } = being
  const [choice, setChoice] = useState<Calling | ''>('mine')
  const [last, setLast] = useState<Change[]>()
  const [message, report] = useState('')
  const changes = prepareCalling(voices, self.roles, choice || undefined)
  const over = Object.keys(applyCalling(self.roles, changes)).length > maxHands
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [open])
  if (!open) return null
  function apply() {
    if (!changes.length || over) return
    adjust((prev) => {
      const roles = applyCalling(prev.roles, changes)
      return Object.keys(roles).length <= maxHands ? { roles } : {}
    })
    setLast(changes)
    report(counts(changes.length, 'calling') + ' changed for the next watch.')
  }
  function undo() {
    if (!last) return
    const live = new Set(being.hands.filter((h) => h.body).map((h) => h.id))
    const recover = last.filter((row) => live.has(row.id) && self.roles[row.id] === row.after)
    if (Object.keys(applyCalling(self.roles, recover, true)).length > maxHands) {
      report('I have no room to restore those callings.')
      return
    }
    adjust((prev) => {
      const roles = applyCalling(prev.roles, recover, true)
      return Object.keys(roles).length <= maxHands ? { roles } : {}
    })
    setLast(undefined)
    report(
      counts(recover.length, 'calling') +
        ' restored. ' +
        (recover.length < last.length ? 'Unreachable or changed hands were left alone.' : ''),
    )
  }
  return (
    <div className="vs-call" ref={ref}>
      <div>
        <p>Guide my next Instinct watch</p>
        <span>Only linked hands in reach will change. Existing work continues.</span>
      </div>
      <div className="vs-actions">
        <label className="vs-choice">
          <select aria-label="Calling" value={choice} onChange={(e) => setChoice(e.target.value as Calling | '')}>
            <option value="">Adaptive</option>
            {callings.map((c) => (
              <option key={c} value={c}>
                {vocation[c]}
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </label>
        <button className="be-button" disabled={!changes.length || over} onClick={apply}>
          {changes.length ? 'Set for ' + counts(changes.length, 'hand') : 'No changes'}
        </button>
        {last && (
          <button className="be-link" onClick={undo}>
            <RotateCcw size={15} />
            Undo
          </button>
        )}
      </div>
      <span className="vs-feedback" role="status">
        {over ? 'I can remember up to ' + maxHands + ' callings.' : message}
      </span>
    </div>
  )
}

export default function Vast({ being, quiet }: { being: Being; quiet: boolean }) {
  const {
    linked,
    hands,
    m: { hearing: h },
  } = being
  const [size, resize] = useState<Scale>(0)
  const [drill, practice] = useState<Drill>('clear')
  const [grouping, groupBy] = useState<Grouping>('bearing')
  const [focus, choose] = useState<Pick>({})
  const [score, read] = useState<Score>()
  const sounded = useRef(false)
  const [open, expand] = useState(false)
  const source = useRef(new Map<string, string>())
  useEffect(() => {
    for (const hand of hands)
      if (hand.body) {
        if (hand.body.substationId) source.current.set(hand.id, hand.body.substationId)
        else source.current.delete(hand.id)
      }
  }, [hands])
  const imagined = useMemo(() => (size ? imagine(size, drill) : null), [size, drill])
  const voices = imagined ?? hands.map((hand) => hearHand(hand, linked, source.current.get(hand.id)))
  const groups = useMemo(() => cluster(voices, grouping), [voices, grouping])
  const solo = voices.find((v) => v.slot === focus.slot)
  const selected = solo ? groups.find((g) => g.voices.includes(solo)) : groups.find((g) => g.id === focus.group)
  const scope = solo ? [solo] : (selected?.voices ?? (focus.group || focus.slot !== undefined ? [] : voices))
  const absent = scope.filter((v) => v.condition === 'missing').length
  const issues = useMemo(() => inNeed(voices), [voices])
  const visible = selected?.voices ?? voices
  const handOptions = useMemo(
    () =>
      visible.map((v) => (
        <option value={v.slot} key={v.slot}>
          {v.name} · {labels[v.condition]}
        </option>
      )),
    [visible],
  )
  const next = issues.length
    ? issues[(issues.findIndex((v) => v.slot === solo?.slot) + 1) % issues.length]
    : undefined
  const audible = score && voices.find((v) => v.slot === score.slots[score.step])
  const featured = audible ?? solo
  const attention = !size && (selected || solo) ? scope.map((v) => v.slot).join(',') : ''
  const taskCount = scope.filter((v) => !['Quiet', 'Unknown'].includes(v.task)).length
  const lost = voices.filter((v) => v.condition === 'missing').length
  const warning = scope.filter((v) => !['missing', 'calm', 'active'].includes(v.condition))
  const issue = warning[0]?.condition
  const report = warning.every((v) => v.condition === issue)
    ? issue === 'thin'
      ? 'below 500 W'
      : issue === 'visitor'
        ? 'with visitors'
        : issue === 'overload'
          ? 'short of power'
          : issue === 'damage'
            ? 'damaged'
            : 'with uncertain power'
    : 'under strain'
  const words = scope.length
    ? [
        selected && counts(scope.length, 'hand'),
        absent && absent + ' silent',
        warning.length && warning.length + ' ' + report,
        taskCount && taskCount + ' in motion',
        !absent && !warning.length && !taskCount && 'All quiet',
      ]
        .filter(Boolean)
        .join(' · ')
    : 'No hands in reach here.'
  function stop() {
    if (score || sounded.current) sound.stop(true)
    sounded.current = false
    read(undefined)
  }
  function pick(item: Pick) {
    stop()
    choose(item)
    const note =
      item.slot !== undefined
        ? voices.find((v) => v.slot === item.slot)
        : groups.find((g) => g.id === item.group)?.lead
    if (note && h.active) {
      sounded.current = true
      sound.play(note.sound, note.slot, true, 0.6)
      if (h.mix.voice)
        sound.say(
          [size && 'Rehearsal', note.name, labels[note.condition], note.component].filter(Boolean).join('. '),
        )
    }
  }
  function changeSize(n: Scale) {
    pick({})
    resize(n)
    practice('clear')
    expand(false)
  }
  function challenge(plan: Drill) {
    pick({})
    practice(plan === drill ? 'clear' : plan)
  }
  function begin() {
    if (score) return stop()
    if (!scope.length) return
    if (sounded.current) stop()
    if (h.scanning) h.stop()
    h.enable()
    read({ slots: sweep(groups, selected, solo).map((v) => v.slot), step: 0 })
  }
  useEffect(() => {
    sound.attend(attention ? attention.split(',').map(Number) : [])
  }, [attention])
  useEffect(() => {
    const hide = () => {
      if (document.hidden) {
        read(undefined)
        sound.stop(true)
      }
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      sound.attend([])
      sound.stop(true)
    }
  }, [])
  useEffect(() => {
    if (!score) return
    if (!h.active || h.scanning) return stop()
    if (audible) sound.play(audible.sound, audible.slot, true, 0.72)
    const delay = Math.max(1180, Math.ceil(1120 / (h.mix.pitch || 1)))
    const t = window.setTimeout(
      () => read(score.step + 1 < score.slots.length ? { ...score, step: score.step + 1 } : undefined),
      delay,
    )
    return () => window.clearTimeout(t)
  }, [score, h.active, h.scanning])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        begin()
      }
      if (e.key.toLowerCase() === 'f' && next) {
        e.preventDefault()
        pick({ slot: next.slot })
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  const title = size ? 'Imagine' : linked ? 'I inhabit' : 'I sense'
  const live = voices.length - lost
  const label = featured && labels[featured.condition]
  const mode = size ? 'Rehearsal · imagined hands' : linked ? 'Linked hands' : 'Public chorus'
  return (
    <section className="vs-room" data-mode={size ? 'rehearsal' : 'actual'} aria-label="The whole field">
      <div className="vs-top">
        <div>
          <div className="be-brow">
            <i />
            {mode}
          </div>
          <h1>
            {title} <em>{size || live}</em> {size || live !== 1 ? 'hands' : 'hand'}.
          </h1>
        </div>
        <div className="vs-sizes" role="group" aria-label="Scale">
          {sizes.map((n) => (
            <button
              key={n}
              aria-label={n ? 'Imagine ' + n : 'Return to current hands'}
              aria-pressed={size === n}
              onClick={() => changeSize(n)}
            >
              {n || 'Now'}
            </button>
          ))}
        </div>
      </div>
      <VastCanvas
        groups={groups}
        lens={{ group: selected?.id, slot: solo?.slot }}
        quiet={quiet}
        highlight={featured?.slot}
        choose={pick}
      />
      <div className="vs-focus" aria-live="polite" aria-atomic="true">
        {featured ? (
          <div style={{ '--signal': colors[featured.condition] } as CSSProperties}>
            <p>
              {score && (
                <small>
                  {score.step + 1} / {score.slots.length}
                </small>
              )}{' '}
              {featured.name} <span>·</span> <strong>{label}</strong>
            </p>
            <div>
              {[
                size && 'Rehearsal',
                marker(featured.slot),
                featured.task !== 'Quiet' && featured.task !== 'Unknown' && featured.task,
                featured.margin !== undefined && margin(featured.margin),
                featured.component,
                !size &&
                  linked &&
                  featured.id &&
                  being.self.roles[featured.id] &&
                  vocation[being.self.roles[featured.id]],
                featured.condition === 'missing' && featured.supply && 'Last source ' + featured.supply,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>
        ) : (
          <div>
            <p>
              {selected?.name || 'All directions'} <span>·</span> {words}
            </p>
            <div>
              {!voices.length
                ? 'Waiting for the first signal.'
                : size
                  ? 'These hands are imagined. Existing duties continue.'
                  : 'Touch a light to feel a hand. Follow a diamond into its group.'}
            </div>
          </div>
        )}
      </div>
      <div className="vs-bottom">
        <div className="vs-pickers">
          <label className="vs-choice">
            <span>Group by</span>
            <select
              aria-label="Group by"
              value={grouping}
              onChange={(e) => {
                pick({})
                groupBy(e.target.value as Grouping)
              }}
            >
              <option value="bearing">Bearing</option>
              <option value="supply">Supply</option>
              <option value="work">Work</option>
            </select>
            <ChevronDown size={15} />
          </label>
          <label className="vs-choice">
            <select
              aria-label="Focus group"
              value={selected?.id ?? focus.group ?? ''}
              onChange={(e) => pick({ group: e.target.value || undefined })}
            >
              <option value="">Every group</option>
              {!selected && focus.group && <option value={focus.group}>Now empty</option>}
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} · {g.voices.length}
                </option>
              ))}
            </select>
            <ChevronDown size={15} />
          </label>
          <label className="vs-choice">
            <select
              aria-label="Focus hand"
              value={solo?.slot ?? ''}
              onChange={(e) => pick(e.target.value === '' ? { group: selected?.id } : { slot: +e.target.value })}
            >
              <option value="">All hands</option>
              {handOptions}
            </select>
            <ChevronDown size={15} />
          </label>
        </div>
        <div className="vs-actions">
          <button
            title="Hear up to eight bearings [Space]"
            className="be-button vs-hear"
            disabled={!scope.length && !score}
            onClick={begin}
          >
            {score ? <Pause size={17} /> : <AudioLines size={17} />}
            {score ? 'Stop sweep' : solo ? 'Hear this hand' : 'Hear the sweep'}
          </button>
          <button
            title="Focus the next hand needing attention [F]"
            className="be-button"
            disabled={!next}
            onClick={() => next && pick({ slot: next.slot })}
          >
            <Crosshair size={16} />
            Find strain · {issues.length}
          </button>
          {linked && !size && (
            <button className="be-button" onClick={() => expand(!open)} aria-expanded={open}>
              <Settings2 size={16} />
              Calling
            </button>
          )}
        </div>
      </div>
      {size !== 0 && (
        <div className="vs-drills">
          <span>
            <Waves size={16} /> Rehearse a loss
          </span>
          <button aria-pressed={drill === 'silence'} onClick={() => challenge('silence')}>
            Cut one signal
          </button>
          <button aria-pressed={drill === 'strain'} onClick={() => challenge('strain')}>
            Starve a branch
          </button>
          {drill !== 'clear' && (
            <button onClick={() => challenge('clear')}>
              <RotateCcw size={14} />
              Restore
            </button>
          )}
        </div>
      )}
      {linked && <CallingControl being={being} voices={size ? [] : scope} open={!size && open} />}
    </section>
  )
}
