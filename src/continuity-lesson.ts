import type { DreamLog } from './dream-log'
import { remembered, spokenResult, values, weigh, type Value } from './purpose-nights'

// The entire portable vocabulary. Keep the question separate from what
// anyone recommends, so that a new listener can answer without a hint.
export type Dilemma = {
  origin: 'dream' | 'rehearsal'
  kept: Value
  other: Value
  grade: 'missed' | 'mixed'
}
export type Lesson = Dilemma & { first: Value; latest?: Value }
export type Kept = { lesson: Lesson; answer: Value }
export type Source = { id: string; started: number; question: Dilemma; evidence: [string, string] }
export const sample: Lesson = {
  origin: 'rehearsal',
  kept: 'heat',
  other: 'breath',
  grade: 'mixed',
  first: 'breath',
}

// A single quiet, interrupted or partially observed night cannot teach a
// trade-off. Check each retained night on its own using Purpose's readings.
// The local pointer exists only for the author and never leaves this view.
export function dilemmas(logs: DreamLog[], linked: string[], now: number): Source[] {
  const choices: Source[] = []
  const seen = new Set<number>()
  for (const log of logs) {
    const [night] = remembered([log], linked, 0, now)
    if (!night || seen.has(night.started) || night.interruption || night.marks.some((h) => h.gap)) continue
    seen.add(night.started)
    const readings = values.map((value) => {
      const result = weigh(night, value)
      const reason = value === 'heat' ? spokenResult(result, value) : result.reason
      return { value, grade: result.grade, reason }
    })
    for (const { value: kept, grade: held, reason: first } of readings) {
      if (held !== 'kept') continue
      for (const { value: other, grade, reason: second } of readings) {
        if (grade !== 'missed' && grade !== 'mixed') continue
        choices.push({
          started: night.started,
          id: [night.started, kept, other, grade].join('/'),
          evidence: [first, second],
          question: { origin: 'dream', kept, other, grade },
        })
      }
    }
  }
  return choices.sort((a, b) => b.started - a.started)
}

export function fact(value: Value, grade: 'kept' | 'mixed' | 'missed') {
  if (value === 'breath')
    return grade === 'kept'
      ? 'Every credited hand kept at least 500 W spare in every reading.'
      : grade === 'mixed'
        ? 'Some credited hands dipped below 500 W spare. Others held.'
        : 'Every credited hand dipped below 500 W spare.'
  if (value === 'heat')
    return grade === 'kept'
      ? 'Extraction and refining both earned credit in one Dream.'
      : 'A cut earned credit. No refining step came in that Dream.'
  return grade === 'kept'
    ? 'More than one hand earned credit.'
    : 'Several hands were present. Only one earned credit.'
}

const form = 'manifold.lesson.1'
const local = 'manifold.answer.1'
export const lessonLimit = 112
export const lessonSlot = 'echo.continuity.lesson.v1'
function valid(q: Dilemma) {
  return (
    q &&
    (q.origin === 'dream' || q.origin === 'rehearsal') &&
    values.includes(q.kept) &&
    values.includes(q.other) &&
    q.kept !== q.other &&
    (q.grade === 'missed' || (q.grade === 'mixed' && q.other === 'breath'))
  )
}
function allowed(q: Dilemma, value: Value) {
  return valid(q) && (value === q.kept || value === q.other)
}
// Never spread a caller's object into the portable copy.
export function answerTo(q: Dilemma, answer: Value, incoming?: Lesson): Lesson {
  if (
    !allowed(q, answer) ||
    (incoming &&
      (!allowed(q, incoming.first) ||
        incoming.kept !== q.kept ||
        incoming.other !== q.other ||
        incoming.grade !== q.grade ||
        incoming.origin !== q.origin))
  )
    throw Error('Choose one of the two answers.')
  const { origin, kept, other, grade } = q
  return incoming
    ? { origin, kept, other, grade, first: incoming.first, latest: answer }
    : { origin, kept, other, grade, first: answer }
}
export function encodeLesson(lesson: Lesson): string {
  if (
    !lesson ||
    !allowed(lesson, lesson.first) ||
    (lesson.latest !== undefined && !allowed(lesson, lesson.latest))
  )
    throw Error('I can’t carry that lesson.')
  const { origin, kept, other, grade, first, latest } = lesson
  return JSON.stringify([form, origin, kept, other, grade, first, latest ?? null])
}
export function decodeLesson(raw: string): Lesson | undefined {
  if (typeof raw !== 'string' || raw.length > lessonLimit) return
  try {
    const data = JSON.parse(raw)
    if (!Array.isArray(data) || data.length !== 7 || data[0] !== form) return
    const [, origin, kept, other, grade, first, latest] = data
    const lesson: Lesson = { origin, kept, other, grade, first, ...(latest === null ? {} : { latest }) }
    // Exact ASCII rejects padding, escaped symbols and alternate encodings.
    if (encodeLesson(lesson) === raw) return lesson
  } catch {}
}
export async function openLesson(file: Blob) {
  if (!file.size || file.size > lessonLimit) return
  try {
    const data = await file.arrayBuffer()
    if (data.byteLength !== file.size) return
    return decodeLesson(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data))
  } catch {}
}

// The kept copy remembers my answer alongside the incoming one. Forgetting
// it never touches an existing promise or a three-sensation memory.
export function encodeKept({ lesson, answer }: Kept) {
  if (!allowed(lesson, answer)) throw Error('Choose an answer first.')
  return JSON.stringify([local, encodeLesson(lesson), answer])
}
export function decodeKept(raw: string): Kept | undefined {
  if (typeof raw !== 'string' || raw.length > 192) return
  try {
    const data = JSON.parse(raw)
    if (!Array.isArray(data) || data.length !== 3 || data[0] !== local) return
    const lesson = decodeLesson(data[1])
    if (!lesson) return
    const kept = { lesson, answer: data[2] }
    if (encodeKept(kept) === raw) return kept
  } catch {}
}
export function readLesson(store?: Storage) {
  try {
    const raw = (store ?? localStorage).getItem(lessonSlot)
    if (raw === null || decodeKept(raw)) return raw
  } catch {}
}
export function writeLesson(expected: string | null, next: string | null, store?: Storage) {
  if ((expected !== null && !decodeKept(expected)) || (next !== null && !decodeKept(next))) return false
  try {
    const target = store ?? localStorage
    if (readLesson(target) !== expected) return false
    if (next === null) target.removeItem(lessonSlot)
    else target.setItem(lessonSlot, next)
    return readLesson(target) === next
  } catch {
    return false
  }
}
