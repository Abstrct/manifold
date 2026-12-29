import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Hammer, Flame, X } from 'lucide-react'
import type { Being } from './being'
import type { InsideScene } from './inside'
import { sound } from './hearing'
import { captureReach, commitReach, cancelReach, type ReachScope } from './reach-order'
import { productionLimit } from './conductor'
import './grip.css'

type GripVerb = 'mine' | 'refine'
type Hand = { id: string; slot: number }
type Hold = {
  verb: GripVerb
  source: string
  scope?: ReachScope
  hands: Hand[]
  started: number
  time: number
  armed: boolean
  clear: () => void
}
const lift = 1450,
  close = 7600
type Stage = 'free' | 'draw' | 'lift' | 'answer'
const empty = 'Hold through two pulses. Release on the high note.'
function label(verb: GripVerb) {
  return verb === 'mine' ? 'Extract' : 'Refine'
}
type Props = {
  being: Being
  scene: InsideScene
  focus?: number
  leave: () => void
  flash: () => void
  quiet: boolean
}
function allowance(b: Being) {
  const { m, choice } = b
  return {
    reserve: Math.max(choice.plan.reserve, m.conductor.options.reserve),
    workers: Math.min(2, productionLimit(), choice.plan.workers, m.conductor.options.workers),
  }
}
function silence(b: Being) {
  const { m } = b
  return (
    !m.hearing.active ||
    m.hearing.mix.still ||
    m.hearing.mix.level <= 0 ||
    m.conductor.shift.active ||
    m.hearing.scanning ||
    (m.hearing.caption?.priority ?? 0) >= 70 ||
    sound.isolated
  )
}
// An armed gesture belongs to this visit, focus, roster and set of limits.
// Releasing the original key or pointer is the only path to a command.
// A timer can light the threshold or withdraw it. It cannot order a hand.
export default function Grip(a: Props) {
  const { being: b, focus, scene: s } = a
  const { linked, m } = b
  const { reserve, workers } = allowance(b)
  const one = b.hands.find((h) => h.slot === focus)
  const [stage, show] = useState<Stage>('free')
  const [line, say] = useState(empty)
  const [verb, set] = useState<GripVerb>('mine')
  const [lit, light] = useState<number[]>([])
  const handle = useRef<Hold | undefined>(undefined)
  const latest = useRef(a)
  const scopeId = JSON.stringify([
    focus ?? null,
    linked,
    b.hands.map((h) => [h.slot, h.id]),
    b.choice.observeOnly,
    reserve,
    workers,
  ])
  const expired = (v: Hold) => {
    const real = Date.now() - v.time,
      elapsed = performance.now() - v.started
    return (
      document.hidden ||
      elapsed < 0 ||
      real < 0 ||
      real >= close ||
      elapsed >= close ||
      Math.abs(elapsed - real) > 800
    )
  }
  const pulse = (v: Hold, ready: boolean) => {
    if (silence(latest.current.being)) return
    const slot = v.hands[ready ? v.hands.length - 1 : 0].slot
    sound.play(ready ? 'gripLift' : 'gripDraw', slot, false, 0.8)
  }
  function drop(v: Hold) {
    v.clear()
    if (v.scope) cancelReach(v.scope)
    handle.current = undefined
  }
  function cancel(message = 'My hands are still.') {
    const v = handle.current
    if (!v) return
    drop(v)
    show('free')
    say(message)
    light([])
  }
  function press(source: string, key: GripVerb) {
    if (handle.current || document.hidden) return
    const { being: b, focus } = latest.current
    const { m, linked } = b
    const one = b.hands.find((h) => h.slot === focus)
    const blocked = (msg: string) => {
      show('free')
      light([])
      say(msg)
      if (!silence(b)) sound.play('no', one?.slot ?? 0, false, 0.7)
    }
    if (m.hearing.scanning || (m.hearing.caption?.priority ?? 0) >= 70)
      return blocked('I am listening to a signal. Try again in a moment.')
    if (focus !== undefined && !one) return blocked('This hand has yet to answer.')
    if (linked && b.choice.observeOnly) return blocked('I chose silence. My hands will rest.')
    const scope = linked ? captureReach(m, key, true, { ...allowance(b), id: one?.id }) : undefined
    const hands = (
      scope ? scope.ids.map((id) => b.hands.find((h) => h.id === id)) : one ? [one] : b.hands.slice(0, 2)
    ).flatMap((h) => (h ? [{ id: h.id, slot: h.slot }] : []))
    if (!hands.length || (scope && hands.length !== scope.ids.length)) {
      if (scope) cancelReach(scope)
      return blocked(scope?.reason || 'I cannot feel a hand here yet.')
    }
    const timers: number[] = []
    const v: Hold = {
      verb: key,
      source,
      scope,
      hands,
      time: Date.now(),
      started: performance.now(),
      armed: false,
      clear: () => timers.forEach(window.clearTimeout.bind(window)),
    }
    handle.current = v
    set(key)
    show('draw')
    say('Keep holding. ' + (hands.length === 1 ? 'One hand feels' : 'Two hands feel') + ' the pull.')
    light(hands.map((h) => h.slot))
    pulse(v, false)
    latest.current.flash()
    timers.push(
      window.setTimeout(() => {
        if (handle.current !== v) return
        if (expired(v) || performance.now() - v.started > 1150) return cancel()
        pulse(v, false)
      }, 660),
    )
    timers.push(
      window.setTimeout(() => {
        if (handle.current !== v) return
        if (expired(v) || performance.now() - v.started > lift + 650) return cancel()
        v.armed = true
        pulse(v, true)
        show('lift')
        say(scope ? 'Release to give one step.' : 'Release to feel the answer in practice.')
      }, lift),
    )
    timers.push(
      window.setTimeout(() => {
        if (handle.current === v) cancel('I let the moment pass.')
      }, close),
    )
  }
  function release(source: string) {
    const v = handle.current
    if (!v || v.source !== source) return
    const { being: b } = latest.current
    const { m } = b
    if (
      !v.armed ||
      expired(v) ||
      performance.now() - v.started < lift - 2 ||
      m.hearing.scanning ||
      (m.hearing.caption?.priority ?? 0) >= 70
    )
      return cancel()
    v.clear()
    handle.current = undefined
    const result = v.scope ? commitReach(m, v.scope, v.verb, b.linked) : undefined
    const answered = v.hands.filter((h) => !result || result.started.includes(h.id))
    const bright = !!answered.length
    show('answer')
    light(answered.map((h) => h.slot))
    say(result?.message || 'Practice only. ' + (v.verb === 'mine' ? 'The cutters bite.' : 'The valves open.'))
    if (bright) latest.current.flash()
    if (!silence(b)) sound.play(bright ? v.verb : 'no', (answered[0] ?? v.hands[0]).slot, false, 0.84)
  }
  useLayoutEffect(() => {
    latest.current = a
  })
  useLayoutEffect(() => {
    cancel()
    light([])
    show('free')
    say(empty)
  }, [scopeId])
  const emergency = m.hearing.scanning || (m.hearing.caption?.priority ?? 0) >= 70
  useLayoutEffect(() => {
    if (emergency) cancel('I feel another signal. I let go.')
  }, [emergency])
  useLayoutEffect(() => {
    const interrupt = () => cancel('I let go.')
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      const k = e.key.toLowerCase()
      if (e.repeat && ['r', 'e', ' ', 'enter'].includes(k)) {
        e.preventDefault()
        return
      }
      if (e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || e.repeat) {
        interrupt()
        return
      }
      if (k === 'escape' || k === 'g') {
        e.preventDefault()
        e.stopPropagation()
        interrupt()
        latest.current.leave()
        return
      }
      const pad =
        e.target instanceof HTMLElement
          ? e.target.closest<HTMLButtonElement>('[data-grip]')?.dataset.grip
          : undefined
      const verb = k === 'e' ? 'mine' : k === 'r' ? 'refine' : k === 'enter' || k === ' ' ? pad : undefined
      if (verb === 'mine' || verb === 'refine') {
        e.preventDefault()
        e.stopPropagation()
        if (handle.current) interrupt()
        else press('key-' + k, verb)
      } else interrupt()
    }
    const end = (e: KeyboardEvent) => {
      const src = 'key-' + e.key.toLowerCase()
      if (handle.current?.source !== src) return
      e.preventDefault()
      if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) interrupt()
      else release(src)
    }
    window.addEventListener('blur', interrupt)
    window.addEventListener('pointerdown', interrupt, true)
    window.addEventListener('keydown', key, true)
    window.addEventListener('keyup', end, true)
    window.addEventListener('manifold-rest', interrupt)
    window.addEventListener('pagehide', interrupt)
    document.addEventListener('visibilitychange', interrupt)
    return () => {
      window.removeEventListener('blur', interrupt)
      window.removeEventListener('pointerdown', interrupt, true)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('keyup', end, true)
      window.removeEventListener('manifold-rest', interrupt)
      window.removeEventListener('pagehide', interrupt)
      document.removeEventListener('visibilitychange', interrupt)
      if (handle.current) drop(handle.current)
    }
  }, [])
  useEffect(() => {
    if (stage !== 'answer') return
    const id = window.setTimeout(() => {
      light([])
      show('free')
      say(empty)
    }, 4200)
    return () => clearTimeout(id)
  }, [stage])
  function pad(key: GripVerb) {
    const active = key === verb && (stage === 'draw' || stage === 'lift')
    return (
      <button
        type="button"
        data-grip={key}
        aria-label={'Hold to ' + label(key).toLowerCase()}
        aria-pressed={active}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
          e.currentTarget.setPointerCapture(e.pointerId)
          press('touch-' + e.pointerId, key)
        }}
        onPointerMove={(e) => {
          if (handle.current?.source !== 'touch-' + e.pointerId) return
          const r = e.currentTarget.getBoundingClientRect()
          if (
            e.clientX < r.left - 15 ||
            e.clientX > r.right + 15 ||
            e.clientY < r.top - 15 ||
            e.clientY > r.bottom + 15
          )
            cancel()
        }}
        onPointerUp={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            return cancel()
          release('touch-' + e.pointerId)
        }}
        onPointerCancel={() => cancel()}
        onLostPointerCapture={() => cancel()}
      >
        <i />
        {key === 'mine' ? <Hammer size={19} /> : <Flame size={19} />}
        <span>{label(key)}</span>
        <kbd>{key === 'mine' ? 'E' : 'R'}</kbd>
      </button>
    )
  }
  const taking = stage === 'draw' || stage === 'lift'
  return (
    <section
      className={'grip' + (a.quiet ? ' grip-still' : '')}
      data-stage={stage}
      data-verb={verb}
      aria-label="Grip"
    >
      <svg className="grip-targets" viewBox={'0 0 ' + Math.max(1, s.w) + ' ' + Math.max(1, s.h)} aria-hidden>
        {s.hands
          .filter((h) => lit.includes(h.slot))
          .map((h) => (
            <g key={h.slot}>
              <circle cx={h.x} cy={h.y} r={Math.max(10, s.radius * 0.068)} />
              <circle cx={h.x} cy={h.y} r={Math.max(16, s.radius * 0.09)} opacity=".65" />
            </g>
          ))}
      </svg>
      <div className="grip-bottom">
        <button aria-label="Leave grip" onClick={a.leave}>
          <X size={15} /> Release grip <kbd>G</kbd>
        </button>
        <strong>
          {linked ? 'My hands' : 'Practice only'} · {one?.name || (focus !== undefined ? 'Absent' : 'Together')}
        </strong>
        <h1 role="status">
          {line === empty && silence(b) ? 'Hold until the pad lights. Release to answer.' : line}
        </h1>
        <p>
          {linked
            ? 'Up to ' +
              workers +
              (workers === 1 ? ' worker' : ' workers') +
              ' · ' +
              reserve +
              ' W held per hand · Existing rigs only. One step each.'
            : 'I can feel this movement without directing the hands.'}
        </p>
        <div className="grip-pads">
          {pad('mine')}
          {pad('refine')}
        </div>
        <small>
          {taking
            ? 'Drag away or press Esc to let go.'
            : 'Touch a hand to narrow my reach. Touch again to gather.'}
        </small>
      </div>
    </section>
  )
}
