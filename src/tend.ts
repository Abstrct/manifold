import type { Being } from './being'
import { canInstinct, productionLimit, projectInstinct, type Chord } from './conductor'
import { embody, maxHands } from './will'
import { read } from './model'
import { CHAIN } from './orders/protocol'
import { point } from './sonify'

type Motion = 'cut' | 'heat' | 'frame' | 'held' | 'still'
export type PalmLine = { slot: number; name: string; motion: Motion; phase: number }
export type Palm = ReturnType<typeof palm>
export const sweep = 3200
export const expire = 8500

export function sweepPhase(slot: number) {
  const p = point(slot)
  return ((Math.atan2(p.y, p.x) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)
}
const ready = (r?: Chord): Motion => {
  if (!r || !r.fresh || r.phase === 'held' || r.phase === 'external') return 'held'
  if (r.phase === 'build' || r.assemblyReady || (r.phase === 'ready' && r.care?.kind === 'frame')) return 'frame'
  if (r.phase === 'refine' || r.eligible === 'refine') return 'heat'
  if (r.phase === 'mine' || r.eligible === 'mine') return 'cut'
  return 'still'
}

// A short watch of the hands at home. Reuse the same desires, commitments,
// shift rules, exclusions and dispatcher as Instinct. Nothing is persisted.
export function palm(b: Being, one: boolean, now = Date.now()) {
  const { m, hands, linked, self, choice, history, bounds } = b
  const c = m.conductor
  const id = new Map(hands.map((h) => [h.id, h]))
  const ring = linked
    ? m.identities
        .slice(0, maxHands)
        .map((i) => id.get(i.playerId)!)
        .filter(Boolean)
    : hands.slice(0, maxHands)
  const permits = embody(self, ring, history, { ...bounds, frames: 1 }, c.deferred).plan.frames > 0
  const plan = {
    ...choice.plan,
    minutes: 30,
    reserve: Math.max(575, choice.plan.reserve, c.options.reserve),
    workers: Math.min(2, ring.length, choice.plan.workers, c.options.workers, productionLimit()),
    patrols: 0,
    frames: permits && one ? 1 : 0,
    rest: false,
  }
  const busy = c.current().active || c.active
  const rows = new Map((busy ? c.rows : linked ? projectInstinct(m, plan, now) : []).map((row) => [row.id, row]))
  const owned = ring.filter((h) => rows.get(h.id)?.owned)
  const forming = busy
    ? ring.flatMap((h) => {
        const row = rows.get(h.id)
        if (!row?.fresh || row.phase === 'external' || row.owned || !row.forming?.length) return []
        return [h.name + ' · ' + row.forming[0]]
      })
    : []
  // A public reading can distinguish a powered rig, never its owner's work.
  const lines: PalmLine[] = ring
    .map((h) => {
      const p = h.body
      const mark: Motion = !p
        ? 'held'
        : p.refine.online
          ? 'heat'
          : p.mine.online
            ? 'cut'
            : p.structs.some((u) => !u.built)
              ? 'frame'
              : 'still'
      return {
        name: h.name,
        slot: h.slot,
        motion: linked
          ? busy && rows.get(h.id)?.fresh && !!rows.get(h.id)?.forming?.length
            ? 'frame'
            : ready(rows.get(h.id))
          : mark,
        phase: sweepPhase(h.slot),
      }
    })
    .sort((a, b) => a.phase - b.phase)
  const moving = lines.filter((l) => l.motion !== 'held' && l.motion !== 'still')
  const held = lines.filter((l) => l.motion === 'held').length
  const allowed =
    linked &&
    !m.preview &&
    m.own &&
    !choice.observeOnly &&
    m.state.chainId === CHAIN &&
    read<string>('active', '') === 'linked' &&
    !!m.identities.length &&
    m.identities.length <= maxHands &&
    m.identities.length === ring.length &&
    !m.afterTurn.active &&
    !m.sortie.activeId &&
    !busy
  const matching =
    !!ring.length &&
    ring.every((h) => {
      const p = h.body
      return (
        p &&
        p.id === h.id &&
        p === m.state.bodies[h.id] &&
        p.observedAt &&
        p.observedAt <= now &&
        now - p.observedAt < 75000 &&
        p.powerVerified &&
        m.state.bodyStatus[h.id] === 'live' &&
        !p.visitor &&
        p.load <= p.capacity &&
        rows.get(h.id)?.fresh === true
      )
    })
  const reason = !linked
    ? ''
    : busy
      ? 'A watch is already here.'
      : choice.observeOnly
        ? 'I chose to be still.'
        : m.identities.length > maxHands
          ? 'I can reach up to ' + maxHands + ' in Instinct.'
          : !allowed
            ? 'I need to finish my earlier work.'
            : !matching
              ? 'I need a clear reading from every hand, with visitors gone and enough power.'
              : !canInstinct(m, now)
                ? 'Let the other orders finish first.'
                : !moving.length
                  ? 'No rig or frame can begin now.'
                  : ''
  // A live update may add spare watts or advance the clock. It may not
  // change the roster, worlds, rigs, promised work or limits under a hold.
  const key = linked
    ? JSON.stringify([
        plan,
        m.identities.map((i) => {
          const p = m.state.bodies[i.playerId]
          return [
            i.playerId,
            i.address,
            i.guildId,
            p?.planetId,
            p?.fleetId,
            p?.deadline,
            p?.ore,
            p?.mine.progress,
            p?.refine.progress,
            p?.visitor,
            p?.fleetStatus,
            id.get(i.playerId)?.reserved,
            p?.structs.map((u) => [u.id, u.built, u.online]),
            ready(rows.get(i.playerId)),
          ]
        }),
      ])
    : 'witness'
  return { plan, key, lines, held, moving, permits, reason, owned, forming, busy }
}

export function canRelease(start: Palm, latest: Palm, live: boolean, elapsed: number) {
  return (
    live &&
    elapsed >= sweep &&
    elapsed < expire &&
    !start.reason &&
    !latest.reason &&
    !latest.busy &&
    !start.busy &&
    !!start.moving.length &&
    !!latest.moving.length &&
    start.key !== 'witness' &&
    start.key === latest.key
  )
}
