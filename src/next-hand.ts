import type { Being } from './being'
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
          : p.mine.solvedToday !== false || !p.mine.online
      )
        continue
      return { id: h.id, key, when, guild, family: hands.map((hand) => hand.id) }
    }
  }
}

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
