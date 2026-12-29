import type { WarRun, WarLine, WarRow, WarDraft } from './war'
import { useLayoutEffect, useReducer, useState } from 'react'
import { read, write, type Mind } from './model'
import { readPlayer, type Player } from './network'
import type { Identity, Order } from './orders'
import { dutyFor, readPledges, reserveFor } from './collective'
import {
  explain,
  instinctHold,
  pressure,
  reading,
  readSafeguards,
  witness,
  type Choice,
  type Rule,
  type Safeguards,
  type Intent,
} from './instinct'
import { capture, review, type Forecast, type PolicyVersion } from './raid-log'
import { GuardedShelf, guardedKey } from './ambush-returns'
import type { Visit } from './sortie'
import {
  defaultRaidPolicy,
  findTargets,
  inspectRaid,
  protectedWorld,
  protectHome,
  raidHold,
  rankTargets,
  recheckTarget,
  type RaidContext,
  type RaidLesson,
  type RaidPolicy,
  type RaidTarget,
} from './strategy'

export interface CampaignFleet {
  enabled: boolean
  phase: 'idle' | 'scouting' | 'holding' | 'departing' | 'raiding' | 'finishing' | 'recalling' | 'stopped'
  reason: string
  targets: RaidTarget[]
  target?: RaidTarget
  since?: number
  expiresAt?: number
  reserved?: string
  tag?: string
  // The underlying shared search can predate this listener.
  searchedAt?: number
  retryAt?: number
}
export type PatrolScope = {
  tag: string
  until: number
  reserve: number
  risk?: number
  minOre?: number
  permits?: () => boolean
}
// Optional tighter limits for a foreground pair in Hunt. A permit can
// prevent an approach or a seizure. It has no authority over a recall.
export type PackGuard = {
  token: string
  reserve: number
  minOre: number
  permits: (actor: Player, target: RaidTarget, stage: 'depart' | 'seize') => boolean
}
type Sweep = {
  started: number
  small?: boolean
  page: number
  pass: number
  more: boolean
  pending: boolean
  retryAt: number
  failed: boolean
  result: Promise<RaidTarget[]>
}
type Lesson = RaidLesson & { playerId: string }
type ApproachSlot = { id: string; fleet: string; branch: string; planet: string }
type Source = Pick<
  Mind,
  'state' | 'bodies' | 'identities' | 'memories' | 'tasks' | 'notify' | 'save' | 'refresh' | 'assembly'
> & { protection?: () => Mind['memories'] | undefined }
type Execute = (
  order: Order,
  description: string,
  id: string,
  signal: AbortSignal,
  stillAuthorized: () => boolean,
) => Promise<{
  status: 'confirmed' | 'pending' | 'rejected' | 'busy'
  refused?: true
  height?: number
  message?: string
}>
type Session = {
  id: string
  address: string
  home: string
  fleet: string
  abort: AbortController
  reserved?: string
  expiresAt: number
  record?: string
  departure?: number
  scope?: PatrolScope
  line?: WarLine
  misses: number
  small?: boolean
  sweep?: Sweep
}

function limits(policy: Partial<RaidPolicy> = {}): RaidPolicy {
  const clamp = (v: number | undefined, fallback: number, min = 0, max = 100) =>
    Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v!))) : fallback
  return {
    risk: clamp(policy.risk, defaultRaidPolicy.risk),
    minOre: clamp(policy.minOre, defaultRaidPolicy.minOre, 1, 1_000_000),
    yieldBias: clamp(policy.yieldBias, defaultRaidPolicy.yieldBias),
    maxHomeOre: policy.maxHomeOre == null ? null : clamp(policy.maxHomeOre, 0, 0, 1_000_000),
    protectRefinery: policy.protectRefinery !== false,
    reserveWatts: clamp(policy.reserveWatts, 0, 0, 1_000_000_000),
    patrolMinutes: clamp(policy.patrolMinutes, 30, 1, 180),
  }
}
const home = (p: Player) =>
  !!p.fleetId && !!p.planetId && p.fleetLocation === p.planetId && p.fleetStatus === 'onStation'
const idle: CampaignFleet = { enabled: false, phase: 'idle', reason: '', targets: [] }

// A Council choice can add a reason to stay home. No evidence from the
// hearing, lesson history or fleet authorization is part of this preference.
const principleKey = 'council.v1'
function allowedPrinciple(rule: unknown) {
  return rule === 'pair' || rule === 'running' || rule === 'stores'
}
function principle(): { rule: Rule; at: number } {
  const saved = read<{ rule: Rule; at: number } | null>(principleKey, null)
  if (saved && allowedPrinciple(saved.rule) && Number.isSafeInteger(saved.at) && saved.at > 0) return saved
  return { rule: 'ordinary', at: 0 }
}
function councilHold(p: Player) {
  // Re-read after asynchronous observations and again after rendezvous.
  return instinctHold(principle().rule, p)?.replace(/^Instinct · /, 'Principle · ')
}

function pause(s: Session, ms: number) {
  const { signal } = s.abort
  signal.throwIfAborted()
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    }, ms)
    function cancel() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}

export function canPatrol(owner: Identity) {
  // The legacy adapter supplies only an address and rechecks each order.
  // All connected game identities include a wallet and must have both rights.
  if (!('wallet' in owner) && !('permissions' in owner)) return true
  const { permissions } = owner
  if (typeof permissions !== 'string' || !/^\d{1,20}$/.test(permissions)) return false
  const mask = 1n | (1n << 23n)
  return BigInt(permissions) < 1n << 64n && (BigInt(permissions) & mask) === mask
}

function obligations(id: string) {
  const list = readPledges()
  return { watts: reserveFor(list, id), duty: dutyFor(list, id)?.role }
}

// Only preferences and observations survive a reload. A session is
// authority for one specific fleet and its home, never a standing account grant.
export class CampaignController {
  private fleets: Record<string, CampaignFleet> = {}
  private sessions = new Map<string, Session>()
  private policies = read<Record<string, RaidPolicy>>('raidPolicy', {}) || {}
  private lessons = read<Lesson[]>('raidLessons', []) || []
  private returns = new GuardedShelf(read, write)
  private versions = read<PolicyVersion[]>('raidVersions', [])
  private records = read<Forecast[]>('raidRecords', [])
  private searches = new Map<string, Sweep>()
  private searchStarts: number[] = []
  private checking = 0
  private resolving = new Set<string>()
  private uncertain = new Map<string, number>()
  private approach?: ApproachSlot
  private missingVisits = new Map<string, ApproachSlot & { until: number }>()
  private searching = 0
  private holdsQueued = false
  private safeguards = readSafeguards(read<Partial<Safeguards>>('instinct', {}))
  private beforeRule?: Rule
  private beforeLimit?: number | null
  private catching = false
  private caught?: { home: string; destination: string; at: number; snapshot: ReturnType<typeof reading> }
  // A war is a single-use set of named routes, never new standing authority.
  private war?: WarRun
  private releaseGuard?: () => void
  private regroup = new Map<WarLine, () => void>()
  private packs = new WeakMap<WarRun, PackGuard>()
  private retirePack(run: WarRun) {
    const guard = this.packs.get(run)
    // Keep the token for the measured return view. Drop every reference
    // to the room, roster and captured conditions when the flight ends.
    if (guard) guard.permits = () => false
  }
  private packAllows(s: Session, actor: Player, target: RaidTarget, stage: 'depart' | 'seize') {
    if (!s.line || !this.war) return true
    const pack = this.packs.get(this.war)
    if (!pack) return true
    try {
      return pack.permits(actor, target, stage) === true
    } catch {
      return false
    }
  }
  private withdrawPack = (token: string) => {
    if (token && this.war?.active && this.packs.get(this.war)?.token === token)
      this.breakWar('I let go of the pack. Return at the first clear exit.')
  }

