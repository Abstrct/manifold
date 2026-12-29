import { readPlayer, type Player } from './network'
import { CHAIN, lcd } from './orders/protocol'
import type { Limits } from './conductor'
import { discover, unfinished, type FinishFrame, type FrameCheck } from './conductor-build'
import { rig, type Rig } from './energy-path'
import { extractionHold } from './last-ore'

export type InstinctRole = Rig | 'guard' | 'hunt' | 'explore'
export type InstinctPlan = Readonly<
  Limits & {
    first: Rig | 'nearest'
    frames: number
    rest: boolean
    roles?: Readonly<Record<string, InstinctRole>>
    risk?: number
    minOre?: number
    prefer?: readonly string[]
    firstTurn?: string
  }
>
export const instinctLimit = 128
const playerId = (id: string) => typeof id === 'string' && /^1-[1-9]\d{0,19}$/.test(id)
const integer = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max

// Only the caller's explicit gesture creates one of these snapshots. History,
// live state and learned preferences can never upgrade an ordinary watch.
export function snapshot(plan: InstinctPlan): InstinctPlan | undefined {
  if (!plan || typeof plan !== 'object') return
  const { minutes, reserve, workers, patrols, first, frames, rest, roles, prefer, risk, minOre, firstTurn } = plan
  if (
    !['mine', 'refine', 'nearest'].includes(first) ||
    (firstTurn !== undefined && !playerId(firstTurn)) ||
    !integer(frames, 0, 8) ||
    typeof rest !== 'boolean' ||
    (risk !== undefined && !integer(risk, 0, 100)) ||
    (minOre !== undefined && !integer(minOre, 1, 1_000_000)) ||
    (roles !== undefined && (!roles || typeof roles !== 'object' || Array.isArray(roles))) ||
    (prefer !== undefined && (!Array.isArray(prefer) || prefer.length > instinctLimit))
  )
    return
  const targets = roles && Object.freeze({ ...roles })
  const queue = prefer && Object.freeze([...prefer])
  if (
    targets &&
    (Object.keys(targets).length > instinctLimit ||
      Object.entries(targets).some(
        ([id, key]) => !playerId(id) || !['mine', 'refine', 'guard', 'hunt', 'explore'].includes(key),
      ))
  )
    return
  if (queue && (!queue.every(playerId) || new Set(queue).size !== queue.length)) return
  return Object.freeze({
    minutes,
    reserve,
    workers,
    patrols,
    first,
    firstTurn,
    frames,
    rest,
    roles: targets,
    prefer: queue,
    risk,
    minOre,
  })
}

export const nearDeadline = (p: Player, now: number) => !!p.deadline && p.deadline * 1000 - now <= 600_000

// Hundreds indicate urgency. Break ties with time to yield, the chosen
// specialty, and the power that would remain after this booking.
export function priority(plan: InstinctPlan, p: Player, key: Rig, buffer: number, now: number) {
  const w = p[key]
  const left = Math.max(1, w.required - w.progress)
  const urgent = nearDeadline(p, now)
  const role = plan.roles?.[p.id]
  const band = (urgent && w.progress > 0 ? 4 : 0) + (w.online ? 2 : 0) + (urgent ? 1 : 0)
  const headroom = p.capacity - p.load - buffer - (w.online ? 0 : 500)
  return (
    band * 100 +
    (role === key ? 33 : 0) +
    (plan.first === key ? 24 : 0) +
    (plan.first === 'nearest' ? 24 : 12) / left +
    Math.min(10, Math.max(0, headroom / 50)) +
    (key === 'refine' ? 2 : 1)
  )
}

type Bound = { key: Rig; slot: number; world: string; fleet: string; deadline: number; buffer: number }
export type CareStep = Readonly<
  Bound & ({ kind: 'frame'; typeId: 14 | 15 } | { kind: 'rest'; structId: string; attempt: string })
>
export type Care = (
  id: string,
  step: CareStep,
  signal: AbortSignal,
  stillAuthorized: () => boolean,
) => ReturnType<FinishFrame>
const title = (key: Rig) => (key === 'mine' ? 'extractor' : 'refinery')
export const careName = (step: CareStep) =>
  step.kind === 'rest' ? 'Resting my ' + title(step.key) : 'Forming a new ' + title(step.key)

