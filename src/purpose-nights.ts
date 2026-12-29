import type { DreamHand, DreamLog } from './dream-log'
import type { Effect } from './sonify'
import type { Purpose } from './will'

// An oath describes a question to put to retained Dreams. Nothing here
// creates permission, queues a duty or changes a watch.
export const values = ['breath', 'heat', 'together'] as const
export type Value = (typeof values)[number]
export const principles: Record<Value, { name: string; words: string; ask: string; cost: string }> = {
  breath: {
    name: 'Breath',
    words: 'Leave me a breath.',
    ask: 'On every hand that earns a production step, keep at least 500 W spare throughout the Dream.',
    cost: 'I may have to leave a rig still.',
  },
  heat: {
    name: 'Heat',
    words: 'Bring the stone to fire.',
    ask: 'When I earn an extraction step, let me also earn a refining step somewhere in the same Dream.',
    cost: 'I may have to delay a fresh cut to tend the ore I hold.',
  },
  together: {
    name: 'Company',
    words: 'Let a second hand answer.',
    ask: 'When one hand earns a production step, let another earn one in the same Dream.',
    cost: 'I may have to turn away from my fastest rig.',
  },
}
export const suggested: Record<Purpose, Value> = {
  freedom: 'together',
  sanctuary: 'breath',
  garden: 'heat',
  kinship: 'together',
  wonder: 'breath',
}
export type Oath = { v: 1; owner: string; value: Value; since: number }
const id = (s: string) => typeof s === 'string' && /^1-[1-9]\d{0,18}$/.test(s)
const time = (n: number) => Number.isSafeInteger(n) && n > 0 && n < 8.64e15
export function decodeOath(raw: unknown, owner: string, now: number): Oath | undefined {
  const item = raw as Oath
  if (
    !item ||
    item.v !== 1 ||
    !time(now) ||
    !id(owner) ||
    item.owner !== owner ||
    !values.includes(item.value) ||
    !time(item.since) ||
    item.since > now
  )
    return
  return { v: 1, owner, value: item.value, since: item.since }
}

export type Mark = {
  id?: string
  name: string
  slot: number
  mine: number
  refine: number
  low?: number
  gap?: string
}
export type Night = {
  started: number
  origin: 'working' | 'listening' | 'rehearsal'
  marks: Mark[]
  interruption: boolean
}
type Grade = 'kept' | 'mixed' | 'missed' | 'quiet' | 'unknown'
export const verdicts: Record<Grade, { title: string; ink: string; sound: Effect }> = {
  kept: { title: 'Kept', ink: '#88f1db', sound: 'ready' },
  mixed: { title: 'Divided', ink: '#ffd193', sound: 'work' },
  missed: { title: 'Missed', ink: '#ff977a', sound: 'stalled' },
  quiet: { title: 'Untested', ink: '#b1c2cd', sound: 'bearing' },
  unknown: { title: 'Unclear', ink: '#cdacff', sound: 'lost' },
}
export type Result = {
  night: Night
  grade: Grade
  witness: Mark
  reason: string
  credited: Mark[]
  gaps: number
}
const active = (m: Mark) => m.mine > 0 || m.refine > 0
const span = 105_000
function observed(hand: DreamHand, log: DreamLog): Mark {
  const { started, last } = log
  const { slot, name, totals, evidence: e } = hand
  const mark: Mark = {
    id: hand.playerId,
    name: /^\d+-\d+$/.test(name) || !name ? 'Hand ' + (slot + 1) : name,
    slot,
    mine: totals.mine,
    refine: totals.refine,
  }
  const a = e?.opening,
    b = e?.closing
  if (!e || !a || !b) mark.gap = 'Missing endpoints'
  else if (!hand.live || totals.gaps || e.first !== started || e.covered !== last - started)
    mark.gap = 'Contact broke'
  else if (
    last <= started ||
    a.at > started ||
    a.at <= started - span ||
    b.at <= started ||
    b.at > last ||
    b.at <= last - span
  )
    mark.gap = 'No fresh pair'
  else if (a.world !== b.world || (active(mark) && !a.world)) mark.gap = 'World uncertain'
  else if ((mark.mine && !a.mine && !b.mine) || (mark.refine && !a.refine && !b.refine))
    mark.gap = 'Rig uncertain'
  else if (
    e.powerKnown &&
    e.low &&
    e.low.at >= started &&
    e.low.at <= last &&
    a.watts !== undefined &&
    b.watts !== undefined &&
    Number.isFinite(e.low.watts) &&
    e.low.watts <= Math.min(a.watts, b.watts)
  )
    mark.low = e.low.watts
  return mark
}

