import { useEffect, useRef } from 'react'
import type { Present } from './present'
import { generate, render, type Field } from './birth-field'
type Props = { clock: () => number; quiet: boolean; rest: boolean; stage: string; live?: Present }
export function FirstSight(p: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const field = useRef<Field | null>(null)
  const props = useRef(p)
  props.current = p
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!
    const data = (field.current ??= generate())
    ctx.setTransform(1, 0, 0, 1, 970, 560)
    ctx.globalCompositeOperation = 'lighter'
    let last = -100,
      frame = 0
    const draw = (t: number) => {
      if (!p.quiet) frame = requestAnimationFrame(draw)
      if (document.hidden || t - last < 33) return
      last = t
      const { clock, rest, live } = props.current
      render(ctx, data, p.quiet ? 0 : t, clock(), rest, live)
    }
    const restore = () => {
      if (p.quiet && !document.hidden) draw(last + 100)
    }
    document.addEventListener('visibilitychange', restore)
    draw(0)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', restore)
    }
  }, [p.quiet, p.quiet ? p.stage : '', p.rest])
  return <canvas className="bl-sight" ref={canvas} width={1940} height={1120} aria-hidden />
}