  private watchGuard(p: Player | undefined) {
    if (
      !p ||
      this.mind.state.bodyStatus[p.id] !== 'live' ||
      !p.observedAt ||
      Date.now() - p.observedAt > 90000 ||
      p.observedAt > Date.now()
    )
      return 'I need a fresh home reading.'
    if (!this.mind.identities.some((o) => o.playerId === p.id && canPatrol(o)))
      return 'I cannot direct this fleet.'
    if (
      !home(p) ||
      !p.powerVerified ||
      !Number.isSafeInteger(p.charge) ||
      p.charge < 0 ||
      !(p.capacity > 0 && p.load <= p.capacity) ||
      !p.structs.some((s) => s.locationId === p.fleetId && s.type === 1 && s.built && s.online && s.hp > 0)
    )
      return 'I need a powered Command Ship at home.'
    if (this.sessions.has(p.id) || this.approach?.id === p.id) return 'Already following an order.'
    if (this.missingVisits.has(p.id)) return 'I need a later home reading for the last visit.'
    if (this.records.some((r) => r.disposition === 'unknown' && r.actor.fleetId === p.fleetId))
      return 'An earlier return is unresolved.'
  }
  private guardReady(run: WarRun) {
    const p = this.mind.state.bodies[run.reserve]
    return p?.fleetId === run.guard && p.planetId === run.home && !this.watchGuard(p)
  }
  private warRow = (id: string): WarRow => {
    const p = this.mind.state.bodies[id]
    const reserveHold = this.watchGuard(p)
    const hold =
      reserveHold ||
      (this.busy(id) && 'Finishing another order.') ||
      raidHold(p, this.policy(id), this.obligations(id)) ||
      instinctHold(this.safeguards.rule, p) ||
      councilHold(p) ||
      this.sharedHold(p, p)
    const targets = p ? rankTargets(p, this.fleets[id]?.targets ?? [], this.context(id)) : []
    return { id, name: p?.planetName || p?.name || 'Listening', ore: p?.ore ?? 0, hold, reserveHold, targets }
  }
  private armWar = (draft: WarDraft, pack?: PackGuard) => {
    if (
      this.approach ||
      this.war?.active ||
      !navigator.locks ||
      !draft ||
      !Number.isSafeInteger(draft.ceiling) ||
      draft.ceiling < 0 ||
      draft.ceiling > 100 ||
      !Array.isArray(draft.trace) ||
      !draft.trace.length ||
      draft.trace.length > 2
    )
      return false
    if (
      pack !== undefined &&
      (!pack ||
        typeof pack.token !== 'string' ||
        !pack.token ||
        typeof pack.permits !== 'function' ||
        !Number.isSafeInteger(pack.reserve) ||
        pack.reserve < 25 ||
        pack.reserve > 1_000_000_000 ||
        !Number.isSafeInteger(pack.minOre) ||
        pack.minOre < 1 ||
        pack.minOre > 1_000_000)
    )
      return false
    this.returns.invalidate()
    const p = this.mind.state.bodies[draft.reserve]
    if (this.watchGuard(p)) return false
    const lines: WarLine[] = []
    const fleets = new Set([p.fleetId])
    const bodies = new Map<string, Player>()
    const planned = new Map<string, number>()
    let span = 12
    for (const route of draft.trace) {
      const row = this.warRow(route.id)
      const actor = this.mind.state.bodies[route.id]
      const t = row.targets.find(
        (t) =>
          t.planetId === route.planet &&
          t.ownerId === route.owner &&
          !!t.observedAt &&
          t.observedAt === route.observed,
      )
      if (
        !actor ||
        fleets.has(actor.fleetId) ||
        row.hold ||
        !t ||
        t.blocked ||
        !Number.isFinite(t.risk) ||
        t.risk > draft.ceiling ||
        lines.some(
          (l) => l.id === route.id || l.target.planetId === t.planetId || l.target.ownerId === t.ownerId,
        ) ||
        this.records.some((r) => r.disposition === 'unknown' && r.destination === t.planetId)
      )
        return false
      if (pack) {
        try {
          if (t.ore < pack.minOre || pack.permits(actor, t, 'depart') !== true) return false
        } catch {
          return false
        }
      }
      const branch = actor.substationId
      if (branch && this.safeguards.limit !== null) {
        const count = (planned.get(branch) ?? 0) + 1
        if (count > this.belief(branch, this.safeguards.limit).available) return false
        planned.set(branch, count)
      }
      fleets.add(actor.fleetId)
      bodies.set(route.id, actor)
      span = Math.min(span, this.policy(route.id).patrolMinutes!)
      const first = row.targets.find((v) => !v.blocked && !lines.some((l) => l.patrol?.planetId === v.planetId))
      lines.push({
        id: route.id,
        name: row.name,
        target: { ...t },
        phase: 'checking',
        patrol: first ? { name: first.name, planetId: first.planetId } : undefined,
      })
    }
    const started = Date.now()
    const run: WarRun = {
      active: true,
      guard: p.fleetId,
      home: p.planetId,
      reserve: p.id,
      ceiling: draft.ceiling,
      lines,
      started,
      until: started + span * 60000,
    }
    if (pack) this.packs.set(run, { ...pack })
    this.war = run
    this.render()
    void navigator.locks
      .request('echo.fleet.' + run.guard, { ifAvailable: true }, async (lock) => {
        if (this.war !== run || !run.active) return
        if (!lock || !this.guardReady(run) || Date.now() >= run.until)
          return this.breakWar('My reserve is unavailable.')
        for (const line of lines) {
          const now = this.mind.state.bodies[line.id]
          const prior = bodies.get(line.id)!
          if (
            !now ||
            this.watchGuard(now) ||
            prior.fleetId !== now.fleetId ||
            prior.planetId !== now.planetId ||
            prior.guildId !== now.guildId
          )
            return this.breakWar('My fleet changed before departure.')
        }
        const guard = new Promise<void>((resolve) => {
          this.releaseGuard = resolve
        })
        for (const line of lines) {
          if (run.exit) break
          const guard = this.packs.get(run)
          this.begin(
            line.id,
            true,
            { tag: 'war.' + started, until: run.until, reserve: guard?.reserve ?? 0, minOre: guard?.minOre },
            line,
          )
          if (this.sessions.get(line.id)?.line !== line) this.breakWar('A fleet is already occupied.')
        }
        await guard
      })
      .catch(() => {
        if (this.war === run) this.breakWar('I lost my reserve.')
      })
    return true
  }
  private endWar() {
    if (
      !this.war?.active ||
      this.war.lines.some((l) => l.phase === 'checking' || l.phase === 'outbound' || l.phase === 'returning')
    )
      return
    this.war.active = false
    this.retirePack(this.war)
    this.releaseGuard?.()
    this.releaseGuard = undefined
    this.render()
  }
  private breakWar = (reason = 'Come home at the first verified exit.') => {
    const run = this.war
    if (!run?.active || run.exit) return
    run.exit = reason
    // Sent lines may only reconcile or retreat. Unsent siblings cannot
    // inherit a destination, even when its original fleet is unavailable.
    for (const line of run.lines) {
      if (line.phase !== 'checking') continue
      line.phase = 'held'
      line.reason = reason
      if (this.sessions.get(line.id)?.line === line) this.stop(line.id, reason)
    }
    this.endWar()
    this.render()
  }
  private rendezvous(line: WarLine) {
    return new Promise<void>((resolve) => {
      this.regroup.set(line, resolve)
      if (this.regroup.size === this.war?.lines.length) this.disperse()
    })
  }
  private disperse() {
    for (const ready of this.regroup.values()) ready()
    this.regroup.clear()
  }
  private async bound(s: Session, line: WarLine) {
    const t = line.target
    await navigator.locks.request('echo.world.' + t.planetId, { ifAvailable: true }, async (lock) => {
      this.current(s)
      if (!lock || !this.guardReady(this.war!)) return this.breakWar('My course is no longer clear.')
      await this.depart(s, t)
    })
    if (!s.abort.signal.aborted)
      this.stop(s.id, line.phase === 'returned' ? 'My fleet returned.' : this.fleets[s.id].reason)
  }

