import type { DreamVoice } from './dream-sound'
import type { Mind } from './model'
import type { NetworkEvent, Player } from './network'
import { locations } from './perception'

const maxMoments = 768
const maxHands = 128
// A normal watch takes 33 links. A larger rotation always needs both an
// explicit gesture and a place for each hand in the 128-voice recording.
export const maxRotation = 33
export const DREAM_GAP_MS = 90_000
const states = ['mine', 'refine', 'build', 'rest', 'ready', 'blocked', 'lost', 'visitor', 'credit']
type Voice = DreamVoice['state']
type Rig = 'mine' | 'refine'
const empty = () => ({
  mine: 0,
  refine: 0,
  ore: 0,
  alpha: 0,
  visits: 0,
  raids: 0,
  damage: 0,
  builds: 0,
  starts: 0,
  interruptions: 0,
  gaps: 0,
})
export type DreamTotals = ReturnType<typeof empty>
// These are observed endpoints. A work pulse or a balance delta can never
// stand in for an absent reading, even on an otherwise complete night.
export type DreamReading = {
  at: number
  world: string
  state: Voice
  ore: number
  alpha: number
  buried?: number
  watts?: number
  draw?: number
  mine?: [number, number]
  refine?: [number, number]
}
// Optional on older nights. A reading is never inferred for an interval
// whose endpoints weren't both live, even if the final balances look right.
type Evidence = {
  first?: number
  opening?: DreamReading
  closing?: DreamReading
  covered: number
  powerKnown: boolean
  low?: { at: number; watts: number }
  losses: number
  unanswered: number
  holds: number
  won: number
  lost: number
  withdrawn: number
  waiting?: Rig
}
export type DreamHand = DreamVoice & {
  playerId: string
  name: string
  live: boolean
  totals: DreamTotals
  evidence?: Evidence
}
export type DreamMoment = {
  at: number
  slot: number
  playerId: string
  state: Voice
  kind: string
  title: string
  detail: string
}

// The last live readings and deduplication cursor are session-only. JSON stores
// only the public facts below. A restored log cannot restart an overnight duty.
const cursor = Symbol('night readings')
type Reading = {
  player?: Player
  task: string
  pending?: string
  mine: number
  refine: number
  pulse?: { state: Voice; until: number }
  attempts?: Partial<Record<Rig, number>>
}
type Cursor = { readings: Map<string, Reading>; seen: Map<string, number>; floor: number }
export type DreamRotation = {
  linked: number
  slots: number[]
  workers: number
  // A bearing in the later group, never an identity or an instruction.
  // Absence means the original 33-seat (or listening-only) format.
  extraFirst?: number
}
export interface DreamLog {
  started: number
  until: number
  last: number
  ended?: number
  working: boolean
  public: boolean
  rotation?: DreamRotation
  interrupted: boolean
  suspensions: number
  hands: DreamHand[]
  moments: DreamMoment[]
  discarded: number
  [cursor]?: Cursor
}
const round = (n: number) => Math.round(n * 1e6) / 1e6
const delta = (n: number) => (n > 0 ? '+' : '') + n
const keys = Object.keys(empty()) as (keyof DreamTotals)[]
export function dreamSummary(log: DreamLog) {
  const totals = empty()
  for (const hand of log.hands) for (const key of keys) totals[key] = round(totals[key] + hand.totals[key])
  return totals
}

// A one-minute Dream can fit entirely between the routine 90 s sweeps.
// Ask for a second profile only where the stream hasn't supplied one.
// This cursor belongs to the live watch alone. Space small batches apart.
export function shortDreamChecks(log: DreamLog, requested: Set<string>, now: number) {
  if (
    !log[cursor] ||
    log.public ||
    log.ended ||
    log.interrupted ||
    log.until - log.started !== 60_000 ||
    now < log.started + 15_000 ||
    now >= log.until - 6_000 ||
    now < log.last
  )
    return []
  const due: string[] = []
  const limit = Math.min(log.hands.length, Math.max(0, 2 * (1 + Math.floor((now - log.started - 15_000) / 2000))))
  let hands = log.hands
  if (log.rotation?.extraFirst !== undefined) {
    const { slots, extraFirst } = log.rotation
    const at = slots.indexOf(extraFirst)
    const bySlot = new Map(hands.map((h) => [h.slot, h]))
    hands = [...slots.slice(at), ...slots.slice(0, at)].map((s) => bySlot.get(s)!)
  }
  for (const hand of hands.slice(0, limit)) {
    const pair = hand.evidence
    if (!hand.live || !pair?.opening || (pair.closing?.at ?? 0) > log.started || requested.has(hand.playerId))
      continue
    requested.add(hand.playerId)
    due.push(hand.playerId)
    if (due.length === 2) break
  }
  return due
}

