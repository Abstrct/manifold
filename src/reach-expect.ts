import type { locations, Sense } from './perception'
import type { Player } from './network'
import type { ReachEvent } from './reach-types'

type Place = ReturnType<typeof locations>[number]
type Trip = { last: Player; lengths: number[]; start?: number; warned?: boolean }
export type Echo = Pick<Place, 'id' | 'name' | 'slot'> & { kind: ReachEvent; detail: string }
const home = (p: Player) =>
  !!p.planetId && !!p.fleetId && p.fleetStatus === 'onStation' && p.fleetLocation === p.planetId
const duration = (ms: number) => Math.round(ms / 1000) + ' s'
const maxGap = 105000

// A step is visible in the production record. A payout needs independent
// evidence that the final cut moved one ore from this vein into storage.
function production(prev: Player, p: Player, emit: (kind: ReachEvent, detail: string) => void) {
  if (
    !p.planetId ||
    !p.deadline ||
    !Number.isSafeInteger(p.deadline) ||
    prev.deadline !== p.deadline ||
    p.deadline * 1000 <= p.observedAt!
  )
    return
  for (const key of ['mine', 'refine'] as const) {
    const a = prev[key],
      b = p[key]
    if (!a.structId || a.structId !== b.structId || a.solvedToday !== false || b.solvedToday !== true) continue
    if (
      !Number.isSafeInteger(a.required) ||
      a.required <= 0 ||
      a.required !== b.required ||
      !Number.isSafeInteger(a.progress) ||
      a.progress < 0 ||
      a.progress >= a.required
    )
      continue
    const final = a.progress + 1 === a.required
    if (b.progress !== a.progress + 1 && !(final && b.progress === 0)) continue
    const paid =
      key === 'mine' &&
      final &&
      [prev.planetOre, p.planetOre, prev.ore, p.ore].every(Number.isSafeInteger) &&
      prev.planetOre >= 1 &&
      prev.ore >= 0 &&
      p.ore - prev.ore === 1 &&
      prev.planetOre - p.planetOre === 1
    if (paid) emit('payout', 'Final cut. My ore store grew.')
    else
      emit(
        'credit',
        (key === 'mine' ? 'Extraction' : 'Refining') +
          ' step credited. ' +
          (a.progress + 1) +
          '/' +
          a.required +
          '.',
      )
  }
}

// Use the timestamp of the actual profile. A ticking local clock says
// nothing about whether a fleet is still away. Gaps break the estimate.
export class Watch {
  private trips = new Map<string, Trip>()
  private familiar = new Map<string, Map<string, number>>()
  private expected = new Set<string>()
  private finished = new Map<string, { time: number; rig: string }>()
  private recent: Echo[] = []
  private previousWork = new Map<string, string>()
  private quieted = 0

  get history() {
    return this.recent
  }
  get settled() {
    return this.quieted
  }

  reset() {
    this.trips.clear()
    this.familiar.clear()
    this.expected.clear()
    this.previousWork.clear()
    this.finished.clear()
    this.recent = []
    this.quieted = 0
  }

  private forget(id: string) {
    this.trips.delete(id)
    this.familiar.delete(id)
    this.previousWork.delete(id)
    this.finished.delete(id)
  }

