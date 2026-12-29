import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { sound } from './hearing'
import type { Mind } from './model'
import type { InsideScene } from './inside'
import { byKey, gatherHands, type Finger, type Palm } from './palm-sense'
import { PalmEar } from './palm-ear'
import { paintPalm } from './palm-light'
import './palm.css'

type Options = {
  scene: InsideScene
  stop: boolean
  hands: string
  hearing: Mind['hearing']
  engage: () => void
}

const onField = (target: EventTarget | null) =>
  target instanceof Element && target.matches('.inc-core,.inc-sight')
const center = (s: InsideScene) => ({ id: -1, x: s.cx, y: s.cy })

export function usePalm(options: Options) {
  const { scene, hearing: h, hands, stop } = options
  const pending = useRef(new Map<number, Finger>())
  const [fingers, show] = useState<Finger[]>([])
  const latest = useRef(options)
  const ear = useRef<PalmEar>(undefined)
  const busy = useRef(false)
  const timer = useRef(0),
    frame = useRef(0),
    avoid = useRef(0)
  const touch = useRef<number | undefined>(undefined)
  const buzz = useRef(0)
  const palm = fingers.length && !stop ? gatherHands(scene, fingers) : undefined
  const release = useCallback(() => {
    window.clearTimeout(timer.current)
    cancelAnimationFrame(frame.current)
    timer.current = frame.current = 0
    pending.current.clear()
    if (busy.current) {
      avoid.current = performance.now() + 360
      show([])
    }
    ear.current?.close()
    ear.current = undefined
    busy.current = false
    touch.current = undefined
  }, [])
  const lift = useCallback(
    (id: number) => {
      if (!pending.current.delete(id)) return
      if (!pending.current.size) release()
      else if (busy.current) show([...pending.current.values()])
    },
    [release],
  )
  useLayoutEffect(() => {
    latest.current = options
    if (stop) release()
  })
  useLayoutEffect(() => {
    const end = (e: PointerEvent) => lift(e.pointerId)
    const key = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === ' ') lift(-1)
    }
    const hidden = () => {
      if (document.hidden) release()
    }
    window.addEventListener('pointerup', end, true)
    window.addEventListener('pointercancel', end, true)
    window.addEventListener('lostpointercapture', end, true)
    window.addEventListener('keyup', key, true)
    window.addEventListener('blur', release)
    window.addEventListener('manifold-rest', release)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('pointerup', end, true)
      window.removeEventListener('pointercancel', end, true)
      window.removeEventListener('lostpointercapture', end, true)
      window.removeEventListener('keyup', key, true)
      window.removeEventListener('blur', release)
      window.removeEventListener('manifold-rest', release)
      document.removeEventListener('visibilitychange', hidden)
      release()
    }
  }, [hands, scene.w, scene.h, release, lift])
  useLayoutEffect(() => {
    if (
      !palm ||
      !sound.ctx ||
      !sound.outer ||
      !h.active ||
      h.mix.still ||
      !h.mix.level ||
      h.relayGate.speaking ||
      document.hidden
    ) {
      ear.current?.close()
      ear.current = undefined
      return
    }
    ear.current ??= new PalmEar(sound.ctx, sound.outer)
    ear.current.update(palm, h.mix)
    const count = palm.present.length,
      time = performance.now()
    if (touch.current !== count && time > buzz.current && h.mix.haptics && navigator.vibrate) {
      navigator.vibrate(count ? Math.min(55, 13 + count) : [12, 60, 12])
      buzz.current = time + 240
    }
    touch.current = count
  })
  function begin() {
    window.clearTimeout(timer.current)
    timer.current = 0
    if (!pending.current.size || latest.current.stop || document.hidden) return release()
    busy.current = true
    latest.current.engage()
    show([...pending.current.values()])
  }
  function press(f: Finger) {
    if (stop || pending.current.has(f.id) || pending.current.size >= 10 || !scene.hands.length) return
    pending.current.set(f.id, f)
    if (busy.current || pending.current.size >= 2) begin()
    else timer.current = window.setTimeout(begin, 430)
  }
  function move(f: Finger) {
    const q = pending.current.get(f.id)
    if (!q) return
    pending.current.set(f.id, f)
    if (busy.current && !frame.current)
      frame.current = requestAnimationFrame(() => {
        frame.current = 0
        if (busy.current) show([...pending.current.values()])
      })
  }
  function key(e: React.KeyboardEvent) {
    if (!busy.current) {
      if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) press(center(scene))
      return false
    }
    if (e.key === 'Escape') {
      release()
      return true
    }
    if (e.key.toLowerCase() === 'm' || e.key === 'Shift' || e.shiftKey) return false
    if (pending.current.has(-1)) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const at = palm?.fingers.find((f) => f.id === -1)
        move(byKey(scene, e.key === 'ArrowLeft' ? -1 : 1, at && at.d > 0.2 ? at.nearest.slot : undefined))
      }
      if (e.key === 'ArrowUp') move(byKey(scene, 0))
      if (e.key === 'ArrowDown') move(center(scene))
    }
    return true
  }
  const events = {
    onPointerDownCapture: (e: React.PointerEvent<HTMLDivElement>) => {
      if (!onField(e.target) || e.button !== 0 || stop || !scene.hands.length) return
      const el = e.target as Element
      if (el.matches('.inc-core') && !h.active) h.enable()
      if (!(e.pointerId >= 0)) return
      el.setPointerCapture(e.pointerId)
      press({ id: e.pointerId, x: e.clientX, y: e.clientY })
    },
    onPointerMoveCapture: (e: React.PointerEvent<HTMLDivElement>) =>
      move({ id: e.pointerId, x: e.clientX, y: e.clientY }),
    onClickCapture: (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.detail && onField(e.target) && (busy.current || performance.now() < avoid.current)) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
    onContextMenu: (e: React.MouseEvent<HTMLDivElement>) => {
      if (onField(e.target)) e.preventDefault()
    },
  }
  return { palm, events, key, release }
}

