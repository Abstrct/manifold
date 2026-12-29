import { useLayoutEffect, useReducer, useState } from 'react'
import { type Mind } from './model'
import type { Relay } from './relay-cue'
import {
  limitsAt,
  inside,
  validPlan,
  interrupted,
  interrupt,
  remember,
  restoreShift,
  storeShift,
  type Ledger,
  type Stamp,
  type ShiftPlan,
  type Work,
} from './shifts'
import type { Player } from './network'
import type { Identity } from './orders'
import { CHAIN } from './orders/protocol'
import {
  canFinish,
  controlsFrame,
  unfinished,
  currentFrame,
  frameText,
  discover,
  verifyFrame,
  built,
  type FrameCheck,
  type FinishFrame,
} from './conductor-build'
import { condition, type DutyScope } from './energy'
import { rig, type Rig } from './energy-path'
import { canPatrol } from './campaign'
import { raidHold } from './strategy'
import { reserveFor, dutyFor, readPledges, type Pledge } from './collective'
import {
  instinctLimit,
  snapshot,
  priority,
  nearDeadline,
  propose,
  sameCare,
  careName,
  inspectCare,
  confirmCare,
  type InstinctPlan,
  type CareStep,
  type Care,
} from './instinct-watch'
export type { InstinctPlan, InstinctRole } from './instinct-watch'

type Source = Pick<
  Mind,
  | 'identities'
  | 'state'
  | 'tasks'
  | 'campaign'
  | 'duties'
  | 'preview'
  | 'assembly'
  | 'memories'
  | 'chronicle'
  | 'notify'
  | 'save'
  | 'refresh'
>
export type Limits = { minutes: number; reserve: number; workers: number; patrols: number }
export const standard: Limits = { minutes: 90, reserve: 25, workers: 2, patrols: 4 }
type Assignment = Rig | 'patrol'
type Lease = { tag: string; kind: Assignment; at: number; deadline?: number }
type Credit = Pick<Relay, 'creditedAt' | 'from' | 'credit'>
const noRelays: readonly Relay[] = Object.freeze([])
const relaySpan = 15_000
type Seat = {
  id: string
  address: string
  world: string
  fleet: string
  mine?: string
  refine?: string
  bound: boolean
  lease?: Lease
  frames: FrameCheck[]
  framesStarted: number
  build?: { f: FrameCheck; abort: AbortController }
  care?: { step: CareStep; abort: AbortController }
  cared?: boolean
  newFrame?: { f: FrameCheck; at: number; key: Rig }
  hold?: string
  worked: number
  patrolled: number
  tried: Set<string>
  nextPatrol: number
  lastRefresh: number
  verified?: { kind: Rig; deadline: number; at: number }
  completedFrame?: { id: string; at: number }
  charging?: { key: Rig; until: number }
}
// A continuation may only reduce the normal Instinct scope. Its clock
// starts at the original gesture, before any wait for a previous duty.
export type ProductionHand = Readonly<Pick<Seat, 'id' | 'address' | 'world' | 'fleet' | 'mine' | 'refine'>>
export type ProductionWatch = Readonly<{
  signal: AbortSignal
  until: number
  hands: readonly ProductionHand[]
  permits: (source: Source, now: number, starting: boolean) => boolean
  admitted: (session: number) => void
}>
// Only the live Dream room can offer a larger recorded roster. Its work
// clock starts at the gesture, before either lock. Saved nights have no
// callbacks and cannot be used to make this request.
export type DreamReach = Readonly<{
  recorded: readonly string[]
  linked: number
  first: string
  workers: number
  reserve: number
  until: number
  present: () => boolean
  checkpoint: () => boolean
}>
// Match the normal and maximum recorded rotations in dream-log.
const normalSeats = 33
const dreamLimit = 128
type Run = {
  until: number
  dream?: Readonly<Limits>
  reach?: DreamReach
  rotation?: Seat[]
  dreamOrder?: readonly string[]
  pendingRoster?: readonly Pick<Identity, 'playerId' | 'address'>[]
  instinct?: InstinctPlan
  production?: ProductionWatch
  laid: number
  lastRender?: number
  seats: Seat[]
  abort: AbortController
  granted: boolean
  seen: Set<string>
  relay?: {
    openings: Credit[]
    claimed: WeakMap<object, Credit>
    events: readonly Relay[]
  }
  quiet?: boolean
  timer?: ReturnType<typeof setTimeout>
}
export type Chord = {
  id: string
  p?: Player
  fresh: boolean
  forming?: string[]
  assemblyReady?: boolean
  phase: Assignment | 'build' | 'ready' | 'quiet' | 'held' | 'external'
  reason: string
  task: string
  eligible?: Rig
  care?: CareStep
  raid: boolean
  buffer?: number
  margin?: number
  owned: boolean
  score: number
}
type Candidate = { s: Seat; row: Chord }
// A new world can report its numeric location as its name until named.
// Keep the voice heard in Inhabit when the watch takes over.
export function watchName(p: Player | undefined, slot: number) {
  return (
    (p?.planetName && p.planetName !== p.planetId && p.planetName) ||
    (p?.name && p.name !== p.id && p.name) ||
    'Hand ' + (slot + 1)
  )
}
const rigs: Rig[] = ['mine', 'refine']
const safeInt = (n: number, min: number, max: number) => Number.isSafeInteger(n) && n >= min && n <= max
// Leave room for a pair of frame completions, the mixer, and a returning fleet.
// Extra production slots are opt-in on machines that can sustain the overlap.
export function productionLimit(threads = navigator.hardwareConcurrency) {
  return Number.isSafeInteger(threads) ? Math.max(2, Math.min(4, Math.floor((threads - 4) / 3))) : 2
}
function inBounds(o: Limits, dream = false) {
  return (
    safeInt(o.minutes, 1, dream ? 720 : 90) &&
    safeInt(o.reserve, 0, 1_000_000) &&
    safeInt(o.workers, 1, productionLimit()) &&
    safeInt(o.patrols, 0, 4)
  )
}
const permission = (i: Identity, k: Rig) => {
  if (!/^\d{1,20}$/.test(i.permissions)) return false
  const bits = BigInt(i.permissions),
    need = 1n | (1n << (k === 'mine' ? 21n : 22n))
  return bits < 1n << 64n && (bits & need) === need
}
export { permission as canOperateRig }
function live(m: Source, p: Player | undefined, id: string, now: number) {
  const age = now - Date.parse(m.state.time)
  return !!(
    p?.id === id &&
    m.state.bodyStatus[id] === 'live' &&
    p.observedAt &&
    now >= p.observedAt &&
    now - p.observedAt < 105000 &&
    age >= -5000 &&
    age <= 20000 &&
    p.height >= m.state.height &&
    p.height <= m.state.height + 1
  )
}
export function outstanding(m: Source, s: Pick<Seat, 'id' | 'address'>) {
  try {
    if (localStorage.getItem('structs.echo.pending.' + s.address)) return true
  } catch {
    return true
  }
  const record = m.chronicle.records.find(
    (e) =>
      e.playerId === s.id &&
      [
        'Outcome unknown',
        'Order reached its destination',
        'Order interrupted',
        'Order · Awaiting signal',
        'Order · Complete',
      ].includes(e.label),
  )
  if (record?.label === 'Outcome unknown' || record?.label === 'Order · Awaiting signal') return true
  const event = m.memories.find((e) => e.playerId === s.id && e.label.startsWith('Order · '))
  if (
    event?.label === 'Order · Awaiting signal' &&
    (!record || Date.parse(event.time) >= Date.parse(record.time))
  )
    return true
  const last = m.campaign.records.find(
    (r) => r.actor.id === s.id && ['departed', 'unknown', 'returned'].includes(r.disposition),
  )
  if (last?.disposition === 'unknown' || last?.disposition === 'departed') return true
  const plan = m.duties.plans[s.id]
  return (
    plan?.phase === 'stopped' && /unknown|cannot verify|interrupt|already attempted|refused/i.test(plan.reason)
  )
}
function bind(s: Seat, p: Player) {
  s.world = p.planetId
  s.fleet = p.fleetId
  s.mine = rig(p, 'mine')?.id
  s.refine = rig(p, 'refine')?.id
  s.frames = unfinished(p)
  s.bound = true
}
function seats(m: Source, limit = normalSeats): Seat[] {
  return [...new Map(m.identities.map((i) => [i.playerId, i])).values()].slice(0, limit).map((i) => {
    const s: Seat = {
      id: i.playerId,
      address: i.address,
      world: '',
      fleet: '',
      bound: false,
      frames: [],
      framesStarted: 0,
      worked: 0,
      patrolled: 0,
      tried: new Set(),
      nextPatrol: 0,
      lastRefresh: 0,
    }
    const p = m.state.bodies[s.id]
    if (p?.id === s.id && p.planetId) bind(s, p)
    return s
  })
}
function mismatch(s: Seat, p: Player) {
  return (
    s.bound &&
    (s.world !== p.planetId || s.fleet !== p.fleetId || rigs.some((k) => s[k] && rig(p, k)?.id !== s[k]))
  )
}
function distinctDreamLinks(m: Source) {
  return (
    m.identities.every((i) => /^1-[1-9]\d{0,19}$/.test(i.playerId) && !!i.address) &&
    new Set(m.identities.map((i) => i.playerId)).size === m.identities.length &&
    new Set(m.identities.map((i) => i.address)).size === m.identities.length
  )
}
// An overnight session starts from rest, including when the Web Lock is
// granted later than the gesture. A sortie is also present in m.tasks.
export function canDream(m: Source, now = Date.now(), extended = false) {
  if (!extended) return canBegin(m, normalSeats, now)
  return (
    m.state.chainId === CHAIN &&
    m.identities.length > normalSeats &&
    distinctDreamLinks(m) &&
    canBegin(m, dreamLimit, now)
  )
}
export function canInstinct(m: Source, now = Date.now()) {
  return (
    m.state.chainId === CHAIN &&
    new Set(m.identities.map((i) => i.playerId)).size === m.identities.length &&
    new Set(m.identities.map((i) => i.address)).size === m.identities.length &&
    canBegin(m, instinctLimit, now)
  )
}
// Reuse the exact live checks without acquiring a watch or sending orders.
export function projectInstinct(m: Source, plan: InstinctPlan, now = Date.now()) {
  const pledges = readPledges()
  return seats(m, instinctLimit).map((seat) => beforeTurn(reading(m, seat, plan, pledges, now, plan), now))
}
function canBegin(m: Source, limit: number, now: number) {
  return (
    !m.preview &&
    !!navigator.locks?.request &&
    !Object.keys(m.tasks).length &&
    !m.assembly.frames.length &&
    !m.duties.active &&
    !Object.values(m.duties.plans).some((d) => d.enabled) &&
    !Object.values(m.campaign.fleets).some((f) => f.enabled || f.phase === 'scouting') &&
    m.identities.slice(0, limit).some(({ playerId: id }) => {
      const p = m.state.bodies[id]
      return !!p?.planetId && live(m, p, id, now)
    })
  )
}
// A background tab can deliver timers in one-minute batches. Never let a
// longer suspension or backwards clock silently extend the original watch.
function dreamGap(now: number, last?: number) {
  return last == null || now < last || now - last > 90000
}
function dreamRigSafe(
  m: Pick<Source, 'identities' | 'preview' | 'campaign'>,
  s: Seat,
  actor: Player,
  kind: Rig,
  reserve: number,
  now: number,
) {
  const owner = m.identities.find((i) => i.playerId === s.id && i.address === s.address)
  const fleet = m.campaign.fleets[s.id]
  return (
    !m.preview &&
    !!owner &&
    permission(owner, kind) &&
    actor.id === s.id &&
    !mismatch(s, actor) &&
    !actor.visitor &&
    !fleet?.enabled &&
    fleet?.phase !== 'scouting' &&
    actor.fleetStatus === 'onStation' &&
    actor.fleetLocation === s.world &&
    actor.powerVerified === true &&
    actor.capacity - actor.load >= reserve + reserveFor(readPledges(), s.id, now)
  )
}
const mark = (k: Rig, deadline: number) => k + '/' + deadline
function needsRefinery(p: Player, s: Seat) {
  return !!(
    p.ore > 0 &&
    s.refine &&
    !p.refine.solvedToday &&
    p.deadline &&
    !s.tried.has(mark('refine', p.deadline))
  )
}
function framePriority(p: Player, s: Seat, f: FrameCheck) {
  return Number(f.unit.id === s.refine && needsRefinery(p, s))
}
function orderedFrames(p: Player, s: Seat) {
  return [...s.frames].sort((a, b) => framePriority(p, s, b) - framePriority(p, s, a))
}
// Check a stocked refinery before spending its turn on a long extraction.
// A known future opening leaves this body available to other work.
function prepareRefinery(p: Player, s: Seat) {
  if (!needsRefinery(p, s)) return false
  const f = s.frames.find((x) => x.unit.id === s.refine)
  return !!(f && !f.hold && !f.attempted && currentFrame(p, f) && (f.ready ? p.height >= f.ready : !f.errors))
}

