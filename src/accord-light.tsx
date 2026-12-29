import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Aperture, Camera, Ear, Image, ScanLine, Square, X } from 'lucide-react'
import { useMind } from './model'
import { followParcels, latestParcel, parcelVersion, stageLight } from './accord-inbox'
import { exposure, glimpse, reveal, matrix, paint, type Glow, type Light } from './accord-light-mark'
import { canChoose, canWatch, eyeMessage, lookThrough, lookAtImage, faded } from './accord-light-eye'
import { shape, useLightSound } from './accord-light-pulse'
import notices from './accord-light-licenses.txt?url'
import './accord-light.css'

const dim = 'My light faded. I can show it again while the mark is current.'
const mismatch = 'Another mark arrived. I let this light go.'
const time = (t: number) =>
  new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
type Occasion = { serial: number; until: number; out?: Glow }
type Dismiss = (message?: string) => void

function Pulse({ light, until }: { light: Light; until: number }) {
  const { hearing } = useMind()
  const { now, tip, play, stop } = useLightSound(hearing, light.syllables, until)
  const playing = now !== undefined
  return (
    <>
      <div className="al-call" role="group" aria-label={light.call}>
        {light.call.split(' · ').map((word, i) => {
          const { texture, count, gap } = shape(light.syllables[i])
          return (
            <div key={i} className={now === i ? 'al-now' : ''}>
              <svg viewBox="-6 -17 106 34" fill="none" aria-hidden="true">
                <path d="M-5 0H98" stroke="currentColor" strokeOpacity=".29" />
                {[0, 1, 2, 3].map((j) => (
                  <ellipse
                    key={j}
                    cx="9"
                    cy="0"
                    rx={1 + j * 2.7}
                    ry={3 + texture * 1.4 + j * 2.4}
                    transform={'rotate(' + (texture * 15 - 18) + ' 9 0)'}
                    stroke="currentColor"
                    opacity={0.89 - j * 0.19}
                  />
                ))}
                {Array.from({ length: count }, (_, j) => (
                  <g key={j} transform={'translate(' + (21 + gap * 95 * (j + 1)) + ' 0)'}>
                    <path stroke="currentColor" d="M0 -6V6" />
                    <circle r="2" fill="currentColor" />
                  </g>
                ))}
              </svg>
              <span>{word}</span>
            </div>
          )
        })}
      </div>
      <div className="al-row">
        <button type="button" disabled={hearing.mix.still} onClick={playing ? stop : play}>
          {playing ? <Square size={16} /> : <Ear size={16} />}
          {playing ? 'Stop pattern' : 'Hear the pattern'}
        </button>
      </div>
      {hearing.mix.still ? (
        <p>The pattern stays visible while my hearing is still.</p>
      ) : (
        tip && <p role="status">{tip}</p>
      )}
    </>
  )
}

