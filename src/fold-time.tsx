import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Download, Pause, Play, RotateCcw, Volume2, VolumeX, SkipForward } from 'lucide-react'
import { elapsed, thought, tint, type Nocturne } from './nocturne'
import { plate } from './nocturne-art'
import { foldPlan, foldSound, foldWav, original, type Stereo } from './nocturne-fold'
import { sampleRate } from './sonify'
import { sound } from './hearing'
import { illuminate } from './fold-light'
import { afterglow } from './afterglow'
import type { Props } from './nocturne-view'
import './fold-time.css'

function useGroove(n: Nocturne, pitch: number, width: number) {
  const [pcm, hear] = useState<Stereo>()
  const [failed, warn] = useState(false)
  useEffect(() => {
    let worker: Worker | undefined
    let gone = false
    function fallback() {
      worker?.terminate()
      if (gone) return
      try {
        hear(foldSound(n, pitch, width))
      } catch {
        warn(true)
      }
    }
    try {
      worker = new Worker(new URL('./fold-worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<Stereo>) => {
        if (!gone) hear(event.data)
        worker?.terminate()
      }
      worker.onerror = (e) => {
        e.preventDefault()
        if (!gone) fallback()
      }
      worker.postMessage({ n, pitch, width })
    } catch {
      fallback()
    }
    return () => {
      gone = true
      worker?.terminate()
    }
  }, [n, pitch, width])
  return { pcm, failed }
}

const clock = (t: number) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0')
export function FoldTime({ album: { n, source }, pitch, muted, toggle, enable, quiet, back }: Props) {
  const art = useRef<HTMLCanvasElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const [image, display] = useState('')
  const plan = useMemo(() => foldPlan(n), [n])
  const { pcm, failed } = useGroove(n, pitch, sound.nightWidth)
  const [play, run] = useState(true)
  const position = useRef(0)
  const [at, tick] = useState(0)
  const [saved, say] = useState('')
  const [restart, move] = useState(0)
  const [silent, warn] = useState(false)
  const done = at >= plan.duration
  const end = at >= plan.join
  const heard = n.hands.filter((h) => h.state !== 'lost').length
  const marked = useMemo(
    () => plan.events.filter(({ note }) => note.kind === 'mine' || note.kind === 'refine'),
    [plan],
  )
  const next = marked.find((e) => e.at > at + 0.36)
  const steps = marked.filter((e) => e.at <= at).length
  const current = plan.events.filter((e) => e.at <= at && at - e.at < 1.45).reverse()
  const highlight = current.find((e) => e.note.kind !== 'power') ?? current[0]
  const when = elapsed(Math.floor(original(at, plan, n)))
  const strands = plan.strands.filter((h) => at >= h.from && at < h.to)
  const beat = !end && highlight?.note
  const label = beat
    ? (beat.slot >= 0 ? 'Hand ' + (beat.slot + 1) + ' · ' : '') + thought(beat)
    : end
      ? heard + ' of ' + n.hands.length + ' in reach at the last reading.'
      : strands.length > 1
        ? strands.length + ' answers taking shape.'
        : strands.length === 1
          ? 'Hand ' + (strands[0].slot + 1) + ' · From start to answer.'
          : 'The quiet between signals.'
  const accent = beat ? tint(beat) : end ? '#a4ffe6' : '#ffdfad'
  function seek(to: number) {
    position.current = Math.max(0, Math.min(plan.duration, to))
    tick(position.current)
    if (position.current >= plan.duration) run(false)
    move((i) => i + 1)
  }
  function replay() {
    if (play) return run(false)
    if (!muted) enable()
    if (done) seek(0)
    run(true)
  }
  function save(offline = false) {
    if (!pcm) return
    try {
      const a = document.createElement('a')
      const file = offline
        ? afterglow(n, pcm, source === 'file', quiet)
        : new Blob([foldWav(pcm)], { type: 'audio/wav' })
      a.href = URL.createObjectURL(file)
      a.download = offline ? 'Manifold-Afterglow.html' : 'Manifold-Nocturne.wav'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 20000)
      say(
        offline ? 'Open the saved HTML in a browser to hear this night offline.' : 'WAV prepared on this device.',
      )
    } catch {
      say('I couldn’t save the sound here.')
    }
  }
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([plate(n)], { type: 'image/svg+xml' }))
    display(url)
    title.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
    const rest = () => {
      if (document.hidden) run(false)
    }
    document.addEventListener('visibilitychange', rest)
    return () => {
      document.removeEventListener('visibilitychange', rest)
      URL.revokeObjectURL(url)
    }
  }, [n])
  useEffect(() => {
    const canvas = art.current
    const start = position.current
    if (!canvas) return
    illuminate(canvas, n, plan, start, quiet)
    if (!play || !pcm || document.hidden) return
    const bus = muted ? undefined : sound.nightOutput
    let stop = () => {}
    let timer = 0,
      last = -1,
      lastText = -1
    const wall = performance.now()
    let seconds = () => (performance.now() - wall) / 1000
    if (bus) {
      const { ctx, output } = bus
      const buffer = ctx.createBuffer(2, pcm.left.length, sampleRate)
      buffer.getChannelData(0).set(pcm.left)
      buffer.getChannelData(1).set(pcm.right)
      const signal = ctx.createBufferSource()
      signal.buffer = buffer
      const gain = ctx.createGain()
      signal.connect(gain).connect(output)
      const from = ctx.currentTime + 0.02
      gain.gain.setValueAtTime(0, from)
      gain.gain.linearRampToValueAtTime(0.76, from + 0.035)
      signal.start(from, start)
      seconds = () => Math.max(0, ctx.currentTime - from)
      stop = () => {
        gain.gain.cancelScheduledValues(ctx.currentTime)
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.009)
        signal.stop(ctx.currentTime + 0.05)
      }
    }
    warn(!muted && !bus)
    function frame() {
      const value = Math.min(start + seconds(), plan.duration)
      position.current = value
      const over = value === plan.duration
      if (over || value - last >= (quiet ? 0.45 : 1 / 50)) {
        illuminate(canvas!, n, plan, value, quiet)
        last = value
      }
      if (over || value - lastText > 0.12) {
        tick(value)
        lastText = value
      }
      if (over) run(false)
      else timer = requestAnimationFrame(frame)
    }
    timer = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(timer)
      stop()
    }
  }, [muted, play, restart, pcm, quiet, n, plan])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.metaKey || e.altKey || e.ctrlKey || e.defaultPrevented) return
      if (e.key === 'Escape') {
        e.preventDefault()
        back()
        return
      }
      if (e.key.toLowerCase() === 'm' && !e.repeat) {
        toggle()
        return
      }
      if (e.target instanceof HTMLInputElement) return
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        seek(position.current + (e.key === 'ArrowRight' ? 2 : -2))
      }
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement) && !e.repeat) {
        e.preventDefault()
        replay()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  return (
    <div className="nc ft" data-quiet={quiet} style={{ '--nc-accent': accent } as React.CSSProperties}>
      <div className="nc-top">
        <button onClick={back} title="Nocturne [Esc]">
          <ArrowLeft />
          Nocturne
        </button>
        <div className="nc-sign">
          <img alt="" src="./mark.svg" />
          MANIFOLD
        </div>
        <button onClick={toggle} aria-pressed={!muted} aria-label="Sound" title="Sound [M]">
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
      </div>
      <div className="nc-main" role="main">
        <div className="nc-record">
          {image && (
            <img
              src={image}
              draggable={false}
              alt="A bright point traces the night from the center out. Changes reach the hands that felt them."
            />
          )}
          <canvas ref={art} width="1080" height="1080" aria-hidden />
        </div>
        <article>
          <div className="nc-source">
            {source === 'here' ? 'Pressed here' : source === 'file' ? 'File · unverified' : 'Kite’s first night'}{' '}
            · Replay only
          </div>
          <h1 ref={title} tabIndex={-1}>
            {end ? (heard ? 'Still here.' : 'Out of reach.') : 'Time folds.'}
          </h1>
          <div className="nc-time">
            {when} / {elapsed(n.span)}
          </div>
          <p className="nc-line">
            {failed
              ? 'I couldn’t render this sound. Return to Nocturne to hear each change.'
              : !pcm
                ? 'Drawing the night in…'
                : silent
                  ? 'Sound is unavailable. Try unmuting again.'
                  : label}
          </p>
          <div className="ft-readings">
            <span>
              {n.hands.length} {n.hands.length === 1 ? 'hand' : 'hands'}
            </span>
            <span>
              {n.notes.length} {n.notes.length === 1 ? 'change' : 'changes'}
            </span>
            <span>
              {steps} / {marked.length} earned
            </span>
          </div>
          <div className="nc-rail">
            <div className="ft-track">
              <svg viewBox="0 0 500 30" preserveAspectRatio="none" aria-hidden>
                {plan.events.map(({ note, at }, i) => {
                  const x = (at * 500) / plan.duration
                  const h = note.kind === 'power' ? 3 : note.kind === 'mine' || note.kind === 'refine' ? 13 : 7
                  return (
                    <path
                      key={i}
                      d={'M' + x + ' ' + (15 - h) + 'v' + 2 * h}
                      stroke={tint(note)}
                      strokeWidth={h > 7 ? 2 : 1}
                      opacity={h === 3 ? 0.44 : 0.95}
                    />
                  )
                })}
              </svg>
              <input
                type="range"
                aria-label="Time in the fold"
                aria-valuetext={clock(at) + ' of ' + clock(plan.duration) + '. ' + when + '. ' + label}
                min={0}
                max={plan.duration}
                value={at}
                step={0.1}
                onChange={(e) => {
                  run(false)
                  seek(+e.target.value)
                }}
              />
            </div>
            <span>
              {clock(at)} / {clock(plan.duration)}
            </span>
          </div>
          <div className="nc-transport">
            <button className="nc-live" disabled={!pcm} onClick={replay}>
              {play ? <Pause /> : done ? <RotateCcw /> : <Play />}
              {play ? 'Pause' : done ? 'Play again' : 'Continue'}
            </button>
            <button
              className="ft-jump"
              disabled={end || !pcm}
              onClick={() => {
                if (!muted) enable()
                seek(next ? next.at - 0.35 : plan.join)
                run(true)
              }}
            >
              <SkipForward />
              {next ? 'Next step' : 'Last reading'}
            </button>
          </div>
          <div className="nc-save">
            <div className="ft-copies">
              <button disabled={!pcm} onClick={() => save()}>
                <Download />
                Save sound · WAV
              </button>
              <button disabled={!pcm} onClick={() => save(true)}>
                <Download />
                Keep offline · HTML
              </button>
            </div>
            <p role="status">
              {saved ||
                (done ? 'The night has passed. ' : '') +
                  'The offline player keeps the picture, sound and timings. Hand numbers only.'}
            </p>
            {(!!n.missing || n.broken || n.witness) && (
              <p>
                {n.witness ? 'Public watch. ' : ''}
                {n.broken ? 'Interrupted. ' : ''}
                {n.missing ? n.missing + ' earlier changes missing.' : ''}
              </p>
            )}
          </div>
        </article>
      </div>
    </div>
  )
}
