import type { Mind } from './model'
import type { Player, NetworkEvent } from './network'

export type CueKind =
  | 'power'
  | 'charge'
  | 'lost'
  | 'visitor'
  | 'work'
  | 'recovery'
  | 'damage'
  | 'done'
  | 'fleet'
  | 'arrival'
  | 'linked'
  | 'newborn'
  | 'mine'
  | 'refine'
  | 'paired'
  | 'mined'
  | 'refined'
  | 'generation'
  | 'raid'
  | 'raidWon'
  | 'raidLost'
  | 'volley'
  | 'stalled'

export type Sense = {
  id: string
  name: string
  slot: number
  kind: CueKind
  detail: string
  priority: number
  height: number
  // Keep the event category for history, with a more specific sound when
  // the observation tells us which task started or completed.
  tone?: CueKind
}

export function jobTone(task: string): CueKind {
  if (task === 'Extracting ore') return 'mine'
  if (task === 'Refining ore') return 'refine'
  if (/^(Raiding |Completing (the )?raid\b)/.test(task)) return 'raid'
  return 'work'
}

type Field = Pick<Mind, 'state' | 'identities' | 'bodies' | 'preview'>
type Input = Field & Pick<Mind, 'tasks' | 'assembly' | 'memories'>
type Location = Pick<Sense, 'id' | 'slot' | 'name'> & { player: Player | undefined; live: boolean }

// Seat order is public player IDs only. The creation-ordered inventory seeds
// it before connections resolve. A missing body still owns its direction.
const seatKey = 'echo.bodyBearings'
const idsOnly = (ids: string[]) => [
  ...new Set(ids.filter((id) => typeof id === 'string' && /^1-[1-9]\d*$/.test(id))),
]
function savedSeats(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(seatKey) || '[]')
    return Array.isArray(ids) ? idsOnly(ids) : []
  } catch {
    return []
  }
}
let seats = savedSeats()

/** Call on inventory changes, outside render. Discovery never moves earlier seats. */
export function reserveSlots(ids: string[]) {
  const next = idsOnly([...seats, ...ids])
  if (next.length === seats.length) return
  seats = next
  try {
    localStorage.setItem(seatKey, JSON.stringify(seats))
  } catch {
    /* session only */
  }
}

function order(m: Field): string[] {
  if (m.identities.length) return [...new Set([...seats, ...m.identities.map((i) => i.playerId)])]
  if (m.preview)
    return [...new Set([...m.bodies.map((b) => b.id), ...Object.keys(m.state.bodyStatus)])].sort(
      (a, b) => a.length - b.length || a.localeCompare(b),
    )
  return [m.state.player.id]
}

export function slotFor(m: Field, id: string): number {
  return Math.max(0, order(m).indexOf(id))
}

export function locations(m: Field): Location[] {
  const observing = !m.identities.length && !m.preview
  const identities = new Map(m.identities.map((i) => [i.playerId, i]))
  const players = new Map(m.bodies.map((p) => [p.id, p]))
  return order(m).map((id, slot) => {
    const identity = identities.get(id)
    const player = observing
      ? m.state.player
      : identity || m.preview
        ? m.state.bodies[id] || players.get(id)
        : undefined
    const status = observing ? m.state.status : m.state.bodyStatus[id]
    const name =
      (player?.planetName && player.planetName !== player.planetId && player.planetName) ||
      (player?.name && player.name !== id && player.name) ||
      'Hand ' + (slot + 1)
    return { id, slot, name, player, live: player?.id === id && status === 'live' }
  })
}

// Reserve grades reflect room for a production rig or a Command Ship.
// Exactly meeting load still keeps a body online.
export function powerGrade(p: Pick<Player, 'capacity' | 'load'>): 0 | 1 | 2 | 3 {
  const margin = p.capacity - p.load
  return margin < 0 ? 3 : margin < 50 ? 2 : margin < 500 ? 1 : 0
}

export function chargeGrade(p: Pick<Player, 'charge'>): 0 | 1 | 2 {
  return p.charge <= 0 ? 2 : p.charge < 3 ? 1 : 0
}

