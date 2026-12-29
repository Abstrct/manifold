import type { Being } from './being'
import type { Player } from './network'
import { publicSight } from './rival'
import { defaultRaidPolicy, raidHold, rankTargets, type RaidPolicy, type RaidTarget } from './strategy'
import { flagship, type Forecast } from './raid-log'
import { measured, player, stamped } from './predation-history'

export type Row = {
  id: string
  slot: number
  name: string
  body?: Player
  source: 'mine' | 'public' | 'missing'
  reserve: number
  rule: RaidPolicy
  hold?: string
  busy: boolean
  sample: boolean
  targets: RaidTarget[]
  reason?: string
}
function live(p: Player | undefined, at: number, time: string) {
  const lag = at - Date.parse(time)
  return p?.observedAt && at >= p.observedAt && at - p.observedAt < 90000 && lag >= -5000 && lag < 20000
}
export function field(b: Being, now: number, inventory: string[]): Row[] {
  const { m } = b,
    c = m.campaign
  const local = new Set([...inventory, ...m.identities.map((i) => i.playerId)])
  const unresolved = new Set(c.records.filter((f) => f.disposition === 'unknown').map((f) => f.destination))
  const subjects = b.hands.length
    ? b.hands
    : !b.linked && !m.preview && m.state.player
      ? [
          {
            id: m.state.player.id,
            slot: 0,
            name: m.state.player.planetName || m.state.player.name,
            reserved: 0,
          },
        ]
      : []
  return subjects.map((h) => {
    const own = b.linked && m.own && !m.preview && m.identities.some((i) => i.playerId === h.id)
    const remote = !b.linked && !m.preview && h.id === m.state.player.id
    const p = remote ? m.state.player : m.state.bodies[h.id]
    const status = remote ? m.state.status : m.state.bodyStatus[h.id]
    const body = p?.id === h.id && status === 'live' && live(p, now, m.state.time) ? p : undefined
    const f = own ? c.fleets[h.id] : undefined
    const name = body?.planetName || body?.name || h.name || h.id
    const busy = !!(
      f?.enabled ||
      f?.phase === 'scouting' ||
      m.tasks[h.id] ||
      m.duties.plans[h.id]?.enabled ||
      m.assembly.frames.some((v) => v.owner.id === h.id) ||
      m.sortie.activeId === h.id ||
      c.war?.active
    )
    if (!own) {
      const visible = body && publicSight(body, now)
      return {
        id: h.id,
        slot: h.slot,
        name,
        body,
        reserve: 0,
        rule: defaultRaidPolicy,
        source: body ? 'public' : 'missing',
        hold: 'Public observation only',
        busy,
        sample: false,
        targets: visible
          ? [
              {
                ...visible,
                guildId: body?.guildId,
                score: 0,
                risk: 0,
                reason: '',
                observedAt: body?.observedAt,
                blocked: 'Public observation only',
              },
            ]
          : [],
      }
    }
    const view = c.warRow(h.id)
    const rule = c.policy(h.id)
    const hold = !body ? 'Home signal faded.' : view.hold || (busy ? 'This hand already has work.' : undefined)
    const targets = view.targets.filter(measured).map((t) => {
      const protectedId =
        local.has(t.ownerId) ||
        m.memories.some(
          (e) => e.id.startsWith('born.') && (e.planetId === t.planetId || e.playerId === t.ownerId),
        )
      const ally = m.memories.some(
        (e) => e.label === 'World · Ally' && (e.planetId === t.planetId || e.playerId === t.ownerId),
      )
      const blocked = !stamped(t, now)
        ? 'Reading faded. Sweep again.'
        : protectedId
          ? 'One of my hands'
          : ally
            ? 'Marked as an ally'
            : unresolved.has(t.planetId)
              ? 'An earlier return is unresolved.'
              : typeof t.guildId !== 'string' ||
                  typeof t.guarded !== 'boolean' ||
                  typeof t.occupied !== 'boolean' ||
                  !Number.isFinite(t.risk) ||
                  !Number.isFinite(t.score)
                ? 'Incomplete reading.'
                : body?.guildId && t.guildId === body.guildId
                  ? 'My guild'
                  : t.blocked || hold
      return { ...t, blocked: blocked || undefined }
    })
    return {
      id: h.id,
      slot: h.slot,
      name,
      body,
      reserve: h.reserved,
      source: body ? 'mine' : 'missing',
      rule,
      hold,
      busy,
      reason: f?.reason,
      targets,
      sample: !!(body && !busy && !view.reserveHold && player(h.id)),
    }
  })
}
export function candidate(rows: Row[]) {
  return (
    rows.find((r) => r.targets.some((t) => !t.blocked)) ||
    rows.find((r) => r.sample && !r.hold) ||
    rows.find((r) => r.sample) ||
    rows.find((r) => r.body) ||
    rows[0]
  )
}
export function team(rows: Row[], id: string) {
  const first = rows.find((r) => r.id === id)
  if (!first?.sample || !first.body) return []
  const siblings = rows
    .filter((r) => r.id !== id && r.sample && r.body?.guildId === first.body!.guildId)
    .sort((a, b) => Number(!!a.hold) - Number(!!b.hold) || a.slot - b.slot)
  return [first, ...siblings.slice(0, 2)]
}
export const replies = [
  'As seen',
  'Their guard moves',
  'Another fleet arrives',
  'Stores empty',
  'My supply breaks',
  'Home under threat',
] as const
export type Reply = (typeof replies)[number]
export type Line = {
  reply: Reply
  reason: string
  cost: string
  exit: string
  alternate?: RaidTarget
  open: boolean
}
export function answers(r: Row, target: RaidTarget): Line[] {
  const p = r.body
  if (!p || r.source !== 'mine') return []
  const next = r.targets.find((t) => !t.blocked && t.planetId !== target.planetId && t.ownerId !== target.ownerId)
  const baseline = target.blocked || r.hold
  function line(reply: Reply, reason: string, cost: string, exit: string, open = false, fallback = false) {
    return { reply, reason, cost, exit, open, alternate: fallback ? next : undefined }
  }
  const watch = line(
    'As seen',
    baseline || 'A possible opening',
    target.ore + ' ore visible. A seizure is uncertain.',
    baseline ? 'Hold at home.' : 'Recheck the world before leaving.',
    !baseline,
  )
  // Replay just this counterfactual. The live object and its prohibitions
  // remain unchanged, including every incomplete surface.
  const pressure = target.guarded
    ? {
        ...target,
        away: true,
        guarded: false,
        escorts: 0,
        constraint: target.constraint === 'Command Ship on station' ? undefined : target.constraint,
      }
    : { ...target, away: false, guarded: true }
  const test = rankTargets(p, [pressure], {
    bodies: [],
    lessons: [],
    avoid: [],
    memories: [],
    identities: [],
    policy: r.rule,
    replay: true,
    obligations: { watts: r.reserve },
  })[0]
  const gate = target.guarded
    ? baseline === 'Command Ship on station'
      ? r.hold || test?.blocked
      : baseline
    : 'Command Ship on station'
  const guard = line(
    'Their guard moves',
    gate || 'A new survey could reveal an opening.',
    target.guarded
      ? 'If the guard leaves, hidden emplacements still matter.'
      : 'A returning guard can stall the raid and expose my ship.',
    target.guarded ? 'Read the surface again.' : 'Recall if the opening closes.',
    false,
    !target.guarded,
  )
  const visitor = line(
    'Another fleet arrives',
    'One visitor has the opening.',
    'Waiting exposes ' + p.ore + ' ore at home.',
    'Leave the queue.',
    false,
    true,
  )
  const empty = line(
    'Stores empty',
    'The haul falls below my floor.',
    'A return could carry nothing.',
    'Withdraw before finishing.',
    false,
    true,
  )
  const share = p.supplyShare
  const short = p.powerVerified && share != null && Number.isFinite(share) && share >= 0 && share <= p.capacity
  const gap = short ? Math.round((p.capacity - p.load - share) * 1000) / 1000 : null
  const supply = line(
    'My supply breaks',
    short
      ? raidHold({ ...p, capacity: p.capacity - share }, r.rule, { watts: r.reserve }) ||
          'My own power could cover the load.'
      : 'I cannot separate this supply.',
    gap === null ? 'Power at home becomes uncertain.' : gap + ' W before my reserve if the relay goes dark.',
    'Hold before leaving. Restore power if stranded.',
  )
  const home = line(
    'Home under threat',
    'A visitor arrives at home.',
    p.ore + ' stored ore at risk. The actual loss is unknown.',
    'Keep my fleet home or recall it.',
  )
  return [watch, guard, visitor, empty, supply, home]
}

