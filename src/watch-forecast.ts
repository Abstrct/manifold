// Describe what the current watch can reach before it has authority to act.
// The conductor supplies the same eligibility readings as the live scheduler.
// This module owns no timer and has no dispatch or storage capability.
import type { Chord } from './conductor'
import type { Bounds } from './will'
import type { InstinctPlan } from './instinct-watch'

const face = (v: number) => String(v).padStart(2, '0')
const time = (at: number) => {
  const d = new Date(at)
  return face(d.getUTCHours()) + ':' + face(d.getUTCMinutes()) + ' UTC'
}
const tool = (key: 'mine' | 'refine') => (key === 'mine' ? 'extractor' : 'refinery')
const world = (row: Chord, now: number) =>
  row.fresh &&
  !row.owned &&
  row.p?.id === row.id &&
  !!row.p.planetId &&
  !!row.p.observedAt &&
  row.p.observedAt <= now &&
  now - row.p.observedAt < 75000 &&
  !row.p.visitor &&
  row.p.powerVerified &&
  row.p.fleetLocation === row.p.planetId &&
  row.p.fleetStatus === 'onStation' &&
  !!row.p.deadline &&
  row.p.deadline * 1000 > now
const open = (row: Chord, now: number) =>
  world(row, now) && (row.phase === 'ready' || (row.phase === 'quiet' && row.assemblyReady))

export function firstDuty(rows: Chord[], bounds: Bounds, now: number) {
  // The frame allowance is shared by the watch. Only suggest it for a
  // single living hand. A fresh watch can still direct other duties later.
  if (rows.length !== 1 || !open(rows[0], now)) return
  const { care, p, margin, eligible, assemblyReady } = rows[0]
  if (
    !p ||
    margin == null ||
    !Number.isFinite(margin) ||
    margin < 0 ||
    p.ore !== 0 ||
    !(p.planetOre > 0) ||
    p.mine.solvedToday ||
    p.refine.online
  )
    return
  const freshFrame = care?.kind === 'frame' && care.key === 'mine' && !p.mine.structId && margin >= 500
  const forming =
    assemblyReady &&
    p.structs.some((u) => u.id === p.mine.structId && u.type === 14 && !u.built && u.locationId === p.planetId)
  if (!freshFrame && !(eligible === 'mine' || forming)) return
  const next: Bounds = { ...bounds, workers: 1, patrols: 0, minutes: 90, frames: freshFrame ? 1 : 0, rest: false }
  if (
    next.workers === bounds.workers &&
    next.patrols === bounds.patrols &&
    next.minutes === bounds.minutes &&
    next.frames === bounds.frames &&
    !bounds.rest
  )
    return
  return {
    bounds: next,
    detail: freshFrame
      ? 'Form one extractor and try the first cut.'
      : assemblyReady && !eligible
        ? 'Finish assembly and try the first cut.'
        : 'Keep one worker free for the cutter.',
  }
}

export function forecast(rows: Chord[], plan: InstinctPlan, now: number) {
  const reachable = rows.filter((row) => open(row, now))
  const production = reachable.filter((r) => r.eligible)
  const care = reachable.find((r) => r.care?.kind === 'frame')
  const end = now + plan.minutes * 60000
  const nearest = production.reduce((t, r) => Math.min(t, r.p!.deadline! * 1000), Infinity)
  const assembly = reachable.some((r) => r.assemblyReady)
  const steps = production.filter((r) => {
    const job = r.p![r.eligible!]
    return job.online && !job.solvedToday
  }).length
  const working = production.length
  const next = rows
    .filter((r) => world(r, now) && r.phase === 'quiet')
    .flatMap((r) =>
      [r.p!.mine, r.p!.refine].some((s) => s.structId && s.solvedToday) ? [r.p!.deadline! * 1000] : [],
    )
    .sort((a, b) => a - b)[0]
  const opening = working
    ? (working === 1 ? 'One hand can work now.' : working + ' hands can work now.') +
      (steps
        ? ' ' + steps + ' already ' + (steps === 1 ? 'has' : 'have') + ' power booked.'
        : ' Each new booking needs 500 W.')
    : care?.care
      ? 'I can form one ' + tool(care.care.key) + '. Assembly comes before work.'
      : assembly
        ? 'I can finish a frame. I will check power again before work.'
        : reachable.some((r) => r.care?.kind === 'rest')
          ? 'I can rest an idle rig to restore my reserve.'
          : plan.patrols && reachable.some((r) => r.raid)
            ? 'A fleet can look for an opening. No rig can work yet.'
            : next
              ? 'No turn is open to me. A credited hand gets another chance at ' + time(next) + '.'
              : 'I have no opening yet. I can watch for one.'
  const timing =
    nearest < end
      ? 'A window closes at ' + time(nearest) + '. Only an earned step counts.'
      : !reachable.length && next > end
        ? 'The credited hand’s next window falls beyond this watch.'
        : working || assembly || care
          ? 'A turn can outlast this watch. Unfinished work stops when it ends.'
          : 'I will check again before I move.'
  return { opening, timing, end: time(end), possible: reachable.length }
}
