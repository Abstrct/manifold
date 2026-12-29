import { useEffect, useMemo, useState } from 'react'
import type { Being } from './being'
import { CHAIN } from './orders/protocol'
import { decodeOath, remembered, weigh, type Oath, type Value } from './purpose-nights'

const key = (owner: string) => 'echo.purpose.promise.1.' + CHAIN + '.' + owner
const blocked = 'This browser could not keep my promise.'
const damaged = 'I can’t read this promise. Check the clock or release it.'
type Saved = { raw?: string | null; oath?: Oath; issue?: string }
function load(owner: string): Saved {
  if (!owner) return { raw: null }
  let raw: string | null
  try {
    raw = localStorage.getItem(key(owner))
  } catch {
    return { issue: blocked }
  }
  if (raw === null) return { raw }
  try {
    const oath = decodeOath(JSON.parse(raw), owner, Date.now())
    if (oath) return { raw, oath }
  } catch {}
  return { raw, issue: damaged }
}

// PromiseRoom is keyed to the primary hand. Keep no duplicate night
// summaries, identities of other hands, settings or authority here.
export function useOath(being: Being, returnOnly = false) {
  const { m, linked, nights, now } = being
  const ids = linked && !m.preview ? m.identities.map((i) => i.playerId) : []
  const owner = ids[0] || ''
  const [saved, restore] = useState(() => load(owner))
  const roster = ids.join('/')
  const [notice, report] = useState('')
  const [busy, wait] = useState(false)
  useEffect(() => {
    if (!owner) return
    function newer(e: StorageEvent) {
      if (e.key !== null && e.key !== key(owner)) return
      restore(load(owner))
      report('My promise changed elsewhere.')
    }
    window.addEventListener('storage', newer)
    return () => window.removeEventListener('storage', newer)
  }, [owner])
  const issue = saved.oath && saved.oath.since > Date.now() ? damaged : saved.issue
  const oath = !issue ? saved.oath : undefined
  // Exclude a watch already under way when the promise is made.
  const read = !!owner && (!returnOnly || !!oath)
  const past = useMemo(() => (read ? remembered(nights, ids, 0, now) : []), [read, roster, nights, now])
  const results = useMemo(
    () => (oath ? past.filter((n) => n.started > oath.since).map((n) => weigh(n, oath.value)) : []),
    [past, oath],
  )
  async function choose(value?: Value) {
    if (!owner || busy || saved.raw === undefined || (issue && value)) return false
    const name = key(owner)
    wait(true)
    try {
      const change = () => {
        if (localStorage.getItem(name) !== saved.raw) {
          restore(load(owner))
          report('This promise changed elsewhere. Choose again.')
          return false
        }
        if (value) {
          const since = Date.now()
          const oath = decodeOath({ v: 1, owner, value, since }, owner, since)
          if (!oath) return false
          localStorage.setItem(name, JSON.stringify(oath))
        } else localStorage.removeItem(name)
        const latest = load(owner)
        restore(latest)
        if (latest.issue || latest.oath?.value !== value) {
          report(blocked)
          return false
        }
        report(
          value ? 'I will listen from now on. My work stays as it was.' : 'Promise released. My Dreams remain.',
        )
        return true
      }
      return navigator.locks?.request ? await navigator.locks.request(name, change) : change()
    } catch {
      report(blocked)
      return false
    } finally {
      wait(false)
    }
  }
  return { owner, oath, past, results, notice, issue, choose, busy, canRelease: saved.raw != null }
}
export type Ledger = ReturnType<typeof useOath>
