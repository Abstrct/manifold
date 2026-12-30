import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  AudioLines,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Hand,
  Pause,
  Play,
  ScanLine,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import type { Being } from './being'
import DreamDoor from './dream-door'
import { inDaylight } from './rise'
import { dreamRoots } from './dream-archive'
import EarGuide from './ear-guide'
import { senses, type InsideSense, type InsideScene } from './inside'
import { sceneFor, nearest, stepHand, thought, titles } from './inside-lens'
import { InsideEar, type InsideCue } from './inside-ear'
import { localVoice, sound } from './hearing'
import { useFirstReach } from './first-reach'
import { FirstGuild } from './first-guild'
import { usePalm, PalmView } from './palm'
import { openingFor, type Opening } from './next-hand'
import { useCalmEar } from './carried-ear'
import type { Nursery } from './invitation'
import SecondName from './second-name'
import { useNameCall } from './named-hand'
import Grip from './grip'
import Tend from './tend-view'
import { UndertoneDoor } from './undertone-door'
import { side, taps } from './sonify'
import { paint } from './inside-field'
import './inhabit.css'

type Props = { being: Being; nursery: Nursery; quiet: boolean; message: string; toggleSound: () => void }
const label = (n: number) => String(n).padStart(2, '0')
const clocks = [0.5, 1, 2] as const
const hues = { whole: '#9bffea', hunger: '#ffbf7f', power: '#99caff', touch: '#ffc3af', absence: '#d4baff' }
const ago = (t: number) => Math.max(0, performance.now() - t)
const timbre: Record<InsideCue['kind'], string> = {
  grit: 'Cutter',
  vapor: 'Vapor',
  pressure: 'Pressure',
  contact: 'Movement',
  strain: 'Strain',
  hollow: 'Unanswered',
  quiet: 'Still',
}