  constructor(
    private mind: Source,
    private execute: Execute,
    private render: () => void,
  ) {
    this.versions = (Array.isArray(this.versions) ? this.versions : [])
      .filter((v) => v?.id && v.playerId && v.policy && Number.isFinite(v.time))
      .slice(0, 80)
    this.records = (Array.isArray(this.records) ? this.records : [])
      .filter(
        (r) =>
          r?.id &&
          r.actor?.id &&
          Array.isArray(r.actor.structs) &&
          r.policy &&
          Number.isFinite(r.time) &&
          Array.isArray(r.options) &&
          r.options.every((t) => t?.planetId && t.ownerId && Number.isFinite(t.ore)),
      )
      .filter((r, i) => i < 48 || r.disposition === 'departed' || r.disposition === 'unknown')
      .map((r) => (r.disposition === 'departed' ? { ...r, disposition: 'unknown' } : r))
    if (!Array.isArray(this.lessons)) this.lessons = []
    this.lessons = this.lessons
      .filter(
        (l) =>
          l?.target?.planetId &&
          l.target.ownerId &&
          l.playerId &&
          Number.isFinite(l.height) &&
          Number.isFinite(l.target.ore) &&
          Number.isFinite(l.ore) &&
          ['won', 'lost', 'withdrew'].includes(l.outcome),
      )
      .slice(0, 120)
  }

  sync(mind: Source, execute: Execute) {
    this.mind = mind
    this.execute = execute
    // An uncertain departure still occupies its supply slot until a newer
    // direct home reading clears it after the same 90-second quiet period.
    for (const [id, visit] of this.missingVisits) {
      const p = mind.state.bodies[id]
      if (
        p?.fleetId === visit.fleet &&
        home(p) &&
        mind.state.bodyStatus[id] === 'live' &&
        p.observedAt &&
        p.observedAt >= visit.until &&
        p.observedAt <= Date.now()
      )
        this.missingVisits.delete(id)
    }
    if (this.war?.active && !this.guardReady(this.war)) this.breakWar('My reserve lost contact.')
    if (!mind.identities.length) {
      this.catching = false
      this.caught = undefined
    }
    for (const s of this.sessions.values()) {
      if (!this.body(s)) {
        if (Date.now() >= s.expiresAt && s.scope && !s.record) this.stop(s.id)
        else this.stop(s.id, 'I lost contact with this fleet. Orders paused.')
      }
    }
  }
  close() {
    this.approach = undefined
    for (const s of this.sessions.values()) s.abort.abort()
    this.sessions.clear()
    this.resolving.clear()
    if (this.war) {
      this.war.active = false
      this.retirePack(this.war)
    }
    this.releaseGuard?.()
    this.disperse()
  }
  invalidateReturns() {
    this.returns.invalidate()
  }
  private guarded() {
    return this.returns.entries(this.mind.state.chainId, this.mind.identities)
  }
  view() {
    const { rule, at } = principle()
    return {
      principle: rule,
      principleAt: at,
      setPrinciple: this.setPrinciple,
      war: this.war,
      warRow: this.warRow,
      armWar: this.armWar,
      withdrawPack: this.withdrawPack,
      readPack: (token: string) => (this.war && this.packs.get(this.war)?.token === token ? this.war : undefined),
      breakWar: this.breakWar,
      listenWar: this.listenWar,
      listenReturn: this.listenReturn,
      checkingReturn: (key: string) => this.resolving.has(key),
      safeguards: this.safeguards,
      canUndoLesson: this.beforeRule !== undefined,
      canUndoLimit: this.beforeLimit !== undefined,
      adopt: this.adopt,
      undoLesson: this.undoLesson,
      limitBranch: this.limitBranch,
      undoLimit: this.undoLimit,
      catchNext: this.catchNext,
      catching: this.catching,
      caught: this.caught,
      belief: this.belief,
      fleets: this.fleets,
      lessons: this.lessons,
      guarded: this.guarded(),
      readGuarded: () => {
        this.returns.invalidate()
        return this.guarded()
      },
      versions: this.versions,
      records: this.records,
      policy: this.policy,
      configure: this.configure,
      start: this.start,
      stop: this.stop,
      stopTagged: this.stopTagged,
      stopAll: this.stopAll,
      scout: this.scout,
      scoutTagged: this.scoutTagged,
      reserveApproach: this.reserveApproach,
    }
  }
  // These preferences may veto an outbound patrol. They never choose a
  // target, arm a watch, issue a move or alter an existing raid policy.
  private setPrinciple = (rule: Rule) => {
    if (rule === principle().rule) return false
    if (rule !== 'ordinary' && (!this.mind.identities.length || !allowedPrinciple(rule))) return false
    const at = rule === 'ordinary' ? 0 : Date.now()
    write(principleKey, { rule, at })
    const saved = principle()
    this.render()
    return saved.rule === rule && saved.at === at
  }