interface Sample {
  player?: Player
  lost: boolean
  task?: string
  frames?: string[]
}
type Emit = (
  kind: CueKind,
  detail: string,
  priority: number,
  height?: number,
  fact?: string,
  tone?: CueKind,
) => void

function vitals(p: Player, before: Player | undefined, emit: Emit) {
  if (p.powerVerified === false) {
    if (before?.powerVerified !== false) emit('stalled', 'Power reading incomplete.', 86)
    return
  }
  if (before?.powerVerified === false) before = undefined
  const power = powerGrade(p)
  const prior = before ? powerGrade(before) : 0
  if (power !== prior) {
    const watts = Math.round(Math.abs(p.capacity - p.load) * 1000) / 1000
    if (power === 3) emit('power', 'Overload. Short by ' + watts + ' W.', 100)
    else if (power === 0) emit('recovery', 'Power reserve restored.', 50)
    else
      emit(
        'power',
        (prior === 3 ? 'Power restored. ' : 'Low reserve. ') + watts + ' W free.',
        power === 2 ? 85 : 72,
      )
  }
  const charge = chargeGrade(p)
  const previous = before ? chargeGrade(before) : 0
  if (charge > previous) emit('charge', charge === 2 ? 'Charge depleted.' : 'Low charge.', charge === 2 ? 70 : 42)
  if (previous && !charge) emit('recovery', 'Charge available.', 35)
}

function movement(p: Player, before: Player | undefined, emit: Emit) {
  const changedWorld = before && before.planetId !== p.planetId
  if (changedWorld && p.planetId) emit('arrival', 'I reached a new world.', 61)
  if (p.visitor && (changedWorld || p.visitor !== before?.visitor))
    emit('visitor', 'A fleet is visiting my world.', 98, p.height, 'visit/' + p.visitor)
  if (!before || changedWorld) return
  if (before.visitor && !p.visitor)
    emit('recovery', 'The visiting fleet has left.', 58, p.height, 'leave/' + before.visitor)
  if (p.fleetStatus !== before.fleetStatus || p.fleetLocation !== before.fleetLocation) {
    if (p.fleetStatus === 'onStation' && p.fleetLocation === p.planetId) emit('arrival', 'My fleet is home.', 57)
    else if (p.fleetStatus === 'away')
      emit('fleet', before.fleetStatus === 'away' ? 'My fleet changed course.' : 'My fleet has departed.', 53)
  }
}

function changes(p: Player, before: Player, emit: Emit) {
  // A different home can remove every surface unit. Losing contact alone
  // gives no evidence of hull damage or a completed job.
  const units = new Map(before.structs.map((u) => [u.id, u]))
  for (const u of p.structs) {
    const old = units.get(u.id)
    if (!old) continue
    if (u.built && old.built && u.hp < old.hp)
      emit(
        'damage',
        u.name + ' damaged. ' + u.hp + ' of ' + u.maxHp + ' hull.',
        u.type === 1 ? 99 : 94,
        p.height,
        u.id + '/' + u.hp,
      )
    if (!old.built && u.built) emit('done', u.name + ' assembled.', 63, p.height, u.id)
  }
  if (before.planetId !== p.planetId) return
  for (const key of ['mine', 'refine'] as const) {
    const now = p[key],
      old = before[key]
    if ((now.solvedToday && !old.solvedToday) || now.progress > old.progress)
      emit(
        'done',
        key === 'mine' ? 'Extraction step complete.' : 'Refining step complete.',
        62,
        p.height,
        key,
        key === 'mine' ? 'mined' : 'refined',
      )
  }
}

