// A trace can carry observations, never authority. A commitment and its payout
// are different facts. Even perfect balances do not identify a particular ore.
import type { Player } from './network'
import type { Trace } from './history'

export const seams = 6
export type OrePrint = {
  id: string
  world: string
  at: number
  height: number
  deadline: number
  seconds: number
  ore: number
  alpha: number
  step: number
  creditedToday: boolean
  guild?: string
  extracted?: boolean
  booked: boolean
  visitor: boolean
  rig: string
}
export type Cell = OrePrint & { sawVisitor: boolean; sawBooking: boolean; matchedGram: boolean; mixed: boolean }
export const isMira = (id: string, world: string) => id === '1-16084' && world === '2-136728'

const integer = (n: number) => Number.isSafeInteger(n) && n >= 0
function valid(p: OrePrint) {
  return (
    p &&
    typeof p.id === 'string' &&
    /^1-[1-9]\d*$/.test(p.id) &&
    typeof p.world === 'string' &&
    /^2-[1-9]\d*$/.test(p.world) &&
    typeof p.rig === 'string' &&
    (!p.rig || /^5-[1-9]\d*$/.test(p.rig)) &&
    [p.deadline, p.step, p.ore, p.seconds, p.height, p.at].every(integer) &&
    p.seconds > 0 &&
    p.seconds <= 31536000 &&
    p.height > 0 &&
    p.step <= seams &&
    (p.guild === undefined || (typeof p.guild === 'string' && /^0-[1-9]\d*$/.test(p.guild))) &&
    (p.extracted === undefined || typeof p.extracted === 'boolean') &&
    [p.creditedToday, p.booked, p.visitor].every((v) => typeof v === 'boolean') &&
    p.alpha >= 0 &&
    Number.isFinite(p.alpha) &&
    p.at >= 1000 * (p.deadline - p.seconds) &&
    p.at < p.deadline * 1000 &&
    p.deadline % p.seconds === 0 &&
    p.at <= 8640000000000000 &&
    p.deadline < 8639000000000
  )
}
export function sampleOre(
  p: Player | undefined,
  live: boolean,
  now: number,
  clock: string,
): OrePrint | undefined {
  if (!live || !p?.observedAt || !p.deadline || !p.windowSeconds || p.refine.required !== seams) return
  const lag = now - Date.parse(clock)
  if (
    !Number.isFinite(lag) ||
    lag > 20_000 ||
    lag < -5000 ||
    p.observedAt > now ||
    now - p.observedAt >= 105000 ||
    now >= p.deadline * 1000
  )
    return
  const print: OrePrint = {
    id: p.id,
    world: p.planetId,
    at: p.observedAt,
    height: p.height,
    deadline: p.deadline,
    seconds: p.windowSeconds,
    ore: p.ore,
    alpha: p.alpha,
    step: p.refine.progress,
    creditedToday: p.refine.solvedToday,
    guild: /^0-[1-9]\d*$/.test(p.guildId) ? p.guildId : undefined,
    extracted: typeof p.mine?.solvedToday === 'boolean' ? p.mine.solvedToday : undefined,
    booked: p.refine.online,
    visitor: !!p.visitor,
    rig: p.refine.structId || '',
  }
  return valid(print) ? print : undefined
}
export function restoreCells(raw: unknown, id: string): Cell[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(
      (c) =>
        valid(c) &&
        c.id === id &&
        [c.sawVisitor, c.sawBooking, c.matchedGram, c.mixed].every((v) => typeof v === 'boolean'),
    )
    .sort((a, b) => a.at - b.at)
    .slice(-16)
}
// Retain one end reading per observed world/window and whether there was a visitor or a booking.
// Missing windows are not silently credited or treated as observed losses.
export function rememberOre(old: Cell[], p: OrePrint): Cell[] {
  const last = old.at(-1)
  if (!valid(p) || (last && (last.id !== p.id || p.height < last.height || p.at <= last.at))) return old
  const same = !!last && last.world === p.world && last.seconds === p.seconds
  const inWindow = same && last.deadline === p.deadline
  if (inWindow && last.creditedToday && !p.creditedToday) return old

  const paired =
    inWindow &&
    p.at - last.at < 105000 &&
    p.height > last.height &&
    !!last.rig &&
    p.rig === last.rig &&
    !last.creditedToday &&
    last.step === 5 &&
    p.creditedToday &&
    (p.step === 6 || p.step === 0) &&
    last.ore === p.ore + 1 &&
    Math.round(p.alpha * 1e6) === Math.round(last.alpha * 1e6) + 1e6
  const next: Cell = {
    ...p,
    sawBooking: p.booked || (inWindow && last.sawBooking),
    sawVisitor: p.visitor || (inWindow && last.sawVisitor),
    matchedGram: paired || (inWindow && last.matchedGram),
    mixed: p.ore > 1 || (same && p.ore > 0 && last.mixed),
  }
  return [...(inWindow ? old.slice(0, -1) : old), next].slice(-16)
}