  private changeSafeguards(patch: Partial<Safeguards>) {
    this.safeguards = { ...this.safeguards, ...patch }
    write('instinct', this.safeguards)
    this.render()
  }
  private adopt = (answers: readonly Choice[]) => {
    const rule = explain(answers)
    if (!rule || !this.mind.identities.length || rule === this.safeguards.rule) return
    this.beforeRule = this.safeguards.rule
    this.changeSafeguards({ rule })
  }
  private undoLesson = () => {
    if (this.beforeRule === undefined || !this.mind.identities.length) return
    const rule = this.beforeRule
    this.beforeRule = undefined
    this.changeSafeguards({ rule })
  }
  private limitBranch = (limit: number | null) => {
    if (!this.mind.identities.length || this.safeguards.limit === limit) return
    if (limit !== null && (!Number.isSafeInteger(limit) || limit < 0 || limit > 8)) return
    this.beforeLimit = this.safeguards.limit
    this.changeSafeguards({ limit })
  }
  private undoLimit = () => {
    if (this.beforeLimit === undefined || !this.mind.identities.length) return
    const limit = this.beforeLimit
    this.beforeLimit = undefined
    this.changeSafeguards({ limit })
  }
  private catchNext = (armed: boolean) => {
    this.catching = armed === true && !!this.mind.identities.length
    this.render()
  }
  private belief = (branch: string, limit: number, fresh?: Player, ownApproach = false) => {
    const now = Date.now(),
      { state, identities, bodies } = this.mind
    const linked = new Set(identities.map((i) => i.playerId))
    const members = linked.size
      ? [...linked].map((id) => state.bodies[id]).filter((p): p is Player => !!p)
      : bodies
    const reports = members.map((p) => witness(p, now, state.bodyStatus[p.id] === 'live'))
    // Until every linked hand is located we cannot tell whether an absent
    // fleet is already exposed on this branch.
    if (linked.size > members.length) reports.push({ branch, fresh: false, share: 0, connections: 0 })
    // The new reading must corroborate this division. Counting it as an
    // independent vote would let a repeated report defeat a lost witness.
    if (fresh) reports.push(witness(fresh, now, true))
    const intents: Intent[] = members
      .filter((p) => !!p.fleetId)
      .map((p) => ({
        branch: p.substationId || '',
        fleet: p.fleetId,
        exposed: !home(p) || !!this.sessions.get(p.id)?.record,
      }))
    if (this.approach && !ownApproach) intents.push({ ...this.approach, exposed: true })
    for (const visit of this.missingVisits.values()) intents.push({ ...visit, exposed: true })
    for (const r of this.records) {
      if (!linked.has(r.actor.id) || !r.actor.fleetId || r.actor.substationId !== branch) continue
      // A stopped order with unknown settlement must not immediately
      // free a place. Require a later observation at home after quarantine.
      const later = state.bodies[r.actor.id]
      if (
        r.disposition === 'departed' ||
        (r.disposition === 'unknown' &&
          (!later ||
            !home(later) ||
            later.fleetId !== r.actor.fleetId ||
            (later.observedAt ?? 0) < r.time + 90000))
      )
        intents.push({ branch, fleet: r.actor.fleetId, exposed: true })
    }
    return pressure(branch, reports, intents, limit)
  }
  private sharedHold(actor: Player, latest: Player) {
    const { limit } = this.safeguards
    if (limit === null) return
    if (!actor.substationId || actor.substationId !== latest.substationId) return 'My supply branch changed.'
    return this.belief(actor.substationId, limit, actor).reason
  }
  private update(id: string, values: Partial<CampaignFleet>) {
    this.fleets = { ...this.fleets, [id]: { ...(this.fleets[id] || idle), ...values } }
    this.render()
  }
  private policy = (id: string) => limits(this.policies[id] || {})
  private version(id: string, policy = this.policy(id)) {
    const previous = this.versions.find((v) => v.playerId === id)
    if (previous && JSON.stringify(previous.policy) === JSON.stringify(policy)) return previous
    const time = Date.now()
    const v = { id: id + '.' + time + '.' + this.versions.length, playerId: id, time, policy }
    // Coalesce slider movement, preserving any version used by a forecast.
    const collapse =
      previous && time - previous.time < 1600 && !this.records.some((r) => r.version === previous.id)
    this.versions = [v, ...this.versions.filter((x) => !collapse || x !== previous)].slice(0, 80)
    write('raidVersions', this.versions)
    return v
  }
  private remember(
    s: Session,
    p: Player,
    options: RaidTarget[],
    disposition: Forecast['disposition'],
    reason: string,
    target?: RaidTarget,
  ) {
    const entry = capture(
      p,
      options,
      this.version(s.id, this.context(s.id).policy),
      Math.max(p.height, this.mind.state.height),
      disposition,
      reason,
      this.obligations(s.id),
      target?.planetId,
    )
    const last = this.records.find((r) => r.actor.id === s.id)
    if (
      disposition === 'hold' &&
      last?.disposition === 'hold' &&
      last.reason === reason &&
      last.version === entry.version &&
      entry.time - last.time < 300_000
    )
      return
    if (target) s.record = entry.id
    const all = [entry, ...this.records.filter((r) => r.id !== entry.id)]
    // Waiting on a return outlives the display history, including a reload.
    this.records = all.filter((r, i) => i < 48 || r.disposition === 'departed' || r.disposition === 'unknown')
    if (disposition !== 'hold') write('raidRecords', this.records)
    else if (!this.holdsQueued) {
      // All waiting patrols can observe the same sweep in one turn. Flush
      // those forecasts together. A commitment is always stored immediately.
      this.holdsQueued = true
      queueMicrotask(() => {
        this.holdsQueued = false
        write('raidRecords', this.records)
      })
    }
  }
  private amend(s: Pick<Session, 'record'>, change: (record: Forecast) => Forecast) {
    if (!s.record) return
    this.records = this.records.map((r) => (r.id === s.record ? change(r) : r))
    write('raidRecords', this.records)
  }
  private configure = (id: string, patch: Partial<RaidPolicy>) => {
    const next = limits({ ...this.policy(id), ...patch })
    if (JSON.stringify(next) === JSON.stringify(this.policy(id))) return
    if (this.sessions.has(id)) this.stop(id)
    this.policies = { ...this.policies, [id]: next }
    this.version(id)
    write('raidPolicy', this.policies)
    const p = this.mind.state.bodies[id],
      f = this.fleets[id]
    if (p && f?.targets.length) this.update(id, { targets: rankTargets(p, f.targets, this.context(id)) })
    else this.render()
  }
  private obligations(id: string) {
    const held = obligations(id)
    const temporary = this.sessions.get(id)?.scope?.reserve ?? 0
    // Keep the greater of the fleet floor and this short-lived floor, then
    // add independent guild pledges. Never write it to a standing policy.
    held.watts += Math.max(0, temporary - (this.policy(id).reserveWatts ?? 0))
    return held
  }
  private context(id: string): RaidContext {
    const { bodies, identities, memories } = this.mind
    const avoid = [...this.sessions.values()].flatMap((s) => (s.id !== id && s.reserved ? [s.reserved] : []))
    if (this.approach && this.approach.id !== id) avoid.push(this.approach.planet)
    for (const visit of this.missingVisits.values()) avoid.push(visit.planet)
    for (const [planet, until] of this.uncertain) {
      if (Date.now() >= until) this.uncertain.delete(planet)
      else avoid.push(planet)
    }
    const owner = identities.find((i) => i.playerId === id)
    // A temporary instinct can only narrow the fleet’s standing limits.
    // A forecast remembers exactly the limits in force for that departure.
    const session = this.sessions.get(id)
    const policy = this.policy(id)
    if (session?.scope) {
      policy.risk = Math.min(policy.risk, session.scope.risk ?? 100)
      policy.minOre = Math.max(policy.minOre, session.scope.minOre ?? 1)
    }
    if (session?.line) policy.risk = Math.min(policy.risk, this.war!.ceiling)
    return {
      bodies,
      identities,
      memories,
      lessons: this.lessons,
      guarded: this.guarded(),
      policy,
      withdraw: !!(this.sessions.get(id)?.line && this.war?.exit),
      avoid,
      obligations: this.obligations(id),
      unavailable: owner && canPatrol(owner) ? undefined : 'I lack authority to direct this fleet.',
      now: Date.now(),
    }
  }

  // A tagged sweep can hand one reservation to the existing sortie runner.
  // This controller never sends a guarded move. The reservation immediately
  // counts against ordinary patrols while sortie acquires its own locks.
  private reserveApproach = (
    p: Player,
    t: RaidTarget,
    tag: string,
    after: number,
    terms: { risk: number; minOre: number; reserve: number },
  ) => {
    const { id } = p
    const sweep = this.fleets[id]
    const address = this.mind.identities.find((i) => i.playerId === id)?.address
    const now = Date.now()
    if (
      !address ||
      this.approach ||
      this.war?.active ||
      this.catching ||
      !Number.isSafeInteger(after) ||
      !Number.isSafeInteger(terms.reserve) ||
      terms.reserve < 25 ||
      !Number.isSafeInteger(terms.risk) ||
      terms.risk < 0 ||
      terms.risk > 100 ||
      !Number.isSafeInteger(terms.minOre) ||
      terms.minOre < 1 ||
      terms.minOre > 1000000 ||
      !tag.startsWith('ambush.') ||
      sweep?.tag !== tag ||
      sweep.phase !== 'idle' ||
      sweep.enabled ||
      !sweep.searchedAt ||
      sweep.searchedAt < after ||
      !t.observedAt ||
      t.observedAt < sweep.searchedAt ||
      t.observedAt > now ||
      now - t.observedAt >= 90000 ||
      !t.guildId ||
      this.mind.identities.some(
        (i) => i.playerId === t.ownerId || i.guildId === t.guildId || i.planetId === t.planetId,
      ) ||
      !sweep.targets.some(
        (v) =>
          v.planetId === t.planetId &&
          v.ownerId === t.ownerId &&
          v.guildId === t.guildId &&
          v.guarded &&
          !v.away &&
          !v.occupied &&
          v.shield === 25 &&
          v.cannons === 0 &&
          v.escorts === 0 &&
          v.guard?.layer === 'land' &&
          v.guard.hp === 6 &&
          v.observedAt === t.observedAt &&
          v.guard &&
          v.guard.ship === t.guard?.ship &&
          v.guard.fleet === t.guard.fleet,
      )
    )
      return
    this.returns.invalidate()
    const current = this.warRow(id)
    if (
      current.hold ||
      !current.targets.some(
        (v) => v.planetId === t.planetId && v.ownerId === t.ownerId && v.blocked === 'Command Ship on station',
      )
    )
      return
    const chain = this.mind.state.chainId
    const destination = { ownerId: t.ownerId, planetId: t.planetId, name: t.name }
    const claim = { id, fleet: p.fleetId, branch: p.substationId || '', planet: t.planetId }
    this.approach = claim
    this.update(id, { tag: undefined, searchedAt: undefined })
    let released = false
    const release = (uncertain: boolean, visit?: Visit) => {
      if (released) return
      released = true
      if (uncertain) this.missingVisits.set(id, { ...claim, until: Date.now() + 90000 })
      if (this.approach === claim) this.approach = undefined
      if (!uncertain && visit && this.returns.keep(chain, id, destination, visit)) this.render()
    }
    const check = (actor: Player, seen: RaidTarget, away: boolean) => {
      if (
        this.approach !== claim ||
        this.mind.state.chainId !== chain ||
        this.sessions.has(id) ||
        this.war?.active ||
        this.catching ||
        actor.id !== id ||
        actor.fleetId !== claim.fleet ||
        actor.guildId !== p.guildId ||
        actor.planetId !== p.planetId ||
        (actor.substationId || '') !== claim.branch ||
        this.mind.state.bodyStatus[id] !== 'live' ||
        !this.mind.identities.some(
          (i) => i.playerId === id && i.address === address && i.guildId === p.guildId && canPatrol(i),
        ) ||
        seen.planetId !== claim.planet ||
        seen.ownerId !== t.ownerId ||
        seen.guildId !== t.guildId ||
        this.records.some(
          (r) =>
            (r.disposition === 'unknown' || r.disposition === 'departed') &&
            (r.actor.fleetId === claim.fleet || r.destination === claim.planet),
        )
      )
        return
      if (!away) this.returns.invalidate()
      const ctx = this.context(id)
      const local = limits(read<Record<string, RaidPolicy> | null>('raidPolicy', null)?.[id])
      const memory = this.mind.protection ? this.mind.protection() : ctx.memories
      const { limit } = this.safeguards
      if (
        !memory ||
        terms.minOre < Math.max(local.minOre, ctx.policy.minOre) ||
        terms.risk > Math.min(local.risk, ctx.policy.risk) ||
        terms.reserve < Math.max(local.reserveWatts || 0, ctx.policy.reserveWatts || 0) ||
        !(actor.capacity - actor.load >= terms.reserve + (ctx.obligations?.watts ?? 0)) ||
        protectHome(actor, ctx.policy, ctx.obligations) ||
        instinctHold(this.safeguards.rule, actor) ||
        councilHold(actor) ||
        (!away &&
          (raidHold(actor, ctx.policy, ctx.obligations) ||
            (limit !== null && this.belief(claim.branch, limit, actor, true).reason)))
      )
        return
      const ranked = rankTargets(actor, [seen], { ...ctx, memories: memory })[0]
      if (
        ranked.blocked === 'Command Ship on station' &&
        ranked.ore >= terms.minOre &&
        ranked.risk >= 0 &&
        ranked.risk <= terms.risk
      )
        return ranked.risk
    }
    return { check, release }
  }

