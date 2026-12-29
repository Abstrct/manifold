import { useLayoutEffect, useReducer, useState } from 'react'
import { readPlayer, type Player } from './network'
import { CHAIN, lcd } from './orders/protocol'
import type { Mind } from './model'
import type { Order } from './orders'
import { readPledges, reserveFor, usePledges, type Pledge } from './collective'
import { rig, type Rig } from './energy-path'
import { extractionHold, readVow, vowHeld } from './last-ore'

type Source = Pick<
  Mind,
  'state' | 'identities' | 'tasks' | 'campaign' | 'preview' | 'assembly' | 'save' | 'notify' | 'refresh'
>
type Execute = (
  order: Order,
  description: string,
  id: string,
  signal: AbortSignal,
  stillAuthorized: () => boolean,
) => Promise<{ status: 'confirmed' | 'busy' | 'rejected' | 'pending'; height?: number; message?: string }>
export type Rule = { mode: Rig | 'both'; first: Rig | 'nearest'; reserve: number; windows: number }
export const defaultRule: Rule = { mode: 'both', first: 'nearest', reserve: 0, windows: 1 }
type Slot = { key: Rig; id: string }
export type DutyScope = {
  tag: string
  until: number
  workers?: number
  // A tightly scoped watch counts its own admissions synchronously. A
  // separate duty, even one completed before React renders, breaks the run.
  admitted?: (session: number) => void
  // Two extra reads per bounded turn, never a repeated command.
  recoverReads?: boolean
  // A short gesture can narrow a duty, never broaden its permissions.
  permits?: (m: Source, p: Player, booking?: string, sending?: boolean, key?: Rig) => boolean
}
export type Duty = Rule & {
  id: string
  session: number
  completion?: 'expired' | 'credited'
  tag?: string
  planetId: string
  slots: Slot[]
  until: number
  enabled: boolean
  reason: string
  credits: number
  phase: 'waiting' | 'checking' | 'running' | 'stopped' | 'complete'
}
type Session = {
  plan: Duty
  permits?: DutyScope['permits']
  booking?: string
  address: string
  abort: AbortController
  attempts: Set<string>
  running: boolean
  next: number
  started: boolean
  readsLeft: number
}
type Reading = {
  window: {
    chainId: string
    day: string
    deadline: string
    version: number
    height: string
    rules: { windowSeconds: number }
  }
  production: {
    structId: string
    playerId: string
    planetId: string
    kind: number
    hasOre: boolean
    underRaid: boolean
    required: number
    progress: number
    online: boolean
    solvedToday: boolean
    activationBlocker: string
    submissionBlocker: string
    firstLegalHeight: string
    attempt: string
    job?: { day: string; draw: string; challenge: string; step: number; version: number }
  }
}

export function slotsFor(p: Player, rule: Rule): Slot[] {
  const keys: Rig[] = rule.mode === 'both' ? ['mine', 'refine'] : [rule.mode]
  return keys.flatMap((key) => {
    const s = rig(p, key)
    return s?.built && s.hp > 0 ? [{ key, id: s.id }] : []
  })
}

// A manual wake uses the selected design's live price. Standing production
// rules keep their existing 500 W, two-cycle booking policy.
export function condition(
  p: Player,
  key: Rig,
  reserve: number,
  now = Date.now(),
  wake?: { watts: number; charge: number },
) {
  const s = rig(p, key)
  const slot = p[key]
  if (!p.planetId) return 'Find a world.'
  if (key === 'mine') {
    const hold = extractionHold(p)
    if (hold) return hold
  }
  if (!s) return key === 'mine' ? 'Build an extractor.' : 'Build a refinery.'
  if (!s.built) return 'Finish assembly.'
  if (!p.deadline || !p.windowSeconds || p.deadline * 1000 <= now) return 'Waiting for the next reading.'
  if (slot.solvedToday) return 'Credited this window.'
  if (p.deadline * 1000 - now <= 30000) return 'Too close to the deadline.'
  if (p.visitor) return 'A visitor blocks submission.'
  if (key === 'mine' ? !p.planetOre : !p.ore)
    return key === 'mine' ? 'No buried ore remains.' : 'Waiting for stored ore.'
  if (p.capacity - p.load - (s.online ? 0 : (wake?.watts ?? 500)) < reserve)
    return 'I need more power to keep the reserve.'
  if (!s.online && p.charge < (wake?.charge ?? 2))
    return wake ? 'I am still gathering charge.' : 'Waiting for two cycles of charge.'
  if (slot.online && slot.structId && slot.structId !== s.id) return 'Another rig owns this window.'
  return ''
}