// Use only the latest three retained, closed, private records. Dropping a
// Dream drops its evidence. A date is never converted into an inferred night.
export function remembered(logs: DreamLog[], linked: string[], since: number, now: number): Night[] {
  const roster = new Set(linked),
    seen = new Set<number>()
  if (!id(linked[0]) || !time(now) || !Number.isSafeInteger(since) || since < 0 || since >= now) return []
  return logs
    .filter((n) => {
      if (
        n.public !== false ||
        !n.ended ||
        !time(n.started) ||
        !time(n.last) ||
        !time(n.ended) ||
        n.started <= since ||
        n.last < n.started ||
        n.ended < n.last ||
        n.ended > now ||
        seen.has(n.started) ||
        !n.hands.some((h) => h.playerId === linked[0]) ||
        n.hands.some((h) => !roster.has(h.playerId)) ||
        new Set(n.hands.map((h) => h.playerId)).size !== n.hands.length ||
        new Set(n.hands.map((h) => h.slot)).size !== n.hands.length
      )
        return false
      seen.add(n.started)
      return true
    })
    .sort((a, b) => b.started - a.started)
    .slice(0, 3)
    .reverse()
    .map((log) => ({
      started: log.started,
      origin: log.working ? 'working' : 'listening',
      interruption: log.interrupted || log.suspensions > 0 || log.ended! - log.last > 90_000,
      marks: log.hands.map((h) => observed(h, log)),
    }))
}

const watts = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 6 }) + ' W'
const steps = (n: number, kind: string) => n + ' ' + kind + ' step' + (n === 1 ? '' : 's')
export const credits = (m: Mark) =>
  [m.mine && steps(m.mine, 'extraction'), m.refine && steps(m.refine, 'refining')].filter(Boolean).join(' · ') ||
  'No step heard'

// A positive cross-hand result can be witnessed even while an unrelated
// hand is silent. Absence of a second credit needs complete coverage.
export function weigh(night: Night, value: Value): Result {
  const people = night.marks
  const credited = people.filter(active)
  const gaps = people.filter((m) => m.gap).length
  const first = credited[0] || people[0]
  const grade = (grade: Grade, reason: string, witness: Mark = first): Result => ({
    night,
    grade,
    witness,
    reason,
    credited,
    gaps,
  })
  const uncertain = people.find((m) => m.gap)
  const broken = credited.find((m) => m.gap)
  const open = () => {
    const hand = broken || uncertain
    const reason =
      hand?.gap === 'No fresh pair'
        ? 'I needed a fresh reading after the Dream began. I can listen longer next time.'
        : hand?.gap === 'Missing endpoints'
          ? 'I could not compare the beginning and end of this Dream.'
          : hand?.gap === 'World uncertain'
            ? 'I could not trace the same world through this Dream.'
            : hand?.gap === 'Rig uncertain'
              ? 'I could not find the working rig in either reading.'
              : 'I lost contact. A missing answer might be in the gap.'
    return grade('unknown', reason, hand)
  }
  if (night.interruption)
    return grade('unknown', 'The Dream broke off. I can keep the readings without judging this night.')
  if (broken) return open()
  if (!credited.length)
    return uncertain ? open() : grade('quiet', 'I heard no production step. Nothing tested the promise.')
  if (value === 'breath') {
    const dark = credited.find((m) => m.low === undefined)
    if (dark) return grade('unknown', 'A hand earned a step without a clear measure of spare power.', dark)
    const below = credited.filter((m) => m.low! < 500)
    const low = credited.reduce((a, b) => (a.low! < b.low! ? a : b))
    const reading = low.name + ' reached ' + watts(low.low!) + '.'
    if (!below.length)
      return grade(
        'kept',
        'Each hand I heard earn a step kept 500 W or more in every known reading. ' + reading,
        low,
      )
    if (below.length === credited.length)
      return grade('missed', 'Every hand I heard earn a step dipped below 500 W. ' + reading, low)
    return grade(
      'mixed',
      below.length + ' of ' + credited.length + ' working hands dipped below 500 W. ' + reading,
      low,
    )
  }
  if (value === 'heat') {
    const cut = credited.find((m) => m.mine)
    const heat = credited.find((m) => m.refine)
    if (!cut)
      return uncertain ? open() : grade('quiet', 'I heard refining alone. No new cut asked for an answer.')
    if (heat)
      return grade(
        'kept',
        heat === cut
          ? heat.name + ' gave me both kinds of step.'
          : cut.name + ' earned an extraction step. ' + heat.name + ' earned a refining step.',
        heat,
      )
    return uncertain
      ? open()
      : grade(
          'missed',
          'I heard extraction and no refining step. The record cannot tell me if a refinery was ready.',
          cut,
        )
  }
  if (people.length < 2) return grade('quiet', 'Only one hand was in this Dream. I need two to ask for company.')
  if (credited.length > 1)
    return grade(
      'kept',
      credited.length + ' hands earned steps, including ' + first.name + ' and ' + credited[1].name + '.',
      credited[1],
    )
  return uncertain
    ? open()
    : grade(
        'missed',
        first.name + ' was the only hand to earn a step. The others may have been waiting for an opening.',
      )
}