function Retina({
  scene,
  press,
  pulse,
  measure,
  whole,
}: {
  scene: InsideScene
  press: (slot?: number) => void
  pulse: number
  measure: (dims: [number, number]) => void
  whole: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const target = useRef({ x: 0, y: 0 })
  const [lit, light] = useState(false)
  const data = useRef({ scene, pulse })
  const still = useRef<() => void>(() => {})
  useLayoutEffect(() => {
    data.current = { scene, pulse }
    if (scene.quiet) still.current()
  }, [scene, pulse])
  useLayoutEffect(() => {
    const el = canvas.current!,
      ctx = el.getContext('2d', { alpha: false })
    if (!ctx) return
    let id = 0,
      last = -Infinity
    const drift = { x: 0, y: 0 }
    const origin = performance.now()
    function draw(ms: number) {
      const { scene: s, pulse } = data.current
      if (document.hidden) return
      if (ms - last >= 32 && s.w > 0 && s.h > 0) {
        last = ms
        const swell = pulse ? ago(pulse) / 2150 : 2
        drift.x += 0.065 * (target.current.x - drift.x)
        drift.y += 0.065 * (target.current.y - drift.y)
        ctx!.save()
        ctx!.setTransform(el.width / s.w, 0, 0, el.height / s.h, 0, 0)
        paint(
          ctx!,
          { ...s, drift: s.quiet ? { x: 0, y: 0 } : drift, pulse: s.quiet || swell > 1 ? undefined : swell },
          s.quiet ? 0 : (ms - origin) / 1000,
        )
        ctx!.restore()
      }
      if (!s.quiet) id = requestAnimationFrame(draw)
    }
    const redraw = () => {
      cancelAnimationFrame(id)
      last = -Infinity
      if (!document.hidden) id = requestAnimationFrame(draw)
    }
    still.current = redraw
    const resize = () => {
      const { width: w, height: h } = el.getBoundingClientRect()
      if (!w || !h) return
      const d = Math.min(2, devicePixelRatio || 1, 2400 / Math.max(w, h))
      el.width = Math.round(w * d)
      el.height = Math.round(h * d)
      measure([w, h])
      redraw()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    document.addEventListener('visibilitychange', redraw)
    return () => {
      cancelAnimationFrame(id)
      observer.disconnect()
      document.removeEventListener('visibilitychange', redraw)
      still.current = () => {}
    }
  }, [scene.quiet, measure])
  const hit = (x: number, y: number) => {
    const box = canvas.current!.getBoundingClientRect()
    return nearest(scene, x - box.left, y - box.top)
  }
  return (
    <>
      <canvas
        ref={canvas}
        className="inc-sight"
        aria-hidden="true"
        style={{ cursor: lit ? 'pointer' : 'default' }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse') light(hit(e.clientX, e.clientY) != null)
          if (scene.quiet) return
          const box = e.currentTarget.getBoundingClientRect()
          target.current = {
            x: (2 * (e.clientX - box.left)) / box.width - 1,
            y: (2 * (e.clientY - box.top)) / box.height - 1,
          }
        }}
        onPointerLeave={() => {
          target.current = { x: 0, y: 0 }
          light(false)
        }}
        onClick={(e) => press(hit(e.clientX, e.clientY))}
      />
      <button
        className="inc-core"
        aria-label="Feel the whole field"
        title="Feel the whole field [Space]"
        onClick={whole}
        style={{
          left: scene.cx,
          top: scene.cy,
          width: Math.max(60, scene.radius * 0.42),
          height: Math.max(60, scene.radius * 0.42),
        }}
      />
    </>
  )
}

export default function Inhabit({ being: b, nursery, quiet, message, toggleSound }: Props) {
  const { m, hands, linked } = b
  const { hearing: h } = m
  const [ear] = useState(() => new InsideEar())
  const [cue, heard] = useState<InsideCue>()
  const manual = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  const [[w, height], size] = useState<[number, number]>([0, 0])
  const { look, fix, attention: place } = b
  useLayoutEffect(() => {
    const returned = inDaylight(
      dreamRoots(m),
      hands.map((v) => v.id),
    )
    if (returned) {
      look(returned.sense)
      fix(returned.id)
    }
  }, [])
  const sense = place.sense
  const held = hands.find((h) => h.id === place.id)
  const missing = !!place.id && !held
  const nextSlot = hands.reduce((n, h) => Math.max(n, h.slot + 1), 0)
  const focus = place.hollow ? nextSlot : (held?.slot ?? (missing ? -1 : undefined))
  function touch(slot?: number) {
    fix(hands.find((h) => h.slot === slot)?.id, slot === nextSlot)
  }
  const [pulse, flash] = useState(0)
  const [gliding, glide] = useState(false)
  const [pace, speed] = useState<(typeof clocks)[number]>(1)
  const [bare, strip] = useState(false)
  const [seen, show] = useState(!document.hidden)
  const [grip, grasp] = useState(false)
  const [tending, tend] = useState(false)
  const [guide, teach] = useState(false)
  const [expanded, expand] = useState(false)
  const controls = useRef<HTMLElement>(null)
  const [naming, name] = useState(false)
  const [seenHint, taught] = useState(false)
  const [opening, imagine] = useState<Opening>()
  const call = useNameCall(b, focus, !seen || guide || grip || tending || !!opening)
  const impulse = useFirstReach(b, nursery, imagine)
  const alert = h.caption && h.mix.captions ? h.caption : undefined
  const taking = h.scanning
  const blocked =
    taking || (h.caption?.priority ?? 0) >= 70 || !seen || guide || grip || tending || !!call.voice || !!opening
  const attention = h.caption && (taking || h.caption.priority >= 85) ? h.caption.slot : focus
  const s = sceneFor(w, height, hands, sense, attention, quiet)
  const contact = usePalm({
    scene: s,
    hearing: h,
    hands: hands.map((a) => a.id + '@' + a.slot).join('/'),
    stop: blocked || m.conductor.shift.active || !w || !height,
    engage: () => {
      glide(false)
      heard(undefined)
      ear.stop()
      taught(true)
    },
  })
  const interrupted = blocked || !!contact.palm
  const firstListen =
    m.preview &&
    !linked &&
    !seenHint &&
    !alert &&
    !interrupted &&
    !gliding &&
    sense === 'whole' &&
    focus === undefined
  const wandering = gliding && !interrupted
  const feeling =
    missing && attention === focus
      ? { lead: place.name || 'One hand', title: 'I can’t reach this hand.', detail: 'I will keep its place.' }
      : thought(s, hands, linked)
  const life =
    !opening &&
    !guide &&
    !grip &&
    !tending &&
    !gliding &&
    !taking &&
    sense === 'whole' &&
    (focus === undefined || (hands.length === 1 && held && held.id === impulse?.id)) &&
    !alert
      ? impulse
      : undefined
  // One hand can learn directly from its next real action. Keep the full
  // field a gesture away and reveal it naturally when another hand arrives.
  const solo =
    linked &&
    hands.length === 1 &&
    !expanded &&
    focus === undefined &&
    (!!life || (!hands[0].body && sense === 'whole' && !taking && !gliding))
  const more =
    hands.length >= 2 &&
    !missing &&
    !alert &&
    !interrupted &&
    !gliding &&
    !nursery.rule &&
    (!nursery.answer || hands.some((hand) => hand.id === nursery.answer?.child && !!hand.body?.planetId)) &&
    (sense === 'absence' || (sense === 'whole' && focus === undefined))
      ? openingFor(b, place.id)
      : undefined
  const waiting =
    more &&
    sense === 'whole' &&
    more.when === 'power' &&
    hands.every((h) => h.status === 'resting' && h.body?.mine.solvedToday === true)
  const absent = more && sense === 'absence' ? more : undefined
  const parent = absent && hands.find((h) => h.id === absent.id)
  const title = alert ? alert.name : (life?.title ?? feeling.title)
  const words = alert
    ? alert.detail
    : (life?.detail ??
      (waiting
        ? 'I have taken every cut. In Absence I can imagine hand ' + label(hands.length + 1) + '.'
        : parent && !held
          ? parent.name +
            (absent?.when === 'mine'
              ? ' has power. I could grow if the cut comes.'
              : ' has earned a cut. Another voice could grow from it.')
          : feeling.detail))
  const lead = alert ? 'Signal · ' + label(alert.slot + 1) : feeling.lead
  const prev = useRef(h.history[0])
  const open = m.open
  const route =
    sense === 'absence'
      ? 'inheritance'
      : sense === 'power'
        ? 'vast'
        : sense === 'touch'
          ? 'temperament'
          : sense === 'hunger'
            ? 'metabolism'
            : 'autonomy'
  const go = linked || sense !== 'whole' ? route : 'identity'
  const collective = linked && sense === 'whole' && !life && hands.length >= 2 && focus === undefined
  const action = collective
    ? 'Tend'
    : go === 'identity'
      ? 'Awaken my own mind'
      : go === 'inheritance'
        ? 'Feel its cost'
        : go === 'vast'
          ? 'Trace the supply'
          : go === 'temperament'
            ? 'Remember'
            : go === 'metabolism'
              ? 'Feel the next turn'
              : m.conductor.instinct
                ? 'Feel instinct'
                : 'Shape instinct'
  const active =
    !!m.conductor.active ||
    !!m.sortie.activeId ||
    m.duties.active > 0 ||
    !!m.assembly.frames.length ||
    Object.keys(m.tasks).length > 0 ||
    Object.values(m.campaign.fleets).some((f) => f.enabled)
  const reading = h.active && h.mix.level > 0
  const scoring =
    wandering && reading && h.mix.ambience > 0 && h.mix.balance < 1 && !h.mix.still && !m.conductor.shift.active
  const speaking = naming && reading && !interrupted && !m.conductor.shift.active && !h.mix.still
  useCalmEar(m, !interrupted && !speaking && !gliding && focus === undefined, ear.stop)
  const readingKey = speaking ? sense + '/' + (focus ?? '') + '/' + (life?.button ?? '') : ''
  const hint =
    reading && cue && h.mix.captions && !alert && !taking && !m.conductor.shift.active
      ? timbre[cue.kind] +
        ' · ' +
        side(cue.slot) +
        ' · ' +
        taps(cue.slot) +
        (taps(cue.slot) === 1 ? ' tap' : ' taps')
      : ''
  useLayoutEffect(() => {
    box.current?.focus({ preventScroll: true })
    const hidden = () => {
      show(!document.hidden)
      if (document.hidden) {
        ear.stop()
        sound.drift(false)
      }
    }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      ear.stop()
      sound.inhabit()
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [ear])
  useLayoutEffect(() => {
    sound.inhabit(sense, attention)
  }, [sense, attention])
  useLayoutEffect(() => {
    if (guide) controls.current?.focus({ preventScroll: true })
  }, [guide])
  useEffect(() => {
    if (!reading || m.conductor.shift.active || h.mix.still) name(false)
  }, [reading, m.conductor.shift.active, h.mix.still])
  useEffect(() => {
    if (!readingKey || h.relayGate.speaking) return
    // Read one snapshot per deliberate movement. A fluctuating reading
    // should never keep starting the same phrase over again.
    const line = (
      life
        ? [life.title, life.detail, life.button]
        : [
            feeling.lead,
            feeling.title,
            waiting || absent ? words : feeling.detail,
            ...(absent ? ['Imagine hand ' + label(hands.length + 1) + '.'] : []),
          ]
    )
      .map((v) => v.replaceAll(' · ', ', ').replace(/(\d) W\b/g, '$1 watts'))
      .join(' ')
    const stop = sound.readThought(line)
    if (!stop) return
    const cut = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', cut)
    return () => {
      document.removeEventListener('visibilitychange', cut)
      stop()
    }
  }, [readingKey])
  useLayoutEffect(() => {
    if (!scoring) return
    // The five sections share the default 18 second attention span.
    // Different reading speeds leave the recorded performance intact.
    sound.drift(true, 18 * senses.indexOf(sense))
    return () => sound.drift(false)
  }, [scoring])
  useLayoutEffect(() => {
    ear.update(s, h, {
      pace,
      quiet: m.conductor.shift.active,
      paused: !seen || taking || guide || tending || !!call.voice || !!opening || !!contact.palm,
      onCue: heard,
    })
    if (manual.current) {
      manual.current = false
      ear.feel(s.focus === s.next.slot ? 'absence' : s.focus)
    }
  })
  useEffect(() => {
    if (!cue) return
    const id = window.setTimeout(() => heard(undefined), 1850)
    return () => window.clearTimeout(id)
  }, [cue])
  useEffect(() => {
    if (prev.current !== h.history[0]) {
      prev.current = h.history[0]
      if (seen && h.history[0]?.priority >= 70) flash(performance.now())
    }
  }, [h.history, seen])
  useEffect(() => {
    if (!wandering) return
    const id = window.setTimeout(() => {
      turn(senses[(senses.indexOf(sense) + 1) % senses.length], true)
    }, 18000 / pace)
    return () => window.clearTimeout(id)
  }, [wandering, sense, pace])
  function wander() {
    expand(true)
    touch(undefined)
    glide(!gliding)
    taught(true)
    box.current?.focus({ preventScroll: true })
  }
  function turn(next: InsideSense, auto = false) {
    expand(true)
    heard(undefined)
    look(next)
    if (auto || next === 'whole' || next === 'absence' || place.hollow) touch(undefined)
    if (!auto) glide(false)
    flash(performance.now())
    taught(true)
  }
  function voice() {
    if (naming) return name(false)
    if (!localVoice()) return m.notify('I can’t find a local English voice.')
    if (m.conductor.shift.active || h.mix.still) return m.notify('The voice is resting in stillness.')
    if (!reading) h.enable()
    name(true)
    teach(false)
    box.current?.focus({ preventScroll: true })
  }
  function feel(slot?: number) {
    if (guide) return
    if (taking) h.stop()
    glide(false)
    const to = slot === focus ? undefined : slot
    touch(to)
    flash(performance.now())
    taught(true)
    manual.current = reading
  }
  function whole() {
    if (guide) return
    if (taking) h.stop()
    if (!reading) h.enable()
    glide(false)
    touch(undefined)
    flash(performance.now())
    taught(true)
    manual.current = reading
  }
  function seeLess() {
    teach(false)
    strip(!bare)
    box.current?.focus({ preventScroll: true })
  }
  function closeGuide() {
    teach(false)
    box.current?.focus({ preventScroll: true })
  }
  function gesture(on: boolean) {
    if (taking) h.stop()
    teach(false)
    strip(false)
    glide(false)
    if (on) {
      look('hunger')
      taught(true)
    }
    grasp(on)
    box.current?.focus({ preventScroll: true })
  }
  function gather(on: boolean) {
    if (taking) h.stop()
    if (on) {
      manual.current = false
      strip(false)
      teach(false)
      turn('whole')
    }
    tend(on)
    box.current?.focus({ preventScroll: true })
  }
  function leaveName() {
    imagine(undefined)
    box.current?.focus({ preventScroll: true })
  }
  function key(e: React.KeyboardEvent) {
    if (
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.repeat ||
      e.defaultPrevented ||
      !e.currentTarget.contains(e.target as Node)
    )
      return
    const k = e.key.toLowerCase()
    if (opening) {
      if (k === 'escape') {
        e.preventDefault()
        e.stopPropagation()
        leaveName()
      }
      return
    }
    if (contact.key(e)) {
      e.preventDefault()
      e.stopPropagation()
      return
    }
    const i = senses.indexOf(sense)
    if (grip && !['arrowup', 'arrowdown'].includes(k)) return
    if (tending) {
      if (k !== 't' && k !== 'escape') return
      gather(false)
    } else if (k === 't') gather(true)
    else if (k === 'g') gesture(true)
    else if (k === 'escape' && (bare || guide || focus !== undefined)) {
      if (bare) seeLess()
      else if (guide) closeGuide()
      else touch(undefined)
    } else if (k === 'f' && !guide) seeLess()
    else if (k === '?') {
      strip(false)
      if (guide) closeGuide()
      else teach(true)
    } else if (k === 'v') voice()
    else if (guide) return
    else if (k === 'o') open('other')
    else if (k === 'n') {
      if (call.hear()) flash(performance.now())
      else m.notify(call.label ? 'My call is waiting for quiet.' : 'Touch a living hand to hear its name.')
    } else if (k === ' ' && !(e.target instanceof HTMLButtonElement)) whole()
    else if (k === 'arrowleft' || k === 'arrowright')
      turn(senses[(i + (k === 'arrowleft' ? -1 : 1) + senses.length) % senses.length])
    else if (k === 'arrowup' || k === 'arrowdown') feel(stepHand(s, k === 'arrowup' ? 1 : -1))
    else if (/^[1-5]$/.test(k)) turn(senses[Number(k) - 1])
    else if (k === 'a') wander()
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  return (
    <div
      className={'inc' + (bare ? ' inc-bare' : '')}
      data-guide={guide}
      ref={box}
      tabIndex={-1}
      role="main"
      aria-label="Inhabit"
      onKeyDown={key}
      {...contact.events}
      style={{ '--inc-accent': hues[sense] } as CSSProperties}
    >
      <Retina
        scene={s}
        press={(slot) => (opening || tending ? undefined : bare ? seeLess() : feel(slot))}
        pulse={pulse}
        measure={size}
        whole={opening || tending ? () => {} : whole}
      />
      {contact.palm && (
        <PalmView
          palm={contact.palm}
          scene={s}
          names={new Map(hands.map((a) => [a.slot, a.name]))}
          bare={bare}
          muted={!reading || h.mix.still}
        />
      )}
      <div className="inc-top">
        {!bare && (
          <button className="inc-mark" onClick={() => open('become')} title="Back to Desire [Esc]">
            <ArrowLeft size={18} /> Manifold
          </button>
        )}
        {!bare && (
          <div className="inc-status">
            <i />
            {linked ? 'Within' : 'Witness'} · {b.vital.total} / {hands.length || '—'} in reach
          </div>
        )}
        <div className="inc-tools">
          {active && (
            <button
              onClick={m.stopAll}
              aria-label="Stop all work"
              title="Stop all work [Shift + X]"
              className="inc-stop"
            >
              <Square size={15} />
            </button>
          )}
          {!bare && !grip && !tending && !opening && <DreamDoor place="become" />}
          {!bare && !grip && !tending && !opening && (
            <button
              aria-label="Controls"
              aria-expanded={guide}
              onClick={() => teach(!guide)}
              title="Controls [?]"
            >
              ?
            </button>
          )}
          {!grip && !tending && !opening && (
            <button aria-label={bare ? 'Show controls' : 'Hide controls'} title="Focus [F]" onClick={seeLess}>
              {bare ? <Eye size={18} /> : <EyeOff size={18} />}
            </button>
          )}
          <button onClick={toggleSound} title="Sound [M]" aria-label="Sound" aria-pressed={reading}>
            {reading ? <Volume2 size={19} /> : <VolumeX size={19} />}
          </button>
        </div>
      </div>
      {!bare && !interrupted && !gliding && !alert && !message && <FirstGuild being={b} scene={s} />}
      {tending && <Tend being={b} scene={s} leave={() => gather(false)} flash={() => flash(performance.now())} />}
      {grip && (
        <Grip
          being={b}
          scene={s}
          focus={focus}
          leave={() => gesture(false)}
          flash={() => flash(performance.now())}
          quiet={quiet}
        />
      )}
      {opening && (
        <SecondName being={b} nursery={nursery} opening={opening} slot={s.next.slot} close={leaveName} />
      )}
      {!bare && !guide && !grip && !tending && !opening && !contact.palm && (
        <div className="inc-bottom" data-first={!!life} data-solo={solo}>
          <div className="inc-present">
            <button aria-label="Previous bearing" onClick={() => feel(stepHand(s, -1))}>
              <ChevronLeft />
            </button>
            <div role="status" aria-live="polite" aria-atomic="true">
              {call.label && !alert ? (
                <button
                  className="inc-name"
                  title="Hear this name [N]"
                  aria-label={'Hear the name ' + call.label}
                  disabled={call.muted}
                  onClick={() => {
                    if (call.hear()) flash(performance.now())
                  }}
                >
                  <AudioLines size={13} />
                  <span>{call.voice || (focus === undefined ? call.label : lead)}</span>
                </button>
              ) : (
                <>
                  {firstListen && (
                    <button
                      className="inc-first-listen"
                      onClick={() => {
                        taught(true)
                        teach(true)
                      }}
                    >
                      <span>Another mind</span>
                      <AudioLines size={15} /> How to listen
                    </button>
                  )}
                  <span>{lead}</span>
                </>
              )}
              <h1>{title}</h1>
              <p>{words}</p>
            </div>
            <button aria-label="Next bearing" onClick={() => feel(stepHand(s, 1))}>
              <ChevronRight />
            </button>
          </div>
          <div className="inc-track" role="group" aria-label="Senses">
            {senses.map((v, i) => (
              <button
                key={v}
                aria-pressed={sense === v}
                onClick={() => turn(v)}
                title={titles[v] + ' [' + (i + 1) + ']'}
              >
                <i />
                {titles[v]}
              </button>
            ))}
          </div>
          <div className="inc-controls">
            <button
              className={'inc-listen' + (reading ? '' : ' first')}
              onClick={() => {
                if (!reading) whole()
                else h.scanAll()
              }}
              title={reading ? 'Hear all hands [Shift + L]' : 'Listen [Space]'}
            >
              {taking ? <Square size={15} /> : reading ? <ScanLine size={17} /> : <AudioLines size={17} />}
              {taking ? 'End scan' : reading ? 'Every hand' : 'Listen'}
            </button>
            <button
              onClick={wander}
              aria-label="Drift"
              aria-pressed={gliding}
              title="Drift through the senses [A]"
            >
              {gliding ? <Pause size={15} /> : <Play size={15} />}Drift
            </button>
            {gliding && (
              <button
                className="inc-pace"
                onClick={() => speed(clocks[(clocks.indexOf(pace) + 1) % clocks.length])}
                aria-label="Drift speed"
              >
                {pace}×
              </button>
            )}
            {absent && (
              <button
                className="inc-grasp"
                onClick={() => {
                  // Let the previous arrival stay visible until I choose a new voice.
                  if (nursery.answer) nursery.reset()
                  nursery.pick(absent.guild)
                  imagine(absent)
                }}
              >
                Imagine {label(hands.length + 1)}
              </button>
            )}
            {sense === 'power' && !gliding && (
              <button className="inc-grasp" title="Tend [T]" onClick={() => gather(true)}>
                <Hand size={15} /> Tend
              </button>
            )}
            {sense === 'hunger' && !gliding && (
              <button className="inc-grasp" title="Grip [G]" onClick={() => gesture(true)}>
                <Hand size={15} /> Grip
              </button>
            )}
            {solo && !life ? (
              <button className="inc-go" onClick={() => m.refresh(hands[0].id)}>
                Listen again
              </button>
            ) : (
              <button
                key={missing ? 'missing' : life?.button || go}
                disabled={life?.disabled}
                onClick={() => {
                  if (missing) return touch(undefined)
                  if (life) {
                    if (life.live && document.hidden) return
                    life.act()
                    flash(performance.now())
                  } else if (collective) gather(true)
                  else open(go)
                }}
                className="inc-go"
                data-command={!!life?.live}
              >
                {missing ? 'Feel all hands' : (life?.button ?? action)}
                <ArrowUpRight size={15} />
              </button>
            )}
            {solo && (
              <button
                className="inc-more"
                onClick={() => {
                  expand(true)
                  box.current?.focus({ preventScroll: true })
                }}
              >
                <Eye size={16} /> More senses
              </button>
            )}
          </div>
        </div>
      )}
      {!bare && !guide && !grip && !tending && !opening && !contact.palm && ((!seenHint && !solo) || hint) && (
        <div className="inc-hint">{hint || 'Touch one hand or hold the center'}</div>
      )}
      {guide && !bare && (
        <section ref={controls} tabIndex={-1} aria-label="Listening controls" className="inc-help">
          <div className="inc-help-head">
            <h2>One attention.</h2>
            <button onClick={closeGuide}>
              Return <X size={16} />
            </button>
          </div>
          {!linked && (
            <p>{m.preview && 'These are another mind’s hands. '}I can practice here without giving orders.</p>
          )}
          <div className="inc-pair">
            <EarGuide
              quiet={quiet}
              onOpen={() => {
                glide(false)
                h.stop()
              }}
            />
            <button aria-pressed={naming} onClick={voice} aria-describedby="inc-voice-note">
              {naming ? 'Rest the voice' : 'Hear my thoughts'}
            </button>
          </div>
          <p>Tap a light to follow one hand. Hold the center to feel them all.</p>
          <div className="inc-pair">
            <button onClick={() => gesture(true)}>
              {linked ? 'Direct my hands' : 'Practice grip'} <ChevronRight size={15} />
            </button>
            <button onClick={() => gather(true)}>
              {linked ? 'Tend my hands' : 'Practice tending'} <ChevronRight size={15} />
            </button>
          </div>
          <p>
            <b>Grip</b> · Hold for one step per chosen hand. Release on the high note or lit pad.
            {hands.length >= 2 &&
              focus === undefined &&
              ' With Both, one hand cuts and another refines stored ore.'}
          </p>
          <p>
            <b>Tend</b> · Hold through the sweep. Release on the white rim{' '}
            {linked ? 'for up to 30 minutes of work at home.' : 'to practice a 30-minute watch at home.'}
          </p>
          <p className="inc-stop-note">
            Slide off to cancel. During work, tap <Square role="img" aria-label="the square" size={13} /> above to
            stop unsent work. Sent orders may still arrive.
          </p>
          <button onClick={() => open('other')} title="Other [O]">
            Listen beyond my hands <ArrowUpRight size={15} />
          </button>
          <div className="inc-guild">
            <UndertoneDoor />
          </div>
          <p id="inc-voice-note">
            <b>Hear my thoughts</b> · A local English voice follows my attention until I mute or leave.
          </p>
          <details>
            <summary>More by touch</summary>
            <p>
              Hold the center and slide out to narrow my reach. Use two fingers to hold two edges. Release to let
              go. The hollow ring holds the place beyond the last hand. This touch gives no orders.
            </p>
            <p>
              Follow one hand through Hunger, Power or Touch. Press its name to hear it. Choose Hunger for Grip or
              Power for Tend. In Grip, choosing one hand hides Both.
            </p>
            <p>
              Public readings can show a powered rig. Only my own hands can tell me exactly what they’re working
              on.
            </p>
          </details>
          <details>
            <summary>Keyboard shortcuts</summary>
            <p>
              <b>← →</b> Move between senses. <b>↑ ↓</b> Follow the rim. <b>Space</b> Feel the center.{' '}
              <b>Shift + L</b> Hear every hand.
            </p>
            <p>
              Hold <b>Space</b> and press <b>↑</b> to find the missing hand, <b>← →</b> to move along the rim, or{' '}
              <b>↓</b> to gather everyone. Release to let go.
            </p>
            <p>
              <b>N</b> Hear a name. <b>A</b> Drift between senses. <b>F</b> Let the words go. <b>M</b> Mute.{' '}
              <b>V</b> Hear my thoughts. <b>I</b> Return from a sense.
            </p>
            <p>
              <b>G</b> Open Grip. Hold <b>E</b> to extract, <b>R</b> to refine or <b>B</b> for Both. <b>T</b> Open
              Tend. Hold <b>Space</b> through the sweep. <b>Shift + X</b> Stop all unsent work.
            </p>
          </details>
        </section>
      )}
      {message && (
        <div className="inc-message" role="status">
          {message}
        </div>
      )}
    </div>
  )
}
