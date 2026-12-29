import type { Being } from './being'
import { verifiedPledges, type Pledge } from './collective'
import { rig, type Rig } from './energy-path'
import { berth, formation, type Catalogue, type Forecast, type FormationOrder } from './formation'
import { gentleWatch, predict, type World } from './metabolism-model'
import { blocked } from './metabolism-scope'
import { road, type Future, type Reading } from './first-gram-model'
import { sense, type GramMemory } from './first-gram-track'
import type { NextCut } from './first-gram'

export type Branch = { steps: Future[]; finish: number; ore: number }
export type Crossing = {
  now: Branch
  later: Branch
  next: Future
  delay: number
  missing: boolean
}

// In this rehearsal every cut is still earned. Only the refinery opens
// late. The important sound is a third cut with no answering hiss.
export function lateFrame(fork: Crossing): Branch | undefined {
  if (!fork.missing || fork.next.rig !== 'mine') return
  return {
    ore: fork.now.ore,
    finish: fork.now.finish + 1,
    steps: fork.now.steps.map((s) => (s.rig === 'mine' ? s : { ...s, day: s.day + 1 })),
  }
}

// The first *unearned* window can be tomorrow. Do not erase today's credit
// to make waiting sound expensive. Both routes must agree with the full
// production strip on when the next real payout is possible.
export function compareTurns(w: World, r: Reading): Crossing | undefined {
  const p = w.player
  const missing = !r.refine.ready
  if (!p || !w.path || r.id !== w.id || r.world !== p.planetId) return
  if (missing && (r.refine.step || (r.refine.bound && r.refine.bound !== r.refine.unit) || r.refine.last !== -1))
    return
  function branch(day: number, miss?: number): Branch | undefined {
    const here = { ...r, day }
    const path = miss == null ? w.path : predict(p!, r.kept, miss - r.day)
    if (!path) return
    const supply = r.ore ? r.day : road(here, 'mine').earliest
    if (supply == null) return
    if (!r.ore && path.turns.findIndex((t) => t.marks.mine === 'paid') !== supply - r.day) return
    if (!missing) {
      const full = road(here, 'refine')
      if (full.earliest == null || path.first !== full.earliest - r.day) return
      return { steps: full.path, finish: full.earliest, ore: supply }
    }
    // A missing refinery has no live date. Only the hollow part of the
    // diagram imagines a fresh six-step machine, ready in time for the ore.
    if (path.refinery || path.first !== -1) return
    const first = Math.max(day, supply)
    const steps = r.ore ? [] : road(here, 'mine').path
    for (let i = 0; i < 6; i++) steps.push({ day: first + i, step: i + 1, rig: 'refine' })
    return { steps, finish: first + 5, ore: supply }
  }
  const now = branch(r.day)
  if (!now?.steps.length) return
  const next = now.steps[0]
  const later = branch(next.day + 1, next.day)
  if (later && later.finish >= now.finish) return { now, later, next, delay: later.finish - now.finish, missing }
}

export type Frame = {
  unit?: string
  cost?: Forecast
  hold: string
}
export type Route = {
  w: World
  r?: Reading
  fork?: Crossing
  frame?: Frame
  cost?: Forecast
  hold: string
  // A proposal only selects one duty in the furnace. It cannot issue work.
  proposal?: Proposal
}
export type Proposal = {
  key: Rig
  stamp: string
  types: Catalogue
}
const uncertain = 'I need one clear reading of the rigs, the ore and the vault.'
const occupied = 'This hand is already working.'
export const early = 'This step belongs to my next window.'
const terms = (b: Being) => gentleWatch(b.choice.plan, b.m.conductor.options.reserve)
type Price = (order: FormationOrder) => Forecast

function prepare(w: World, types: Catalogue, price: Price, first: Future): Frame {
  const p = w.player!
  const machine = rig(p, 'refine')
  let order: FormationOrder | undefined
  if (machine) {
    if (machine.built || machine.online) return { hold: 'This refinery needs a closer look.' }
    order = { kind: 'completeBuild', structId: machine.id }
  } else {
    for (const ambit of ['land', 'water'] as const) {
      const position = berth(p, 15, ambit, types)
      if (position.existing) return { hold: 'I need to find my existing refinery.' }
      if (!position.slots.length) continue
      order = { kind: 'build', typeId: 15, ambit, slot: position.slots[0] }
      break
    }
  }
  if (!order) return { hold: 'I have no free space for a refinery.' }
  const cost = price(order)
  // Completion releases an existing frame's draw. Only a new frame
  // competes with the next cut for space in the current supply.
  let hold = cost.hold
  if (!hold) {
    if (!cost.consent || cost.awake == null) hold = 'I can’t feel the cost of this frame.'
    else if (!machine && cost.awake < 0) hold = 'I could shape the frame but I lack power to run the refinery.'
    else if (!machine && first.rig === 'mine' && !p.mine.online && (cost.during ?? 0) < 500)
      hold = 'The frame would take the power I need for my next cut.'
  }
  return { unit: machine?.id, cost, hold }
}

