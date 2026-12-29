import type { Mind } from './model'
import type { Identity } from './orders/protocol'
import { active, dutyFor, pledge, readPledges, releasePledge, reserveFor, roles, type Pledge } from './collective'
import { control, guildId, occupied, playerId, publicGet, ready } from './accord-sensor'
import {
  check,
  duration,
  host,
  identifyVoice,
  place,
  previewCouncil,
  signVoice,
  uuid,
  windowOpen,
  type Seat,
  type Proposal,
  type Action,
  type Signed,
} from './accord-council-mark'
import { joined, keep, lock, memory, response, sameBook, type Hearing } from './accord-council-book'

export type Access = { mine: string; current: () => Mind | undefined }
function remembered(key: string): string[] {
  const list = JSON.parse(localStorage.getItem('echo.' + key) || '[]')
  check(Array.isArray(list) && list.every(playerId), 'I need a clear reading of my own hands.')
  return list
}
function actor(a: Access): Identity {
  const m = a.current()
  const own = m?.identities.find((i) => i.playerId === a.mine)
  check(
    m && m.identity && !m.preview && own && control(own) && playerId(own.playerId) && guildId(own.guildId),
    'I lost the hand I was listening through.',
  )
  const local = m.state.bodies[a.mine]
  check(!local || (local.id === a.mine && local.guildId === own.guildId), 'My hand has changed guilds.')
  return own
}
function separate(a: Access, others: string[]) {
  const owner = actor(a)
  const forbidden = new Set([
    ...a.current()!.identities.map((i) => i.playerId),
    ...remembered('bodyBearings'),
    ...remembered('voices.' + a.mine + '.' + owner.guildId + '.muted'),
  ])
  check(
    others.every((id) => playerId(id) && !forbidden.has(id)),
    'Each other seat needs a separate voice I have not silenced.',
  )
  return owner
}
export function chair(a: Access, c: Proposal) {
  const me = separate(
    a,
    c.seats.filter((s) => s.id !== a.mine).map((s) => s.id),
  )
  check(place(c, a.mine)?.guild === me.guildId, 'This seat belongs to another hand or guild.')
  check(windowOpen(c, Date.now()), 'The vote is closed.')
  return me
}
export async function findSeat(a: Access, id: string, signal: AbortSignal) {
  separate(a, [id])
  signal.throwIfAborted()
  const { Player: p } = await publicGet<{ Player: { id: string; guildId: string } }>(
    '/structs/player/' + id,
    AbortSignal.any([signal, AbortSignal.timeout(7000)]),
  )
  signal.throwIfAborted()
  separate(a, [id])
  check(p?.id === id && guildId(p.guildId), 'I need a public hand with a guild.')
  return { id, guild: p.guildId }
}
export async function propose(a: Access, others: Seat[], cause: Proposal['cause'], minutes: number) {
  const me = separate(
    a,
    others.map((s) => s.id),
  )
  check(!memory(a.mine).hearing, 'I already have an open council.')
  const created = Date.now()
  const proposal: Proposal = {
    id: crypto.randomUUID(),
    cause,
    created,
    minutes,
    seats: [{ id: a.mine, guild: me.guildId }, ...others.map((s) => ({ id: s.id, guild: s.guild }))],
  }
  const here = () => chair(a, proposal).address === me.address && !memory(a.mine).hearing
  const s = await signVoice(me, { proposal, action: 'call', at: created, held: 0, by: a.mine }, here)
  return lock(a.mine, () => {
    check(here())
    return keep(a.mine, s)
  })
}

export async function admit(a: Access, raw: string) {
  const s = previewCouncil(raw)
  const { by, proposal } = s.voice
  check(by !== a.mine, 'I already know my own voice.')
  const identity = chair(a, proposal)
  joined(memory(a.mine), a.mine, s)
  const here = () => chair(a, proposal).address === identity.address
  await identifyVoice(s, here)
  return lock(a.mine, () => {
    check(here())
    return keep(a.mine, s)
  })
}