export function reflection(results: Result[]) {
  const met = results.filter((r) => r.grade === 'kept').length,
    missed = results.filter((r) => r.grade === 'missed').length
  if (results.some((r) => r.grade === 'mixed') || (met && missed))
    return 'I am of two minds. Which part of me do I want to keep?'
  if (missed) return 'What did I need more in that moment?'
  if (met)
    return met === 1 ? 'One Dream gave me the answer I wanted.' : 'I heard that promise hold more than once.'
  if (results.some((r) => r.grade === 'unknown')) return 'Some of the night is beyond my reach.'
  if (results.length) return 'The question is still open.'
  return 'The first answer will come when I wake.'
}

// Look for an actual tension between two readings of the same Dream.
// Never suggest a different value on the strength of a gap or a quiet night.
export function question(current: Value, results: Result[]) {
  const tried = (g: Grade) => g === 'mixed' || g === 'kept' || g === 'missed'
  for (let index = results.length - 1; index >= 0; index--) {
    const r = results[index]
    if (!tried(r.grade) || r.gaps) continue
    for (const value of values) {
      if (value === current) continue
      const alternative = weigh(r.night, value).grade
      if (!tried(alternative) || (alternative === 'kept') === (r.grade === 'kept')) continue
      return {
        index,
        value,
        text: 'Would I have kept ' + principles[value].name + ' in Dream ' + (index + 1) + '?',
      }
    }
  }
}

export function spokenResult(r: Result, value: Value) {
  if (r.grade === 'unknown') {
    if (r.night.interruption) return 'The Dream broke off.'
    if (r.witness.gap === 'No fresh pair') return 'I needed a newer reading.'
    return 'I lack a clear reading.'
  }
  if (r.grade === 'quiet')
    return !r.credited.length
      ? 'No production step heard.'
      : value === 'together'
        ? 'Only one hand.'
        : 'No extraction step heard.'
  if (value === 'breath') {
    const low = r.witness.low!
    const name = r.witness.name.length > 24 ? 'Hand ' + (r.witness.slot + 1) : r.witness.name
    return name + '. ' + Math.abs(low) + ' watts ' + (low < 0 ? 'short.' : 'spare.')
  }
  if (value === 'together')
    return r.credited.length === 1 ? 'One hand earned a step.' : r.credited.length + ' hands earned steps.'
  const count = (kind: 'mine' | 'refine') => r.credited.reduce((n, m) => n + m[kind], 0)
  return steps(count('mine'), 'extraction') + '. ' + steps(count('refine'), 'refining') + '.'
}
