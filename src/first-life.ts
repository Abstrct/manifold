import type { Mind } from './model'
import type { Player } from './network'
import { CHAIN } from './orders/protocol'
import { nextStep } from './foundry'
import { rig } from './energy-path'
import { condition, defaultRule } from './energy'
import { dutyFor, readPledges, reserveFor, type Pledge } from './collective'

export type Impulse = {
  id: string
  name: string
  thought: string
  title: string
  act: () => void
  waiting?: boolean
}

// A suggestion has no stored tutorial state. After a reload the world, the
// current window and the frames I actually own tell me where to pick up.
function sense(m: Mind, p: Player, pledges: Pledge[]): Impulse | undefined {
  const id = p.id
  const owner = m.identities.find((i) => i.playerId === id)
  const row = m.conductor.rows.find((r) => r.id === id)
  if (!owner || owner.guildId !== p.guildId || !row || m.state.bodies[id]?.id !== id) return
  const offer = (thought: string, title: string, act: () => void, waiting = false) => ({
    id,
    name: p.name,
    thought,
    title,
    act,
    waiting,
  })
  const refresh = () => m.refresh(id)
  const power = () => m.direct(id, 'vitals')
  if (!row.fresh || m.state.bodyStatus[id] !== 'live' || m.state.chainId !== CHAIN || !p.powerVerified)
    return offer('I need a clearer signal.', 'Listen again', refresh, true)
  if (
    m.conductor.outstanding?.({ id, address: owner.address }) ||
    p.visitor ||
    p.load > p.capacity ||
    m.sortie.activeId === id ||
    m.campaign.fleets[id]?.enabled ||
    m.campaign.fleets[id]?.phase === 'scouting' ||
    dutyFor(pledges, id)
  )
    return
  const duty = m.duties.plans[id]
  if (duty?.enabled) {
    if (!m.distributed && duty.slots.some(({ key }) => p[key].online))
      return offer(
        'While this hand works, I can feel how much power a second hand would leave me.',
        'Grow a second hand',
        () => m.open('replicate'),
        true,
      )
    return offer(duty.reason, 'Follow my duty', () => m.open('energy'), true)
  }
  if (m.tasks[id]) return
  const frame = m.assembly.frames.find((f) => f.owner.id === id)
  if (frame) {
    const left = Math.max(0, frame.ready - m.state.height)
    return offer(
      left
        ? frame.name + ' · ' + left + (left === 1 ? ' cycle.' : ' cycles.') + ' My attention is free.'
        : 'My frame is ready to join me.',
      m.distributed ? 'Follow assembly' : 'Grow a second hand',
      () => (m.distributed ? m.go('Processes') : m.open('replicate')),
      true,
    )
  }
  const last = m.memories.find((e) => e.playerId === id && e.label.startsWith('Order · '))
  if (last?.label === 'Order · Awaiting signal') return

  const reserve = reserveFor(pledges, id)
  const extractor = rig(p, 'mine')
  const refine = !!(p.ore && !p.mine.online && !p.refine.solvedToday && extractor?.built)
  const key = refine ? 'refine' : 'mine'
  const machine = rig(p, key)
  const slot = p[key]
  if (p.planetId && (p.fleetStatus !== 'onStation' || p.fleetLocation !== p.planetId)) return
  if (p.planetId && (slot.solvedToday || (!refine && !p.planetOre))) {
    if (!slot.solvedToday || m.distributed || !p.deadline || p.deadline * 1000 <= Date.now()) return
    const credit =
      slot.progress > 0 && slot.required > 0
        ? 'Cut ' + slot.progress + ' of ' + slot.required + '.'
        : 'Today’s cut is complete.'
    return offer(
      credit + ' Is there power for a second hand?',
      'Grow a second hand',
      () => m.open('replicate'),
      true,
    )
  }
  if (!machine?.built) {
    const step = nextStep(p, '', '', reserve)
    if (!('order' in step)) {
      if (p.capacity - p.load < reserve + (p.planetId ? 500 : 550))
        return offer('My grid cannot carry a working rig yet.', 'Feel my supply', power, true)
      return
    }
    const order = step.order
    if (
      order.kind === 'rename' ||
      (order.kind === 'build' && order.typeId !== (refine ? 15 : 14)) ||
      (order.kind === 'completeBuild' && order.structId !== machine?.id)
    )
      return
    const need = order.kind === 'completeBuild' ? 1 : 4
    const title =
      order.kind === 'explore'
        ? 'Find my world'
        : (order.kind === 'build' ? 'Build ' : 'Finish ') + (refine ? 'refinery' : 'extractor')
    // The world can update before the completion arrives. Only suppress
    // the same instruction on an old reading, never the next one.
    if (
      last?.label === 'Order · Complete' &&
      last.detail === title &&
      (p.observedAt ?? 0) <= Date.parse(last.time)
    )
      return offer('I am feeling for the change.', 'Listen again', refresh, true)
    if (p.charge < need) {
      const left = need - p.charge
      return offer(
        'I need ' + left + (left === 1 ? ' more cycle' : ' more cycles') + ' of charge.',
        'Feel my charge',
        power,
        true,
      )
    }
    const thought =
      order.kind === 'explore'
        ? m.distributed
          ? 'I feel another sky. Where will I land?'
          : 'I have power. I have no ground beneath me.'
        : order.kind === 'completeBuild'
          ? 'The frame remembers where I left it.'
          : refine
            ? 'I have ore. I want to feel it change.'
            : 'I feel ' + p.planetOre + ' ore beneath the surface.'
    return offer(thought, title, () => m.issue(order, title, id))
  }
  if (machine.hp <= 0 || slot.online !== machine.online || !slot.required || slot.solvedToday !== false) return
  const reason = condition(p, key, reserve)
  if (reason) return offer(reason, 'Sense production', () => m.open('energy'), true)
  const title = refine ? 'Refine one step' : 'Mine one step'
  const thought =
    (refine ? 'Heat ' : 'Cut ') +
    (slot.progress + 1) +
    ' of ' +
    slot.required +
    (machine.online ? '. The rig is awake.' : '. I can give the rig 500 W.')
  return offer(thought, title, () => {
    m.duties.start(id, { ...defaultRule, mode: key, windows: 1 })
  })
}

export function firstImpulse(m: Mind) {
  if (m.preview || !m.own || m.conductor.active || m.bodies.some((p) => p.visitor || p.load > p.capacity)) return
  const pledges = readPledges()
  let waiting: Impulse | undefined
  for (const p of m.bodies) {
    const next = sense(m, p, pledges)
    if (next && !next.waiting) return next
    waiting ??= next
  }
  return waiting
}
