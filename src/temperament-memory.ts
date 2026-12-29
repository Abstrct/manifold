import type { Being } from './being'
import { voices } from './continuity-weave'
import { icons, remembered } from './temper'
import { words } from './lived'
import type { Effect } from './sonify'
import { intent, mainDrive, purposes, tones, vocation, type Feeling, type Heritage } from './will'

// The body is the source of a sound. A whole-mind feeling has no bearing.
// Never derive a name call or spoken words from a player's private writing.
export type MemoryCue = {
  color: string
  title: string
  detail: string
  spoken: string
  slot?: number
  call?: string
  effect?: Effect
}
export type Scene = MemoryCue & {
  at: number
  hand?: string
  note?: string
  witness?: boolean
}
const count = (n: number, unit: string) => n + ' ' + unit + (n === 1 ? '' : 's')
const steps = (mine: number, refine: number) => count(mine, 'cut') + ' · ' + count(refine, 'refining step')
const voice = (short: string) => short.replaceAll(' · ', '. ')
export function familiar(h: Feeling) {
  const name = h.name?.trim()
  return !name || /^\d+-\d+$/.test(name) || name.length > 32 ? 'Hand ' + (h.slot + 1) : name
}

// A missing ancestor can leave a first calling. A loop or impossible birth
// cannot give a trustworthy origin to either the reading or the timeline.
export function birth(b: Being, h: Feeling): Heritage | undefined {
  if (!b.linked || b.m.preview) return
  const origin = b.self.ancestry[h.id]
  if (!origin) return
  const seen = new Set([h.id])
  let link = origin
  let at = b.now + 5000
  while (link) {
    if (seen.has(link.parent) || !Number.isSafeInteger(link.born) || link.born <= 0 || link.born > at) return
    seen.add(link.parent)
    at = link.born
    link = b.self.ancestry[link.parent]
  }
  return origin
}

