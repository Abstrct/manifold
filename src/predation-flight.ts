import type { Being } from './being'
import type { Player } from './network'
import { canPatrol, type PackGuard } from './campaign'
import { currentHome } from './last-ore'
import { dutyFor, reserveFor, verifiedPledges, type Pledge } from './collective'
import { read } from './model'
import { raidHold, type RaidTarget } from './strategy'

import { player, stamped } from './predation-history'
import { field, type Row } from './predation-field'
import { solve, type Board, type Orders, type Pack } from './predation-pack'

function inventory() {
  try {
    const value = JSON.parse(localStorage.getItem('echo.bodyBearings') ?? '[]')
    if (Array.isArray(value) && value.every(player)) return value as string[]
  } catch {
    /* A missing roster can hide an ally. */
  }
}
function boundaries(b: Being) {
  const plan = b.choice?.plan
  return {
    risk: Math.min(100, plan?.risk ?? 0),
    minimum: Math.max(1, plan?.minOre ?? 1),
    reserve: Math.max(25, Math.ceil(plan?.reserve ?? Infinity)),
  }
}
function stop(b: Being, holdings: Pledge[] | undefined, known: string[] | undefined) {
  const { m } = b
  if (!b.linked || !m.own || m.preview || read<string>('active', '') !== 'linked')
    return 'I need my linked hands.'
  if (!known || !holdings || !b.choice?.plan || !b.self || !navigator.locks)
    return 'I cannot verify my commitments.'
  if (
    b.choice.observeOnly ||
    b.choice.drive === 'Silence' ||
    ['sanctuary', 'kinship', 'wonder'].includes(b.self.purpose)
  )
    return 'My purpose keeps the pack at home.'
  if (
    m.conductor.active ||
    m.conductor.current().active ||
    m.sortie.activeId ||
    m.campaign.catching ||
    m.afterTurn?.active
  )
    return 'My hands are already committed. End the other watch first.'
}
function common(b: Being, p: Player, pledges: Pledge[], reserve: number, now: number) {
  const { m } = b
  const identity = m.identities.find((i) => i.playerId === p.id)
  if (
    !identity?.address ||
    identity.guildId !== p.guildId ||
    !canPatrol(identity) ||
    !currentHome(m, p, now) ||
    !p.inventoryVerified ||
    !p.powerVerified ||
    !p.observedAt ||
    p.observedAt > now ||
    now - p.observedAt > 90000 ||
    !/^9-[1-9]\d{0,18}$/.test(p.fleetId) ||
    p.visitor !== ''
  )
    return 'I need a clear reading of my home.'
  if (m.duties.current().plans[p.id]?.enabled || m.assembly.frames.some((f) => f.owner.id === p.id))
    return 'I have work to finish.'
  if (dutyFor(pledges, p.id, now)) return 'I owe my fleet to the guild.'
  if (!(p.capacity > 0 && p.load >= 0 && p.capacity - p.load >= reserve + reserveFor(pledges, p.id, now)))
    return 'My reserve or a power promise holds me.'
  const guard = p.structs.find((v) => v.type === 1 && v.locationId === p.fleetId)
  if (!guard?.online || !guard.built || !(guard.hp > 0)) return 'I need an active Command Ship.'
}
function home(b: Being, p: Player, pledges: Pledge[], reserve: number, now: number) {
  const reason = common(b, p, pledges, reserve, now)
  if (reason) return reason
  if (p.fleetStatus !== 'onStation' || p.fleetLocation !== p.planetId) return 'My fleet is away.'
}
const stay = (b: Being, id: string) => ['guard', 'explore'].includes(b.self.roles[id] ?? '')
const work = (p: Player) => [p.mine, p.refine].filter((w) => w.online && !w.solvedToday).length
function threat(b: Being, p: Player, t: RaidTarget, known: string[]) {
  return (
    t.occupied !== false ||
    t.guarded !== false ||
    t.partialSurface ||
    t.ownerId === p.id ||
    t.planetId === p.planetId ||
    !t.guildId ||
    b.m.identities.some(
      (i) => i.guildId === t.guildId || i.playerId === t.ownerId || i.planetId === t.planetId,
    ) ||
    known.includes(t.ownerId)
  )
}
export function linkedBoard(b: Being, rows: Row[], now = Date.now()): Board {
  const m = b.m,
    c = m.campaign
  const known = inventory(),
    pledges = verifiedPledges(),
    held = stop(b, pledges, known)
  const bounds = boundaries(b)
  const branches = new Map<string, number>()
  const other = Object.values(c.fleets).filter((f) => f.enabled).length
  const full = other >= 2 ? 'Two patrols are already in motion.' : undefined
  const hands = rows.slice(0, 128).map((r) => {
    const p = r.body
    const branch = p?.substationId || 'independent.' + r.id
    if (!branches.has(branch)) {
      const limit = c.safeguards.limit
      branches.set(
        branch,
        limit === null ? 2 : !p?.substationId ? 0 : Math.min(2, c.belief(branch, limit).available),
      )
    }
    const actor = m.identities.find((i) => i.playerId === r.id)
    const guardHold =
      held ||
      full ||
      (!p || r.source !== 'mine' || !actor?.address
        ? 'A hand is out of reach.'
        : !r.sample || r.busy || c.war?.active
          ? r.hold || 'This fleet is occupied.'
          : m.conductor.outstanding({ id: r.id, address: actor.address })
            ? 'An earlier order needs review.'
            : home(b, p, pledges!, Math.max(bounds.reserve, r.rule.reserveWatts ?? 0), now))
    const hold =
      guardHold ||
      r.hold ||
      (stay(b, r.id)
        ? 'My calling keeps me here.'
        : !(p && Number.isSafeInteger(p.charge) && p.charge >= 5)
          ? 'I need five cycles of charge.'
          : !p.substationId && c.safeguards.limit !== null
            ? 'I cannot read my relay.'
            : undefined)
    const worlds = r.targets.map((t) => ({
      id: t.planetId,
      owner: t.ownerId,
      name: t.name,
      ore: t.ore,
      shield: t.shield,
      risk: t.risk,
      rank: t.score,
      at: t.observedAt ?? 0,
      hold:
        t.blocked ||
        (!stamped(t, now)
          ? 'Reading faded. Sweep again.'
          : !p || !known || threat(b, p, t, known)
            ? 'A friend, a visitor or a hidden defense.'
            : undefined),
    }))
    return {
      sensor: p && [p.planetId, p.fleetId, p.guildId, bounds.reserve, r.reserve].join('/'),
      id: r.id,
      name: r.name,
      slot: r.slot,
      ore: p?.ore ?? 0,
      work: p ? work(p) : 0,
      branch,
      limit: branches.get(branch)!,
      hold,
      guardHold,
      worlds,
    }
  })
  return { source: 'linked', hands, cap: Math.max(1, 2 - other), risk: bounds.risk, minimum: bounds.minimum }
}
export function signature(board: Board, order: Orders, pack: Pack) {
  return JSON.stringify([
    board.source,
    order,
    board.hands.find((h) => h.id === order.guard)?.sensor,
    pack.issues,
    board.risk,
    board.minimum,
    pack.lines.map(({ hand, world }) => [hand.id, hand.sensor, hand.branch, hand.ore, hand.work, world]),
  ])
}
type Room = { b: Being; token: string }
export function launchPack(room: () => Room | undefined, order: Orders, shown: string) {
  const entry = room()
  if (!entry?.token || document.hidden || location.hash !== '#predation') return false
  const { b, token } = entry
  const since = Date.now()
  const known = inventory()
  if (!known || !b.linked || !b.m.own || b.m.preview || b.m.campaign.war?.active) return false
  // Rebuild from the campaign. No displayed cell, practice roster,
  // hypothetical reply or previously rendered permission can issue a move.
  const rows = field(b, since, known)
  const board = linkedBoard(b, rows, since)
  const pack = solve(board, order)
  if (
    !pack.lines.length ||
    pack.issues.length ||
    pack.lines.length > 2 ||
    shown !== signature(board, order, pack)
  )
    return false
  const guard = order.guard
  const ids = [guard, ...pack.lines.map((l) => l.hand.id)]
  const traces = new Map(
    ids.map((id) => {
      const p = b.m.state.bodies[id]
      return [
        id,
        {
          id,
          address: b.m.identities.find((i) => i.playerId === id)?.address,
          home: p.planetId,
          fleet: p.fleetId,
          guild: p.guildId,
          branch: p.substationId,
          ore: p.ore,
        },
      ]
    }),
  )
  if (new Set([...traces.values()].map((v) => v.fleet)).size !== ids.length) return false
  const trace = pack.lines.map((l) => ({
    id: l.hand.id,
    planet: l.world.id,
    owner: l.world.owner,
    observed: l.world.at,
  }))
  const { reserve } = boundaries(b),
    minOre = Math.max(order.minimum, board.minimum),
    ceiling = Math.min(order.risk, board.risk)
  const terms: PackGuard = {
    token,
    reserve,
    minOre,
    permits(actor, target, stage) {
      const current = room(),
        now = Date.now()
      if (!current || current.token !== token || document.hidden || location.hash !== '#predation' || now < since)
        return false
      const next = current.b,
        m = next.m
      const all = inventory(),
        pledges = verifiedPledges(),
        limit = boundaries(next)
      if (
        !pledges ||
        !all ||
        stop(next, pledges, all) ||
        limit.reserve > reserve ||
        limit.minimum > minOre ||
        limit.risk < ceiling
      )
        return false
      const route = pack.lines.find((l) => l.hand.id === actor.id)
      if (
        !route ||
        target.planetId !== route.world.id ||
        target.ownerId !== route.world.owner ||
        threat(next, actor, target, all) ||
        target.ore < route.world.ore ||
        target.risk > ceiling ||
        (stage === 'depart' && (!stamped(target, now) || now - route.world.at > 90000 || now - since > 90000))
      )
        return false
      if (Object.values(m.campaign.fleets).filter((f) => f.enabled).length > 2) return false
      for (const origin of traces.values()) {
        const local = m.state.bodies[origin.id]
        const p = actor.id === origin.id ? actor : local
        const owner = m.identities.find((i) => i.playerId === origin.id)
        if (
          !local ||
          !p ||
          owner?.address !== origin.address ||
          p.guildId !== origin.guild ||
          p.planetId !== origin.home ||
          p.fleetId !== origin.fleet ||
          p.substationId !== origin.branch ||
          p.id !== origin.id ||
          local.fleetId !== p.fleetId ||
          local.planetId !== p.planetId ||
          local.guildId !== p.guildId
        )
          return false
        const rule = m.campaign.policy(p.id)
        const floor = Math.max(reserve, rule.reserveWatts ?? 0)
        if (p.id === guard) {
          if (m.tasks[p.id] || home(next, p, pledges, floor, now)) return false
          continue
        }
        if (stay(next, p.id)) return false
        if (stage === 'depart') {
          // Each partner must still be safe. The first may already be in
          // transit when the second reaches its last synchronous check.
          if (common(next, p, pledges, floor, now) || p.ore > origin.ore) return false
          const cap = m.campaign.safeguards.limit
          if (cap !== null) {
            if (!p.substationId) return false
            const exposure = m.campaign.belief(p.substationId, cap, p)
            if (!exposure.evidence || exposure.exposed > cap) return false
          }
        }
        if (p.id !== actor.id) continue
        if (stage === 'seize' && (common(next, p, pledges, floor, now) || p.ore > origin.ore)) return false
        if (
          stage === 'depart' &&
          (!(p.charge >= 5) || raidHold(p, rule, { watts: reserveFor(pledges, p.id, now) }))
        )
          return false
      }
      return true
    },
  }
  return b.m.campaign.armWar({ reserve: guard, ceiling, trace }, terms)
}
