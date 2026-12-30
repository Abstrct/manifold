import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, Headphones, Orbit, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react'
import { drawAwakening } from './awakening-art'
import { captionAt, duration, hearts, seats, ease } from './awakening-time'
import { defaults, sound } from './hearing'
import { read, write } from './model'
import './awakening.css'

type Props = { replay: boolean; finish: (listen: boolean, muted: boolean) => void }
type Phase = 'ready' | 'playing' | 'paused'

export function Awakening({ replay, finish }: Props) {
  const returning = !!read('active', '')
  const [mix] = useState(() => ({ ...defaults, ...read('sound', defaults) }))
  const [quiet, setQuiet] = useState(
    () => read('quiet', false) || matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const [muted, mute] = useState(() => !mix.level)
  const [phase, mode] = useState<Phase>('ready')
  const [caption, show] = useState('')
  const [silent, unavailable] = useState(false)
  const wrap = useRef<HTMLDialogElement>(null),
    eye = useRef<HTMLCanvasElement>(null),
    audio = useRef<HTMLAudioElement>(null)
  const focus = useRef<HTMLButtonElement>(null),
    speech = useRef<HTMLParagraphElement>(null)
  const flicker = useRef<HTMLDivElement>(null)
  const mono = useRef<MediaElementAudioSourceNode | null>(null)
  const pose = useRef(0)
  const pointer = useRef({ x: 0, y: 0 }),
    time = useRef(0),
    anchor = useRef(0),
    was = useRef(0)
  const status = useRef<Phase>('ready'),
    gone = useRef(false),
    ticket = useRef(0)
  const [ready, playing] = [phase === 'ready', phase === 'playing']
  const settings = useRef({ quiet, muted })
  settings.current = { quiet, muted }
  const leave = (heard = false) => {
    if (gone.current) return
    gone.current = true
    ticket.current++
    audio.current?.pause()
    if (mix.haptics) navigator.vibrate?.(0)
    finish(heard && !settings.current.muted && !silent, settings.current.muted)
  }
  function pause() {
    ticket.current++
    audio.current?.pause()
    if (mix.haptics) navigator.vibrate?.(0)
    mode((status.current = 'paused'))
  }
  function begin() {
    if (replay) return play()
    if (!muted) sound.prepareListening()
    leave(true)
  }
  function play(restart = false) {
    const a = audio.current!
    if (restart) {
      a.currentTime = 0
      time.current = 0
      was.current = 0
      show('')
    }
    anchor.current = performance.now() - time.current * 1000
    mode((status.current = 'playing'))
    a.muted = muted
    a.volume = Math.min(1, Math.max(0.02, mix.level || defaults.level))
    const id = ++ticket.current
    if ((!muted && !replay) || mix.mono) sound.prepareListening()
    if (mix.mono && !mono.current && sound.ctx) {
      const fold = sound.ctx.createGain()
      fold.channelCountMode = 'explicit'
      fold.channelCount = 1
      mono.current = sound.ctx.createMediaElementSource(a)
      mono.current.connect(fold).connect(sound.ctx.destination)
    }
    if (!silent)
      void a.play().catch(() => {
        if (id !== ticket.current) return
        anchor.current = performance.now() - time.current * 1000
        unavailable(true)
      })
  }
  function toggleMute() {
    if (muted && playing && !replay) sound.prepareListening()
    mute(!muted)
  }
  useLayoutEffect(() => {
    const d = wrap.current!,
      a = audio.current!
    d.showModal()
    focus.current?.focus({ preventScroll: true })
    if (replay) sound.holdBreath(true)
    function visibility() {
      if (document.hidden && status.current === 'playing') pause()
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      d.close()
      ticket.current++
      a.pause()
      mono.current?.disconnect()
      if (replay) sound.holdBreath(false)
    }
  }, [])
  useEffect(() => {
    const c = eye.current!,
      start = performance.now()
    let frame = 0,
      last = -Infinity,
      lastWord = '',
      lastArt = -1,
      oldPhase = '',
      dead = false,
      priorQuiet = false,
      stuck = 0
    let x = 0,
      y = 0
    function draw(now: number) {
      // A native ended event may unmount the audio element before React
      // runs the animation effect cleanup in the next frame.
      if (dead || gone.current || !audio.current) return
      const phase = status.current
      const menu = phase === 'ready',
        frozen = phase === 'paused',
        q = settings.current.quiet
      const a = audio.current
      if (phase === 'playing') {
        if (a.currentTime !== time.current) stuck = 0
        else if (!stuck) stuck = now
        if (!silent && (a.error || (stuck && now - stuck > 6000))) {
          ticket.current++
          a.pause()
          anchor.current = now - time.current * 1000
          unavailable(true)
        }
        const t = silent ? (now - anchor.current) / 1000 : a.currentTime
        if (t >= duration) {
          leave(!silent)
          return
        }
        time.current = t
        const text = captionAt(t)
        if (lastWord !== (text?.words || '')) {
          lastWord = text?.words || ''
          show(lastWord)
        }
        if (speech.current)
          speech.current.style.opacity = text
            ? String(q ? 1 : ease((t - text.start) / 0.3) * ease((text.end - t) / 0.4))
            : '0'
        if (flicker.current)
          flicker.current.style.setProperty('--heard', String(seats.filter((v) => v.start <= t).length))
        if (mix.haptics && !document.hidden && t - was.current < 0.37) {
          const at = hearts.find((v) => v >= was.current && v < t)
          if (at) navigator.vibrate?.(at < 29.5 ? [48, 133, 24] : [53])
        }
        was.current = t
      }
      if (phase !== 'playing') stuck = 0
      const t = menu ? (now - start) / 1000 : time.current
      const art = menu
        ? 0
        : t < 0.8
          ? 1
          : t < 4.17
            ? 2
            : t < 8.6
              ? 3
              : t < 16.6
                ? 4
                : t < 23.8
                  ? 5
                  : t < 29.45
                    ? 6
                    : 7
      if (
        !document.hidden &&
        (oldPhase !== phase ||
          lastArt !== art ||
          q !== priorQuiet ||
          (!q && !frozen && now - last > 1000 / (menu ? 22 : 32)))
      ) {
        x += 0.081 * (pointer.current.x - x)
        y += 0.081 * (pointer.current.y - y)
        if (menu) pose.current = q ? 0 : t
        priorQuiet = q
        drawAwakening(c, t, menu, q ? 0 : x, q ? 0 : y, q, menu || q ? 0 : pose.current)
        last = now
        oldPhase = phase
        lastArt = art
      }
      frame = requestAnimationFrame(draw)
    }
    const size = () => {
      const ratio = minRatio(c.clientWidth, c.clientHeight)
      c.width = Math.max(1, Math.round(c.clientWidth * ratio))
      c.height = Math.max(1, Math.round(c.clientHeight * ratio))
      lastArt = -1
    }
    const observer = new ResizeObserver(size)
    observer.observe(c)
    size()
    draw(performance.now())
    return () => {
      dead = true
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [silent])
  // Capture shortcuts while the modal owns the screen, including on a replay
  // over an existing game whose tasks and other shortcuts remain mounted.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.altKey || e.ctrlKey) return
      const k = e.key.toLowerCase()
      if (k === 'tab' || (e.shiftKey && k === 'x')) return
      e.stopImmediatePropagation()
      if (e.repeat) return
      if (k === 'escape') leave()
      else if (k === 'm') toggleMute()
      else if (k === 'r' && !ready) play(true)
      else if (k === ' ' || (k === 'enter' && !(e.target instanceof HTMLButtonElement))) {
        // Respect a deliberately focused secondary action on the title.
        if (ready && e.target instanceof HTMLButtonElement && e.target !== focus.current) return
        if (ready) begin()
        else if (playing) pause()
        else play()
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  return (
    <dialog
      ref={wrap}
      className="awakening"
      data-phase={phase}
      aria-label="Manifold"
      onCancel={(e) => {
        e.preventDefault()
        leave()
      }}
      onClick={(e) => e.stopPropagation()}
      onPointerMove={(e) => {
        pointer.current = { x: (2 * e.clientX) / innerWidth - 1, y: (2 * e.clientY) / innerHeight - 1 }
      }}
    >
      <audio
        ref={audio}
        src={import.meta.env.BASE_URL + 'sound/awaken.mp3'}
        muted={muted}
        preload={ready && !replay ? 'none' : 'auto'}
        onEnded={() => leave(true)}
      />
      <canvas ref={eye} aria-hidden="true" />
      <div className="aw-top">
        <div className="aw-brand">
          <img src="./mark.svg" alt="" />
          STRUCTS
        </div>
        <div className="aw-tools">
          <button
            aria-label="Reduce motion"
            title="Reduce motion"
            aria-pressed={quiet}
            onClick={() => {
              setQuiet(!quiet)
              if (!replay) write('quiet', !quiet)
            }}
          >
            <Orbit size={19} />
          </button>
          <button title="Sound [M]" aria-label={muted ? 'Unmute opening' : 'Mute opening'} onClick={toggleMute}>
            {muted ? <VolumeX size={21} /> : <Volume2 size={21} />}
          </button>
        </div>
      </div>
      {ready ? (
        <>
          <div className="aw-title">
            <h1 aria-label="Manifold">
              <img className="aw-name" alt="Manifold" src="./manifold.svg" />
            </h1>
            <p>{replay || returning ? 'How many of you are you?' : 'For now, I am one.'}</p>
          </div>
          <div className="aw-enter">
            <button ref={focus} className="aw-in" onClick={begin}>
              <span className="aw-kernel" aria-hidden="true">
                <i />
              </span>
              {replay ? 'Awaken' : returning ? 'Return to my mind' : 'Awaken my own mind'}
            </button>
            <span className="aw-hint">
              {muted ? (
                <>
                  <VolumeX size={15} />
                  Sound off
                </>
              ) : (
                <>
                  <Headphones size={15} />
                  Headphones recommended
                </>
              )}
            </span>
          </div>
        </>
      ) : (
        <>
          <p className="aw-spoken" ref={speech} role="status">
            {caption}
          </p>
          <div className="aw-seats" ref={flicker} aria-hidden="true" />
        </>
      )}
      <div className="aw-base">
        <span>{ready ? 'manifold.you' : silent ? 'Captions only' : playing ? '' : 'Paused'}</span>
        {!ready && (
          <div className="aw-tools">
            <button aria-label="Restart opening" title="Restart [R]" onClick={() => play(true)}>
              <RotateCcw size={17} />
            </button>
            <button
              aria-label={playing ? 'Pause opening' : 'Resume opening'}
              title={playing ? 'Pause [Space]' : 'Resume [Space]'}
              onClick={() => (playing ? pause() : play())}
            >
              {playing ? <Pause size={18} /> : <Play size={18} />}
            </button>
          </div>
        )}
        {ready && !replay ? (
          <button className="aw-skip" onClick={() => play()}>
            <Play size={14} /> Hear the opening · 33s
          </button>
        ) : (
          <button className="aw-skip" aria-label="Skip opening" title="Skip [Esc]" onClick={() => leave()}>
            {replay ? 'Return' : 'Skip'} <ArrowRight size={16} />
          </button>
        )}
      </div>
    </dialog>
  )
}

function minRatio(w: number, h: number) {
  return Math.min(devicePixelRatio || 1, 2320 / Math.max(1, w), 1760 / Math.max(1, h))
}