function taskVoice(task: string): Voice {
  if (task === 'Extracting ore') return 'mine'
  if (task === 'Refining ore') return 'refine'
  if (/^(Assembling|Constructing|Building|Finishing) /.test(task)) return 'build'
  return 'ready'
}
function voice(p: Player | undefined, task: string): Voice {
  if (!p) return 'lost'
  if (p.visitor) return 'visitor'
  if (p.powerVerified === false || p.load > p.capacity) return 'blocked'
  if (task) return taskVoice(task)
  if (p.structs.some((s) => !s.built)) return 'build'
  if (
    (p.mine.online && !p.mine.solvedToday && p.planetOre) ||
    (p.refine.online && !p.refine.solvedToday && p.ore)
  )
    return 'ready'
  return 'rest'
}
const linkedIds = (m: Mind) => [...new Set(m.identities.map((i) => i.playerId))]
function field(m: Mind) {
  // Keep the primary and the full work roster inside the recording even
  // when reconnecting 129+ hands in a different order. Never move a voice.
  const owned = new Set(linkedIds(m).slice(0, maxHands))
  return locations(m)
    .filter(({ id }) => !owned.size || owned.has(id))
    .slice(0, maxHands)
    .map(({ id, slot, name, player, live }) => {
      // Public mode can include illustrations of absent bodies from echoes.json.
      // Only the active sensors are evidence, even when an illustration has a name.
      const p = live && ((!owned.size && !m.preview) || m.state.bodies[id]) ? player : undefined
      const raw = owned.has(id) ? m.tasks[id]?.name : ''
      const task = raw && raw !== 'Listening for a response' ? raw : ''
      const hand: DreamHand = {
        playerId: id,
        name: (p || (owned.has(id) && player?.id === id) ? name : id).slice(0, 90),
        slot,
        live: !!p,
        state: voice(p, task),
        load: p?.load ?? 0,
        capacity: p?.capacity ?? 0,
        totals: empty(),
      }
      return { hand, p, task }
    })
}
export function dreamHands(m: Mind) {
  return field(m).map(({ hand }) => hand)
}
export function dreamVoices(m: Mind): DreamVoice[] {
  return dreamHands(m).map(({ slot, state, load, capacity }) => ({ slot, state, load, capacity }))
}

// Store only the slots we already record. Never store identity credentials,
// live eligibility or a command. No new roster is inferred for older nights.
export function dreamRotation(
  m: Mind,
  hands: DreamHand[],
  work: boolean,
  first?: string,
): DreamRotation | undefined {
  if (m.preview || !m.identities.length || !hands.length) return
  const ids = linkedIds(m)
  if (hands.length !== Math.min(ids.length, maxHands)) return
  if (!work) return { linked: ids.length, slots: [], workers: 0 }
  const workers = Math.min(2, m.conductor?.options?.workers)
  if (workers !== 1 && workers !== 2) return
  const byId = new Map(hands.map((h) => [h.playerId, h.slot]))
  const extra = first !== undefined
  if (extra && (ids.length !== m.identities.length || !ids.slice(maxRotation, maxHands).includes(first))) return
  const slots = ids.slice(0, extra ? maxHands : maxRotation).map((id) => byId.get(id)!)
  if (!slots.every(Number.isSafeInteger) || new Set(slots).size !== slots.length) return
  // The resting conductor shows only the default seats. An expanded watch
  // separately binds every recorded ID before its first turn.
  if (!m.conductor.active || m.conductor.dreaming) {
    const rows = m.conductor.rows
    const expected = m.conductor.dreaming ? slots.length : Math.min(ids.length, maxRotation)
    if (rows.length !== expected || rows.some((r, i) => r.id !== ids[i])) return
  }
  return { linked: ids.length, slots, workers, ...(extra ? { extraFirst: byId.get(first)! } : {}) }
}

