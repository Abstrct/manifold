import { useEffect, useState } from 'react'
import type { Frame } from './assembly'
import { dutyFor, readPledges, reserveFor, type Pledge } from './collective'
import { condition } from './energy'
import { wakeBlocked } from './energy-path'
import { extractionHold } from './last-ore'
import { read, type Mind } from './model'
import {
  generatorSource,
  readGeneratorSupply,
  readTypes,
  type GeneratorSupply,
  type Player,
  type Struct,
  type TypeData,
} from './network'
import type { Order } from './orders'
import { checkPermission } from './orders/messages'
import { CHAIN } from './orders/protocol'

export type FormationOrder =
  | Extract<Order, { kind: 'build' | 'explore' }>
  | { kind: 'completeBuild' | 'activate' | 'deactivate' | 'mine' | 'refine'; structId: string }
export type Catalogue = ReadonlyMap<string, TypeData>
export type Designs = Catalogue | null | undefined
export function useDesigns(enabled: boolean) {
  const [types, catalogue] = useState<Designs>()
  const [attempt, restart] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let current = true
    catalogue(undefined)
    void readTypes().then(
      (data) => {
        if (current) catalogue(data)
      },
      () => {
        if (current) catalogue(null)
      },
    )
    return () => {
      current = false
    }
  }, [attempt, enabled])
  return { types, retry: () => restart((n) => n + 1) }
}
type Ambit = 'land' | 'water' | 'air' | 'space'
export const designs: [number, string, Ambit[]][] = [
  [14, 'Ore Extractor', ['land', 'water']],
  [15, 'Ore Refinery', ['land', 'water']],
  [16, 'Orbital Shield Generator', ['space']],
  [17, 'Jamming Satellite', ['space']],
  [18, 'Ore Bunker', ['land']],
  [19, 'Planetary Defense Cannon', ['land', 'water']],
  [20, 'Field Generator', ['land', 'water']],
  [21, 'Continental Power Plant', ['land', 'water']],
  [22, 'World Engine', ['land', 'water']],
  [1, 'Command Ship', ['space', 'air', 'land', 'water']],
  [2, 'Battleship', ['space']],
  [3, 'Starfighter', ['space']],
  [4, 'Frigate', ['space']],
  [5, 'Pursuit Fighter', ['air']],
  [6, 'Stealth Bomber', ['air']],
  [7, 'High Altitude Interceptor', ['air']],
  [8, 'Mobile Artillery', ['land']],
  [9, 'Tank', ['land']],
  [10, 'SAM Launcher', ['land']],
  [11, 'Cruiser', ['water']],
  [12, 'Destroyer', ['water']],
  [13, 'Submersible', ['water']],
]

const integer = (n: number) => Number.isSafeInteger(n) && n >= 0
const amount = (n: unknown) => (/^\d+$/.test(String(n)) && integer(Number(n)) ? Number(n) : NaN)
const mw = (watts: number) => Math.round(watts * 1000)
const producer = (id: number) => id === 14 || id === 15
export function generatorRate(types: Designs, id: number) {
  const rate = amount(types?.get(String(id))?.generatingRate)
  return rate === [2, 5, 10][id - 20] ? rate : undefined
}
function cost(types: Catalogue, id: number) {
  const t = types.get(String(id))
  if (!t || String(t.id) !== String(id)) return
  const frame = amount(t.buildDraw)
  const awake = amount(t.passiveDraw)
  const complete = producer(id) ? 0 : awake
  return { frame, complete, awake, build: amount(t.buildCharge), activate: amount(t.activateCharge) }
}

/** The Command Ship's frame already draws power during assembly. */
export function guardCost(types: Designs, vessel?: Struct) {
  const c = types && cost(types, 1)
  if (!c) return
  const draw = !vessel
    ? Math.max(c.frame, c.complete)
    : !vessel.built
      ? Math.max(0, c.complete - c.frame)
      : c.awake
  const charge = !vessel ? c.build : !vessel.built ? 0 : c.activate
  if (integer(draw) && integer(charge)) return { extra: draw / 1000, charge }
}