  observe(places: Place[], tasks: Record<string, { name: string } | undefined>, now: number) {
    this.expected.clear()
    const out: Echo[] = []
    const work = new Map<string, string>()
    const continuous = new Map<string, Place>()
    const present = new Set(places.map((b) => b.id))
    for (const id of this.trips.keys()) if (!present.has(id)) this.forget(id)

    for (const place of places) {
      const { id, name, slot, player: p, live } = place
      const event = (kind: ReachEvent, detail: string) => out.push({ id, name, slot, kind, detail })
      const t = p?.observedAt
      if (!live || !p || p.id !== id || !Number.isSafeInteger(p.height) || !t || t <= now - maxGap || t > now) {
        this.forget(id)
        continue
      }
      const task = tasks[id]?.name
      if (task === 'Extracting ore' || task === 'Refining ore') work.set(id, task)
      const trip = this.trips.get(id)
      if (
        !trip ||
        trip.last.planetId !== p.planetId ||
        trip.last.fleetId !== p.fleetId ||
        t - trip.last.observedAt! >= maxGap
      ) {
        this.forget(id)
        this.trips.set(id, { last: p, lengths: [] })
        continue
      }
      continuous.set(id, place)
      const prev = trip.last
      if (t <= prev.observedAt! || p.height <= prev.height) continue
      trip.last = p
      const lengths = trip.lengths
      const normal = lengths.length >= 2 ? [...lengths].sort((a, b) => a - b)[Math.floor(lengths.length / 2)] : 0
      const tolerance = Math.max(10000, normal * 0.25)
      if (home(prev) && p.fleetStatus === 'away') {
        trip.start = t
        trip.warned = false
      } else if (trip.start != null) {
        const elapsed = t - trip.start
        if (home(p)) {
          if (normal && Math.abs(elapsed - normal) <= tolerance && !trip.warned) this.expected.add(id)
          else if (trip.warned)
            event('recovery', 'Home after ' + duration(elapsed) + '. I expected ' + duration(normal) + '.')
          else if (normal)
            event('surprise', 'Home after ' + duration(elapsed) + '. I expected ' + duration(normal) + '.')
          lengths.push(elapsed)
          if (lengths.length > 5) lengths.shift()
          trip.start = undefined
        } else if (p.fleetStatus !== 'away' || p.fleetLocation !== prev.fleetLocation) trip.start = undefined
        else if (normal && elapsed > normal + tolerance && !trip.warned) {
          trip.warned = true
          event(
            'late',
            'Still away at ' +
              duration(elapsed) +
              '. I expected a return near ' +
              duration(normal) +
              ' from ' +
              lengths.length +
              ' previous flights.',
          )
        }
      }
      production(prev, p, event)
    }

    // Only compare local tasks with two continuous readings on both hands.
    // Each released turn can be heard once, even if several finish together.
    for (const [id, rig] of this.previousWork)
      if (continuous.has(id) && !tasks[id]) this.finished.set(id, { time: now, rig })
    for (const [id, release] of this.finished)
      if (tasks[id] || now < release.time || now - release.time > 8000) this.finished.delete(id)
    for (const [id, rig] of work) {
      const place = continuous.get(id)
      if (!place || this.previousWork.has(id)) continue
      for (const [source, release] of this.finished) {
        const old = continuous.get(source)
        if (!old || release.rig !== rig) continue
        out.push({
          id,
          slot: place.slot,
          name: place.name,
          kind: 'handoff',
          detail: rig + ' after ' + old.name + ' released a turn.',
        })
        this.finished.delete(source)
        break
      }
    }
    this.previousWork = work
    if (out.length) this.recent = out.slice().reverse().concat(this.recent).slice(0, 12)
    return out
  }

  // Allow only exact, low-priority routine cues to recede. A new world,
  // failure, unknown outcome or urgent report always reaches the foreground.
  foreground(cue: Sense, enabled: boolean) {
    if (!enabled || cue.priority >= 70) return true
    let expected =
      cue.kind === 'arrival' && !cue.tone && cue.detail === 'My fleet is home.' && this.expected.delete(cue.id)
    const routine =
      (cue.kind === 'work' &&
        ((cue.tone === 'mine' && cue.detail === 'Extracting ore') ||
          (cue.tone === 'refine' && cue.detail === 'Refining ore'))) ||
      (cue.kind === 'fleet' && !cue.tone && cue.detail === 'My fleet has departed.')
    if (routine) {
      const learned = this.familiar.get(cue.id) ?? new Map<string, number>()
      const count = learned.get(cue.detail) || 0
      learned.set(cue.detail, count + 1)
      this.familiar.set(cue.id, learned)
      expected = count >= 2
    }
    if (expected) this.quieted++
    return !expected
  }
}
