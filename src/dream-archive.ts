import { endDream, restoreDream, type DreamLog } from './dream-log'
import type { Mind } from './model'

// The live checkpoint stays where earlier clients can recover it. Only rotate
// it under the same per-mind lock used to start a watch. History is read once
// on entry and on a new watch, never on the two-second sampling path.
const primary = (id: string) => 'echo.dream.v1.' + id
const archive = (id: string) => 'echo.dream.archive.v1.' + id
export const nightLimit = 14
const maximumCharacters = 800_000
type Owner = Pick<Mind, 'identities' | 'preview'>

export function dreamScope(m: Owner) {
  return m.identities[0]?.playerId || (m.preview ? 'public' : '')
}

export function isNightKey(id: string, key: string | null) {
  return key === null || key === primary(id) || key === archive(id)
}

function get(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') as unknown
  } catch {
    return null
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
function history(id: string) {
  const raw = get(archive(id))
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

/** Completed readings only, newest first. An active checkpoint is never a finished night. */
export function readNights(m: Owner): DreamLog[] {
  const id = dreamScope(m)
  if (!id) return []
  const current = restore(get(primary(id)), id)
  const records = history(id)
  if (current?.ended !== undefined) records.push(current)
  return unique(records).filter((log) => linked(log, m))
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
  try {
    if (rotate) {
      const prior = restore(get(primary(id)), id)
      if (prior && prior.started !== log.started) {
        const closed = prior.ended === undefined ? endDream(prior, prior.last, true) : prior
        if (!writeHistory(id, unique([...history(id), closed]))) return false
      }
    }
    localStorage.setItem(primary(id), JSON.stringify(log))
    return true
  } catch {
    return false
  }
}

// The caller holds the writer lock. In a profile with some identities
// disconnected, only erase nights whose entire roster is still visible.
export function forgetNights(m: Owner, started?: number): boolean {
  const id = dreamScope(m)
  if (!id) return false
  const remove = (log: DreamLog) => linked(log, m) && (started === undefined || log.started === started)
  try {
    const current = restore(get(primary(id)), id)
    const old = history(id)
    const keep = old.filter((log) => !remove(log))
    if (old.length !== keep.length && !writeHistory(id, keep)) return false
    if (current && remove(current)) localStorage.removeItem(primary(id))
    return true
  } catch {
    return false
  }
}
