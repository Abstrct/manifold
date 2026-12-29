import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowUpRight, AudioLines, Check, Hand, Square } from 'lucide-react'
import type { Being } from './being'
import { sound } from './hearing'
import { useInstinctRelay } from './listener'
import { KeepListening } from './carried-ear'
import { num } from './model'
import type { InsideScene } from './inside'
import { breathe } from './tend-ear'
import { canRelease, palm, sweep, expire, type Palm } from './tend'
import './tend.css'

type Props = { being: Being; scene: InsideScene; leave: () => void; flash: () => void }
type Hold = {
  key: string
  at: number
  clock: number
  start: Palm
  release: () => void
  armed: boolean
  audition: boolean
}
const pigment = { heat: '#a0cafb', cut: '#ffbd74', frame: '#7cfbd2', held: '#f4a4a2', still: '#c2bafa' }
const count = (n: number, unit: string) => num(n) + ' ' + unit + (n === 1 ? '' : 's')
const noun = (n: number) => count(n, 'hand')

function Ring({
  view: v,
  scene: s,
  taking,
  open,
}: {
  view: Palm
  scene: InsideScene
  taking: boolean
  open: boolean
}) {
  const index = new Map(s.hands.map((h) => [h.slot, h]))
  const possible = new Set(v.plan.frames ? [] : v.frames.map((f) => f.slot))
  const w = Math.max(1, s.w),
    h = Math.max(1, s.h)
  return (
    <svg className="td-ring" aria-hidden="true" viewBox={'0 0 ' + w + ' ' + h}>
      {v.lines.map((mark) => {
        const p = index.get(mark.slot)
        if (!p) return
        const strong = mark.motion !== 'still' && mark.motion !== 'held'
        const delay = mark.phase * sweep
        return (
          <g
            key={mark.slot}
            transform={'translate(' + p.x + ' ' + p.y + ')'}
            style={{ '--td-delay': delay + 'ms' } as CSSProperties}
            color={pigment[mark.motion]}
          >
            {possible.has(mark.slot) && (
              <circle
                r={v.lines.length >= 60 ? 10 : 18}
                fill="none"
                stroke={pigment.frame}
                strokeWidth="1.5"
                strokeDasharray="2 5"
                opacity=".8"
              />
            )}
            {strong && (
              <circle
                r={v.lines.length >= 60 ? 8 : 14}
                fill="none"
                stroke="currentColor"
                opacity=".54"
                strokeWidth="1.5"
              />
            )}
            {taking && !s.quiet && (
              <circle className="td-wave" r={v.lines.length >= 60 ? 7 : 15} fill="currentColor" />
            )}
            {open && <circle r={strong ? 4 : 2} fill="white" />}
          </g>
        )
      })}
      {taking && (
        <g transform={'translate(' + s.cx + ' ' + s.cy + ')'}>
          <circle fill="none" stroke="#8afde0" opacity={0.34} r={0.31 * s.radius} />
          <circle
            className={s.quiet ? '' : 'td-turn'}
            fill="none"
            stroke={open ? 'white' : '#aaffee'}
            strokeWidth="2"
            pathLength="100"
            transform="rotate(-90)"
            r={0.31 * s.radius}
          />
        </g>
      )}
    </svg>
  )
}