// Only one rig enters the queue for a given body at a time. Prefer active
// refining, then booked draws and a near payout. Both get a turn even if power
// permits only one 500 W booking at once.
function choice(p: Player, owner: Identity, s: Seat, reserve: number, now: number, plan?: InstinctPlan) {
  const reasons: string[] = []
  let eligible: Rig | undefined,
    score = 0
  for (const k of rigs) {
    const slot = p[k],
      unit = rig(p, k)
    const reason = slot.solvedToday
      ? 'Credited this window.'
      : !s[k] || unit?.id !== s[k]
        ? 'No linked ' + (k === 'mine' ? 'extractor.' : 'refinery.')
        : !permission(owner, k)
          ? 'Rig control unavailable.'
          : !unit?.built || unit.hp <= 0
            ? 'Waiting for assembly.'
            : !p.deadline || !p.windowSeconds || p.deadline * 1000 <= now
              ? 'Waiting for the new window.'
              : s.tried.has(mark(k, p.deadline))
                ? 'Already assigned this window.'
                : slot.online !== unit.online
                  ? 'Checking a booking.'
                  : condition(p, k, reserve, now)
    if (reason) {
      reasons.push(reason)
      continue
    }
    const rank = plan
      ? priority(plan, p, k, reserve, now)
      : (unit?.online ? 100 : 0) +
        Math.round((20 * slot.progress) / Math.max(1, slot.required)) +
        (k === 'refine' ? 200 : 1)
    if (rank > score) {
      score = rank
      eligible = k
    }
  }
  return { eligible, score, reason: reasons.find((r) => !r.startsWith('Credited')) || 'Both steps credited.' }
}

// Start with at least thirty seconds of profile life left. A slow read
// should not spend the rest of a watch's turn on an already-aging profile.
function beforeTurn(row: Chord, now: number): Chord {
  if (
    !row.p?.observedAt ||
    now - row.p.observedAt < 75_000 ||
    (row.phase !== 'ready' && !(row.phase === 'quiet' && row.assemblyReady))
  )
    return row
  return {
    ...row,
    phase: 'held',
    reason: 'Waiting for a fresh reading before my next turn.',
    eligible: undefined,
    care: undefined,
    assemblyReady: false,
    raid: false,
  }
}
export function reading(
  m: Source,
  s: Seat,
  options: Limits,
  pledges: readonly Pledge[],
  now: number,
  plan?: InstinctPlan,
): Chord {
  const id = s.id,
    p = m.state.bodies[id],
    owner = m.identities.find((x) => x.playerId === id && x.address === s.address)
  const fresh = live(m, p, id, now)
  const duty = m.duties.plans[id],
    fleet = m.campaign.fleets[id]
  const task = m.tasks[id]?.name || m.assembly.frames.find((f) => f.owner.id === id)?.name || ''
  const buffer = options.reserve + reserveFor(pledges, id, now)
  const margin = fresh && p?.powerVerified ? p.capacity - p.load - buffer : undefined
  const base = {
    id,
    p,
    fresh,
    task,
    buffer,
    margin,
    forming: p ? frameText(p, s.frames) : [],
    assemblyReady: !!(owner && p && fresh && s.frames.some((f) => canFinish(p, f, owner.permissions, buffer))),
    owned: !!(s.lease || s.build || s.care),
    score: 0,
    raid: false,
  }
  const held = (reason: string, phase: 'held' | 'external' | 'quiet' = 'held'): Chord => ({
    ...base,
    phase,
    reason,
  })
  if (!owner || m.preview || (plan && m.state.chainId !== CHAIN)) return held('Observation only.')
  if (s.hold) return held(s.hold)
  if (s.care)
    return {
      ...base,
      phase: s.care.step.kind === 'frame' ? 'build' : 'quiet',
      reason: careName(s.care.step) + '.',
    }
  if (s.newFrame) return held('Reading back my new frame.')
  if (s.build) return { ...base, phase: 'build', reason: 'Finishing ' + s.build.f.unit.name + '.' }
  if (s.lease) {
    const { kind } = s.lease
    const delegate = kind === 'patrol' ? fleet : duty
    return { ...base, phase: kind, reason: delegate?.tag === s.lease.tag ? delegate.reason : 'Taking my place.' }
  }
  if (task || duty?.enabled || fleet?.enabled || fleet?.phase === 'scouting')
    return held(task ? 'Occupied · ' + task : 'Following separate orders.', 'external')
  if (!p || !fresh) return held('Waiting for a clear signal.')
  if (!p.planetId) return held('No world in reach.')
  if (mismatch(s, p)) return held('My world or machines changed.')
  if (outstanding(m, s)) return held('An earlier order needs review.')
  if (!p.powerVerified || margin == null || !Number.isFinite(margin)) return held('I cannot verify my power.')
  if (p.visitor) return held('A visitor blocks work at home.')
  if (p.fleetStatus !== 'onStation' || p.fleetLocation !== p.planetId)
    return held('Fleet away. Check its return.')
  if (s.verified)
    return held(
      now - s.verified.at > 45_000 ? 'Credit verified. Waiting for my hand to agree.' : 'Reading back my credit.',
    )
  if (s.completedFrame && !p.structs.some((u) => u.id === s.completedFrame?.id && u.built))
    return held('Reading back my finished frame.')
  const care =
    plan && !s.cared && !dutyFor(pledges, id, now) ? propose(p, owner.permissions, plan, buffer, now) : undefined
  if (margin < 0) {
    if (care?.kind === 'rest' && s[care.key] === care.structId && !s.tried.has(mark(care.key, care.deadline)))
      return { ...base, phase: 'ready', reason: 'One idle booking can restore my reserve.', care }
    return held('Below the protected reserve.')
  }
  if (
    !plan &&
    prepareRefinery(p, s) &&
    /^\d{1,20}$/.test(owner.permissions) &&
    (BigInt(owner.permissions) & (1n << 20n)) !== 0n
  )
    return held('Checking my refinery first. Stored ore is waiting.', 'quiet')
  if (
    (!plan || !p.mine.online) &&
    needsRefinery(p, s) &&
    rig(p, 'refine')?.built &&
    p.charge < 2 &&
    !p.refine.online &&
    margin >= 500
  )
    return held('Saving two cycles of charge for refining.', 'quiet')
  const pick = choice(p, owner, s, buffer, now, plan)
  if (!pick.eligible && care?.kind === 'frame' && !s[care.key] && !base.assemblyReady)
    return { ...base, phase: 'ready', reason: careName(care) + '.', care }
  const policy = m.campaign.policy(id)
  const role = plan?.roles?.[id]
  const raidReason = !options.patrols
    ? 'Patrols disabled.'
    : role === 'guard' || role === 'explore' || plan?.firstTurn === id
      ? 'My role keeps this fleet at home.'
      : plan &&
          (pick.score >= 100 || base.assemblyReady || ((role === 'mine' || role === 'refine') && pick.eligible))
        ? 'I am needed at home.'
        : !p.observedAt || now - p.observedAt > 75000
          ? 'Refreshing my fleet reading.'
          : s.nextPatrol > now
            ? 'Resting the fleet.'
            : !canPatrol(owner)
              ? 'Fleet control unavailable.'
              : !p.deadline || p.deadline * 1000 <= now
                ? 'Waiting for the new window.'
                : p.mine.online || p.refine.online
                  ? 'Protecting a booked rig.'
                  : raidHold(
                      p,
                      { ...policy, reserveWatts: Math.max(options.reserve, policy.reserveWatts || 0) },
                      { watts: buffer - options.reserve, duty: dutyFor(pledges, id, now)?.role },
                    )
  const reason = pick.eligible ? (pick.eligible === 'mine' ? 'Extraction' : 'Refining') + ' ready.' : pick.reason
  return {
    ...base,
    phase: pick.eligible || !raidReason ? 'ready' : 'quiet',
    reason: reason + (!pick.eligible ? ' ' + (raidReason || 'Fleet ready.') : ''),
    eligible: pick.eligible,
    score: pick.score,
    raid: !raidReason,
  }
}