export function berth(p: Player, typeId: number, ambit: Ambit, types?: Catalogue | null) {
  const location = typeId < 14 ? p.fleetId : p.planetId
  const occupied = p.structs.filter((u) => u.type !== 1 && u.locationId === location && u.ambit === ambit)
  const slots = [0, 1, 2, 3].filter((i) => !occupied.some((s) => s.slot === i))
  const same = p.structs.filter((u) => u.type === typeId)
  const raw = types?.get(String(typeId))?.buildLimit
  const limit = raw == null ? Number([1, 14, 15, 17, 19, 20, 21, 22].includes(typeId)) : amount(raw)
  const existing = same.length && ((limit > 0 && same.length >= limit) || typeId === 1) ? same[0] : undefined
  return { slots, existing, limit }
}

type Consent = {
  at: number
  id: string
  address: string
  guild: string
  world: string
  fleet: string
  generation: number
  duty?: number
  job?: string
  unit?: string
  reserve: number
  promised: number
}
export type Forecast = {
  hold: string
  retry?: boolean
  effect: string
  reserve: number
  promised: number
  pending: number
  available?: number
  draw?: number
  during?: number
  after?: number
  awake?: number
  lostSupply?: number
  charge?: number
  consent?: Consent
}
type Terms = { minimum?: number; preserve?: boolean; firstRig?: boolean }
type Review = Terms & {
  now?: number
  sent?: Consent
  background?: Frame
  directed?: boolean
  supply?: GeneratorSupply | null
}
const uncertain = 'I need a clear reading of this hand.'
const changed = 'My assignment or the place I chose changed.'
const power = 'I cannot verify the load on this hand.'
const unavailable = 'I cannot feel the cost of this design.'

export function commandEffects(m: Mind, id: string, kind: FormationOrder['kind'] | 'infuse') {
  const row = m.conductor.active && m.conductor.rows.find((r) => r.id === id)
  const releases = []
  const watch =
    row && row.reason !== 'Released from this chorus.' && !m.afterTurn.active
      ? 'This hand leaves ' +
        (m.conductor.dreaming ? 'Dream' : m.conductor.instinct ? 'Instinct' : 'Chorus') +
        '.'
      : ''
  if (m.afterTurn.active) releases.push('my gentle watch everywhere')
  if (m.duties.plans[id]?.enabled && ((kind !== 'completeBuild' && kind !== 'infuse') || (row && row.owned)))
    releases.push('this hand’s production duty')
  if (m.campaign.fleets[id]?.enabled && (kind === 'explore' || (row && row.owned && row.phase === 'patrol')))
    releases.push('this hand’s patrol')
  return [watch, releases.length ? 'This stops ' + releases.join(' and ') + '.' : ''].filter(Boolean).join(' ')
}
function fingerprint(p: Player, u: Struct) {
  const key = u.type === 14 ? 'mine' : u.type === 15 ? 'refine' : undefined
  const slot = key && u.built ? p[key] : undefined
  return JSON.stringify([
    u.id,
    u.type,
    u.locationId,
    u.ambit,
    u.slot,
    u.built,
    u.online,
    slot && [p.deadline, slot.attempt, slot.structId, slot.progress, slot.solvedToday],
  ])
}

// The current load already includes booked rigs and unfinished frames. Only
// reserve the positive difference for a frame that grows more expensive on
// completion. Do not borrow the release of a frame that may finish later.
function commitments(p: Player, types: Catalogue, target?: Struct) {
  let pending = 0,
    paid = 0
  for (const unit of p.structs) {
    if (!integer(mw(unit.draw))) return NaN
    if (unit.built) {
      if (unit.online) paid += mw(unit.draw)
      continue
    }
    const c = cost(types, unit.type)
    if (!c || !integer(c.frame) || !integer(c.complete) || mw(unit.draw) !== c.frame) return NaN
    paid += c.frame
    if (unit.id !== target?.id) pending += Math.max(0, c.complete - c.frame)
  }
  return paid > mw(p.load) ? NaN : pending
}

