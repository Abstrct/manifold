import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { audition, cancelAuditions, sound } from './hearing'
import { marker } from './sonify'
import { useMind } from './model'
import { ChevronRight, RotateCcw, Headphones } from 'lucide-react'

// Each process and its close happen in both ears. Bearing, taps and
// frequency alone tell you which hand, never whether it earned the step.
export function eightSignals(random = Math.random) {
  const order = Array.from({ length: 8 }, (_, i) => i)
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order.map((id) => ({ at: id % 4, slot: (id < 4 ? 0 : 1) as 0 | 1 }))
}

type Stage = 'ready' | 'playing' | 'waiting' | 'paused' | 'result' | 'compare'
type Turn = { at: number; slot: 0 | 1 }
type Trial = { deck: Turn[]; index: number; hits: boolean[]; stage: Stage }
const play = (s: Trial): Trial => ({ ...s, stage: 'playing' })
const shown = (s: Trial) => s.hits.length > s.index
const finished = (s: Trial) => s.hits.length === s.deck.length
const keys = ['mine', 'mined', 'refine', 'refined'] as const
const first = (): Trial => ({ deck: eightSignals(), index: 0, hits: [], stage: 'playing' })

export function useCreditEar(enabled: boolean, voice: boolean, ms: number) {
  const { hearing: h } = useMind()
  const [trial, set] = useState<Trial>()
  const focus = useRef<HTMLButtonElement>(null)
  const on = !!trial
  const step = trial?.deck[trial.index]
  const status = trial?.stage
  const active = status === 'playing' || status === 'compare' || status === 'result'
  const interrupt = () =>
    set((s) =>
      s && (s.stage === 'playing' || s.stage === 'waiting' || s.stage === 'compare' || s.stage === 'result')
        ? { ...s, stage: shown(s) ? 'ready' : 'paused' }
        : s,
    )
  useEffect(() => {
    if (!on) return
    focus.current?.focus({ preventScroll: true })
    const hide = () => {
      if (document.hidden) interrupt()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('manifold-rest', interrupt)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('manifold-rest', interrupt)
    }
  }, [on])
  useEffect(() => {
    if (!enabled) interrupt()
  }, [enabled])
  useEffect(() => {
    if (!enabled || !trial || !active || document.hidden) return
    const s = trial
    const { at, slot } = s.deck[s.index]
    const { stage } = s
    // Only isolate the guided cue itself. The live field can speak between questions.
    h.stop()
    sound.training('sound')
    const timers: number[] = []
    let stopped = false
    function after(delay: number, call: () => void) {
      timers.push(
        window.setTimeout(() => {
          if (!stopped) call()
        }, delay),
      )
    }
    function end() {
      set((now) =>
        now === s ? { ...now, stage: stage === 'playing' && !shown(now) ? 'waiting' : 'ready' } : now,
      )
    }
    if (stage === 'playing') {
      audition(keys[at], slot)
      after(ms + 95, end)
    } else if (stage === 'compare') {
      const base = at - (at % 2)
      audition(keys[base], slot)
      after(ms + 425, () => audition(keys[base + 1], slot))
      after(2 * ms + 600, end)
    } else {
      const correct = s.hits[s.index]
      sound.play(correct ? 'yes' : 'no', slot, true, 0.67)
      after(445, () => {
        const tally = finished(s) ? ' ' + s.hits.filter(Boolean).length + ' of ' + s.deck.length + '.' : ''
        const explanation = [
          'The cutter is still working.',
          'The lock marks a mining step.',
          'The refinery is still working.',
          'The snap marks a refining step.',
        ][at]
        if (voice && sound.say((correct ? 'Yes. ' : 'Listen again. ') + explanation + tally, end)) {
          after(5400, () => {
            sound.hush()
            end()
          })
        } else end()
      })
    }
    return () => {
      stopped = true
      timers.forEach((t) => window.clearTimeout(t))
      cancelAuditions()
      sound.training(null)
    }
  }, [enabled, trial, ms])
  function answer(credit: boolean) {
    if (!trial || !step || status !== 'waiting' || !enabled || document.hidden) return
    const hits = [...trial.hits, Boolean(step.at % 2) === credit]
    set({ ...trial, hits, stage: 'result' })
  }
  function replay() {
    if (!trial || !enabled || document.hidden) return
    set(play(trial))
  }
  function compare() {
    if (!trial || !shown(trial) || !enabled || document.hidden) return
    set({ ...trial, stage: 'compare' })
  }
  function next() {
    if (!trial || !shown(trial) || !enabled || document.hidden) return
    set(finished(trial) ? first() : play({ ...trial, index: trial.index + 1 }))
  }
  function key(e: KeyboardEvent) {
    const k = e.key.toLowerCase()
    if (k === '1' || k === '2') answer(k === '2')
    else if (k === 'r') replay()
    else if (k === 'c') compare()
    else if (k === 'n') next()
    else return
    e.preventDefault()
  }
  const ready = trial && shown(trial)
  const count = trial?.hits.filter(Boolean).length ?? 0
  const result = trial && finished(trial)
  const done = trial?.hits[trial.index]
  return {
    trial,
    active,
    step,
    key,
    interrupt,
    start: () => {
      if (enabled && !document.hidden) set(first())
    },
    exit: () => set(undefined),
    body: trial && step && (
      <div className="eg-test">
        <div className="eg-cuts" aria-hidden="true">
          {trial.deck.map((_, i) => (
            <i key={i} data-now={trial.index === i} data-hit={trial.hits[i]} />
          ))}
        </div>
        <div aria-live="polite" aria-atomic="true" className="eg-reading">
          <div className="eg-mark">
            {marker(step.slot)}{' '}
            <span>{result ? count + ' of 8 heard' : 'Signal ' + (trial.index + 1) + ' / 8'}</span>
          </div>
          <h3>
            {!enabled
              ? 'I am listening in silence.'
              : status === 'compare'
                ? 'First work, then the step.'
                : ready
                  ? done
                    ? 'I heard it.'
                    : 'I missed it.'
                  : status === 'paused'
                    ? 'Listen again.'
                    : status === 'playing'
                      ? 'Wait for the end.'
                      : 'Did the work count?'}
          </h3>
          <p>
            {!enabled
              ? 'Turn on sound and replay the signal to continue.'
              : ready
                ? [
                    'The cutter was still working. There was no lock.',
                    'The lock at the end marked one mining step.',
                    'The hiss continued without a closing snap.',
                    'The snap at the end marked one refining step.',
                  ][step.at]
                : 'The cutter locks. The refinery snaps. A sound without that ending means the work continues.'}
          </p>
        </div>
        <div className="eg-bank">
          <button disabled={status !== 'waiting' || !enabled} onClick={() => answer(false)}>
            <kbd>1</kbd> Still working
          </button>
          <button disabled={status !== 'waiting' || !enabled} onClick={() => answer(true)}>
            <kbd>2</kbd> Step earned
          </button>
          <button ref={focus} disabled={!enabled} onClick={replay} title="Replay signal [R]">
            <RotateCcw size={14} /> Replay
          </button>
          <button disabled={!ready || !enabled} title="Compare endings [C]" onClick={compare}>
            <Headphones size={15} /> Compare
          </button>
        </div>
        <div className="eg-transport">
          <button onClick={() => set(undefined)}>Examples</button>
          <button className="eg-start" disabled={!ready || !enabled} title="Next signal [N]" onClick={next}>
            {result ? 'Play again' : 'Next'} <ChevronRight size={15} />
          </button>
        </div>
        <p className="eg-test-keys">1 or 2 to answer · R to replay · C to compare · N to continue</p>
      </div>
    ),
  }
}
