import { dreamRoots, nightLibrary, nightLimit, type Owner } from './dream-archive'
import { dreamSummary, endDream, type DreamLog, type DreamTotals } from './dream-log'

export const dreamLock = (id: string) => 'manifold.dream.' + id
const seenKey = (n: DreamLog) => 'echo.dream.heard.v1.' + (n.public ? 'public' : n.hands[0]?.playerId)
const day = 86400000
export type ReturnState = {
  watching: boolean
  unconfirmed: boolean
  incomplete: boolean
  unreadable: boolean
}
export const emptyReturn: ReturnState = {
  watching: false,
  unconfirmed: false,
  incomplete: false,
  unreadable: false,
}

// A living checkpoint may belong to the previous version in another tab.
// Require positive evidence that its writer lock is free before offering
// even a read-only recovery. Never promote a checkpoint in storage here.
export async function returningNights(m: Owner, locks?: LockManager) {
  const opening = nightLibrary(m)
  const status = { ...emptyReturn, unreadable: opening.unreadable, incomplete: opening.incomplete }
  let library = opening
  const recovered: DreamLog[] = []
  if (opening.active.length) {
    try {
      const state = await locks?.query?.()
      const held = state?.held && new Set([...state.held, ...(state.pending ?? [])].map((lock) => lock.name))
      library = nightLibrary(m)
      status.incomplete = library.incomplete
      status.unreadable = library.unreadable
      for (const { id, record } of library.active) {
        const observed = opening.active.some(
          (s) => s.id === id && s.record.started === record.started && s.record.last === record.last,
        )
        if (!held) status.unconfirmed = true
        else if (held.has(dreamLock(id)) || !observed) status.watching = true
        else recovered.push(endDream(record, record.last, true))
      }
    } catch {
      status.unconfirmed = true
    }
  }
  const combined = [...library.nights, ...recovered]
  const nights = [...new Map(combined.map((n) => [n.started, n])).values()]
    .sort((a, b) => b.started - a.started)
    .slice(0, nightLimit)
  return { nights, status }
}

export function ageOf(log: DreamLog, now = Date.now()) {
  if (log.last > now + 5000) return 'future'
  if (now - log.last >= day) return 'older'
  return 'recent'
}
export function unread(log: DreamLog | undefined, now = Date.now()) {
  if (!log || !log.ended || ageOf(log, now) !== 'recent') return false
  try {
    const seen = Number(localStorage.getItem(seenKey(log)))
    return !Number.isSafeInteger(seen) || seen < log.started || seen > now + 5000
  } catch {
    return false
  }
}
export function heard(log: DreamLog) {
  if (!unread(log)) return
  try {
    localStorage.setItem(seenKey(log), String(log.started))
  } catch {
    /* Replay still works here. */
  }
}
export function forgetHearing(log: DreamLog) {
  try {
    const key = seenKey(log)
    if (localStorage.getItem(key) === String(log.started)) localStorage.removeItem(key)
  } catch {
    /* The recording itself has already been removed. */
  }
}
export function gains(s: DreamTotals) {
  const signed = (n: number) => (n > 0 ? '+' : '') + n
  const work = [
    s.mine && s.mine + (s.mine === 1 ? ' mining step' : ' mining steps'),
    s.refine && s.refine + (s.refine === 1 ? ' refining step' : ' refining steps'),
    s.builds && s.builds + ' assembled',
  ]
    .filter(Boolean)
    .join(' · ')
  const stores = [s.ore && signed(s.ore) + ' ore', s.alpha && signed(s.alpha) + ' g Alpha']
    .filter(Boolean)
    .join(' · ')
  return [work, stores && 'Net stores ' + stores].filter(Boolean).join(' · ')
}
export function morningGains(log: DreamLog) {
  return gains(dreamSummary(log)) || 'No production step or net gain recorded.'
}

// A door is an explicit request for one recording. It is ephemeral and
// expires on a slow or different reconnect, never a persistent redirect.
let wanted: { scope: string; started: number; at: number } | undefined
export function askForMorning(m: Owner, log: DreamLog) {
  wanted = { scope: dreamRoots(m).sort().join('/'), started: log.started, at: Date.now() }
}
export function requestedMorning(m: Owner, nights: DreamLog[]) {
  if (!wanted || !dreamRoots(m).length) return
  const request = wanted
  wanted = undefined
  if (
    request.scope !== dreamRoots(m).sort().join('/') ||
    Date.now() < request.at ||
    Date.now() - request.at > 15000
  )
    return
  return nights.find((n) => n.started === request.started)
}
