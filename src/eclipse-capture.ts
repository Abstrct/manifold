import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { type Mind, read, write } from './model'
import { locations, jobTone } from './perception'
import { EclipseWatch, validRecord, week, type Observation, type EclipseRecord, type Motors } from './eclipse'

export function glimpse(m: Mind, now: number): Observation {
  const list = locations(m)
  const age = now - Date.parse(m.state.time)
  const motors: Motors = [0, 0, 0]
  let oldest = now
  let danger = false
  let lost =
    !m.own ||
    m.preview ||
    !m.state.height ||
    !(age >= -5000 && age < 20000) ||
    list.length !== m.identities.length
  let warning = (m.hearing.caption?.priority ?? 0) >= 70
  for (const { id, live, player: p } of list) {
    if (
      !live ||
      !p ||
      !p.observedAt ||
      p.observedAt > now ||
      now - p.observedAt >= 105_000 ||
      !(p.height >= m.state.height && p.height <= m.state.height + 1) ||
      !m.identities.some((i) => i.playerId === id)
    ) {
      lost = true
      continue
    }
    oldest = Math.min(oldest, p.observedAt)
    if (p.visitor) danger = true
    if (
      !p.planetId ||
      !p.fleetId ||
      !p.powerVerified ||
      !(p.capacity > 0 && p.load >= 0) ||
      typeof p.mine.online !== 'boolean' ||
      typeof p.refine.online !== 'boolean' ||
      !p.fleetLocation ||
      !p.fleetStatus ||
      (p.deadline && p.deadline * 1000 <= now)
    )
      lost = true
    if (p.capacity < p.load || m.hearing.readings.some((r) => r.id === id && r.priority >= 70)) warning = true
    const task = m.tasks[id]
    const job = jobTone(task?.name || '')
    if (p.mine.online || job === 'mine') motors[0]++
    if (p.refine.online || job === 'refine') motors[1]++
    const row = m.conductor.rows.find((r) => r.id === id)
    if (
      (task && job !== 'mine' && job !== 'refine') ||
      p.fleetStatus !== 'onStation' ||
      p.fleetLocation !== p.planetId ||
      m.campaign.fleets[id]?.enabled ||
      m.duties.plans[id]?.enabled ||
      m.sortie.activeId === id ||
      m.assembly.frames.some((f) => f.owner.id === id) ||
      (m.conductor.active && row && !['quiet', 'held'].includes(row.phase))
    )
      motors[2]++
  }
  return {
    at: now,
    cycle: m.state.height,
    motors,
    oldest,
    hands: list.length,
    roster: list.map(({ id, player }) => [id, player?.planetId, player?.fleetId].join('.')).join('/'),
    state: danger ? 'danger' : lost ? 'lost' : warning ? 'danger' : motors.some(Boolean) ? 'work' : 'rest',
  }
}

const key = 'eclipse'
const remembered = read<unknown>(key, null)
type Log = { until: number; memory?: EclipseRecord; saved?: boolean; watching?: string }
let log: Log = { until: 0, memory: validRecord(remembered, Date.now()) ? remembered : undefined }
const listeners = new Set<() => void>()
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => {
    listeners.delete(f)
  }
}
export const useEclipseLog = () => useSyncExternalStore(subscribe, () => log)
function update(next: Log) {
  log = next
  for (const f of listeners) f()
}
const membership = (m: Mind) =>
  m.identities
    .map((i) => i.playerId)
    .sort()
    .join('/')
export function observeEclipse(m?: Mind) {
  const watching = m && m.own && !m.preview && m.identities.length >= 2 ? membership(m) : undefined
  update({ ...log, until: watching ? Date.now() + week : 0, watching })
}
export function forgetEclipse() {
  write(key, null)
  if (read<unknown>(key, null) !== null) return false
  update({ ...log, memory: undefined })
  return true
}

// The watch exists only while this tab is open. A new watch needs new
// evidence, even if the previous one was seconds from an alignment.
export function useEclipseCapture(m: Mind) {
  const { until } = useEclipseLog()
  const watch = useMemo(() => (until ? new EclipseWatch() : null), [until])
  useEffect(() => {
    function refresh(e: StorageEvent) {
      if (e.key !== null && e.key !== 'echo.' + key) return
      const value = read<unknown>(key, null)
      update({ ...log, memory: validRecord(value, Date.now()) ? value : undefined, saved: true })
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])
  useEffect(() => {
    if (!watch) return
    const sample = () => {
      const now = Date.now()
      if (log.until !== until) return
      if (now >= until || now < until - week || log.watching !== membership(m)) return observeEclipse()
      if (document.hidden) return watch.interrupt()
      const result = watch.take(glimpse(m, now))
      if (!result || !validRecord(result, now)) return
      write(key, result)
      const saved = read<EclipseRecord | null>(key, null)?.at === result.at
      update({ until: 0, memory: result, saved })
    }
    sample()
    const timer = window.setInterval(sample, 1500)
    document.addEventListener('visibilitychange', sample)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', sample)
    }
  }, [watch, until, m])
}
