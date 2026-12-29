import { useEffect, useReducer } from 'react'
import { CHAIN } from './orders/protocol'
import { currentHome, readVow } from './last-ore'
import type { Mind } from './model'
import type { Rig } from './energy-path'
import {
  begin,
  closed,
  imprint,
  maxReadings,
  remember,
  restore,
  sameReading,
  towardAlpha,
  type Goal,
  type Reading,
} from './first-gram-model'

const changed = 'manifold-gram'
const unavailable = 'I can’t keep readings in this browser.'
const damaged = 'I can’t read my saved path. Clear it to start again.'
const stale = 'The saved path changed. Listen again.'
type Source = Pick<Mind, 'state' | 'identities' | 'own' | 'preview'>
type Session = { owner: string; raw: string | null | undefined; goal?: Goal; problem?: string }
const name = (owner: string) => 'echo.first-gram.1.' + CHAIN + '.' + owner
const root = (m: Source) => (m.own && !m.preview ? m.identities[0]?.playerId || '' : '')
let cached: Session | undefined
let failed = ''
function read(owner: string): Session {
  if (!owner) return { owner, raw: null }
  let raw: string | null
  try {
    raw = localStorage.getItem(name(owner))
  } catch {
    return { owner, raw: undefined, problem: unavailable }
  }
  if (cached && cached.owner === owner && raw === cached.raw) return cached
  let goal: Goal | undefined
  if (raw !== null)
    try {
      goal = restore(JSON.parse(raw), owner)
    } catch {}
  cached = { owner, raw, goal, problem: raw !== null && !goal ? damaged : undefined }
  return cached
}
function store(s: Session, g?: Goal) {
  if (!s.owner || s.raw === undefined) return unavailable
  try {
    const key = name(s.owner)
    // A late reading must never revive a released goal or redirect another tab.
    if (localStorage.getItem(key) !== s.raw) return stale
    const raw = g ? JSON.stringify(g) : null
    if (raw) localStorage.setItem(key, raw)
    else localStorage.removeItem(key)
    if (localStorage.getItem(key) !== raw) return stale
    cached = { owner: s.owner, raw, goal: g }
    failed = ''
  } catch {
    if (failed !== s.owner) {
      failed = s.owner
      window.dispatchEvent(new Event(changed))
    }
    return unavailable
  }
  window.dispatchEvent(new Event(changed))
  return ''
}
// Cooperating tabs share a short lock over the compare and write, never a
// duty lock. A delayed observer cannot restore a path another tab forgot.
async function save(s: Session, g?: Goal) {
  const commit = () => store(s, g)
  try {
    if (typeof navigator === 'undefined' || !navigator.locks?.request) return commit()
    return await navigator.locks.request(name(s.owner), commit)
  } catch {
    return unavailable
  }
}
export function sense(m: Source, id: string, now = Date.now()) {
  const p = m.state.bodies[id]
  if (!p || id !== p.id || !currentHome(m, p, now)) return
  const keep = readVow(p)
  if (keep === undefined) return
  return imprint(p, keep !== null, now, m.state.time)
}
export async function startGram(m: Source, s: Session, opening: Reading, kind: Rig) {
  if (!s.owner || s.owner !== root(m) || s.raw !== null) return stale
  const fresh = sense(m, opening.id)
  if (!fresh || !sameReading(opening, fresh)) return 'This hand changed. Take a fresh reading.'
  const g = begin(s.owner, kind, fresh)
  return g ? save(s, g) : unavailable
}
export async function releaseGram(m: Source, s: Session) {
  if (!s.owner || s.owner !== root(m) || s.raw === null) return stale
  return save(s)
}

export async function followAlpha(m: Source, s: Session, reading: Reading) {
  if (!s.owner || s.owner !== root(m) || !s.goal) return stale
  const fresh = sense(m, reading.id)
  if (!fresh || !sameReading(reading, fresh)) return stale
  const next = towardAlpha(s.goal, fresh)
  return next ? save(s, next) : stale
}

// Passive across rooms, including overnight. No polling, extra profile reads,
// workers, permissions or commands. Only the expressly chosen home is followed.
export function recordGram(m: Source) {
  const s = read(root(m))
  const g = s.goal
  if (!g || closed(g) || g.notes.length >= maxReadings) return
  const end = g.notes.at(-1)!
  const body = m.state.bodies[end.id]
  if (!body?.observedAt || body.observedAt <= end.at || body.planetId !== end.world) return
  const r = sense(m, end.id)
  if (!r) return
  const next = remember(g, r)
  if (next !== g) return save(s, next)
}
export function useFirstGram(m: Mind) {
  useEffect(() => {
    void recordGram(m)
  }, [m.state, m.identities, m.own, m.preview])
}

function onHold(m: Source, g: Goal, now: number) {
  const end = g.notes.at(-1)!
  if (!m.identities.some((i) => i.playerId === end.id)) return 'This hand has left my reach.'
  const body = m.state.bodies[end.id]
  if (body?.planetId && body.planetId !== end.world) return 'This hand has moved to a different world.'
  if (closed(g)) return ''
  if (g.notes.length >= maxReadings) return 'My memory is full. Release this path to begin again.'
  const current = sense(m, end.id, now)
  if (!current) return 'Waiting for both rigs, the store and the vault to answer.'
  if (current.seconds !== end.seconds) return 'The length of a turn changed. My old forecast no longer fits.'
  if (current.at < end.at || current.height < end.height) return 'My last saved reading is newer than this one.'
  if (!sameReading(current, end)) return 'Waiting for a matching reading.'
  return ''
}

export function observeGoal(m: Source) {
  const s = read(root(m)),
    g = s.goal
  const end = g?.notes.at(-1)
  const id = end?.id
  const now = Date.now()
  if (end && end.at > now)
    return {
      session: s,
      id: undefined,
      goal: undefined,
      pause: '',
      problem: 'My saved reading is ahead of this clock. I’ll wait for it to catch up.',
    }
  const problem = s.problem || (s.owner && failed === s.owner ? unavailable : '')
  const pause = g ? problem || onHold(m, g, now) : ''
  return { session: s, id, problem, pause, goal: g }
}
export function useGramMemory(m: Source) {
  const [, bump] = useReducer((n) => n + 1, 0)
  useEffect(() => {
    const update = () => bump()
    window.addEventListener(changed, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(changed, update)
      window.removeEventListener('storage', update)
    }
  }, [])
  return observeGoal(m)
}
export type GramMemory = ReturnType<typeof observeGoal>
