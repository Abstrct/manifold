import { useEffect, useRef, useState } from 'react'
import type { Being } from './being'
import { cancelAuditions, sound } from './hearing'
import { principles, verdicts, weigh, type Night, type Value } from './purpose-nights'
import type { Effect } from './sonify'
import type { Dilemma, Lesson } from './continuity-lesson'

// These places identify the two values from left to right. They never
// identify a hand. The game's bearing taps survive a mono mix.
type Pulse = { value: Value; slot: number; cue: Effect; words: string; comparison?: true }
const voices: Record<Value, Effect> = { breath: 'steady', heat: 'refine', together: 'paired' }
export function calls(q: Dilemma, incoming?: Lesson, answer?: Value) {
  function principle(value: Value, lead: string): Pulse {
    return { value, slot: Number(q.kept !== value), cue: voices[value], words: lead + principles[value].name }
  }
  function grade(value: Value, status: 'kept' | 'missed' | 'mixed'): Pulse {
    const result = verdicts[status]
    return { value, slot: Number(q.kept !== value), cue: result.sound, words: result.title }
  }
  const sides = [
    principle(q.kept, 'One. '),
    grade(q.kept, 'kept'),
    principle(q.other, 'Two. '),
    grade(q.other, q.grade),
  ]
  const answers: Pulse[] = []
  if (answer) {
    if (incoming) answers.push(principle(incoming.first, 'First voice. '))
    if (incoming?.latest) answers.push(principle(incoming.latest, 'Last voice. '))
    answers.push(principle(answer, 'My answer. '))
  }
  return { sides, answers }
}

// Keep the same two bearings. Each value now has two endings, the one
// I inherited and the most recent one I have experienced for myself.
export function comparison(q: Dilemma, night: Night) {
  const notes: Pulse[] = []
  const rows = [q.kept, q.other].map((value, slot) => {
    const source = verdicts[slot ? q.grade : 'kept']
    const local = verdicts[weigh(night, value).grade]
    const base = { value, slot, comparison: true } as const
    notes.push(
      { ...base, cue: voices[value], words: (slot ? 'Two. ' : 'One. ') + principles[value].name },
      { ...base, cue: source.sound, words: 'Lesson. ' + source.title + '.' },
      { ...base, cue: local.sound, words: 'My Dream. ' + local.title + '.' },
    )
    return { value, source, local }
  })
  return { rows, notes }
}

export function useLessonSound({ m }: Being) {
  const h = m.hearing
  const current = useRef(h)
  current.current = h
  const [beat, mark] = useState<Pulse>()
  const timer = useRef<number>(undefined)
  const audible = useRef(false)
  function stop() {
    window.clearTimeout(timer.current)
    if (audible.current) cancelAuditions()
    audible.current = false
    mark(undefined)
  }
  function listen(notes: Pulse[], enable = false) {
    stop()
    if (!notes.length || document.hidden) return
    if (!enable && (!h.active || h.scanning)) return
    if (h.scanning) h.stop()
    if (enable && !h.active) h.enable()
    let i = 0
    function next() {
      const { active, mix, scanning } = current.current
      if (document.hidden || !active || scanning || i >= notes.length) return stop()
      const pulse = notes[i++]
      audible.current = true
      mark(pulse)
      sound.play(pulse.cue, pulse.slot, true, 0.56)
      const spoken = mix.voice && sound.say(pulse.words)
      const length = Math.max(Math.ceil(1190 / (mix.pitch || 1)), spoken ? 2050 : 1420)
      timer.current = window.setTimeout(next, length)
    }
    mark(notes[0])
    timer.current = window.setTimeout(next, 140)
  }
  useEffect(() => {
    if (!h.active || h.scanning) stop()
  }, [h.active, h.scanning])
  useEffect(() => {
    function hidden() {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', stop)
    return () => {
      window.clearTimeout(timer.current)
      if (audible.current) cancelAuditions()
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', stop)
    }
  }, [])
  return { beat, listen, stop }
}