// Urgent indexed events can arrive several cycles before a refreshed profile.
// A planet's feed includes opponents. Match a hull against our own units and
// visiting fleets against the home world, never the planet owner's ID alone.
const immediate = new Set(['Struct lost', 'Hull change', 'Fleet arrival', 'Fleet departure'])
function incidents(events: NetworkEvent[], before: Player, emit: Emit) {
  for (const e of events) {
    if (e.height < before.height) continue
    if (e.label === 'Fleet arrival' || e.label === 'Fleet departure') {
      if (!e.planetId || e.planetId !== before.planetId) continue
      const fleet = e.detail.split(' · ')[0]
      if (!/^9-[1-9]\d*$/.test(fleet) || fleet === before.fleetId) continue
      if (e.label === 'Fleet arrival')
        emit('visitor', 'A fleet reached my world.', 98, e.height, 'visit/' + fleet)
      else emit('recovery', 'A visiting fleet has left.', 58, e.height, 'leave/' + fleet)
      continue
    }
    const unit = before.structs.find((u) => u.id === e.structId)
    if (!unit) continue
    if (e.label === 'Struct lost') emit('damage', unit.name + ' lost.', 99, e.height)
    else {
      // Only accept the exact health transition emitted by network.activity.
      const hit = / · (\d+) → (\d+) HP$/.exec(e.detail)
      if (hit && +hit[2] < +hit[1])
        emit(
          'damage',
          unit.name + ' damaged. ' + hit[2] + ' of ' + unit.maxHp + ' hull.',
          unit.type === 1 ? 99 : 94,
          e.height,
          unit.id + '/' + hit[2],
        )
    }
  }
}

// A gun fires only on a confirmed sortie receipt. An open sight, charge
// countdown, drill or an empty homecoming cannot sound like a scored raid.
function fromSortie(e: NetworkEvent) {
  const parts = e.id.split('.')
  return (
    parts.length === 4 &&
    parts[0] === 'sortie' &&
    parts[1] === e.playerId &&
    /^\d+$/.test(parts[2]) &&
    /^\d+$/.test(parts[3]) &&
    e.height > 0
  )
}
function reports(events: NetworkEvent[], emit: Emit) {
  for (const e of events) {
    // A response to a move or finish instruction cannot establish a win.
    // Only the campaign's attributable encounter report can close a raid.
    if (e.id.startsWith('raid.')) {
      if (e.label === 'Raid won') emit('raidWon', 'Raid won. ' + e.detail, 82, e.height)
      else if (e.label === 'Raid lost') emit('raidLost', 'Raid lost. ' + e.detail, 92, e.height)
      else if (e.label === 'Fleet withdrawn') emit('fleet', 'Fleet withdrawn. ' + e.detail, 58, e.height)
      continue
    }
    if (fromSortie(e)) {
      if (e.label === 'Sortie' && /^Artillery volley [123] of 3\.$/.test(e.detail))
        emit('volley', e.detail, 80, e.height)
      if (e.label === 'Duel returned') emit('arrival', e.detail, 76, e.height)
      continue
    }
    const result = e.label.slice('Order · '.length)
    if (result === 'Complete') {
      // A confirmed initiation means the frame now exists. It still needs assembly.
      if (e.detail.startsWith('Building ')) emit('work', e.detail + '. Frame started.', 40, e.height)
      else if (jobTone(e.detail) === 'raid') emit('raid', 'Raid order received. Outcome unknown.', 45, e.height)
      else {
        const fact =
          e.detail === 'Extracting ore'
            ? 'mine'
            : e.detail === 'Refining ore'
              ? 'refine'
              : /^(Assembling|Finishing) /.test(e.detail)
                ? e.structId
                : undefined
        const tone =
          fact === 'mine'
            ? 'mined'
            : fact === 'refine'
              ? 'refined'
              : e.detail.startsWith('Burning ')
                ? 'generation'
                : undefined
        emit('done', e.detail + '. Complete.', 60, e.height, fact, tone)
      }
    } else if (result === 'Awaiting signal') emit('work', e.detail + '. Awaiting a response.', 55, e.height)
    else emit('work', e.detail + '. ' + result, 76, e.height, undefined, 'stalled')
  }
}

/** One detector per experience. It compares immutable network samples, never
 * timers, task counters or the disappearance of a worker. Retained records
 * establish a baseline and are never replayed as new evidence on reload. */
