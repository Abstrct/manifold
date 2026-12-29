import type { Being } from './being'
import type { Player } from './network'
import { signOf, type Origin } from './growth'
import { CHAIN } from './orders/protocol'

// A possibility in the field carries no permission. Pin the exact cut,
// bearing order and parent before the player starts composing a name.
export type Opening = Readonly<{
  id: string
  key: string
  when: 'mine' | 'power'
  guild: Origin
  family: readonly string[]
}>

// A cutter can stay powered after a watch ends. Only a local extraction
// at this world can support a new invitation that waits for its cut.
function extracting({ m }: Being, p: Player) {
  const task = m.tasks[p.id]
  const duty = m.duties.plans[p.id]
  const now = Date.now()
  return (
    task?.owner?.id === p.id &&
    task.owner.planetId === p.planetId &&
    task.name === 'Extracting ore' &&
    p.mine.online === true &&
    !!p.deadline &&
    p.deadline * 1000 > now &&
    (!duty?.enabled ||
      (duty.planetId === p.planetId &&
        duty.until > now &&
        duty.slots.some((s) => s.key === 'mine' && s.id === p.mine.structId))) &&
    p.structs.some(
      (s) =>
        s.id === p.mine.structId &&
        s.type === 14 &&
        s.locationId === p.planetId &&
        s.built &&
        s.hp > 0 &&
        s.online,
    )
  )
}

export function openingFor(b: Being, id?: string): Opening | undefined {
  const { m, hands } = b
  if (
    !b.linked ||
    !m.own ||
    b.choice.observeOnly ||
    m.state.chainId !== CHAIN ||
    !hands.length ||
    m.identities.length !== hands.length ||
    hands.some(
      (h) =>
        !h.body?.planetId ||
        !h.body.powerVerified ||
        h.body.visitor ||
        h.body.load > h.body.capacity ||
        m.state.bodyStatus[h.id] !== 'live',
    )
  )
    return
  // With no bearing held, prefer the newest hand with an earned cut.
  // A finger on one hand never offers an invitation from another.
  const choices = id ? hands.filter((h) => h.id === id) : [...hands].sort((a, b) => b.slot - a.slot)
  for (const when of ['power', 'mine'] as const) {
    for (const h of choices) {
      const key = signOf(h, 'mine')
      const p = h.body!
      const guild = p.guildId
      if (
        !key ||
        (guild !== '0-5' && guild !== '0-1') ||
        !m.identities.some((i) => i.playerId === h.id && i.guildId === guild)
      )
        continue
      if (
        when === 'power'
          ? p.mine.solvedToday !== true || !(p.mine.progress > 0)
          : p.mine.solvedToday !== false || p.id !== h.id || !extracting(b, p)
      )
        continue
      return { id: h.id, key, when, guild, family: hands.map((hand) => hand.id) }
    }
  }
}

// An armed invitation follows the original rig and window. The worker can
// leave before the reading with its credit arrives.
export function stillHere(b: Being, from: Opening) {
  const hand = b.hands.find((h) => h.id === from.id)
  const p = hand?.body
  return (
    !!p &&
    p.guildId === from.guild &&
    signOf(hand, 'mine') === from.key &&
    from.family.length === b.hands.length &&
    from.family.every((id, i) => b.hands[i].id === id) &&
    (from.when === 'mine' || (p.mine.solvedToday === true && p.mine.progress > 0))
  )
}

export function canImagine(b: Being, from: Opening) {
  return stillHere(b, from) && openingFor(b, from.id)?.when === from.when
}