function imprint(p: Player, state: Voice, now: number) {
  if (!p.observedAt || p.observedAt > now || now - p.observedAt >= 105000 || !p.height) return
  const frame: DreamReading = { at: p.observedAt, world: p.planetId, state, ore: p.ore, alpha: p.alpha }
  if (p.powerVerified === true) {
    frame.watts = round(p.capacity - p.load)
    frame.draw = p.load
  }
  if (p.planetId) frame.buried = p.planetOre
  for (const key of ['mine', 'refine'] as const)
    if (p[key].required > 0 && p[key].structId) frame[key] = [p[key].progress, p[key].required]
  return restoreReading(frame, now)
}

function measure(p: Player | undefined, now: number, state: Voice, before?: Evidence, elapsed = 0): Evidence {
  const result: Evidence = before
    ? { ...before }
    : {
        covered: 0,
        powerKnown: false,
        losses: 0,
        unanswered: 0,
        holds: 0,
        won: 0,
        lost: 0,
        withdrawn: 0,
      }
  delete result.waiting
  result.powerKnown = !!p && p.powerVerified !== false
  if (p) {
    result.first ??= now
    if (p.observedAt && p.observedAt > (before?.closing?.at ?? 0)) {
      const frame = imprint(p, state, now)
      if (frame) {
        result.opening ??= frame
        result.closing = frame
      }
    }
    result.covered += elapsed
    const watts = round(p.capacity - p.load)
    if (result.powerKnown && Number.isFinite(watts) && (!result.low || watts < result.low.watts))
      result.low = { watts, at: now }
  }
  return result
}

function baseline(player: Player | undefined, task: string): Reading {
  const kind = taskVoice(task)
  return {
    player,
    task,
    mine: player?.mine.solvedToday ? (player.deadline ?? 0) : 0,
    refine: player?.refine.solvedToday ? (player.deadline ?? 0) : 0,
    attempts: kind === 'mine' || kind === 'refine' ? { [kind]: player?.deadline } : undefined,
  }
}

export function beginDream(m: Mind, now: number, until: number, working: boolean, first?: string): DreamLog {
  const publicOnly = !m.identities.length
  const current = field(m)
  const entries = current.some(({ p }) => p) ? current : []
  const hands = entries.map(({ hand, p }) => ({ ...hand, evidence: measure(p, now, hand.state) }))
  const rotation = dreamRotation(m, hands, working, first)
  return {
    started: now,
    until,
    last: now,
    working: working && !publicOnly,
    public: publicOnly,
    interrupted: false,
    suspensions: 0,
    hands,
    ...(rotation ? { rotation } : {}),
    moments: [],
    discarded: 0,
    [cursor]: {
      readings: new Map(entries.map(({ hand, p, task }) => [hand.playerId, baseline(p, task)])),
      // A retained report can have a timestamp ahead of the local clock.
      seen: new Map(m.memories.map((e) => [e.playerId + '/' + e.id, now])),
      floor: now,
    },
  }
}

// Keep only attributable reports. A move, an order receipt or a raid on a
// planet I happen to occupy is never a personal victory or production credit.
function reports(m: Mind, next: Cursor, now: number, publicOnly: boolean) {
  const byHand = new Map<string, NetworkEvent[]>()
  function take(e: NetworkEvent) {
    if (!next.readings.has(e.playerId)) return
    const at = Date.parse(e.time)
    if (!(at > next.floor && at <= now)) return
    // A live report and its historical copy normalize the timestamp differently.
    // The same report can also be observed by a visitor as well as the owner.
    const id =
      e.planetId && e.id.startsWith(e.planetId + '.') ? e.planetId + '.' + e.id.split('.')[1] + '.' + at : e.id
    const key = e.playerId + '/' + id
    if (next.seen.has(key)) return
    next.seen.set(key, at)
    const list = byHand.get(e.playerId) ?? []
    list.push(e)
    byHand.set(e.playerId, list)
  }
  if (!publicOnly)
    for (const e of m.memories) {
      if (
        e.id.startsWith('own-' + e.playerId + '-') ||
        e.id.startsWith('duty.' + e.playerId + '.') ||
        e.id === 'raid.' + e.playerId + '.' + e.height
      )
        take(e)
    }
  function signal(e: NetworkEvent) {
    if (
      e.label === 'Raid signal' ||
      e.label === 'Struct lost' ||
      (publicOnly && (e.label === 'Mining cycle' || e.label === 'Refining cycle'))
    )
      take(e)
  }
  // The chronicle pauses its display when the tab is hidden. The field can
  // still receive events if an active watch is keeping the sensors open.
  for (const e of m.state.events ?? []) signal(e)
  for (const e of m.chronicle.records) if (e.via === 'sensed' || e.via === 'guild') signal(e)
  if (next.seen.size > 2048) {
    const sorted = [...next.seen].sort((a, b) => b[1] - a[1])
    next.floor = sorted[1536][1]
    next.seen = new Map(sorted.slice(0, 1536))
  }
  return byHand
}

