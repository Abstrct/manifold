import { useEffect, useRef, useState } from 'react'
import { AudioLines, Pause, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { tuneNight, usualNight, type NightMix } from './dream-sound'

const key = 'echo.dream.mix.v1'
export function readBlend() {
  try {
    return tuneNight(JSON.parse(localStorage.getItem(key) || 'null'))
  } catch {
    return usualNight
  }
}
const sliders = [
  ['seconds', 'Breath length', 5, 15, 0.1],
  ['depth', 'Breath depth', 0, 0.35, 0.01],
  ['rest', 'Resting motors', 0.1, 1, 0.01],
  ['work', 'Working motors', 0.1, 1, 0.01],
] as const
type Props = {
  open: boolean
  show: (value: boolean) => void
  running: boolean
  mix: NightMix
  set: (next: NightMix) => void
  preview: boolean
  listen: () => void
  ready: boolean
  muted: boolean
}
export function DreamBlend({ open, show, running, mix, set, preview, listen, ready, muted }: Props) {
  const [since, begin] = useState<number>()
  const [note, report] = useState('')
  const [saved, remember] = useState(true)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: 'nearest' })
    else begin(undefined)
  }, [open])
  useEffect(() => {
    if (since === undefined) return
    const timer = window.setTimeout(() => {
      begin(undefined)
      report('The pace stayed the same. Try a breath between 5 and 15 seconds.')
    }, 15000)
    return () => window.clearTimeout(timer)
  }, [since])
  function change(patch: Partial<NightMix>) {
    if (patch.seconds !== undefined) begin(undefined)
    const next = tuneNight({ ...mix, ...patch })
    set(next)
    report('')
    try {
      localStorage.setItem(key, JSON.stringify(next))
      remember(true)
    } catch {
      remember(false)
    }
  }
  function breathe() {
    const now = performance.now()
    if (since === undefined) {
      begin(now)
      report('Tap again at the start of your next breath.')
      return
    }
    begin(undefined)
    const seconds = Math.round((now - since) / 100) / 10
    if (seconds < 5 || seconds > 15) {
      report('The pace stayed the same. Try a breath between 5 and 15 seconds.')
      return
    }
    change({ seconds })
    report('One breath every ' + seconds + ' seconds.')
  }
  return (
    <div ref={ref} className="dm-blend">
      <button className="dm-plain" aria-expanded={open} onClick={() => show(!open)}>
        <SlidersHorizontal size={15} /> {open ? 'Close sound controls' : 'Shape the sound'}
      </button>
      {open && (
        <section aria-label="Dream sound">
          <div className="dm-pace">
            <button className="dm-plain" onClick={breathe} aria-pressed={since !== undefined}>
              {since !== undefined ? 'Next breath' : 'Follow my breath'}
            </button>
            <span role="status">{note || 'Tap at the start of two breaths. No microphone.'}</span>
          </div>
          <div className="dm-sliders">
            {sliders.map(([key, title, min, max, step]) => {
              const value =
                key === 'seconds' ? mix[key].toFixed(1) + ' s' : Math.round((100 * mix[key]) / max) + '%'
              return (
                <label key={key}>
                  {title} <span>{value}</span>
                  <input
                    aria-label={title}
                    aria-valuetext={value}
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={mix[key]}
                    onChange={(e) => change({ [key]: e.target.valueAsNumber })}
                  />
                </label>
              )
            })}
          </div>
          <div className="dm-pace">
            {!running && (
              <button className="dm-plain" disabled={!ready || muted} onClick={listen}>
                {preview ? <Pause size={15} /> : <AudioLines size={15} />}{' '}
                {preview ? 'End preview' : 'Listen for 20 s'}
              </button>
            )}
            <button className="dm-plain" onClick={() => change(usualNight)}>
              <RotateCcw size={14} /> Reset mix
            </button>
          </div>
          <p className="dm-small">
            {muted ? 'Sound is off. ' : ''}
            {saved ? 'This mix stays on this device.' : 'The mix will last until I leave.'} Only the sleeping
            field changes.
          </p>
        </section>
      )}
    </div>
  )
}