export class Perception {
  private samples = new Map<string, Sample>()
  private arriving = new Set<string>()
  private seen?: Set<string>
  private evidence = new Map<string, { height: number; profile: boolean }>()
  private mode = ''

  update(m: Input): Sense[] {
    const output: Sense[] = []
    const mode = m.identities.length ? 'linked' : m.preview ? 'preview' : 'observer'
    const orders = m.memories.filter(
      (e) =>
        (e.id.startsWith('own-') && e.label.startsWith('Order · ')) ||
        fromSortie(e) ||
        e.id === 'raid.' + e.playerId + '.' + e.height,
    )
    const signals = m.state.events.filter((e) => immediate.has(e.label))
    const seen = this.seen
    const added = mode === 'linked' && seen ? orders.filter((e) => !seen.has(e.id)) : []
    const incoming = seen ? signals.filter((e) => !seen.has(e.id)) : []
    const births = m.memories.filter((e) => e.id === 'born.' + e.playerId)
    this.seen = new Set([...orders, ...signals, ...births].map((e) => e.id))
    // Enrollment and first contact are separate events. Only a birth in
    // this session can sound, and only once its own live profile arrives.
    if (mode !== 'linked') this.arriving.clear()
    else if (seen)
      for (const e of births)
        if (!seen.has(e.id) && m.identities.some((i) => i.playerId === e.playerId)) this.arriving.add(e.playerId)
    if (mode !== this.mode) {
      this.samples.clear()
      this.evidence.clear()
      this.mode = mode
    }
    for (const [key, { height }] of this.evidence) if (m.state.height - height > 12) this.evidence.delete(key)
    const next = new Map<string, Sample>()
    for (const { id, name, slot, live, player: p } of locations(m)) {
      const prior = this.samples.get(id)
      let profile = true
      const emit: Emit = (kind, detail, priority, height = m.state.height, fact, tone) => {
        // Receipts and live events can corroborate a sweep in either order.
        // Suppress the second source, but allow a distinct repeat occurrence.
        if (fact) {
          const key = id + '/' + fact
          const previous = this.evidence.get(key)
          if (previous && previous.profile !== profile) {
            this.evidence.delete(key)
            return
          }
          this.evidence.set(key, { height: m.state.height, profile })
        }
        output.push({
          id,
          name,
          slot,
          kind,
          detail,
          priority,
          height,
          ...(tone && tone !== kind ? { tone } : {}),
        })
      }
      if (!live || !p) {
        const linked = mode === 'linked'
        const missing = linked && !m.identities.some((i) => i.playerId === id)
        const status = m.state.bodyStatus[id]
        const lost =
          !!prior?.lost || !!prior?.player || missing || (linked && (status === 'offline' || status === 'stale'))
        if (lost && !prior?.lost) emit('lost', 'I lost contact.', 93)
        next.set(id, { lost })
        continue
      }
      const before = prior?.player
      if (before && p.height < before.height) {
        next.set(id, prior)
        continue
      }
      if (!before) {
        if (this.arriving.delete(id))
          emit('newborn', m.identities.length === 1 ? 'I have a body.' : 'I am here, too.', 68)
        else if (prior?.lost) emit('recovery', 'Contact restored.', 66)
        else emit('linked', 'In reach.', 24)
      }
      vitals(p, before, emit)
      movement(p, before, emit)
      if (before) changes(p, before, emit)
      profile = false
      if (before) incidents(incoming, before, emit)
      const task = m.tasks[id]?.name
      const frames = m.assembly.frames.filter((f) => f.owner.id === id)
      if (mode === 'linked') {
        const receipts = added.filter((e) => e.playerId === id)
        reports(receipts, emit)
        if (task && task !== prior?.task) emit('work', task, 38, p.height, undefined, jobTone(task))
        if (!task)
          for (const frame of frames) {
            if (!prior?.frames?.includes(frame.id)) emit('work', frame.name + ' is forming.', 36)
          }
      }
      next.set(id, { player: p, lost: false, task, frames: frames.map((f) => f.id) })
    }
    this.samples = next
    return output.sort((a, b) => b.priority - a.priority || a.slot - b.slot)
  }
}