  // Check the current link after each asynchronous observation. A stopped
  // scout cannot dispatch an order, even if a new session began on that body.
  private body(s: Session) {
    const { state, identities } = this.mind
    const p = state.bodies[s.id]
    if (
      s.abort.signal.aborted ||
      (s.scope?.permits && !s.scope.permits()) ||
      Date.now() >= s.expiresAt ||
      (p?.observedAt != null && (Date.now() - p.observedAt > 90_000 || Date.now() < p.observedAt)) ||
      this.sessions.get(s.id) !== s ||
      !this.sameFleet(s, p) ||
      state.bodyStatus[s.id] !== 'live' ||
      !identities.some(
        (i) =>
          i.playerId === s.id &&
          i.address === s.address &&
          (i.guildId === undefined || i.guildId === p.guildId) &&
          (!i.wallet || !!p.observedAt) &&
          (!this.fleets[s.id]?.enabled || canPatrol(i)),
      )
    )
      return
    return p
  }
  private sameFleet(s: Session, p?: Player) {
    return p?.id === s.id && p.planetId === s.home && p.fleetId === s.fleet
  }
  private current(s: Session) {
    const body = this.body(s)
    if (!body) throw Error('Detached')
    return body
  }
  private busy(id: string) {
    return !!this.mind.tasks[id] || this.mind.assembly.frames.some((f) => f.owner.id === id)
  }
  private stop = (id: string, reason = 'Standing orders withdrawn.') => {
    const s = this.sessions.get(id)
    if (this.fleets[id]?.enabled && reason !== 'Standing orders withdrawn.' && this.mind.identities.length) {
      const body = this.mind.state.bodies[id]
      this.mind.notify((body?.planetName || body?.name || id) + ' · ' + reason)
    }
    this.sessions.delete(id)
    if (s?.line) {
      s.line.finished = Date.now()
      if (s.line.phase !== 'returned' && s.line.phase !== 'held') {
        s.line.phase = s.record ? 'unresolved' : 'held'
        s.line.reason = reason
        this.breakWar(reason)
      }
      this.disperse()
      this.endWar()
    }
    if (s?.reserved && s.record) this.uncertain.set(s.reserved, Date.now() + 90_000)
    if (s) this.amend(s, (r) => ({ ...r, disposition: 'unknown', reason }))
    s?.abort.abort()
    this.update(id, {
      enabled: false,
      phase: 'stopped',
      reason,
      expiresAt: undefined,
      reserved: undefined,
      retryAt: undefined,
    })
  }
  private stopAll = () => {
    this.approach = undefined
    if (this.war?.active) this.breakWar('Orders withdrawn.')
    if (this.catching) this.catchNext(false)
    for (const id of [...this.sessions.keys()]) this.stop(id)
  }

  private stopTagged = (id: string, tag: string) => {
    if (tag && this.sessions.get(id)?.scope?.tag === tag) this.stop(id)
  }
  private start = (id: string, scope?: PatrolScope) => this.begin(id, true, scope)
  private scout = (id: string, small = false) => this.begin(id, false, undefined, undefined, small)
  private scoutTagged = (id: string, small: boolean, tag: string) =>
    this.begin(id, false, { tag, until: Date.now() + 90_000, reserve: 0 }, undefined, small)
  private begin(id: string, enabled: boolean, scope?: PatrolScope, line?: WarLine, small = false) {
    if (this.war?.active && this.war.reserve === id) return
    if (this.sessions.has(id) || this.approach?.id === id || this.missingVisits.has(id)) return
    if (
      scope !== undefined &&
      (!scope ||
        typeof scope.tag !== 'string' ||
        !scope.tag.trim() ||
        !Number.isSafeInteger(scope.until) ||
        scope.until <= Date.now() ||
        !Number.isFinite(scope.reserve) ||
        scope.reserve < 0 ||
        (scope.permits !== undefined && (typeof scope.permits !== 'function' || !scope.permits())) ||
        (scope.risk !== undefined && (!Number.isSafeInteger(scope.risk) || scope.risk < 0 || scope.risk > 100)) ||
        (scope.minOre !== undefined &&
          (!Number.isSafeInteger(scope.minOre) || scope.minOre < 1 || scope.minOre > 1_000_000)))
    )
      return
    const { state, identities } = this.mind
    const p = state.bodies[id],
      owner = identities.find((i) => i.playerId === id)
    if (!owner || !p || p.id !== id || state.bodyStatus[id] !== 'live')
      return this.stop(id, 'I need a clear signal from this body.')
    if (enabled && !canPatrol(owner)) return this.stop(id, 'This body cannot direct a full raid.')
    if (enabled && !home(p)) return this.stop(id, 'Bring this fleet home before giving it standing orders.')
    const s: Session = {
      id,
      address: owner.address,
      fleet: p.fleetId,
      home: p.planetId,
      abort: new AbortController(),
      scope: scope && { ...scope },
      line,
      reserved: line?.target.planetId,
      misses: 0,
      small,
      expiresAt: Math.min(
        scope?.until ?? Infinity,
        Date.now() + (enabled ? this.policy(id).patrolMinutes! * 60_000 : 90_000),
      ),
    }
    const expiration = setTimeout(() => {
      if (this.sessions.get(id) !== s) return
      if (s.scope && !s.record) this.stop(id)
      else this.stop(id, enabled ? 'My patrol ended. Check any fleet still away.' : 'This sweep faded.')
    }, s.expiresAt - Date.now())
    s.abort.signal.addEventListener('abort', () => clearTimeout(expiration), { once: true })
    this.sessions.set(id, s)
    this.update(id, {
      enabled,
      phase: 'scouting',
      reason: line ? 'Verifying the traced approach.' : 'Listening for exposed worlds.',
      reserved: s.reserved,
      target: undefined,
      since: undefined,
      tag: s.scope?.tag,
      searchedAt: undefined,
      retryAt: undefined,
      expiresAt: enabled ? s.expiresAt : undefined,
    })
    void this.run(s, enabled).catch(() => {
      if (!s.abort.signal.aborted && !s.record && s.scope?.permits && !s.scope.permits()) return this.stop(id)
      if (!s.abort.signal.aborted) this.stop(id, 'The signal broke. I stopped before issuing another order.')
    })
  }

