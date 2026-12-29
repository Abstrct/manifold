import type { Mind } from './model'
import type { Player } from './network'
import { CHAIN } from './orders/protocol'

type Home = Pick<Player, 'id' | 'planetId'>
type Vein = Home & Pick<Player, 'planetOre'>
export const vowHeld = 'I promised to leave the last ore. Revisit The last ore to release it.'
export const memoryLost = 'I can’t read my promises. Extraction must wait.'

// One key per world. Retiring a home never transfers a vow to its successor.
// Presence, even with a damaged timestamp, is an instruction to preserve it.
export const vowKey = (p: Home) => ['echo.last-ore', CHAIN, p.id, p.planetId].join('.')
export function readVow(p: Home) {
  try {
    return localStorage.getItem(vowKey(p))
  } catch {
    return undefined
  }
}

export function extractionHold(p: Vein) {
  if (Number.isSafeInteger(p.planetOre) && p.planetOre > 1) return ''
  const vow = readVow(p)
  if (vow === undefined) return memoryLost
  return vow !== null ? vowHeld : ''
}

type Source = Pick<Mind, 'state' | 'own' | 'identities' | 'preview'>
export function currentHome(m: Source, p: Home, now = Date.now()) {
  const { state } = m
  const body = state.bodies[p.id]
  const age = now - Date.parse(state.time)
  return (
    m.own &&
    !m.preview &&
    state.chainId === CHAIN &&
    m.identities.some((i) => i.playerId === p.id) &&
    /^1-[1-9]\d{0,19}$/.test(p.id) &&
    /^2-[1-9]\d{0,19}$/.test(p.planetId) &&
    body?.id === p.id &&
    body.planetId === p.planetId &&
    state.bodyStatus[p.id] === 'live' &&
    body.height >= state.height &&
    body.height <= state.height + 1 &&
    age >= -5000 &&
    age <= 20000 &&
    !!body.observedAt &&
    now >= body.observedAt &&
    now - body.observedAt < 105000 &&
    Number.isSafeInteger(body.planetOre) &&
    body.planetOre >= 0
  )
}

// The same short lock encloses the last check and the start of a send in
// orders/preservation. Re-read the captured identity, world and intended
// operation after acquiring it. Never turn a stale "keep" click into "release".
export async function changeVow(get: () => Source | undefined, p: Home, expected: string | null) {
  const key = vowKey(p)
  try {
    return await navigator.locks.request(key, () => {
      const m = get()
      if (!m || !currentHome(m, p) || (expected === null && !m.state.bodies[p.id].planetOre))
        return 'I need a fresh reading of my home.'
      if (readVow(p) !== expected) return 'My promise has changed. Listen again.'
      if (expected === null) localStorage.setItem(key, String(Date.now()))
      else localStorage.removeItem(key)
      if (expected === null ? readVow(p) == null : readVow(p) !== null) return memoryLost
      return ''
    })
  } catch {
    return 'This browser can’t remember the change.'
  }
}