export function recordFor(cells: Cell[], p: OrePrint) {
  return cells.filter(
    (c) => c.id === p.id && c.world === p.world && c.seconds === p.seconds && c.deadline <= p.deadline,
  )
}
// One body gets one voice per UTC day. A changed world or guild belongs to
// the last actual reading. Never apply today's guild retroactively.
export function eightDays(samples: readonly OrePrint[], ids: readonly string[], now: number) {
  const roster = new Set(ids)
  const day = 86400
  const end = (Math.floor(now / (day * 1000)) + 1) * day
  const windows = Array.from({ length: 8 }, () => new Map<string, OrePrint>())
  for (const p of samples) {
    if (!valid(p) || p.seconds !== day || p.at > now || !roster.has(p.id)) continue
    const slot = windows[7 - (end - p.deadline) / day]
    if (slot && (slot.get(p.id)?.at ?? -1) < p.at) slot.set(p.id, p)
  }
  const tally = (rows: OrePrint[]) => ({
    hands: rows.length,
    mined: rows.filter((p) => p.extracted).length,
    refined: rows.filter((p) => p.creditedToday).length,
  })
  const target = Math.max(33, roster.size)
  return windows.map((slot, i) => {
    const rows = [...slot.values()].filter((p) => p.guild && typeof p.extracted === 'boolean')
    const guilds = [...new Set(rows.map((p) => p.guild!))]
      .sort()
      .map((id) => ({ id, ...tally(rows.filter((p) => p.guild === id)) }))
    return {
      day: (end - (8 - i) * day) * 1000,
      ...tally(rows),
      guilds,
      target,
      complete: rows.length === target && guilds.length >= 2,
    }
  })
}
// Earlier observations can predate the first window saved here. Use only
// recognized local changes, never imported text, as context for the shell.
export function oreLandmarks(records: readonly Trace[], p: OrePrint) {
  const found = new Map<string, { at: number; line: string }>()
  for (const t of records) {
    if (t.playerId !== p.id || t.planetId !== p.world || !integer(t.height) || !t.height || t.height > p.height)
      continue
    const at = Date.parse(t.time)
    if (!Number.isFinite(at) || at > p.at + 1000) continue
    let line = ''
    if (t.via === 'sensed') {
      if (t.label === 'Stores and progress') {
        const match = /^(\d+) stored · (\d+(?:\.\d+)?) g Alpha · Extraction \d+ · Refining ([0-6])$/.exec(
          t.detail,
        )
        if (match) line = match[1] + ' stored · ' + match[2] + ' g Alpha · ' + match[3] + '/6'
      } else if (t.label === 'Visitor present' || t.label === 'Orbit clear') line = t.label
    } else if (t.via === 'action' && t.label === 'Work started' && t.detail === 'Refining ore') {
      line = 'Refining duty started'
    }
    if (line) found.set(at + '/' + line, { at, line })
  }
  return [...found.values()].sort((a, b) => b.at - a.at).slice(0, 8)
}
export function describeCell(trace: Cell[], i: number) {
  const c = trace[i],
    last = trace[i - 1]
  if (c.matchedGram) return 'Final credit · store fell by one and Alpha rose by 1 g.'
  if (c.creditedToday)
    return c.step === 0 || c.step === 6 ? 'Final credit · yield unverified.' : 'Credit ' + c.step + ' of 6.'
  if (last && c.deadline - last.deadline > c.seconds) return 'Gap in readings · outcome unknown.'
  if (
    last &&
    last.step > 0 &&
    last.step < 6 &&
    c.step === 0 &&
    last.creditedToday === false &&
    c.deadline === last.deadline + c.seconds
  )
    return 'Streak reset · cause unknown.'
  return c.booked ? 'Refinery booked. No credit seen.' : 'No credit observed.'
}

export type Seam = {
  index: number
  end: number
  status: 'kept' | 'interrupted' | 'possible'
  progress: number
  separate: boolean
}
// Six seams describe the *same* gram from start to possible finish. Existing
// credit is inviolable. A visitor must remain through close to break a run.
export function sequence(
  now: Pick<OrePrint, 'step' | 'deadline' | 'seconds' | 'creditedToday'>,
  visit: number | null,
): Seam[] {
  const count = now.step === 0 && now.creditedToday ? seams : Math.min(seams, now.step)
  const closingIndex = count - (now.creditedToday ? 1 : 0)
  let progress = 0
  return Array.from({ length: seams }, (_, i) => {
    const kept = i < count
    const broken = !kept && i === visit
    progress = broken ? 0 : progress + 1
    return {
      index: i,
      end: now.deadline + (i - closingIndex) * now.seconds,
      status: kept ? 'kept' : broken ? 'interrupted' : 'possible',
      progress,
      separate: visit != null && visit >= count && i > visit,
    }
  })
}
export function intervention(p: OrePrint, now: number) {
  if (p.creditedToday) return 'This window is secure. Check again at the next opening.'
  if (!p.ore) return 'I need stored ore before I can refine.'
  if (p.deadline * 1000 - now <= 5000) return 'The automatic cutoff has passed.'
  if (p.visitor) return 'A visitor blocks completion. Clear the orbit before the duty stops.'
  if (p.booked) return 'Power is booked. The step still needs a clear orbit to finish.'
  if (p.deadline * 1000 - now <= 30000) return 'Too late to start a fresh automatic duty.'
  return 'Wake the refinery early. A fresh duty needs more than 30 s remaining.'
}