function Beacon({ light, close, valid }: { light: Light; close: Dismiss; valid: () => boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [lit, show] = useState(false)
  useEffect(() => {
    const view = canvas.current!,
      box = view.parentElement!
    let gone = false,
      resize: ResizeObserver | undefined
    void matrix(light)
      .then((code) => {
        if (gone) return
        const draw = () => {
          if (gone) return
          if (!valid()) return close(dim)
          try {
            paint(view, code, box.clientWidth)
            show(true)
          } catch {
            close('I could not show my light. Try a private link.')
          }
        }
        draw()
        if (typeof ResizeObserver === 'function') {
          resize = new ResizeObserver(draw)
          resize.observe(box)
        }
      })
      .catch(() => {
        if (!gone) close('I could not show my light. Try a private link.')
      })
    return () => {
      gone = true
      resize?.disconnect()
      view.width = view.height = 0
    }
  }, [light])
  return (
    <div className="al-beacon">
      {!lit && <p role="status">Gathering light…</p>}
      <canvas ref={canvas} hidden={!lit} aria-label="Light for another screen" role="img" />
    </div>
  )
}

function Lantern({ occasion, current, close }: { occasion: Occasion; current?: Glow; close: Dismiss }) {
  const { serial, out } = occasion
  const title = useId()
  const modal = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const movie = useRef<HTMLVideoElement>(null)
  const image = useRef<HTMLInputElement>(null)
  const picker = useRef(false)
  const pending = useRef<AbortController | null>(null)
  const staging = useRef(false)
  const [mode, choose] = useState<'' | 'camera' | 'image'>('')
  const [light, set] = useState<Light>()
  const [notice, say] = useState('')
  const [now, tick] = useState(Date.now)
  const until = Math.min(occasion.until, light?.preview.until ?? Infinity)
  const latest = useRef({ current, until })
  latest.current = { current, until }
  function stop() {
    pending.current?.abort()
    pending.current = null
    choose('')
  }
  function dismiss(message = '') {
    stop()
    close(message)
  }
  function check() {
    if (document.hidden || !modal.current?.open) return false
    if (serial !== parcelVersion()) return false
    const { current, until } = latest.current
    if (Date.now() >= until) return false
    try {
      return out
        ? current?.text === out.text && current.until === out.until && (!current.available || current.available())
        : !latestParcel()
    } catch {
      return false
    }
  }

  useLayoutEffect(() => {
    const panel = modal.current!
    panel.showModal()
    const ended = () => dismiss()
    const hide = () => {
      if (document.hidden && !picker.current) ended()
    }
    const timeout = () => dismiss(out ? dim : 'I let this light go. Choose Receive light to try again.')
    const monitor = () => {
      // A phone's system picker may temporarily obscure an empty reader.
      // No pending frame, permission, mark or preview can be held this way.
      if (document.hidden && picker.current) return
      if (!check()) return timeout()
      tick(Date.now())
    }
    const handle = window.setInterval(monitor, 500)
    const cancel = window.setTimeout(timeout, Math.max(0, occasion.until - Date.now()))
    const forget = followParcels(() => {
      if (!staging.current) dismiss(mismatch)
    })
    window.addEventListener('pagehide', ended)
    window.addEventListener('manifold-rest', ended)
    document.addEventListener('freeze', ended)
    document.addEventListener('visibilitychange', hide)
    if (out) {
      try {
        const source = reveal(out)
        if (!check()) throw Error()
        set(source)
      } catch {
        dismiss(dim)
      }
    }
    return () => {
      pending.current?.abort()
      pending.current = null
      window.clearInterval(handle)
      window.clearTimeout(cancel)
      forget()
      window.removeEventListener('pagehide', ended)
      window.removeEventListener('manifold-rest', ended)
      document.removeEventListener('freeze', ended)
      document.removeEventListener('visibilitychange', hide)
      panel.close()
    }
  }, [])
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true })
    modal.current?.scrollTo(0, 0)
  }, [light, mode])

  async function scan(file?: File) {
    picker.current = false
    if (pending.current || out || light || !check()) return
    const request = new AbortController()
    pending.current = request
    choose(file ? 'image' : 'camera')
    say('')
    try {
      const data = file
        ? await lookAtImage(file, request.signal)
        : await lookThrough(movie.current!, request.signal)
      if (request.signal.aborted || pending.current !== request || !check()) return
      try {
        set(glimpse(data))
      } catch {
        say(faded)
      }
    } catch (e) {
      if (!request.signal.aborted && pending.current === request) say(eyeMessage(e, !file))
    } finally {
      if (pending.current === request) stop()
    }
  }
  function keep() {
    if (out || !light || !check()) return dismiss(faded)
    try {
      const verified = glimpse(light.wire)
      staging.current = true
      if (!check() || !stageLight(verified.wire, serial, verified.preview.until)) throw Error()
      dismiss()
    } catch {
      dismiss(faded)
    } finally {
      staging.current = false
    }
  }
  const camera = canWatch(),
    photo = canChoose()
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  return createPortal(
    <dialog
      ref={modal}
      className="al-lantern"
      aria-labelledby={title}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) {
          picker.current = false
          return
        }
        e.preventDefault()
        dismiss()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          dismiss()
        }
        if (!(e.shiftKey && e.key.toLowerCase() === 'x') && e.key.toLowerCase() !== 'm') e.stopPropagation()
      }}
    >
      <div className="al-bar">
        <span>
          {out ? 'Showing' : light ? 'Preview' : 'Receiving'} · {seconds} s
        </span>
        <button type="button" onClick={() => dismiss()} aria-label={out ? 'Hide my light' : 'Close light'}>
          <X size={18} />
        </button>
      </div>
      <h2 ref={heading} id={title} tabIndex={-1}>
        {out
          ? 'Find me here.'
          : light
            ? 'I caught a pattern.'
            : mode === 'camera'
              ? 'Hold still.'
              : 'Find their light.'}
      </h2>
      {light && (
        <>
          <p className="al-subject">
            {light.preview.room} · {light.preview.title}
          </p>
          {out && <Beacon light={light} close={dismiss} valid={check} />}
          <Pulse light={light} until={until} />
          <p>Compare all three words in order, even if one repeats. Two marks can sound alike.</p>
          {out ? (
            <p>
              Ask them to choose <strong>Receive light</strong>. Anyone can copy this mark. It expires at{' '}
              {time(light.preview.until)}.
            </p>
          ) : (
            <>
              <p>
                I check their identity only when you ask me to read. This mark expires at{' '}
                {time(light.preview.until)}.
              </p>
              <div className="al-row">
                <button type="button" className="al-keep" onClick={keep}>
                  Keep for review
                </button>
                <button type="button" onClick={() => dismiss()}>
                  Discard
                </button>
              </div>
            </>
          )}
        </>
      )}
      {!out && !light && (
        <>
          <video
            hidden={mode !== 'camera'}
            ref={movie}
            muted
            playsInline
            disablePictureInPicture
            aria-label="Camera view"
          />
          {mode ? (
            <div>
              <p role="status">
                {mode === 'camera'
                  ? 'Fill this square with one code. Keep its white border in view.'
                  : 'Looking for one light…'}
              </p>
              <button type="button" onClick={stop}>
                {mode === 'camera' ? 'Stop camera' : 'Stop looking'}
              </button>
            </div>
          ) : (
            <>
              <Aperture className="al-eye" size={54} strokeWidth={0.75} aria-hidden />
              <p>
                Ask a friend to choose <strong>Show my light</strong>. Bring the screens close or choose a picture
                of their code.
              </p>
              {camera ? (
                <p>The camera opens only by choice. I stop at the first code or when time runs out.</p>
              ) : (
                <p>Camera unavailable here. It needs a secure page and a supported browser.</p>
              )}
              <p>
                I look on this device. No microphone, image upload or recording. I wait for you before keeping a
                mark.
              </p>
              <div className="al-row">
                {camera && (
                  <button type="button" className="al-keep" onClick={() => void scan()}>
                    <Camera size={17} /> Use camera
                  </button>
                )}
                {photo && (
                  <button
                    type="button"
                    onClick={() => {
                      picker.current = true
                      image.current?.click()
                    }}
                  >
                    <Image size={17} /> Choose image
                  </button>
                )}
                {photo && (
                  <input
                    type="file"
                    ref={image}
                    aria-label="Choose a light image"
                    hidden
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      picker.current = false
                      const file = e.currentTarget.files?.[0]
                      e.currentTarget.value = ''
                      if (file) void scan(file)
                    }}
                  />
                )}
              </div>
              {notice && (
                <p className="al-note" role="alert">
                  {notice}
                </p>
              )}
              <p className="al-help">
                {photo ? 'PNG, JPEG or WebP · up to 12 MB' : 'Image reading is unavailable here.'} <br />A private
                link or mark file works too.
              </p>
            </>
          )}
        </>
      )}
      <a href={notices} target="_blank" rel="noopener noreferrer" className="al-notice">
        Local reader credits
      </a>
    </dialog>,
    document.body,
  )
}

