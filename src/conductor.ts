import { useLayoutEffect, useReducer, useState } from 'react'
import { type Mind } from './model'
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
} from './shifts'
import type { Player } from './network'
import type { Identity } from './orders'
import {
  canFinish,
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
  hold?: string
  worked: number
  patrolled: number
  tried: Set<string>
  nextPatrol: number
  lastRefresh: number
  verified?: { kind: Rig; deadline: number; at: number }
  completedFrame?: { id: string; at: number }
}
type Run = {
  until: number
  dream?: Readonly<Limits>
  lastRender?: number
  seats: Seat[]
  abort: AbortController
  granted: boolean
  seen: Set<string>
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
  raid: boolean
  buffer?: number
  margin?: number
  owned: boolean
  score: number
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
function outstanding(m: Source, s: Seat) {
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
function seats(m: Source): Seat[] {
  return [...new Map(m.identities.map((i) => [i.playerId, i])).values()].slice(0, 33).map((i) => {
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
// An overnight session starts from rest, including when the Web Lock is
// granted later than the gesture. A sortie is also present in m.tasks.
export function canDream(m: Source, now = Date.now()) {
  return (
    !m.preview &&
    !!navigator.locks?.request &&
    !Object.keys(m.tasks).length &&
    !m.assembly.frames.length &&
    !m.duties.active &&
    !Object.values(m.duties.plans).some((d) => d.enabled) &&
    !Object.values(m.campaign.fleets).some((f) => f.enabled || f.phase === 'scouting') &&
    m.identities.slice(0, 33).some(({ playerId: id }) => {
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
function choice(p: Player, owner: Identity, s: Seat, reserve: number, now: number) {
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
    const rank =
      (unit?.online ? 100 : 0) +
      Math.round((20 * slot.progress) / Math.max(1, slot.required)) +
      (k === 'refine' ? 200 : 1)
    if (rank > score) {
      score = rank
      eligible = k
    }
  }
  return { eligible, score, reason: reasons.find((r) => !r.startsWith('Credited')) || 'Both steps credited.' }
}

export function reading(m: Source, s: Seat, options: Limits, pledges: readonly Pledge[], now: number): Chord {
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
    owned: !!(s.lease || s.build),
    score: 0,
    raid: false,
  }
  const held = (reason: string, phase: 'held' | 'external' | 'quiet' = 'held'): Chord => ({
    ...base,
    phase,
    reason,
  })
  if (!owner || m.preview) return held('Observation only.')
  if (s.hold) return held(s.hold)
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
  if (s.verified && s.verified.deadline === p.deadline && !p[s.verified.kind].solvedToday)
    return held('Reading back my credit.')
  if (s.completedFrame && !p.structs.some((u) => u.id === s.completedFrame?.id && u.built))
    return held('Reading back my finished frame.')
  if (margin < 0) return held('Below the protected reserve.')
  if (
    prepareRefinery(p, s) &&
    /^\d{1,20}$/.test(owner.permissions) &&
    (BigInt(owner.permissions) & (1n << 20n)) !== 0n
  )
    return held('Checking my refinery first. Stored ore is waiting.', 'quiet')
  if (needsRefinery(p, s) && rig(p, 'refine')?.built && p.charge < 2 && !p.refine.online && margin >= 500)
    return held('Saving two cycles of charge for refining.', 'quiet')
  const pick = choice(p, owner, s, buffer, now)
  const policy = m.campaign.policy(id)
  const raidReason = !options.patrols
    ? 'Patrols disabled.'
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
  private options: Limits = standard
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
    if ((!this.rhythm && !this.run?.dream) || !this.owner) return
    remember(this.ledger, { kind, before, after, at: now })
    storeShift(this.ledger, this.owner)
  }
  private summary(run: Run) {
    const active = run.seats.filter((s) => s.lease || s.build)
    return active.length
      ? active
          .map((s) => this.hand(s) + ' · ' + (s.lease?.kind || 'assembly'))
          .join(', ')
          .slice(0, 540)
      : 'No work assigned by this watch.'
  }
  private hand(s: Seat) {
    return this.m.state.bodies[s.id]?.planetName || 'Hand ' + (1 + (this.run?.seats.indexOf(s) ?? 0))
  }
  private gap(run: Run, now: number) {
    return run.dream ? dreamGap(now, this.ledger.last) : interrupted(this.ledger, now)
  }
  private lost(run: Run, now: number) {
    if ((!this.rhythm && !run.dream) || !run.granted || !this.gap(run, now)) return false
    this.finish(run, 'I lost time. Check my work before restarting.', true)
    return true
  }
  private observe(run: Run, now: number, pledges: readonly Pledge[]) {
    const plan = this.rhythm
    if (!plan && !run.dream) return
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
            : 'I am fully awake. The ordinary limits apply.',
        now,
      )
      run.quiet = quiet
    }
    const rows =
      !run.dream && quiet && !this.ledger.wake
        ? run.seats.map((s) => reading(this.m, s, this.options, pledges, now))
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
      const key = s.lease?.tag || (s.build && 'frame/' + s.build.f.unit.id)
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
    if (this.run && (this.rhythm || this.run.dream))
      this.finish(this.run, 'I left this page. Start a fresh watch.', true)
  }
  private revoke(s: Seat) {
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
  ) {
    this.owner = m.preview ? '' : m.identities[0]?.playerId || ''
    this.ledger = restoreShift(this.owner, Date.now())
  }
  view(m = this.m) {
    const current = this.run?.seats ?? seats(m)
    const now = Date.now()
    const pledges = readPledges()
    const options = this.run?.dream ?? this.options
    const rows = current.map((s) => reading(m, s, options, pledges, now))
    return {
      active: !!this.run,
      dreaming: !!(this.run?.dream && this.run.granted),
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
      startDream: this.startDream,
      stopDream: this.stopDream,
      stop: this.stop,
      release: this.release,
    }
  }
  private configure = (patch: Partial<Limits>) => {
    if (this.run?.dream) return
    const next = { ...this.options, ...patch }
    if (!inBounds(next) || (this.run && Object.keys(patch).some((key) => key !== 'workers'))) return
    // Lowering the ceiling lets ongoing jobs finish. Discarding one can
    // cost a whole production turn. All other terms stay bound at launch.
    this.options = next
    this.render()
  }
  sync(m: Source, finishFrame = this.finishFrame) {
    this.finishFrame = finishFrame
    this.m = m
    const run = this.run
    const owner = m.preview ? '' : m.identities[0]?.playerId || ''
    if (owner !== this.owner) {
      if (run) this.stop()
      this.owner = owner
      this.rhythm = undefined
      this.ledger = restoreShift(owner, Date.now())
      this.render()
      return
    }
    const now = Date.now()
    if (!run || this.lost(run, now)) return
    if (now >= run.until || m.preview || !m.identities.length) return this.stop()
    for (const s of run.seats) {
      if (s.hold) continue
      const p = m.state.bodies[s.id]
      const turn = s.lease
      if (
        run.dream &&
        turn &&
        turn.kind !== 'patrol' &&
        m.duties.plans[s.id]?.enabled &&
        (!p || !live(m, p, s.id, now) || !dreamRigSafe(m, s, p, turn.kind, run.dream.reserve, now))
      ) {
        this.revoke(s)
        s.hold = 'Conditions changed during production. Check this hand.'
        this.stamp('held', this.hand(s) + ' · ' + turn.kind, s.hold, now)
        this.render()
        continue
      }
      if (
        s.build &&
        (!p ||
          !live(m, p, s.id, now) ||
          !p.powerVerified ||
          p.capacity - p.load < this.options.reserve + reserveFor(readPledges(), s.id) ||
          p.visitor ||
          p.fleetLocation !== s.world ||
          p.fleetStatus !== 'onStation' ||
          m.campaign.fleets[s.id]?.enabled ||
          m.duties.plans[s.id]?.enabled)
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
    }
  }
  private start = (patch: Partial<Limits> = {}) => {
    this.launch({ ...this.options, ...patch })
  }
  private startDream = (minutes: number) =>
    new Promise<boolean>((accept) => {
      const { workers, reserve } = this.options
      this.launch({ minutes, reserve, workers: Math.min(2, workers), patrols: 0 }, accept)
    })
  private launch(options: Limits, accept?: (granted: boolean) => void) {
    if (this.run) return accept?.(false)
    if (
      !inBounds(options, !!accept) ||
      !this.m.identities.length ||
      this.m.preview ||
      !navigator.locks?.request
    ) {
      this.m.notify('I need a live body and bounded orders.')
      return accept?.(false)
    }
    const now = Date.now()
    const run: Run = {
      dream: accept && Object.freeze(options),
      seats: seats(this.m),
      until: now + options.minutes * 60000,
      abort: new AbortController(),
      granted: false,
      seen: new Set(),
    }
    if (accept && !canDream(this.m, now)) return accept(false)
    this.run = run
    if (!run.dream) this.options = options
    this.note = 'Gathering the chorus.'
    run.timer = setTimeout(() => this.finish(run, 'The watch ended.'), options.minutes * 60000)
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
          if (run.dream && (dreamGap(grantedAt, now) || grantedAt >= run.until || !canDream(this.m, grantedAt)))
            return this.finish(run, 'My hands changed while I was listening.')
          run.granted = true
          if (this.rhythm || run.dream) {
            this.ledger = { records: [], last: grantedAt }
            this.stamp(
              'opened',
              'I accepted a bounded watch.',
              run.seats.length + ' hands · ' + options.minutes + ' minutes at most.',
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
    if ((this.rhythm || run.dream) && run.granted) {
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
    if (!this.finishFrame) return
    const priority = (s: Seat) => {
      const p = this.m.state.bodies[s.id]
      return Number(p && needsRefinery(p, s)) || 0
    }
    for (const s of [...run.seats].sort((a, b) => priority(b) - priority(a))) {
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
    if (!this.finishFrame) return
    const rights = this.m.identities.find((x) => x.playerId === s.id && x.address === s.address)?.permissions
    if (!rights) return
    const buffer = this.options.reserve + reserveFor(pledges, s.id)
    return orderedFrames(p, s).find((f) => canFinish(p, f, rights, buffer))
  }
  private beginFrame(run: Run, s: Seat, f: FrameCheck, p: Player) {
    if (this.run !== run || s.lease || s.build || s.hold || !this.finishFrame || run.until <= Date.now()) return
    const abort = new AbortController()
    s.build = { f, abort }
    s.framesStarted++
    const current = () => this.run === run && s.build?.abort === abort && !abort.signal.aborted
    void (async () => {
      try {
        const actor = await verifyFrame(p, f)
        if (!current() || this.lost(run, Date.now())) return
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
        this.stamp(
          'taken',
          this.hand(s) + ' · ' + f.unit.name + ' was ready.',
          'I requested completion. Outcome pending.',
        )
        const result = await this.finishFrame!(s.id, f.unit.id, abort.signal)
        if (!current()) return
        if (result.status !== 'confirmed' || !result.height || !(await built(p, f, result.height))) {
          if (current()) s.hold = 'I cannot verify the frame. Review before resuming.'
          return
        }
        if (!current()) return
        s.completedFrame = { id: f.unit.id, at: Date.now() }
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
    if (!delegate.enabled) {
      delete s.lease
      if (
        l.kind !== 'patrol' &&
        l.deadline &&
        d.phase === 'complete' &&
        (d.credits > 0 || (p?.deadline === l.deadline && live(this.m, p, id, now) && p[l.kind].solvedToday))
      ) {
        s.verified = { kind: l.kind, deadline: l.deadline, at: now }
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
            !condition(p, 'refine', this.options.reserve + reserveFor(pledges, s.id), now)) ||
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
    if (this.run !== run || run.abort.signal.aborted || s.hold || s.lease || now >= run.until) return
    if (run.dream && kind === 'patrol') return
    const p = this.m.state.bodies[s.id]
    if (!p?.deadline || mismatch(s, p) || outstanding(this.m, s)) return
    const tag = 'chorus.' + now + '.' + ++this.serial
    const { reserve } = run.dream ?? this.options
    s.lease = { tag, kind, at: now, deadline: p.deadline }
    this.stamp(
      'taken',
      this.hand(s) + ' was ready for ' + kind + '.',
      'I offered one ' + kind + ' turn. Awaiting evidence.',
      now,
    )
    if (kind === 'patrol') {
      s.patrolled++
      this.m.campaign.start(s.id, { tag, until, reserve })
    } else {
      s.worked++
      s.tried.add(mark(kind, p.deadline))
      const scope: DutyScope = { tag, until }
      if (run.dream) {
        scope.workers = run.dream.workers
        // The duty engine calls this again after its independent world read.
        // A stale response must never outlive the turn that commissioned it.
        scope.permits = (m, actor) => {
          const at = Date.now()
          return (
            this.run === run &&
            s.lease?.tag === tag &&
            at < until &&
            !this.gap(run, at) &&
            actor.deadline === s.lease.deadline &&
            dreamRigSafe(m, s, actor, kind, reserve, at) &&
            !outstanding(this.m, s)
          )
        }
      }
      this.m.duties.start(s.id, { mode: kind, first: kind, reserve, windows: 1 }, scope)
    }
  }
  tick = () => {
    const run = this.run
    if (!run || !run.granted) return
    const now = Date.now()
    if (this.lost(run, now)) return
    if (now >= run.until) return this.finish(run, 'The watch ended.')
    const edges = limitsAt(this.rhythm, now, run.until)
    const m = this.m,
      pledges = readPledges(),
      options = run.dream ?? this.options,
      records = this.ledger.records
    this.observe(run, now, pledges)
    const refreshes: Seat[] = []
    let assemblyVacancies = 2 - run.seats.filter((s) => s.build).length
    for (const s of run.seats) {
      if (s.hold) continue
      if (this.settle(s, now, pledges, assemblyVacancies > 0)) assemblyVacancies--
      if (
        edges.quiet &&
        ((s.build && edges.assembly <= now) ||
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
      if (!p || s.hold) continue
      if (!s.bound && p.planetId && live(m, p, s.id, now)) bind(s, p)
      if (s.verified) {
        if (p.deadline !== s.verified.deadline || p[s.verified.kind].solvedToday) delete s.verified
        else if (now - s.verified.at > 45000) s.hold = 'Credit did not reach my senses. Check this body.'
      }
      if (s.completedFrame) {
        if (p.structs.some((u) => u.id === s.completedFrame?.id && u.built)) delete s.completedFrame
        else if (now - s.completedFrame.at > 45000) s.hold = 'The finished frame is missing. Review this body.'
      }
      const old =
        !!p.observedAt && now - p.observedAt > (s.lease || s.build ? 60000 : run.dream ? 90000 : Infinity)
      const rollover = p.deadline && now >= p.deadline * 1000
      const mismatchedBooking = rigs.some((k) => {
        const unit = rig(p, k)
        return unit?.built && p[k].online !== unit.online
      })
      if (
        (old || rollover || s.verified || s.completedFrame || mismatchedBooking) &&
        now - s.lastRefresh >= 15000
      )
        refreshes.push(s)
    }
    // A throttled page may have skipped a regular profile sweep. Rotate
    // refreshes so the first few stale readings never starve the last hand.
    refreshes.sort((a, b) => a.lastRefresh - b.lastRefresh)
    for (const s of refreshes.slice(0, 2)) {
      s.lastRefresh = now
      m.refresh(s.id)
    }
    this.inspectFrames(run, now)
    const candidates = run.seats
      .filter((s) => !s.hold && !s.lease && !s.build && s.bound)
      .map((s) => ({ s, row: reading(m, s, options, pledges, now) }))
    const workers = new Set(Object.keys(m.duties.plans).filter((id) => m.duties.plans[id].enabled))
    const assemblies = new Set(run.seats.filter((s) => s.build).map((s) => s.id))
    for (const [id, task] of Object.entries(m.tasks)) {
      if (['Extracting ore', 'Refining ore'].includes(task.name)) workers.add(id)
      if (/^(Assembling|Finishing) /.test(task.name)) assemblies.add(id)
    }
    if (run.dream) for (const id of assemblies) workers.add(id)
    const patrols = new Set(Object.keys(m.campaign.fleets).filter((id) => m.campaign.fleets[id].enabled))
    for (const s of run.seats) if (s.lease) (s.lease.kind === 'patrol' ? patrols : workers).add(s.id)
    // Use available ore before other work. Rotate among equally urgent
    // positions before granting another slot to one that has already worked.
    const tasks = candidates
      .filter((x) => x.row.eligible)
      .sort(
        (a, b) =>
          Math.floor(b.row.score / 100) - Math.floor(a.row.score / 100) ||
          a.s.worked - b.s.worked ||
          b.row.score - a.row.score,
      )
    if (edges.production - now <= 30000 && edges.production < run.until)
      this.heldBack(run, tasks.length, 'production', now)
    for (const { s, row } of tasks) {
      if (workers.size >= options.workers || edges.production - now <= 30000) break
      this.commission(run, s, row.eligible!, now, edges.production)
      workers.add(s.id)
    }
    // Keep the next eligible refinery available for the first free turn.
    const nextRefinery = tasks.find((x) => x.row.eligible === 'refine' && !x.s.lease)?.s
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
      (x) => x.s !== nextRefinery && x.row.raid && !workers.has(x.s.id) && !x.s.lease && !x.s.build,
    )
    if (edges.patrol - now <= 180000 && edges.patrol < run.until)
      this.heldBack(run, available.length, 'patrol', now)
    while (available.length && patrols.size < this.options.patrols && edges.patrol - now > 180000) {
      available.sort(
        (a, b) =>
          Number(!!a.row.eligible) - Number(!!b.row.eligible) ||
          a.s.patrolled - b.s.patrolled ||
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
export function useConductor(mind: Source, finish?: FinishFrame) {
  const [, render] = useReducer((n: number) => n + 1, 0)
  const [c] = useState(() => new ConductorController(mind, render, finish))
  useLayoutEffect(() => c.sync(mind, finish))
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
