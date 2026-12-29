import type { Source } from './after-turn'
import { canInstinct, canOperateRig, outstanding, type ProductionHand } from './conductor'
import { readPledges, reserveFor, type Pledge } from './collective'
import { instinctLimit, snapshot, type InstinctPlan } from './instinct-watch'
import { rig, type Rig } from './energy-path'
import type { Duty } from './energy'
import { currentHome, extractionHold } from './last-ore'
import { atHome } from './metabolism-scope'

type Hand = ProductionHand & { name: string; seconds: number; deadline: number }
export type Offer = {
  first: Duty
  sequence: number
  generation: number
  roster: string
  plan: InstinctPlan
  hands: readonly Hand[]
}
const roster = (m: Source) => JSON.stringify(m.identities.map((i) => [i.playerId, i.address, i.guildId]))
const keys: Rig[] = ['mine', 'refine']
const whole = (n: number | undefined): n is number => Number.isSafeInteger(n) && n! > 0

function hand(m: Source, id: string, floor: number, pledges: readonly Pledge[], now: number): Hand | undefined {
  const p = m.state.bodies[id]
  const who = m.identities.find((i) => i.playerId === id)
  if (
    !who?.address ||
    !p ||
    !currentHome(m, p, now) ||
    p.id !== id ||
    p.guildId !== who.guildId ||
    !atHome(p) ||
    p.powerVerified !== true ||
    ![p.load, p.capacity, p.charge].every((v) => Number.isFinite(v) && v >= 0) ||
    p.capacity - p.load < floor + reserveFor(pledges, id, now) ||
    !Number.isSafeInteger(p.ore) ||
    p.ore < 0 ||
    !whole(p.deadline) ||
    !whole(p.windowSeconds) ||
    p.deadline !== (Math.floor(now / 1000 / p.windowSeconds) + 1) * p.windowSeconds
  )
    return
  const ready = (key: Rig) => {
    const r = rig(p, key),
      w = p[key]
    return r?.id &&
      r.built &&
      r.hp > 0 &&
      canOperateRig(who, key) &&
      whole(w.required) &&
      Number.isSafeInteger(w.progress) &&
      w.progress >= 0 &&
      typeof w.solvedToday === 'boolean' &&
      r.online === w.online &&
      (!w.online || w.structId === r.id)
      ? r.id
      : undefined
  }
  const mine = ready('mine'),
    refine = ready('refine')
  if (!mine && !refine) return
  return {
    id,
    address: who.address,
    world: p.planetId,
    fleet: p.fleetId,
    name: p.planetName || p.name || 'Hand ' + (m.identities.indexOf(who) + 1),
    mine,
    refine,
    seconds: p.windowSeconds,
    deadline: p.deadline,
  }
}

// The captured duty can be holding one normal production task. A task
// on another hand, an assembly or a different order is never hidden.
function free(m: Source, allowed: (d: Duty) => boolean, now: number) {
  const duties = m.duties.current()
  const enabled = Object.values(duties.plans).filter((d) => d.enabled)
  if (
    !m.own ||
    m.preview ||
    m.campaign.war?.active ||
    m.campaign.catching ||
    m.sortie.activeId ||
    duties.active !== enabled.length ||
    enabled.some((d) => !allowed(d))
  )
    return false
  for (const [id, job] of Object.entries(m.tasks)) {
    const d = duties.plans[id]
    if (
      !d?.enabled ||
      d.phase !== 'running' ||
      job.owner.id !== id ||
      job.owner.planetId !== d.planetId ||
      (job.name !== d.reason && job.name !== 'Listening for a response')
    )
      return false
  }
  return canInstinct({ ...m, duties: { ...m.duties, plans: {}, active: 0 }, tasks: {} }, now)
}

function sameFirst(a: Duty, b?: Duty) {
  return (
    !!b &&
    a.session === b.session &&
    a.id === b.id &&
    a.tag === b.tag &&
    a.mode === b.mode &&
    a.first === b.first &&
    a.windows === b.windows &&
    a.reserve === b.reserve &&
    a.until === b.until &&
    a.planetId === b.planetId &&
    a.slots.length === b.slots.length &&
    a.slots.every(({ key, id }, i) => key === b.slots[i]?.key && id === b.slots[i].id)
  )
}

// Only one independent, single-window production duty may precede the
// watch. It remains entirely independent, including its stop control.
export function continuation(m: Source, limits: InstinctPlan, now = Date.now()): Offer | undefined {
  const duties = m.duties.current()
  const watch = m.conductor.current()
  if (m.conductor.active || watch.active || duties.active !== 1) return
  const first = Object.values(duties.plans).find((d) => d.enabled)
  if (
    !first ||
    first.windows !== 1 ||
    !whole(first.session) ||
    first.until <= now ||
    !first.slots.length ||
    (first.tag && !/^(reach|metabolism)\./.test(first.tag)) ||
    !free(m, (d) => sameFirst(first, d), now)
  )
    return
  const reserve = Math.max(first.reserve, m.conductor.options.reserve, limits.reserve)
  const minutes = limits.minutes
  const workers = Math.min(2, limits.workers, m.conductor.options.workers)
  if (
    ![30, 60, 90].includes(minutes) ||
    !whole(workers) ||
    !Number.isSafeInteger(reserve) ||
    reserve < 0 ||
    reserve > 1000000
  )
    return
  const plan = snapshot({ minutes, workers, reserve, first: 'refine', patrols: 0, frames: 0, rest: false })
  if (!plan) return
  const pledges = readPledges()
  const hands = m.identities.slice(0, instinctLimit).flatMap(({ playerId: id }) => {
    const h = hand(m, id, reserve, pledges, now)
    if (!h || (!(id === first.id && first.phase === 'running') && outstanding(m, h))) return []
    return [Object.freeze(h)]
  })
  const owner = hands.find((h) => h.id === first.id)
  if (!owner || first.planetId !== owner.world || first.slots.some(({ key, id }) => owner[key] !== id)) return
  return {
    first: { ...first, slots: first.slots.map((s) => ({ ...s })) },
    sequence: duties.sequence,
    generation: watch.generation,
    roster: roster(m),
    plan,
    hands,
  }
}

