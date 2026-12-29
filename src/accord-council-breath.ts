// A majority may compare two public moments. A seat can enter only by
// committing here or by sending its own signed support AND hold report.
// This module cannot take, release, sign or extend any duty.
import { active, roles, type Pledge } from './collective'
import { taken } from './accord-council-actions'
import { deadline, duration, enough, windowOpen, type Cause, type Seat } from './accord-council-mark'
import type { Hearing } from './accord-council-book'

export const pause = 30_000
export const sampleLimit = 8_000
export const totalLimit = 2 * sampleLimit + pause + 4_000
export type Place = Seat & { index: number; address: string; since: number; until: number }
export type Plan = {
  mine: number
  seats: number
  cause: Cause
  made: number
  places: Place[]
  until: number
}
type Prospect = { ready: true; plan: Plan } | { ready: false; reason: string }
export function invite(h: Hearing, mine: string, list: Pledge[], now: number): Prospect {
  const c = h.proposal
  const no = (reason: string): Prospect => ({ ready: false, reason })
  if (!h.passed || h.closed || !windowOpen(c, now)) return no('A common breath needs a majority here.')
  const index = c.seats.findIndex((s) => s.id === mine)
  const me = h.voices[index]
  if (me?.stance !== 'support' || !me.vote) return no('Only supporters can listen for a shared duty.')
  const p = taken(list, c, mine)
  if (!p) return no('Take my own duty here, then listen for the other holds.')
  if (
    !active(p, now) ||
    p.guildId !== me.seat.guild ||
    p.createdAt < me.vote.voice.at ||
    p.expiresAt !== p.createdAt + duration(c) ||
    p.watts !== (c.cause === 'home' ? 0 : 100) ||
    p.role !== roles[c.cause === 'home' ? 1 : 0] ||
    me.report?.voice.action === 'release' ||
    (me.report && me.report.voice.held !== p.createdAt)
  )
    return no('My own hold is no longer in reach.')
  const until = Math.min(p.expiresAt, deadline(c))
  if (until - now <= totalLimit) return no('I need at least 50 seconds left in both my hold and the vote.')
  const places: Place[] = []
  let ending = 0
  for (const [i, v] of h.voices.entries()) {
    if (v.stance !== 'support' || !v.vote) continue
    const { address, voice: vote } = v.vote
    if (i === index) {
      places.push({ ...v.seat, index, address, since: p.createdAt, until })
      continue
    }
    const r = v.report?.voice
    if (
      !r ||
      r.action !== 'hold' ||
      v.report?.address !== address ||
      r.by !== v.seat.id ||
      r.held < vote.at ||
      r.at > now ||
      r.held > r.at
    )
      continue
    const end = r.held + duration(c)
    if (end > now + totalLimit) places.push({ ...v.seat, index: i, address, since: r.held, until: end })
    else if (end > now) ending++
  }
  const need = enough(c.seats.length) - places.length
  if (need > 0)
    return no(
      'Read ' +
        need +
        (need === 1 ? ' more hold report' : ' more hold reports') +
        ' after support.' +
        (ending ? ' A term needs 50 seconds left.' : ' Each supporter can prepare one after taking a duty.'),
    )
  return {
    ready: true,
    plan: {
      mine: index,
      made: c.created,
      seats: c.seats.length,
      cause: c.cause,
      places,
      until: Math.min(until, ...places.map((v) => v.until)),
    },
  }
}

// One character per seat. "." had no part, "?" was unreadable, "-"
// was a different public condition and "+" matched what was sought.
// No conclusion about continuity, causation or someone else's private work.
export type Sign = '+' | '-' | '?'
export type Moment = { at: number; signs: string }
export type Echo = { made: number; cause: Cause; mine: number; first: Moment; second: Moment }
export function compare(e: Echo) {
  const seen = Array.from(e.first.signs, (s, i) => s === '+' && e.second.signs[i] === '+')
  const count = seen.filter(Boolean).length
  const need = enough(seen.length)
  const resolved = seen[e.mine] && count >= need
  const returned = seen
    .map((yes, i) => (yes ? '+' : e.second.signs[i] === '+' ? '.' : e.second.signs[i]))
    .join('')
  return { count, need, resolved, returned }
}
export function result(e: Echo) {
  const { count, resolved } = compare(e)
  if (!resolved) {
    if (![e.first.signs, e.second.signs].some((s) => /[+-]/.test(s))) return 'Neither moment came through.'
    if (count === 0) return 'I could not hear a match in both readings.'
    const uncertain = e.first.signs.includes('?') || e.second.signs.includes('?')
    return (
      count +
      (count === 1 ? ' hand matched twice.' : ' hands matched twice.') +
      (e.first.signs[e.mine] !== '+' || e.second.signs[e.mine] !== '+'
        ? ' I could not count my own hand twice.'
        : uncertain
          ? ' Some places stayed unclear.'
          : ' We needed more voices.')
    )
  }
  return count + (e.cause === 'home' ? ' fleets at home twice.' : ' hands with 100 W spare twice.')
}

// An earlier reading is true of its own moment. If this hand receives
// news or a term lapses, keep that separate from what was heard then.
export function since(h: Hearing, plan: Plan, names: string[], list: Pledge[], now: number) {
  if (h.closed) return 'The chair has since closed the council.'
  for (const p of plan.places) {
    const v = h.voices[p.index],
      me = p.index === plan.mine
    const who = me ? 'I' : names[p.index] || 'Seat ' + (p.index + 1)
    if (v?.stance === 'withdraw') return who + ' withdrew. An earlier duty may still remain.'
    if (v?.stance !== 'support') return 'The voices have since changed.'
    if (me) {
      const hold = taken(list, h.proposal, p.id)
      if (hold?.endedAt) return 'I have since released my hold.'
      if (!hold || hold.createdAt !== p.since) return 'I can no longer feel my own hold.'
    } else if (v.report?.voice.action === 'release') return 'I now have a release report from ' + who + '.'
    if (now >= p.until)
      return me
        ? 'My term has since ended.'
        : (names[p.index] || 'Seat ' + (p.index + 1)) + ' reached the end of its reported term.'
  }
  return ''
}
