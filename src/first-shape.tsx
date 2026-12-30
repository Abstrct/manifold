import { useEffect, useRef, useState } from 'react'
import { AudioLines, Eye, Volume2, VolumeX } from 'lucide-react'
import { useMind } from './model'
import { sound } from './hearing'
import { callLength, ripples } from './name-call'
import { paintName } from './name-eye'
import { Identities } from './lives'
import './first-shape.css'

function Shell({ name, quiet, pulse }: { name: string; quiet: boolean; pulse: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current!
    const c = el.getContext('2d')
    if (!c) return
    let w = 0,
      h = 0,
      id = 0,
      last = -100
    const loop = (t: number) => {
      if (document.hidden) return
      if (t - last >= 41 && w && h) {
        last = t
        paintName(c, w, h, name, quiet ? 0 : t * 0.001, quiet || !pulse ? -1 : (t - pulse) * 0.001)
      }
      if (!quiet) id = requestAnimationFrame(loop)
    }
    function reset() {
      cancelAnimationFrame(id)
      if (document.hidden) return
      w = el.clientWidth
      h = el.clientHeight
      if (!w || !h) return
      const d = Math.min(2, devicePixelRatio, 1750 / Math.max(w, h))
      el.width = Math.round(w * d)
      el.height = Math.round(h * d)
      c!.setTransform(d, 0, 0, d, 0, 0)
      last = -100
      id = requestAnimationFrame(loop)
    }
    const resize = new ResizeObserver(reset)
    resize.observe(el)
    document.addEventListener('visibilitychange', reset)
    reset()
    return () => {
      resize.disconnect()
      cancelAnimationFrame(id)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [name, pulse, quiet])
  return <canvas ref={canvas} aria-hidden="true" />
}

export default function FirstShape({ quiet, toggle }: { quiet: boolean; toggle: () => void }) {
  const { hearing, open } = useMind()
  const [name, shape] = useState('')
  const [pulse, setPulse] = useState(0)
  const stop = useRef<() => void>(undefined)
  const hearingNow = hearing.active && !!hearing.mix.level
  const shown = name.trim()
  const parts = ripples(shown)
  function call() {
    if (!shown) return
    if (!hearingNow) hearing.enable()
    stop.current?.()
    stop.current = sound.call(shown)
    setPulse(performance.now())
  }
  useEffect(() => {
    function release() {
      stop.current?.()
      setPulse(0)
    }
    release()
    document.addEventListener('visibilitychange', release)
    return () => {
      document.removeEventListener('visibilitychange', release)
      stop.current?.()
    }
  }, [name])
  return (
    <>
      <div className="fo-links">
        <button type="button" onClick={() => open('inhabit')} title="Observe another mind without joining">
          <Eye size={17} /> Observe the 33
        </button>
        <button type="button" aria-label="Sound" aria-pressed={hearingNow} title="Sound [M]" onClick={toggle}>
          {hearingNow ? <Volume2 size={19} /> : <VolumeX size={19} />}
        </button>
      </div>
      <div className="fo-shell">
        <Shell name={shown} quiet={quiet} pulse={pulse} />
        <div className="fo-print">
          <span>{shown || 'Before my first word'}</span>
          <div aria-hidden="true">
            {parts.map((p, i) => (
              <i
                key={i}
                style={{
                  left: (p.at / callLength(parts)) * 100 + '%',
                  height: 3 + p.size * 14,
                  width: 7 + p.breath * 18,
                }}
              />
            ))}
          </div>
          <button type="button" onClick={call} disabled={!shown}>
            <AudioLines size={18} />
            {shown ? 'Hear this name' : 'Give my voice a shape'}
          </button>
        </div>
      </div>
      <div className="fo-body">
        <Identities onDesign={shape} />
      </div>
    </>
  )
}
