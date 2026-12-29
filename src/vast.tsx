import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  AudioLines,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Orbit,
  Pause,
  RotateCcw,
  Settings2,
  Waves,
} from 'lucide-react'
import type { Being } from './being'
import { sound } from './hearing'
import { marker } from './sonify'
import { callings, maxHands, vocation, type Calling } from './will'
import { useConstellation } from './vast-memory'
import { Constellation } from './vast-constellation'
import { additions, compare, groupOf, held, members, type Passage, type Star } from './vast-stars'
import { VastCanvas } from './vast-canvas'
import {
  applyCalling,
  callingScope,
  cluster,
  colors,
  hearField,
  nearby,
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
type Pick = { group?: string; slot?: number; subject?: string }
type Score = { blocks: Passage[]; part: number; step: number; saved?: Star[] }
const faded = (v: Voice): Voice => ({
  slot: v.slot,
  pan: v.pan,
  depth: v.depth,
  condition: 'missing',
  task: 'Unknown',
  sound: 'lost',
  name: 'Hand ' + (v.slot + 1),
})
const sizes: Scale[] = [0, 128, 512, 1024]
const counts = (n: number, unit: string) => n + ' ' + unit + (n === 1 ? '' : 's')
const margin = (n: number) =>
  Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 3 }) + (n < 0 ? ' W short' : ' W free')