// Every position is bound to the identities present at launch. A delegate
// has its own short-lived tag so it can never cancel an independent order.
export class ConductorController {
  private run?: Run
  private serial = 0
  private generation = 0
  private relayId = 0
  private options: Limits = standard
  private deferred: readonly string[] = []
  private terms(run = this.run): Limits {
    return run?.instinct ?? run?.dream ?? this.options
  }
  private available(run = this.run) {
    const plan = run?.instinct
    return plan && run && run.laid >= plan.frames ? { ...plan, frames: 0 } : plan
  }
  private note = ''
  private rhythm?: ShiftPlan
  private ledger: Ledger = { records: [] }
  private owner = ''
  private setPlan = (plan: ShiftPlan) => {
    if (this.run || !validPlan(plan) || this.m.preview || !this.owner) return
    this.rhythm = Object.freeze({ ...plan })
    this.render()
  }
  private revokeShift = () => {
    if (!this.rhythm) return
    if (this.run) this.finish(this.run, 'I revoked this watch.')
    this.rhythm = undefined
    this.render()
  }
  private stamp(kind: Stamp['kind'], before: string, after: string, now = Date.now()) {
    if ((!this.rhythm && !this.run?.dream && !this.run?.instinct) || !this.owner) return
    remember(this.ledger, { kind, before, after, at: now })
    storeShift(this.ledger, this.owner)
  }
  private summary(run: Run) {
    const active = run.seats.filter((s) => s.lease || s.build || s.care)
    return active.length
      ? active
          .map((s) => this.hand(s) + ' · ' + (s.lease?.kind || s.care?.step.kind || 'assembly'))
          .join(', ')
          .slice(0, 540)
      : 'No work assigned by this watch.'
  }
  private hand(s: Seat) {
    return watchName(
      this.m.state.bodies[s.id],
      Math.max(
        0,
        this.m.identities.findIndex((i) => i.playerId === s.id),
      ),
    )
  }
  // Reserve one observation per new turn in this pool. Rejected offers,
  // same-hand continuations and grants that arrive too late stay silent.
  // The scheduling decisions themselves never depend on this queue.
  private traceTurn(run: Run, s: Seat, now: number) {
    const r = run.relay
    const key = s.lease || s.build || s.care
    if (!r || !key || this.run !== run) return
    while (r.openings.length && now - r.openings[0].creditedAt > relaySpan) r.openings.shift()
    const credit = r.openings.shift()
    if (!credit || credit.from === s.id) return
    r.claimed.set(key, credit)
    this.traceDuty(run, s, now)
  }
  private traceDuty(run: Run, s: Seat, now: number) {
    const l = s.lease
    if (!l || l.kind === 'patrol' || !run.relay?.claimed.has(l)) return false
    const d = this.m.duties.plans[s.id]
    // Checking starts before the per-hand lock. Wait for positive
    // evidence from this exact delegate, including a fast completion.
    if (
      d?.tag !== l.tag ||
      d.mode !== l.kind ||
      (!(d.enabled && d.phase === 'running') && !(!d.enabled && d.phase === 'complete' && d.credits > 0))
    )
      return false
    return this.answer(run, s, l, l.kind, now)
  }
  private answer(run: Run, s: Seat, key: object, next: Relay['next'], now: number) {
    const r = run.relay
    const credit = r?.claimed.get(key)
    if (!r || !credit) return false
    r.claimed.delete(key)
    if (
      this.run !== run ||
      !run.granted ||
      s.hold ||
      now >= run.until ||
      now < credit.creditedAt ||
      now - credit.creditedAt > relaySpan ||
      this.gap(run, now)
    )
      return false
    const event = Object.freeze({ ...credit, id: ++this.relayId, at: now, to: s.id, next })
    r.events = Object.freeze([event, ...r.events.slice(0, 7)])
    return true
  }
  // Read the current grant at playback time, even if React still holds an
  // older snapshot. A wake alert never turns routine handoffs back on.
  private relayAudible = (event: Relay) => {
    const run = this.run,
      now = Date.now(),
      m = this.m
    if (
      !run?.granted ||
      !run.relay?.events.includes(event) ||
      run.abort.signal.aborted ||
      m.preview ||
      m.state.chainId !== CHAIN ||
      now < event.at ||
      now >= run.until ||
      this.gap(run, now)
    )
      return false
    const plan = this.rhythm
    if (plan && [event.creditedAt, event.at, now].some((at) => inside(plan, at))) return false
    return [event.from, event.to].every(
      (id) => m.identities.some((i) => i.playerId === id) && live(m, m.state.bodies[id], id, now),
    )
  }
  private gap(run: Run, now: number) {
    return run.dream || run.instinct ? dreamGap(now, this.ledger.last) : interrupted(this.ledger, now)
  }
  private authorized(run: Run, kind: Work, until: number, now: number) {
    return (
      this.run === run &&
      run.granted &&
      !run.abort.signal.aborted &&
      !this.m.preview &&
      (!run.instinct || this.m.state.chainId === CHAIN) &&
      (!run.reach || this.permitted(run, now)) &&
      now < until &&
      (!(this.rhythm || run.dream || run.instinct) || !this.gap(run, now)) &&
      now < limitsAt(this.rhythm, now, run.until)[kind]
    )
  }
  private lost(run: Run, now: number) {
    if ((!this.rhythm && !run.dream && !run.instinct) || !run.granted || !this.gap(run, now)) return false
    this.finish(run, 'I lost time. Check my work before restarting.', true)
    return true
  }
  private observe(run: Run, now: number, pledges: readonly Pledge[]) {
    const plan = this.rhythm
    if (!plan && !run.dream && !run.instinct) return
    this.ledger.last = now
    const quiet = !!plan && inside(plan, now)
    if (plan && run.quiet !== quiet) {
      this.stamp(
        'opened',
        this.summary(run),
        quiet
          ? 'Quiet hours began. Only the chosen duties can take a turn.'
          : run.dream
            ? 'Quiet hours ended. I keep my sleeping limits.'
            : run.instinct
              ? 'Quiet hours ended. I keep my chosen limits.'
              : 'I am fully awake. The ordinary limits apply.',
        now,
      )
      run.quiet = quiet
    }
    const rows =
      !run.dream && quiet && !this.ledger.wake
        ? run.seats.map((s) => reading(this.m, s, this.terms(run), pledges, now, this.available(run)))
        : []
    const alarm = plan && interrupt(plan, rows, now)
    if (alarm) {
      this.ledger.wake = alarm
      this.stamp(
        'wake',
        this.summary(run),
        alarm.reason + ' Full hearing returned. Work limits stayed in place.',
        now,
      )
      this.m.notify(alarm.reason)
    }
    for (const s of run.seats) {
      const key = s.lease?.tag || (s.build && 'frame/' + s.build.f.unit.id) || (s.care && 'care/' + s.id)
      const task = this.m.tasks[s.id]
      if (!key || !task || run.seen.has(key)) continue
      const delegate = s.lease?.kind === 'patrol' ? this.m.campaign.fleets[s.id] : this.m.duties.plans[s.id]
      if (s.lease && delegate?.tag !== s.lease.tag) continue
      run.seen.add(key)
      this.stamp('observed', this.hand(s) + ' received a turn.', task.name + ' observed. Outcome pending.', now)
    }
  }
  private heldBack(run: Run, n: number, kind: string, now: number) {
    if (!this.rhythm || !n || run.seen.has(kind)) return
    run.seen.add(kind)
    this.stamp(
      'held',
      this.summary(run),
      'Quiet hours deferred ' + n + ' possible ' + kind + ' starts at this reading.',
      now,
    )
  }
  // Page transitions and suspended timers revoke only this watch's tagged work.
  // The original decision never replays itself on waking.
  pageHidden = () => {
    if (this.run && (this.rhythm || this.run.dream || this.run.instinct))
      this.finish(this.run, 'I left this page. Start a fresh watch.', true)
  }
  private revoke(s: Seat) {
    s.care?.abort.abort()
    delete s.care
    s.build?.abort.abort()
    delete s.build
    const l = s.lease
    if (!l) return
    delete s.lease
    if (l.kind === 'patrol') this.m.campaign.stopTagged(s.id, l.tag)
    else this.m.duties.stopTagged(s.id, l.tag)
  }
  constructor(
    private m: Source,
    private render: () => void,
    private finishFrame?: FinishFrame,
    private care?: Care,
  ) {
    this.owner = m.preview ? '' : m.identities[0]?.playerId || ''
    this.ledger = restoreShift(this.owner, Date.now())
  }
  view(m = this.m) {
    const current = this.run?.seats ?? seats(m)
    const now = Date.now()
    const pledges = readPledges()
    const options = this.terms()
    const available = this.available()
    const starting = !!(this.run?.dream || this.run?.instinct)
    const rows = current.map((s) => {
      const row = reading(m, s, options, pledges, now, available)
      return starting ? beforeTurn(row, now) : row
    })
    const relays =
      this.run?.granted && !m.preview && this.owner === m.identities[0]?.playerId
        ? (this.run.relay?.events ?? noRelays)
        : noRelays
    return {
      active: !!this.run,
      current: () => ({
        generation: this.generation,
        active: !!this.run,
        granted: !!this.run?.granted,
        gentle: this.run?.production?.signal,
      }),
      dreaming: !!(this.run?.dream && this.run.granted),
      instinct: this.run?.instinct,
      gentle: this.run?.production?.signal,
      relays,
      relayAudible: this.relayAudible,
      deferred: this.deferred,
      shift: {
        plan: this.rhythm,
        records: this.ledger.records,
        active: !!(this.run?.granted && this.rhythm && inside(this.rhythm, now) && !this.ledger.wake),
        wake: this.run?.granted && this.rhythm ? this.ledger.wake : undefined,
        setPlan: this.setPlan,
        revoke: this.revokeShift,
      },
      until: this.run?.until,
      options,
      note: this.note,
      rows,
      configure: this.configure,
      start: this.start,
      startInstinct: this.startInstinct,
      startProduction: this.startProduction,
      outstanding: (s: Pick<Seat, 'id' | 'address'>) => outstanding(this.m, s),
      startDream: this.startDream,
      stopDream: this.stopDream,
      stop: this.stop,
      release: this.release,
    }
  }
  private configure = (patch: Partial<Limits>) => {
    if (this.run?.dream || this.run?.instinct) return
    const next = { ...this.options, ...patch }
    if (!inBounds(next) || (this.run && Object.keys(patch).some((key) => key !== 'workers'))) return
    // Lowering the ceiling lets ongoing jobs finish. Discarding one can
    // cost a whole production turn. All other terms stay bound at launch.
    this.options = next
    this.render()
  }
  sync(m: Source, finishFrame = this.finishFrame, care = this.care) {
    this.finishFrame = finishFrame
    this.care = care
    this.m = m
    const run = this.run
    const owner = m.preview ? '' : m.identities[0]?.playerId || ''
    if (owner !== this.owner) {
      if (run) this.stop()
      this.owner = owner
      this.deferred = []
      this.rhythm = undefined
      this.ledger = restoreShift(owner, Date.now())
      this.render()
      return
    }
    const now = Date.now()
    if (!run || this.lost(run, now)) return
    if (now >= run.until || m.preview || !m.identities.length || (run.instinct && m.state.chainId !== CHAIN))
      return this.stop()
    if (!this.permitted(run, now))
      return this.finish(run, run.dream ? 'My dream changed. I let go.' : 'I lost my place on gentle watch.')
    for (const s of run.seats) {
      if (s.hold) continue
      const p = m.state.bodies[s.id]
      const turn = s.lease
      if (
        (run.dream || run.instinct) &&
        turn &&
        turn.kind !== 'patrol' &&
        m.duties.plans[s.id]?.enabled &&
        (!p || !live(m, p, s.id, now) || !dreamRigSafe(m, s, p, turn.kind, this.terms(run).reserve, now))
      ) {
        this.revoke(s)
        s.hold = 'Conditions changed during production. Check this hand.'
        this.stamp('held', this.hand(s) + ' · ' + turn.kind, s.hold, now)
        this.render()
        continue
      }
      if (
        (s.build || s.care) &&
        (!p ||
          !live(m, p, s.id, now) ||
          !p.powerVerified ||
          (s.care?.step.kind !== 'rest' &&
            p.capacity - p.load < this.terms(run).reserve + reserveFor(readPledges(), s.id)) ||
          p.visitor ||
          p.fleetLocation !== s.world ||
          p.fleetStatus !== 'onStation' ||
          m.campaign.fleets[s.id]?.enabled ||
          m.duties.plans[s.id]?.enabled ||
          (s.care && (m.campaign.fleets[s.id]?.phase === 'scouting' || !!dutyFor(readPledges(), s.id, now))))
      ) {
        this.revoke(s)
        s.hold = 'Conditions changed during assembly.'
        this.render()
      }
      if (!m.identities.some((i) => i.playerId === s.id && i.address === s.address) || (p && mismatch(s, p))) {
        this.revoke(s)
        s.hold = 'My link, world or machines changed.'
        this.render()
      }
      if (this.traceDuty(run, s, now)) this.render()
    }
  }
  private start = (patch: Partial<Limits> = {}) => {
    this.launch({ ...this.options, ...patch })
  }
  private startDream = (minutes: number, offer?: DreamReach, capUntil?: number, order?: readonly string[]) =>
    new Promise<boolean>((accept) => {
      const { workers, reserve } = this.options
      const options = { minutes, reserve, workers: Math.min(2, workers), patrols: 0 }
      if (offer === undefined)
        return this.launch(options, accept, undefined, undefined, undefined, capUntil, order)
      if (
        order !== undefined ||
        capUntil !== undefined ||
        !offer ||
        !Array.isArray(offer.recorded) ||
        !safeInt(offer.linked, normalSeats + 1, Number.MAX_SAFE_INTEGER) ||
        !safeInt(offer.recorded.length, normalSeats + 1, dreamLimit) ||
        offer.recorded.length !== Math.min(offer.linked, dreamLimit) ||
        !offer.recorded.slice(normalSeats).includes(offer.first) ||
        offer.workers !== options.workers ||
        offer.reserve !== reserve ||
        !Number.isSafeInteger(offer.until) ||
        typeof offer.present !== 'function' ||
        typeof offer.checkpoint !== 'function'
      )
        return accept(false)
      const bound = Object.freeze({ ...offer, recorded: Object.freeze([...offer.recorded]) })
      this.launch(options, accept, undefined, undefined, bound)
    })
  private startInstinct = (plan: InstinctPlan) =>
    new Promise<boolean>((accept) => {
      const fixed = snapshot(plan)
      if (!fixed || ((fixed.rest || fixed.frames) && !this.care) || (fixed.frames && !this.finishFrame))
        return accept(false)
      this.launch(fixed, accept, fixed)
    })
  private startProduction = (plan: InstinctPlan, only: ProductionWatch) =>
    new Promise<boolean>((accept) => {
      const { minutes, workers, reserve } = plan
      const fixed = snapshot({ minutes, workers, reserve, first: 'refine', frames: 0, rest: false, patrols: 0 })
      if (!fixed || workers > 2 || minutes > 90 || !only.hands.length || !Number.isSafeInteger(only.until))
        return accept(false)
      this.launch(fixed, accept, fixed, only)
    })
  private permitted(run: Run, now: number, source: Pick<Source, 'identities' | 'state' | 'preview'> = this.m) {
    const joining = run.pendingRoster
    if (
      joining &&
      (source.identities.length !== joining.length ||
        joining.some(
          (h, i) => h.playerId !== source.identities[i]?.playerId || h.address !== source.identities[i].address,
        ))
    )
      return false
    const reach = run.reach
    if (reach) {
      const { identities, state, preview } = source
      try {
        return (
          !preview &&
          state.chainId === CHAIN &&
          now < run.until &&
          identities.length === reach.linked &&
          run.seats.length === reach.recorded.length &&
          run.seats.every(
            (s, i) =>
              s.id === reach.recorded[i] &&
              s.id === identities[i]?.playerId &&
              s.address === identities[i].address,
          ) &&
          reach.present() === true
        )
      } catch {
        return false
      }
    }
    const only = run.production
    if (!only) return true
    try {
      return !only.signal.aborted && now < run.until && only.permits(this.m, now, !run.granted)
    } catch {
      return false
    }
  }
  private launch(
    options: Limits,
    accept?: (granted: boolean) => void,
    instinct?: InstinctPlan,
    production?: ProductionWatch,
    reach?: DreamReach,
    capUntil?: number,
    order?: readonly string[],
  ) {
    if (this.run) return accept?.(false)
    if (
      !inBounds(options, !!accept && !instinct) ||
      !this.m.identities.length ||
      this.m.preview ||
      !navigator.locks?.request
    ) {
      this.m.notify('I need a live body and bounded orders.')
      return accept?.(false)
    }
    const now = Date.now()
    const run: Run = {
      dream: accept && !instinct ? Object.freeze(options) : undefined,
      reach,
      instinct,
      production,
      relay: instinct ? { openings: [], claimed: new WeakMap(), events: noRelays } : undefined,
      laid: 0,
      seats: seats(this.m, instinct ? instinctLimit : reach ? dreamLimit : normalSeats),
      until: now + options.minutes * 60000,
      abort: new AbortController(),
      granted: false,
      seen: new Set(),
    }
    const ready = instinct ? canInstinct : (m: Source, at: number) => canDream(m, at, !!reach)
    if (accept && !ready(this.m, now)) return accept(false)
    if (order !== undefined) {
      const count = Math.min(this.m.identities.length, normalSeats)
      if (
        !run.dream ||
        reach ||
        count < 2 ||
        !Array.isArray(order) ||
        order.length !== count ||
        !distinctDreamLinks(this.m)
      )
        return accept?.(false)
      // A full permutation of these distinct seats leaves no room for
      // duplicates, gaps or a later hand. Never sort the seats themselves.
      const fixed = Object.freeze(Array.from({ length: count }, (_, i) => order[i]))
      if (run.seats.some((s) => !fixed.includes(s.id))) return accept?.(false)
      run.dreamOrder = fixed
      run.pendingRoster = this.m.identities.map(({ playerId, address }) => ({ playerId, address }))
    }
    // Time spent checking the Mac's idle-sleep hold is part of this watch.
    // The wider rotation already binds its deadline in the recorded offer.
    if (capUntil !== undefined) {
      if (
        !run.dream ||
        !Number.isSafeInteger(capUntil) ||
        capUntil > run.until ||
        capUntil - now <= 30000 ||
        dreamGap(now, capUntil - options.minutes * 60000)
      )
        return accept?.(false)
      run.until = capUntil
    }
    if (reach) {
      run.until = reach.until
      if (
        dreamGap(now, reach.until - options.minutes * 60000) ||
        run.until - now <= 30000 ||
        !this.permitted(run, now)
      )
        return accept?.(false)
      const at = run.seats.findIndex((s) => s.id === reach.first)
      if (at < normalSeats) return accept?.(false)
      // Stable sorts keep this order only on exact ties. Never reorder
      // seats in the recorded roster or outrank a more urgent draw.
      run.rotation = [...run.seats.slice(at), ...run.seats.slice(0, at)]
    }
    if (production) {
      run.until = Math.min(run.until, production.until)
      if (run.until - now <= 30000 || !this.permitted(run, now)) return accept?.(false)
      const members = new Map(production.hands.map((h) => [h.id, h]))
      run.seats = run.seats.filter((s) => members.has(s.id))
      if (run.seats.length !== production.hands.length) return accept?.(false)
      for (const s of run.seats) {
        const h = members.get(s.id)!
        if (
          !s.bound ||
          s.address !== h.address ||
          s.world !== h.world ||
          s.fleet !== h.fleet ||
          !(h.mine || h.refine) ||
          rigs.some((k) => h[k] && s[k] !== h[k])
        )
          return accept?.(false)
        s.mine = h.mine
        s.refine = h.refine
        s.frames = []
      }
      production.signal.addEventListener('abort', () => this.finish(run, 'I let the gentle watch go.'), {
        once: true,
        signal: run.abort.signal,
      })
    }
    this.run = run
    this.generation++
    if (!run.dream && !run.instinct) this.options = options
    this.note = 'Gathering the chorus.'
    run.timer = setTimeout(() => this.finish(run, 'The watch ended.'), run.until - now)
    // stop() must resolve even when the browser has not delivered the lock.
    if (accept) run.abort.signal.addEventListener('abort', () => accept(false), { once: true })
    this.render()
    const failed = () => this.finish(run, 'I could not hold the chorus.')
    try {
      void navigator.locks
        .request('echo.chorus', { ifAvailable: true }, async (lock) => {
          if (this.run !== run) return
          if (!lock) return this.finish(run, 'Another view conducts the chorus.')
          const grantedAt = Date.now()
          if (
            accept &&
            (dreamGap(grantedAt, now) ||
              grantedAt >= run.until ||
              !ready(this.m, grantedAt) ||
              !this.permitted(run, grantedAt))
          )
            return this.finish(run, 'My hands changed while I was listening.')
          if (reach) {
            const started = reach.until - options.minutes * 60000
            if (dreamGap(grantedAt, started) || run.until - grantedAt <= 30000 || reach.checkpoint() !== true)
              return this.finish(run, 'I could not start the wider recording.')
            const savedAt = Date.now()
            if (
              this.run !== run ||
              dreamGap(savedAt, started) ||
              run.until - savedAt <= 30000 ||
              !this.permitted(run, savedAt)
            )
              return this.finish(run, 'My hands changed while I was listening.')
          }
          delete run.pendingRoster
          run.granted = true
          if (this.rhythm || run.dream || run.instinct) {
            this.ledger = { records: [], last: grantedAt }
            const hands = run.seats.length + (run.seats.length === 1 ? ' hand' : ' hands')
            const span = options.minutes + (options.minutes === 1 ? ' minute' : ' minutes')
            this.stamp(
              'opened',
              run.production
                ? 'I took the gentle watch.'
                : run.instinct
                  ? 'I took my instincts on watch.'
                  : 'I accepted a bounded watch.',
              run.production
                ? hands + ' · Production only until ' + new Date(run.until).toLocaleTimeString() + '.'
                : hands + ' · ' + span + ' at most.',
            )
          }
          this.note =
            'Running until ' +
            new Date(run.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) +
            '.'
          const done = new Promise<void>((resolve) =>
            run.abort.signal.addEventListener('abort', () => resolve(), { once: true }),
          )
          this.tick()
          accept?.(this.run === run)
          await done
        })
        .catch(failed)
    } catch {
      failed()
    }
  }
  private stop = () => {
    if (this.run) this.finish(this.run, 'Chorus stopped.')
  }
  private stopDream = () => {
    if (this.run?.dream) this.finish(this.run, 'I woke up.')
  }
  private finish(run: Run, reason: string, gap = false) {
    if (this.run !== run) return
    if (run.instinct && run.granted)
      this.deferred = Object.freeze(
        run.seats.filter((s) => !s.worked && !s.patrolled && !s.framesStarted && !s.cared).map((s) => s.id),
      )
    if ((this.rhythm || run.dream || run.instinct) && run.granted) {
      gap = gap || this.gap(run, Date.now())
      const before = this.summary(run)
      const since = this.ledger.last
      delete this.ledger.last
      this.stamp(
        gap ? 'gap' : 'closed',
        before,
        reason +
          ' Unsent work withdrawn.' +
          (gap && since ? ' Last pulse ' + new Date(since).toLocaleTimeString() + '.' : '') +
          ' Earlier outcomes may still be unknown.',
      )
    }
    this.run = undefined
    clearTimeout(run.timer)
    run.abort.abort()
    for (const s of run.seats) this.revoke(s)
    // A finished duty can retain its revoked permit while its result is
    // reviewed. Release the recorder callbacks and opening samples now.
    delete run.reach
    delete run.rotation
    delete run.pendingRoster
    delete run.dreamOrder
    this.note = reason + ' Unsent work withdrawn. Check any fleet away.'
    this.render()
  }
  private release = (id: string) => {
    const s = this.run?.seats.find((s) => s.id === id)
    if (!s || s.hold) return
    this.stamp(
      'held',
      this.hand(s) + ' · ' + (s.lease?.kind || (s.build ? 'assembly' : 'waiting')),
      'Released by hand. Unsent work withdrawn.',
    )
    this.revoke(s)
    s.hold = 'Released from this chorus.'
    this.render()
  }
  close() {
    this.stop()
  }