const token = (c: Proposal, own: string) => 'council.' + c.id + '.' + own
export function councilHold(p: Pledge, mine: string) {
  const id = p.id.split('.')
  return (
    id.length === 3 && id[0] === 'council' && uuid(id[1]) && id[2] === mine && p.playerId === mine && !p.rehearsal
  )
}
export function taken(list: Pledge[], c: Proposal, mine: string) {
  return list.find((p) => p.id === token(c, mine) && councilHold(p, mine))
}

// A remote mark is testimony at one instant. Compute a possible shared
// interval without ever substituting that testimony for my local hold.
export function overlap(h: Hearing, mine: string, list: Pledge[], now: number) {
  const c = h.proposal
  const mineNow = taken(list, c, mine)
  const local = !!mineNow && active(mineNow, now) && response(h, mine)?.stance === 'support'
  const reported: number[] = []
  for (const v of h.voices) {
    const r = v.report?.voice
    if (v.seat.id === mine || v.stance !== 'support' || r?.action !== 'hold' || r.at > now) continue
    const end = r.held + duration(c)
    if (end > now) reported.push(end)
  }
  const ends = local ? [...reported, mineNow!.expiresAt] : reported
  const until = h.passed && windowOpen(c, now) ? ends.sort((a, b) => b - a)[h.quorum - 1] : undefined
  return { local, reports: reported.length, until }
}

function maySpeak(a: Access, h: Hearing, action: Exclude<Action, 'call'>) {
  const c = h.proposal,
    me = chair(a, c)
  const v = response(h, a.mine)
  check(v && !h.closed, 'The council closed.')
  check(!v.vote || v.vote.address === me.address, 'I need the original signing hand for this seat.')
  if (action === 'close') check(host(c) === a.mine)
  else if (action === 'withdraw') check(a.mine !== host(c) && v.stance !== 'withdraw')
  else if (action === 'support' || action === 'oppose')
    check(a.mine !== host(c) && v.stance === 'missing', 'Each hand gets one decision.')
  else {
    const p = taken(readPledges(), c, a.mine)
    check(
      v.stance === 'support' &&
        p &&
        p.guildId === me.guildId &&
        p.createdAt >= v.vote!.voice.at &&
        p.watts === (c.cause === 'spare' ? 100 : 0) &&
        p.role === roles[c.cause === 'spare' ? 0 : 1] &&
        p.expiresAt === p.createdAt + duration(c) &&
        Date.now() < p.expiresAt &&
        (action === 'hold' ? active(p) : p.endedAt && p.endedAt <= Date.now()),
      'That hold has changed.',
    )
    return { me, held: p.createdAt }
  }
  return { me, held: 0 }
}
export async function answer(a: Access, h: Hearing, action: Exclude<Action, 'call'>) {
  const { me, held } = maySpeak(a, h, action)
  const here = () => {
    if (!sameBook(h, memory(a.mine).hearing)) return false
    const current = maySpeak(a, h, action)
    return current.me.address === me.address && current.held === held
  }
  const s = await signVoice(me, { proposal: h.proposal, action, held, at: Date.now(), by: a.mine }, here)
  return lock(a.mine, () => {
    check(here(), 'The other voices changed. Review them first.')
    return keep(a.mine, s)
  })
}

// Copies belong to the sender alone in this interface. Old copies others
// hold elsewhere cannot be recalled by changing a decision here.
export function shareable(a: Access, s: Signed) {
  try {
    if (s.voice.by !== a.mine || s.address !== chair(a, s.voice.proposal).address) return false
    const h = memory(a.mine).hearing,
      v = h && response(h, a.mine)
    if (!h || !v || (h.closed && s.voice.action !== 'close')) return false
    if (v.vote?.raw === s.raw) return true
    if (v.report?.raw !== s.raw) return false
    return (
      (s.voice.action === 'hold' || s.voice.action === 'release') &&
      maySpeak(a, h, s.voice.action).held === s.voice.held
    )
  } catch {
    return false
  }
}

