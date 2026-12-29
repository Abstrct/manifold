import { useEffect, useRef, useState } from 'react'
import { read, type Mind } from './model'
import { CHAIN } from './orders/protocol'
import type { Player } from './network'
import { confirmedLoss, mergeLife, observe, readLife, signature, type Mark } from './lived'

type Log = { key: string; marks: Mark[]; full: boolean }
const empty: Mark[] = []
const load = (key: string) => readLife(read(key, []))

export function useDaylight(
  m: Pick<Mind, 'identities' | 'state' | 'preview'>,
  traces: Mind['chronicle']['records'],
) {
  const owner = m.identities[0]?.playerId
  const key = !m.preview && owner ? 'daylight.v1.' + owner : ''
  const latest = useRef(new Map<string, Player>())
  const absent = useRef(new Map<string, Player>())
  const known = useRef(new Set<string>())
  const [book, update] = useState<Log>({ key: '', marks: empty, full: false })
  const live = useRef(book)
  function show(log: Log) {
    live.current = log
    update(log)
    known.current = new Set(log.marks.map(signature))
  }
  function store(entries: Mark[]) {
    let full = false
    try {
      localStorage.setItem('echo.' + key, JSON.stringify(entries))
    } catch {
      full = true
    }
    show({ key, marks: entries, full })
  }
  useEffect(() => {
    latest.current.clear()
    absent.current.clear()
    show({ key, marks: key ? load(key) : [], full: false })
    if (!key) return
    function changed(e: StorageEvent) {
      if (!e.key || e.key === 'echo.' + key) show({ key, marks: load(key), full: false })
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [key])
  useEffect(() => {
    if (!key || m.state.chainId !== CHAIN || live.current.key !== key) return
    const additions: Mark[] = []
    const now = Date.now()
    for (const { playerId: id } of m.identities) {
      const p = m.state.bodies[id]
      if (!p || p.id !== id || m.state.bodyStatus[id] !== 'live' || !p.observedAt) {
        latest.current.delete(id)
        continue
      }
      const last = latest.current.get(id)
      if (last && p.observedAt <= last.observedAt!) continue
      if (last?.structs.some((u) => !p.structs.some((s) => s.id === u.id))) absent.current.set(id, last)
      latest.current.set(id, p)
      for (const mark of observe(p, last, now)) {
        if (!known.current.has(signature(mark))) additions.push(mark)
      }
    }
    const owners = new Set(m.identities.map((i) => i.playerId))
    for (const e of traces) {
      if (e.label !== 'Struct lost' || !owners.has(e.playerId)) continue
      const mark =
        confirmedLoss(e, now, live.current.marks, latest.current.get(e.playerId)) ||
        confirmedLoss(e, now, live.current.marks, absent.current.get(e.playerId))
      if (mark && !known.current.has(signature(mark))) additions.push(mark)
    }
    if (additions.length) {
      const stored = live.current.full ? live.current.marks : load(key)
      store(mergeLife(stored, additions))
    }
  }, [key, m.state.bodies, m.state.bodyStatus, m.identities, m.state.chainId, traces])
  function forget() {
    if (!key || live.current.key !== key) return
    const baseline = known.current
    try {
      localStorage.removeItem('echo.' + key)
    } catch {
      return false
    }
    show({ key, marks: empty, full: false })
    known.current = baseline
    return true
  }
  return { marks: book.key === key ? book.marks : empty, full: book.full, forget }
}
