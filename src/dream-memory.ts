import { dreamSummary, type DreamHand, type DreamLog } from './dream-log'
import type { DreamVoice } from './dream-sound'

type Margin = { slot: number; name: string; at: number; watts: number }

/** Window totals survive detail trimming. Missing observations on older
 * watches stay unknown, even when the last reading looks healthy. */
export function summarizeNight(log: DreamLog) {
  const { hands, working, interrupted, suspensions } = log
  const elapsed = log.last - log.started
  const measured = hands.length > 0 && hands.every((hand) => hand.evidence)
  let closest: Margin | undefined
  let covered = 0,
    unheard = 0,
    tight = 0,
    overloaded = 0,
    margins = 0
  let unanswered = 0,
    waiting = 0,
    holds = 0,
    losses = 0,
    won = 0,
    lost = 0,
    withdrawn = 0
  for (const { evidence, slot, name } of hands) {
    if (!evidence) {
      losses += log.moments.filter((m) => m.slot === slot && m.kind === 'loss').length
      continue
    }
    covered += evidence.covered
    if (evidence.first === undefined) unheard++
    if (evidence.waiting) waiting++
    losses += evidence.losses
    unanswered += evidence.unanswered
    holds += evidence.holds
    won += evidence.won
    lost += evidence.lost
    withdrawn += evidence.withdrawn
    const low = evidence.low
    if (!low) continue
    margins++
    if (low.watts < 0) overloaded++
    if (low.watts < 500) tight++
    if (!closest || low.watts < closest.watts || (low.watts === closest.watts && low.at < closest.at))
      closest = { slot, name, ...low }
  }
  return {
    ...dreamSummary(log),
    hands: hands.length,
    live: hands.filter((h) => h.live).length,
    elapsed,
    working,
    interrupted,
    suspensions,
    coverage: measured && elapsed ? covered / hands.length / elapsed : undefined,
    unheard: measured ? unheard : undefined,
    closest,
    margins: measured ? margins : undefined,
    overloaded: measured ? overloaded : undefined,
    tight: measured ? tight : undefined,
    losses,
    partialLosses: !measured && log.discarded > 0,
    unanswered: measured ? unanswered : undefined,
    waiting: measured && working ? waiting : undefined,
    holds: measured ? holds : undefined,
    won: measured ? won : undefined,
    lost: measured ? lost : undefined,
    withdrawn: measured ? withdrawn : undefined,
  }
}

export type NightSummary = ReturnType<typeof summarizeNight>
export type Passage = {
  title: string
  detail: string
  spoken: string
  // All affected hands share a timbre but retain their own bearings.
  voices: DreamVoice[]
  lead?: DreamVoice
}

// Real-time foreground ceiling, including a local voice that fails to call
// onend. Keep this below Hearing's own watchdog so we can still cancel it.
export const passageLimit = 5100
export const morningLimit = 54_000

function count(n: number, unit: string) {
  return n + ' ' + unit + (n === 1 ? '' : 's')
}
export function signed(n: number) {
  return (n > 0 ? '+' : '') + n
}
export function margin(watts: number) {
  return Math.abs(watts) + (watts < 0 ? ' W short' : ' W free')
}
function change(n: number, unit: string) {
  return unit + (n > 0 ? ' up ' : ' down ') + Math.abs(n) + '.'
}
function voice(hand: DreamHand, state = hand.state): DreamVoice {
  const { slot, load, capacity } = hand
  return { slot, load, capacity, state }
}

/** Up to nine phrases, grouped by sensation. Each is grounded in actual
 * totals or retained reports. No comparison to a projected rate of work. */
