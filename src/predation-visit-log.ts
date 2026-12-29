// One public trace on this device. No invitation, addresses or signatures
// are recoverable. A trace can authorize neither departure nor automatic recall.
import { expect, inTime, lifetime, type Visit, validVisit } from './predation-visit-mark'
export type Side = 'host' | 'guest'
export type Motion = 'waiting' | 'asking' | 'launched' | 'unsure' | 'held' | 'returning' | 'returned'
export type Track = { motion: Motion; sent: number; arrival: number; home: number }
export type Memory = {
  visit: Visit
  side: Side
  start: number
  height: number
  tracks: Track[]
  together: number
  checked: number
}
type Book = { used: { nonce: string; until: number }[]; memory?: Memory }
export const logKey = 'echo.paired.visits.v1'
const number = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
function readBook(): Book {
  const raw = localStorage.getItem(logKey)
  if (raw === null) return { used: [] }
  expect(raw.length < 4300)
  const b = JSON.parse(raw) as Book
  expect(
    Array.isArray(b.used) &&
      b.used.length <= 16 &&
      b.used.every((t) => t && typeof t.nonce === 'string' && /^[a-f0-9-]{36}$/.test(t.nonce) && number(t.until)),
  )
  const m = b.memory
  if (m !== undefined) {
    expect(
      m &&
        validVisit(m.visit) &&
        ['host', 'guest'].includes(m.side) &&
        number(m.start) &&
        inTime(m.visit, 0, m.start) &&
        number(m.height) &&
        m.height > 0 &&
        number(m.together) &&
        number(m.checked) &&
        Array.isArray(m.tracks) &&
        m.tracks.length === 2 &&
        m.tracks.every(
          (t) =>
            t &&
            number(t.sent) &&
            number(t.arrival) &&
            number(t.home) &&
            (!t.arrival || !t.home || t.home >= t.arrival) &&
            ['waiting', 'asking', 'launched', 'unsure', 'held', 'returning', 'returned'].includes(t.motion),
        ),
    )
  }
  return b
}
function writeBook(book: Book) {
  const raw = JSON.stringify(book)
  expect(raw.length < 4300)
  localStorage.setItem(logKey, raw)
  expect(localStorage.getItem(logKey) === raw)
}
export function trace() {
  return readBook().memory
}
export function available(nonce?: string) {
  const b = readBook()
  expect(!b.memory, 'Read the previous visit first.')
  const used = b.used.filter((t) => t.until > Date.now())
  expect(!used.some((t) => t.nonce === nonce), 'I have already answered this invitation.')
  expect(used.length < 16, 'I need a pause before another pair.')
  return used
}
// Called only under the shared visit lock. Losing the tab after this point
// consumes the invitation even if the first line has not gone out.
export function remember(visit: Visit, side: Side, height: number) {
  const used = available(visit.nonce)
  expect(validVisit(visit) && inTime(visit) && number(height) && height > 0)
  used.push({ nonce: visit.nonce, until: visit.at + lifetime })
  const memory: Memory = {
    visit,
    side,
    start: Date.now(),
    height,
    together: 0,
    checked: 0,
    tracks: [0, 1].map(() => ({ motion: 'waiting', sent: 0, arrival: 0, home: 0 })),
  }
  writeBook({ used, memory })
  return memory
}
export function matches(m: Memory) {
  try {
    const b = readBook()
    return (
      !!b.memory &&
      b.memory.start === m.start &&
      b.memory.side === m.side &&
      JSON.stringify(b.memory.visit) === JSON.stringify(m.visit) &&
      b.used.some((t) => t.nonce === m.visit.nonce && t.until === m.visit.at + lifetime)
    )
  } catch {
    return false
  }
}
export function save(m: Memory) {
  const b = readBook()
  expect(matches(m))
  writeBook({ ...b, memory: m })
}
export function clear(m: Memory) {
  const b = readBook()
  expect(matches(m))
  expect(m.side !== 'host' || Date.now() >= m.visit.at + lifetime, 'These two invitations are still open.')
  writeBook({ used: b.used.filter((t) => t.until > Date.now()) })
}
