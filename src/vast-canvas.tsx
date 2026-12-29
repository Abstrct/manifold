import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { layOut, nearest, shimmer, weave, type Lens, type Reef, type Target } from './vast-reef'
import type { Cluster } from './vast-field'

type Props = {
  groups: Cluster[]
  lens: Lens
  quiet: boolean
  highlight?: number
  choose: (target: Target) => void
}

export function VastCanvas(props: Props) {
  const back = useRef<HTMLCanvasElement>(null)
  const front = useRef<HTMLCanvasElement>(null)
  const scene = useRef<Reef | null>(null)
  const current = useRef(props)
  current.current = props
  const [hover, setHover] = useState<Target>()
  const tip = useRef(hover)
  tip.current = hover
  const draw = useRef<(reset: boolean) => void>(() => {})
  const signature = JSON.stringify(
    props.groups.map((g) => [g.id, ...g.voices.map((v) => [v.slot, v.condition, v.name])]),
  )
  useEffect(() => {
    const base = back.current!,
      layer = front.current!
    const b = base.getContext('2d'),
      f = layer.getContext('2d')
    if (!b || !f) return
    let width = 0,
      height = 0,
      timer = 0
    const start = performance.now()
    function frame(reset = false) {
      window.clearTimeout(timer)
      if (!width || !height || !b || !f) return
      const { groups, lens, quiet, highlight } = current.current
      if (reset) {
        scene.current = layOut(groups, lens, width, height)
        weave(b, scene.current)
      }
      if (!scene.current || document.hidden) return
      shimmer(f, scene.current, quiet ? 0 : (performance.now() - start) / 1000, highlight, tip.current)
      if (!quiet) timer = window.setTimeout(frame, 42)
    }
    draw.current = frame
    function resize() {
      width = base.clientWidth
      height = base.clientHeight
      if (!width || !height || !b || !f) return
      const ratio = Math.min(2, devicePixelRatio, Math.sqrt(3100000 / (width * height)))
      base.width = layer.width = Math.round(width * ratio)
      base.height = layer.height = Math.round(height * ratio)
      b.setTransform(ratio, 0, 0, ratio, 0, 0)
      f.setTransform(ratio, 0, 0, ratio, 0, 0)
      frame(true)
    }
    const reveal = () => frame()
    const observe = new ResizeObserver(resize)
    observe.observe(base)
    document.addEventListener('visibilitychange', reveal)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', reveal)
      observe.disconnect()
    }
  }, [])
  useEffect(() => {
    setHover(undefined)
    draw.current(true)
  }, [signature, props.lens.group, props.lens.slot])
  useEffect(() => {
    draw.current(false)
  }, [props.quiet, props.highlight, hover])
  function hit(event: MouseEvent, radius: number) {
    const bounds = front.current?.getBoundingClientRect()
    const view = scene.current
    if (!view || !bounds) return
    return nearest(view, event.clientX - bounds.left, event.clientY - bounds.top, radius)
  }
  return (
    <div className="vs-reef" aria-hidden="true">
      <canvas ref={back} />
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
        <span className="vs-hint" style={{ left: hover.x, top: hover.y }}>
          {hover.label}
        </span>
      )}
    </div>
  )
}
