import { endDream, restoreDream, type DreamLog } from './dream-log'
import type { Mind } from './model'

// The live checkpoint stays where earlier clients can recover it. Only rotate
// it under the same per-mind lock used to start a watch. History is read once
// on entry and on a new watch, never on the two-second sampling path.
const primary = (id: string) => 'echo.dream.v1.' + id
const archive = (id: string) => 'echo.dream.archive.v1.' + id
export const nightLimit = 14
const maximumCharacters = 800_000
export type Owner = Pick<Mind, 'identities' | 'preview'>

export function dreamScope(m: Owner) {
  // A tab can briefly retain linked hands while another has signed out.
  // Do not open either library until the two signals agree.
  if (m.preview && m.identities.length) return ''
  return m.identities[0]?.playerId || (m.preview ? 'public' : '')
}

export function isNightKey(id: string, key: string | null) {
  return key === null || key === primary(id) || key === archive(id)
}

const damaged = Symbol('Unreadable checkpoint')
function get(key: string) {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return null
    return (JSON.parse(raw) as unknown) ?? damaged
  } catch {
    return damaged
  }
}
function restore(value: unknown, id: string) {
  const log = restoreDream(value)
  if (!id || !log?.hands.length || log.public !== (id === 'public')) return null
  if (!log.public && !log.hands.some((h) => h.playerId === id)) return null
  return log
}

function linked(log: DreamLog, m: Owner) {
  return log.public || log.hands.every((h) => m.identities.some((i) => i.playerId === h.playerId))
}
function history(id: string, raw: unknown = get(archive(id))) {
  if (!Array.isArray(raw)) return []
  const valid: DreamLog[] = []
  for (const value of raw.slice(0, nightLimit - 1)) {
    const log = restore(value, id)
    if (log?.ended !== undefined) valid.push(log)
  }
  return valid
}

function unique(logs: DreamLog[]) {
  return [...new Map(logs.map((log) => [log.started, log])).values()]
    .sort((a, b) => b.started - a.started)
    .slice(0, nightLimit)
}

// A reconnect can restore the same identities in a different order. Look
// only under the identities actually present, and keep the full-roster test
// for each watch. A stored key is never a substitute for a linked hand.
export function dreamRoots(m: Owner) {
  if (!dreamScope(m)) return []
  return m.identities.length ? [...new Set(m.identities.map((i) => i.playerId))] : m.preview ? ['public'] : []
}
export function nightLibrary(m: Owner) {
  const closed: DreamLog[] = []
  const active: { id: string; record: DreamLog }[] = []
  const roots: string[] = []
  let incomplete = false,
    unreadable = false
  for (const id of dreamRoots(m)) {
    const raw = get(primary(id)),
      past = get(archive(id))
    if (raw === null && past === null && id !== dreamScope(m)) continue
    roots.push(id)
    const current = restore(raw, id)
    const records = history(id, past)
    if ((raw !== null && !current) || (past !== null && (!Array.isArray(past) || past.length !== records.length)))
      unreadable = true
    if (current) records.push(current)
    for (const record of records) {
      if (!linked(record, m)) {
        incomplete = true
        continue
      }
      if (record.ended !== undefined) closed.push(record)
      else active.push({ id, record })
    }
  }
  return { nights: unique(closed), active, roots, incomplete, unreadable }
}
/** Completed readings only, newest first. An active checkpoint is never a finished night. */
export function readNights(m: Owner): DreamLog[] {
  return nightLibrary(m).nights
}

export function unfinishedNight(m: Owner) {
  const id = dreamScope(m)
  const log = id && restore(get(primary(id)), id)
  return log && log.ended === undefined && linked(log, m) ? endDream(log, log.last, true) : null
}

function writeHistory(id: string, records: DreamLog[]) {
  const logs = records.slice(0, nightLimit - 1)
  // Keep recent recordings intact as long as possible. If the device is
  // nearly full, shed the oldest detail before dropping a whole night.
  while (logs.length) {
    const data = JSON.stringify(logs)
    if (data.length <= maximumCharacters) {
      try {
        localStorage.setItem(archive(id), data)
        return true
      } catch {
        /* retry below with less detail */
      }
    }
    let index = logs.length - 1
    while (index >= 0 && logs[index].moments.length <= 24) index--
    if (index < 0) {
      if (logs.length === 1) return false
      logs.pop()
    } else {
      const log = logs[index]
      const dropped = log.moments.length - 24
      logs[index] = { ...log, moments: log.moments.slice(dropped), discarded: log.discarded + dropped }
    }
  }
  localStorage.removeItem(archive(id))
  return true
}