// Filter before taking the most recent 80. A productive sibling must not
// push an older moment off the selected hand's own path.
export function episodes(b: Being, selected?: string): Scene[] {
  const { m, self, hands, linked, nights } = b
  const kin = new Map(hands.map((h) => [h.id, h]))
  const mine = linked && !m.preview
  const present = (id: string) => (!selected || selected === id) && kin.has(id)
  const heard = (at: number) => Number.isSafeInteger(at) && at > 0 && at <= b.now + 5000
  const scenes: Scene[] = []
  if (mine) {
    let seen = 0
    for (const mark of m.daylight.marks) {
      if (!present(mark.hand) || !heard(mark.at)) continue
      const h = kin.get(mark.hand)!
      const title = words[mark.kind]
      scenes.push({
        at: mark.at,
        hand: h.id,
        slot: h.slot,
        title,
        effect: remembered[mark.kind],
        color: icons[mark.kind],
        detail: h.name + ' · Witnessed',
        spoken: familiar(h) + '. ' + title,
        witness: true,
      })
      if (++seen === 80) break
    }
    for (const id of Object.keys(self.ancestry)) {
      if (!present(id)) continue
      const h = kin.get(id)!
      const o = birth(b, h)
      if (!o) continue
      const parent = kin.get(o.parent)
      const role = vocation[o.inherited]
      scenes.push({
        at: o.born,
        hand: id,
        slot: h.slot,
        title: h.name + ' answered.',
        effect: 'newborn',
        color: tones.Multiply,
        detail: (parent?.body ? parent.name + ' gave me a first calling' : 'My first calling') + ' · ' + role,
        spoken: (parent?.body ? familiar(parent) + '. ' : '') + familiar(h) + ' answered as ' + role + '.',
      })
    }
    const raids = new Set<string>()
    for (const e of m.campaign.records) {
      if (
        !present(e.actor.id) ||
        !e.id ||
        raids.has(e.id) ||
        !heard(e.time) ||
        e.disposition !== 'returned' ||
        !e.destination ||
        !e.report
      )
        continue
      raids.add(e.id)
      const h = kin.get(e.actor.id)!
      const won = e.report.outcome === 'won'
      const lost = e.report.outcome === 'lost'
      if (!won && !lost && e.report.outcome !== 'withdrew') continue
      if (!Number.isSafeInteger(e.report.ore) || e.report.ore < 0 || (!won && e.report.ore !== 0)) continue
      const title = won
        ? 'I came home with ' + e.report.ore.toLocaleString() + ' ore.'
        : lost
          ? 'I lost a raid.'
          : 'I withdrew.'
      scenes.push({
        at: e.time,
        hand: h.id,
        slot: h.slot,
        title,
        effect: won ? 'raidWon' : lost ? 'raidLost' : 'fleet',
        color: won ? tones.Consume : tones.Dominate,
        detail: h.name + ' · Raid report, dated by departure',
        spoken: familiar(h) + '. ' + title,
        witness: true,
      })
    }
    for (const e of m.memories) {
      const at = Date.parse(e.time)
      if (!present(e.playerId) || !heard(at) || !e.id.startsWith('sortie.' + e.playerId + '.') || !(e.height > 0))
        continue
      const shot = e.label === 'Sortie' && /^Artillery volley [123] of 3\.$/.test(e.detail)
      if (!shot && e.label !== 'Duel returned') continue
      const h = kin.get(e.playerId)!
      scenes.push({
        at,
        hand: h.id,
        slot: h.slot,
        title: e.detail,
        detail: h.name + ' · ' + (shot ? 'Recoil' : 'Return'),
        color: shot ? tones.Dominate : tones.Endure,
        effect: shot ? 'volley' : 'arrival',
        spoken: familiar(h) + '. ' + (shot ? e.detail : 'Duel returned.'),
        witness: true,
      })
    }
    for (const e of m.chronicle.ledger.preserved) {
      const at = Date.parse(e.time)
      if (!present(e.playerId) || !heard(at)) continue
      const h = kin.get(e.playerId)!
      scenes.push({
        at,
        hand: h.id,
        slot: h.slot,
        title: 'A private memory.',
        detail: h.name + ' · Private',
        note: e.label + ' · ' + e.detail,
        color: tones.Silence,
        effect: 'bearing',
        spoken: 'A private memory.',
      })
    }
  }
  if (!selected)
    for (const moment of self.moments) {
      if (!heard(moment.at)) continue
      const k = mainDrive(moment.weights)
      const label = purposes[moment.purpose].title
      const origin = mine ? 'Choice' : 'Rehearsal'
      const call = label + ' · ' + voices[k].title
      scenes.push({
        at: moment.at,
        title: intent[k],
        call,
        color: tones[k],
        detail: label + ' · ' + count(moment.hands, 'hand') + ' · ' + origin,
        spoken: origin + '. ' + voice(call) + '.',
      })
    }
  for (const log of nights) {
    if (!log.ended || !heard(log.last) || log.public !== !mine) continue
    if (selected) {
      if (!mine || !present(selected)) continue
      const hand = log.hands.find((item) => item.playerId === selected)
      if (!hand) continue
      const h = kin.get(selected)!
      const { mine: cuts, refine, gaps } = hand.totals
      const broken = log.interrupted || log.suspensions || gaps || !hand.live
      const title = broken ? 'A gap in a Dream.' : 'A Dream in this hand.'
      const detail = steps(cuts, refine)
      scenes.push({
        at: log.last,
        hand: h.id,
        slot: h.slot,
        title,
        detail: h.name + ' · ' + detail,
        color: tones.Understand,
        effect: broken ? 'lost' : 'steady',
        spoken: familiar(h) + '. ' + (broken ? 'Dream with gaps. ' : 'Dream. ') + voice(detail) + '.',
      })
      continue
    }
    const mineSteps = log.hands.reduce((n, h) => n + h.totals.mine, 0)
    const refined = log.hands.reduce((n, h) => n + h.totals.refine, 0)
    const summary = steps(mineSteps, refined)
    const interrupted = log.interrupted || log.suspensions
    const gaps = log.hands.some((h) => !h.live || h.totals.gaps)
    const call =
      (log.public ? 'Public ' : '') + (interrupted ? 'Interrupted Dream' : gaps ? 'Dream with gaps' : 'Dream')
    scenes.push({
      at: log.last,
      title: interrupted ? 'I lost part of a Dream.' : gaps ? 'Part of me fell silent.' : 'I remember a night.',
      detail: (log.public ? 'Public · ' : '') + count(log.hands.length, 'hand') + ' · ' + summary,
      call,
      color: tones.Understand,
      spoken: call + '. ' + voice(summary) + '.',
    })
  }
  return scenes.sort((a, b) => b.at - a.at).slice(0, 80)
}

export const voicesForRole = {
  mine: { effect: 'mine', color: tones.Consume },
  refine: { effect: 'refine', color: tones.Multiply },
  guard: { effect: 'charge', color: tones.Endure },
  hunt: { effect: 'raid', color: tones.Dominate },
  explore: { effect: 'fleet', color: tones.Understand },
} as const
