import { useEffect, useRef, useState } from 'react'
import type { Being } from './being'
import { team, type Row } from './predation-field'

export type Watch = {
  tag: string
  small: boolean
  start: number
  until: number
  next: number
  rounds: number
  repeat: boolean
  seats: { id: string; world: string; fleet: string; guild: string }[]
}
type Campaign = Pick<Being['m']['campaign'], 'fleets' | 'scoutTagged' | 'stopTagged'>
export function plan(rows: Row[], id: string, small: boolean, repeat: boolean, at: number) {
  const seats = team(rows, id).map((r) => ({
    id: r.id,
    world: r.body!.planetId,
    fleet: r.body!.fleetId,
    guild: r.body!.guildId,
  }))
  if (!seats.length) return
  return {
    tag: 'sense.' + crypto.randomUUID(),
    small,
    start: at,
    until: at + (repeat ? 300000 : 90000),
    next: at,
    rounds: 0,
    repeat,
    seats,
  }
}
export function cancel(w: Watch, c: Campaign) {
  for (const seat of w.seats) c.stopTagged(seat.id, w.tag)
}

// A full home reading ordinarily renews at the same ninety-second boundary
// that retires a sighting. Refresh only the watched hands, once per reading,
// with enough margin for the shared queue. No authority survives a stale read.
export function renew(
  w: Watch,
  rows: Row[],
  at: number,
  seen: Map<string, number>,
  refresh: (id: string) => void,
) {
  if (!w.repeat || at < w.start || at >= w.until) return
  for (const s of w.seats) {
    const r = rows.find((v) => v.id === s.id)
    const p = r?.body
    if (
      !p?.observedAt ||
      r?.source !== 'mine' ||
      p.fleetId !== s.fleet ||
      p.planetId !== s.world ||
      p.guildId !== s.guild
    )
      continue
    if (at - p.observedAt < 62000 || at - p.observedAt >= 90000 || seen.get(s.id) === p.observedAt) continue
    seen.set(s.id, p.observedAt)
    refresh(s.id)
  }
}
export function observe(w: Watch, c: Campaign, rows: Row[], at: number): Watch | undefined {
  if (at < w.start || at >= w.until) return
  const batch: Row[] = []
  let pending = false
  for (const seat of w.seats) {
    const row = rows.find((v) => v.id === seat.id)
    const f = c.fleets[seat.id]
    if (
      !row?.body ||
      row.source !== 'mine' ||
      row.body.planetId !== seat.world ||
      row.body.fleetId !== seat.fleet ||
      row.body.guildId !== seat.guild ||
      f?.enabled
    )
      return
    if (f?.phase === 'scouting' && f.tag === w.tag) pending = true
    else if (!row.sample) return
    else batch.push(row)
  }
  if (pending) return w
  if (w.rounds && !w.repeat) return
  if (at < w.next || w.rounds >= 4) return w
  // One request per hand joins the existing campaign cache for this guild.
  // Never catch up missed rounds after sleep or retry failed reads directly.
  for (const row of batch) c.scoutTagged(row.id, w.small, w.tag)
  return { ...w, next: at + 75000, rounds: w.rounds + 1 }
}
export function useSurvey(rows: Row[], b: Being) {
  const [run, set] = useState<Watch>()
  const [ending, explain] = useState('')
  const renewed = useRef(new Map<string, number>())
  const ref = useRef<Watch | undefined>(undefined)
  const scope = useRef({ rows, c: b.m.campaign, refresh: b.m.refresh })
  scope.current = { rows, c: b.m.campaign, refresh: b.m.refresh }
  function end() {
    const held = ref.current
    ref.current = undefined
    if (held) cancel(held, scope.current.c)
  }
  function stop() {
    end()
    set(undefined)
  }
  function check() {
    const active = ref.current
    if (!active) return
    if (document.hidden) return stop()
    const { c, rows, refresh } = scope.current
    const now = Date.now()
    const next = observe(active, c, rows, now)
    if (!next) {
      if (active.repeat)
        explain(
          (now >= active.until ? 'My watch ended.' : 'A hand changed or went out of reach. I stopped.') +
            ' ' +
            active.rounds +
            (active.rounds === 1 ? ' sweep requested.' : ' sweeps requested.'),
        )
      return stop()
    }
    renew(active, rows, now, renewed.current, refresh)
    ref.current = next
    set(next)
  }
  function start(id: string, small: boolean, repeat: boolean) {
    if (!b.linked || !b.m.own || b.m.preview || ref.current || document.hidden) return
    ref.current = plan(scope.current.rows, id, small, repeat, Date.now())
    explain('')
    check()
  }
  useEffect(() => {
    const tick = window.setInterval(check, 1000)
    const visibility = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('manifold-rest', stop)
    return () => {
      window.clearInterval(tick)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('manifold-rest', stop)
      end()
    }
  }, [])
  return { run, start, stop, ending }
}