export function pressure(r: Row, now: number) {
  const p = r.body
  if (!p) return
  const hull = flagship(p)
  const window = p.deadline && p.deadline * 1000 > now ? p.deadline * 1000 - now : null
  const work = [p.mine, p.refine].filter((x) => x?.online && !x.solvedToday).length
  return {
    hull: hull && Number.isFinite(hull.hp) && hull.maxHp > 0 ? hull.hp + ' / ' + hull.maxHp : undefined,
    charge: Number.isSafeInteger(p.charge) ? Math.min(5, p.charge) : undefined,
    free: p.powerVerified
      ? Math.round((p.capacity - p.load - r.reserve - (r.rule.reserveWatts ?? 0)) * 1000) / 1000
      : undefined,
    exposed: p.ore,
    work,
    window,
    atRisk: window != null && window < (r.rule.patrolMinutes ?? 30) * 60000 ? work : null,
  }
}

// A shared sweep may be observed by three hands and replayed from the
// short-lived guild cache. Count each owner, world and instant just once.
export function sightings(records: Forecast[], linked: string[], now: number) {
  const map = new Map<string, RaidTarget>()
  for (const entry of records)
    if (linked.includes(entry.actor?.id) && entry.disposition === 'scan' && entry.time <= now)
      for (const t of entry.options)
        if (stamped(t, entry.time) && t.observedAt! <= now)
          map.set([t.ownerId, t.planetId, t.observedAt].join('/'), t)
  const prior = new Map<string, RaidTarget>()
  return [...map.values()]
    .sort((a, b) => a.observedAt! - b.observedAt!)
    .map((t) => {
      const key = t.ownerId + '/' + t.planetId,
        old = prior.get(key)
      prior.set(key, t)
      const change = !old
        ? 'First sighting'
        : old.guarded !== t.guarded
          ? t.guarded
            ? 'Guard present'
            : 'Guard absent'
          : old.occupied !== t.occupied
            ? t.occupied
              ? 'Visitor present'
              : 'Visitor gone'
            : old.ore !== t.ore
              ? (old.ore < t.ore ? '+' : '') + (t.ore - old.ore) + ' stored ore'
              : old.shield !== t.shield
                ? 'Shield changed'
                : 'Same reading'
      return { t, change, previous: old?.observedAt }
    })
    .reverse()
}

export function positions(row: Row) {
  const p = row.body
  if (!p || row.source !== 'mine') return []
  const base = row.rule
  const trials: { name: string; rule: RaidPolicy }[] = [
    { name: 'Protect', rule: { ...base, risk: Math.min(base.risk, 30), yieldBias: 0, maxHomeOre: 0 } },
    { name: 'As ordered', rule: base },
    { name: 'Seek ore', rule: { ...base, minOre: Math.max(2, base.minOre), yieldBias: 100 } },
  ]
  // A trial can only close an opening or reorder those still present.
  // A later turn needs a new, fully checked live observation.
  const snapshot = row.targets.map((t) => ({ ...t, constraint: t.blocked || t.constraint }))
  return trials.map(({ name, rule }) => {
    const ranked = rankTargets(p, snapshot, {
      policy: rule,
      replay: true,
      bodies: [],
      identities: [],
      memories: [],
      avoid: [],
      lessons: [],
      obligations: { watts: row.reserve },
    })
    return { name, rule, ranked, first: ranked.find((t) => !t.blocked) }
  })
}