export function saveNight(id: string, log: DreamLog, rotate = false): boolean {
  if (!id || log.public !== (id === 'public') || (!log.public && !log.hands.some((h) => h.playerId === id)))
    return false
  const expanded = log.rotation?.extraFirst === undefined ? undefined : log.rotation
  let previousHistory: string | null | undefined
  try {
    if (expanded) {
      // Work in later hands depends on a recoverable record. If another
      // writer or a clear has displaced this one, do not write over it.
      if (restore(log, id)?.rotation?.extraFirst !== expanded.extraFirst) return false
      if (!rotate) {
        const head = restore(get(primary(id)), id)
        const previous = head?.rotation
        if (
          head?.started !== log.started ||
          head.until !== log.until ||
          head.ended !== undefined ||
          head.last > log.last ||
          !previous ||
          previous.extraFirst !== expanded.extraFirst ||
          previous.linked !== expanded.linked ||
          previous.workers !== expanded.workers ||
          previous.slots.some((slot, i) => slot !== expanded.slots[i]) ||
          head.hands.some(
            (hand, i) => hand.playerId !== log.hands[i]?.playerId || hand.slot !== log.hands[i].slot,
          )
        )
          return false
      }
    }
    if (rotate) {
      const priorRaw = get(primary(id))
      const prior = restore(priorRaw, id)
      // A malformed or newer recording must survive a failed recovery.
      // Keep a new watch in memory if no safe rotation is possible.
      if (priorRaw !== null && !prior) return false
      if (expanded && prior?.started === log.started) return false
      if (prior && prior.started !== log.started) {
        const closed = prior.ended === undefined ? endDream(prior, prior.last, true) : prior
        const raw = get(archive(id))
        const old = history(id, raw)
        if (raw !== null && (!Array.isArray(raw) || raw.length !== old.length)) return false
        if (expanded) {
          if (old.some((n) => n.started === log.started)) return false
          previousHistory = localStorage.getItem(archive(id))
        }
        if (!writeHistory(id, unique([...old, closed]))) return false
      }
    }
    localStorage.setItem(primary(id), JSON.stringify(log))
    return true
  } catch {
    // The archive may already have been trimmed under its normal budget
    // before a full device refused the new head. Preserve the old library.
    if (previousHistory !== undefined)
      try {
        if (previousHistory === null) localStorage.removeItem(archive(id))
        else localStorage.setItem(archive(id), previousHistory)
      } catch {
        /* Storage itself may no longer be writable. */
      }
    return false
  }
}

// The caller holds the writer lock. In a profile with some identities
// disconnected, only erase nights whose entire roster is still visible.
export function forgetNights(
  m: Owner,
  started?: number,
  roots = nightLibrary(m).roots,
  visible?: Set<number>,
): boolean {
  if (!dreamScope(m)) return false
  const eligible = new Set(dreamRoots(m))
  const remove = (log: DreamLog) =>
    (!visible || visible.has(log.started)) && linked(log, m) && (started === undefined || log.started === started)
  try {
    const changes = new Map<string, string | null>()
    for (const id of roots) {
      if (!eligible.has(id)) return false
      const current = get(primary(id))
      const raw = get(archive(id))
      // Preserve original fields on nights that stay, including unreadable
      // or newer versions. Deleting one watch must never compact another.
      if (Array.isArray(raw)) {
        const keep = raw.filter((entry, i) => {
          const log = i < nightLimit - 1 && restore(entry, id)
          return !log || log.ended === undefined || !remove(log)
        })
        if (keep.length !== raw.length) changes.set(archive(id), keep.length ? JSON.stringify(keep) : null)
      }
      const log = restore(current, id)
      if (log && remove(log)) changes.set(primary(id), null)
    }
    for (const [key, value] of changes)
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}
