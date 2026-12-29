import type { Identity } from './orders/protocol'
import { uint } from './orders/protocol'
import {
  actor,
  journal,
  object,
  recall,
  requireFact,
  samePair,
  term,
  wire,
  type RelayIntent,
  type Route,
  type Step,
  type Trail,
} from './accord-link'
import { measure, shares, type Gauge } from './accord-meter'
export type { RelayIntent } from './accord-link'

const grant = 262144n
const setup = new Set<Step>(['reserve', 'shape', 'offer', 'invite', 'buy'])
const rights: Record<Step, bigint> = {
  reserve: 256n,
  shape: 2048n,
  offer: 256n,
  invite: 2n,
  buy: 16n | grant,
  deliver: 2048n,
  stop: 4n,
  seal: 4n,
  settle: 8n,
  recover: 16n,
  dissolve: 8n,
  return: 256n,
}
const has = (held: bigint, need: bigint) => (held & need) === need
const zero = (text: unknown) => typeof text === 'string' && /^0(?:\.0{1,18})?$/.test(text)
const signed = (g: Gauge['access'], id: string, owner: string) =>
  !!g && g.every((p) => p.permissionId === id + '@' + owner && uint(p.value) > 0n)

function fixedOffer(g: Gauge, t: Trail) {
  const p = g.listing?.Provider
  requireFact(
    p &&
      p.id === t.offer &&
      p.substationId === t.relay &&
      p.owner === g.seller.id &&
      p.accessPolicy === (t.sealed ? 'closedMarket' : 'guildMarket') &&
      p.closing === false &&
      p.reserveSetAside === false &&
      p.rate.denom === 'ualpha' &&
      p.rate.amount === '1' &&
      uint(p.rateCapacity) === term.power &&
      uint(p.capacityMinimum) === term.power &&
      uint(p.capacityMaximum) === term.power &&
      uint(p.durationMinimum) === term.cycles &&
      uint(p.durationMaximum) === term.cycles &&
      zero(p.providerCancellationPenalty) &&
      zero(p.consumerCancellationPenalty),
    'My offer changed. I cannot safely continue.',
  )
  const own = t.offer + '@' + g.seller.id,
    other = t.offer + '@' + g.buyer.id
  const invited = g.allowed?.filter((p) => p.permissionId !== own)
  requireFact(
    invited &&
      (t.invited
        ? invited.length === 1 && invited[0].permissionId === other && uint(invited[0].value) === grant
        : !invited.length),
    'I cannot verify that only the chosen hand has an invitation.',
  )
}

// The receipt establishes provenance. These are independent current readings.
// Cleanup is allowed only on our own route and only without outside demand.
function verifyPath(g: Gauge, t: Trail, active: boolean) {
  const { station, feed, seller, buyer, supply } = g
  if (t.source && !t.released) {
    const a = feed?.Allocation
    requireFact(
      a &&
        a.id === t.source &&
        a.controller === seller.id &&
        a.type === 'dynamic' &&
        a.sourceObjectId === seller.id &&
        a.destinationId === (t.dissolved ? '' : (t.relay ?? '')) &&
        uint(feed.gridAttributes.power) === term.source,
      'The original 120 W stream changed. I will leave all other streams alone.',
    )
  }
  if (t.relay && !t.dissolved) {
    requireFact(
      station &&
        station.owner === seller.id &&
        station.active &&
        station.count === 0n &&
        station.capacity === term.source &&
        station.load === (active ? term.power : 0n) &&
        signed(g.policy, t.relay, seller.id),
      'The giving relay is no longer isolated. I will leave it untouched.',
    )
    if (!t.offer || t.settled)
      requireFact(
        g.customers && g.customers.every((p) => typeof p.substationId === 'string' && p.substationId !== t.relay),
        'I cannot rule out another offer from this relay.',
      )
  }
  if (t.offer && !t.settled) {
    fixedOffer(g, t)
    const d = t.deal
    const rows = g.openings
    requireFact(rows && rows.length === (active ? 1 : 0), 'The offer has an unexpected claim. I will wait.')
    if (active) {
      const contract = rows[0],
        a = supply?.Allocation
      requireFact(
        d &&
          contract.id === d.id &&
          contract.owner === buyer.id &&
          contract.providerId === t.offer &&
          contract.allocationId === d.supply &&
          uint(contract.capacity) === term.power &&
          uint(contract.startBlock) === d.start &&
          uint(contract.endBlock) === d.end &&
          a &&
          a.id === d.supply &&
          a.sourceObjectId === t.relay &&
          a.controller === buyer.id &&
          a.type === 'providerAgreement' &&
          uint(supply.gridAttributes.power) === term.power,
        'I cannot match the paid term to the stream it created.',
      )
    } else requireFact(!supply, 'The previous supply is still settling.')
  }
  if (g.recovery) {
    const r = g.recovery.recovery
    requireFact(t.settled && r.providerId === t.offer && r.ownerId === seller.id && r.rateDenom === 'ualpha')
  }
}