export function choose(m: Source, offered: Offer, ids: readonly string[], now: number): Offer | undefined {
  if (!ids.includes(offered.first.id) || new Set(ids).size !== ids.length) return
  const current = continuation(m, offered.plan, now)
  if (
    !current ||
    current.sequence !== offered.sequence ||
    current.generation !== offered.generation ||
    current.roster !== offered.roster ||
    !sameFirst(offered.first, current.first) ||
    current.plan.reserve !== offered.plan.reserve ||
    current.plan.workers !== offered.plan.workers
  )
    return
  const hands = current.hands.filter((h) => ids.includes(h.id))
  if (
    hands.length !== ids.length ||
    hands.some(
      (h) => !offered.hands.some((old) => old.id === h.id && sameHand(h, old) && h.deadline === old.deadline),
    )
  )
    return
  const plan = Object.freeze({ ...current.plan, workers: Math.min(current.plan.workers, hands.length) })
  return Object.freeze({ ...current, plan, hands: Object.freeze(hands) })
}
function sameHand(h: Hand, reading?: Hand) {
  return (
    reading &&
    h.address === reading.address &&
    h.world === reading.world &&
    h.fleet === reading.fleet &&
    h.seconds === reading.seconds &&
    h.deadline <= reading.deadline &&
    keys.every((key) => h[key] === reading[key])
  )
}

export const credited = (d: Duty) =>
  d.phase === 'complete' && !d.enabled && d.completion === 'credited' && d.credits > 0

export function reflectsCredit(m: Source, fixed: Offer) {
  const p = m.state.bodies[fixed.first.id]
  const hand = fixed.hands.find((h) => h.id === fixed.first.id)
  return !!(
    p?.deadline &&
    hand &&
    (p.deadline > hand.deadline ||
      (p.deadline === hand.deadline &&
        fixed.first.slots.every(
          ({ key, id }) => p[key].solvedToday && (!p[key].structId || p[key].structId === id),
        )))
  )
}

// Check whether any other legal production slot exists within this
// horizon. A possible turn still requires ore, power and fresh evidence.
export function openTurn(m: Source, offered: Offer, ids: readonly string[], until: number) {
  return offered.hands.some((h) => {
    const p = m.state.bodies[h.id]
    if (!p || !ids.includes(h.id)) return false
    if (p.deadline && p.deadline * 1000 + 30_000 < until) return true
    if (!p.deadline || p.deadline * 1000 <= Date.now() + 30_000) return false
    const occupied = (key: Rig) =>
      p.deadline === h.deadline && h.id === offered.first.id && offered.first.slots.some((t) => t.key === key)
    const dig = !!h.mine && !p.mine.solvedToday && p.planetOre > 0 && !extractionHold(p)
    const ore = p.ore > 0 || (dig && p.mine.progress + 1 >= p.mine.required)
    return (dig && !occupied('mine')) || (h.refine && !p.refine.solvedToday && ore && !occupied('refine'))
  })
}

// Re-evaluate on React updates, timer pulses, lock acquisition, independent
// evidence and the final send. sequence includes every duty ever admitted in
// this tab, even one started and stopped between consecutive displayed states.
export function clearToTend(
  m: Source,
  fixed: Offer,
  sequence: number,
  now: number,
  stage: 'wait' | 'start' | 'watch',
) {
  const d = m.duties.current()
  const first = d.plans[fixed.first.id]
  if (d.sequence !== sequence || roster(m) !== fixed.roster || !first) return false
  const waiting = stage === 'wait'
  if (!waiting && !reflectsCredit(m, fixed)) return false
  if (stage !== 'watch') {
    if (sequence !== fixed.sequence || !sameFirst(fixed.first, first) || (!first.enabled && !credited(first)))
      return false
    if (!waiting && (!credited(first) || !canInstinct(m, now))) return false
  }
  const allowed = (duty: Duty) =>
    waiting
      ? sameFirst(first, duty)
      : stage === 'watch' && duty.session > fixed.sequence && fixed.hands.some((h) => h.id === duty.id)
  if (!free(m, allowed, now)) return false
  const pledges = readPledges()
  for (const h of fixed.hands) {
    const duty = d.plans[h.id]
    if (duty && duty.session > fixed.sequence && !duty.enabled && !credited(duty)) return false
    if (!(duty?.enabled && duty.phase === 'running') && outstanding(m, h)) return false
    if (!sameHand(h, hand(m, h.id, fixed.plan.reserve, pledges, now))) return false
  }
  return true
}