export function guide(
  b: Being,
  w: World,
  types: Catalogue,
  memory: GramMemory,
  pledges: Pledge[] | undefined,
  now: number,
): Route {
  const { m } = b
  const p = w.player
  const r = b.linked && sense(m, w.id, now)
  if (!r || !p || m.state.bodies[w.id] !== p || !w.path) return { w, hold: uncertain }
  if (p.powerVerified !== true || !Number.isSafeInteger(p.charge) || p.charge < 0)
    return { w, hold: 'I need a verified reading of power and charge.' }
  if (memory.id === w.id && memory.pause) return { w, hold: memory.pause }
  if (w.path.kept !== (r.kept && r.buried > 0)) return { w, hold: 'My promise changed. Listen again.' }
  for (const k of ['mine', 'refine'] as const) {
    const u = rig(p, k)
    if (
      (r[k].bound && r[k].bound !== u?.id) ||
      (u?.online ?? false) !== p[k].online ||
      (u?.built && !r[k].ready) ||
      (p[k].online && !r[k].ready) ||
      p.structs.filter((s) => s.locationId === r.world && s.type === (k === 'mine' ? 14 : 15)).length > 1
    )
      return { w, hold: 'My rig and its booking disagree.' }
  }
  const fork = compareTurns(w, r)
  if (!fork) return { w, r, hold: road(r, 'refine').need || uncertain }
  if (!pledges) {
    const hold = 'I can’t verify my promises.'
    return { w, r, fork, hold, frame: fork.missing ? { hold } : undefined }
  }
  const route: Route = { w, r, fork, hold: '' }
  const plan = terms(b)
  const watch = m.conductor.current()
  const busy =
    (b.choice.observeOnly && 'I’m keeping still.') ||
    ((m.afterTurn.active || watch.active || m.conductor.active) && 'My watch already has my attention.') ||
    ((m.tasks[w.id] || m.duties.current().plans[w.id]?.enabled) && occupied) ||
    ''
  const price: Price = (order) =>
    formation(m, w.id, order, types, pledges, {
      minimum: plan.reserve,
      preserve: true,
      directed: true,
      now,
    })
  if (fork.missing) {
    route.frame = prepare(w, types, price, fork.next)
    if (busy) route.frame.hold = busy
    if (fork.next.rig === 'refine')
      return { ...route, hold: busy || route.frame.hold || 'My ore is waiting for a refinery.' }
  }
  const key = fork.next.rig
  const unit = rig(p, key)!
  const cost = price({ kind: unit.online ? key : 'activate', structId: unit.id })
  route.cost = cost
  const ready =
    busy ||
    (fork.next.day > r.day && early) ||
    blocked(b, w, { mode: key, first: key, windows: 1, reserve: plan.reserve }) ||
    cost.hold ||
    (!cost.consent && uncertain) ||
    (cost.pending > 0 && 'I need a frame to settle first.') ||
    (cost.reserve > plan.reserve && 'I need to protect a larger reserve.') ||
    (!unit.online && (cost.draw !== 500 || cost.charge !== 2) && 'The price of this booking changed.') ||
    ''
  route.hold = ready
  if (ready) return route
  route.proposal = {
    key,
    types,
    stamp: JSON.stringify([
      w.id,
      m.identities[0]?.playerId,
      cost.consent?.address,
      p.guildId,
      p.fleetId,
      r.world,
      r.day,
      r.seconds,
      r.mine,
      r.refine,
      r.buried,
      r.ore,
      r.kept,
      p[key].attempt,
      unit.online,
      plan.reserve,
      cost.promised,
      watch.generation,
    ]),
  }
  return route
}

// Compare by real date within each class. A hypothetical refinery must
// never win over a step toward a gram possible with existing machines.
function rank(r: Route) {
  return r.proposal ? Number(r.fork!.missing) : r.frame && !r.frame.hold ? 2 : r.fork ? 3 : r.r ? 4 : 5
}
export function nearest(a: Route, b: Route) {
  const due = (r: Route) => (r.fork && r.r ? r.fork.now.finish * r.r.seconds : Infinity)
  return (
    rank(a) - rank(b) ||
    due(a) - due(b) ||
    (b.fork?.delay ?? 0) - (a.fork?.delay ?? 0) ||
    (b.cost?.after ?? 0) - (a.cost?.after ?? 0) ||
    a.w.slot - b.w.slot
  )
}

export function routes(b: Being, worlds: World[], types: Catalogue, memory: GramMemory) {
  const now = Date.now()
  const obligations = verifiedPledges()
  const ordered = worlds.map((w) => guide(b, w, types, memory, obligations, now)).sort(nearest)
  const open = ordered.filter((r) => r.proposal)
  const harm = (r: Route) => r.fork!.delay * r.r!.seconds
  const urgent = open.filter((r) => !r.fork!.missing).sort((a, b) => harm(b) - harm(a))[0]
  // The hand that can cut now may be days behind one with ore in storage.
  // A separate frame choice protects the first date the refinery could run.
  const oreAt = (r: Route) => r.fork!.now.ore * r.r!.seconds
  const frames = ordered
    .filter((r) => r.frame)
    .sort((a, b) => Number(!!a.frame?.hold) - Number(!!b.frame?.hold) || oreAt(a) - oreAt(b))
  return {
    ordered,
    open,
    urgent,
    frames,
    silent: ordered.filter((r) => !r.r).length,
  }
}

export function guidedStep(b: Being, w: World, memory: GramMemory, proposal: Proposal): NextCut {
  function read() {
    return guide(b, w, proposal.types, memory, verifiedPledges(), Date.now())
  }
  const matches = (next: Route) => next.proposal?.key === proposal.key && next.proposal.stamp === proposal.stamp
  const view = read()
  return {
    key: proposal.key,
    hold: matches(view) ? '' : view.hold || 'This opening changed. Find a gram again.',
    check: () => matches(read()),
  }
}