// Caller also checks task ownership, shifts, pledges and prior attempts.
// Never shed a credited or partly progressed slot, strip a defensive unit,
// or spend a second booking's power in anticipation of a future release.
export function propose(
  p: Player,
  permissions: string,
  plan: InstinctPlan,
  buffer: number,
  now: number,
): CareStep | undefined {
  if (
    !p.powerVerified ||
    !p.deadline ||
    p.deadline * 1000 - now <= 30_000 ||
    !p.windowSeconds ||
    !playerId(p.id) ||
    !/^2-[1-9]\d{0,19}$/.test(p.planetId) ||
    !/^9-[1-9]\d{0,19}$/.test(p.fleetId) ||
    p.visitor ||
    p.fleetLocation !== p.planetId ||
    p.fleetStatus !== 'onStation' ||
    !/^\d{1,20}$/.test(permissions) ||
    !Number.isFinite(p.capacity - p.load - buffer)
  )
    return
  const bits = BigInt(permissions)
  if (bits >= 1n << 64n || !(bits & 1n)) return
  const common = { world: p.planetId, fleet: p.fleetId, deadline: p.deadline, buffer }
  const margin = p.capacity - p.load - buffer
  const focus = plan.roles?.[p.id]
  const extract = focus === 'mine' || (focus !== 'refine' && plan.first === 'mine')
  const keys: Rig[] = extract ? ['mine', 'refine'] : ['refine', 'mine']
  if (margin < 0) {
    if (!plan.rest || p.load < 500 || margin < -500) return
    for (const key of keys.reverse()) {
      const unit = rig(p, key),
        work = p[key]
      if (
        unit?.built &&
        unit.hp > 0 &&
        unit.draw === 500 &&
        unit.online &&
        unit.ambit === 'land' &&
        integer(unit.slot, 0, 3) &&
        /^5-[1-9]\d{0,19}$/.test(unit.id) &&
        work.required > 0 &&
        work.progress === 0 &&
        work.solvedToday === false &&
        work.online &&
        work.structId === unit.id &&
        work.attempt &&
        /^[1-9]\d{0,19}$/.test(work.attempt)
      ) {
        return { ...common, kind: 'rest', key, slot: unit.slot, structId: unit.id, attempt: work.attempt }
      }
    }
    return
  }
  if (
    !plan.frames ||
    margin < 500 ||
    !(p.charge >= 2) ||
    !(bits & (1n << 20n)) ||
    p.mine.online ||
    p.refine.online ||
    p.structs.some((u) => !u.built) ||
    !p.structs.some((u) => u.type === 1 && u.locationId === p.fleetId && u.online && u.hp > 0)
  )
    return
  const slot = [0, 1, 2, 3].find(
    (i) => !p.structs.some((u) => u.locationId === p.planetId && u.ambit === 'land' && u.slot === i),
  )
  if (slot === undefined) return
  for (const key of keys) {
    if (rig(p, key) || p[key].structId || !(bits & (1n << (key === 'mine' ? 21n : 22n)))) continue
    if (key === 'mine' ? !(p.planetOre > 0) || extractionHold(p) : !(p.ore > 0)) continue
    return { ...common, kind: 'frame', key, slot, typeId: key === 'mine' ? 14 : 15 }
  }
}

export function sameCare(a: CareStep, b: CareStep | undefined) {
  return (
    !!b &&
    a.world === b.world &&
    a.fleet === b.fleet &&
    a.key === b.key &&
    a.slot === b.slot &&
    a.deadline === b.deadline &&
    a.buffer === b.buffer &&
    (a.kind === 'frame'
      ? b.kind === 'frame' && a.typeId === b.typeId
      : b.kind === 'rest' && a.structId === b.structId && a.attempt === b.attempt)
  )
}

type World = { Planet: { id: string; status: string; owner: string; land: string[]; locationListStart: string } }
type Booking = {
  window: { chainId: string; height: string; deadline: string; day: string; version: number }
  production: {
    playerId: string
    planetId: string
    structId: string
    attempt: string
    kind: number
    online: boolean
    solvedToday: boolean
    progress: number
    underRaid: boolean
    job?: { draw: string; step: number; version: number; day: string }
  }
}

// Resolve the exact surface berth and, before cancellation, the specific
// uncredited job again under both the body and fleet reservations.
export async function inspectCare(id: string, step: CareStep) {
  const [p, { Planet: w }, booking] = await Promise.all([
    readPlayer(id),
    lcd<World>('/structs/planet/' + step.world),
    step.kind === 'rest' ? lcd<Booking>('/structs/production/struct/' + step.structId) : undefined,
  ])
  if (
    p.id !== id ||
    p.planetId !== step.world ||
    p.fleetId !== step.fleet ||
    w.id !== p.planetId ||
    w.owner !== id ||
    w.status !== 'active' ||
    w.locationListStart ||
    !Array.isArray(w.land) ||
    w.land[step.slot] !== (step.kind === 'frame' ? '' : step.structId)
  )
    return
  if (step.kind === 'rest') {
    if (!booking) return
    const { window: win, production: r } = booking
    if (
      win.chainId !== CHAIN ||
      win.version !== 1 ||
      Number(win.height) !== p.height ||
      Number(win.deadline) !== step.deadline ||
      r.playerId !== id ||
      r.planetId !== p.planetId ||
      r.structId !== step.structId ||
      r.attempt !== step.attempt ||
      r.kind !== (step.key === 'mine' ? 1 : 2) ||
      r.online !== true ||
      r.solvedToday !== false ||
      r.progress !== 0 ||
      r.underRaid !== false ||
      r.job?.version !== 1 ||
      r.job.day !== win.day ||
      r.job.step !== 1 ||
      r.job.draw !== '500000'
    )
      return
  }
  return p
}

// A receipt alone cannot bind a new machine to the watch. Match the actual
// opening to the exact order height, even when another surface slot changed.
export async function confirmCare(
  before: Player,
  step: CareStep,
  height: number,
): Promise<FrameCheck | 'rest' | undefined> {
  const p = await readPlayer(before.id)
  if (
    !Number.isSafeInteger(height) ||
    height < before.height ||
    p.height < height ||
    p.id !== before.id ||
    p.planetId !== step.world ||
    p.fleetId !== step.fleet ||
    !p.powerVerified
  )
    return
  if (step.kind === 'rest') {
    const unit = rig(p, step.key)
    if (
      unit?.id === step.structId &&
      unit.built &&
      unit.online === false &&
      p[step.key].online === false &&
      p.load <= before.load - 500 &&
      p.capacity - p.load >= step.buffer
    )
      return 'rest'
    return
  }
  const f = unfinished(p).find(
    ({ unit: u }) =>
      u.type === step.typeId &&
      u.ambit === 'land' &&
      u.slot === step.slot &&
      !before.structs.some((old) => old.id === u.id),
  )
  if (!f || rig(p, step.key)?.id !== f.unit.id) return
  await discover(p, f)
  if (!f.hold && f.start === height && f.ready) return f
}