  private discovering = 0
  private inspectFrames(run: Run, now: number) {
    if (!this.finishFrame || run.production) return
    const priority = (s: Seat) => {
      const p = this.m.state.bodies[s.id]
      return Number(p && needsRefinery(p, s)) || 0
    }
    for (const s of [...(run.rotation ?? run.seats)].sort((a, b) => priority(b) - priority(a))) {
      if (s.hold) continue
      const p = this.m.state.bodies[s.id]
      if (!p || !live(this.m, p, s.id, now)) continue
      for (const f of orderedFrames(p, s)) {
        if (this.discovering >= 2) return
        if (f.checking || f.hold || f.ready || f.attempted || f.next > now || !currentFrame(p, f)) continue
        if (this.m.assembly.frames.some((x) => x.id === f.unit.id)) continue
        f.checking = true
        this.discovering++
        void discover(p, f)
          .catch(() => {
            f.next = Date.now() + 45000
            if (++f.errors >= 3) f.hold = 'opening unavailable'
          })
          .finally(() => {
            this.discovering--
            f.checking = false
            if (this.run === run) this.render()
          })
      }
    }
  }
  private eligibleFrame(s: Seat, p: Player, pledges: readonly Pledge[]) {
    if (!this.finishFrame || this.run?.production) return
    const rights = this.m.identities.find((x) => x.playerId === s.id && x.address === s.address)?.permissions
    if (!rights) return
    const buffer = this.terms().reserve + reserveFor(pledges, s.id)
    return orderedFrames(p, s).find((f) => canFinish(p, f, rights, buffer))
  }
  private beginFrame(run: Run, s: Seat, f: FrameCheck, p: Player) {
    if (
      this.run !== run ||
      s.lease ||
      s.build ||
      s.care ||
      s.hold ||
      !this.finishFrame ||
      run.until <= Date.now()
    )
      return
    const abort = new AbortController()
    s.build = { f, abort }
    s.framesStarted++
    const current = () => this.run === run && s.build?.abort === abort && !abort.signal.aborted
    void (async () => {
      try {
        const actor = await verifyFrame(p, f)
        if (!current() || this.lost(run, Date.now()) || (run.reach && !this.permitted(run, Date.now()))) return
        const m = this.m,
          now = Date.now(),
          latest = m.state.bodies[s.id],
          pledges = readPledges()
        if (!actor) {
          f.hold = 'frame changed'
          m.refresh(s.id)
          return
        }
        if (
          now >= run.until ||
          limitsAt(this.rhythm, now, run.until).assembly <= now ||
          !latest ||
          !live(m, latest, s.id, now) ||
          mismatch(s, latest) ||
          outstanding(m, s) ||
          m.tasks[s.id] ||
          m.duties.plans[s.id]?.enabled ||
          m.campaign.fleets[s.id]?.enabled ||
          m.assembly.frames.some((x) => x.owner.id === s.id) ||
          m.preview ||
          this.eligibleFrame(s, actor, pledges) !== f ||
          this.eligibleFrame(s, latest, pledges) !== f
        )
          return
        f.attempted = true
        if (s.build && this.answer(run, s, s.build, 'assembly', now)) this.render()
        this.stamp(
          'taken',
          this.hand(s) + ' · ' + f.unit.name + ' was ready.',
          'I requested completion. Outcome pending.',
        )
        const until = limitsAt(this.rhythm, now, run.until).assembly
        const stillAuthorized = () => {
          const at = Date.now(),
            m = this.m,
            latest = m.state.bodies[s.id]
          const owner = m.identities.find((i) => i.playerId === s.id && i.address === s.address)
          return (
            current() &&
            this.authorized(run, 'assembly', until, at) &&
            !!owner &&
            !!latest &&
            live(m, latest, s.id, at) &&
            !mismatch(s, latest) &&
            !s.hold &&
            !m.duties.plans[s.id]?.enabled &&
            !m.campaign.fleets[s.id]?.enabled &&
            !f.hold &&
            !!f.ready &&
            latest.height >= f.ready &&
            controlsFrame(
              latest,
              f,
              owner.permissions,
              this.terms(run).reserve + reserveFor(readPledges(), s.id, at),
            )
          )
        }
        const result = await this.finishFrame!(s.id, f.unit.id, abort.signal, stillAuthorized)
        if (!current()) return
        if (result.status !== 'confirmed' || !result.height || !(await built(p, f, result.height))) {
          if (current()) s.hold = 'I cannot verify the frame. Review before resuming.'
          return
        }
        if (!current()) return
        s.completedFrame = { id: f.unit.id, at: Date.now() }
        const key = rigs.find((key) => s[key] === f.unit.id)
        if (run.instinct?.firstTurn === s.id && key) s.charging = { key, until: Date.now() + 12_000 }
        this.stamp('credit', this.hand(s) + ' · ' + f.unit.name, 'I verified the finished frame.')
        m.refresh(s.id)
        f.hold = 'finished · refreshing'
      } catch {
        if (current()) {
          if (f.attempted) s.hold = 'I lost the assembly report. Review this body.'
          else f.hold = 'frame reading lost'
        }
      } finally {
        if (current()) {
          delete s.build
          this.render()
        }
      }
    })()
  }

