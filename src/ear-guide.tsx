import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { AudioLines, Check, Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react'
import { audition, cancelAuditions, localVoice, sound } from './hearing'
import { marker, renderEffect, type Effect } from './sonify'
import { read, useMind } from './model'
import { useCreditEar } from './credit-ear'
import './ear-guide.css'

// Use one bearing for the cutter, the other for the refinery. Keep each pair
// together so the short closing sound is the only new thing to listen for.
type Lesson = { kind: Effect; slot: 0 | 1; name: string; title: string; detail: string; spoken: string }
const lessons: Lesson[] = [
  {
    kind: 'mine',
    slot: 0,
    name: 'Extraction',
    title: 'My extractor is working',
    detail: 'The cutter bites faster as it digs.',
    spoken: 'Left. One tap. My extractor is working.',
  },
  {
    kind: 'mined',
    slot: 0,
    name: 'Mining step',
    title: 'One mining step credited',
    detail: 'The same cutter ends with a lock. A step can come before the ore.',
    spoken: 'Left. The lock marks one mining step.',
  },
  {
    kind: 'refine',
    slot: 1,
    name: 'Refining',
    title: 'My refinery is working',
    detail: 'Two streams of vapor draw together into one hiss.',
    spoken: 'Right. Two taps. My refinery is working.',
  },
  {
    kind: 'refined',
    slot: 1,
    name: 'Refining step',
    title: 'One refining step credited',
    detail: 'A glassy snap closes the hiss. It can take several steps to make Alpha.',
    spoken: 'Right. The snap marks one refining step.',
  },
  {
    kind: 'power',
    slot: 0,
    name: 'Low power',
    title: 'Power is running short',
    detail: 'A flywheel slows. I need to check how much power is free.',
    spoken: 'Left. Low power. The flywheel slows.',
  },
  {
    kind: 'visitor',
    slot: 1,
    name: 'Visitor',
    title: 'A fleet has arrived',
    detail: 'A rising rush moves inward. I can feel a visitor in orbit.',
    spoken: 'Right. A rising rush. A visitor in orbit.',
  },
  {
    kind: 'lost',
    slot: 0,
    name: 'Signal lost',
    title: 'I lost contact',
    detail: 'Static breaks apart. I can’t tell what this hand is doing.',
    spoken: 'Left. Broken static. I lost contact.',
  },
  {
    kind: 'recovery',
    slot: 0,
    name: 'Recovery',
    title: 'This hand answers again',
    detail: 'The same tap returns. A soft tone settles into place.',
    spoken: 'Left. The same tap returns. Contact restored.',
  },
]
const count = lessons.length

// Show the envelope of the actual synthesized cue before any optional
// mechanical samples are mixed in. The taps survive in mono and in silence.
function Trace({ lesson, play, ms }: { lesson: Lesson; play: boolean; ms: number }) {
  const bars = useMemo(() => {
    const pcm = renderEffect(lesson.kind, lesson.slot)
    return Array.from({ length: 96 }, (_, i) => {
      const a = Math.floor((i * pcm.length) / 96),
        b = Math.floor(((i + 1) * pcm.length) / 96)
      let sum = 0
      for (let j = a; j < b; j++) sum += pcm[j] ** 2
      const peak = 0.65 + Math.min(32, Math.sqrt(sum / (b - a)) * 150)
      return 'M' + (62 + 4 * i) + ' ' + (42 - peak) + 'v' + 2 * peak
    }).join('')
  }, [lesson])
  return (
    <svg className="eg-trace" aria-hidden="true" viewBox="0 0 504 84" fill="none" stroke="currentColor">
      {[0, 1].map((slot) => (
        <g
          transform={'translate(' + (slot ? 476 : 28) + ' 42)'}
          key={slot}
          opacity={lesson.slot === slot ? 1 : 0.36}
        >
          <circle r={27} strokeDasharray="1 3" />
          <circle r={22} strokeWidth=".6" />
          <circle r={17} fill="currentColor" fillOpacity=".13" />
          <circle cx={slot ? -5 : 0} r="2.6" fill="currentColor" />
          {!!slot && <circle cx="5" r="2.6" fill="currentColor" />}
        </g>
      ))}
      <path d={bars} strokeWidth={2.2} strokeLinecap="round" opacity={play ? 0.4 : 0.85} />
      {play && (
        <path
          className="eg-pass"
          style={{ animationDuration: ms + 'ms' }}
          d={bars}
          strokeWidth={2.4}
          strokeLinecap="round"
        />
      )}
    </svg>
  )
}

type Props = { className?: string; onOpen?: () => void; quiet?: boolean }
type Mode = 'idle' | 'one' | 'all' | 'paused' | 'finished'
type Step = { at: number; mode: Mode }
function LessonRoom({ close, quiet }: { close: () => void; quiet?: boolean }) {
  const { hearing: h } = useMind()
  const { mix } = h
  const enabled = h.active && mix.level > 0
  const [local, available] = useState(() => !!localVoice())
  const voice = local && mix.voice
  const [step, set] = useState<Step>({ at: 0, mode: 'idle' })
  const { at, mode } = step
  const current = lessons[at]
  const playing = mode === 'all' || mode === 'one'
  const ms = Math.ceil(1120 / (mix.pitch || 1))
  const box = useRef<HTMLDialogElement>(null)
  const main = useRef<HTMLButtonElement>(null)
  const pulse = useRef(0)
  const [still] = useState(() => quiet ?? read('quiet', matchMedia('(prefers-reduced-motion: reduce)').matches))
  useLayoutEffect(() => {
    const node = box.current!
    node.showModal()
    main.current?.focus({ preventScroll: true })
    return () => node.close()
  }, [])
  useEffect(() => {
    const voices = () => available(!!localVoice())
    window.speechSynthesis?.addEventListener?.('voiceschanged', voices)
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', voices)
  }, [])

  function pause() {
    set((s) => (s.mode === 'one' ? { ...s, mode: 'idle' } : s.mode === 'all' ? { ...s, mode: 'paused' } : s))
  }
  function choose(i: number) {
    pulse.current++
    set({ at: (i + count) % count, mode: 'one' })
  }
  function toggle() {
    if (mode === 'all') pause()
    else {
      pulse.current++
      set({ at: mode === 'paused' ? at : 0, mode: 'all' })
    }
  }
  function mute() {
    pause()
    if (enabled) h.patch({ active: false })
    else h.enable()
  }
  useEffect(() => {
    function hide() {
      if (document.hidden) pause()
    }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])
  // Isolate only while actually auditioning. The modal never enables the
  // sound field on its own, and a silent tour never calls audio or speech.
  useEffect(() => {
    if (!playing || !enabled) return
    h.stop()
    sound.training('sound')
    return () => sound.training(null)
  }, [playing, enabled])
  useEffect(() => {
    if (!playing) return
    let stopped = false,
      advanced = false,
      timer = 0
    if (enabled) audition(current.kind, current.slot)
    function advance() {
      if (stopped || advanced) return
      advanced = true
      window.clearTimeout(timer)
      timer = window.setTimeout(
        () => {
          if (stopped) return
          set((s) =>
            s !== step
              ? s
              : mode === 'one'
                ? { at, mode: 'idle' }
                : at + 1 === count
                  ? { at, mode: 'finished' }
                  : { at: at + 1, mode: 'all' },
          )
        },
        enabled ? 710 : 2250,
      )
    }
    timer = window.setTimeout(() => {
      if (stopped) return
      const words =
        mode === 'all' && at + 1 === count
          ? 'Left. Contact restored. In Mind, press L to hear my hands.'
          : current.spoken
      if (enabled && voice && sound.say(words, advance)) {
        // End a stalled utterance before Hearing's own fallback releases
        // its handle, so an orphaned voice cannot overlap the next cue.
        if (!advanced)
          timer = window.setTimeout(() => {
            if (stopped) return
            sound.hush()
            advance()
          }, 5000)
      } else advance()
    }, ms + 120)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      if (enabled) cancelAuditions()
    }
  }, [step, enabled])
  const credit = useCreditEar(enabled, voice, ms)
  // A disabled answer or a muted Replay can release keyboard focus to
  // the page. Keep number keys and the next unmute inside the lesson.
  useLayoutEffect(() => {
    const modal = box.current
    if (modal && (!modal.contains(document.activeElement) || document.activeElement?.matches(':disabled')))
      modal.focus({ preventScroll: true })
  }, [credit.trial, enabled])
  function key(e: KeyboardEvent<HTMLDialogElement>) {
    const k = e.key.toLowerCase()
    if (e.shiftKey && k === 'x') {
      pause()
      credit.interrupt()
      return
    }
    e.stopPropagation()
    if (e.metaKey || e.altKey || e.ctrlKey || e.repeat) return
    if (k === 'escape') close()
    else if (k === 'm') mute()
    else if (e.target instanceof HTMLInputElement) return
    else if (credit.trial) return credit.key(e)
    else if (k === 'r') choose(at)
    else if (k === 'arrowleft' || k === 'arrowright') choose(at + (k === 'arrowleft' ? -1 : 1))
    else if (/^[1-8]$/.test(k)) choose(Number(k) - 1)
    else if (k === ' ' && e.target === main.current) toggle()
    else return
    e.preventDefault()
  }
  return (
    <dialog
      ref={box}
      className="ear-guide"
      aria-labelledby="eg-title"
      aria-describedby="eg-about"
      data-quiet={still}
      data-bearing={credit.step?.slot ?? current.slot}
      data-mode={credit.trial?.stage ?? mode}
      onClick={(e) => {
        e.stopPropagation()
        if (e.target === box.current) close()
      }}
      onKeyDown={key}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
    >
      <div className="eg-inner">
        <div className="eg-top">
          <h2 id="eg-title">Learn my sounds</h2>
          <button
            type="button"
            className="eg-close"
            aria-label="Close sound guide"
            title="Close [Esc]"
            onClick={close}
          >
            <X size={20} />
          </button>
        </div>
        <p id="eg-about">
          {credit.trial
            ? 'Listen for the moment the machine finishes.'
            : 'The taps tell me which hand. The sound that follows tells me why.'}
        </p>
        {credit.body ?? (
          <>
            <div
              className="eg-reading"
              aria-live={playing && voice && enabled ? 'off' : 'polite'}
              aria-atomic="true"
            >
              <Trace key={pulse.current + '/' + at} lesson={current} play={playing && !still} ms={ms} />
              <div className="eg-mark">
                {marker(current.slot)}{' '}
                <span>
                  Example {at + 1} / {count}
                </span>
              </div>
              <h3>{current.title}</h3>
              <p>{current.detail}</p>
            </div>
            <div className="eg-transport">
              <button type="button" ref={main} className="eg-start" onClick={toggle}>
                {mode === 'all' ? <Pause size={17} /> : <Play size={17} />}
                {mode === 'all'
                  ? 'Pause'
                  : mode === 'paused'
                    ? 'Continue'
                    : enabled
                      ? 'Hear all eight'
                      : 'Read all eight'}
              </button>
              <button
                type="button"
                aria-keyshortcuts="R"
                title="Replay this signal [R]"
                onClick={() => choose(at)}
              >
                <RotateCcw size={16} />
                {enabled ? 'Replay' : 'See again'}
              </button>
            </div>
            <div className="eg-bank" role="group" aria-label="Practice signals">
              {lessons.map((lesson, i) => (
                <button
                  type="button"
                  key={lesson.kind}
                  aria-current={i === at ? 'step' : undefined}
                  aria-keyshortcuts={String(i + 1)}
                  title={lesson.title + ' [' + (i + 1) + ']'}
                  onClick={() => choose(i)}
                >
                  <kbd aria-hidden="true">{i + 1}</kbd>
                  {lesson.name}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="eg-mix">
          <button
            type="button"
            aria-keyshortcuts="M"
            title="Toggle sound [M]"
            aria-pressed={enabled}
            onClick={mute}
          >
            {enabled ? <Volume2 size={18} /> : <VolumeX size={18} />} Sound {enabled ? 'on' : 'off'}
          </button>
          <label>
            Volume <span>{Math.round(100 * mix.level)}%</span>
            <input
              type="range"
              aria-label="Volume"
              min="0"
              max="1"
              step="0.01"
              value={mix.level}
              onChange={(e) => {
                const level = Number(e.target.value)
                if (!level) pause()
                h.patch(level ? { level } : { level, active: false })
              }}
            />
          </label>
          <button type="button" aria-pressed={mix.mono} onClick={() => h.patch({ mono: !mix.mono })}>
            <Check size={15} />
            Mono
          </button>
          <button
            type="button"
            aria-pressed={voice}
            title={local ? 'Speak the meaning after each sound' : 'No English voice on this device'}
            disabled={!local}
            onClick={() => {
              pause()
              credit.interrupt()
              h.patch({ voice: !mix.voice })
            }}
          >
            <Check size={15} />
            Local voice
          </button>
        </div>
        <p className="eg-end" role="status">
          {credit.trial
            ? credit.active
              ? 'Practice · Live alerts pause during each example.'
              : 'Practice · No work is issued or recorded.'
            : mode === 'finished'
              ? 'In Mind, press L to hear my hands.'
              : playing && enabled
                ? 'Practice · Live alerts pause while the examples play.'
                : !enabled
                  ? 'Sound is off. I can follow the signals in silence.'
                  : 'Practice · Choose a signal or follow all eight.'}
        </p>
        {enabled && !credit.trial && (
          <button
            className="eg-test-start"
            onClick={() => {
              pause()
              credit.start()
            }}
          >
            Test my ear
          </button>
        )}
        <p className="eg-note">
          {!local ? 'No local English voice available. ' : ''}My sound settings carry into play.
        </p>
      </div>
    </dialog>
  )
}

export default function EarGuide({ onOpen, className, quiet }: Props) {
  const [open, show] = useState(false)
  return (
    <>
      <button
        type="button"
        className={['eg-trigger', className].filter(Boolean).join(' ')}
        aria-haspopup="dialog"
        onClick={(e) => {
          e.stopPropagation()
          onOpen?.()
          show(true)
        }}
      >
        <AudioLines size={16} /> Learn my sounds
      </button>
      {open && createPortal(<LessonRoom quiet={quiet} close={() => show(false)} />, document.body)}
    </>
  )
}
