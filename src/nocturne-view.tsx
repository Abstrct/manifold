import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Disc3,
  Download,
  FolderOpen,
  Pause,
  Play,
  RotateCcw,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
} from 'lucide-react'
import {
  chord,
  kite,
  type Beat,
  elapsed,
  imageLimit,
  playOrder,
  pressNight,
  readNight,
  thought,
  tint,
  voice,
  type Nocturne,
} from './nocturne'
import { closest, plate, position, seat, souvenir } from './nocturne-art'
import type { DreamLog } from './dream-log'
import { sound } from './hearing'
import { marker, type Effect } from './sonify'
import './nocturne.css'

function tool(e: Beat): Effect | undefined {
  if (e.slot < 0 || e.kind === 'chord') return
  switch (e.kind) {
    case 'mine':
      return 'mined'
    case 'refine':
      return 'refined'
    case 'start':
      return e.state === 'mine'
        ? 'mine'
        : e.state === 'refine'
          ? 'refine'
          : e.state === 'build'
            ? 'work'
            : 'ready'
    case 'build':
      return 'done'
    case 'gap':
      return 'lost'
    case 'return':
      return 'recovery'
    case 'fleet':
      return e.state === 'rest' ? 'arrival' : 'fleet'
    case 'world':
      return 'arrival'
    case 'visitor':
    case 'signal':
      return 'visitor'
    case 'raid':
      return 'raid'
    case 'stores':
      return 'paired'
    case 'interruption':
    case 'hold':
    case 'expiry':
      return 'stalled'
    case 'damage':
    case 'loss':
      return 'damage'
  }
}

export type Album = { n: Nocturne; source: 'file' | 'here' | 'sample' }
export function Press({ log, open, disabled }: { log?: DreamLog; open: (a: Album) => void; disabled: boolean }) {
  const own = useMemo(() => log && pressNight(log), [log])
  const chooser = useRef<HTMLInputElement>(null)
  const latest = useRef(0)
  const [error, say] = useState('')
  const [reading, wait] = useState(false)
  useEffect(
    () => () => {
      latest.current++
    },
    [log, disabled],
  )
  useEffect(() => {
    wait(false)
    say('')
  }, [log, disabled])
  async function ask(file?: File) {
    if (!file || disabled) return
    const q = ++latest.current
    wait(true)
    say('')
    let next: Nocturne | undefined
    try {
      if (file.size > 0 && file.size <= imageLimit) next = readNight(await file.text())
    } catch {}
    if (q !== latest.current) return
    wait(false)
    if (next) open({ n: next, source: 'file' })
    else say('I can’t hear a night in this file. Choose a Nocturne saved by Manifold.')
  }
  return (
    <section className="nc-entry" aria-label="Nocturne">
      {!log && (
        <button disabled={reading || disabled} onClick={() => open({ n: kite, source: 'sample' })}>
          <Disc3 size={17} /> Kite’s first night
        </button>
      )}
      {own && (
        <button disabled={reading || disabled} onClick={() => open({ n: own, source: 'here' })}>
          <Disc3 size={17} /> Press this night
        </button>
      )}
      <button disabled={reading || disabled} onClick={() => chooser.current?.click()}>
        <FolderOpen size={16} /> Open a Nocturne
      </button>
      <input
        hidden
        ref={chooser}
        type="file"
        accept=".svg,image/svg+xml"
        aria-label="Choose a Nocturne"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          void ask(f)
        }}
      />
      <span role="status">
        {error ||
          (reading
            ? 'Listening…'
            : own
              ? 'Trace this Dream in a picture you can play.'
              : 'A picture pressed from a Dream. Open it here to listen.')}
      </span>
    </section>
  )
}

