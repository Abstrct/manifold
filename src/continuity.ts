import { useEffect, useReducer, useRef, useState } from 'react'
import { read, write, type Mind } from './model'
import { locations } from './perception'
import { followUnresolved, guildRead } from './orders'
import {
  blank,
  changes,
  footprint,
  fromEvent,
  imprint,
  recoverEvents,
  restoreTraces,
  sortTraces,
  trace,
  type Footprint,
  type Story,
  type Trace,
} from './history'
import type { Pledge } from './collective'
import { usePlaces, forgetPlace } from './migration-places'

type Input = Pick<
  Mind,
  | 'identities'
  | 'bodies'
  | 'state'
  | 'preview'
  | 'assembly'
  | 'campaign'
  | 'duties'
  | 'tasks'
  | 'memories'
  | 'notify'
>
type Wake = { world: string; at: number; text: string }
const key = 'continuity.v1'
function load() {
  const v = read<Story>(key, blank())
  return v && Array.isArray(v.events) && v.last && Array.isArray(v.preserved) ? v : blank()
}

export function useContinuity(m: Input, pledges: Pledge[]) {
  const places = usePlaces(m)
  const book = useRef<Story | null>(null)
  const ledger = (book.current ??= load())
  const [returns, report] = useState<Wake[]>([])
  const [status, mark] = useState<Record<string, string>>({})
  const [revision, redraw] = useReducer((n) => n + 1, 0)
  const [, tick] = useReducer((n) => n + 1, 0)
  const latest = useRef(m)
  latest.current = m
  const session = useRef(new Set<string>())
  const missing = useRef(new Set<string>())
  const [awakening, wake] = useReducer((n) => n + 1, 0)
  const pending = useRef(new Set<string>())
  const requests = useRef(new Map<string, { id: string; since: number; seed: Footprint; epoch: number }>())
  const inFlight = useRef(0)
  const epoch = useRef(0)
  const scope = m.identities.length ? 'self' : m.preview ? 'shared' : 'observer'
  const actors = m.identities.map((p) => p.playerId).join(',')
  const current = locations(m)
  const sources = current.map((p) => p.id).join(',')
  const active = scope === 'self'
  const previousWrite = useRef(0)
  function flush(force = true) {
    if (!force && Date.now() - previousWrite.current < 10000) return
    previousWrite.current = Date.now()
    write(key, ledger)
  }
  function add(events: Trace[]) {
    if (!events.length) return
    const known = new Set(ledger.events.map((e) => e.playerId + '|' + e.id))
    if (!events.some((e) => !known.has(e.playerId + '|' + e.id))) return
    ledger.events = sortTraces([...ledger.events, ...events])
    flush()
    redraw()
  }
  function taskFor(id: string) {
    const a = latest.current
    return a.tasks[id]?.name || a.assembly.frames.find((f) => f.owner.id === id)?.name || ''
  }
  function postureFor(id: string) {
    const a = latest.current
    return [a.campaign.fleets[id]?.enabled ? 'Patrol' : '', a.duties.plans[id]?.enabled ? 'Production duty' : '']
      .filter(Boolean)
      .join(' + ')
  }
  function drain() {
    while (inFlight.current < 2 && requests.current.size) {
      const item = requests.current.values().next().value!
      const { id, seed, since, epoch: stamp } = item
      requests.current.delete(id)
      const stale = () => stamp !== epoch.current || !latest.current.identities.some((i) => i.playerId === id)
      if (stale()) continue
      inFlight.current++
      const hint = (text: string) => {
        if (!stale()) mark((prev) => ({ ...prev, [id]: text }))
      }
      hint('Retracing signals…')
      void (async () => {
        if (!taskFor(id)) {
          const receipt = await followUnresolved(id).catch(() => ({ status: 'pending' as const }))
          if (stale()) return
          if (receipt) {
            const settled = receipt.status === 'confirmed'
            const unknown = ['pending', 'unknown'].includes(receipt.status)
            const at = { ...seed, height: ('height' in receipt && receipt.height) || seed.height }
            const intent =
              'kind' in receipt && receipt.kind
                ? receipt.kind.replace(/([A-Z])/g, ' $1').toLowerCase()
                : 'earlier order'
            if (receipt.status === 'pending') pending.current.add(id)
            else pending.current.delete(id)
            add([
              trace(
                at,
                unknown ? 'Outcome unknown' : settled ? 'Order reached its destination' : 'Order interrupted',
                intent +
                  (unknown
                    ? ' · No result verified. Check this body before repeating.'
                    : settled
                      ? ' · Complete'
                      : ' · Declined'),
                unknown ? 'lost' : settled ? 'done' : 'damage',
                'action',
              ),
            ])
          }
        }
        const page = await recoverEvents(seed, since, guildRead, stale)
        if (stale()) return
        add(page.events)
        hint(
          (pending.current.has(id) ? 'Awaiting an outcome · ' : '') +
            page.events.length +
            ' guild observations' +
            (page.partial ? ' · partial history' : ''),
        )
      })()
        .catch(() => hint('Guild history out of reach · gap retained'))
        .finally(() => {
          inFlight.current--
          drain()
        })
    }
  }
  function sync(id?: string, fromLatest = false) {
    for (const i of latest.current.identities) {
      if (id && i.playerId !== id) continue
      const seed = ledger.last[i.playerId]
      if (seed)
        requests.current.set(i.playerId, {
          id: i.playerId,
          seed,
          since: fromLatest ? seed.height : 0,
          epoch: epoch.current,
        })
    }
    drain()
  }
  useEffect(() => {
    const first = () => {
      flush()
      session.current.clear()
      wake()
    }
    let slept = false
    const visibility = () => {
      if (document.hidden) {
        slept = true
        flush()
      } else if (slept) {
        slept = false
        first()
      }
    }
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) first()
    }
    const store = () => flush()
    window.addEventListener('pagehide', store)
    window.addEventListener('pageshow', restore)
    document.addEventListener('visibilitychange', visibility)
    const timer = window.setInterval(() => tick(), 15000)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('pagehide', store)
      window.removeEventListener('pageshow', restore)
      document.removeEventListener('visibilitychange', visibility)
      epoch.current++
    }
  }, [])
  useEffect(() => {
    epoch.current++
    requests.current.clear()
    session.current.clear()
    pending.current.clear()
    missing.current.clear()
    mark({})
    report([])
  }, [scope])
  const signalState = current
    .map((c) =>
      [
        c.id,
        c.live,
        c.player?.height,
        c.player?.load,
        c.player?.capacity,
        c.player?.visitor,
        c.player?.fleetLocation,
        c.player?.charge,
        c.player?.mine.online,
        c.player?.refine.online,
        c.player?.planetId,
        c.player?.ore,
        c.player?.structs.length,
        taskFor(c.id),
        postureFor(c.id),
      ].join(','),
    )
    .join('|')
  useEffect(() => {
    if (document.hidden) return
    const updates: Trace[] = []
    let force = false
    for (const { id, slot, player, live } of current) {
      const before = ledger.last[id]
      if (!player || !live) {
        if (before && session.current.has(id) && !missing.current.has(id)) {
          missing.current.add(id)
          updates.push(
            trace(
              { ...before, at: Date.now() },
              'Signal gap',
              'I lost contact. The last reading stays in memory.',
              'lost',
              'gap',
            ),
          )
        }
        continue
      }
      if (before && before.height > player.height) continue
      const p = footprint(player, slot, taskFor(id), postureFor(id))
      const first = !session.current.has(id)
      const restored = missing.current.delete(id)
      const diff = changes(before, p)
      if (first || restored) {
        session.current.add(id)
        force = true
        if (before && (restored || p.at - before.at > 30000 || before.task || before.posture)) {
          const minutes = Math.max(0, Math.floor((p.at - before.at) / 60000))
          const lapse =
            before.height < p.height ? 'Cycles ' + before.height + '–' + p.height : 'No new cycle confirmed'
          const line = [
            lapse,
            minutes ? minutes + ' min' : 'Brief absence',
            before.task && !p.task ? 'Previous work requires a result check.' : '',
            before.posture && !p.posture ? 'Standing orders stopped.' : '',
            p.visitor
              ? 'Visitor in orbit.'
              : p.free < 0
                ? 'Power overloaded.'
                : diff.length
                  ? diff.map((e) => e.label).join(' · ')
                  : 'No measured change.',
          ]
            .filter(Boolean)
            .join(' · ')
          report((old) => [{ world: p.world, at: p.at, text: line }, ...old].slice(0, 48))
          updates.push(trace(p, 'Return · observation gap', line, 'recovery', 'gap'))
        }
        if (active) requests.current.set(id, { id, seed: p, since: before?.height || 0, epoch: epoch.current })
      }
      ledger.last[id] = p
      for (const event of diff) {
        if (event.label === 'Last imprint') ledger.preserved = sortTraces([event, ...ledger.preserved], 300)
        updates.push(event)
      }
      for (const e of m.state.events) {
        if (e.id.startsWith('scan.') || e.height > p.height) continue
        if (e.playerId === id || (e.planetId && (e.planetId === p.planet || e.planetId === p.fleet)))
          updates.push(fromEvent(e, p, 'sensed'))
      }
    }
    for (const item of pledges) {
      const p = ledger.last[item.playerId]
      if (!p || item.rehearsal || !active || !current.some((b) => b.id === p.id)) continue
      const ended = item.endedAt || (item.expiresAt <= Date.now() && item.expiresAt)
      const note = trace(
        { ...p, at: ended || item.createdAt },
        ended ? 'Commitment ended' : 'Pledge made',
        item.role + ' · ' + item.watts + ' W reserved locally',
        'steady',
        'action',
      )
      note.id = 'pledge.' + item.id + (ended ? '.end' : '')
      updates.push(note)
    }
    add(updates)
    flush(force)
    if (force) redraw()
    drain()
  }, [signalState, actors, scope, awakening, m.state.events, pledges])
  function keep(item: Trace) {
    ledger.preserved = sortTraces([{ ...item, via: 'personal' }, ...ledger.preserved], 300)
    flush()
    redraw()
  }
  function preserve(id: string, text = '') {
    const p = ledger.last[id]
    if (!p) return
    keep(
      trace(
        { ...p, at: Date.now() },
        text ? 'Private thought' : 'World imprint',
        text || imprint(p),
        p.rigs ? 'ready' : 'steady',
        'personal',
      ),
    )
  }
  function remove(item?: Trace) {
    ledger.preserved = item
      ? ledger.preserved.filter((e) => e.id !== item.id || e.playerId !== item.playerId)
      : []
    flush()
    redraw()
  }
  function erase() {
    forgetPlace()
    epoch.current++
    requests.current.clear()
    ledger.events = []
    ledger.preserved = []
    ledger.last = {}
    mark({})
    report([])
    flush()
    redraw()
  }
  function restore(text: string) {
    const notes = restoreTraces(text)
    ledger.preserved = sortTraces([...ledger.preserved, ...notes], 300)
    flush()
    redraw()
  }
  const held = m.memories
    .filter((e) => ledger.last[e.playerId])
    .map((e) => fromEvent(e, ledger.last[e.playerId], e.id.startsWith('own-') ? 'action' : 'personal'))
  const records = sortTraces([...ledger.events, ...held], 1000)
  const scopeIds = new Set(sources.split(','))
  return {
    ledger,
    places,
    revision,
    records: records.filter((e) => scopeIds.has(e.playerId)),
    returns,
    status,
    keep,
    remove,
    erase,
    preserve,
    restore,
    sync,
    dismiss: () => report([]),
  }
}