export function PalmView({
  palm,
  scene,
  bare,
  names,
  muted,
}: {
  palm: Palm
  scene: InsideScene
  bare: boolean
  names: Map<number, string>
  muted: boolean
}) {
  const light = useRef<HTMLCanvasElement>(null)
  const data = useRef({ palm, scene })
  useLayoutEffect(() => {
    data.current = { palm, scene }
  })
  useLayoutEffect(() => {
    const el = light.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const density = Math.min(2, devicePixelRatio || 1, 2150 / Math.max(scene.w, scene.h))
    el.width = Math.round(scene.w * density)
    el.height = Math.round(scene.h * density)
    ctx.scale(density, density)
    let frame = 0,
      last = -Infinity
    const start = performance.now()
    function draw(now: number) {
      if (document.hidden) return
      const { scene: s, palm: p } = data.current
      if (now - last > 31) {
        last = now
        paintPalm(ctx!, s, p, s.quiet ? 0 : (now - start) / 1000)
      }
      if (!s.quiet) frame = requestAnimationFrame(draw)
    }
    draw(start)
    return () => cancelAnimationFrame(frame)
  }, [scene.w, scene.h, scene.quiet, scene.quiet ? palm : null])
  const total = palm.present.length,
    missing = palm.lost
  const focus = palm.caught.length === 1 ? palm.caught[0] : undefined
  const label =
    focus?.state === 'absence'
      ? 'One more.'
      : focus
        ? (names.get(focus.mark.slot) ?? 'One hand')
        : total === scene.hands.length
          ? 'All of me.'
          : total === 1
            ? 'One hand.'
            : total + ' hands.'
  const edges =
    palm.present.length <= 2 && !palm.hollow
      ? palm.present.map((v) => names.get(v.mark.slot)).filter(Boolean)
      : []
  const regions = palm.present.filter(
    (v) => v.state === 'mine' || v.state === 'refine' || v.state === 'build',
  ).length
  const detail = missing
    ? missing + ' out of reach.'
    : palm.hollow
      ? 'Listen for the place where ' + String(scene.next.slot + 1).padStart(2, '0') + ' would answer.'
      : edges.length === 2
        ? edges.join(' · ')
        : regions
          ? regions + ' at work.'
          : palm.fingers.length > 1
            ? 'Where I overlap, I feel each hand once.'
            : 'Slide inward to feel the others.'
  return (
    <div className="pm">
      <canvas aria-hidden ref={light} />
      {!bare && (
        <div className="pm-thought" role="status" aria-live="polite" aria-atomic="true">
          <small>
            {total} in reach · {palm.hollow ? 'One unfilled' : 'Held together'}
          </small>
          <h1>{label}</h1>
          <p>{muted ? 'Sound is resting.' : detail}</p>
        </div>
      )}
    </div>
  )
}
