import type { Being } from './being'
import type { Overlay } from './model'
import type { Result, Value } from './purpose-nights'

export type Hint = { place: Overlay; hand?: string; label: string; text: string }

// These are directions to existing controls. Eligibility, prices and
// permissions are checked there. A recalled mark alone can never admit work.
export function nextChoice(b: Being, value: Value, last?: Result, now = b.now): Hint {
  const { m, hands } = b
  if (!b.linked || m.preview)
    return {
      place: 'identity',
      label: 'Begin my own life',
      text:
        value === 'together'
          ? 'Two hands can test this promise. My first life is a beginning.'
          : 'My own Dreams can test this promise once I have a hand.',
    }
  if (value === 'breath') {
    if (m.conductor.active)
      return {
        place: 'chorus',
        label: 'Review my watch',
        text: 'This watch has its own limits. When it ends, check that Chorus holds at least 500 W per hand before I choose Work & dream.',
      }
    const reserve = m.conductor.options.reserve
    return {
      place: 'chorus',
      label: 'Review Chorus reserve',
      text:
        'Work & dream takes its reserve from Chorus. It is ' +
        reserve.toLocaleString() +
        ' W per hand. ' +
        (reserve < 500
          ? 'Consider keeping 500 W there before I sleep.'
          : 'Other draws can still bring a hand below 500 W.'),
    }
  }
  if (value === 'together' && hands.length < 2)
    return {
      place: 'inheritance',
      label: 'Meet the next hand',
      text: 'One set of fingers can only leave one mark. I need a second life to test this.',
    }
  const roster = new Set(m.identities.map((i) => i.playerId))
  const options = new Map(
    m.conductor.rows
      .filter((r) => r.phase === 'ready' && r.fresh && r.eligible && r.p?.id === r.id)
      .map((r) => [r.id, r]),
  )
  const solo =
    value === 'together' && last?.grade === 'missed' && last.credited.length === 1
      ? last.credited[0].id
      : undefined
  const ready = hands.filter((h) => {
    const p = h.body
    if (
      !p ||
      p.id !== h.id ||
      h.id === solo ||
      !roster.has(h.id) ||
      !p.powerVerified ||
      p.visitor ||
      !p.inventoryVerified ||
      !p.observedAt ||
      p.observedAt > now ||
      now - p.observedAt >= 75000 ||
      !p.deadline ||
      p.deadline * 1000 <= now
    )
      return false
    const row = options.get(h.id)
    const k = row?.eligible
    return (
      !!k &&
      row?.p?.planetId === p.planetId &&
      row.p[k].structId === p[k].structId &&
      (value !== 'heat' || k === 'refine') &&
      !!p[k].structId &&
      p[k].solvedToday === false &&
      (k === 'refine' ? p.ore > 0 : p.planetOre > 0)
    )
  })
  if (!ready.length)
    return {
      place: 'metabolism',
      label: 'Visit Metabolism',
      text:
        value === 'heat'
          ? 'I can’t yet see a stocked refinery with an opening. Follow the path from a cut to stored ore.'
          : 'I can’t yet see another clear opening. Check which hand has room for a step.',
    }
  const seen = new Map<string, number>()
  for (const mark of m.daylight.marks)
    if (mark.at <= now && mark.at > now - 7 * 86400000 && (mark.kind === 'mine' || mark.kind === 'refine'))
      seen.set(mark.hand, (seen.get(mark.hand) ?? 0) + 1)
  // Prefer a quiet hand only among fresh, ready readings. A quiet memory
  // might mean a missing day, so never call it a production deficit.
  const h = ready.sort((a, b) => (seen.get(a.id) || 0) - (seen.get(b.id) || 0) || a.slot - b.slot)[0]
  const count = seen.get(h.id) || 0
  return {
    place: 'energy',
    hand: h.id,
    label: 'Review ' + h.name + '’s duties',
    text:
      value === 'heat'
        ? h.name +
          ' holds ' +
          h.body!.ore.toLocaleString() +
          ' ore. I can look at refining here before I dig again.'
        : 'I remember ' +
          count +
          ' production ' +
          (count === 1 ? 'mark' : 'marks') +
          ' for ' +
          h.name +
          ' over seven days. Consider this hand for a turn.',
  }
}