  private async candidates(s: Session) {
    const { id } = s
    while (true) {
      const p = this.current(s)
      // A rival-only search depends on the issuing guild. Share the public
      // measurements, never a policy, decision or authorization.
      const group = (p.guildId ?? p.id) + (s.small ? '/small' : '')
      const prior = this.searches.get(group)
      const now = Date.now()
      if (prior && (prior.pending || prior.retryAt > now)) {
        s.sweep = prior
        const rows = await prior.result
        if (this.current(s).guildId !== p.guildId) continue
        return rankTargets(this.current(s), rows, this.context(id))
      }
      // Bound work across different guilds too. A waiting listener rejoins
      // the newest promise before attempting to open a scan of its own.
      this.searchStarts = this.searchStarts.filter((at) => now - at < 30_000)
      if (this.searching >= 2 || this.searchStarts.length >= 2) {
        await pause(s, this.searchStarts.length >= 2 ? Math.max(1, this.searchStarts[0] + 30_000 - now) : 2000)
        continue
      }
      this.update(id, { phase: 'scouting', reason: 'Weighing ore against defenses.', retryAt: undefined })
      this.searching++
      this.searchStarts.push(now)
      const pass = (prior?.pass ?? -1) + 1
      const sweep: Sweep = {
        started: now,
        small: s.small,
        pass,
        page: prior?.more ? prior.page + 1 : 1,
        more: false,
        pending: true,
        failed: false,
        retryAt: now + 60_000,
        result: Promise.resolve([]),
      }
      this.searches.set(group, sweep)
      const active = () =>
        [...this.sessions.values()].some((other) => {
          const member = this.body(other)
          return member && (member.guildId ?? member.id) + (other.small ? '/small' : '') === group
        })
      sweep.result = Promise.resolve(findTargets(p, { ...this.context(id), survey: { cursor: sweep, active } }))
        .catch(() => {
          // Missing readings authorize no move. One failed survey should not
          // produce a separate alert or a flurry of retries from every body.
          sweep.failed = true
          sweep.retryAt = Date.now() + 120_000
          return []
        })
        .finally(() => {
          this.searching--
          sweep.pending = false
          if (!active() && this.searches.get(group) === sweep) this.searches.delete(group)
        })
    }
  }

  // Surface scans include the occupants of each slot. Bound fresh home and
  // destination checks too, independently of the number of reserved routes.
  private async check<T>(s: Session, read: () => Promise<T>) {
    while (this.checking >= 2) await pause(s, 500)
    this.current(s)
    this.checking++
    try {
      return await read()
    } finally {
      this.checking--
    }
  }

  private async run(s: Session, enabled: boolean) {
    const { id } = s
    if (!enabled) {
      const targets = await this.candidates(s)
      const p = this.current(s)
      this.remember(
        s,
        p,
        targets,
        'scan',
        targets.find((t) => !t.blocked)?.reason || 'No suitable target in reach.',
      )
      this.sessions.delete(id)
      s.abort.abort()
      this.update(id, {
        phase: 'idle',
        searchedAt: s.sweep?.failed ? undefined : s.sweep?.started,
        targets,
        reason: s.sweep?.failed
          ? 'I could not verify the sweep.'
          : targets.find((t) => !t.blocked)?.reason || 'No suitable target in reach.',
      })
      return
    }
    // A second tab cannot take command of the same fleet or approach a
    // reserved planet. Locks end with the session, even on page close.
    await navigator.locks.request('echo.fleet.' + s.fleet, { ifAvailable: true }, async (lock) => {
      if (s.abort.signal.aborted) return
      if (!lock) return this.stop(id, 'This fleet is already following a plan.')
      if (s.line) return this.bound(s, s.line)
      while (!s.abort.signal.aborted) {
        const p = this.current(s)
        if (!home(p)) return this.stop(id, 'My fleet has left home. I need a fresh plan.')
        const hold = this.busy(id)
          ? 'Finishing another order.'
          : raidHold(p, this.policy(id), this.obligations(id)) || councilHold(p)
        if (hold) {
          this.remember(s, p, [], 'hold', hold)
          this.update(id, { phase: 'holding', reason: hold, retryAt: Date.now() + 12_000 })
          await pause(s, 12_000)
          continue
        }
        // A sibling may have claimed a destination while this scan ran.
        // Re-rank and reserve synchronously, before yielding another turn.
        const readings = await this.candidates(s)
        const targets = rankTargets(this.current(s), readings, this.context(id))
        this.update(id, { targets, retryAt: undefined })
        const target = targets.find((t) => !t.blocked)
        if (!target) {
          const reason = s.sweep?.failed
            ? 'The survey lost its signal. I will wait.'
            : targets[0]?.blocked || 'No suitable world. I’ll listen again.'
          this.remember(s, this.current(s), targets, 'hold', reason)
          const wait = Math.max(75_000 * 2 ** Math.min(2, s.misses++), (s.sweep?.retryAt ?? 0) - Date.now())
          this.update(id, {
            phase: 'holding',
            reason,
            retryAt: Date.now() + wait,
          })
          await pause(s, wait)
          continue
        }
        s.misses = 0
        s.reserved = target.planetId
        this.update(id, { reserved: target.planetId, reason: 'Rechecking the approach to ' + target.name + '.' })
        await navigator.locks.request(
          'echo.world.' + target.planetId,
          { ifAvailable: true },
          async (reservation) => {
            this.current(s)
            if (!reservation)
              return this.update(id, { phase: 'holding', reason: 'Another fleet is already on that course.' })
            await this.depart(s, target)
          },
        )
        s.reserved = undefined
        if (!s.abort.signal.aborted) {
          this.update(id, { reserved: undefined })
          await pause(s, 30_000)
        }
      }
    })
  }