export function formation(
  m: Mind,
  id: string,
  order: FormationOrder,
  types: Designs,
  recorded: readonly Pledge[],
  { now = Date.now(), sent, background, directed, minimum = 0, preserve, firstRig, supply }: Review = {},
): Forecast {
  const result: Forecast = { hold: '', effect: '', reserve: 0, promised: 0, pending: 0 }
  const stop = (hold: string, retry = false): Forecast => ({ ...result, hold, retry })
  const owner = m.identities.find((i) => i.playerId === id)
  const p = m.state.bodies[id]
  const age = now - Date.parse(m.state.time)
  if (
    !m.own ||
    m.preview ||
    !owner?.address ||
    read<string>('active', '') !== 'linked' ||
    m.state.chainId !== CHAIN ||
    !p ||
    p.id !== id ||
    owner.guildId !== p.guildId ||
    m.state.bodyStatus[id] !== 'live' ||
    !(age >= -5000 && age <= 20000) ||
    !p.observedAt ||
    now < p.observedAt ||
    now - p.observedAt > 105_000
  )
    return stop(uncertain, true)
  if (
    !sent &&
    !background &&
    !directed &&
    (m.identity?.playerId !== id || m.identity.address !== owner.address || (m.distributed && m.scoped !== id))
  )
    return stop(uncertain)
  if (!p.powerVerified || ![mw(p.capacity), mw(p.load), p.charge].every(integer)) return stop(power, true)
  if (!types) return stop(types === null ? unavailable : 'Sensing the design…', types === null)
  const kind = order.kind
  const unit = 'structId' in order ? p.structs.find((u) => u.id === order.structId) : undefined
  const type = order.kind === 'build' ? order.typeId : order.kind === 'explore' ? 1 : unit?.type
  const c = type && cost(types, type)
  if (!type || !c || ![c.frame, c.complete, c.awake].every(integer)) return stop(unavailable)
  const duty = m.duties.current().plans[id]
  const fleet = m.campaign.fleets[id]
  const watch = m.conductor.current()
  const row = watch.active && m.conductor.rows.find((r) => r.id === id)
  const latest = readPledges()
  const promised = Math.max(sent?.promised ?? 0, reserveFor(recorded, id, now), reserveFor(latest, id, now))
  const reserve = Math.max(
    minimum,
    sent?.reserve ?? 0,
    m.afterTurn.active?.reserve ?? 0,
    row || promised ? m.conductor.options.reserve : 0,
    promised ? 25 : 0,
    duty?.enabled ? duty.reserve : 0,
    fleet?.enabled ? (m.campaign.policy(id).reserveWatts ?? 0) : 0,
  )
  let pending = commitments(p, types, unit)
  // First Light and Grow promise room for an extractor as well as the ship.
  // Recheck that room at dispatch. Neither gesture issues a build.
  if (firstRig && kind === 'explore') {
    const rig = cost(types, 14)
    if (!rig || !integer(rig.frame) || !integer(rig.awake)) return stop(unavailable)
    pending += Math.max(500000, rig.frame, rig.awake)
  }
  if (![reserve, promised, pending].every(integer)) return stop(power, true)
  const free = mw(p.capacity) - mw(p.load) - mw(reserve + promised) - pending
  const charge = kind === 'build' ? c.build : kind === 'activate' ? c.activate : 0
  if (!integer(charge)) return stop(unavailable)
  const during = kind === 'build' ? c.frame : 0
  // The load includes the draw. Capacity includes every active infusion.
  // Taking away just the former could authorize a power cut.
  let lost = 0
  if (kind === 'deactivate' && unit && [20, 21, 22].includes(type)) {
    const rate = generatorRate(types, type)
    if (!rate) return stop('I can’t verify how this generator converts Alpha.', true)
    if (supply === undefined) return stop('Listening for this generator’s share of my supply…')
    if (
      !supply ||
      supply.source !== generatorSource(p, unit) ||
      supply.rate !== rate ||
      !integer(supply.fuel) ||
      !integer(supply.output) ||
      !Number.isSafeInteger(supply.historical) ||
      supply.output !== supply.fuel * rate + supply.historical ||
      !(supply.output <= mw(p.personalCapacity ?? NaN)) ||
      !integer(supply.observedAt) ||
      now < supply.observedAt ||
      now - supply.observedAt > 30_000
    )
      return stop('I can’t tell how much power I would lose. I’ll keep it running.', true)
    lost = supply.output
    result.lostSupply = lost / 1000
  }
  const delta =
    kind === 'build' || kind === 'explore'
      ? c.complete
      : kind === 'completeBuild'
        ? c.complete - c.frame
        : kind === 'activate'
          ? c.awake
          : kind === 'deactivate'
            ? -c.awake
            : 0
  Object.assign(result, {
    reserve,
    promised,
    pending: pending / 1000,
    available: free / 1000,
    charge,
    draw: (kind === 'build' ? during : delta) / 1000,
    during: kind === 'build' ? (free - during) / 1000 : undefined,
    after: (free - delta - lost) / 1000,
    awake:
      producer(type) && (kind === 'build' || kind === 'completeBuild')
        ? (free - delta - c.awake) / 1000
        : undefined,
    effect: commandEffects(m, id, kind),
  })
  const capture: Consent = {
    id,
    address: owner.address,
    guild: p.guildId,
    world: p.planetId,
    fleet: p.fleetId,
    at: now,
    reserve,
    promised,
    generation: watch.generation,
    duty: duty?.enabled ? duty.session : undefined,
    unit: unit && fingerprint(p, unit),
  }
  if (
    sent &&
    (sent.id !== id ||
      sent.address !== owner.address ||
      sent.guild !== p.guildId ||
      sent.world !== p.planetId ||
      sent.fleet !== p.fleetId ||
      sent.unit !== capture.unit ||
      sent.generation !== watch.generation ||
      (duty?.enabled && sent.duty !== duty.session) ||
      now < sent.at ||
      (['build', 'activate', 'deactivate', 'explore'].includes(kind) && now - sent.at > 90000))
  )
    return stop(changed)
  if (
    background &&
    (background.owner.id !== id ||
      background.owner.planetId !== p.planetId ||
      unit?.id !== background.id ||
      !(p.height >= background.ready))
  )
    return stop(changed)
  const job = m.tasks[id]
  if (
    !background &&
    job &&
    (!sent || job.name !== sent.job || job.owner.id !== id || job.owner.planetId !== p.planetId)
  )
    return stop('This hand is already working.')
  if (m.sortie.activeId === id) return stop('This hand is on a sortie.')
  if (
    preserve &&
    (m.afterTurn.active || row || duty?.enabled || m.assembly.frames.some((f) => f.owner.id === id))
  )
    return stop('This hand is following an earlier instruction.')
  if (
    (fleet?.enabled || fleet?.phase === 'scouting') &&
    !(row && row.owned && row.phase === 'patrol' && !background)
  )
    return stop('I need to end this patrol first.')
  if (background && (duty?.enabled || (row && row.owned))) return stop(changed)
  if (m.conductor.outstanding({ id, address: owner.address })) return stop('An earlier order needs review.')
  const last = m.memories.find((e) => e.playerId === id && e.label.startsWith('Order · '))
  if (
    last?.label === 'Order · Awaiting signal' ||
    (last?.label === 'Order · Complete' && p.observedAt <= Date.parse(last.time))
  )
    return stop('I am waiting to feel my last order.', true)
  if (m.assembly.frames.some((f) => f.owner.id === id && !p.structs.some((s) => s.id === f.id && !s.built)))
    return stop('I am waiting to feel a frame settle.', true)
  if (dutyFor(recorded, id, now) || dutyFor(latest, id, now)) return stop('I promised this hand to another mind.')
  if (p.visitor) return stop('A visitor is at home. I need a clear opening.')
  try {
    checkPermission(owner, order)
    if (kind === 'build') checkPermission(owner, { kind: 'completeBuild', structId: '' })
  } catch {
    return stop('I do not control this part of the hand.')
  }
  if (kind === 'explore') {
    if (p.planetId || p.fleetId || p.structs.length) return stop('I have already reached a world.')
    if (firstRig && p.charge < 4) return stop('I am gathering four cycles of charge.')
  } else {
    if (
      !/^2-[1-9]\d*$/.test(p.planetId) ||
      !/^9-[1-9]\d*$/.test(p.fleetId) ||
      p.fleetStatus !== 'onStation' ||
      p.fleetLocation !== p.planetId
    )
      return stop('I need my fleet at home.')
    if (order.kind === 'build') {
      const { slots, existing, limit } = berth(p, type, order.ambit, types)
      if (!integer(limit) || existing) return stop('This design has reached its limit.')
      if (
        !designs.find((d) => d[0] === type)?.[2].includes(order.ambit) ||
        (type === 1 ? order.slot !== 0 : !slots.includes(order.slot))
      )
        return stop('No free position in this ambit.')
      if (
        type !== 1 &&
        !p.structs.some((u) => u.type === 1 && u.locationId === p.fleetId && u.built && u.online && u.hp > 0)
      )
        return stop('I need my Command Ship online first.')
    } else {
      if (
        !unit ||
        !/^5-[1-9]\d*$/.test(unit.id) ||
        unit.locationId !== (type < 14 ? p.fleetId : p.planetId) ||
        (kind === 'completeBuild' ? unit.built || unit.online : !unit.built || !(unit.hp > 0))
      )
        return stop(changed)
      if (kind === 'completeBuild' && !background && m.assembly.frames.some((f) => f.id === unit.id))
        return stop('This frame is already in assembly.')
      if (unit.built && (unit.online ? mw(unit.draw) !== c.awake : unit.draw !== 0)) return stop(power)
      if ((kind === 'activate' && unit.online) || (kind === 'deactivate' && !unit.online)) return stop(changed)
      if (kind === 'mine' || kind === 'refine' || (unit.built && producer(type))) {
        const key = type === 14 ? 'mine' : 'refine'
        const slot = p[key]
        if (
          !producer(type) ||
          ((kind === 'mine' || kind === 'refine') && (kind !== key || !unit.online)) ||
          unit.online !== slot.online ||
          (slot.structId && slot.structId !== unit.id) ||
          (unit.online && (!/^[1-9]\d{0,19}$/.test(slot.attempt || '') || slot.structId !== unit.id))
        )
          return stop('I need to verify this booking.', true)
        if (kind !== 'deactivate') {
          if (
            !integer(slot.progress) ||
            !integer(slot.required) ||
            slot.required === 0 ||
            typeof slot.solvedToday !== 'boolean'
          )
            return stop('I need to verify this window.', true)
          // The initial gesture needs a thirty-second opening. A long job
          // already on this exact booking may finish up to the duty cutoff.
          if (!sent || kind === 'activate') {
            const why = condition(p, key, reserve + promised + pending / 1000, now, {
              watts: c.awake / 1000,
              charge,
            })
            if (why) return stop(why)
          } else if (
            !p.deadline ||
            p.deadline * 1000 - now <= 5000 ||
            slot.solvedToday !== false ||
            (key === 'mine' ? extractionHold(p) : !p.ore)
          )
            return stop('The working window changed.')
          if (kind === 'activate') {
            if (wakeBlocked(slot, unit.id)) return stop('This rig cannot wake in this window.')
          } else if (slot.submissionBlocker) return stop('I am waiting for this booking to open.', true)
        }
      }
    }
  }
  if (charge > p.charge) {
    const left = charge - p.charge
    return stop('I need ' + left + (left === 1 ? ' more cycle' : ' more cycles') + ' of charge.')
  }
  if (lost > 0 && lost >= c.awake && free - delta - lost < 0)
    return stop('I need that generator to keep enough power.')
  if (kind !== 'deactivate' && (free - delta < 0 || (kind === 'build' && free - during < 0)))
    return stop('This would take power I cannot spare.')
  result.consent = capture
  return result
}

