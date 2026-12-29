import { useEffect, useState } from 'react'
import { CHAIN } from './orders/protocol'
import { decodeStars, type Star } from './vast-stars'

const key = (owner: string) => 'echo.constellation.1.' + CHAIN + '.' + owner
const blocked = 'I can’t keep this constellation in this browser.'
const changed = 'This constellation changed elsewhere. Choose again.'
const none: Star[] = []
function current(owner: string) {
  if (!owner) return { owner, stars: none, raw: null, issue: '' }
  let raw: string | null
  try {
    raw = localStorage.getItem(key(owner))
  } catch {
    return { owner, stars: none, raw: undefined, issue: blocked }
  }
  if (raw === null) return { owner, stars: none, raw, issue: '' }
  let stars: Star[] | undefined
  try {
    stars = decodeStars(JSON.parse(raw), owner, Date.now())
  } catch {}
  return {
    owner,
    stars: stars ?? none,
    raw,
    issue: stars ? '' : 'I can’t read these places. Check this clock or clear the memory.',
  }
}
export function useConstellation(owner: string) {
  const [saved, restore] = useState(() => current(owner))
  const active = owner === saved.owner ? saved : current(owner)
  useEffect(() => {
    restore(current(owner))
    if (!owner) return
    const sync = (e: StorageEvent) => {
      if (!e.key || e.key === key(owner)) restore(current(owner))
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [owner])
  async function save(stars: Star[]) {
    if (!owner || active.raw === undefined || (active.issue && stars.length)) return blocked
    const name = key(owner)
    const packet = { v: 1, owner, stars }
    if (!decodeStars(packet, owner, Date.now())) return 'I couldn’t remember this selection.'
    const write = () => {
      if (localStorage.getItem(name) !== active.raw) {
        restore(current(owner))
        return changed
      }
      if (stars.length) localStorage.setItem(name, JSON.stringify(packet))
      else localStorage.removeItem(name)
      const next = current(owner)
      restore(next)
      return next.issue
    }
    try {
      return navigator.locks?.request ? await navigator.locks.request(name, write) : write()
    } catch {
      return blocked
    }
  }
  return { stars: active.stars, issue: active.issue, canClear: !!owner && active.raw != null, save }
}
export type Memory = ReturnType<typeof useConstellation>