  private changed(t: RaidTarget, next: RaidTarget | null) {
    return (
      !next ||
      t.ownerId !== next.ownerId ||
      t.planetId !== next.planetId ||
      t.guildId !== next.guildId ||
      t.away !== next.away ||
      !!next.guarded ||
      !!next.partialSurface ||
      (next.escorts ?? 0) > (t.escorts ?? 0) ||
      next.cannons > t.cannons ||
      next.ore < t.ore
    )
  }
  private async depart(s: Session, target: RaidTarget) {
    const { id } = s
    this.current(s)
    const [actorRead, worldRead] = await this.check(s, () =>
      Promise.allSettled([
        readPlayer(id, s.line && this.war && this.packs.has(this.war) ? { requireKnownOre: true } : undefined),
        recheckTarget(this.current(s), target, this.context(id)),
      ]),
    )
    const latest = this.current(s)
    if (actorRead.status !== 'fulfilled' || worldRead.status !== 'fulfilled')
      return this.stop(id, 'I lost the approach. I held my fleet at home.')
    const actor = actorRead.value,
      world = worldRead.value
    if (!this.sameFleet(s, actor) || !home(actor) || !home(latest))
      return this.stop(id, 'My fleet is out of position. Check its course.')
    if (!world || world.ownerId !== target.ownerId || world.planetId !== target.planetId) {
      this.update(id, { phase: 'holding', reason: 'The target changed. I held my fleet at home.' })
      return
    }
    const ctx = this.context(id)
    // A drawn instruction contains exactly one destination per fleet.
    // Other worlds do not become implicit fallbacks after a new sweep.
    const readings = s.line
      ? [world]
      : this.fleets[id].targets.map((t) => (t.planetId === world.planetId ? world : t))
    const targets = rankTargets(actor, readings, ctx)
    const fresh = targets.find((t) => t.planetId === world.planetId)!
    const hold =
      (s.line &&
        (this.changed(target, world) || world.shield > target.shield) &&
        'The defense or its stores changed.') ||
      world.blocked ||
      fresh.blocked ||
      (actor.guildId !== latest.guildId && 'My guild changed. I need a new sweep.') ||
      (actor.observedAt != null &&
        (Date.now() - actor.observedAt > 90_000 || Date.now() < actor.observedAt) &&
        'My home reading faded.') ||
      (targets.find((t) => !t.blocked)?.planetId !== fresh.planetId &&
        'A different opening now leads. I will scan again.') ||
      raidHold(latest, ctx.policy, ctx.obligations) ||
      instinctHold(this.safeguards.rule, actor) ||
      instinctHold(this.safeguards.rule, latest) ||
      councilHold(actor) ||
      councilHold(latest) ||
      this.sharedHold(actor, latest) ||
      (this.busy(id) && 'Finishing another order.')
    if (hold) {
      this.remember(s, actor, targets, 'hold', hold)
      this.update(id, { phase: 'holding', reason: hold, targets })
      return
    }
    if (s.line) {
      await this.rendezvous(s.line)
      const now = this.current(s)
      const gate = this.context(id)
      const veto =
        this.war!.exit ||
        ((!this.packAllows(s, actor, fresh, 'depart') || !this.packAllows(s, now, fresh, 'depart')) &&
          'My pack has changed.') ||
        (!this.guardReady(this.war!) && 'I lost my reserve.') ||
        ((!home(now) ||
          this.busy(id) ||
          actor.guildId !== now.guildId ||
          !actor.powerVerified ||
          !Number.isSafeInteger(actor.charge) ||
          actor.charge < 0 ||
          !actor.observedAt ||
          Date.now() - actor.observedAt > 90000) &&
          'My home reading changed.') ||
        rankTargets(actor, [world], gate)[0]?.blocked ||
        raidHold(now, gate.policy, gate.obligations) ||
        instinctHold(this.safeguards.rule, actor) ||
        instinctHold(this.safeguards.rule, now) ||
        councilHold(actor) ||
        councilHold(now) ||
        this.sharedHold(actor, now)
      if (veto) return this.stop(id, veto)
    }
    if (this.catching) {
      this.catching = false
      this.caught = {
        home: actor.planetName || actor.name || 'Home',
        destination: fresh.name,
        snapshot: reading(actor),
        at: Date.now(),
      }
      const reason = 'I caught the departure for ' + fresh.name + '. My fleet stayed home.'
      this.remember(s, actor, targets, 'hold', reason)
      this.stop(s.id, reason)
      return
    }
    // Do not yield between checking the shared limit and recording the
    // commitment. A sibling may finish its independent inspection this turn.
    const since = Math.max(this.mind.state.height, actor.height)
    this.remember(s, actor, targets, 'departed', fresh.reason, fresh)
    if (s.line) {
      s.line.record = s.record
      s.line.phase = 'outbound'
    }
    this.update(id, { phase: 'departing', reason: fresh.reason, target: fresh, targets, since })
    if (!(await this.send(s, 'move', fresh.planetId, 'Raiding ' + fresh.name, fresh))) return
    this.update(id, { phase: 'raiding', reason: 'Listening for a signal from ' + fresh.name + '.' })
    await this.observe(s, fresh, Math.max(since, (s.departure ?? 0) - 1))
  }

  private async send(
    s: Session,
    kind: 'move' | 'completeRaid',
    planetId: string,
    description: string,
    target: RaidTarget,
  ) {
    this.current(s)
    const inspected = this.context(s.id)
    const stillAuthorized = () => {
      const p = this.body(s) // Includes the captured watch, its clock and its scope.
      if (!p) return false
      if (kind === 'move' && planetId === s.home) return true
      if (s.line && (!this.war?.active || this.war.exit || !this.guardReady(this.war))) return false
      if (!this.packAllows(s, p, target, kind === 'completeRaid' ? 'seize' : 'depart')) return false
      if (kind === 'move') this.returns.invalidate()
      const ctx = this.context(s.id)
      // Re-read pins here. A different tab may have added a friend while
      // this one was waiting for an order, before its storage event arrived.
      const latest = this.mind.protection ? this.mind.protection() : ctx.memories
      if (!latest || target.planetId !== planetId || ctx.unavailable || ctx.avoid.includes(planetId)) return false
      ctx.memories = latest
      if (protectedWorld(p, target, ctx) || protectHome(p, ctx.policy, ctx.obligations)) return false
      if (kind === 'completeRaid') {
        return (
          p.fleetLocation === planetId &&
          p.fleetStatus === 'away' &&
          !p.visitor &&
          p.powerVerified !== false &&
          ctx.policy.risk === inspected.policy.risk &&
          ctx.policy.minOre === inspected.policy.minOre
        )
      }
      // The departure already occupies its supply-branch slot.
      return (
        !rankTargets(p, [target], ctx)[0]?.blocked &&
        !raidHold(p, ctx.policy, ctx.obligations) &&
        !instinctHold(this.safeguards.rule, p) &&
        !councilHold(p)
      )
    }
    const result = await this.execute({ kind, planetId }, description, s.id, s.abort.signal, stillAuthorized)
    this.current(s)
    // The activity runner refreshes the owner on every confirmed order.
    if (result?.status === 'confirmed') {
      if (kind === 'move' && planetId !== s.home) {
        s.departure = result.height
        this.amend(s, (r) => ({ ...r, departureHeight: result.height }))
      }
      return true
    }
    if (
      kind === 'move' &&
      planetId !== s.home &&
      (result?.status === 'busy' || (result?.status === 'rejected' && result.refused))
    ) {
      // Only an unsent or definitely refused departure can release a slot.
      // A failed completion or recall leaves the earlier departure intact.
      this.amend(s, (r) => ({
        ...r,
        disposition: 'hold',
        reason: 'This departure was refused. I have no return to count.',
      }))
      s.record = undefined
    }
    this.mind.refresh(s.id)
    // Never replay a failed or indeterminate instruction. Only the player
    // can resume after reviewing the fleet's actual position.
    this.stop(
      s.id,
      result?.status === 'rejected'
        ? 'The fleet refused the order. I stopped.'
        : result?.status === 'busy'
          ? 'Another order reached this body first. I stopped.'
          : 'No clear answer. I stopped without repeating the order.',
    )
    return false
  }