type Emit = (kind: string, state: Voice, title: string, detail: string, at?: number) => void
function compare(p: Player, old: Player, hand: DreamHand, emit: Emit) {
  const t = hand.totals
  const ore = p.ore - old.ore,
    alpha = round(p.alpha - old.alpha)
  if (ore || alpha) {
    t.ore += ore
    t.alpha = round(t.alpha + alpha)
    const detail = [ore && delta(ore) + ' ore', alpha && delta(alpha) + ' g Alpha'].filter(Boolean)
    emit('stores', 'credit', 'My stores shifted', detail.join(' · '))
  }
  if (
    p.powerVerified !== false &&
    old.powerVerified !== false &&
    (p.load !== old.load || p.capacity !== old.capacity)
  ) {
    const free = round(p.capacity - p.load)
    emit(
      'power',
      free < 0 ? 'blocked' : hand.state,
      free < 0 ? 'I ran short of power' : 'My draw shifted',
      p.load + ' W drawn · ' + Math.abs(free) + (free < 0 ? ' W short' : ' W free'),
    )
  }
  if (p.planetId !== old.planetId) emit('world', 'ready', 'My horizon changed', hand.name)
  else if (p.visitor !== old.visitor) {
    if (p.visitor && p.visitor !== p.fleetId) {
      t.visits++
      emit('visitor', 'visitor', 'Another fleet arrived', 'I felt a presence at home.')
    } else if (old.visitor && old.visitor !== old.fleetId) {
      emit('departure', hand.state, 'The visitor left', 'My sky cleared.')
    }
  }
  if (p.fleetLocation !== old.fleetLocation || p.fleetStatus !== old.fleetStatus) {
    if (p.fleetStatus === 'away') emit('fleet', 'ready', 'My fleet moved', 'Away from home.')
    else if (p.fleetStatus === 'onStation' && p.fleetLocation === p.planetId)
      emit('fleet', 'rest', 'My fleet came home', 'Back on station.')
  }
  const units = new Map(old.structs.map((s) => [s.id, s]))
  for (const s of p.structs) {
    const prior = units.get(s.id)
    if (!prior || !s.built) continue
    if (!prior.built) {
      t.builds++
      emit('build', 'build', 'Assembly complete', s.name)
    } else if (s.hp < prior.hp) {
      t.damage += prior.hp - s.hp
      emit('damage', 'blocked', 'I felt a hit', s.name + ' · ' + s.hp + ' of ' + s.maxHp + ' hull')
    }
  }
}