// Only releasing the original touch or key may grant a watch. A cue can
// pass the threshold, never submit. Unmount or interruption destroys it.
export default function Tend({ being: b, scene: s, leave, flash }: Props) {
  const area = useRef<HTMLElement>(null)
  const [one, frame] = useState(false)
  const [message, say] = useState('')
  const [phase, stage] = useState<'rest' | 'hearing' | 'reaching' | 'ready'>('rest')
  const [sent, pending] = useState(false)
  const [vocal, speak] = useState(false)
  const { m, linked } = b
  const { hearing: h, conductor: c } = m
  const current = useRef<Hold | undefined>(undefined)
  const last = useRef(b)
  const selection = useRef(one)
  const alive = useRef(false)
  const view = palm(b, one)
  const taking = phase !== 'rest'
  const ready = phase === 'ready'
  const busy = view.busy
  const watts = view.plan.reserve
  const suggest = !one && !!view.hint
  const interrupt = !!h.scanning || (h.caption?.priority ?? 0) >= 70 || c.shift.active || h.relayGate.speaking
  const listen = !!(h.active && h.mix.level && !h.mix.still && !sound.isolated && !interrupt)
  useInstinctRelay(m, !!c.instinct && !c.gentle && !taking && !vocal && listen)
  const live = linked && !busy && !view.reason
  const canHold = !busy && !interrupt && !sent && !!view.lines.length && (!linked || !view.reason)
  const heading = busy
    ? view.owned.length
      ? 'I am working in ' + count(view.owned.length, 'place') + '.'
      : view.forming.length
        ? 'I feel a frame taking shape.'
        : 'I am on watch.'
    : linked
      ? view.moving.length
        ? noun(view.moving.length) + (view.moving.length === 1 ? ' is ready.' : ' are ready.')
        : suggest
          ? 'I have room to build.'
          : 'I feel for an opening.'
      : 'I can reach ' + noun(view.lines.length) + '.'
  const limits = busy
    ? (c.until ? 'Up to ' + Math.max(0, Math.ceil((c.until - Date.now()) / 60000)) + ' min · ' : '') +
      count(c.options.workers, 'worker') +
      ' · ' +
      num(c.options.reserve) +
      ' W held each'
    : linked
      ? '30 min · ' + count(view.plan.workers, 'worker') + ' · ' + num(watts) + ' W held each · fleets home'
      : 'I hear their power. This is practice. No hand takes orders.'
  const supply = view.moving.filter((l) => l.motion === 'frame').length
  const detail = busy
    ? view.owned
        .map((h) => h.name)
        .slice(0, 4)
        .join(' · ') ||
      view.forming[0] ||
      'I listen for the next opening.'
    : view.reason ||
      (linked
        ? 'Cut, refine and finish existing frames. ' +
          (view.plan.frames
            ? view.hint
              ? 'One shared frame. ' + view.hint + '.'
              : 'I may start one new rig.'
            : 'No new frames.')
        : count(view.moving.length - supply, 'hand') +
          ' with power booked · ' +
          count(supply, 'frame') +
          ' forming')
  const interrupted = () => document.hidden || !alive.current
  function clear() {
    const hold = current.current
    current.current = undefined
    if (hold) hold.release()
    if (alive.current) stage('rest')
    return hold
  }
  function stop(text = 'I let go. No new watch.') {
    if (clear() && alive.current) say(text)
  }
  function begin(key: string, audition = false) {
    if (interrupted() || current.current || sent || interrupt || (!audition && !canHold)) return
    const start = palm(last.current, selection.current)
    if (!audition && (start.key !== view.key || start.busy || start.reason))
      return say('The field changed. Reach again.')
    const gate = h.relayGate
    const clock = Date.now(),
      at = performance.now()
    const canHear = listen || (audition && !h.mix.still && !sound.isolated)
    if (audition && !listen) h.enable()
    const done = canHear
      ? breathe(start.lines, { ...h.mix, active: true, level: h.mix.level || 0.55 })
      : undefined
    const cancel = () => stop('Something else needs my attention.')
    gate.cut?.()
    const previous = gate.cut
    const onAlert = () => {
      cancel()
      previous?.()
    }
    const arm = window.setTimeout(() => {
      const held = current.current
      if (!held || held !== hold || interrupted()) return
      if (audition) {
        clear()
        say('I heard the sweep. No new watch.')
        return
      }
      if (performance.now() - at >= expire || Date.now() - clock >= expire) return stop()
      held.armed = true
      stage('ready')
      if (listen) sound.play('gripLift', 0, false, 0.72)
    }, sweep + 30)
    const timeout = window.setTimeout(() => stop(), expire)
    const hold: Hold = {
      key,
      at,
      clock,
      armed: false,
      audition,
      start,
      release: () => {
        clearTimeout(arm)
        clearTimeout(timeout)
        if (gate.cut === onAlert) gate.cut = previous
        done?.()
      },
    }
    current.current = hold
    gate.cut = onAlert
    stage(audition ? 'hearing' : 'reaching')
    say('')
    speak(false)
    flash()
    if (listen && !audition) sound.play('gripDraw', 0, false, 0.62)
  }
  async function release(key: string) {
    const handle = current.current
    if (!handle || key !== handle.key || handle.audition) return
    const hold = clear()!
    const elapsed = performance.now() - hold.at
    const wall = Date.now() - hold.clock
    const now = last.current
    if (!hold.armed || interrupted() || wall < sweep || wall >= expire || Math.abs(wall - elapsed) > 800)
      return say('I let go. No new watch.')
    if (!now.linked && hold.start.key === 'witness') {
      say('I felt the whole rim. A rehearsal only.')
      flash()
      return
    }
    const next = palm(now, selection.current)
    if (!canRelease(hold.start, next, now.linked, elapsed)) return say('The field changed. No new watch.')
    pending(true)
    try {
      const ok = await now.m.conductor.startInstinct(hold.start.plan)
      if (!alive.current) return
      if (ok) {
        frame(false)
        say('I gave one watch.')
        flash()
        if (listen) sound.play('ready', 0)
      } else say('I couldn’t begin. Check my other duties.')
    } catch {
      if (alive.current) say('I lost the answer. Check Instinct before I try again.')
    } finally {
      if (alive.current) pending(false)
    }
  }
  useLayoutEffect(() => {
    last.current = b
    selection.current = one
    if (one && (busy || !linked || !view.permits)) frame(false)
    if (
      current.current &&
      (interrupt || (!current.current.audition && (view.key !== current.current.start.key || !canHold)))
    )
      stop('Something changed. No new watch.')
  })
  useLayoutEffect(() => {
    alive.current = true
    area.current?.focus({ preventScroll: true })
    const cancel = () => stop()
    const hide = () => {
      if (document.hidden) cancel()
    }
    window.addEventListener('blur', cancel)
    window.addEventListener('pagehide', cancel)
    window.addEventListener('manifold-rest', cancel)
    document.addEventListener('visibilitychange', hide)
    return () => {
      alive.current = false
      clear()
      window.removeEventListener('blur', cancel)
      window.removeEventListener('pagehide', cancel)
      window.removeEventListener('manifold-rest', cancel)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  useLayoutEffect(() => {
    if (!vocal || !listen) return
    const cut = sound.readThought(
      [heading, limits, detail, live ? 'Hold space and release on the high note to begin.' : '']
        .join(' ')
        .replaceAll(' · ', '. ')
        .replaceAll(' W ', ' watts ')
        .replace(' min', ' minutes'),
    )
    if (!cut) {
      speak(false)
      say('I need an available local English voice.')
      return
    }
    return cut
  }, [vocal, listen])
  useLayoutEffect(() => {
    if (!listen) {
      speak(false)
      if (current.current) stop()
    }
  }, [h.active, h.mix.level, h.mix.still, interrupt])
  const defaultLine = busy
    ? 'I can return to the field while I work.'
    : suggest
      ? 'One frame for the whole watch. I’ll wait for the sweep.'
      : !canHold
        ? 'I can still listen. Press V to hear what I need.'
        : listen
          ? 'Hold Space through the sweep. Release on the high note.'
          : 'Hold through the sweep. Release when the rim turns white.'
  const cue =
    phase === 'hearing'
      ? 'I am listening.'
      : phase === 'reaching'
        ? 'Hold. I am gathering the rim.'
        : ready
          ? 'Release now.'
          : (message === 'I gave one watch.'
              ? busy
                ? 'I can stay and hear the work pass between hands.'
                : ''
              : message) || defaultLine
  const exit = () => {
    stop()
    leave()
  }
  const toggleFrame = () => {
    if (!taking && !sent) {
      area.current?.focus({ preventScroll: true })
      frame(!one)
      say('')
      speak(false)
    }
  }
  return (
    <section
      className="td"
      aria-label="Tend"
      tabIndex={-1}
      ref={area}
      onKeyDown={(e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.defaultPrevented) return
        const k = e.key.toLowerCase()
        if (k === 'escape' || k === 't') {
          e.preventDefault()
          e.stopPropagation()
          if (!e.repeat) {
            if (taking) stop()
            else exit()
          }
        } else if (
          (k === ' ' || k === 'enter') &&
          (!(e.target instanceof HTMLButtonElement) || e.target.hasAttribute('data-hold'))
        ) {
          e.preventDefault()
          e.stopPropagation()
          if (!e.repeat) begin(k)
        } else if (k === 'v' && !e.repeat && !taking) {
          e.preventDefault()
          e.stopPropagation()
          if (!h.active) h.enable()
          speak(!vocal)
        }
      }}
      onKeyUp={(e) => {
        if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) {
          if (current.current) stop()
          return
        }
        if (e.key === ' ' || e.key === 'Enter') {
          if (current.current?.key === e.key.toLowerCase()) {
            e.preventDefault()
            e.stopPropagation()
            void release(current.current.key)
          }
        }
      }}
      onBlur={() => {
        if (current.current?.key !== 'listen') stop()
      }}
    >
      <Ring view={view} scene={s} taking={taking} open={ready} />
      <div className="td-scene">
        <button onClick={exit} className="td-exit" aria-label="Leave Tend">
          <ArrowLeft size={16} /> Tend
        </button>
        <span>{busy ? 'Within · on watch' : linked ? 'Within · 30 minutes' : 'Witness · rehearsal'}</span>
        <h1>{heading}</h1>
        <p>{limits}</p>
        <p>{detail}</p>
        <div className="td-actions">
          <button
            onClick={() => {
              if (taking) stop()
              else {
                area.current?.focus({ preventScroll: true })
                begin('listen', true)
              }
            }}
            disabled={interrupt || sent}
          >
            <AudioLines size={16} />
            {taking ? 'Let go' : 'Hear the sweep'}
          </button>
          {linked && !busy && view.permits && (
            <button
              className="td-frame"
              data-offer={suggest}
              aria-pressed={one}
              disabled={taking || sent}
              onClick={toggleFrame}
            >
              {one && <Check size={15} />}Allow one frame
            </button>
          )}
          {!busy ? (
            <button
              className="td-hold"
              data-hold=""
              aria-label={linked ? 'Hold to tend' : 'Hold to practice'}
              disabled={!canHold}
              data-ready={ready}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                if (e.button !== 0 || !e.isPrimary || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return
                e.currentTarget.focus({ preventScroll: true })
                e.currentTarget.setPointerCapture(e.pointerId)
                begin('p' + e.pointerId)
              }}
              onPointerMove={(e) => {
                if (current.current?.key !== 'p' + e.pointerId) return
                const r = e.currentTarget.getBoundingClientRect()
                if (
                  e.clientX < r.left - 12 ||
                  e.clientX > r.right + 12 ||
                  e.clientY < r.top - 12 ||
                  e.clientY > r.bottom + 12
                )
                  stop()
              }}
              onPointerUp={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                if (
                  e.shiftKey ||
                  e.altKey ||
                  e.ctrlKey ||
                  e.metaKey ||
                  e.clientX < r.left ||
                  e.clientX > r.right ||
                  e.clientY < r.top ||
                  e.clientY > r.bottom
                )
                  return stop()
                void release('p' + e.pointerId)
              }}
              onPointerCancel={() => stop()}
              onLostPointerCapture={(e) => {
                if (current.current?.key === 'p' + e.pointerId) stop()
              }}
            >
              <Hand size={18} />
              {linked ? 'Hold to tend' : 'Hold to practice'}
            </button>
          ) : (
            <button
              onClick={() => {
                c.stop()
                say('I released my watch. Earlier orders may still arrive.')
              }}
            >
              <Square size={14} />
              End watch
            </button>
          )}
          <button onClick={() => m.open('autonomy')} disabled={taking || sent} className="td-details">
            Instinct <ArrowUpRight size={14} />
          </button>
        </div>
        <div role="status" className="td-cue">
          {cue}
        </div>
        {linked && <KeepListening m={m} busy={taking || sent} />}
      </div>
    </section>
  )
}
