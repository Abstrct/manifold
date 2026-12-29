import type { Being } from './being'
import { firstDuty } from './watch-forecast'
import { canInstinct, projectInstinct } from './conductor'
import { openingBounds } from './will'
import type { InstinctPlan } from './instinct-watch'

// This inward gesture belongs to the first cutter, on the first world,
// with a single body. Never grow a new watch out of an existing one.
export function rootOffer(b: Being, now = Date.now()) {
  const { m, linked, choice, hands, self } = b
  if (
    !linked ||
    !m.own ||
    hands.length !== 1 ||
    m.identities.length !== 1 ||
    m.afterTurn.active ||
    m.conductor.active ||
    m.conductor.current().active ||
    choice.observeOnly ||
    self.purpose === 'garden' ||
    choice.drive === 'Silence' ||
    self.weights.Multiply + self.weights.Consume <= 0 ||
    !canInstinct(m, now)
  )
    return
  const h = hands[0],
    p = h.body
  if (
    !p ||
    h.id !== p.id ||
    m.identities[0].playerId !== p.id ||
    m.state.bodies[p.id] !== p ||
    m.state.bodyStatus[p.id] !== 'live' ||
    !p.deadline ||
    p.ore ||
    p.refine.structId ||
    p.structs.some((u) => u.type !== 1 && u.type !== 14) ||
    p.mine.progress > 0 ||
    m.conductor.outstanding({ id: p.id, address: m.identities[0].address })
  )
    return
  // Leave time for the lock and stay short of the next production window.
  const minutes = Math.min(90, Math.floor((p.deadline * 1000 - now - 30000) / 60000))
  if (minutes < 1) return
  const plan: InstinctPlan = {
    workers: 1,
    frames: 1,
    patrols: 0,
    first: 'mine',
    rest: false,
    minutes,
    reserve: Math.max(575, choice.plan.reserve),
    roles: { [p.id]: 'mine' },
    firstTurn: p.id,
  }
  const suggested = firstDuty(projectInstinct(m, plan, now), openingBounds, now)
  if (!suggested) return
  const fixed = { ...plan, frames: suggested.bounds.frames }
  const key = [
    p.id,
    p.planetId,
    p.fleetId,
    p.mine.structId,
    p.deadline,
    fixed.frames,
    fixed.reserve,
    fixed.minutes,
  ].join('/')
  return { plan: fixed, key, detail: suggested.detail }
}