export function evaluate(g: Gauge, t: Trail, height: bigint, route: Route, buffer: number) {
  const { seller, buyer, target } = g
  requireFact(Number.isSafeInteger(buffer) && buffer >= 25)
  const held = BigInt(buffer) * 1000n
  const active = !!(t.deal && !t.stopped && !t.settled && height >= t.deal.start && height < t.deal.end)
  if (t.deal) requireFact(height >= t.deal.start)
  verifyPath(g, t, active)
  const stops: string[] = []
  const path = g.supply?.Allocation.destinationId
  const attached = !!(active && path && t.delivered && path === route.destination)
  const ready = !!(target && target.id === buyer.station && target.id === route.destination && target.active)
  const knownShare = !!(ready && target && target.count > 0n && shares(target.grid) === target.share)
  const isolated = !!(
    target &&
    target.owner === buyer.id &&
    target.id !== t.relay &&
    target.id !== seller.station &&
    target.count === 1n &&
    target.load === 0n &&
    signed(g.access, target.id, buyer.id)
  )
  const delta =
    knownShare && target
      ? attached
        ? target.share - shares(target.grid, -term.power)
        : shares(target.grid, term.power) - target.share
      : null
  const sellerFree = seller.primary - seller.sent - seller.draw - held
  const after = sellerFree - (t.source && !t.released ? 0n : term.source)
  const starting = !t.deal && !t.sealed && !t.settled && !t.dissolved && !t.released
  if (starting || (active && !attached)) {
    if (seller.sent !== (t.source ? term.source : 0n))
      stops.push('Choose a giving hand without other outgoing streams.')
    if (after < 0n) stops.push('The giving hand needs more of its own power. A borrowed share cannot be sold.')
    if (!ready) stops.push('The receiving hand needs its own active relay. I never move a hand between relays.')
    else if (!isolated)
      stops.push(
        'The receiver needs a relay it owns alone, with no other users, invitations or outgoing streams.',
      )
    else if (delta !== 90000n) stops.push('I need room for all 90 W after the relay takes its share.')
    if (knownShare && target && buyer.primary + target.share < buyer.sent + buyer.draw)
      stops.push('Bring the receiving hand back online first.')
    if (starting && (buyer.funds === null || buyer.funds < term.cost))
      stops.push('The receiving hand needs at least 0.0003 g of refined Alpha.')
    if (
      starting &&
      (!has(seller.rights, 1n | 2n | 4n | 8n | 16n | 256n | 2048n) ||
        !has(buyer.rights, 1n | 4n | 16n | 2048n | grant))
    )
      stops.push('Choose hands with full control of their power and reserves.')
  }

  const actions: Step[] = []
  function allow(s: Step) {
    if (has(g[actor(s)].rights, rights[s] | 1n)) actions.push(s)
  }
  if (starting && !stops.length) {
    allow(!t.source ? 'reserve' : !t.relay ? 'shape' : !t.offer ? 'offer' : !t.invited ? 'invite' : 'buy')
  }
  if (active) {
    if (!t.delivered && path === '') {
      if (!stops.length && t.deal!.end - height > 10n) allow('deliver')
      allow('stop')
    } else if (!attached || !knownShare) {
      stops.push('I cannot verify delivery. The term keeps running until it ends.')
    } else if (!isolated || delta !== 90000n) {
      stops.push('The receiving relay changed. The measured share may now reach others or fall short.')
    }
    if (!t.sealed) allow('seal')
  } else if (t.offer && !t.settled) {
    allow(t.invited && !t.sealed ? 'seal' : 'settle')
  } else if (g.recovery) {
    if (t.recovery < 8) allow('recover')
    else stops.push('Some earnings remain unsettled. I will leave this relay in place.')
  } else if (t.relay && !t.dissolved) allow('dissolve')
  else if (t.source && !t.released) allow('return')
  if (!actions.length && !stops.length && !t.released && !(active && t.sealed))
    stops.push('The next step needs more control over this hand.')
  return {
    actions,
    stops,
    height,
    trail: t,
    route,
    buffer,
    active,
    attached,
    delta,
    verified: attached && knownShare,
    receiving: knownShare ? target!.share : null,
    count: target?.count,
    funds: buyer.funds,
    primary: seller.primary,
    free: sellerFree,
    deficit: after < 0n ? -after : 0n,
    at: Date.now(),
  }
}
export type Meter = ReturnType<typeof evaluate>

export async function inspect(
  seller: Identity,
  buyer: Identity,
  route: Route,
  buffer: number,
  signal: AbortSignal,
) {
  requireFact(
    seller.playerId === route.seller &&
      buyer.playerId === route.buyer &&
      seller.playerId !== buyer.playerId &&
      buyer.address !== seller.address &&
      seller.guildId === object(route.guild, 0) &&
      buyer.guildId === seller.guildId,
    'Choose two different hands in the same guild.',
  )
  const log = journal()
  requireFact(!log || samePair(log, route), 'Another pair is already trading. Return to their path.')
  const t = await recall(seller, buyer, log, signal)
  const { height, sampled } = await measure({ seller, buyer }, route, t, signal)
  return evaluate(sampled, t, height, route, buffer)
}

export async function authorizedMessage(
  seller: Identity,
  buyer: Identity,
  choice: RelayIntent,
  signal: AbortSignal,
) {
  const reading = await inspect(seller, buyer, choice, choice.buffer, signal)
  requireFact(reading.trail.head === choice.head && reading.actions.includes(choice.step))
  requireFact(!setup.has(choice.step) || reading.stops.length === 0)
  return { command: wire(seller, buyer, choice, reading.trail, choice.step), height: reading.height }
}
