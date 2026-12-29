import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { accent, layOut, nearest, refocus, shimmer, weave, type Lens, type Reef, type Target } from './vast-reef'
import type { Cluster, Condition } from './vast-field'

type Props = {
  groups: Cluster[]
  lens: Lens
  quiet: boolean
  highlight?: number
  memory?: Condition
  choose: (target: Target) => void
}

export function VastCanvas(props: Props) {
  const back = useRef<HTMLCanvasElement>(null)
  const beam = useRef<HTMLCanvasElement>(null)
  const front = useRef<HTMLCanvasElement>(null)
  const scene = useRef<Reef | null>(null)
  const [hover, setHover] = useState<Target>()
  const draw = useRef<() => void>(() => {})
  const signature = useMemo(
    () => JSON.stringify(props.groups.map((g) => [g.id, ...g.voices.map((v) => [v.slot, v.condition, v.name])])),
    [props.groups],
  )
  const focus = JSON.stringify(props.lens)
  const current = useRef({ props, signature, focus, hover })
  current.current = { props, signature, focus, hover }
  useEffect(() => {
    const base = back.current!,
      light = beam.current!,
      layer = front.current!
    const b = base.getContext('2d'),
      a = light.getContext('2d'),
      f = layer.getContext('2d')
    if (!b || !a || !f) return
    let width = 0,
      height = 0,
      timer = 0,
      mapping = '',
      attention = ''
    const start = performance.now()
    function frame() {
      window.clearTimeout(timer)
      if (document.hidden || !width || !height || !b || !a || !f) return
      const { props, signature, focus, hover } = current.current
      const { groups, lens, quiet, highlight } = props
      const reset = mapping !== signature
      if (reset || !scene.current) {
        scene.current = layOut(groups, {}, width, height)
        weave(b, scene.current)
        mapping = signature
      }
      if (reset || attention !== focus) {
        refocus(scene.current, lens)
        accent(a, scene.current, lens)
        attention = focus
      }
      shimmer(f, scene.current, quiet ? 0 : (performance.now() - start) / 1000, highlight, hover, props.memory)
      if (!quiet) timer = window.setTimeout(frame, 42)
    }
    draw.current = frame
    function resize() {
      if (width === base.clientWidth && height === base.clientHeight) return
      width = base.clientWidth
      height = base.clientHeight
      if (!width || !height || !b || !a || !f) return
      // Keep all three surfaces inside the old pair's 6.2 MP pixel budget.
      const size = (c: CanvasRenderingContext2D, cap: number) => {
        const ratio = Math.min(2, devicePixelRatio, Math.sqrt(cap / (width * height)))
        c.canvas.width = Math.max(1, Math.floor(width * ratio))
        c.canvas.height = Math.max(1, Math.floor(height * ratio))
        c.setTransform(c.canvas.width / width, 0, 0, c.canvas.height / height, 0, 0)
      }
      size(b, 2600000)
      size(a, 1800000)
      size(f, 1800000)
      mapping = ''
      frame()
    }
    const observe = new ResizeObserver(resize)
    observe.observe(base)
    document.addEventListener('visibilitychange', frame)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', frame)
      observe.disconnect()
    }
  }, [])
  useEffect(() => {
    setHover(undefined)
  }, [signature, focus])
  useEffect(() => {
    draw.current()
  }, [signature, focus, props.quiet, props.highlight, props.memory, hover])
  function hit(event: MouseEvent, radius: number) {
    const bounds = front.current?.getBoundingClientRect()
    const view = scene.current
    if (!view || !bounds) return
    return nearest(view, event.clientX - bounds.left, event.clientY - bounds.top, radius)
  }
  return (
    <div
      className="vs-reef"
      aria-hidden="true"
      data-close={!!props.lens.group || props.lens.slot !== undefined || !!props.lens.held}
    >
      <canvas ref={back} />
      <canvas ref={beam} />
      <canvas
        ref={front}
        className={hover ? 'vs-close' : ''}
        onPointerMove={(e) => {
          if (e.pointerType === 'touch') return
          const target = hit(e, 19)
          if (target?.group !== hover?.group || target?.slot !== hover?.slot) setHover(target)
        }}
        onPointerLeave={() => setHover(undefined)}
        onClick={(e) => {
          const target = hit(e, 29)
          if (target) props.choose(target)
        }}
      />
      {hover && (
        <span
          className="vs-hint"
          style={{
            left: 'clamp(max(7.5vw,75px), ' + hover.x + 'px, calc(100% - max(7.5vw,75px)))',
            top: Math.max(54, hover.y),
          }}
        >
          {hover.label}
        </span>
      )}
    </div>
  )
}
