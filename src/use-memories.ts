import { useCallback, useEffect, useRef, useState } from 'react'
import { allyPrefix, migrateAllies, remember, withAllies } from './affinity'
import { read } from './model'
import type { NetworkEvent } from './network'

export function useMemories(notify: (msg: string) => void) {
  const blocked = useRef(false)
  const [memories, setMemories] = useState<NetworkEvent[]>(() => {
    const initial = read<NetworkEvent[]>('memories', [])
    const list = Array.isArray(initial)
      ? initial.filter((e) => e && typeof e.id === 'string' && typeof e.time === 'string')
      : []
    try {
      return migrateAllies(list, localStorage)
    } catch {
      blocked.current = true
      return list
    }
  })
  const latest = useRef(memories)
  const protection = useCallback(() => {
    if (blocked.current) return undefined
    try {
      return withAllies(latest.current, localStorage)
    } catch {
      return undefined
    }
  }, [])
  const save = useCallback(
    (event: NetworkEvent) => {
      const entries = latest.current
      try {
        if (blocked.current) throw Error()
        latest.current = remember(entries, event, localStorage)
      } catch {
        // Continue listening and allow a recall. A lost promise must never give
        // another fleet permission to depart in this session.
        blocked.current = true
        latest.current = [
          event,
          ...entries.filter((e) => e.id !== event.id && e.label === 'World · Ally'),
          ...entries.filter((e) => e.id !== event.id && e.label !== 'World · Ally').slice(0, 299),
        ]
        notify('I cannot keep this memory on this device. Raids are paused here.')
      }
      setMemories(latest.current)
    },
    [notify],
  )
  useEffect(() => {
    if (blocked.current) notify('I cannot read my protections. Raids are paused here.')
    function sync(e: StorageEvent) {
      if (e.key && !e.key.startsWith(allyPrefix)) return
      if (!e.key) blocked.current = true
      const next = protection()
      if (next) setMemories((latest.current = next))
      else notify('I cannot read my protections. Raids are paused here.')
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [notify, protection])
  return { memories, save, protection }
}
