import type { Chord } from './conductor'

// Local wall-clock minutes. A rhythm may limit an explicitly started Chorus,
// never create one. No replay or stored observation can grant a work turn.
export type ShiftPlan = Readonly<{
  from: number
  to: number
  production: boolean
  assembly: boolean
  patrol: boolean
  wakeStreak: boolean
  wakeReserve: boolean
  wakeVisitor: boolean
}>
export type Work = 'production' | 'assembly' | 'patrol'
export const rhythm: ShiftPlan = Object.freeze({
  from: 22 * 60,
  to: 7 * 60,
  production: true,
  assembly: true,
  patrol: false,
  wakeStreak: true,
  wakeReserve: true,
  wakeVisitor: true,
})
export function validPlan(p: ShiftPlan) {
  return (
    !!p &&
    p.from !== p.to &&
    [p.from, p.to].every((i) => Number.isSafeInteger(i) && i >= 0 && i < 1440) &&
    (['production', 'assembly', 'patrol', 'wakeStreak', 'wakeReserve', 'wakeVisitor'] as const).every(
      (k) => typeof p[k] === 'boolean',
    )
  )
}
export function atClock(t: number) {
  const d = new Date(t)
  return d.getHours() * 60 + d.getMinutes()
}
export const clock = (minutes: number) =>
  String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')
export function inside(plan: ShiftPlan, now: number) {
  const minute = atClock(now)
  return plan.from < plan.to ? minute >= plan.from && minute < plan.to : minute >= plan.from || minute < plan.to
}
export function boundary(plan: ShiftPlan, now: number, until: number) {
  // Walk the actual minutes of the bounded watch. A skipped or repeated
  // hour during a daylight saving transition can move a local seam.
  const initial = inside(plan, now)
  for (let t = (Math.floor(now / 60000) + 1) * 60000; t < until; t += 60000)
    if (inside(plan, t) !== initial) return t
  return until
}
export function limitsAt(plan: ShiftPlan | undefined, now: number, until: number) {
  const quiet = !!plan && inside(plan, now)
  const edge = plan && !quiet ? boundary(plan, now, until) : until
  const horizon = (kind: Work) => (!plan || plan[kind] ? until : quiet ? now : edge)
  return { quiet, production: horizon('production'), assembly: horizon('assembly'), patrol: horizon('patrol') }
}
export type Wake = { id: string; at: number; reason: string }
export function interrupt(plan: ShiftPlan, rows: Chord[], now: number): Wake | undefined {
  // The strongest verified conflict gets the single wake cue for this watch.
  let priority = 0,
    result: Wake | undefined
  for (const r of rows) {
    const p = r.p
    if (!p || !r.fresh || p.id !== r.id) continue
    function alert(rank: number, reason: string) {
      if (rank <= priority) return
      priority = rank
      result = { id: r.id, at: now, reason: (p?.planetName || 'One hand') + ' · ' + reason }
    }
    if (plan.wakeVisitor && p.visitor && p.fleetStatus === 'away')
      alert(3, 'A visitor arrived while my fleet was away.')
    if (plan.wakeReserve && r.margin != null && r.margin < 0)
      alert(2, 'My protected reserve is short by ' + Math.ceil(-r.margin) + ' W.')
    if (plan.wakeStreak && p.deadline && p.deadline * 1000 > now && p.deadline * 1000 - now <= 600000) {
      for (const key of ['refine', 'mine'] as const)
        if (!p[key].solvedToday && p[key].progress > 0 && p[key].progress < p[key].required)
          alert(
            1,
            (key === 'refine' ? 'Refining' : 'Extraction') + ' has less than ten minutes to keep a streak.',
          )
    }
  }
  return result
}

export type Stamp = {
  at: number
  kind: 'opened' | 'taken' | 'observed' | 'credit' | 'held' | 'wake' | 'closed' | 'gap'
  before: string
  after: string
}
export type Ledger = {
  records: Stamp[]
  wake?: Wake
  // A positive heartbeat belongs only to the current tab's running watch.
  last?: number
}
export const maxGap = 30000
export function interrupted(ledger: Ledger, now: number) {
  return ledger.last != null && (now < ledger.last || now - ledger.last > maxGap)
}
export function remember(ledger: Ledger, stamp: Stamp) {
  ledger.records = [stamp, ...ledger.records].slice(0, 96)
}
export function closest(records: Stamp[]) {
  const weight = { opened: 1, taken: 2, observed: 3, credit: 4, closed: 5, held: 6, gap: 7, wake: 8 }
  return records.reduce((best, row, i) => (weight[row.kind] > weight[records[best].kind] ? i : best), 0)
}
// A replay can survive a reload in this tab. There is deliberately no
// serialization of permissions, schedules, signing identities or callbacks.
const key = 'echo.shiftHistory.v1'
export function storeShift(ledger: Ledger, owner: string) {
  if (!owner) return
  try {
    sessionStorage.setItem(key, JSON.stringify({ owner, records: ledger.records, open: ledger.last != null }))
  } catch {
    /* Private browsing can deny session storage. Keep the in-memory diary. */
  }
}
export function restoreShift(owner: string, now: number): Ledger {
  const ledger: Ledger = { records: [] }
  if (!owner) return ledger
  try {
    const raw = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (raw?.owner !== owner || !Array.isArray(raw.records)) return ledger
    ledger.records = raw.records
      .slice(0, 96)
      .filter(
        (r: Stamp) =>
          r &&
          Number.isSafeInteger(r.at) &&
          ['opened', 'taken', 'observed', 'credit', 'held', 'wake', 'closed', 'gap'].includes(r.kind) &&
          [r.before, r.after].every((v) => typeof v === 'string' && v.length <= 600),
      )
    if (raw.open === true) {
      remember(ledger, {
        at: now,
        kind: 'gap',
        before: 'I lost the end of my last watch.',
        after:
          'No authority carried over. Earlier outcomes are unknown. Check my memories before starting again.',
      })
      storeShift(ledger, owner)
    }
  } catch {
    /* An unreadable record is not evidence. */
  }
  return ledger
}
export function price(plan: ShiftPlan, rows: Chord[], now: number, until: number) {
  const limits = limitsAt(plan, now, until)
  // A point-in-time opportunity cost, not a promise of future legal turns.
  const candidates = rows.filter((r) => r.fresh && !r.owned && ['ready', 'quiet'].includes(r.phase))
  const opportunities = {
    production: candidates.filter((r) => r.eligible).length,
    assembly: candidates.filter((r) => r.assemblyReady).length,
    patrol: candidates.filter((r) => r.raid).length,
  }
  const ends = inside(plan, now) ? boundary(plan, now, until) : until
  const blocked = candidates.filter(
    (r) => r.eligible && r.p?.deadline && r.p.deadline * 1000 <= ends && r.p.deadline * 1000 > now,
  )
  return { limits, opportunities, atRisk: limits.quiet && !plan.production ? blocked.length : 0 }
}
