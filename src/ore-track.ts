import { useEffect, useRef } from 'react'
import { read, write, type Mind } from './model'
import { locations } from './perception'
import { restoreCells, rememberOre, sampleOre, type Cell } from './ore-memory'

const key = (network: string, id: string) => 'ore.1.' + network + '.' + id
// Share the latest traces with the shell. The animation and clock never poll storage.
const traces = new Map<string, Cell[]>()
export function oreTrace(network: string, id: string) {
  const name = key(network, id)
  let value = traces.get(name)
  if (!value) {
    value = restoreCells(read(name, []), id)
    traces.set(name, value)
  }
  return value
}
export function useOreMemory(m: Mind) {
  const seen = useRef(new Map<string, number>())
  useEffect(() => {
    const invalidate = (event: StorageEvent) => {
      if (!event.key) traces.clear()
      else if (event.key.startsWith('echo.ore.1.')) traces.delete(event.key.slice(5))
    }
    window.addEventListener('storage', invalidate)
    return () => window.removeEventListener('storage', invalidate)
  }, [])
  useEffect(() => {
    const network = m.state.chainId
    if (!network) return
    const now = Date.now()
    for (const b of locations(m)) {
      const name = key(network, b.id)
      if (!b.live || !b.player?.observedAt || b.player.observedAt === seen.current.get(name)) continue
      const p = sampleOre(b.player, b.live, now, m.state.time)
      if (!p) continue
      seen.current.set(name, p.at)
      const old = oreTrace(network, b.id)
      const saved = rememberOre(old, p)
      if (saved !== old) {
        traces.set(name, saved)
        write(name, saved)
      }
    }
  }, [m.state, m.identities, m.preview])
}