function changes(
  hand: DreamHand & { evidence: Evidence },
  before: Reading,
  p: Player | undefined,
  task: string,
  events: NetworkEvent[],
  emit: Emit,
  now: number,
  continuous: boolean,
) {
  const old = before.player
  const next = { ...before, player: p ?? old, task, attempts: { ...before.attempts } }
  const t = hand.totals
  // Both a duty's independent verification and a later profile can report
  // the same work. Each rig can earn at most one credit per window.
  function step(key: 'mine' | 'refine', deadline: number | undefined, at = now) {
    if (deadline && next[key] >= deadline) return
    if (deadline) next[key] = deadline
    t[key]++
    next.pulse = { state: 'credit', until: at + 5600 }
    emit(key, 'credit', key === 'mine' ? 'Extraction advanced' : 'Refining advanced', 'One step credited.', at)
  }
  function start(description: string, at?: number) {
    t.starts++
    const kind = taskVoice(description)
    if (kind === 'mine' || kind === 'refine') next.attempts[kind] = old?.deadline
    emit('start', kind, 'I began work', description, at)
  }
  // A running-duty report can precede its task by one render. Either can
  // also come and go entirely between two samples.
  let started = task === before.pending
  for (const e of events.sort((a, b) => Date.parse(a.time) - Date.parse(b.time))) {
    const at = Date.parse(e.time)
    if (e.id.startsWith('raid.') && ['Raid won', 'Raid lost', 'Fleet withdrawn'].includes(e.label)) {
      t.raids++
      if (e.label === 'Raid won') hand.evidence.won++
      else if (e.label === 'Raid lost') hand.evidence.lost++
      else hand.evidence.withdrawn++
      emit('raid', e.label === 'Raid won' ? 'credit' : 'blocked', e.label, e.detail, at)
    } else if (e.label === 'Raid signal' && e.planetId === old?.planetId) {
      emit('signal', 'visitor', 'A raid signal reached home', e.detail, at)
    } else if (e.label === 'Struct lost') {
      const unit = old?.structs.find((s) => s.id === e.structId)
      if (unit) {
        hand.evidence.losses++
        emit('loss', 'blocked', 'I lost a Struct', unit.name, at)
      }
    } else if (e.label === 'Mining cycle' || e.label === 'Refining cycle') {
      const key = e.label === 'Mining cycle' ? 'mine' : 'refine'
      if (old && e.planetId === old.planetId && e.structId && old[key].structId === e.structId) {
        t.starts++
        next.attempts[key] = old.deadline
        emit('start', key, e.label + ' began', hand.name, at)
        next.pulse = { state: key, until: at + 5600 }
      }
    } else if (e.id.startsWith('own-') && e.label.startsWith('Order · ')) {
      next.pending = undefined
      if (e.label === 'Order · Complete') continue
      t.interruptions++
      emit(
        'interruption',
        'blocked',
        e.label === 'Order · Awaiting signal' ? 'An answer is missing' : 'Work interrupted',
        e.detail,
        at,
      )
    } else if (e.label === 'Production duty · stopped' && !e.detail.startsWith('Duty withdrawn.')) {
      hand.evidence.holds++
      emit(
        'hold',
        'blocked',
        'I held a turn',
        e.detail.startsWith('Window closing.')
          ? 'The work window was closing.'
          : 'I need a fresh reading before I try again.',
        at,
      )
    } else if (e.id.startsWith('duty.') && e.label === 'Production duty · running') {
      const description = e.detail.split(' · ')[0]
      if (description !== before.task) start(description, at)
      if (description === task) started = true
      else next.pending = description
    } else if (
      e.label === 'Production duty · waiting' &&
      e.detail.startsWith('Credit verified.') &&
      old &&
      old.planetId === e.planetId &&
      old.deadline &&
      old.windowSeconds &&
      at >= (old.deadline - old.windowSeconds) * 1000 &&
      at < old.deadline * 1000
    ) {
      for (const key of ['mine', 'refine'] as const)
        if (e.structId && old[key].structId === e.structId) step(key, old.deadline, at)
    }
  }
  if (task && !started && task !== before.task) start(task)
  if (task) next.pending = undefined
  if (!p || !continuous) next.attempts = {}
  if (!p) return next
  if (old) compare(p, old, hand, emit)
  if (!old || old.planetId !== p.planetId) return baseline(p, task)
  for (const key of ['mine', 'refine'] as const) {
    const a = old[key],
      b = p[key]
    if (a.structId && b.structId && a.structId !== b.structId) continue
    const later = old.deadline && p.deadline && old.deadline < p.deadline
    // Only flag turns that we actually began, crossed into the immediate
    // next window and never saw credited. An absent payout, a queued rig,
    // a disappearing body or a gap alone cannot prove a missed step.
    if (
      continuous &&
      a.structId &&
      b.structId === a.structId &&
      a.online &&
      (key === 'mine' ? old.planetOre > 0 : old.ore > 0) &&
      old.deadline &&
      old.windowSeconds &&
      p.windowSeconds === old.windowSeconds &&
      p.deadline === old.deadline + old.windowSeconds &&
      old.deadline === next.attempts[key] &&
      !a.solvedToday &&
      !b.solvedToday &&
      next[key] < old.deadline &&
      b.progress <= a.progress
    ) {
      hand.evidence.unanswered++
      emit(
        'expiry',
        'blocked',
        'A turn went unanswered',
        (key === 'mine' ? 'Extraction' : 'Refining') + ' crossed into a new window without a verified step.',
      )
    }
    if ((b.solvedToday && (!a.solvedToday || later)) || b.progress > a.progress) step(key, p.deadline)
  }
  return next
}

