import type { Mind } from './model'
import type { Player } from './network'
import { CHAIN, type Identity } from './orders/protocol'
import { checkPermission } from './orders/messages'
import { readPledges, reserveFor } from './collective'
import { productionLimit } from './conductor'
import { jobTone, locations } from './perception'
import { condition, type DutyScope } from './energy'
import { rig, wakeBlocked, type Rig } from './energy-path'

// Perception, including rehearsal and the missing hand, supplies no targets.
// Only this press can use the captured choices. A copied or released scope is inert.
export type ReachScope = Readonly<{ ids: readonly string[]; reason: string }>
type Choice = {
  key: Rig
  id: string
  until: number
  score: number
  permits: NonNullable<DutyScope['permits']>
}
type Press = { at: number; key: Rig | 'both'; reserve: number; base: number; workers?: number; choices: Choice[] }
type Narrow = { id?: string; reserve: number; workers: number }
const presses = new WeakMap<ReachScope, Press>()

function production(verb: string) {
  switch (verb.toLowerCase()) {
    case 'both':
      return 'both'
    case 'extract':
    case 'mine':
      return 'mine'
    case 'refine':
      return 'refine'
  }
}

function blocked(m: Mind, live: boolean) {
  if (
    live !== true ||
    m.preview ||
    !m.own ||
    !m.identity ||
    !m.identities.some((i) => i.playerId === m.identity?.playerId && i.address === m.identity.address) ||
    m.state.chainId !== CHAIN ||
    !navigator.locks?.request
  )
    return 'I can sense these hands only.'
  if (m.conductor.active) return 'The chorus already guides my hands.'
  if (m.afterTurn?.active) return 'I am waiting for this turn to end.'
  const { reserve, workers } = m.conductor.options
  if (!Number.isSafeInteger(reserve) || reserve < 0 || !Number.isSafeInteger(workers) || workers < 1)
    return 'I need a clear measure of my limits.'
  return ''
}

function free(m: Mind, workers = m.conductor.options.workers) {
  const busy = new Set(
    Object.values(m.duties.plans)
      .filter((p) => p.enabled)
      .map((p) => p.id),
  )
  for (const [id, task] of Object.entries(m.tasks))
    if (['mine', 'refine'].includes(jobTone(task.name))) busy.add(id)
  return Math.max(
    0,
    Math.min(workers, m.conductor.options.workers, productionLimit()) - Math.max(m.duties.active, busy.size),
  )
}

// Chorus rows already account for unresolved orders, patrols, construction
// priorities and charge saved for a refinery. Never override a quiet hand.
function ready(m: Mind, key: Rig) {
  const visible = new Set(
    locations(m)
      .slice(0, 33)
      .filter((b) => b.live)
      .map((b) => b.id),
  )
  return new Set(
    m.conductor.rows
      .filter(
        (r) =>
          visible.has(r.id) &&
          r.phase === 'ready' &&
          r.fresh &&
          r.eligible === key &&
          !r.owned &&
          !m.duties.plans[r.id]?.enabled,
      )
      .map((r) => r.id),
  )
}

// Capture values, never a mutable body reference. Reuse the same test on the
// next render and after the independent rig and player reads in EnergyDuties.
function bind(owner: Identity, p: Player, key: Rig, reserve: number): Choice | undefined {
  const { playerId: id, address, permissions } = owner
  const { planetId, fleetId, deadline, windowSeconds, capacity, load, substationId } = p
  const { online, attempt, required, progress } = p[key]
  const structId = rig(p, key)?.id
  if (!address || !planetId || !fleetId || !structId || !deadline || !windowSeconds) return
  if (online && !attempt) return
  try {
    checkPermission(owner, { kind: 'activate', structId })
    checkPermission(owner, { kind: key, structId })
  } catch {
    return
  }
  const promised = reserveFor(readPledges(), id)
  return {
    key,
    id,
    until: deadline * 1000,
    score: (online ? 1 : 0) + progress / required,
    permits(m, body, booking, sending) {
      const now = Date.now()
      const clockAge = now - Date.parse(m.state.time)
      const current = m.state.bodies[id]
      const fleet = m.campaign.fleets[id]
      const owners = m.identities.filter((i) => i.playerId === id || i.address === address)
      try {
        if (localStorage.getItem('structs.echo.pending.' + address)) return false
      } catch {
        return false
      }
      if (
        m.preview ||
        owners.length !== 1 ||
        owners[0].playerId !== id ||
        owners[0].address !== address ||
        owners[0].permissions !== permissions ||
        // The final send check runs inside this hand's own exclusive job.
        (m.tasks[id] && !sending) ||
        fleet?.enabled ||
        fleet?.phase === 'scouting' ||
        m.assembly.frames.some((f) => f.owner.id === id)
      )
        return false

      const fresh =
        m.state.chainId === CHAIN &&
        m.state.bodyStatus[id] === 'live' &&
        clockAge >= -5000 &&
        clockAge <= 20000 &&
        current?.height >= m.state.height &&
        current.height <= m.state.height + 1 &&
        body.observedAt &&
        now >= body.observedAt &&
        now - body.observedAt < 105000
      if (!fresh || body.id !== id || body.planetId !== planetId || body.fleetId !== fleetId) return false
      if (body.fleetStatus !== 'onStation' || body.fleetLocation !== planetId || body.visitor !== '') return false
      if (
        body.deadline !== deadline ||
        body.windowSeconds !== windowSeconds ||
        deadline !== (Math.floor(now / 1000 / windowSeconds) + 1) * windowSeconds
      )
        return false

      const unit = rig(body, key)
      const work = body[key]
      if (unit?.id !== structId || !unit.built || unit.hp <= 0 || unit.online !== work.online) return false
      if (work.online && work.structId !== structId) return false
      // A fresh activation may need another cycle to open. The production
      // controller checks the independent submission blocker on every step.
      if (!booking && (work.online ? work.submissionBlocker : wakeBlocked(work, structId))) return false
      // The original snapshot may briefly lag a verified activation. Only
      // the attempt observed immediately after our own booking can replace it.
      const booked = !!booking && work.online && work.attempt === booking
      if (
        !booked &&
        (work.online !== online || work.attempt !== attempt || body.capacity !== capacity || body.load !== load)
      )
        return false
      return (
        work.solvedToday === false &&
        work.required === required &&
        work.progress === progress &&
        progress >= 0 &&
        progress < required &&
        (key === 'mine' ? body.planetOre : body.ore) > 0 &&
        body.powerVerified === true &&
        [body.charge, body.capacity, body.load].every((v) => Number.isFinite(v) && v >= 0) &&
        body.substationId === substationId &&
        reserveFor(readPledges(), id, now) === promised &&
        !condition(body, key, reserve + promised, now)
      )
    },
  }
}