  private beginCare(run: Run, s: Seat, step: CareStep, until: number) {
    const plan = run.instinct
    if (
      this.run !== run ||
      !plan ||
      !this.care ||
      s.cared ||
      s.care ||
      s.lease ||
      s.build ||
      s.hold ||
      (step.kind === 'frame' && run.laid >= plan.frames)
    )
      return
    if (step.kind === 'frame') run.laid++
    const abort = new AbortController()
    s.care = { step: Object.freeze(step), abort }
    const current = () => this.run === run && s.care?.abort === abort && !abort.signal.aborted
    const hold = (reason: string) => {
      if (!current()) return
      s.hold = reason
      this.stamp('held', this.hand(s) + ' · ' + careName(step), reason)
    }
    const act = async () => {
      const actor = await inspectCare(s.id, step)
      const now = Date.now()
      if (!current() || this.lost(run, now)) return
      const m = this.m,
        latest = m.state.bodies[s.id]
      const owner = m.identities.find((i) => i.playerId === s.id && i.address === s.address)
      const edge = limitsAt(this.rhythm, now, run.until)
      const pledges = readPledges()
      const row = reading(m, { ...s, care: undefined }, plan, pledges, now, plan)
      if (
        until - now <= 30_000 ||
        (step.kind === 'frame' ? edge.assembly : edge.production) - now <= 30_000 ||
        !latest ||
        !owner ||
        !actor ||
        !actor.observedAt ||
        now < actor.observedAt ||
        now - actor.observedAt > 12_000 ||
        Math.abs(latest.height - actor.height) > 3 ||
        mismatch(s, actor) ||
        !sameCare(step, row.care) ||
        !sameCare(step, propose(actor, owner.permissions, plan, row.buffer!, now))
      ) {
        m.refresh(s.id)
        return hold('My readings changed. I withdrew this turn.')
      }
      // Consume the attempt before handing off. A lost receipt cannot make
      // another frame or a second cancellation eligible in this watch.
      s.cared = true
      if (s.care && this.answer(run, s, s.care, step.kind, now)) this.render()
      this.stamp('taken', this.hand(s) + ' · ' + careName(step), 'I requested one change. Outcome pending.')
      const stillAuthorized = () => {
        const at = Date.now(),
          m = this.m,
          latest = m.state.bodies[s.id]
        const owner = m.identities.find((i) => i.playerId === s.id && i.address === s.address)
        const pledges = readPledges()
        return (
          current() &&
          this.authorized(run, step.kind === 'frame' ? 'assembly' : 'production', until, at) &&
          !!owner &&
          !!latest &&
          live(m, latest, s.id, at) &&
          !mismatch(s, latest) &&
          !s.hold &&
          !m.duties.plans[s.id]?.enabled &&
          !m.campaign.fleets[s.id]?.enabled &&
          m.campaign.fleets[s.id]?.phase !== 'scouting' &&
          !dutyFor(pledges, s.id, at) &&
          sameCare(
            step,
            propose(latest, owner.permissions, plan, plan.reserve + reserveFor(pledges, s.id, at), at),
          )
        )
      }
      const receipt = await this.care!(s.id, step, abort.signal, stillAuthorized)
      if (!current()) return
      const result =
        receipt.status === 'confirmed' && receipt.height && (await confirmCare(actor, step, receipt.height))
      if (!current()) return
      if (!result) return hold('I cannot verify this change. Check my rig.')
      if (result === 'rest') {
        s.hold = 'I restored my reserve. This hand will rest.'
        this.stamp('credit', this.hand(s) + ' · ' + careName(step), s.hold)
      } else {
        s.newFrame = { f: result, at: Date.now(), key: step.key }
        this.stamp(
          'credit',
          this.hand(s) + ' · ' + careName(step),
          'I found the new frame. Assembly is still ahead.',
        )
      }
      m.refresh(s.id)
    }
    void (async () => {
      try {
        await navigator.locks.request('echo.duty.' + s.id, { ifAvailable: true }, async (duty) => {
          if (!current()) return
          if (!duty) return hold('Another view tends this hand.')
          await navigator.locks.request('echo.fleet.' + s.fleet, { ifAvailable: true }, async (fleet) => {
            if (!current()) return
            if (!fleet) return hold('Another view moves this fleet.')
            await act()
          })
        })
      } catch {
        hold(s.cared ? 'I lost the outcome. Check my rig.' : 'I lost this reading before acting.')
      } finally {
        if (step.kind === 'frame' && !s.cared) run.laid--
        if (current()) {
          delete s.care
          this.render()
        }
      }
    })()
  }