export function issueFormation(
  m: Mind,
  order: FormationOrder,
  description: string,
  types: Designs,
  recorded: readonly Pledge[],
  directed?: { id: string; terms: Terms; after?: Parameters<Mind['issue']>[3] },
  supply?: GeneratorSupply | null,
) {
  const id = directed?.id ?? m.state.player.id
  const view = formation(m, id, order, types, recorded, { ...directed?.terms, directed: !!directed, supply })
  const sent = view.consent
  if (!sent) {
    directed?.after?.('busy')
    m.notify(view.hold)
    m.refresh(id)
    return
  }
  sent.job = description
  let outgoing: Order = order
  let verified = supply
  let after = directed?.after
  if (view.lostSupply != null) {
    const p = m.state.bodies[id]
    const unit = p.structs.find((u) => 'structId' in order && u.id === order.structId)
    if (order.kind !== 'deactivate' || !unit || !supply) return
    outgoing = {
      kind: 'deactivate',
      structId: unit.id,
      verifySupply: async () => {
        verified = null
        const next = await readGeneratorSupply(p, unit, supply.rate, true).catch(() => null)
        if (!next || next.source !== supply.source || next.output !== supply.output || next.fuel !== supply.fuel)
          return false
        verified = next
        return true
      },
    }
    after = (status) => {
      if (status === 'rejected' && verified === null) {
        m.notify('I lost a clear reading of my supply. I held the order to rest.')
        m.refresh(id)
      }
      directed?.after?.(status)
    }
  }
  m.issue(
    outgoing,
    description,
    id,
    after,
    (latest) =>
      !!formation(latest, id, order, types, recorded, { ...directed?.terms, sent, supply: verified }).consent,
  )
}

