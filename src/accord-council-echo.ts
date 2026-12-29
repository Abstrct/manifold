// Explicitly kept, erasable impression. No invitation, address, remote ID,
// name or signature. It cannot re-open a council or authorize anything.
import { CHAIN } from './orders/protocol'
import { playerId } from './accord-sensor'
import { enough, sessionLength } from './accord-council-mark'
import { pause, totalLimit, type Echo, type Moment } from './accord-council-breath'

export const week = 7 * 24 * 60 * 60_000
export const echoKey = (mine: string) => 'echo.accord.breath.1.' + CHAIN + '.' + mine
function clean(e: Echo, now: number): Echo | undefined {
  function strip(m: Moment) {
    if (m && Number.isSafeInteger(m.at) && typeof m.signs === 'string' && /^[+?.-]{3,6}$/.test(m.signs))
      return { at: m.at, signs: m.signs }
  }
  if (!e || !Number.isSafeInteger(e.made) || e.made <= 0 || !Number.isSafeInteger(e.mine)) return
  const { made, mine, cause } = e
  const first = strip(e.first),
    second = strip(e.second)
  if (
    (cause !== 'home' && cause !== 'spare') ||
    !first ||
    !second ||
    first.at < made ||
    second.at < first.at + pause ||
    second.at > first.at + totalLimit ||
    second.at >= made + sessionLength ||
    second.at > now ||
    now - second.at >= week
  )
    return
  const a = first.signs,
    b = second.signs
  const seats = a.length
  if (
    b.length !== seats ||
    mine < 0 ||
    mine >= seats ||
    a[mine] === '.' ||
    a.replaceAll('.', '').length < enough(seats) ||
    Array.from(a).some((s, i) => (s === '.') !== (b[i] === '.')) ||
    !/[+-]/.test(a + b)
  )
    return
  return { made, cause, mine, first, second }
}
export function keepEcho(mine: string, e: Echo, now = Date.now()) {
  if (!playerId(mine)) return false
  const snapshot = clean(e, now)
  if (!snapshot) return false
  const text = JSON.stringify(snapshot)
  try {
    localStorage.setItem(echoKey(mine), text)
    return localStorage.getItem(echoKey(mine)) === text
  } catch {
    return false
  }
}
export function recall(mine: string, now = Date.now()) {
  if (!playerId(mine)) return
  try {
    const raw = localStorage.getItem(echoKey(mine))
    if (raw && raw.length < 400) {
      const restored = clean(JSON.parse(raw), now)
      if (restored && JSON.stringify(restored) === raw) return restored
    }
  } catch {
    /* Never let unreadable memory affect the current meeting. */
  }
}
export function erase(mine: string, made?: number) {
  if (!playerId(mine)) return false
  try {
    if (localStorage.getItem(echoKey(mine)) === null) return true
    const before = recall(mine)
    if (before && made !== undefined && before.made !== made) return false
    localStorage.removeItem(echoKey(mine))
    return !localStorage.getItem(echoKey(mine))
  } catch {
    return false
  }
}