  private settle(s: Seat, now: number, pledges: readonly Pledge[], assemblyVacant: boolean) {
    const l = s.lease
    if (!l) return
    const id = s.id,
      p = this.m.state.bodies[id]
    const d = this.m.duties.plans[id],
      f = this.m.campaign.fleets[id]
    const delegate = l.kind === 'patrol' ? f : d
    if (delegate?.tag !== l.tag) {
      // A render must carry the new delegate before we consider its result.
      if (now - l.at < 5000) return
      this.revoke(s)
      s.hold = 'A separate order took this place.'
      return
    }
    const run = this.run
    if (run?.relay) this.traceDuty(run, s, now)
    if (!delegate.enabled) {
      delete s.lease
      if (
        l.kind !== 'patrol' &&
        l.deadline &&
        d.phase === 'complete' &&
        (d.credits > 0 || (p?.deadline === l.deadline && live(this.m, p, id, now) && p[l.kind].solvedToday))
      ) {
        s.verified = { kind: l.kind, deadline: l.deadline, at: now }
        // A matching solved flag also stops scheduling this rig, but only
        // an independently credited turn can be the source of a handoff.
        if (run?.relay && d.credits > 0 && d.mode === l.kind) {
          const queue = run.relay.openings
          queue.push({ from: s.id, creditedAt: now, credit: l.kind })
          if (queue.length > this.terms(run).workers) queue.shift()
        }
        this.stamp('credit', this.hand(s) + ' · ' + l.kind, 'I observed a credited step.', now)
        return
      }
      s.hold = delegate.reason || 'No verified result. Review this body.'
      this.stamp('held', this.hand(s) + ' · ' + l.kind, s.hold, now)
      return
    }
    if (this.m.tasks[id]) return
    if (l.kind === 'patrol') {
      // Hand off only while truly at home. A reservation or approaching fleet
      // keeps its place until the patrol reports a terminal outcome.
      if (
        f.phase === 'holding' &&
        !f.reserved &&
        !f.target &&
        p?.fleetLocation === s.world &&
        p.fleetStatus === 'onStation' &&
        (now - l.at >= 100000 ||
          (p.ore > 0 &&
            !p.refine.solvedToday &&
            p.refine.required > 0 &&
            !s.tried.has(mark('refine', p.deadline || 0)) &&
            !condition(p, 'refine', this.terms().reserve + reserveFor(pledges, s.id), now)) ||
          (p.deadline && p.deadline !== l.deadline) ||
          (assemblyVacant && this.eligibleFrame(s, p, pledges)))
      ) {
        this.revoke(s)
        s.nextPatrol = now + 75000
        return true
      }
    } else if (d.phase === 'waiting' && now - l.at >= 90000) {
      this.revoke(s)
      s.hold = 'A rig could not proceed. ' + d.reason
    }
  }
  private commission(run: Run, s: Seat, kind: Assignment, now: number, until: number) {
    if (
      this.run !== run ||
      run.abort.signal.aborted ||
      s.hold ||
      s.lease ||
      s.care ||
      s.build ||
      now >= run.until
    )
      return
    const plan = run.instinct,
      role = plan?.roles?.[s.id]
    if (run.production && (kind === 'patrol' || !s[kind] || !this.permitted(run, Date.now()))) return
    if (kind === 'patrol' && (run.dream || role === 'guard' || role === 'explore' || plan?.firstTurn === s.id))
      return
    const p = this.m.state.bodies[s.id]
    if (!p?.deadline || mismatch(s, p) || outstanding(this.m, s)) return
    const tag = 'chorus.' + now + '.' + ++this.serial
    const { reserve } = this.terms(run)
    s.lease = { tag, kind, at: now, deadline: p.deadline }
    this.stamp(
      'taken',
      this.hand(s) + ' was ready for ' + kind + '.',
      'I offered one ' + kind + ' turn. Awaiting evidence.',
      now,
    )
    if (kind === 'patrol') {
      s.patrolled++
      const permits = () => s.lease?.tag === tag && !s.hold && this.authorized(run, 'patrol', until, Date.now())
      this.m.campaign.start(
        s.id,
        plan
          ? { tag, until, reserve, risk: plan.risk, minOre: plan.minOre, permits }
          : { tag, until, reserve, permits },
      )
    } else {
      s.worked++
      s.tried.add(mark(kind, p.deadline))
      const grants = (at: number) =>
        s.lease?.tag === tag &&
        !s.hold &&
        this.authorized(run, 'production', until, at) &&
        (!run.production || this.permitted(run, at))
      const scope: DutyScope = { tag, until, permits: () => grants(Date.now()) }
      if (run.production) scope.admitted = run.production.admitted
      if (run.dream || plan) {
        scope.workers = this.terms(run).workers
        scope.recoverReads = true
        // The duty engine calls this again after its independent world read.
        // A stale response must never outlive the turn that commissioned it.
        const online = p[kind].online
        const booked = online ? p[kind].attempt : undefined
        scope.permits = (m, actor, booking, sending) => {
          const at = Date.now()
          return (
            grants(at) &&
            (!run.reach || this.permitted(run, at, m)) &&
            actor.deadline === s.lease?.deadline &&
            dreamRigSafe(m, s, actor, kind, reserve, at) &&
            m.state.chainId === CHAIN &&
            // Only the booked attempt or this turn's verified activation
            // can be worked. Allow the local view to lag that activation,
            // but never send another activation while it catches up.
            (actor[kind].online
              ? !!actor[kind].attempt && actor[kind].attempt === (booking ?? booked)
              : !online &&
                (!sending || booking === undefined) &&
                actor.capacity - actor.load >= reserve + reserveFor(readPledges(), s.id, at) + 500) &&
            !outstanding(this.m, s)
          )
        }
      }
      this.m.duties.start(s.id, { mode: kind, first: kind, reserve, windows: 1 }, scope)
    }
  }
  // Reserve a single place while a nearby opening is being read. This
  // estimate is for scheduling only. Actual work still needs live evidence.
  private waitingForFirst(run: Run, first: Candidate, pledges: readonly Pledge[], now: number, until: number) {
    const plan = run.instinct!
    const start = run.until - plan.minutes * 60_000
    // Even a one-minute watch leaves another hand time to start before
    // the last 30 seconds, when the queue stops admitting new work.
    const end = Math.min(start + 120_000, start + (until - start - 30_000) / 2)
    if (!this.finishFrame || now >= end) return false
    const { s } = first
    const owner = this.m.identities.find((i) => i.playerId === s.id && i.address === s.address)
    if (!owner) return false
    // Ignore only our own readback flag. A visitor, outside job, loss of
    // power or an unresolved order always frees this place immediately.
    const row =
      s.newFrame || s.completedFrame
        ? reading(this.m, { ...s, newFrame: undefined, completedFrame: undefined }, plan, pledges, now, plan)
        : first.row
    const p = row.p
    if (!p || row.buffer == null || !['ready', 'quiet'].includes(row.phase) || row.care?.kind === 'rest')
      return false
    // Use the same 1.6s cycle estimate as the foundry, never as proof.
    const nearby = (f: FrameCheck) =>
      f.ready ? (f.ready - p.height) * 1600 <= end - now : f.checking && !f.errors && now - start < 12_000
    if (s.newFrame)
      return now - s.newFrame.at < 15_000 && permission(owner, s.newFrame.key) && nearby(s.newFrame.f)
    if (s.completedFrame) {
      const f = s.frames.find((f) => f.unit.id === s.completedFrame!.id)
      return !!f && now - s.completedFrame.at < 15_000 && controlsFrame(p, f, owner.permissions, row.buffer)
    }
    // A just-finished machine needs two cycles of charge to start. Keep
    // a short grace period only if that same machine can still be booked.
    if (s.charging && now < s.charging.until && p.charge < 2) {
      const { key } = s.charging
      const unit = rig(p, key)
      return (
        !!unit?.built &&
        unit.hp > 0 &&
        !unit.online &&
        !p[key].solvedToday &&
        permission(owner, key) &&
        !!p.deadline &&
        p.deadline * 1000 > now + 30_000 &&
        p.capacity - p.load >= row.buffer + 500 &&
        (key === 'mine' ? p.planetOre : p.ore) > 0
      )
    }
    return s.frames.some(
      (f) => !f.attempted && !f.hold && nearby(f) && controlsFrame(p, f, owner.permissions, row.buffer!),
    )
  }
  // Sharing one worker pool prevents a new build from silently adding a
  // second wave of jobs. Choose one turn per hand, then spread simultaneous
  // draws over different power branches within the same urgency band.
  private conductInstinct(
    run: Run,
    candidates: Candidate[],
    workers: Set<string>,
    pledges: readonly Pledge[],
    edges: ReturnType<typeof limitsAt>,
    now: number,
  ) {
    const plan = run.instinct!
    const branch = (s: Seat) => this.m.state.bodies[s.id]?.substationId || s.id
    const busy = new Map<string, number>()
    const count = (s: Seat) => busy.set(branch(s), (busy.get(branch(s)) || 0) + 1)
    for (const s of run.seats) if (workers.has(s.id)) count(s)
    const preferred = new Set(plan.prefer)
    const first = candidates.find(({ s }) => s.id === plan.firstTurn && !s.worked)
    const tasks: { s: Seat; score: number; start: () => void }[] = []
    const production = edges.production - now > 30_000,
      assembly = edges.assembly - now > 30_000
    for (const { s, row } of candidates) {
      if (!row.p || (row.phase !== 'ready' && row.phase !== 'quiet')) continue
      const p = row.p,
        care = row.care,
        role = plan.roles?.[s.id]
      if (care) {
        const rest = care.kind === 'rest'
        if (!(rest ? production : assembly)) continue
        const score = rest ? 800 : (role === care.key ? 45 : 25) + Math.min(20, (row.margin || 0) / 50)
        tasks.push({
          s,
          score,
          start: () => this.beginCare(run, s, care, rest ? edges.production : edges.assembly),
        })
        continue
      }
      const f = assembly && this.eligibleFrame(s, p, pledges)
      const k = production && row.eligible
      if (f && (!k || row.score < 100)) {
        tasks.push({ s, score: 110 + framePriority(p, s, f) * 20, start: () => this.beginFrame(run, s, f, p) })
      } else if (k) {
        const ordinary = role === 'hunt' && plan.patrols && row.raid ? row.score / 2 : row.score
        const score = first && nearDeadline(p, now) ? Math.max(300, ordinary) : ordinary
        tasks.push({ s, score, start: () => this.commission(run, s, k, now, edges.production) })
      }
    }
    if (edges.production < run.until && !production)
      this.heldBack(
        run,
        candidates.filter(({ row }) => row.eligible || row.care?.kind === 'rest').length,
        'production',
        now,
      )
    if (edges.assembly < run.until && !assembly)
      this.heldBack(
        run,
        candidates.filter(({ row }) => row.assemblyReady || row.care?.kind === 'frame').length,
        'assembly',
        now,
      )
    const turns = (s: Seat) => s.worked + s.framesStarted + Number(!!s.cared)
    // Give a new hand a real chance to join older booked rigs. A named
    // turn never outranks a threatened streak, a shortfall or a deadline.
    // Hold at most one place for two minutes during assembly. Never start
    // new work to force readiness, or expand the accepted worker pool.
    const held =
      first &&
      !workers.has(first.s.id) &&
      assembly &&
      this.waitingForFirst(run, first, pledges, now, edges.assembly)
    const band = (job: (typeof tasks)[number]) =>
      first?.s === job.s && job.score < 300 ? 2.5 : Math.floor(job.score / 100)
    while (tasks.length && workers.size < plan.workers) {
      tasks.sort(
        (a, b) =>
          band(b) - band(a) ||
          turns(a.s) - turns(b.s) ||
          Number(preferred.has(b.s.id)) - Number(preferred.has(a.s.id)) ||
          (busy.get(branch(a.s)) || 0) - (busy.get(branch(b.s)) || 0) ||
          b.score - a.score,
      )
      const { s, start, score } = tasks.shift()!
      if (held && !workers.has(first.s.id) && workers.size === plan.workers - 1 && s !== first.s && score < 300)
        break
      start()
      if (s.lease || s.care || s.build) {
        workers.add(s.id)
        count(s)
        this.traceTurn(run, s, now)
      }
    }
  }
  tick = () => {
    const run = this.run
    if (!run || !run.granted) return
    const now = Date.now()
    if (this.lost(run, now)) return
    if (run.instinct && this.m.state.chainId !== CHAIN) return this.stop()
    if (now >= run.until) return this.finish(run, 'The watch ended.')
    if (!this.permitted(run, now))
      return this.finish(run, run.reach ? 'My dream changed. I let go.' : 'I lost my place on gentle watch.')
    const edges = limitsAt(this.rhythm, now, run.until)
    const m = this.m,
      pledges = readPledges(),
      options = this.terms(run),
      records = this.ledger.records
    this.observe(run, now, pledges)
    const refreshes: Seat[] = []
    const bounded = !!(run.dream || run.instinct)
    const occupied = (s: Seat) => !!(s.lease || s.build || s.care)
    let assemblyVacancies = 2 - run.seats.filter((s) => s.build).length
    const rotation = run.rotation ?? run.seats
    for (const s of rotation) {
      if (s.hold) continue
      if (this.settle(s, now, pledges, assemblyVacancies > 0)) assemblyVacancies--
      if (
        edges.quiet &&
        ((s.build && edges.assembly <= now) ||
          (s.care && (s.care.step.kind === 'rest' ? edges.production : edges.assembly) <= now) ||
          (s.lease && (s.lease.kind === 'patrol' ? edges.patrol : edges.production) <= now))
      ) {
        this.stamp(
          'held',
          this.hand(s) + ' had a turn as quiet began.',
          'I withdrew unsent work. Check any pending outcome before retrying.',
          now,
        )
        this.revoke(s)
        s.hold = 'Quiet hours interrupted this hand. Check its outcome.'
        continue
      }
      const p = m.state.bodies[s.id]
      if (s.hold) continue
      if (bounded && !live(m, p, s.id, now)) {
        // Missing and stale profiles share one retry limit. Never fall
        // through to the faster booking/credit path during an outage.
        if (now - s.lastRefresh >= 60_000) refreshes.push(s)
        continue
      }
      if (!p) continue
      if (!s.bound && p.planetId && live(m, p, s.id, now)) bind(s, p)
      if (s.verified) {
        // The delegate independently saw this credit. A slow local echo
        // must neither send it again nor strand the other rig all night.
        // Uncertain or absent receipt evidence never enters this branch.
        const { deadline, kind } = s.verified
        if (
          live(m, p, s.id, now) &&
          p.deadline &&
          (p.deadline > deadline || (p.deadline === deadline && p[kind].solvedToday))
        )
          delete s.verified
        else if (!bounded && now - s.verified.at > 45_000)
          s.hold = 'Credit did not reach my senses. Check this body.'
      }
      if (s.completedFrame) {
        if (p.structs.some((u) => u.id === s.completedFrame?.id && u.built)) delete s.completedFrame
        else if (now - s.completedFrame.at > 45000) s.hold = 'The finished frame is missing. Review this body.'
      }
      if (s.newFrame) {
        const { f, at, key } = s.newFrame
        if (live(m, p, s.id, now) && currentFrame(p, f) && rig(p, key)?.id === f.unit.id) {
          s[key] = f.unit.id
          s.frames.push(f)
          delete s.newFrame
        } else if (now - at > 45_000) s.hold = 'I lost the new frame. Review this hand.'
      }
      const old = !!p.observedAt && now - p.observedAt >= (occupied(s) ? 60_000 : bounded ? 90_000 : Infinity)
      const rollover = p.deadline && now >= p.deadline * 1000
      const mismatchedBooking = rigs.some((k) => {
        const unit = rig(p, k)
        return unit?.built && p[k].online !== unit.online
      })
      const checking = rollover || s.verified || s.completedFrame || s.newFrame || mismatchedBooking
      const retry = s.verified && now - s.verified.at > 45_000 ? 60_000 : checking || !bounded ? 15_000 : 30_000
      if ((old || checking) && now - s.lastRefresh >= retry) refreshes.push(s)
    }
    // Protect busy hands from aging out while hundreds of quiet readings
    // wait. Inside each group rotate by last request, even during outages.
    refreshes.sort(
      (a, b) => (bounded && Number(occupied(b)) - Number(occupied(a))) || a.lastRefresh - b.lastRefresh,
    )
    for (const s of refreshes.slice(0, 2)) {
      s.lastRefresh = now
      m.refresh(s.id)
    }
    this.inspectFrames(run, now)
    const orders = this.available(run)
    const candidates = rotation
      .filter((s) => !s.hold && !s.lease && !s.build && !s.care && s.bound)
      .map((s) => {
        const row = reading(m, s, options, pledges, now, orders)
        return { s, row: bounded ? beforeTurn(row, now) : row }
      })
    const workers = new Set(Object.keys(m.duties.plans).filter((id) => m.duties.plans[id].enabled))
    const assemblies = new Set(run.seats.filter((s) => s.build).map((s) => s.id))
    for (const [id, task] of Object.entries(m.tasks)) {
      if (['Extracting ore', 'Refining ore'].includes(task.name)) workers.add(id)
      if (/^(Assembling|Finishing) /.test(task.name)) assemblies.add(id)
    }
    if (run.dream || run.instinct) for (const id of assemblies) workers.add(id)
    for (const s of run.seats) if (s.care) workers.add(s.id)
    const patrols = new Set(Object.keys(m.campaign.fleets).filter((id) => m.campaign.fleets[id].enabled))
    for (const s of run.seats) if (s.lease) (s.lease.kind === 'patrol' ? patrols : workers).add(s.id)
    let nextRefinery: Seat | undefined
    if (run.instinct) this.conductInstinct(run, candidates, workers, pledges, edges, now)
    else {
      // Use available ore before other work. Rotate among equally urgent
      // positions before granting another slot to one that has already worked.
      const priority = (a: Candidate, b: Candidate) =>
        Math.floor(b.row.score / 100) - Math.floor(a.row.score / 100) ||
        a.s.worked - b.s.worked ||
        b.row.score - a.row.score
      const tasks = candidates.filter((x) => x.row.eligible).sort(priority)
      if (edges.production - now <= 30000 && edges.production < run.until)
        this.heldBack(run, tasks.length, 'production', now)
      // Keep the original queue for frame reservations, even when quiet
      // hours let assembly proceed while both production slots are closed.
      const order = run.dreamOrder
      const turns = order
        ? tasks.slice().sort((a, b) => priority(a, b) || order.indexOf(a.s.id) - order.indexOf(b.s.id))
        : tasks
      for (const { s, row } of turns) {
        if (workers.size >= options.workers || edges.production - now <= 30000) break
        this.commission(run, s, row.eligible!, now, edges.production)
        workers.add(s.id)
      }
      // Keep the next eligible refinery available for the first free turn.
      nextRefinery = tasks.find((x) => x.row.eligible === 'refine' && !x.s.lease)?.s
      let forming = run.dream ? workers.size : assemblies.size
      const ready = candidates
        .filter((x) => x.s !== nextRefinery && !x.s.lease && (x.row.phase === 'ready' || x.row.phase === 'quiet'))
        .sort(
          (a, b) =>
            Number(prepareRefinery(b.row.p!, b.s)) - Number(prepareRefinery(a.row.p!, a.s)) ||
            a.s.framesStarted - b.s.framesStarted,
        )
      if (edges.assembly - now <= 30000 && edges.assembly < run.until)
        this.heldBack(
          run,
          ready.filter((x) => x.row.p && this.eligibleFrame(x.s, x.row.p, pledges)).length,
          'assembly',
          now,
        )
      for (const { s, row } of ready) {
        if (forming >= (run.dream?.workers ?? 2) || edges.assembly - now <= 30000) break
        if (!row.p) continue
        const f = this.eligibleFrame(s, row.p, pledges)
        if (!f) continue
        this.beginFrame(run, s, f, row.p)
        forming++
      }
    }
    if (run.dream) {
      // Live readings still render immediately through the network hook.
      // An idle scheduler only needs to publish a periodic clock update.
      if (records !== this.ledger.records || !run.lastRender || now - run.lastRender >= 15000) {
        run.lastRender = now
        this.render()
      }
      return
    }
    // Prefer empty stores without eligible work. Then interleave power
    // branches and choose a well-supplied fleet with few past turns.
    const branches = new Map<string, number>()
    const branch = (s: Seat) => m.state.bodies[s.id]?.substationId || s.id
    function count(s: Seat) {
      branches.set(branch(s), (branches.get(branch(s)) || 0) + 1)
    }
    for (const s of run.seats) if (patrols.has(s.id)) count(s)
    const available = candidates.filter(
      (x) => x.s !== nextRefinery && x.row.raid && !workers.has(x.s.id) && !x.s.lease && !x.s.build && !x.s.care,
    )
    if (edges.patrol - now <= 180000 && edges.patrol < run.until)
      this.heldBack(run, available.length, 'patrol', now)
    const hunter = (s: Seat) => Number(run.instinct?.roles?.[s.id] === 'hunt')
    const preferred = new Set(run.instinct?.prefer)
    while (available.length && patrols.size < options.patrols && edges.patrol - now > 180000) {
      available.sort(
        (a, b) =>
          hunter(b.s) - hunter(a.s) ||
          Number(!!a.row.eligible) - Number(!!b.row.eligible) ||
          a.s.patrolled - b.s.patrolled ||
          Number(preferred.has(b.s.id)) - Number(preferred.has(a.s.id)) ||
          (branches.get(branch(a.s)) || 0) - (branches.get(branch(b.s)) || 0) ||
          (a.row.p?.ore || 0) - (b.row.p?.ore || 0) ||
          (b.row.margin || 0) - (a.row.margin || 0),
      )
      const { s } = available.shift()!
      this.commission(run, s, 'patrol', now, edges.patrol)
      count(s)
      patrols.add(s.id)
    }
    this.render()
  }
}
export function useConductor(mind: Source, finish?: FinishFrame, care?: Care) {
  const [, render] = useReducer((n: number) => n + 1, 0)
  const [c] = useState(() => new ConductorController(mind, render, finish, care))
  useLayoutEffect(() => c.sync(mind, finish, care))
  useLayoutEffect(() => {
    const interval = setInterval(c.tick, 2500)
    window.addEventListener('pagehide', c.pageHidden)
    window.addEventListener('pageshow', c.tick)
    document.addEventListener('freeze', c.pageHidden)
    document.addEventListener('resume', c.tick)
    return () => {
      clearInterval(interval)
      window.removeEventListener('pagehide', c.pageHidden)
      window.removeEventListener('pageshow', c.tick)
      document.removeEventListener('freeze', c.pageHidden)
      document.removeEventListener('resume', c.tick)
      c.close()
    }
  }, [c])
  return c.view(mind)
}
