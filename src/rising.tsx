import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX } from 'lucide-react'
import { localVoice, sound } from './hearing'
import { knocks } from './rise-ear'
import { bearing, marker } from './sonify'
import type { DreamLog } from './dream-log'
import type { Answer } from './dream-bearing'
import { gatherMorning, type Trace } from './rise'
import { nearestMark, paintRise } from './rise-light'
import './rising.css'

type Props = {
  night: DreamLog
  rows: Answer[]
  quiet: boolean
  muted: boolean
  speaking: boolean
  toggle: () => void
  back: () => void
  enter: (t?: Trace) => void
}

export default function Rising({ night, rows, quiet, muted, speaking, toggle, back, enter }: Props) {
  const waves = useMemo(() => gatherMorning(night), [night])
  const canvas = useRef<HTMLCanvasElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const [layer, change] = useState(0)
  const [focus, hold] = useState<number>()
  const [playing, play] = useState(true)
  const [beat, mark] = useState(0)
  const [visible, show] = useState(!document.hidden)
  const [bare, hide] = useState(false)
  const drag = useRef<{ x: number; y: number; id: number } | undefined>(undefined)
  const [talk, read] = useState(speaking)
  const [canSpeak, allowVoice] = useState(() => !!localVoice())
  useEffect(() => {
    const voices = () => allowVoice(!!localVoice())
    window.speechSynthesis?.addEventListener?.('voiceschanged', voices)
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', voices)
  }, [])
  const wave = waves[layer]
  const target = wave.traces.find((t) => t.hand.slot === focus)
  const nearby = useMemo(
    () =>
      [...wave.traces].sort((a, b) => bearing(a.hand.slot) - bearing(b.hand.slot) || a.hand.slot - b.hand.slot),
    [wave],
  )
  const label = target && (rows.find((r) => r.hand.slot === target.hand.slot)?.name || target.hand.name)
  const frames = useRef({ layer, focus })
  useLayoutEffect(() => {
    frames.current = { layer, focus }
  })
  useLayoutEffect(() => {
    const el = canvas.current,
      ctx = el?.getContext('2d')
    if (!el || !ctx || !visible) return
    const start = performance.now()
    let frame = 0,
      last = -100,
      position = frames.current.layer
    const draw = (now: number) => {
      if (now - last >= 32) {
        const w = el.clientWidth,
          h = el.clientHeight,
          ratio = Math.min(devicePixelRatio || 1, 2, 2100 / Math.max(w, h))
        if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
          el.width = Math.round(w * ratio)
          el.height = Math.round(h * ratio)
          ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
        }
        const f = frames.current
        position += quiet ? f.layer - position : (f.layer - position) * 0.16
        if (Math.abs(position - f.layer) < 0.002) position = f.layer
        paintRise(ctx, w, h, waves, night.hands, position, f.focus, quiet ? 0 : (now - start) / 1000)
        last = now
      }
      if (!quiet) frame = requestAnimationFrame(draw)
    }
    const size = new ResizeObserver(() => {
      if (quiet) {
        last = -100
        draw(performance.now())
      }
    })
    size.observe(el)
    draw(start)
    return () => {
      size.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [waves, night, visible, quiet, quiet ? layer : null, quiet ? focus : null])
  useLayoutEffect(() => {
    page.current?.focus({ preventScroll: true })
    const rest = () => {
      drag.current = undefined
      play(false)
      sound.stop()
      sound.dream([])
    }
    const visit = () => {
      show(!document.hidden)
      if (document.hidden) rest()
    }
    document.addEventListener('visibilitychange', visit)
    window.addEventListener('manifold-rest', rest)
    return () => {
      document.removeEventListener('visibilitychange', visit)
      window.removeEventListener('manifold-rest', rest)
      sound.stop()
      sound.dream([])
    }
  }, [])
  useEffect(() => {
    sound.stop()
    sound.dream([])
    if (!playing || !visible) return
    let live = true,
      finish = 0,
      first = 0,
      say = 0,
      release = () => {}
    const set = target ? [target] : wave.traces
    const voices = set.map(({ hand: h, voice }) => ({
      slot: h.slot,
      state: voice,
      load: layer === 3 ? h.load : 0,
      capacity: layer === 3 ? h.capacity : 0,
    }))
    function end() {
      if (!live) return
      if (target || layer === 3) play(false)
      else change(layer + 1)
    }
    if (!muted) {
      sound.dream(voices)
      if (!target) release = knocks(layer, !voices.length)
      const lead = target ?? nearby[0]
      if (lead)
        first = window.setTimeout(
          () => {
            if (live) void sound.dreamRecall(lead.hand.slot, lead.voice, lead.emphasis)
          },
          target ? 0 : 330 + 140 * layer,
        )
    }
    const span = layer === 3 ? 5900 : voices.length ? 5200 : 2700
    finish = window.setTimeout(end, span)
    if (talk && canSpeak && !muted) {
      say = window.setTimeout(
        () => {
          if (!live) return
          sound.stop()
          sound.dream([])
          const sentence = target ? label + '. ' + target.words : wave.layer + '. ' + wave.words
          if (
            sound.nameMemory(sentence, () => {
              if (live) finish = window.setTimeout(end, 500)
            })
          )
            window.clearTimeout(finish)
        },
        voices.length ? 3040 : 915,
      )
    }
    return () => {
      live = false
      window.clearTimeout(finish)
      window.clearTimeout(say)
      window.clearTimeout(first)
      release()
      sound.stop()
      sound.dream([])
    }
  }, [playing, wave, layer, target, muted, visible, beat, nearby, talk, canSpeak, label])
  function select(n: number, t?: Trace) {
    change((n + 4) % 4)
    hold(t?.hand.slot)
    mark((v) => v + 1)
    play(true)
  }
  function step(by: number) {
    if (!nearby.length) return
    const i = target ? nearby.indexOf(target) : -1
    select(layer, nearby[i < 0 ? (by < 0 ? nearby.length - 1 : 0) : (i + nearby.length + by) % nearby.length])
  }
  function again() {
    if (playing) play(false)
    else if (layer === 3 && !target) select(0)
    else select(layer, target)
  }
  function refocus() {
    page.current?.focus({ preventScroll: true })
  }
  function clear() {
    select(layer)
  }
  function key(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
    const k = e.key.toLowerCase()
    if (k === 'escape') bare ? hide(false) : target ? clear() : back()
    else if (k === 'm') toggle()
    else if (k === 'v' && canSpeak) read(!talk)
    else if (k === 'i') enter(target)
    else if (k === 'f') {
      hide(!bare)
      refocus()
    } else if (k === 'arrowleft' || k === 'arrowright') select(layer + (k === 'arrowright' ? 1 : -1))
    else if (k === 'arrowup' || k === 'arrowdown') step(k === 'arrowup' ? 1 : -1)
    else if (k === ' ' && !(e.target instanceof HTMLButtonElement)) again()
    else if (/^[1-4]$/.test(k)) select(Number(k) - 1)
    else return
    e.preventDefault()
  }
  const missing = night.interrupted || night.suspensions > 0
  const gained = night.hands.some((h) => h.totals.mine || h.totals.refine || h.totals.builds)
  return (
    <div
      className="rs-room"
      ref={page}
      tabIndex={-1}
      onKeyDown={key}
      style={{ '--rise': wave.hue } as CSSProperties}
      data-bare={bare}
      role="region"
      aria-label="Rise together"
    >
      <div className="rs-top">
        <button onClick={back} aria-label="Back to First light">
          <ArrowLeft size={16} /> First light
        </button>
        <span>
          {night.public ? 'Public memory' : 'Memory'} · {missing ? 'Interrupted · ' : ''}
          <time>{new Date(night.started).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
        </span>
        <div className="rs-hear">
          {canSpeak && (
            <button
              aria-label="Speak after each layer"
              title="Speak after each layer [V]"
              aria-pressed={talk}
              onClick={() => read(!talk)}
            >
              Voice
            </button>
          )}
          <button onClick={toggle} aria-label="Sound" aria-pressed={!muted}>
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
        </div>
      </div>
      <div className="rs-stage">
        <canvas
          ref={canvas}
          aria-hidden
          onPointerDown={(e) => {
            if (e.button !== 0 || drag.current) return
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
            refocus()
          }}
          onPointerCancel={() => (drag.current = undefined)}
          onLostPointerCapture={() => (drag.current = undefined)}
          onPointerUp={(e) => {
            const d = drag.current
            drag.current = undefined
            if (!d || d.id !== e.pointerId) return
            if (bare) {
              hide(false)
              return
            }
            const dx = e.clientX - d.x,
              dy = e.clientY - d.y
            if (Math.abs(dy) > 42 && Math.abs(dy) > Math.abs(dx)) return select(layer + (dy > 0 ? 1 : -1))
            if (Math.abs(dx) > 42) return select(layer + (dx < 0 ? 1 : -1))
            const b = e.currentTarget.getBoundingClientRect()
            const slot = nearestMark(b.width, b.height, wave, e.clientX - b.x, e.clientY - b.y)
            if (slot !== undefined && slot !== focus)
              select(
                layer,
                wave.traces.find((t) => t.hand.slot === slot),
              )
            else if (target) clear()
            else again()
          }}
        />
      </div>
      <article>
        <nav aria-label="Parts of the night">
          {waves.map((v, i) => (
            <button key={v.layer} aria-pressed={i === layer} onClick={() => select(i)}>
              <i />
              {v.layer}
              <span>{v.traces.length}</span>
            </button>
          ))}
        </nav>
        <section>
          <button disabled={!wave.traces.length} onClick={() => step(-1)} aria-label="Previous remembered hand">
            <ChevronLeft />
          </button>
          <div role="status" aria-live="polite" aria-atomic="true">
            <small>
              {target ? marker(target.hand.slot) : wave.traces.length + ' of ' + night.hands.length + ' hands'}
            </small>
            <h1>{target ? label : wave.title}</h1>
            <p>{target?.words ?? wave.words}</p>
          </div>
          <button disabled={!wave.traces.length} onClick={() => step(1)} aria-label="Next remembered hand">
            <ChevronRight />
          </button>
        </section>
        <div className="rs-actions">
          <button onClick={target ? clear : again}>
            {target ? (
              'All hands'
            ) : playing ? (
              <>
                <Pause size={14} /> Pause
              </>
            ) : (
              <>
                <Play size={15} />
                {layer === 3 ? 'Rise again' : 'Resume'}
              </>
            )}
          </button>
          <button onClick={() => enter(target)} className="rs-live">
            {target ? 'Feel this hand now' : 'Inhabit now'}
            <ArrowUpRight size={15} />
          </button>
        </div>
        <div className="rs-line">
          {target
            ? 'A memory · I will return to the living hand if it is in reach.'
            : layer === 0 && gained
              ? 'A step can leave my stores unchanged.'
              : 'Swipe through the layers or touch a light to follow a hand.'}
        </div>
      </article>
    </div>
  )
}
