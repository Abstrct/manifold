import type { Player } from './network'

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export function overhang(active: boolean, until: number | undefined, now = Date.now()) {
  if (active && until && Number.isFinite(until) && until > now && until < now + 24 * 3600000)
    return 'My work watch runs until ' + clock(until) + '. Listening does not extend it.'
  return 'Listening leaves existing duties on their own clocks.'
}

// The conductor is the only judge of a turn. These are negative hints
// about the one-hand case, without speculative payouts or a second queue.
export function firstSleep(p: Player | undefined, wake: number, now = Date.now()) {
  if (!p || !p.observedAt || p.observedAt > now + 5000 || p.observedAt < now - 105000) return
  if (!p.planetId) return 'I still need a world. Come back to my hand to find ground.'
  if (
    !p.powerVerified ||
    p.visitor ||
    p.fleetStatus !== 'onStation' ||
    p.fleetLocation !== p.planetId ||
    !p.deadline ||
    !Number.isSafeInteger(p.deadline) ||
    p.deadline * 1000 <= now
  )
    return
  const at = p.deadline * 1000
  const rigs = p.structs.filter(
    (s) => s.locationId === p.planetId && s.hp > 0 && (s.type === 14 || s.type === 15),
  )
  if (p.structs.some((s) => !s.built && s.hp > 0)) return
  if (!rigs.length) return 'I have no rig here. Dreaming can finish a frame but cannot place my first one.'
  const cut = rigs.some((s) => s.type === 14) && p.planetOre > 0
  if (p.inventoryVerified !== true || !Number.isFinite(p.planetOre) || !Number.isFinite(p.ore)) return
  const heat = rigs.some((s) => s.type === 15) && p.ore > 0
  if ((cut && !p.mine.solvedToday) || (heat && !p.refine.solvedToday)) return
  if (!cut && !heat)
    return p.ore > 0
      ? 'My ore needs a refinery. I cannot start a frame in my sleep.'
      : 'I see no ore for these rigs.'
  const waiting = at >= wake ? 'My Dream ends before I can work that turn.' : 'I can check for another turn then.'
  return 'I have taken this turn. The next opens at ' + clock(at) + '. ' + waiting
}

type AtHome = { slot: number; playerId: string; live: boolean }
type Edge = 'mine' | 'refine'

// Only a reading of today's credit supplies a bearing. This says when a
// window changes. The conductor alone decides if the new turn is usable.
export function windowEdge(
  hands: readonly AtHome[],
  slots: readonly number[],
  bodies: Readonly<Record<string, Player | undefined>>,
  now: number,
  minutes: number,
) {
  if (
    !Number.isSafeInteger(now) ||
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > 720 ||
    slots.length < 2 ||
    slots.length > 128 ||
    new Set(slots).size !== slots.length
  )
    return
  const turn = new Set(slots)
  const picked = hands.filter((h) => turn.has(h.slot))
  if (
    picked.length !== slots.length ||
    new Set(picked.map((h) => h.slot)).size !== slots.length ||
    new Set(picked.map((h) => h.playerId)).size !== slots.length
  )
    return
  let opening = Infinity
  const found: { at: number; slot: number; mine: boolean; refine: boolean }[] = []
  for (const h of picked) {
    const p = bodies[h.playerId]
    if (
      !h.live ||
      !Number.isSafeInteger(h.slot) ||
      h.slot < 0 ||
      !p ||
      p.id !== h.playerId ||
      !p.planetId ||
      !p.observedAt ||
      !Number.isSafeInteger(p.observedAt) ||
      p.observedAt > now ||
      now - p.observedAt >= 105000 ||
      !p.inventoryVerified ||
      !p.deadline ||
      !Number.isSafeInteger(p.deadline * 1000) ||
      !p.windowSeconds ||
      !Number.isSafeInteger(p.windowSeconds) ||
      p.windowSeconds <= 0 ||
      p.windowSeconds > 86400 ||
      p.deadline !== (Math.floor(now / 1000 / p.windowSeconds) + 1) * p.windowSeconds
    )
      continue
    const due = (key: Edge, kind: number, stock: number) =>
      p[key].solvedToday === true &&
      Number.isSafeInteger(stock) &&
      stock > 0 &&
      p.structs.some((s) => s.type === kind && s.locationId === p.planetId && s.built && s.hp > 0)
    const mine = due('mine', 14, p.planetOre),
      refine = due('refine', 15, p.ore)
    if (!mine && !refine) continue
    const at = p.deadline * 1000
    opening = Math.min(opening, at)
    found.push({ at, slot: h.slot, mine, refine })
  }
  if (!found.length) return
  const awaiting = found.filter((f) => f.at === opening)
  const bearings = (kind: Edge) => awaiting.filter((f) => f[kind]).map((f) => f.slot)
  const toEdge = opening - now
  const fit = Math.ceil(toEdge / 60000) + 60
  return {
    opening,
    toEdge,
    total: awaiting.length,
    mine: bearings('mine'),
    refine: bearings('refine'),
    after: minutes * 60000 - toEdge,
    fit: fit <= 720 ? fit : undefined,
  }
}