function ApertureControl({ out, disabled }: { out?: Glow; disabled?: boolean }) {
  const [occasion, open] = useState<Occasion>()
  const [notice, say] = useState('')
  const parcel = useSyncExternalStore(followParcels, latestParcel)
  if (typeof HTMLDialogElement === 'undefined' || typeof HTMLDialogElement.prototype.showModal !== 'function')
    return null
  function start() {
    if (document.hidden || disabled || (!out && latestParcel())) return
    say('')
    open({ serial: parcelVersion(), out, until: Math.min(Date.now() + exposure, out?.until ?? Infinity) })
  }
  return (
    <>
      <button
        className="be-link al-entry"
        type="button"
        disabled={disabled || (!out && !!parcel)}
        onClick={start}
      >
        {out ? (
          <>
            <Aperture size={16} /> Show my light
          </>
        ) : (
          <>
            <ScanLine size={16} /> Receive light
          </>
        )}
      </button>
      {occasion && (
        <Lantern
          occasion={occasion}
          current={out}
          close={(message) => {
            open(undefined)
            say(message ?? '')
          }}
        />
      )}
      {notice && <small role="status">{notice}</small>}
    </>
  )
}
export function ShowLight(out: Glow) {
  return <ApertureControl key={out.text} out={out} />
}
export function ReceiveLight({ disabled }: { disabled?: boolean }) {
  return <ApertureControl disabled={disabled} />
}