  private async observe(s: Session, target: RaidTarget, since: number) {
    const { id } = s
    let unclear = 0,
      returning = false
    while (!s.abort.signal.aborted) {
      await pause(s, 10_000)
      const { p, ctx, step } = await this.check(s, async () => {
        const p = this.current(s),
          ctx = this.context(id)
        let step = await inspectRaid(p, target, since, ctx)
        if (s.line && step.action === 'finish' && !returning && !this.war?.exit) {
          // The visitor now occupying the world is our own expedition.
          // Verify its exact place again after reading the defending fleet.
          const defense = await recheckTarget(p, target, ctx).catch(() => null)
          this.current(s)
          if (this.changed(target, defense)) this.breakWar('The opposing fleet or its stores changed.')
          step = await inspectRaid(p, target, since, this.context(id))
        }
        return { p, ctx, step }
      })
      const latest = this.current(s)
      if (step.action === 'won' || step.action === 'lost' || step.action === 'withdrew') {
        this.learn(s, target, step.action, step.ore, step.reason, step.height, step.homeLoss)
        return
      }
      if (s.line && (step.action === 'unknown' || step.action === 'recall')) this.breakWar(step.reason)
      const acting = step.action === 'finish' || step.action === 'recall'
      // Movement costs no charge. The reading must still be valid, and
      // power, command hull and both ends of the route must still agree.
      const moved =
        latest.fleetLocation !== target.planetId ||
        latest.fleetStatus !== 'away' ||
        (s.line &&
          (!latest.powerVerified ||
            !Number.isSafeInteger(latest.charge) ||
            latest.charge < 0 ||
            !(latest.capacity > 0 && latest.load <= latest.capacity) ||
            !latest.structs.some(
              (h) => h.locationId === s.fleet && h.type === 1 && h.online && h.built && h.hp > 0,
            )))
      if (s.line && acting && moved) this.breakWar('I cannot verify one of my fleets.')
      if (returning || step.action === 'unknown' || (acting && moved)) {
        if (++unclear >= 3) return this.stop(id, 'No clear raid report. I stopped without repeating the order.')
        this.update(id, { reason: 'Waiting for the raid report.' })
        this.mind.refresh(id)
        continue
      }
      unclear = 0
      if (step.action === 'wait' || this.busy(id)) {
        this.update(id, { reason: this.busy(id) ? 'Finishing another order.' : step.reason })
        continue
      }
      // A new ally, visitor or threshold may have arrived mid-inspection.
      // Re-evaluate on the next sweep before committing to a final action.
      if (
        step.action === 'finish' &&
        (latest.visitor ||
          latest.guildId !== p.guildId ||
          ctx.memories !== this.mind.memories ||
          ctx.identities !== this.mind.identities ||
          JSON.stringify(this.obligations(id)) !== JSON.stringify(ctx.obligations) ||
          latest.load !== p.load ||
          latest.capacity !== p.capacity ||
          latest.powerVerified === false ||
          latest.ore !== p.ore ||
          latest.refine?.progress !== p.refine?.progress ||
          this.context(id).policy.risk !== ctx.policy.risk ||
          this.context(id).policy.minOre !== ctx.policy.minOre)
      )
        continue
      if (s.line && step.action === 'finish' && !this.packAllows(s, latest, target, 'seize'))
        this.breakWar('My pack has changed. I am coming home.')
      const recall = step.action === 'recall' || !!(s.line && this.war?.exit)
      if (!recall && step.action !== 'finish') return this.stop(id, 'I lost track of this raid.')
      if (s.line) s.line.phase = 'returning'
      this.update(id, {
        phase: recall ? 'recalling' : 'finishing',
        reason: (s.line && this.war?.exit) || step.reason,
      })
      if (
        !(await this.send(
          s,
          recall ? 'move' : 'completeRaid',
          recall ? s.home : target.planetId,
          recall ? 'Recalling my fleet' : 'Completing the raid on ' + target.name,
          target,
        ))
      )
        return
      returning = true
    }
  }
  // The original watch has no remaining authority. A later look can
  // identify a matching return, but it must not retry, recall or re-arm.
  private listenWar = async (id: string) => {
    const line = this.war?.lines.find((l) => l.id === id)
    if (line?.record && line.phase === 'unresolved') await this.listenReturn(line.record)
  }
  private listenReturn = async (key: string) => {
    const record = this.records.find((r) => r.id === key)
    if (!record || record.disposition !== 'unknown' || this.resolving.has(key)) return false
    const id = record.actor.id
    const owner = this.mind.identities.find((i) => i.playerId === id)
    const target = record.options.find((t) => t.planetId === record.destination)
    const run = this.war
    const line = run?.lines.find((l) => l.record === key)
    if (
      !owner ||
      !target ||
      !record.departureHeight ||
      !Number.isSafeInteger(record.departureHeight) ||
      record.departureHeight < record.height ||
      (line &&
        (line.phase !== 'unresolved' ||
          line.listening ||
          line.id !== id ||
          line.target.planetId !== record.destination)) ||
      this.sessions.has(id)
    )
      return false
    const linked = () =>
      (!line || this.war === run) &&
      !this.sessions.has(id) &&
      this.resolving.has(key) &&
      this.records.includes(record) &&
      this.mind.identities.some((i) => i.playerId === id && i.address === owner.address) &&
      this.mind.state.bodyStatus[id] === 'live'
    if (line) line.listening = true
    this.resolving.add(key)
    this.render()
    try {
      const p = await readPlayer(id)
      if (
        !linked() ||
        p.id !== id ||
        p.fleetId !== record.actor.fleetId ||
        p.planetId !== record.actor.planetId ||
        !home(p) ||
        !p.observedAt ||
        p.observedAt < record.time ||
        Date.now() - p.observedAt > 90000 ||
        Date.now() < p.observedAt
      )
        return false
      const since = Math.max(record.height, record.departureHeight - 1)
      const result = await inspectRaid(p, target, since)
      if (
        !linked() ||
        !Number.isSafeInteger(result.height) ||
        !result.height ||
        result.height <= since ||
        !Number.isSafeInteger(p.height) ||
        p.height < result.height ||
        (result.action !== 'won' && result.action !== 'lost' && result.action !== 'withdrew') ||
        !Number.isSafeInteger(result.ore) ||
        result.ore < 0 ||
        this.records.some(
          (r) =>
            r !== record &&
            r.actor.fleetId === p.fleetId &&
            (r.report?.height === result.height ||
              (r.destination === record.destination &&
                r.time >= record.time &&
                r.disposition !== 'hold' &&
                r.disposition !== 'scan' &&
                r.height < result.height!)),
        )
      )
        return false
      this.recordReturn(
        id,
        record.id,
        p,
        target,
        result.action,
        result.ore,
        result.reason,
        result.height,
        result.homeLoss,
      )
      if (line) {
        line.phase = 'returned'
        line.reason = result.reason
        line.finished = Date.now()
      }
      return true
    } catch {
      return false
    } finally {
      if (line) {
        line.listening = false
        if (line.phase === 'unresolved') line.reason = 'Still waiting for a matching return.'
      }
      this.resolving.delete(key)
      this.render()
    }
  }
  private recordReturn(
    id: string,
    record: string | undefined,
    player: Player,
    target: RaidTarget,
    outcome: RaidLesson['outcome'],
    ore: number,
    reason: string,
    eventHeight?: number,
    homeLoss?: number,
  ) {
    const height = eventHeight ?? this.mind.state.height
    this.lessons = [{ target, playerId: id, height, outcome, ore }, ...this.lessons].slice(0, 120)
    this.amend({ record }, (r) =>
      review(r, player, {
        outcome,
        ore,
        homeLoss,
        height: eventHeight,
        nextRisk: rankTargets(r.actor, [target], this.context(id))[0].risk,
      }),
    )
    write('raidLessons', this.lessons)
    this.mind.save({
      id: 'raid.' + id + '.' + height,
      playerId: id,
      planetId: target.planetId,
      structId: '',
      height,
      time: new Date().toISOString(),
      label: outcome === 'won' ? 'Raid won' : outcome === 'lost' ? 'Raid lost' : 'Fleet withdrawn',
      detail: target.name + ' · ' + reason,
    })
    this.mind.refresh(id)
  }
  private learn(
    s: Session,
    target: RaidTarget,
    outcome: RaidLesson['outcome'],
    ore: number,
    reason: string,
    eventHeight?: number,
    homeLoss?: number,
  ) {
    const { id } = s
    this.recordReturn(id, s.record, this.current(s), target, outcome, ore, reason, eventHeight, homeLoss)
    if (s.line) {
      s.line.phase = 'returned'
      s.line.reason = reason
      if (outcome !== 'won') this.breakWar(reason)
    }
    s.record = undefined
    const targets = rankTargets(this.current(s), this.fleets[id].targets, this.context(id))
    this.update(id, { phase: 'holding', reason, targets, target: undefined, since: undefined })
  }
}

export function useCampaign(mind: Source, execute: Execute) {
  const [, render] = useReducer((n: number) => n + 1, 0)
  const [controller] = useState(() => new CampaignController(mind, execute, render))
  useLayoutEffect(() => controller.sync(mind, execute))
  useLayoutEffect(() => {
    function changed(e: StorageEvent) {
      if (!e.key || guardedKey(e.key)) {
        controller.invalidateReturns()
        render()
        return
      }
      if (e.key === 'echo.' + principleKey) render()
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [controller])
  useLayoutEffect(() => () => controller.close(), [controller])
  return controller.view()
}
export type Campaign = ReturnType<typeof useCampaign>