export function captureReach(m: Mind, verb: string, live: boolean, narrow?: Narrow): ReachScope {
  const key = production(verb)
  const reason = blocked(m, live)
  if (reason || !key) return { ids: [], reason: reason || 'I can feel this possibility.' }
  if (
    narrow &&
    (![narrow.reserve, narrow.workers].every(Number.isSafeInteger) || narrow.reserve < 0 || narrow.workers < 1)
  )
    return { ids: [], reason: 'I need a clear measure of my limits.' }
  const slots = free(m, narrow?.workers)
  if (!slots) return { ids: [], reason: 'All my working hands are occupied.' }
  const base = m.conductor.options.reserve
  const reserve = Math.max(base, narrow?.reserve ?? 0)
  function candidates(rig: Rig) {
    const choices: Choice[] = []
    const eligible = ready(m, rig)
    for (const owner of m.identities) {
      if (narrow?.id !== undefined && owner.playerId !== narrow.id) continue
      const p = m.state.bodies[owner.playerId]
      if (!p || !eligible.has(owner.playerId)) continue
      const choice = bind(owner, p, rig, reserve)
      if (choice?.permits(m, p)) choices.push(choice)
    }
    return choices.sort((a, b) => b.score - a.score)
  }
  let selected: Choice[]
  if (key === 'both') {
    if (!narrow || narrow.id !== undefined || slots < 2)
      return { ids: [], reason: 'I need two free workers and both hands in reach.' }
    const cutter = candidates('mine')[0]
    const furnace = candidates('refine').find((x) => x.id !== cutter?.id)
    if (!cutter || !furnace)
      return {
        ids: [],
        reason:
          !cutter && !furnace
            ? 'I need a ready cutter and a second hand ready to refine.'
            : !cutter
              ? 'I need another hand ready to cut.'
              : 'I need another hand ready to refine stored ore.',
      }
    selected = [cutter, furnace]
  } else selected = candidates(key).slice(0, slots)
  if (!selected.length) return { ids: [], reason: 'No free hands can take this work yet.' }
  const scope = Object.freeze({ ids: Object.freeze(selected.map((c) => c.id)), reason: '' })
  presses.set(scope, { at: Date.now(), key, reserve, base, workers: narrow?.workers, choices: selected })
  return scope
}

export function cancelReach(scope: ReachScope) {
  presses.delete(scope)
}

export function commitReach(m: Mind, scope: ReachScope, verb: string, live: boolean) {
  const press = presses.get(scope)
  cancelReach(scope)
  const started: string[] = []
  const message = 'My reach changed. Reach again.'
  if (!press) return { started, message: scope.reason || message }
  const age = Date.now() - press.at
  if (age < 0 || age >= 20000 || press.key !== production(verb) || press.base !== m.conductor.options.reserve)
    return { started, message }
  const reason = blocked(m, live)
  if (reason) return { started, message: reason }

  const slots = free(m, press.workers)
  const { reserve } = press
  const workers = m.duties.active + slots
  const eligible = new Map([...new Set(press.choices.map((c) => c.key))].map((k) => [k, ready(m, k)]))
  const remains = (c: Choice) => {
    const p = m.state.bodies[c.id]
    return p && eligible.get(c.key)?.has(c.id) && c.permits(m, p)
  }
  // Hear both before either admission. After that each hand still has its
  // own independent final checks. Never replace a lost partner or tool.
  if (press.key === 'both' && (slots < 2 || !press.choices.every(remains))) return { started, message }
  for (const choice of press.choices) {
    if (started.length >= slots) break
    const { id, key, permits, until } = choice
    if (!remains(choice)) {
      if (press.key === 'both') break
      continue
    }
    const admitted = m.duties.start(
      id,
      { mode: key, first: key, reserve, windows: 1 },
      { tag: 'reach.' + press.at + '.' + id, until, permits, workers },
    )
    if (admitted) started.push(id)
    else if (press.key === 'both') break
  }
  if (!started.length) return { started, message }
  if (press.key === 'both')
    return {
      started,
      message:
        started.length === 2 ? 'I asked one hand to cut and another to refine.' : 'Only the cutter answered.',
    }
  const hands = started.length === 1 ? 'One hand takes' : started.length + ' hands take'
  return { started, message: hands + (press.key === 'mine' ? ' up extraction.' : ' up refining.') }
}
