import { empty, fresh, impression, keep, maxBytes, restore, storageKey, visible } from './undertone-kin-model'
import type { Listen, Queue, Voice } from './undertone-model'

type Snapshot = string | null | undefined
const invalid = 'I can’t read this memory. Forget it to start again.'
const unavailable = 'This browser can’t keep guild memory.'
const changed = 'My memory changed in another window. I left it alone.'
const late = 'This reading has passed. I left memory unchanged.'
export function readBook(scope: string): Snapshot {
  try {
    const raw = localStorage.getItem(storageKey(scope))
    return raw && raw.length > maxBytes ? '' : raw
  } catch {
    return undefined
  }
}

type Save = { voice: Voice; rule: Listen; group: Queue; hidden: ReadonlySet<string> }

// Explicit writes only. Never let a delayed lock replace a forgotten book,
// keep a different page, or write after its room or watch has closed.
export async function revise(scope: string, expected: Snapshot, current: () => boolean, save?: Save) {
  const key = storageKey(scope)
  function commit() {
    if (!current() || document.hidden) return late
    const raw = readBook(scope)
    if (raw === undefined) return unavailable
    if (raw !== expected) return changed
    if (!save) {
      localStorage.removeItem(key)
      return readBook(scope) === null ? 'Forgotten on this device.' : unavailable
    }
    const now = Date.now()
    const { rule, voice, group, hidden } = save
    if (!fresh(rule, voice, group, now)) return late
    const old = raw === null ? undefined : restore(raw, scope, now)
    if (raw !== null && !old) return invalid
    const book = old?.pages.length ? visible(old, hidden) : empty(scope)
    const page = impression(book, group, rule.at, hidden)
    const next = keep(book, page)
    if (!next) return 'I need a later watch and a new guild reading.'
    const data = JSON.stringify(next)
    localStorage.setItem(key, data)
    return readBook(scope) === data ? 'Reading kept on this device.' : unavailable
  }
  try {
    if (!navigator.locks?.request) return save ? unavailable : commit()
    return await navigator.locks.request(key, { ifAvailable: true }, (lock) => (lock ? commit() : changed))
  } catch {
    return unavailable
  }
}