// This is a second check against the selected rig. A player's unbound
// production slot alone cannot authorize an activation.
export function assess(p: Player, slot: Slot, reading: Reading, reserve: number, now = Date.now()) {
  const { window: w, production: r } = reading
  const key = slot.key,
    s = rig(p, key)
  const valid =
    p.powerVerified === true &&
    s?.built === true &&
    s.hp > 0 &&
    p[key].online === s.online &&
    p[key].solvedToday === false &&
    p[key].required > 0 &&
    w.chainId === CHAIN &&
    w.version === 1 &&
    Number(w.deadline) === p.deadline &&
    Number(w.height) === p.height &&
    w.rules.windowSeconds === p.windowSeconds &&
    Number(w.day) === Math.floor(now / 1000 / w.rules.windowSeconds) &&
    Number(w.deadline) === (Number(w.day) + 1) * w.rules.windowSeconds &&
    r.playerId === p.id &&
    r.planetId === p.planetId &&
    r.structId === slot.id &&
    s?.id === slot.id &&
    r.kind === (key === 'mine' ? 1 : 2) &&
    r.online === s.online &&
    r.required === p[key].required &&
    r.progress === p[key].progress &&
    r.solvedToday === false &&
    r.hasOre === true &&
    r.underRaid === false
  if (!valid || condition(p, key, reserve, now)) return null
  if (!s.online) return r.activationBlocker === '' && !r.job ? ('activate' as const) : null
  return p[key].structId === slot.id &&
    p[key].online &&
    p[key].attempt === r.attempt &&
    r.submissionBlocker === '' &&
    Number(r.firstLegalHeight) > 0 &&
    Number(r.firstLegalHeight) <= p.height &&
    r.job?.day === w.day &&
    r.job.draw === '500000' &&
    r.job.step === r.progress + 1 &&
    r.job.version === 1 &&
    r.job.challenge
    ? key
    : null
}

function fresh(m: Source, id: string) {
  const p = m.state.bodies[id]
  const age = Date.now() - Date.parse(m.state.time)
  return !m.preview &&
    p?.id === id &&
    m.state.bodyStatus[id] === 'live' &&
    p.height >= m.state.height &&
    p.height <= m.state.height + 1 &&
    age >= -5000 &&
    age <= 20_000 &&
    p.observedAt &&
    p.observedAt <= Date.now() &&
    Date.now() - p.observedAt <= 110_000
    ? p
    : undefined
}

