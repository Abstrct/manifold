import { CHAIN } from './orders/protocol'
import { playerId } from './accord-sensor'
import {
  check,
  deadline,
  enough,
  host,
  matches,
  place,
  previewCouncil,
  uuid,
  type Signed,
  type Seat,
  type Proposal,
} from './accord-council-mark'

export type Stance = 'missing' | 'support' | 'oppose' | 'withdraw' | 'conflict' | 'close'
export type Response = { seat: Seat; stance: Stance; vote?: Signed; conflict?: Signed; report?: Signed }
export type Hearing = {
  proposal: Proposal
  call: Signed
  voices: Response[]
  supporters: number
  quorum: number
  closed: boolean
  passed: boolean
}
type Closed = { id: string; until: number }
type Book = { hearing?: Hearing; forgotten: Closed[] }

export function begin(call: Signed): Hearing {
  const { action, proposal } = call.voice
  check(action === 'call', 'Read the invitation first.')
  return {
    proposal,
    call,
    voices: proposal.seats.map((seat, i) =>
      i === 0 ? { seat, stance: 'support', vote: call } : { seat, stance: 'missing' },
    ),
    supporters: 1,
    quorum: enough(proposal.seats.length),
    closed: false,
    passed: false,
  }
}
export const response = (h: Hearing, id: string) => h.voices.find((v) => v.seat.id === id)
const repeated = 'This mark is already counted or a newer one has arrived.'
// A withdrawal is final even if it reaches a device ahead of the vote.
// Opposite votes from one identity neutralize each other. A report never
// speaks for a missing ballot and can never add to the count.
export function add(h: Hearing, s: Signed): Hearing {
  const { by, action, proposal, held, at } = s.voice
  check(!h.closed, 'The proposer has closed this council.')
  check(matches(h.proposal, proposal), 'This belongs to a different council. Check the invitation.')
  const member = response(h, by)
  check(member && member.stance !== 'withdraw' && action !== 'call', repeated)
  let next: Response
  const { seat, vote, report } = member
  if (action === 'close' || action === 'withdraw') {
    next = { seat, stance: action, vote: s }
  } else if (action === 'support' || action === 'oppose') {
    check(member.stance !== 'conflict' && member.stance !== action, repeated)
    next = vote ? { seat, stance: 'conflict', vote, conflict: s } : { seat, stance: action, vote: s }
  } else {
    check(
      member.stance === 'support' && vote && held >= vote.voice.at,
      'Read this hand’s support before its pledge report.',
    )
    if (report)
      check(
        action === 'release' &&
          report.voice.action === 'hold' &&
          report.voice.held === held &&
          at >= report.voice.at,
        repeated,
      )
    next = { ...member, report: s }
  }
  const voices = h.voices.map((v) => (v === member ? next : v))
  const supporters = voices.filter((v) => v.stance === 'support').length
  const closed = action === 'close'
  return { ...h, voices, supporters, closed, passed: !closed && supporters >= h.quorum }
}
function records(h: Hearing) {
  const marks = [h.call.raw]
  for (const v of h.voices) {
    if (v.stance === 'close') continue
    if (v.vote && v.vote !== h.call) marks.push(v.vote.raw)
    if (v.conflict) marks.push(v.conflict.raw)
    if (v.report) marks.push(v.report.raw)
  }
  if (h.closed) marks.push(h.voices[0].vote!.raw)
  return marks
}
export const bookKey = (mine: string) => 'echo.accord.council.1.' + CHAIN + '.' + mine
const damaged = 'This hand’s council memory is unreadable. No new choice was made.'
// Keep at most one unexpired council per hand. Restoring it verifies the
// signatures again. Reading a stored mark never contacts another player.
function unpack(mine: string, raw: string | null, now: number): Book {
  check(playerId(mine))
  if (!raw) return { forgotten: [] }
  check(raw.length < 15_000, damaged)
  const data = JSON.parse(raw)
  check(
    Array.isArray(data?.forgotten) &&
      data.forgotten.length <= 32 &&
      data.forgotten.every((r: Closed) => r && uuid(r.id) && Number.isSafeInteger(r.until)),
    damaged,
  )
  const forgotten: Closed[] = data.forgotten.filter((r: Closed) => r.until > now)
  if (data.until === undefined) return { forgotten }
  check(Number.isSafeInteger(data.until), damaged)
  if (data.until <= now) return { forgotten }
  check(Array.isArray(data.marks) && data.marks.length >= 1 && data.marks.length <= 13, damaged)
  const [first, ...more] = data.marks
  let hearing = begin(previewCouncil(first, now))
  const c = hearing.proposal
  check(deadline(c) === data.until && place(c, mine) && !forgotten.some((r) => r.id === c.id), damaged)
  for (const raw of more) hearing = add(hearing, previewCouncil(raw, now))
  return { forgotten, hearing }
}

function pack(b: Book) {
  const h = b.hearing
  if (!h && !b.forgotten.length) return null
  return JSON.stringify({ forgotten: b.forgotten, until: h && deadline(h.proposal), marks: h && records(h) })
}
function save(mine: string, b: Book) {
  const key = bookKey(mine),
    data = pack(b)
  if (data === null) localStorage.removeItem(key)
  else localStorage.setItem(key, data)
  check(localStorage.getItem(key) === data, 'This device could not keep the council.')
}
export function memory(mine: string, now = Date.now()) {
  return unpack(mine, localStorage.getItem(bookKey(mine)), now)
}
export const lock = <T>(mine: string, fn: () => T) => navigator.locks.request(bookKey(mine), fn)
export async function prune(mine: string) {
  if (!playerId(mine)) return
  await lock(mine, () => {
    const raw = localStorage.getItem(bookKey(mine))
    const b = unpack(mine, raw, Date.now())
    if (raw !== pack(b)) save(mine, b)
  })
}
export function sameBook(h: Hearing, other?: Hearing) {
  return !!other && records(h).join('\n') === records(other).join('\n')
}
export function forgetHere(mine: string, id: string) {
  const b = memory(mine)
  check(b.hearing?.proposal.id === id)
  const c = b.hearing.proposal
  check(b.forgotten.length < 32, 'My memory of closed councils is full. Let one expire.')
  save(mine, { forgotten: [...b.forgotten, { id: c.id, until: deadline(c) }] })
}

export function joined(b: Book, mine: string, s: Signed): Book {
  const { proposal: c, action } = s.voice
  check(place(c, mine))
  check(!b.forgotten.some((v) => v.id === c.id), 'This council has already ended here.')
  if (action === 'close' && (!b.hearing || !matches(b.hearing.proposal, c))) {
    check(b.forgotten.length < 32)
    return { ...b, forgotten: [...b.forgotten, { id: c.id, until: deadline(c) }] }
  }
  if (b.hearing) {
    if (action === 'call' && !matches(c, b.hearing.proposal))
      check(false, 'I already have an open council. Finish or forget it here first.')
    return { ...b, hearing: add(b.hearing, s) }
  }
  check(action === 'call' && host(c) === s.voice.by, 'Read this council’s invitation before its answers.')
  return { ...b, hearing: begin(s) }
}
export function keep(mine: string, note: Signed) {
  const next = joined(memory(mine), mine, note)
  save(mine, next)
  return next.hearing
}