function append(log: DreamLog, more: DreamMoment[]) {
  if (!more.length) return log
  const moments = [...log.moments, ...more].sort((a, b) => a.at - b.at)
  const dropped = Math.max(0, moments.length - maxMoments)
  if (!dropped) return { ...log, moments }
  // A shared supply change can produce dozens of routine readings at once.
  // Let the oldest of these go first, keeping distress, arrivals and rewards.
  let left = dropped
  const retained = moments.filter((m) => {
    if (!left || m.kind !== 'power' || !['mine', 'refine', 'ready', 'rest', 'build'].includes(m.state))
      return true
    left--
    return false
  })
  return { ...log, moments: retained.slice(left), discarded: log.discarded + dropped }
}
function gap(at: number, interrupted: boolean): DreamMoment {
  return {
    at,
    playerId: '',
    slot: -1,
    state: 'lost',
    kind: 'suspension',
    title: interrupted ? 'The dream broke off' : 'A silence in my memory',
    detail: interrupted
      ? 'I stopped listening before I woke.'
      : 'I missed some time. I know only what I could verify.',
  }
}

export function observeDream(log: DreamLog, m: Mind, now: number): DreamLog {
  const prior = log[cursor]
  if (!prior || log.ended !== undefined || now < log.last) return log
  const suspended = now - log.last > DREAM_GAP_MS
  const more: DreamMoment[] = suspended ? [gap(log.last, false)] : []
  const next = { ...prior, readings: new Map(prior.readings), seen: new Map(prior.seen) }
  const same = log.public === !m.identities.length
  const current = new Map((same ? field(m) : []).map((s) => [s.hand.playerId, s]))
  const ready = new Map(
    log.working && m.conductor?.dreaming
      ? m.conductor.rows
          .filter((row) => row.fresh && row.phase === 'ready' && row.eligible)
          .map((row) => [row.id, row.eligible])
      : [],
  )
  const events = same ? reports(m, next, now, log.public) : new Map<string, NetworkEvent[]>()
  const hands = log.hands.map((previous) => {
    const { playerId, slot } = previous
    const before = prior.readings.get(playerId)!
    const sample = current.get(playerId)
    const p = sample?.p
    if (
      p &&
      before.player &&
      (p.height < before.player.height || (p.observedAt ?? 0) < (before.player.observedAt ?? 0))
    )
      return previous
    const continuous = previous.live && !suspended
    const evidence = measure(
      p,
      now,
      sample?.hand.state ?? 'lost',
      previous.evidence,
      continuous ? now - log.last : 0,
    )
    if (p && !sample?.task && ready.has(playerId)) evidence.waiting = ready.get(playerId)
    const hand: DreamHand & { evidence: Evidence } = {
      ...(p && sample ? sample.hand : previous),
      slot,
      live: !!p,
      state: p && sample ? sample.hand.state : 'lost',
      totals: { ...previous.totals },
      evidence,
    }
    const emit: Emit = (kind, state, title, detail, at = now) =>
      more.push({ at, playerId, slot, state, kind, title, detail: detail.slice(0, 200) })
    if (previous.live && !p && !suspended) {
      hand.totals.gaps++
      emit('gap', 'lost', 'One hand went quiet', 'I lost its signal.')
    }
    if (!previous.live && p) emit('return', hand.state, 'I can feel this hand again', hand.name)
    const reading = changes(
      hand,
      before,
      p,
      sample?.task ?? '',
      events.get(playerId) ?? [],
      emit,
      now,
      continuous,
    )
    if (reading.pulse && reading.pulse.until > now && (hand.state === 'rest' || hand.state === 'ready'))
      hand.state = reading.pulse.state
    next.readings.set(playerId, reading)
    return hand
  })
  return append(
    { ...log, last: now, hands, suspensions: log.suspensions + Number(suspended), [cursor]: next },
    more,
  )
}

