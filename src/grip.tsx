import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Hammer, Flame, UnfoldHorizontal, X } from 'lucide-react'
import type { Being } from './being'
import type { InsideScene } from './inside'
import { sound } from './hearing'
import { captureReach, commitReach, cancelReach, type ReachScope } from './reach-order'
import { productionLimit } from './conductor'
import './grip.css'

type GripVerb = 'mine' | 'refine' | 'both'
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
  return verb === 'both' ? 'Both' : verb === 'mine' ? 'Extract' : 'Refine'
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
  const reply = useRef<number>(0)
  const paired = focus === undefined && b.hands.length >= 2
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
  const pulse = (v: Hold, ready: boolean, second = false) => {
    if (silence(latest.current.being)) return
    const slot = v.hands[ready || (second && v.verb === 'both') ? v.hands.length - 1 : 0].slot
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
    window.clearTimeout(reply.current)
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
    if (key === 'both' && (one || b.hands.length < 2))
      return blocked(one ? 'Let go of this hand to reach two.' : 'I need two hands for that.')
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
    say(
      key === 'both'
        ? 'One to cut. One to refine. Keep holding.'
        : 'Keep holding. ' + (hands.length === 1 ? 'One hand feels' : 'Two hands feel') + ' the pull.',
    )
    light(hands.map((h) => h.slot))
    pulse(v, false)
    latest.current.flash()
    timers.push(
      window.setTimeout(() => {
        if (handle.current !== v) return
        if (expired(v) || performance.now() - v.started > 1150) return cancel()
        pulse(v, false, true)
      }, 660),
    )
    timers.push(
      window.setTimeout(() => {
        if (handle.current !== v) return
        if (expired(v) || performance.now() - v.started > lift + 650) return cancel()
        v.armed = true
        pulse(v, true)
        show('lift')
        say(
          scope
            ? key === 'both'
              ? 'Release for one step on each hand.'
              : 'Release to give one step.'
            : 'Release to feel the answer in practice.',
        )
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
    say(
      result?.message ||
        'Practice only. ' +
          (v.verb === 'both'
            ? 'Stone in one hand. Heat in another.'
            : v.verb === 'mine'
              ? 'The cutters bite.'
              : 'The valves open.'),
    )
    if (bright) latest.current.flash()
    if (silence(b)) return
    if (bright && v.verb === 'both') {
      sound.play('mine', answered[0].slot, false, 0.69)
      if (answered[1])
        reply.current = window.setTimeout(() => {
          if (!silence(latest.current.being) && !document.hidden)
            sound.play('refine', answered[1].slot, false, 0.69)
        }, 420)
    } else sound.play(!bright || v.verb === 'both' ? 'no' : v.verb, (answered[0] ?? v.hands[0]).slot, false, 0.84)
  }
  useLayoutEffect(() => {
    latest.current = a
  })
  useLayoutEffect(() => {
    window.clearTimeout(reply.current)
    cancel()
    light([])
    show('free')
    say(empty)
  }, [scopeId])
  const emergency = m.hearing.scanning || (m.hearing.caption?.priority ?? 0) >= 70
  useLayoutEffect(() => {
    if (emergency) {
      window.clearTimeout(reply.current)
      cancel('I feel another signal. I let go.')
    }
  }, [emergency])
  useLayoutEffect(() => {
    const interrupt = () => {
      window.clearTimeout(reply.current)
      cancel('I let go.')
    }
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      const k = e.key.toLowerCase()
      if (e.repeat && ['r', 'e', 'b', ' ', 'enter'].includes(k)) {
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
      const verb =
        k === 'e'
          ? 'mine'
          : k === 'r'
            ? 'refine'
            : k === 'b'
              ? 'both'
              : k === 'enter' || k === ' '
                ? pad
                : undefined
      if (verb === 'mine' || verb === 'refine' || verb === 'both') {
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
      window.clearTimeout(reply.current)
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
        aria-label={key === 'both' ? 'Hold to extract and refine' : 'Hold to ' + label(key).toLowerCase()}
        title={key === 'both' ? 'One hand extracts and another refines [B]' : undefined}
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
        {key === 'both' ? (
          <UnfoldHorizontal size={20} />
        ) : key === 'mine' ? (
          <Hammer size={19} />
        ) : (
          <Flame size={19} />
        )}
        <span>{label(key)}</span>
        <kbd>{key === 'both' ? 'B' : key === 'mine' ? 'E' : 'R'}</kbd>
      </button>
    )
  }
  const taking = stage === 'draw' || stage === 'lift'
  const pair =
    verb === 'both' && lit.length === 2 ? lit.flatMap((slot) => b.hands.find((h) => h.slot === slot) ?? []) : []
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
            <g key={h.slot} data-part={verb === 'both' ? lit.indexOf(h.slot) : undefined}>
              {verb === 'both' && <Trace scene={s} x={h.x} y={h.y} />}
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
          {linked ? 'My hands' : 'Practice only'} ·{' '}
          {pair.length === 2 ? (
            <>
              <span className="gp-stone">{pair[0].name}</span> + <span className="gp-heat">{pair[1].name}</span>
            </>
          ) : (
            one?.name || (focus !== undefined ? 'Absent' : 'Together')
          )}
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
        <div className="grip-pads" data-pair={paired}>
          {pad('mine')}
          {paired && pad('both')}
          {pad('refine')}
        </div>
        <small>
          {taking
            ? 'Drag away or press Esc to let go.'
            : paired
              ? 'Hold Both to cut and refine. Touch one hand to reach it alone.'
              : 'Touch a hand to narrow my reach. Touch again to gather.'}
        </small>
      </div>
    </section>
  )
}

function Trace({ scene: s, x, y }: { scene: InsideScene; x: number; y: number }) {
  const dx = x - s.cx,
    dy = y - s.cy
  return (
    <>
      {[-1, 0, 1].map((k) => {
        const bow = 0.38 + k * 0.08
        return (
          <path
            key={k}
            pathLength="1"
            d={`M ${s.cx} ${s.cy} C ${s.cx + dx * 0.16 + bow * dy} ${s.cy + dy * 0.16 - bow * dx} ${x - dx * 0.22 + dy * (bow - 0.2)} ${y - dy * 0.22 - dx * (bow - 0.2)} ${x} ${y}`}
          />
        )
      })}
    </>
  )
}
