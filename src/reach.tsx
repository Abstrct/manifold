import { useEffect, useRef, useState, type PointerEvent as Pointer } from 'react'
import {
  AudioLines,
  X,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Pickaxe,
  Layers3,
  Shield,
  Orbit,
  Hand as Palm,
  CircleDashed,
  ChevronDown,
  Radio,
  Headphones,
  TimerReset,
  ChevronLeft,
  ChevronRight,
  OctagonX,
  MoveUpRight,
  Activity,
  Repeat2,
} from 'lucide-react'
import { useMind } from './model'
import { localVoice, marker, sound } from './hearing'
import { Organ } from './reach-organ'
import { captureReach, commitReach, cancelReach, type ReachScope } from './reach-order'
import { liveHands, project, rehearse } from './reach-model'
import { verbs, type Verb, type Scene, type Hand } from './reach-types'
import {
  answers,
  beginRun,
  watchRun,
  interruptions,
  cueAt,
  exportRun,
  firstVerb,
  labels,
  memories,
  type Choice,
  type Run,
} from './reach-practice'
import { nextSweep, type Reading } from './sensory'
import './reach.css'

const images = [Pickaxe, Layers3, Shield, Orbit]
const guide: Record<Verb, string> = {
  Extract: 'Where can I cut ore?',
  Refine: 'Where can I turn ore into Alpha?',
  Protect: 'Which fleets can still move?',
  Replicate: 'How far can my power stretch?',
}
const hint = {
  body: 'A third impact. Another body could help.',
  turn: 'Two small clicks. I need a turn.',
  supply: 'Falling pressure. I need more power.',
  unknown: 'Scattered air. I cannot tell yet.',
}
const ordinal = (n: number) => n + (['th', 'st', 'nd', 'rd'][n % 100 >= 11 && n % 100 <= 13 ? 0 : n % 10] || 'th')
type Source = 'key' | 'latched' | 'borrowed' | 'pointer'
type Drawer = 'memory' | 'senses' | 'echoes' | null
type Press = { source: Source; pointer?: number; start: number; scope?: ReachScope; until?: number }
type Props = {
  muted: boolean
  quiet: boolean
  setQuiet: (v: boolean) => void
  message: string
  rememberHand: (ids: string[]) => void
}
function sweepRows(scene: Scene, hands: Hand[]): Reading[] {
  return hands.map(({ name, slot, id, state }) => {
    const common = { id, name, slot, height: 0 }
    if (scene === 'body')
      return { ...common, kind: 'fleet', priority: 38, detail: 'Patrol holding. No spare ship.' }
    if (scene === 'supply' && slot % 2 === 0)
      return { ...common, kind: 'power', priority: 75, detail: 'At reserve.' }
    if (scene === 'turn' && slot === 2)
      return { ...common, kind: 'refine', priority: 40, detail: 'Awaiting a turn.' }
    if (state === 'working') return { ...common, kind: 'mine', priority: 40, detail: 'Extracting ore.' }
    return { ...common, kind: 'ready', priority: 15, detail: 'Powered.' }
  })
}
export default function Reach({ muted, quiet, setQuiet, message, rememberHand }: Props) {
  const m = useMind(),
    h = m.hearing,
    { mix } = h
  const [verb, choose] = useState<Verb>('Extract')
  const [scene, stage] = useState<Scene>('live')
  const [drawer, show] = useState<Drawer>(null)
  const [slot, focus] = useState(-1)
  const [run, study] = useState<Run | null>(null)
  const [spoken, caption] = useState('')
  const [now, tick] = useState(Date.now)
  const [epoch, restart] = useState(Date.now)
  const [recall, recite] = useState('')
  const press = useRef<Press | null>(null)
  const [held, hold] = useState(false)
  const [until, borrow] = useState(0)
  const [notice, note] = useState('')
  const [reported, report] = useState(false)
  const [frozen, freeze] = useState<number | null>(null)
  const drawerClose = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (drawer) drawerClose.current?.focus()
    else if (trigger.current) {
      trigger.current.focus({ preventScroll: true })
      trigger.current = null
    }
  }, [drawer])
  const [cycle, pulse] = useState(0)
  const elapsed = (frozen ?? Math.max(0, now - epoch)) / 1000
  const exercise = run?.rounds[run.answers.length - (run.reveal ? 1 : 0)]
  const blind = !!run && !run.reveal
  const vigilance = exercise?.method === 'watch'
  const options: readonly Choice[] = vigilance ? interruptions : answers
  const sweep = blind && exercise?.method === 'sweep'
  const live = scene === 'live'
  const linked = live && m.own && !m.preview
  const imagined = until > 0
  const memory = !live ? rehearse(scene, verb, elapsed) : null
  // A new profile may have arrived between animation ticks.
  const observed = Date.now()
  const hands = memory?.hands ?? liveHands(m, verb, observed)
  const selected = hands.find((p) => p.slot === slot)
  const first = selected || hands.find((p) => p.state !== 'lost') || hands[0]
  const forecast = memory?.projection ?? project(m, verb, first?.slot ?? 0, observed)
  const answered = live && hands.length === 33 && hands.some((h) => h.slot === 32 && h.state !== 'lost')
  const next = ordinal(hands.length + 1)
  const contact = hands.filter((p) => p.state !== 'lost').length
  const count = (s: Hand['state']) => hands.filter((p) => p.state === s).length
  const scope = press.current?.scope
  const directable = !!(held && scope?.ids.length && linked && !imagined)
  const age = now - (press.current?.start ?? now)
  const cue = cueAt(scene, elapsed)
  const surprise = h.watch?.history[0]
  const [faint, fade] = useState(false)
  useEffect(() => {
    fade(false)
    if (!surprise) return
    const timer = window.setTimeout(() => fade(true), 5500)
    return () => clearTimeout(timer)
  }, [surprise])
  const alarm = h.caption && h.caption.priority >= 70 ? h.caption : null
  const signal = alarm
    ? 'Live · ' + alarm.name + ' · ' + alarm.detail
    : notice ||
      message ||
      recall ||
      (blind
        ? spoken
        : cue?.detail ||
          (!live ? '' : surprise && !faint ? surprise.name + ' · ' + surprise.detail : h.caption?.detail))
  const endOfRun = !!run && run.answers.length === run.rounds.length
  useEffect(() => {
    if (!recall) return
    const timer = window.setTimeout(() => recite(''), 4200)
    return () => clearTimeout(timer)
  }, [recall])
  function describe() {
    if (blind || alarm) return
    const subject = imagined
      ? forecast.title + '. ' + forecast.detail
      : selected
        ? selected.name + '. ' + selected.detail
        : cue?.detail ||
          verb +
            '. ' +
            contact +
            ' of ' +
            hands.length +
            ' in contact. ' +
            count('working') +
            ' moving. ' +
            count('waiting') +
            ' waiting.'
    recite(subject)
    if (!muted) {
      h.patch({ active: true, voice: true })
      if (!sound.say(subject)) recite('A local English voice is unavailable.')
    }
  }
  function wake() {
    if (!muted && !mix.active) h.enable()
  }
  function toggleSound() {
    if (mix.active) h.patch({ active: false })
    else h.enable()
  }
  function disarm() {
    const p = press.current
    if (p?.scope) {
      cancelReach(p.scope)
      p.scope = undefined
    }
  }
  function release(quietly = false) {
    disarm()
    press.current = null
    hold(false)
    borrow(0)
    recite('')
    sound.releaseReach(quietly)
  }
  function start(source: Source, pointer?: number) {
    if (press.current || sweep || drawer || document.hidden) return
    const start = Date.now()
    wake()
    const decision =
      linked && source !== 'borrowed' && (verb === 'Extract' || verb === 'Refine')
        ? captureReach(m, verb, true)
        : undefined
    press.current = { source, pointer, start, scope: decision }
    tick(start)
    hold(true)
    note('')
    report(false)
  }
  function imagine() {
    if (drawer || sweep) return
    if (press.current?.until) {
      if (press.current.source === 'borrowed') release()
      else {
        press.current.until = undefined
        borrow(0)
      }
      return
    }
    if (!press.current) start('borrowed')
    const p = press.current
    if (!p) return
    disarm()
    const at = Date.now()
    p.until = at + 10000
    tick(at)
    borrow(p.until)
    report(true)
    if (linked) rememberHand(m.identities.map((i) => i.playerId))
  }
  function command() {
    const p = press.current
    if (!p?.scope || p.until || !linked || run || document.hidden || Date.now() - p.start < 500) return
    const target = p.scope
    p.scope = undefined
    const result = commitReach(m, target, verb, true)
    note(result.message)
    if (!alarm) sound.say(result.message)
  }
  function halt() {
    release(true)
    m.stopAll()
    note('I stopped all unsent work.')
  }
  function change(v: Verb) {
    if (blind || v === verb) return
    disarm()
    choose(v)
    note('')
    report(false)
    recite('')
  }
  function probe(i: number) {
    if (blind) return
    const b = hands.find((p) => p.slot === i)
    if (!b) return
    focus(i)
    report(false)
    note('')
    if (mix.active && !alarm) {
      const danger = b.state === 'lost' || b.state === 'visitor' || b.state === 'power' || b.state === 'charge'
      if (danger) sound.reachEvent(b.state as 'lost' | 'visitor' | 'power' | 'charge', i)
      else
        sound.play(
          b.state === 'working'
            ? verb === 'Refine'
              ? 'refine'
              : verb === 'Protect'
                ? 'raid'
                : 'mine'
            : b.state === 'credited'
              ? 'done'
              : b.state === 'blocked'
                ? 'stalled'
                : 'bearing',
          i,
        )
      sound.say(b.name + '. ' + b.detail)
    }
  }
  function step(d: number) {
    const index = hands.findIndex((p) => p.slot === slot)
    if (hands.length)
      probe(hands[index === -1 ? (d > 0 ? 0 : hands.length - 1) : (index + d + hands.length) % hands.length].slot)
  }
  function open(which: Drawer) {
    if (which && !drawer && document.activeElement instanceof HTMLElement)
      trigger.current = document.activeElement
    release(true)
    if (blind) study((r) => (r ? { ...r, paused: true } : null))
    show(which === drawer ? null : which)
  }
  function move(to: Scene) {
    release(true)
    show(null)
    focus(-1)
    report(false)
    note('')
    caption('')
    stage(to)
    choose(firstVerb(to))
    const at = Date.now()
    restart(at)
    tick(at)
    study(null)
    freeze(null)
  }
  function drill(r: Run) {
    const phase = r.rounds[r.answers.length]
    move(phase.expected === 'steady' ? 'late' : phase.expected)
    study({ ...r, start: performance.now(), reveal: false, paused: false })
    freeze(phase.expected === 'late' ? 6500 : phase.expected === 'steady' ? 10000 : 0)
    if (phase.method === 'watch') {
      choose('Protect')
      // The visible question and its tactile transcription are one frame.
      const expected = phase.expected
      caption(
        expected === 'steady'
          ? '·   ·   ·'
          : expected === 'late'
            ? '·   ·   ○'
            : expected === 'lost'
              ? '·   ×   ×'
              : '·   ↗   !',
      )
    }
    pulse((v) => v + 1)
    wake()
    if (phase.method === 'reach') {
      const start = Date.now()
      press.current = { source: 'borrowed', start, until: start + 10000 }
      hold(true)
      borrow(start + 10000)
    }
  }
  function answer(choice: Choice) {
    if (!run || run.paused || !blind || !exercise) return
    release(true)
    const trial = {
      ...exercise,
      choice,
      elapsed: Math.round(performance.now() - run.start),
      muted: !mix.active || !mix.level,
      still: quiet,
    }
    study({ ...run, answers: [...run.answers, trial], reveal: true })
    if (mix.active && !alarm) sound.play(choice === exercise.expected ? 'yes' : 'no', 0)
    report(true)
    const response =
      (choice === exercise.expected ? 'Yes. ' : 'I needed ' + labels[exercise.expected].toLowerCase() + '. ') +
      (vigilance ? labels[exercise.expected] : forecast.title) +
      '.'
    if (mix.active && !alarm) sound.say(response)
  }
  function replay() {
    if (!run || !blind) return
    if (run.paused) return drill(run)
    if (!sweep && !vigilance) {
      release(true)
      imagine()
    }
    pulse((v) => v + 1)
  }
  const controls = {
    alarm,
    options,
    describe,
    release,
    start,
    imagine,
    command,
    halt,
    change,
    step,
    answer,
    open,
    toggleSound,
    replay,
    drawer,
    blind,
    sweep,
    run,
    drill,
    endOfRun,
  }
  const last = useRef(controls)
  last.current = controls
  useEffect(() => {
    const cancel = () => {
      last.current.release(true)
      if (last.current.blind) study((r) => (r ? { ...r, paused: true } : null))
    }
    function down(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      const f = last.current,
        k = e.key.toLowerCase()
      if (k === 'escape' && f.drawer) {
        e.preventDefault()
        f.open(null)
        return
      }
      if (k === 'x' && e.shiftKey) {
        e.preventDefault()
        if (!e.repeat) f.halt()
        return
      }
      if (k === 'm') {
        e.preventDefault()
        if (!e.repeat) f.toggleSound()
        return
      }
      if (f.drawer || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      if (e.code === 'Space') {
        e.preventDefault()
        if (!e.repeat) {
          if (f.blind) f.replay()
          else f.start('key')
        }
        return
      }
      if (k === 'enter' && press.current?.source === 'key') {
        e.preventDefault()
        if (!e.repeat) f.command()
        return
      }
      if (e.repeat || e.shiftKey) return
      if (verbs[Number(k) - 1]) {
        e.preventDefault()
        if (f.blind && f.options[Number(k) - 1]) f.answer(f.options[Number(k) - 1])
        else f.change(verbs[Number(k) - 1])
      } else if (k === 'p') {
        e.preventDefault()
        if (f.blind) f.replay()
        else f.imagine()
      } else if (k === 'v' && !f.blind) {
        e.preventDefault()
        f.describe()
      } else if (k === 'a' && !f.blind) {
        e.preventDefault()
        if (press.current) f.release()
        else f.start('latched')
      } else if (k === 'arrowright' || k === 'arrowleft') {
        e.preventDefault()
        f.step(k === 'arrowright' ? 1 : -1)
      } else if (k === 'l' && f.run) {
        e.preventDefault()
        f.replay()
      } else if (k === 'n' && f.run?.reveal && !f.endOfRun) {
        e.preventDefault()
        f.drill(f.run)
      }
    }
    function up(e: KeyboardEvent) {
      if (e.code === 'Space' && press.current?.source === 'key') {
        e.preventDefault()
        last.current.release()
      }
    }
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up, true)
    window.addEventListener('blur', cancel)
    document.addEventListener('visibilitychange', cancel)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up, true)
      window.removeEventListener('blur', cancel)
      document.removeEventListener('visibilitychange', cancel)
      const p = press.current
      if (p?.scope) cancelReach(p.scope)
      press.current = null
      sound.releaseReach(true)
    }
  }, [])
  useEffect(() => {
    const timer = window.setInterval(
      () => {
        const t = Date.now()
        if (!document.hidden) tick(t)
        if (press.current?.scope && t - press.current.start >= 20000) {
          disarm()
          note('Reach again to direct my hands.')
        }
      },
      held || !live ? 125 : 750,
    )
    return () => clearInterval(timer)
  }, [held, live])
  useEffect(() => {
    if (!until) return
    const timer = window.setTimeout(
      () => {
        const p = press.current
        if (!p || p.until !== until) return
        if (p.source === 'borrowed') last.current.release()
        else {
          p.until = undefined
          borrow(0)
        }
      },
      Math.max(0, until - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [until])
  const audioKey = hands.map((p) => p.slot + '/' + p.state + '/' + p.watts + '/' + p.steps).join(',')
  useEffect(() => {
    if (held && mix.active && press.current && hands.length) sound.reach(hands, verb, imagined, forecast.outcome)
    else sound.releaseReach(true)
  }, [held, mix.active, verb, imagined, forecast.outcome, audioKey, cycle])
  const cueKey = cue ? scene + '/' + epoch + '/' + Math.floor(elapsed / 15) + '/' + cue.at : ''
  useEffect(() => {
    if (!cue || !held || !mix.active || alarm || blind || document.hidden || frozen !== null) return
    if (cue.at !== 0 || scene !== 'handoff') sound.reachEvent(cue.kind, cue.slot)
    if (mix.voice) sound.say(cue.detail)
  }, [cueKey, held, mix.active])
  useEffect(() => {
    if (!blind || run?.paused) return
    if (vigilance) {
      const expected = exercise?.expected
      // A normal return stays very quiet. The three other events retain their own marks.
      if (!last.current.alarm && mix.active) {
        if (expected === 'steady') sound.play('beat', 6)
        else if (cue) sound.reachEvent(cue.kind, cue.slot)
      }
      return
    }
    if (!sweep) return
    let rows = sweepRows(scene, hands)
    let index = 0,
      timer = 0
    function next() {
      const row = nextSweep(rows, true, index++)
      if (!row || !last.current.sweep) return
      const ids = row.members || [row.id]
      rows = rows.filter((r) => !ids.includes(r.id))
      caption(row.name + ' · ' + row.detail)
      if (!last.current.alarm && mix.active) sound.play(row.kind, row.slot)
      if (rows.length) timer = window.setTimeout(next, 1400)
    }
    next()
    return () => window.clearTimeout(timer)
  }, [sweep, scene, cycle, mix.active, blind, vigilance, run?.paused])
  const pointerStart = (e: Pointer<HTMLButtonElement>) => {
    if (e.button !== 0 || press.current) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    start('pointer', e.pointerId)
  }
  const pointerEnd = (e: Pointer<HTMLButtonElement>) => {
    if (press.current?.pointer === e.pointerId) release(e.type === 'pointercancel')
  }
  const latch = () => (held ? release() : start('latched'))
  const pressure = hands.filter((p) => ['visitor', 'power', 'charge', 'lost', 'blocked'].includes(p.state)).length
  const countText = live ? contact + '/' + hands.length + ' in contact' : 'Rehearsal'
  const legend = live ? (m.own ? 'My bodies' : 'Observing') : blind ? 'Blind trial' : memories[scene]
  const detail = imagined || reported
  const projectionText = detail && !blind
  const score = run?.answers.filter((a) => a.expected === a.choice).length
  return (
    <div className="rch-view" data-quiet={quiet}>
      <div inert={!!drawer} className="rch-bar">
        <div className="rch-brand">
          <img src="./mark.svg" alt="" width="31" height="31" />
          <b>Manifold</b>
          <span>/</span> Reach
        </div>
        <button
          className="rch-mode"
          title="Choose live or a memory"
          aria-expanded={drawer === 'memory'}
          onClick={() => open('memory')}
        >
          {live ? <Radio size={16} /> : <TimerReset size={16} />}
          <span className={!live ? 'rch-memory-label' : ''}>{legend}</span>
          <em>{countText}</em>
          <ChevronDown size={14} />
        </button>
        <div className="rch-tools">
          <button
            className="rch-birth"
            title="First light · Birth and instinct [B]"
            aria-label="First light"
            onClick={() => m.open('birth')}
          >
            <Orbit size={18} />
            <span>First light</span>
          </button>
          <button
            title="Hearing and controls"
            aria-label="Hearing and controls"
            aria-expanded={drawer === 'senses'}
            onClick={() => open('senses')}
          >
            <SlidersHorizontal size={17} />
          </button>
          <button aria-pressed={mix.active} title="Sound [M]" aria-label="Sound" onClick={toggleSound}>
            {mix.active ? <Volume2 size={19} /> : <VolumeX size={19} />}
          </button>
          <button title="Close [Esc]" aria-label="Leave Reach" onClick={() => m.open(null)}>
            <X size={21} />
          </button>
        </div>
      </div>
      <div inert={!!drawer} className="rch-field">
        <div className="rch-figure">
          <Organ
            hands={hands}
            verb={verb}
            quiet={quiet}
            projection={forecast}
            focus={slot}
            held={held}
            phantom={imagined}
            onProbe={probe}
            imagine={blind ? replay : imagine}
            blind={blind}
          />
          {!blind && (
            <button
              className="rch-pupil"
              aria-label="Hold the core to reach"
              onPointerDown={pointerStart}
              onPointerUp={pointerEnd}
              onPointerCancel={pointerEnd}
              onLostPointerCapture={pointerEnd}
              onContextMenu={(e) => e.preventDefault()}
              onClick={(e) => {
                if (!e.detail) latch()
              }}
            />
          )}
        </div>
        <div className="rch-left">
          <div className="rch-kicker">{blind ? 'Recognition' : 'One mind'}</div>
          <h1>{blind ? 'Listen' : (hands.length || '—') + ' ' + (hands.length === 1 ? 'hand' : 'hands')}</h1>
          <p>
            {blind
              ? vigilance
                ? 'Listen for the change.'
                : sweep
                  ? 'Follow the sweep.'
                  : 'Feel the third beat.'
              : guide[verb]}
          </p>
          {!blind && (
            <div className="rch-verbs">
              {verbs.map((v, i) => {
                const Icon = images[i]
                return (
                  <button key={v} aria-pressed={verb === v} onClick={() => change(v)}>
                    <Icon size={19} />
                    {v}
                    <kbd>{i + 1}</kbd>
                  </button>
                )
              })}
            </div>
          )}
          {!blind && (
            <div className="rch-tally">
              <span>{count('working')} moving</span> <span>{count('waiting')} waiting</span>
              <span>{pressure} held</span>
              <span>{count('credited') + count('ready')} clear</span>
            </div>
          )}
          {run && (
            <div className="rch-round">
              {exercise?.method} · {run.answers.length + (run.reveal ? 0 : 1)} / {run.rounds.length}
            </div>
          )}
        </div>
        <div className="rch-right" aria-label="Body sense">
          {run ? (
            <div className="rch-trial" data-watch={vigilance}>
              <div className="rch-kicker">
                {run.reveal ? score + ' of ' + run.answers.length + ' correct' : 'Blind trial'}
              </div>
              <h2>
                {run.paused
                  ? 'Trial paused'
                  : run.reveal
                    ? vigilance
                      ? labels[exercise!.expected]
                      : forecast.title
                    : vigilance
                      ? 'What changed?'
                      : 'What do I need?'}
              </h2>
              {run.reveal ? (
                <>
                  <p>
                    {vigilance
                      ? exercise?.expected === 'steady'
                        ? 'Sable came home on time. The pulse continued.'
                        : cue?.detail
                      : forecast.detail}
                  </p>
                  <p>
                    {run.answers.at(-1)?.choice === exercise?.expected
                      ? 'I felt it.'
                      : 'I chose ' + labels[run.answers.at(-1)!.choice].toLowerCase() + '.'}{' '}
                    · {((run.answers.at(-1)?.elapsed || 0) / 1000).toFixed(1)} s
                  </p>
                  {endOfRun ? (
                    <button className="rch-outline" onClick={() => exportRun(run.answers)}>
                      Save results
                    </button>
                  ) : (
                    <button className="rch-outline" onClick={() => drill(run)}>
                      Next <kbd>N</kbd>
                    </button>
                  )}
                </>
              ) : (
                <>
                  {!run.paused &&
                    options.map((a, i) => (
                      <button key={a} className="rch-answer" onClick={() => answer(a)}>
                        <kbd>{i + 1}</kbd>
                        {labels[a]}
                      </button>
                    ))}
                  <button className="rch-link" onClick={replay}>
                    {run.paused ? 'Resume' : 'Replay'} <kbd>P</kbd>
                  </button>
                </>
              )}
              <button className="rch-link" onClick={() => move('live')}>
                End trial
              </button>
            </div>
          ) : (
            <>
              {projectionText ? (
                <>
                  <div className="rch-kicker">
                    <CircleDashed size={14} />
                    {imagined
                      ? 'Imagining · ' + Math.max(1, Math.ceil((until - now) / 1000)) + ' s'
                      : 'A possible future'}
                  </div>
                  <h2>{forecast.title}</h2>
                  <p>{forecast.detail}</p>
                  <p className="rch-other">{forecast.alternative}</p>
                </>
              ) : selected ? (
                <>
                  <div className="rch-kicker">
                    <Activity size={14} />
                    {selected.state} · {marker(selected.slot)}
                  </div>
                  <h2>{selected.name}</h2>
                  <p>{selected.detail}</p>
                  <div className="rch-step">
                    <button aria-label="Previous hand" onClick={() => step(-1)}>
                      <ChevronLeft size={16} />
                    </button>
                    <button aria-label="All hands" onClick={() => focus(-1)}>
                      All hands
                    </button>
                    <button aria-label="Next hand" onClick={() => step(1)}>
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </>
              ) : answered ? (
                <>
                  <div className="rch-kicker">
                    <Orbit size={14} />
                    First light
                  </div>
                  <h2>The 33rd</h2>
                  <p>Two knocks. A third meets them on my left. The next space opens.</p>
                  <button className="rch-link" onClick={() => m.open('hunger')}>
                    Feel the 34th <MoveUpRight size={14} />
                  </button>
                  <button className="rch-link" onClick={() => m.open('birth')}>
                    Relive first light <MoveUpRight size={14} />
                  </button>
                </>
              ) : (
                <>
                  <div className="rch-kicker">
                    <CircleDashed size={14} />
                    Empty bearing
                  </div>
                  <h2>The {next}</h2>
                  <p>Two pulses draw me in. A third should meet them. I feel the space it leaves.</p>
                </>
              )}
              <button className="rch-outline" aria-pressed={imagined} onClick={imagine}>
                <CircleDashed size={16} />
                {imagined ? 'Let go' : answered ? 'Imagine the 34th' : 'Imagine · 10 s'}
                <kbd>P</kbd>
              </button>
              {projectionText ? (
                <button
                  className="rch-link"
                  onClick={() => {
                    if (imagined) imagine()
                    report(false)
                  }}
                >
                  Return to the present
                </button>
              ) : (
                <button className="rch-link" onClick={() => open('memory')}>
                  <Repeat2 size={15} />
                  Rehearse a memory
                </button>
              )}
              {linked && reported && !imagined && (
                <button className="rch-link" onClick={() => m.open(hands.length === 32 ? 'birth' : 'replicate')}>
                  Replicate <MoveUpRight size={14} />
                </button>
              )}
            </>
          )}
        </div>
      </div>
      <div inert={!!drawer} className="rch-bottom">
        <div className="rch-action">
          {run ? (
            <div className="rch-run">
              {run.reveal
                ? endOfRun
                  ? 'Trials complete'
                  : 'Next trial · N'
                : vigilance
                  ? 'Watch · Listen for an interruption'
                  : sweep
                    ? 'Sweep · Listen for the group'
                    : 'Reach · Listen for the missing beat'}
            </div>
          ) : (
            <>
              <button
                className="rch-hold"
                aria-pressed={held}
                onPointerDown={pointerStart}
                onPointerUp={pointerEnd}
                onPointerCancel={pointerEnd}
                onLostPointerCapture={pointerEnd}
                onContextMenu={(e) => e.preventDefault()}
                onClick={(e) => {
                  if (!e.detail) latch()
                }}
              >
                <Palm size={20} />
                {held ? 'Reaching' : 'Hold to reach'}
                <kbd>Space</kbd>
              </button>
              <button className="rch-lock" aria-pressed={press.current?.source === 'latched'} onClick={latch}>
                {held ? 'Release' : 'Hands-free'}
                <kbd>A</kbd>
              </button>
              {directable && (
                <button className="rch-direct" disabled={age < 500} onClick={command}>
                  {verb} · {scope!.ids.length}
                  {press.current?.source === 'key' && <kbd>Enter</kbd>}
                </button>
              )}
            </>
          )}
        </div>
        <div className="rch-caption" role="status">
          {alarm || notice || message || (mix.captions && signal)
            ? signal
            : blind
              ? 'Choose by feel.'
              : held
                ? imagined
                  ? hint[forecast.outcome]
                  : scope?.reason ||
                    (answered ? 'Two pulses. A third answers on my left.' : 'Two pulses. The third is missing.')
                : live && !contact
                  ? 'Listening for fresh readings. Rehearsals are available.'
                  : muted
                    ? 'Sound muted · M to listen.'
                    : !mix.active
                      ? 'Headphones on. Reach to wake sound.'
                      : live
                        ? 'Touch a hand to hear it more closely.'
                        : frozen !== null
                          ? 'Memory held still.'
                          : 'Reconstructed memory · 15 second loop.'}
        </div>
      </div>
      <div inert={!!drawer} className="rch-foot">
        <button aria-label="Listen for surprise" onClick={() => open('echoes')}>
          <AudioLines size={17} />
          <span>Listen for surprise</span>
        </button>
        {!live && !run ? (
          <>
            <button
              onClick={() => {
                if (frozen !== null) restart(Date.now() - frozen)
                freeze(frozen === null ? now - epoch : null)
              }}
            >
              {frozen !== null ? 'Resume' : 'Freeze'}
            </button>
            <button onClick={() => move('live')}>Return live</button>
          </>
        ) : (
          <>
            <button onClick={() => m.open('chorus')}>
              Chorus <kbd>J</kbd>
            </button>
            {m.own && (
              <button title="Stop all unsent work [Shift X]" onClick={halt}>
                <OctagonX size={15} />
                Stop all
              </button>
            )}
          </>
        )}
      </div>
      {drawer && (
        <div className="rch-shade" onClick={() => open(null)}>
          <div
            className="rch-sheet"
            role="region"
            aria-label="Reach controls"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="rch-sheetbar">
              <span className="rch-kicker">Manifold / Reach</span>
              <button ref={drawerClose} onClick={() => open(null)} aria-label="Close controls">
                <X size={19} />
              </button>
            </div>
            {drawer === 'memory' ? (
              <>
                <h2>Borrow a memory</h2>
                <p>Reconstructed moments, fifteen seconds each. No orders leave a memory.</p>
                <button className="rch-option" onClick={() => move('live')}>
                  <Radio size={17} /> Here and now <small>{m.own ? 'Linked' : 'Observe'}</small>
                </button>
                <div className="rch-options">
                  {(Object.keys(memories) as Scene[]).slice(1).map((k) => (
                    <button className="rch-option" key={k} aria-pressed={scene === k} onClick={() => move(k)}>
                      {memories[k]}
                    </button>
                  ))}
                </div>
                <h3>Blind trial</h3>
                <p>Six choices. Two ways to listen. Choose which comes first. Save your results at the end.</p>
                <div className="rch-options">
                  <button className="rch-option" onClick={() => drill(beginRun('reach'))}>
                    Reach first
                  </button>
                  <button className="rch-option" onClick={() => drill(beginRun('sweep'))}>
                    Sweep first
                  </button>
                </div>
              </>
            ) : drawer === 'echoes' ? (
              <>
                <h2>Listen for surprise</h2>
                <p>
                  I learn repeated departures and production. After two flights, I can hear a late return. A lost
                  hand or a visitor always breaks through.
                </p>
                <button className="rch-option" aria-pressed={h.predict} onClick={() => h.setPredict(!h.predict)}>
                  Settle familiar sounds <small>{h.predict ? 'On' : 'Off'}</small>
                </button>
                <p>{h.watch?.settled || 0} familiar signals quieted since I began listening.</p>
                <h3>Hear a memory</h3>
                <div className="rch-options">
                  {(['late', 'visitor', 'lost', 'handoff'] as const).map((k) => (
                    <button className="rch-option" key={k} onClick={() => move(k)}>
                      {memories[k]}
                    </button>
                  ))}
                </div>
                <h3>Test my attention</h3>
                <p>Four hidden moments. On time, late, lost or a visitor. Use keys 1 to 4 to answer.</p>
                <button className="rch-option" onClick={() => drill(watchRun())}>
                  Blind watch
                </button>
                <h3>What changed here</h3>
                {!h.watch?.history.length && <p>Still learning this watch.</p>}
                {h.watch?.history.map((event, i) => (
                  <button
                    className="rch-event"
                    key={i}
                    onClick={() => {
                      wake()
                      sound.reachEvent(event.kind, event.slot)
                      if (!alarm) sound.say(event.name + '. ' + event.detail)
                    }}
                  >
                    {event.name} · {event.detail}
                  </button>
                ))}
              </>
            ) : (
              <>
                <h2>Feel by ear</h2>
                <p>
                  Hold the amber core or Space. A sustains the gesture. Releasing is harmless. Use ← and → to feel
                  individual hands. V enables a local voice and reads the current sensation.
                </p>
                <p>P borrows the next hand for ten seconds. The missing beat becomes an answer.</p>
                <div className="rch-ear">
                  {answers.map((a) => (
                    <button key={a} onClick={() => move(a)}>
                      {hint[a]}
                    </button>
                  ))}
                  <span>{hint.unknown}</span>
                </div>
                <label className="rch-level">
                  <Headphones size={18} />
                  Volume
                  <input
                    aria-label="Volume"
                    type="range"
                    min="0"
                    max="1"
                    step=".01"
                    value={mix.level}
                    onChange={(e) => {
                      const level = +e.target.value
                      h.patch({ level, active: !!level })
                    }}
                  />
                </label>
                <div className="rch-options">
                  {(['mono', 'haptics', 'captions', 'voice'] as const).map((k) => (
                    <button
                      key={k}
                      className="rch-option"
                      aria-pressed={mix[k]}
                      onClick={() => h.patch({ [k]: !mix[k] })}
                    >
                      {k === 'voice' ? 'Local voice' : k}
                      <small>{mix[k] ? 'On' : 'Off'}</small>
                    </button>
                  ))}
                  <button className="rch-option" aria-pressed={quiet} onClick={() => setQuiet(!quiet)}>
                    Stillness <small>{quiet ? 'On' : 'Off'}</small>
                  </button>
                  <button className="rch-option" onClick={() => m.open('dream')}>
                    Dreaming <kbd>Z</kbd>
                  </button>
                  <button className="rch-option" onClick={() => m.open('listen')}>
                    Listening room <MoveUpRight size={15} />
                  </button>
                </div>
                {mix.voice && !localVoice() && <p>No local English voice detected.</p>}
                {mix.haptics && !navigator.vibrate && <p>This device has no vibration control.</p>}
                <h3>Give a duty</h3>
                <p>
                  On linked hands, hold Extract or Refine for half a second, then press Enter while holding Space
                  or tap the lit duty. One window only. A new verb or a preview disarms the gesture. Shift + X
                  stops unsent work.
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