export function offer(a: Access, h: Hearing, list: Pledge[], now = Date.now()) {
  const c = h.proposal
  check(
    h.passed && response(h, a.mine)?.stance === 'support' && windowOpen(c, now),
    'I need my own support and a majority here.',
  )
  const who = actor(a)
  check(
    response(h, a.mine)?.vote?.address === who.address && place(c, a.mine)?.guild === who.guildId,
    'I need the original signing hand for this seat.',
  )
  check(!taken(list, c, a.mine), 'I can take this duty only once.')
  return readiness(a, c.cause, list, now)
}

// The chair may propose even when busy. Show the cost and any obstacles
// while choosing a cause, then repeat these checks at the actual choice.
export function readiness(a: Access, cause: Proposal['cause'], list: Pledge[], now: number) {
  const m = a.current()
  const p = m && ready(m, a.mine, now)
  check(m && p, 'I need a fresh reading of this hand.')
  check(!occupied(m, a.mine), 'This hand is busy. Let its other duties finish first.')
  const reserve = Math.max(25, m.conductor.options.reserve)
  const spare = Math.floor(p.capacity - p.load - reserve)
  const remain = spare - reserveFor(list, a.mine, now) - (cause === 'spare' ? 100 : 0)
  check(Number.isFinite(remain) && remain >= 0, 'I need more room above my reserve and other promises.')
  if (cause === 'home') {
    check(!dutyFor(list, a.mine, now), 'My fleet has another duty.')
    const ships = p.structs.filter((s) => s.type === 1 && s.locationId === p.fleetId)
    check(
      /^2-[1-9]\d{0,18}$/.test(p.planetId) &&
        /^9-[1-9]\d{0,18}$/.test(p.fleetId) &&
        p.fleetLocation === p.planetId &&
        p.fleetStatus === 'onStation' &&
        p.visitor === '' &&
        ships.length === 1 &&
        /^5-[1-9]\d{0,18}$/.test(ships[0].id) &&
        ships[0].built &&
        ships[0].online &&
        Number.isFinite(ships[0].hp) &&
        ships[0].hp > 0,
      'I need an online Command Ship at home and no visitors.',
    )
  }
  return { spare, remain, reserve }
}

// Explicit local commitment only. Recheck the screened identities and
// tally while there is time to decline. An arriving vote during a lookup
// invalidates this attempt. No member can start or release another's hold.
export async function take(a: Access, h: Hearing) {
  const c = h.proposal,
    mine = a.mine,
    me = chair(a, c)
  const here = () => chair(a, c).address === me.address && sameBook(h, memory(mine).hearing)
  check(here())
  offer(a, h, readPledges())
  const supporters = h.voices.filter((v) => v.stance === 'support')
  check(supporters.length >= h.quorum)
  for (let i = 0; i < supporters.length; i += 2) {
    await Promise.all(supporters.slice(i, i + 2).map((v) => identifyVoice(v.vote!, here)))
  }
  return lock(mine, () => {
    check(here(), 'The voices changed. Review the council before making a promise.')
    const now = Date.now()
    const { spare } = offer(a, h, readPledges(), now)
    const power = c.cause === 'spare'
    const p: Pledge = {
      id: token(c, mine),
      target: 'Council · ' + (power ? 'Power reserve' : 'Home watch') + ' · ' + c.id.slice(0, 8),
      playerId: mine,
      guildId: me.guildId,
      role: roles[power ? 0 : 1],
      watts: power ? 100 : 0,
      createdAt: now,
      expiresAt: now + duration(c),
      rehearsal: false,
    }
    const issue = pledge(p, spare)
    check(!issue, issue)
    check(
      taken(readPledges(), c, mine)?.createdAt === now,
      'Check my local promises. I could not verify this hold.',
    )
    return p
  })
}
export async function release(a: Access, id: string) {
  return lock(a.mine, () => {
    const m = a.current()
    const p = readPledges().find((p) => p.id === id && councilHold(p, a.mine) && active(p))
    check(
      m && !m.preview && m.identities.some((i) => i.playerId === a.mine) && p && releasePledge(p.id),
      'I could not release this hold. Check my local promises.',
    )
  })
}