// Session state is ephemeral. Every await that precedes an action is followed
// by a scope check. Expiry and stop use the same abort path as the work engine.
export class EnergyDuties {
  private plans: Record<string, Duty> = {}
  private sessions = new Map<string, Session>()
  private sequence = 0
  constructor(
    private mind: Source,
    private produce: Execute,
    private pledges: readonly Pledge[],
    private render: () => void,
  ) {}
  view() {
    return {
      plans: this.plans,
      active: this.sessions.size,
      current: this.current,
      start: this.start,
      stop: this.stop,
      stopTagged: this.stopTagged,
      stopAll: this.stopAll,
    }
  }
  private current = () => ({ active: this.sessions.size, plans: this.plans, sequence: this.sequence })
  private publish(s: Session, patch: Partial<Duty>) {
    if (s.abort.signal.aborted) return
    s.plan = { ...s.plan, ...patch }
    this.plans = { ...this.plans, [s.plan.id]: s.plan }
    this.render()
  }
  private end(s: Session, reason: string, completion?: Duty['completion']) {
    if (s.abort.signal.aborted) return
    const { id } = s.plan
    this.sessions.delete(id)
    this.publish(s, { enabled: false, phase: completion ? 'complete' : 'stopped', completion, reason })
    s.abort.abort()
    this.memory(s, reason)
  }
  private memory(s: Session, detail: string, structId = '') {
    const { id, planetId, reserve } = s.plan
    this.mind.save({
      id: 'duty.' + id + '.' + Date.now() + '.' + s.plan.phase,
      playerId: id,
      planetId,
      structId,
      time: new Date().toISOString(),
      height: this.mind.state.height,
      label: 'Production duty · ' + s.plan.phase,
      detail: detail + ' · ' + reserve + ' W reserve',
    })
  }
  private stop = (id: string) => {
    const s = this.sessions.get(id)
    if (s) this.end(s, 'Duty withdrawn. Any booked rig stays on.')
  }
  private stopTagged = (id: string, tag: string) => {
    if (tag && this.sessions.get(id)?.plan.tag === tag) this.stop(id)
  }
  private stopAll = () => {
    for (const s of this.sessions.values()) this.stop(s.plan.id)
  }
  close() {
    for (const s of this.sessions.values()) s.abort.abort()
    this.sessions.clear()
  }
  private start = (id: string, rule: Rule, scope?: DutyScope) => {
    if (this.sessions.has(id)) return
    if (scope?.workers !== undefined && this.sessions.size >= scope.workers) return
    if (scope && (!scope.tag || !Number.isSafeInteger(scope.until) || Date.now() >= scope.until)) return
    const p = fresh(this.mind, id),
      owner = this.mind.identities.find((i) => i.playerId === id)
    if (!navigator.locks?.request) return this.mind.notify('I cannot reserve a body in this browser.')
    if (
      !p?.planetId ||
      !owner ||
      !p.deadline ||
      !p.windowSeconds ||
      p.deadline * 1000 <= Date.now() ||
      !['mine', 'refine', 'both'].includes(rule.mode) ||
      !['mine', 'refine', 'nearest'].includes(rule.first) ||
      !Number.isSafeInteger(rule.windows) ||
      rule.windows < 1 ||
      rule.windows > 14 ||
      !Number.isSafeInteger(rule.reserve) ||
      rule.reserve < 0
    )
      return this.mind.notify('I need a current window and a bounded duty.')
    if (scope?.permits && !scope.permits(this.mind, p)) return
    const slots = slotsFor(p, rule)
    if (!slots.length || slots.length !== (rule.mode === 'both' ? 2 : 1))
      return this.mind.notify('Finish the selected rigs first.')
    const hold = rule.mode === 'mine' && extractionHold(p)
    if (hold) return this.mind.notify(hold)
    const until = Math.min((p.deadline + (rule.windows - 1) * p.windowSeconds) * 1000, scope?.until ?? Infinity)
    const plan: Duty = {
      ...rule,
      tag: scope?.tag,
      session: ++this.sequence,
      id,
      planetId: p.planetId,
      slots,
      until,
      enabled: true,
      phase: 'checking',
      reason: 'Checking the window.',
      credits: 0,
    }
    const s: Session = {
      plan,
      permits: scope?.permits,
      abort: new AbortController(),
      address: owner.address,
      attempts: new Set(),
      running: false,
      next: 0,
      started: false,
      readsLeft: scope?.recoverReads === true && scope.permits ? 2 : 0,
    }
    this.sessions.set(id, s)
    scope?.admitted?.(plan.session)
    this.publish(s, {})
    this.memory(s, 'Watching ' + slots.map((t) => t.id).join(' + ') + ' for ' + rule.windows + ' window(s)')
    void navigator.locks
      .request('echo.duty.' + id, { ifAvailable: true }, async (lock) => {
        if (s.abort.signal.aborted) return
        if (!lock) return this.end(s, 'Another view already tends this body.')
        s.started = true
        const closed = new Promise<void>((resolve) =>
          s.abort.signal.addEventListener('abort', () => resolve(), { once: true }),
        )
        this.tick()
        await closed
      })
      .catch(() => this.end(s, 'I cannot reserve this body.'))
    return true
  }
  private permitted(s: Session, p: Player) {
    if (!s.permits) return true
    if (s.permits(this.mind, p, s.booking)) return true
    this.end(s, 'My reach changed. I released this hand.')
    return false
  }
  private scope(s: Session) {
    const { id, planetId, slots, until } = s.plan
    const p = fresh(this.mind, id)
    if (s.abort.signal.aborted) return
    if (Date.now() >= until) {
      this.end(s, 'Duty expired.', 'expired')
      return
    }
    if (
      !p ||
      p.planetId !== planetId ||
      !this.mind.identities.some((i) => i.playerId === id && i.address === s.address) ||
      slots.some((t) => rig(p, t.key)?.id !== t.id || !rig(p, t.key)?.built)
    ) {
      this.end(s, 'I lost the world, rig or signal. Review before resuming.')
      return
    }
    if (s.plan.phase !== 'running' && !this.permitted(s, p)) return
    // A verified payout can be what brought the vein down to one. Let the
    // running step reconcile that credit before holding a subsequent turn.
    const hold =
      s.plan.mode === 'mine' && !(s.plan.phase === 'running' && p.mine.solvedToday) && extractionHold(p)
    if (hold) {
      this.end(s, hold)
      return
    }
    return p
  }
  private reserve(s: Session) {
    return reserveFor(this.pledges, s.plan.id) + s.plan.reserve
  }
  private occupied(id: string) {
    return (
      this.mind.campaign.fleets[id]?.enabled ||
      !!this.mind.tasks[id] ||
      this.mind.assembly.frames.some((f) => f.owner.id === id)
    )
  }
  sync(m: Source, produce: Execute, pledges: readonly Pledge[]) {
    this.mind = m
    this.produce = produce
    this.pledges = pledges
    for (const s of this.sessions.values()) {
      const p = this.scope(s)
      if (
        p &&
        s.plan.phase === 'running' &&
        (p.visitor || p.capacity - p.load < this.reserve(s) || m.campaign.fleets[p.id]?.enabled)
      )
        this.end(s, 'Conditions changed. Check visitors, patrol and reserve before resuming.')
    }
  }
  tick = () => {
    for (const s of this.sessions.values()) {
      if (!s.started || s.running || s.next > Date.now()) continue
      const p = this.scope(s)
      if (!p) continue
      s.running = true
      void this.step(s, p)
        .catch(() => this.end(s, 'Evidence was interrupted. I stopped without retrying.'))
        .finally(() => {
          s.running = false
        })
    }
  }
  private hold(s: Session, reason: string, ms = 12000) {
    s.next = Date.now() + ms
    if (s.plan.reason !== reason) this.publish(s, { phase: 'waiting', reason })
  }
  private async step(s: Session, p: Player) {
    const { id, first, slots, until } = s.plan
    if (this.occupied(id)) return this.hold(s, 'Waiting for another order or patrol.')
    if (slots.every((slot) => p[slot.key].solvedToday) && p.deadline && p.deadline * 1000 >= until)
      return this.end(s, 'All selected work is credited for this window.', 'credited')
    const priority = (k: Rig) => (first === 'nearest' ? p[k].required - p[k].progress : first === k ? 0 : 1)
    const ranked = [...slots].sort((a, b) => priority(a.key) - priority(b.key))
    const slot = ranked.find((t) => !condition(p, t.key, this.reserve(s)))
    if (!slot) {
      const reason =
        ranked.map((t) => condition(p, t.key, this.reserve(s))).find((r) => !r.startsWith('Credited')) ||
        'Waiting for the next window.'
      if (p.deadline && p.deadline * 1000 <= Date.now()) this.mind.refresh(id)
      return this.hold(s, reason)
    }
    this.publish(s, { phase: 'checking', reason: 'Reading the owner, window and reserve.' })
    const evidence = await Promise.all([
      readPlayer(id),
      lcd<Reading>('/structs/production/struct/' + slot.id),
    ]).catch((error) => {
      // Retry only this read pair. Any error after assigning the attempt
      // token remains terminal, including lost receipts and missing credits.
      if (!s.readsLeft || until - Date.now() <= 45_000) throw error
      if (!this.scope(s)) return
      s.readsLeft--
      this.mind.refresh(id)
      this.hold(s, 'I lost my reading. Checking again before acting.', s.readsLeft ? 6_000 : 12_000)
    })
    if (!evidence) return
    const [actor, reading] = evidence
    const latest = this.scope(s)
    if (!latest) return
    if (!this.permitted(s, actor)) return
    if (this.occupied(id)) return this.hold(s, 'Waiting for another order.')
    const kind = assess(actor, slot, reading, this.reserve(s))
    // An independent read can see our new booking before the local
    // profile catches up. Wait without spending the production attempt.
    if (
      kind &&
      (actor[slot.key].online !== latest[slot.key].online ||
        actor[slot.key].attempt !== latest[slot.key].attempt ||
        rig(latest, slot.key)?.online !== actor[slot.key].online)
    ) {
      this.mind.refresh(id)
      return this.hold(s, 'Checking the booking before I work.', 6000)
    }
    if (
      !kind ||
      actor.id !== id ||
      actor.planetId !== latest.planetId ||
      actor.deadline !== latest.deadline ||
      Math.abs(actor.height - latest.height) > 5 ||
      !actor.observedAt ||
      Date.now() - actor.observedAt > 12000 ||
      condition(latest, slot.key, this.reserve(s))
    ) {
      this.mind.refresh(id)
      return this.hold(s, 'Readings differ. I’ll check again.', 20000)
    }
    const token = [slot.id, actor.deadline, kind].join('/')
    if (s.attempts.has(token)) return this.end(s, 'This step was already attempted. Check the rig.')
    s.attempts.add(token)
    const description =
      kind === 'activate'
        ? 'Activating ' + rig(actor, slot.key)!.name
        : kind === 'mine'
          ? 'Extracting ore'
          : 'Refining ore'
    this.publish(s, { phase: 'running', reason: description })
    this.memory(
      s,
      description + ' · ' + actor.height + ' · ' + (actor.capacity - actor.load).toFixed(1) + ' W available',
      slot.id,
    )
    const cutoff = Math.min(until, actor.deadline! * 1000 - 5000)
    const timeout = setTimeout(
      () => this.end(s, 'Window closing. Check the rig before resuming.'),
      Math.max(0, cutoff - Date.now()),
    )
    try {
      // Revisit the captured session and booking after hashing or signing,
      // even if the timer or the next scheduler pulse has not run yet.
      const stillAuthorized = () => {
        const current = fresh(this.mind, id)
        const unit = current && rig(current, slot.key)
        return (
          this.sessions.get(id) === s &&
          !s.abort.signal.aborted &&
          Date.now() < cutoff &&
          !!current &&
          current.planetId === actor.planetId &&
          current.deadline === actor.deadline &&
          !current.visitor &&
          !this.mind.campaign.fleets[id]?.enabled &&
          this.mind.identities.some((who) => who.playerId === id && who.address === s.address) &&
          unit?.id === slot.id &&
          unit.built &&
          unit.online === (kind !== 'activate') &&
          current[slot.key].online === unit.online &&
          !current[slot.key].solvedToday &&
          current[slot.key].attempt === actor[slot.key].attempt &&
          current.powerVerified === true &&
          // A pledge made in another window can precede the next UI
          // update. Neither view can lower the reserve at the send boundary.
          current.capacity - current.load >=
            Math.max(this.reserve(s), s.plan.reserve + reserveFor(readPledges(), id)) +
              (kind === 'activate' ? 500 : 0) &&
          (!s.permits || s.permits(this.mind, current, s.booking, true, slot.key))
        )
      }
      const receipt = await this.produce(
        { kind, structId: slot.id },
        description,
        id,
        s.abort.signal,
        stillAuthorized,
      )
      if (!this.scope(s)) return
      // A promise can land after the independent reads, even during work.
      // Narrow an existing two-rig duty without retrying the withheld cut.
      if (
        receipt.status === 'rejected' &&
        receipt.message === vowHeld &&
        slot.key === 'mine' &&
        s.plan.mode === 'both' &&
        readVow(p) != null
      ) {
        this.publish(s, { mode: 'refine', slots: slots.filter((t) => t.key === 'refine') })
        this.mind.refresh(id)
        return this.hold(s, 'The last ore stays. Only my refinery remains on duty.', 3000)
      }
      if (receipt.status !== 'confirmed')
        return this.end(
          s,
          receipt.status === 'pending'
            ? 'Outcome unknown. I will not repeat this order.'
            : receipt.message || 'Order interrupted. Review the rig.',
        )
      // A confirmed command alone does not establish credit.
      const after = await readPlayer(id)
      if (!this.scope(s)) return
      const work = after[slot.key]
      if (
        after.id !== id ||
        after.planetId !== actor.planetId ||
        after.deadline !== actor.deadline ||
        (receipt.height && after.height < receipt.height) ||
        work.structId !== slot.id ||
        (kind === 'activate' ? !work.online : !work.solvedToday)
      ) {
        return this.end(s, 'I cannot verify the result. Check the rig before resuming.')
      }
      if (kind === 'activate') s.booking = work.attempt
      const credits = s.plan.credits + (kind === 'activate' ? 0 : 1)
      this.publish(s, {
        credits,
        phase: 'waiting',
        reason:
          kind === 'activate'
            ? 'Rig booked. Waiting for the next cycle.'
            : 'Credit verified. Checking the remaining work.',
      })
      this.memory(s, s.plan.reason, slot.id)
      if (slots.every((t) => after[t.key].solvedToday) && after.deadline! * 1000 >= until)
        return this.end(s, 'All selected work is credited for this window.', 'credited')
      s.next = Date.now() + 6000
    } finally {
      clearTimeout(timeout)
    }
  }
}

export function useDuties(mind: Source, produce: Execute) {
  const pledges = usePledges()
  const [, render] = useReducer((n: number) => n + 1, 0)
  const [controller] = useState(() => new EnergyDuties(mind, produce, pledges, render))
  useLayoutEffect(() => controller.sync(mind, produce, pledges))
  useLayoutEffect(() => {
    const timer = setInterval(controller.tick, 3000)
    return () => {
      clearInterval(timer)
      controller.close()
    }
  }, [controller])
  return controller.view()
}
