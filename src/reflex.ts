import { useEffect, useState } from 'react'
import { read, write, place, type Mind } from './model'
import type { Player } from './network'

export type Stage = 'before' | 'arrival' | 'stagger' | 'supply' | 'elsewhere'
export type Playback = 'raw' | 'grouped'
export type Decision = 'accept' | 'decline' | 'amend'
export interface ShadowRecord {
  id: string
  source: 'live' | 'rehearsal'
  playerId: string
  planetId: string
  name: string
  structId: string
  at: number
  height: number
  capacity: number
  load: number
  draw: number
  mode?: Playback
  decision?: Decision
  amendment?: string
  decidedAt?: number
  endedAt?: number
}

export const worlds = [
  'Vesper',
  'Caelum',
  'Mira',
  'Ember',
  'Leto',
  'Lyra',
  'Sable',
  'Io',
  'Pale',
  'Nadir',
  'Dawn',
]

// Isolated thought experiment. Whole milliwatts pass through one substation,
// with equal shares, 10% loss, no allocation load and no individual cap.
export function branch(stage: Stage) {
  const incoming = stage === 'supply' ? 13200 : 12000
  const connected = stage === 'before' || stage === 'elsewhere' ? 10 : 11
  const shared = incoming * 900
  const share = Math.floor(shared / connected)
  const load = stage === 'stagger' ? 575 : 1075
  return {
    incoming,
    shared: shared / 1000,
    connected,
    capacity: share / 1000,
    load,
    margin: (share - load * 1000) / 1000,
    newcomer: connected === 11 ? (share - 25000) / 1000 : null,
  }
}

export function cues(mode: Playback) {
  return Array.from({ length: mode === 'raw' ? 10 : 1 }, (_, slot) => ({ slot, delay: slot * 260 }))
}

export function rehearsal(mode: Playback, at: number): ShadowRecord {
  const { capacity, load } = branch('arrival')
  return {
    id: 'practice.' + at,
    source: 'rehearsal',
    playerId: 'practice.0',
    planetId: 'practice.vesper',
    name: worlds[0],
    structId: 'practice.extractor',
    at,
    height: 0,
    capacity,
    load,
    draw: 500,
    mode,
  }
}

// Deliberately accepts only observations. No order, signing or dispatch
// capability is part of this trial, including when a player accepts.
type Source = Pick<Mind, 'state' | 'identities' | 'tasks' | 'assembly' | 'campaign' | 'preview'>
function current(m: Source, p: Player | undefined, now: number): p is Player {
  const lag = now - Date.parse(m.state.time)
  return (
    !!p &&
    !m.preview &&
    m.state.bodyStatus[p.id] === 'live' &&
    p.height === m.state.height &&
    lag >= -5000 &&
    lag <= 20000 &&
    [p.capacity, p.load].every((n) => Number.isFinite(n) && n >= 0)
  )
}

export function eligible(m: Source, now: number): ShadowRecord[] {
  return m.identities.flatMap((identity) => {
    const id = identity.playerId,
      p = m.state.bodies[id]
    if (
      !current(m, p, now) ||
      p.id !== id ||
      !p.planetId ||
      (identity.planetId && identity.planetId !== p.planetId) ||
      !/^\d*[13579]$/.test(identity.permissions) ||
      p.load <= p.capacity ||
      m.tasks[id] ||
      m.assembly.frames.some((f) => f.owner.id === id) ||
      m.campaign.fleets[id]?.enabled ||
      p.visitor ||
      p.fleetStatus !== 'onStation' ||
      p.fleetLocation !== p.planetId ||
      p.mine.online !== true ||
      p.mine.solvedToday !== false ||
      p.mine.progress !== 0 ||
      !(p.mine.required > 0)
    )
      return []
    const rigs = p.structs.filter((u) => u.type === 14 && u.locationId === p.planetId)
    const unit = rigs[0]
    if (
      rigs.length !== 1 ||
      !unit.online ||
      !unit.built ||
      !(unit.hp > 0) ||
      unit.draw !== 500 ||
      p.load < 25 + unit.draw ||
      p.load - unit.draw > p.capacity
    )
      return []
    return [
      {
        id: 'live.' + id + '.' + unit.id + '.' + p.height,
        source: 'live',
        playerId: id,
        planetId: p.planetId,
        name: place(p),
        structId: unit.id,
        at: now,
        height: p.height,
        capacity: p.capacity,
        load: p.load,
        draw: unit.draw,
      },
    ]
  })
}

const sameRig = (a: ShadowRecord, b: ShadowRecord) => a.playerId === b.playerId && a.structId === b.structId
// One entry per overload. Reconnects, a changing clock, and transient
// background work cannot count as a new incident. Keep the original reading.
export function capture(log: ShadowRecord[], m: Source, now: number) {
  const incoming = eligible(m, now).filter(
    (e) => !log.some((r) => r.id === e.id || (!r.endedAt && sameRig(r, e))),
  )
  let changed = false
  const updated = log.map((r) => {
    if (r.source !== 'live' || r.endedAt) return r
    const p = m.state.bodies[r.playerId]
    if (!current(m, p, now) || p.id !== r.playerId) return r
    if (
      p.load > p.capacity &&
      p.planetId === r.planetId &&
      p.structs.some((u) => u.id === r.structId && u.online)
    )
      return r
    changed = true
    return { ...r, endedAt: now }
  })
  return changed || incoming.length ? [...incoming, ...updated].slice(0, 250) : log
}

export function respondTo(log: ShadowRecord[], id: string, decision: Decision, at: number, note = '') {
  const amendment = note.trim().slice(0, 160)
  if (decision === 'amend' && !amendment) return log
  return log.map((r) =>
    r.id === id && !r.decision
      ? { ...r, decision, decidedAt: at, amendment: decision === 'amend' ? amendment : undefined }
      : r,
  )
}

export function useShadow(m: Source) {
  const [records, set] = useState<ShadowRecord[]>(() => {
    const entries = read<ShadowRecord[]>('shadow', [])
    return Array.isArray(entries)
      ? entries.filter((r) => r?.id && r.name && Number.isFinite(r.at)).slice(0, 250)
      : []
  })
  useEffect(() => {
    if (!m.identities.length || m.preview) return
    const now = Date.now()
    set((log) => capture(log, m, now))
  }, [m.state.bodies, m.state.bodyStatus, m.identities, m.preview, m.tasks, m.assembly.frames, m.campaign.fleets])
  useEffect(() => write('shadow', records), [records])
  const ready = eligible(m, Date.now())
  const pending = records.filter(
    (r) => r.source === 'live' && !r.endedAt && !r.decision && ready.some((e) => sameRig(e, r)),
  )
  function rehearse(mode: Playback) {
    const example = rehearsal(mode, Date.now())
    set((old) => [example, ...old].slice(0, 250))
    return example.id
  }
  function respond(id: string, decision: Decision, note?: string) {
    const at = Date.now()
    set((log) => respondTo(log, id, decision, at, note))
  }
  return { records, pending, rehearse, respond, clear: () => set([]) }
}