export function endDream(log: DreamLog, now: number, interrupted = false): DreamLog {
  if (log.ended !== undefined) return log
  const ended = Math.max(log.last, now)
  const missed = interrupted || ended - log.last > DREAM_GAP_MS
  const { [cursor]: _, ...saved } = log
  return append(
    { ...saved, ended, interrupted, suspensions: log.suspensions + Number(missed) },
    missed ? [gap(log.last, interrupted)] : [],
  )
}

const nonnegative = (n: number) => Number.isSafeInteger(n) && n >= 0
const stamp = (n: number) => nonnegative(n) && n <= 8.64e15
const short = (s: string, n: number) => typeof s === 'string' && s.length <= n
const metric = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1e12

function restoreReading(input: DreamReading, last: number): DreamReading | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return
  const { at, world, state, ore, alpha, watts, buried, draw } = input
  if (
    !stamp(at) ||
    !at ||
    at > last ||
    !short(world, 32) ||
    (world && !/^2-[1-9]\d*$/.test(world)) ||
    !states.includes(state) ||
    state === 'lost' ||
    state === 'credit' ||
    !nonnegative(ore) ||
    !metric(alpha) ||
    alpha < 0 ||
    (watts !== undefined && !metric(watts)) ||
    (draw !== undefined && (!metric(draw) || draw < 0 || watts === undefined || round(draw + watts) < 0)) ||
    (buried !== undefined && (!world || !nonnegative(buried)))
  )
    return
  const result: DreamReading = { at, world, state, ore, alpha }
  if (watts !== undefined) result.watts = watts
  if (draw !== undefined) result.draw = draw
  if (buried !== undefined) result.buried = buried
  for (const key of ['mine', 'refine'] as const) {
    const row = input[key]
    if (row === undefined) continue
    if (
      !Array.isArray(row) ||
      row.length !== 2 ||
      !nonnegative(row[0]) ||
      !nonnegative(row[1]) ||
      row[0] > row[1] ||
      !row[1]
    )
      return
    result[key] = [row[0], row[1]]
  }
  return result
}

/** Rebuild the bounded display record field by field. Imported fields never
 * become runtime samples, identity material, timers or instructions. */