/** A shortcut already names its own body. It does not depend on which hand
 * the dialog or the surrounding room happens to show at the time of send. */
export function directive(
  m: Mind,
  id: string,
  order: FormationOrder,
  types: Designs,
  pledges: readonly Pledge[] = readPledges(),
  terms: Terms = {},
) {
  const view = formation(m, id, order, types, pledges, { ...terms, directed: true })
  const margin = (w: number) => w.toLocaleString('en-US', { maximumFractionDigits: 3 }) + ' W'
  const spare =
    view.after == null
      ? ''
      : view.during != null && view.during !== view.after
        ? margin(view.during) + ' spare while forming · ' + margin(view.after) + ' when finished'
        : margin(view.after) +
          ' spare' +
          (terms.firstRig && order.kind === 'explore' ? ' with room for my first rig' : '')
  return {
    view,
    disabled: !view.consent,
    detail: view.hold || [view.effect, spare].filter(Boolean).join(' '),
    issue: (description: string, after?: Parameters<Mind['issue']>[3]) =>
      issueFormation(m, order, description, types, pledges, { id, terms, after }),
  }
}

// A manually tracked frame survives its dialog. Finish only this opening on
// this owner, with fresh readings and the greatest obligations seen. Automatic
// conductor work has its own separate watch and does not pass through here.
export async function assemblyGuard(frame: Frame, latest: () => Mind | null): Promise<() => boolean> {
  const types = await readTypes().catch(() => null)
  const m = latest()
  const id = frame.owner.id
  const recorded = readPledges()
  const order: FormationOrder = { kind: 'completeBuild', structId: frame.id }
  if (!m || !types) return () => false
  const sent = formation(m, id, order, types, recorded, { background: frame }).consent
  return () => {
    const live = latest()
    return !!(live && sent && formation(live, id, order, types, recorded, { background: frame, sent }).consent)
  }
}
