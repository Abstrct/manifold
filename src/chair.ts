import { interpretations, marks, type Passage } from './crossing'
import { reading, stops, type Instance, type Rule } from './instinct'
import type { NetworkEvent, Player } from './network'

export type Act = { id: string; source: string; title: string; doubt: string }
export const reasons = {
  pair: 'A promise matters most when I am close to keeping it.',
  running: 'I want to finish what these hands began.',
  stores: 'What I have is already worth protecting.',
}
export type Principle = keyof typeof reasons
export type Story = { acts: Act[]; reject: number; rule: Principle; time: number }
export function recallStory(v: unknown): Story | undefined {
  if (!v || typeof v !== 'object') return
  const s = v as Story
  if (
    !Array.isArray(s.acts) ||
    s.acts.length !== 3 ||
    s.acts.some(
      (a) =>
        !a ||
        ![a.id, a.source, a.title, a.doubt].every((x) => typeof x === 'string' && x.length > 0 && x.length < 320),
    ) ||
    new Set(s.acts.map((a) => a.id)).size !== 3 ||
    ![0, 1, 2].includes(s.reject) ||
    !Object.hasOwn(reasons, s.rule) ||
    !Number.isSafeInteger(s.time) ||
    s.time < 1 ||
    s.time > 8.64e15
  )
    return
  return s
}
export function evidence(last: Passage | undefined, own: string[], events: NetworkEvent[]) {
  const list: Act[] = []
  if (last)
    last.marks.forEach((mark, i) =>
      list.unshift({
        id: 'dream.' + last.at + '.' + i,
        source: 'Dream · ' + (i + 1),
        title: marks[mark],
        doubt: interpretations[mark],
      }),
    )
  const ids = new Set<string>()
  for (const e of events) {
    if (!own.includes(e.playerId) || ids.has(e.id) || !e.detail) continue
    const raid = e.id.startsWith('raid.' + e.playerId + '.')
    if (!raid && (!e.id.startsWith('own-' + e.playerId + '-') || e.label !== 'Order · Complete')) continue
    ids.add(e.id)
    list.push({
      id: e.id,
      source: (raid ? 'Patrol' : 'Order') + ' · ' + new Date(e.time).toLocaleDateString(),
      title: (raid ? e.label + ' · ' : '') + e.detail.slice(0, 164),
      doubt: raid
        ? 'Measuring an opponent improves the next attack.'
        : 'Following a plan conserves attention for other work.',
    })
  }
  return list
}
export const premise: Instance = { ore: 1, progress: 5, required: 6, active: true }
export function consider(facts: Instance, instinct: Rule, standing: Rule, proposal: Principle) {
  const habitual = stops(instinct, facts)
  return { before: habitual || stops(standing, facts), after: habitual || stops(proposal, facts) }
}
export function testimony(bodies: Player[], instinct: Rule, standing: Rule, proposal: Principle) {
  let seen = 0,
    more = 0,
    less = 0
  for (const p of bodies) {
    const facts = reading(p)
    if (!facts) continue
    const { before, after } = consider(facts, instinct, standing, proposal)
    seen++
    more += Number(!before && after)
    less += Number(before && !after)
  }
  return { seen, more, less }
}