type Props = {
  album: Album
  muted: boolean
  toggle: () => void
  enable: () => void
  back: () => void
  pitch: number
  quiet: boolean
}
export function RecordPlayer({ album, muted, toggle, enable, back, pitch, quiet }: Props) {
  const { n, source } = album
  const [all, show] = useState(false)
  const [focus, hold] = useState<number>()
  const [cursor, seek] = useState<number>(-1)
  const [mode, run] = useState<'pause' | 'touch' | 'play' | 'done'>('pause')
  const [stored, say] = useState('')
  const [image, display] = useState('')
  const canJoin = useMemo(() => playOrder(n).some((b) => b.group), [n])
  const score = useMemo(() => playOrder(n, all, focus), [n, all, focus])
  const beat = score[Math.min(score.length - 1, Math.max(0, cursor))]
  const playing = mode === 'play'
  const hit = cursor >= 0
  const [strike, replay] = useState(0)
  const title = useRef<HTMLHeadingElement>(null)
  const close = useRef(back)
  close.current = back
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([plate(n)], { type: 'image/svg+xml' }))
    display(url)
    title.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
    return () => URL.revokeObjectURL(url)
  }, [n])
  const center = position(beat, n)
  const color = hit ? tint(beat) : '#a2efe9'
  const group =
    beat.kind === 'chord' && focus === undefined
      ? n.hands.filter((h) => h.state !== 'lost').map((h) => h.slot)
      : (beat.group ?? (beat.slot >= 0 ? [beat.slot] : []))
  const end = beat.kind === 'chord'
  const body =
    beat.slot < 0
      ? end
        ? 'All hands'
        : beat.group
          ? 'Together'
          : 'Silence'
      : 'Hand ' + (beat.slot + 1) + ' · ' + marker(beat.slot)
  const label = !hit ? 'Nocturne' : thought(beat)
  const trail = hit
    ? body + ' · ' + elapsed(beat.at)
    : n.hands.length + (n.hands.length === 1 ? ' hand' : ' hands') + ' · ' + elapsed(n.span)
  function play() {
    if (playing) {
      run('pause')
      return
    }
    if (!muted) enable()
    if (cursor < 0 || mode === 'done') seek(0)
    run('play')
  }
  function tune(i: number) {
    if (i < 0 || i >= score.length) return
    if (!muted) enable()
    run('touch')
    replay((t) => t + 1)
    seek(i)
  }
  function reset() {
    seek(-1)
    run('pause')
  }
  function save() {
    try {
      const url = URL.createObjectURL(new Blob([souvenir(n)], { type: 'image/svg+xml' }))
      const a = document.createElement('a')
      a.href = url
      a.download = 'Manifold-Nocturne.svg'
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      a.click()
      say('Open the saved picture in Dreaming to hear it again.')
    } catch {
      say('I couldn’t make a picture here.')
    }
  }
  useEffect(() => {
    if (!hit || (!playing && mode !== 'touch')) return
    if (!muted) {
      if (end && focus === undefined) sound.dream(chord(n))
      else if (beat.slot >= 0 || beat.group) {
        const instrument = tool(beat)
        if (instrument) sound.recollect(instrument, beat.slot)
        else {
          const loss = ['loss', 'damage', 'interruption', 'expiry', 'gap'].includes(beat.kind)
          const state =
            beat.kind === 'loss' || beat.kind === 'damage'
              ? 'impact'
              : beat.kind === 'interruption' || beat.kind === 'expiry'
                ? 'interruption'
                : beat.state
          void sound.dreamRecall(
            beat.slot,
            state,
            loss ? 3 : beat.state === 'credit' ? 2 : beat.kind === 'power' ? 0 : 1,
            beat.group,
          )
        }
      }
    }
    const wait = end && focus === undefined ? 5200 : beat.group ? 3000 : Math.max(1820, 1720 / (pitch || 1))
    const timer = window.setTimeout(() => {
      if (playing && cursor < score.length - 1) seek(cursor + 1)
      else run(playing ? 'done' : 'pause')
    }, wait)
    return () => {
      window.clearTimeout(timer)
      sound.stop()
      sound.dream([])
    }
  }, [beat, mode, muted, pitch, strike])
  useEffect(() => {
    const sleep = () => {
      if (document.hidden) run('pause')
    }
    document.addEventListener('visibilitychange', sleep)
    return () => {
      document.removeEventListener('visibilitychange', sleep)
      sound.stop()
      sound.dream([])
    }
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return
      if (e.key === 'Escape') {
        e.preventDefault()
        close.current()
        return
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        tune(cursor + (e.key === 'ArrowLeft' ? -1 : 1))
        return
      }
      if (e.repeat) return
      if (e.key.toLowerCase() === 'm') toggle()
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        play()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  const down = useRef<number>(undefined)
  const sweep = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - box.left) * 1080) / box.width,
      y = ((e.clientY - box.top) * 1080) / box.height
    const i = closest(x, y, score, n)
    if (cursor !== i || e.type === 'pointerdown') tune(i)
  }
  return (
    <div className="nc" data-quiet={quiet} style={{ '--nc-accent': color } as React.CSSProperties}>
      <div className="nc-top">
        <button onClick={back} title="Dreaming [Esc]">
          <ArrowLeft /> Dreaming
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
        <div
          className="nc-record"
          data-active={playing || mode === 'touch'}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return
            down.current = e.pointerId
            e.currentTarget.setPointerCapture(e.pointerId)
            sweep(e)
          }}
          onPointerMove={(e) => {
            if (down.current === e.pointerId) sweep(e)
          }}
          onLostPointerCapture={(e) => {
            if (down.current === e.pointerId) down.current = undefined
          }}
        >
          {image && (
            <img
              src={image}
              draggable={false}
              alt="Each change in the night leaves a star along the spiral. Time moves clockwise from the center."
            />
          )}
          {hit && (
            <svg viewBox="0 0 1080 1080" aria-hidden>
              {group.map((s) => {
                const [x, y] = seat(s)
                return (
                  <g key={s}>
                    <path
                      d={'M' + x + ',' + y + ' Q540 540 ' + center.join(',')}
                      stroke="currentColor"
                      fill="none"
                      strokeWidth="1.45"
                      opacity={group.length > 10 ? 0.23 : 0.59}
                    />
                    <circle cx={x} cy={y} r="13" stroke="currentColor" strokeWidth="2.4" fill="none" />
                  </g>
                )
              })}
              <g transform={'translate(' + center.join(' ') + ')'}>
                <circle className="nc-ripple" r="24" fill="none" stroke="currentColor" strokeWidth="2.2" />
                <circle r="8.5" fill="#fff" />
                <circle r="17" stroke="currentColor" strokeWidth="2" fill="none" />
              </g>
            </svg>
          )}
        </div>
        <article>
          <div className="nc-source">
            {source === 'file' ? 'From a file' : source === 'here' ? 'Pressed here' : 'Kite’s first night'} ·
            Replay only
          </div>
          <h1 ref={title} tabIndex={-1} aria-live="polite">
            {label}
          </h1>
          <div className="nc-time">{trail}</div>
          <p className="nc-line">
            {!hit
              ? 'From first signal to last. Touch the spiral to hear a single change.'
              : end
                ? focus === undefined
                  ? group.length + ' of ' + n.hands.length + ' hands in reach at the last reading.'
                  : voice[beat.state]
                : beat.group
                  ? beat.readings + ' changes close in time.'
                  : beat.kind === 'suspension'
                    ? 'Part of the night is missing.'
                    : beat.kind === 'mine' || beat.kind === 'refine'
                      ? 'One credited step. The stores have their own signal.'
                      : 'A change I kept from the night.'}
          </p>
          <div className="nc-rail">
            <input
              type="range"
              min={0}
              max={Math.max(0, score.length - 1)}
              value={Math.max(0, cursor)}
              aria-label="Trace the night"
              aria-valuetext={label + ' ' + trail}
              onChange={(e) => tune(+e.target.value)}
            />
            <span>
              {1 + cursor} / {score.length}
            </span>
          </div>
          <div className="nc-transport">
            <button className="nc-live" onClick={play}>
              {playing ? <Pause /> : mode === 'done' ? <RotateCcw /> : <Play />}
              {playing ? 'Pause' : mode === 'done' ? 'Play again' : hit ? 'Continue' : 'Play Nocturne'}
            </button>
            <button disabled={cursor <= 0} aria-label="Earlier change" onClick={() => tune(cursor - 1)}>
              <StepBack />
            </button>
            <button
              disabled={cursor >= score.length - 1}
              aria-label="Next change"
              onClick={() => tune(cursor + 1)}
            >
              <StepForward />
            </button>
          </div>
          <div className="nc-options">
            <select
              aria-label="Choose a bearing"
              value={focus ?? ''}
              onChange={(e) => {
                reset()
                hold(e.target.value === '' ? undefined : +e.target.value)
              }}
            >
              <option value="">All hands</option>
              {n.hands.map((h) => (
                <option value={h.slot} key={h.slot}>
                  Hand {h.slot + 1} · {marker(h.slot)}
                </option>
              ))}
            </select>
            {!canJoin || focus !== undefined ? null : (
              <button
                aria-pressed={all}
                onClick={() => {
                  reset()
                  show(!all)
                }}
              >
                Each power shift
              </button>
            )}
          </div>
          {(n.broken || n.missing > 0) && (
            <p role="note">
              {n.broken ? 'The night broke off. ' : ''}
              {n.missing > 0 ? n.missing + ' earlier changes are missing.' : ''}
            </p>
          )}
          <div className="nc-save">
            {source !== 'file' && (
              <button onClick={save}>
                <Download /> Save playable picture
              </button>
            )}
            <p role="status">
              {stored ||
                (source === 'here'
                  ? 'The picture carries timing, bearings, changes and final pressure. Names and places stay here.'
                  : source === 'file'
                    ? 'Anyone can compose a file. This replay stays apart from your hands and memories.'
                    : 'The second hand is Kite. Eight changes from a live Dream on 29 December 2026.')}
            </p>
          </div>
        </article>
      </div>
    </div>
  )
}