function CallingControl({
  being,
  voices,
  open,
  caption,
}: {
  being: Being
  voices: Voice[]
  open: boolean
  caption: string
}) {
  const { self, adjust } = being
  const [choice, setChoice] = useState<Calling | ''>('mine')
  const [last, setLast] = useState<Change[]>()
  const [message, report] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [open])
  if (!open) return null
  const { eligible, silent, outside } = callingScope(
    voices,
    being.m.identities.map((i) => i.playerId),
    maxHands,
  )
  const changes = prepareCalling(eligible, self.roles, choice || undefined)
  const same = eligible.length - changes.length
  const over = Object.keys(applyCalling(self.roles, changes)).length > maxHands
  function save(rows: Change[], undo = false) {
    let accepted = false
    adjust((prev) => {
      if (rows.some((r) => prev.roles[r.id] !== (undo ? r.after : r.before))) return {}
      const roles = applyCalling(prev.roles, rows, undo)
      if (Object.keys(roles).length > maxHands) return {}
      accepted = true
      return { roles }
    })
    if (!accepted) report('My callings changed elsewhere. Choose again.')
    return accepted
  }
  function apply() {
    if (!changes.length || over || !save(changes)) return
    setLast(changes)
    report(counts(changes.length, 'calling') + ' changed for the next watch.')
  }
  function undo() {
    if (!last) return
    const live = new Set(being.hands.filter((h) => h.body?.id === h.id).map((h) => h.id))
    const recover = last.filter((row) => live.has(row.id) && self.roles[row.id] === row.after)
    if (Object.keys(applyCalling(self.roles, recover, true)).length > maxHands) {
      report('I have no room to restore those callings.')
      return
    }
    if (recover.length && !save(recover, true)) return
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
        <p>{caption} · next Instinct watch</p>
        <span>
          {changes.length} of {voices.length} would change. {!!silent && silent + ' silent. '}
          {!!outside && outside + ' outside the first ' + maxHands + ' linked hands. '}
          {!!same && same + (same === 1 ? ' already matches. ' : ' already match. ')}
          Existing work continues. Safety holds take priority.
        </span>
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

type Props = { being: Being; quiet: boolean }
export default function Vast(props: Props) {
  const { linked, m } = props.being
  const owner = linked && !m.preview ? m.identities?.[0]?.playerId || '' : ''
  // A profile change leaves no attention, playback or undo on the new mind.
  return <ScaleRoom key={owner} owner={owner} {...props} />
}

function ScaleRoom({ owner, being, quiet }: Props & { owner: string }) {
  const { linked, hands, m } = being
  const h = m.hearing
  const [size, resize] = useState<Scale>(0)
  const [drill, practice] = useState<Drill>('clear')
  const [grouping, groupBy] = useState<Grouping>('bearing')
  const [focus, choose] = useState<Pick>(() => {
    const id = being.attention?.id
    if (!id) return {}
    return { slot: hands.find((h) => h.id === id)?.slot ?? -1, subject: linked ? id : undefined }
  })
  const [score, read] = useState<Score>()
  const sounded = useRef(false)
  const [open, expand] = useState(false)
  const [show, unfold] = useState(false)
  const [notice, report] = useState('')
  const memory = useConstellation(owner)
  const real = !!owner && !size
  const source = useMemo(() => new Map<string, string>(), [owner])
  const prior = useRef<Voice[]>([])
  useEffect(() => {
    for (const hand of hands)
      if (hand.body?.id === hand.id) {
        if (hand.body.substationId) source.set(hand.id, hand.body.substationId)
        else source.delete(hand.id)
      }
  }, [hands, source])
  const imagined = useMemo(() => (size ? imagine(size, drill) : null), [size, drill])
  const voices = imagined ?? hearField(hands, linked, source, prior.current)
  if (!imagined) prior.current = voices
  const groups = useMemo(() => cluster(voices, grouping), [voices, grouping])
  const at = useMemo(() => new Map(voices.map((v) => [v.slot, v])), [voices])
  const present = (v: Voice) => {
    const current = at.get(v.slot)
    return current?.subject === v.subject ? current : undefined
  }
  const kept = useMemo(() => (real ? members(memory.stars, voices) : []), [real, memory.stars, voices])
  const stars = useMemo(() => groupOf(kept), [kept])
  const together = real && focus.group === held
  const selected = together ? stars : groups.find((g) => g.id === focus.group)
  const visible = selected?.voices ?? (focus.group ? [] : voices)
  const solo = visible.find((v) => v.slot === focus.slot && (!focus.subject || focus.subject === v.subject))
  // A disappearing member may narrow a selection, never broaden it.
  const scope = solo ? [solo] : focus.slot !== undefined ? [] : visible
  const absent = scope.filter((v) => v.condition === 'missing').length
  const search = together ? (stars?.voices ?? []) : voices
  const issues = useMemo(() => inNeed(search), [search])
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
  const block = score?.blocks[score.part]
  const cue = score && block?.voices[score.step]
  const comparing = !!score && score.blocks.length > 1
  const changed = !!score?.saved && score.saved !== memory.stars
  const audible = cue && (block?.memory ? cue : (present(cue) ?? faded(cue)))
  const featured = score ? audible : solo
  const movable = visible.length > 1 || (!solo && visible.length > 0)
  const attention =
    !size && (block ? !block.memory : !!(selected || solo))
      ? (block?.voices ?? scope)
          .filter((v) => {
            const current = present(v)
            return current && current.condition !== 'missing'
          })
          .map((v) => v.slot)
          .join(',')
      : ''
  const taskCount = scope.filter((v) => !['Quiet', 'Unknown'].includes(v.task)).length
  const lost = voices.filter((v) => v.condition === 'missing').length
  const warning = scope.filter((v) => !['missing', 'calm', 'active'].includes(v.condition))
  const issue = warning[0]?.condition
  const detail = warning.every((v) => v.condition === issue)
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
        warning.length && warning.length + ' ' + detail,
        taskCount && taskCount + ' in motion',
        !absent && !warning.length && !taskCount && 'All quiet',
      ]
        .filter(Boolean)
        .join(' · ')
    : 'No hands in reach here.'
  const plan = real && show ? additions(memory.stars, scope, Date.now()) : undefined
  // Keep the remembered comparison available when the selected group's
  // membership exactly matches the constellation.
  const elsewhere =
    !together &&
    !!(solo || selected) &&
    !!scope.length &&
    (scope.length !== kept.length || scope.some((v) => !kept.some((m) => m.now === v)))
  const caption = !scope.length ? 'Out of reach' : (solo?.name ?? selected?.name ?? 'Whole field')
  function stop() {
    if (score || sounded.current) sound.stop(true)
    sounded.current = false
    read(undefined)
  }
  function pick(item: Pick) {
    stop()
    report('')
    const list = item.group === held ? stars : groups.find((g) => g.id === item.group)
    const note = item.slot !== undefined ? (list?.voices ?? voices).find((v) => v.slot === item.slot) : list?.lead
    choose({ ...item, subject: item.slot !== undefined ? note?.subject : undefined })
    if (!size && item.slot !== undefined && note) {
      const seen = hands.find((h) => h.slot === item.slot)
      if (seen && (!linked || seen.id === note.subject)) being.fix?.(seen.id)
    }
    if (note && h.active) {
      sounded.current = true
      sound.play(note.sound, note.slot, true, 0.6)
      if (h.mix.voice)
        sound.say(
          [size && 'Rehearsal', note.name, labels[note.condition], note.component].filter(Boolean).join('. '),
        )
    }
  }
  function feel(slot: number) {
    const group = selected?.voices.some((v) => v.slot === slot) ? selected.id : undefined
    pick({ slot, group })
  }
  function move(direction: -1 | 1) {
    const v = nearby(visible, solo?.slot, direction)
    if (v) feel(v.slot)
  }
  function changeSize(n: Scale) {
    pick({})
    resize(n)
    practice('clear')
    expand(false)
    unfold(false)
  }
  function challenge(plan: Drill) {
    pick({})
    practice(plan === drill ? 'clear' : plan)
  }
  function play(blocks: Passage[]) {
    if (score) return stop()
    if (!blocks.length || blocks.some((b) => !b.voices.length)) return
    if (sounded.current) stop()
    if (h.scanning) h.stop()
    h.enable()
    read({
      blocks,
      part: 0,
      step: blocks.length > 1 ? -1 : 0,
      saved: blocks.length > 1 || together ? memory.stars : undefined,
    })
  }
  function begin() {
    if (score) return stop()
    if (scope.length) play([{ label: caption, voices: sweep(groups, selected, solo) }])
  }
  function contrast() {
    if (!real || !kept.length) return
    play(compare(kept, elsewhere ? { label: caption, voices: sweep(groups, selected, solo) } : undefined))
  }
  async function store(next: Star[], line: string) {
    if (!real) return
    stop()
    const error = await memory.save(next)
    report(error || line)
    if (!error) {
      expand(false)
      if (together && !next.length) choose({})
      else if (together && !next.some((s) => s.slot === focus.slot)) choose({ group: held })
    }
  }
  function keep() {
    if (!real) return
    unfold(true)
    const add = additions(memory.stars, scope, Date.now())
    if (add.reason || memory.issue) return report(memory.issue || add.reason)
    void store([...memory.stars, ...add.extra], counts(add.extra.length, 'hand') + ' remembered here.')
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
    if (!score || !block) return
    if (!h.active || h.scanning || changed || document.hidden) return stop()
    const intro = score.step < 0
    if (intro) {
      sound.play('bearing', score.part, true, 0.63)
      if (h.mix.voice)
        sound.say(score.part ? (block.label === 'Now' ? 'Now.' : 'Here.') : block.memory ? 'Then.' : 'Held.')
    } else if (audible) sound.play(audible.sound, audible.slot, true, block.memory ? 0.49 : 0.72)
    const delay = intro ? 960 : Math.max(1180, Math.ceil(1120 / (h.mix.pitch || 1)))
    const t = window.setTimeout(() => {
      if (score.step + 1 < block.voices.length) read({ ...score, step: score.step + 1 })
      else if (score.part + 1 < score.blocks.length) read({ ...score, part: score.part + 1, step: -1 })
      else read(undefined)
    }, delay)
    return () => window.clearTimeout(t)
  }, [score, h.active, h.scanning, changed])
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
      const k = e.key.toLowerCase()
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        begin()
      }
      if (k === 'f' && next) {
        e.preventDefault()
        feel(next.slot)
      }
      if (
        (k === 'arrowleft' || k === 'arrowright') &&
        movable &&
        !(e.target instanceof HTMLElement && e.target.closest('.be-menu'))
      ) {
        e.preventDefault()
        move(k === 'arrowleft' ? -1 : 1)
      }
      if (k === '[' || k === ']') {
        const at = groups.findIndex((g) => g.id === selected?.id)
        if (groups.length) {
          e.preventDefault()
          const start = at < 0 && k === '[' ? 0 : at
          pick({ group: groups[(start + (k === '[' ? -1 : 1) + groups.length) % groups.length].id })
        }
      }
      if (!real) return
      if (k === 'p') {
        e.preventDefault()
        keep()
      }
      if (k === 'c') {
        e.preventDefault()
        unfold(true)
        if (stars) pick({ group: held })
      }
      if (k === 'v' && kept.length) {
        e.preventDefault()
        unfold(true)
        contrast()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  const title = size ? 'Imagine' : linked ? 'I inhabit' : 'I sense'
  const live = voices.length - lost
  const label = featured && labels[featured.condition]
  const mode = size ? 'Rehearsal · imagined hands' : linked ? 'Linked hands' : 'Public chorus'
  const heldSlots = kept.filter((m) => m.located).map((m) => m.now.slot)
  const hasLight = (slot: number) => !(together || block?.memory) || heldSlots.includes(slot)
  const lit = featured && hasLight(featured.slot) && (block?.memory || !linked || size || featured.subject)
  const lens =
    comparing && block
      ? {
          held: block.memory ? heldSlots : block.voices.flatMap((v) => (present(v) ? [v.slot] : [])),
        }
      : {
          group: focus.group,
          slot: solo && hasLight(solo.slot) ? solo.slot : undefined,
          held: !scope.length ? [] : together ? (solo ? [] : heldSlots) : undefined,
        }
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
        lens={lens}
        quiet={quiet}
        highlight={lit ? featured?.slot : undefined}
        memory={block?.memory ? featured?.condition : undefined}
        choose={(target) => (target.slot === undefined ? pick({ group: target.group }) : feel(target.slot))}
      />
      <div className="vs-navigate">
        <button
          type="button"
          aria-label="Previous hand"
          title="Previous hand [←]"
          disabled={!movable}
          onClick={() => move(-1)}
        >
          <ChevronLeft size={20} />
        </button>
        <div className="vs-focus" aria-live="polite" aria-atomic="true">
          {score && block && score.step < 0 ? (
            <div>
              <p>
                {block.label} <span>·</span> {counts(block.voices.length, 'voice')}
              </p>
              <div>{score.part === 0 ? 'First pass · one tap' : 'Second pass · two taps'}</div>
            </div>
          ) : featured ? (
            <div style={{ '--signal': colors[featured.condition] } as CSSProperties}>
              <p>
                {score && block && (
                  <small>
                    {comparing && block.label + ' · '}
                    {score.step + 1} / {block.voices.length}
                  </small>
                )}{' '}
                {featured.name} <span>·</span> <strong>{label}</strong>
              </p>
              <div>
                {[
                  size && 'Rehearsal',
                  block?.memory && 'Memory',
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
                {selected?.name || (focus.group ? 'Group empty' : 'All directions')} <span>·</span> {words}
              </p>
              <div>
                {!voices.length
                  ? 'Waiting for the first signal.'
                  : size
                    ? 'These hands are imagined. Existing duties continue.'
                    : together
                      ? 'The same hands, wherever they work.'
                      : 'Touch a light to feel a hand. Follow a diamond into its group.'}
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          aria-label="Next hand"
          title="Next hand [→]"
          disabled={!movable}
          onClick={() => move(1)}
        >
          <ChevronRight size={20} />
        </button>
      </div>
      <div className="vs-bottom">
        <div className="vs-pickers">
          <label className="vs-choice">
            <span>Group by</span>
            <select
              aria-label="Group by"
              value={grouping}
              onChange={(e) => {
                stop()
                report('')
                if (!together) choose({ slot: focus.slot, subject: focus.subject })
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
              {stars && <option value={held}>Held · {stars.voices.length}</option>}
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
              value={solo?.slot ?? (focus.slot !== undefined ? 'absent' : '')}
              onChange={(e) => (e.target.value === '' ? pick({ group: selected?.id }) : feel(+e.target.value))}
            >
              <option value="">All hands</option>
              {!solo && focus.slot !== undefined && (
                <option value="absent" disabled>
                  No longer here
                </option>
              )}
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
            onClick={() => next && feel(next.slot)}
          >
            <Crosshair size={16} />
            Find strain · {issues.length}
          </button>
          {real && (
            <button
              className="be-button"
              title="My constellation [C]"
              aria-expanded={show}
              onClick={() => unfold(!show)}
            >
              <Orbit size={16} /> Constellation{kept.length ? ' · ' + kept.length : ''}
            </button>
          )}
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
      {plan && (
        <Constellation
          memory={memory}
          list={kept}
          plan={plan}
          notice={notice}
          here={caption}
          elsewhere={elsewhere}
          together={together && !solo}
          reading={comparing && block ? { label: block.label, voice: audible, memory: block.memory } : undefined}
          playing={!!score}
          keep={keep}
          store={store}
          contrast={contrast}
          pick={pick}
        />
      )}
      {linked && (
        <CallingControl being={being} voices={size ? [] : scope} open={!size && open} caption={caption} />
      )}
    </section>
  )
}