export function restoreDream(value: unknown): DreamLog | null {
  if (!value || typeof value !== 'object') return null
  const {
    started,
    until,
    last,
    ended,
    public: publicOnly,
    working,
    interrupted,
    suspensions,
    discarded,
    hands: rawHands,
    rotation: rawRotation,
    moments: rawMoments,
  } = value as DreamLog
  if (
    !stamp(started) ||
    !stamp(last) ||
    !stamp(until) ||
    last < started ||
    until < started ||
    (ended !== undefined && (!stamp(ended) || ended < last)) ||
    typeof publicOnly !== 'boolean' ||
    typeof working !== 'boolean' ||
    (publicOnly && working) ||
    typeof interrupted !== 'boolean' ||
    (interrupted && ended === undefined) ||
    !nonnegative(suspensions) ||
    !nonnegative(discarded) ||
    !Array.isArray(rawHands) ||
    rawHands.length > maxHands ||
    !Array.isArray(rawMoments) ||
    rawMoments.length > maxMoments
  )
    return null
  const hands: DreamHand[] = []
  const slots = new Map<number, string>()
  for (const h of rawHands) {
    if (!h || typeof h !== 'object') return null
    const { playerId, slot, state, name, live, load, capacity } = h
    if (
      !short(playerId, 32) ||
      !/^1-[1-9]\d*$/.test(playerId) ||
      !short(name, 90) ||
      !nonnegative(slot) ||
      slot > 100_000 ||
      slots.has(slot) ||
      hands.some((s) => s.playerId === playerId) ||
      !states.includes(state) ||
      typeof live !== 'boolean' ||
      live === (state === 'lost') ||
      !metric(load) ||
      load < 0 ||
      !metric(capacity) ||
      capacity < 0 ||
      !h.totals ||
      typeof h.totals !== 'object'
    )
      return null
    const totals = empty()
    for (const key of keys) {
      const n = h.totals[key]
      if (!metric(n) || (key !== 'alpha' && !Number.isInteger(n)) || (key !== 'ore' && key !== 'alpha' && n < 0))
        return null
      totals[key] = n
    }
    const hand: DreamHand = { playerId, slot, state, name, live, load, capacity, totals }
    if (h.evidence !== undefined) {
      const e = h.evidence
      if (
        !e ||
        typeof e !== 'object' ||
        Array.isArray(e) ||
        !nonnegative(e.covered) ||
        e.covered > last - started ||
        typeof e.powerKnown !== 'boolean' ||
        (!live && e.powerKnown) ||
        !nonnegative(e.losses) ||
        !nonnegative(e.unanswered) ||
        !nonnegative(e.holds) ||
        !nonnegative(e.won) ||
        !nonnegative(e.lost) ||
        !nonnegative(e.withdrawn) ||
        e.won + e.lost + e.withdrawn !== totals.raids ||
        (e.waiting !== undefined && (!live || !working || !['mine', 'refine'].includes(e.waiting))) ||
        (e.first === undefined
          ? live || e.low !== undefined || e.covered > 0
          : !stamp(e.first) || e.first < started || e.first > last || e.covered > last - e.first) ||
        (e.low !== undefined &&
          (!e.low ||
            !stamp(e.low.at) ||
            e.low.at < started ||
            e.low.at > last ||
            e.low.at < (e.first ?? started) ||
            !metric(e.low.watts)))
      )
        return null
      hand.evidence = {
        ...(e.first === undefined ? {} : { first: e.first }),
        covered: e.covered,
        powerKnown: e.powerKnown,
        ...(e.low ? { low: { at: e.low.at, watts: e.low.watts } } : {}),
        ...(e.waiting ? { waiting: e.waiting } : {}),
        losses: e.losses,
        unanswered: e.unanswered,
        holds: e.holds,
        won: e.won,
        lost: e.lost,
        withdrawn: e.withdrawn,
      }
      if (e.opening !== undefined || e.closing !== undefined) {
        const opening = e.opening && restoreReading(e.opening, last)
        const closing = e.closing && restoreReading(e.closing, last)
        if (
          !opening ||
          !closing ||
          e.first === undefined ||
          opening.at <= started - 105000 ||
          closing.at < opening.at ||
          (closing.at === opening.at && JSON.stringify(opening) !== JSON.stringify(closing))
        )
          return null
        hand.evidence.opening = opening
        hand.evidence.closing = closing
      }
    }
    hands.push(hand)
    slots.set(slot, playerId)
  }
  const moments: DreamMoment[] = []
  let previous = started
  for (const entry of rawMoments) {
    if (!entry || typeof entry !== 'object') return null
    const { at, slot, playerId, state, kind, title, detail } = entry
    if (
      !stamp(at) ||
      at < previous ||
      at > last ||
      !states.includes(state) ||
      !short(kind, 24) ||
      !short(title, 96) ||
      !short(detail, 200) ||
      (kind === 'suspension'
        ? slot !== -1 || playerId !== '' || state !== 'lost'
        : !slots.has(slot) || slots.get(slot) !== playerId)
    )
      return null
    previous = at
    moments.push({ at, slot, playerId, state, kind, title, detail })
  }
  // Optional evidence. A damaged roster must not erase the night or cause
  // the current roster to be substituted for the one that actually slept.
  let rotation: DreamRotation | undefined
  if (rawRotation && !publicOnly) {
    const { linked, slots: work, workers, extraFirst } = rawRotation
    const extra = extraFirst !== undefined
    if (
      nonnegative(linked) &&
      hands.length === Math.min(linked, maxHands) &&
      Array.isArray(work) &&
      work.length === (working ? Math.min(linked, extra ? maxHands : maxRotation) : 0) &&
      (!extra || (working && Number.isSafeInteger(extraFirst) && work.slice(maxRotation).includes(extraFirst))) &&
      new Set(work).size === work.length &&
      work.every((slot) => slots.has(slot)) &&
      hands.every((h) => !h.evidence?.waiting || work.includes(h.slot)) &&
      (working ? workers === 1 || workers === 2 : workers === 0)
    )
      rotation = { linked, slots: [...work], workers, ...(extra ? { extraFirst } : {}) }
  }
  return {
    started,
    until,
    last,
    ...(ended === undefined ? {} : { ended }),
    public: publicOnly,
    working,
    ...(rotation ? { rotation } : {}),
    interrupted,
    suspensions,
    hands,
    moments,
    discarded,
  }
}
