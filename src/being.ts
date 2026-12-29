import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { read, useMind, write } from './model'
import { dutyFor, reserveFor, usePledges } from './collective'
import { dreamRoots, dreamScope, isNightKey, readNights } from './dream-archive'
import type { InsideSense } from './inside'
import { locations } from './perception'
import { rememberDays } from './lived'
import {
  embody,
  feel,
  hunger,
  openingBounds,
  rememberWill,
  restoreWill,
  tendencies,
  type Bounds,
  type Constitution,
} from './will'

type Attention = { sense: InsideSense; id?: string; name?: string; hollow?: boolean }

// Only desires and memories persist. Boundaries return to rest on every
// visit, and a watch binds to its own copy at the moment it begins.
export function useBeing() {
  const m = useMind()
  const owner = dreamScope(m)
  const linked = !!m.identities.length && !m.preview
  const roots = dreamRoots(m)
  const rosterKey = roots.join('/')
  const key = 'will.v1.' + owner
  const [self, setSelf] = useState(() => restoreWill(read(key, null)))
  const current = useRef(self)
  const [bounds, limit] = useState<Bounds>(openingBounds)
  const [newcomer, attend] = useState('')
  const [library, changeLibrary] = useState(() => ({ rosterKey, nights: readNights(m) }))
  // A partial reconnect can remove a hand without changing the root.
  // Never expose another roster's memories while its storage catches up.
  const nights = library.rosterKey === rosterKey ? library.nights : []
  const [now, tick] = useState(Date.now)
  const pledges = usePledges()
  useEffect(() => {
    const refresh = () => changeLibrary({ rosterKey, nights: readNights(m) })
    if (library.rosterKey !== rosterKey) refresh()
    const timer = window.setInterval(() => tick(Date.now()), 2000)
    function sync(event: StorageEvent) {
      if (event.key === 'echo.' + key || event.key == null) {
        setSelf((current.current = restoreWill(read(key, null))))
      }
      if (event.key == null || roots.some((id) => isNightKey(id, event.key))) refresh()
    }
    window.addEventListener('storage', sync)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('storage', sync)
    }
  }, [key, rosterKey])
  const ids = new Set(m.identities.map((who) => who.playerId))
  const hands = locations(m)
    .filter((a) => (linked ? ids.has(a.id) : m.preview || a.id === m.state.player.id))
    .map((a) => {
      const p = a.player
      const live = a.live && p?.observedAt && p.observedAt <= now + 5000 && now - p.observedAt <= 105000
      const task = m.tasks[a.id]?.name || (m.campaign.fleets[a.id]?.enabled ? 'Patrolling' : undefined)
      return feel(
        a.id,
        a.slot,
        live ? p : undefined,
        task,
        linked ? reserveFor(pledges, a.id, now) : 0,
        linked && !!dutyFor(pledges, a.id, now),
      )
    })
  // Local to this root. Only the sensory rooms read attention. It never
  // changes a working roster, selects a commander or carries a gesture.
  const [attention, setAttention] = useState<Attention>({ sense: 'whole' })
  const look = (sense: InsideSense) => setAttention((a) => ({ ...a, sense }))
  function fix(id?: string, hollow = false) {
    const name = hands.find((h) => h.id === id)?.name
    setAttention(({ sense }) => ({ sense, id, name, hollow }))
  }
  const vital = hunger(hands)
  const handKey = hands.map((h) => h.id).join('/')
  const history = useMemo(
    () =>
      rememberDays(
        tendencies(
          hands.map((h) => h.id),
          linked ? nights : [],
          linked ? m.campaign.records : [],
        ),
        linked ? m.daylight.marks : [],
      ),
    [handKey, nights, linked, m.campaign.records, m.daylight.marks],
  )
  const adjust = useCallback(
    (delta: Partial<Constitution> | ((old: Constitution) => Partial<Constitution>)) => {
      const prev = current.current
      const next = rememberWill(
        prev,
        { ...prev, ...(typeof delta === 'function' ? delta(prev) : delta) },
        hands.length,
      )
      current.current = next
      setSelf(next)
      if (owner) write(key, next)
    },
    [key, hands.length],
  )
  const lookup = new Map(hands.map((h) => [h.id, h]))
  const roster = linked ? m.identities.map((i) => lookup.get(i.playerId)!).filter(Boolean) : hands
  const choice = embody(self, roster, history, bounds, m.conductor.deferred)
  return {
    m,
    linked,
    self,
    adjust,
    hands,
    vital,
    bounds,
    limit,
    nights,
    history,
    choice,
    now,
    newcomer,
    attend,
    attention,
    look,
    fix,
  }
}

export type Being = ReturnType<typeof useBeing>