export function distillNight(log: DreamLog): Passage[] {
  const s = summarizeNight(log)
  const passages: Passage[] = []
  const { hands } = log
  const add = (title: string, detail: string, spoken: string, voices: DreamVoice[]) => {
    passages.push({ title, detail, spoken, voices, lead: voices[0] })
  }
  const work = [
    count(s.starts, 'task') + ' begun',
    count(s.mine, 'mining step'),
    s.builds && s.builds + ' assembled',
  ]
    .filter(Boolean)
    .join(' · ')
  if (s.mine || s.builds || !s.refine)
    add(
      s.mine || s.builds ? 'What my hands finished' : 'I saw no work credited',
      work,
      s.mine || s.builds
        ? count(s.mine, 'mining step') + ' credited.' + (s.builds ? ' ' + s.builds + ' built.' : '')
        : s.starts
          ? count(s.starts, 'task') + ' begun. No steps seen.'
          : 'I saw no work credited.',
      hands
        .filter((h) => h.totals.mine || h.totals.builds || (!s.mine && !s.builds && h.totals.starts))
        .map((h) => voice(h, h.totals.mine ? 'mine' : h.totals.builds ? 'build' : 'ready')),
    )
  if (s.refine) {
    // Give refining a distinct place even for a single hand that did both.
    add(
      'The heat of refining',
      count(s.refine, 'refining step') + ' credited.',
      count(s.refine, 'refining step') + ' credited.',
      hands.filter((h) => h.totals.refine).map((h) => voice(h, 'refine')),
    )
  }
  if (s.ore || s.alpha)
    add(
      'My stores shifted',
      signed(s.ore) + ' ore · ' + signed(s.alpha) + ' g Alpha · net changes I saw',
      [s.ore && change(s.ore, 'Ore'), s.alpha && change(s.alpha, 'Alpha')].filter(Boolean).join(' '),
      hands
        .filter((h) => h.totals.ore || h.totals.alpha)
        .map((h) => voice(h, h.totals.alpha < 0 || (!h.totals.alpha && h.totals.ore < 0) ? 'rest' : 'credit')),
    )
  const low = s.closest
  if (low) {
    const name = low.name.length > 18 || /^\d+-\d+$/.test(low.name) ? 'Hand ' + (low.slot + 1) : low.name
    const magnitude = Math.abs(low.watts)
    const spoken =
      magnitude > 0 && magnitude < 1
        ? 'under one watt'
        : (Number.isInteger(magnitude) ? '' : 'about ') + count(Math.round(magnitude), 'watt')
    const when = new Date(low.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    add(
      'Where power ran thinnest',
      low.name + ' · ' + when + ' · ' + margin(low.watts),
      name + '. ' + spoken + (low.watts < 0 ? ' short.' : ' free at the low.'),
      hands.filter((h) => h.slot === low.slot).map((h) => voice(h, low.watts < 500 ? 'blocked' : 'rest')),
    )
  } else if (s.margins === 0) {
    add('Power out of reach', 'No verified power readings reached me.', 'Power stayed out of reach.', [])
  }
  if (s.waiting || s.unanswered || s.interruptions || s.holds) {
    const pending = [
      s.unanswered && count(s.unanswered, 'turn') + ' closed without a verified step',
      s.interruptions && count(s.interruptions, 'interrupted order'),
      s.holds && count(s.holds, 'duty stop'),
      s.waiting && s.waiting + ' ready at the last reading',
    ]
      .filter(Boolean)
      .join(' · ')
    add(
      'What remained open',
      pending,
      [
        s.unanswered && count(s.unanswered, 'turn') + ' unconfirmed.',
        s.interruptions && count(s.interruptions, 'order') + ' interrupted.',
        s.holds && !s.interruptions && count(s.holds, 'duty stop') + '.',
        s.waiting && s.waiting + ' still ready.',
      ]
        .filter(Boolean)
        .join(' '),
      hands
        .filter(
          (h) => h.evidence?.waiting || h.evidence?.unanswered || h.evidence?.holds || h.totals.interruptions,
        )
        .map((h) =>
          voice(
            h,
            h.evidence?.waiting && !h.evidence.unanswered && !h.evidence.holds && !h.totals.interruptions
              ? 'ready'
              : 'blocked',
          ),
        ),
    )
  }
  const signals = new Set(log.moments.filter((m) => m.kind === 'signal').map((m) => m.slot))
  if (s.visits || s.raids || signals.size) {
    const visits = s.visits ? count(s.visits, 'arrival') : signals.size ? 'Raid signal at home' : ''
    const raids = !s.raids
      ? ''
      : s.won === undefined
        ? count(s.raids, 'raid report')
        : [s.won && s.won + ' won', s.lost && s.lost + ' lost', s.withdrawn && s.withdrawn + ' withdrawn']
            .filter(Boolean)
            .join(', ')
    const contact = [visits, raids].filter(Boolean)
    add(
      'Fleets in motion',
      contact.join(' · '),
      contact.join('. ') + '.',
      hands
        .filter((h) => h.totals.visits || h.totals.raids || signals.has(h.slot))
        .map((h) =>
          voice(
            h,
            h.totals.visits || signals.has(h.slot)
              ? 'visitor'
              : h.evidence?.lost
                ? 'blocked'
                : h.evidence?.won
                  ? 'credit'
                  : 'rest',
          ),
        ),
    )
  }
  if (s.losses || s.damage) {
    const loss = [
      s.losses && (s.partialLosses ? 'At least ' : '') + count(s.losses, 'Struct') + ' lost',
      s.damage && s.damage + ' hull damage',
    ].filter(Boolean)
    const lost = new Set(log.moments.filter((m) => m.kind === 'loss').map((m) => m.slot))
    add(
      'What hurt',
      loss.join(' · '),
      loss.join('. ') + '.',
      hands
        .filter((h) => h.evidence?.losses || h.totals.damage || lost.has(h.slot))
        .map((h) => voice(h, 'blocked')),
    )
  }
  if (s.suspensions || s.gaps || s.unheard || s.live < s.hands || (s.coverage !== undefined && s.coverage < 1)) {
    const silence = [
      s.interrupted && 'The watch broke off',
      s.gaps && count(s.gaps, 'signal gap'),
      s.unheard && s.unheard + ' never reached me',
    ].filter(Boolean)
    const gaps = hands.filter((h) => !h.live || h.totals.gaps || (h.evidence && h.evidence.covered < s.elapsed))
    const detail = silence.join(' · ') || 'I missed part of the night.'
    add(
      'A silence in memory',
      detail,
      silence.join('. ') || detail,
      s.suspensions ? [] : gaps.map((h) => voice(h, 'lost')),
    )
  }
  const last = s.live + ' of ' + s.hands + ' in reach at the last reading.'
  const all = hands.map((h) => voice(h))
  passages.push({ title: 'The last chord', detail: last, spoken: last, voices: all })
  return passages
}
