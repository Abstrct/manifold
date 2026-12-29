import { readVow, vowHeld, vowKey, memoryLost } from '../last-ore'
import type { Order } from './messages'
import { lcd, id, type Identity } from './protocol'

type Home = { id: string; planetId: string }

async function checkVein(home: Home) {
  const { Planet: world, gridAttributes } = await lcd<{
    Planet: { id: string; owner: string; status: string }
    gridAttributes: { ore: string | number }
  }>('/structs/planet/' + id(home.planetId, 2))
  const ore = gridAttributes?.ore
  if (
    world?.id !== home.planetId ||
    world.owner !== home.id ||
    world.status !== 'active' ||
    !(typeof ore === 'string' || typeof ore === 'number') ||
    !/^\d+$/.test(String(ore)) ||
    !Number.isSafeInteger(Number(ore))
  )
    throw Error('Uncertain vein.')
  if (Number(ore) <= 1) throw Error(vowHeld)
}

// Avoid doing a long extraction when it is already forbidden. This first
// reading is deliberately never used as authority to send.
export async function beforeMining(owner: Identity) {
  const home = { id: owner.playerId, planetId: owner.planetId }
  const vow = readVow(home)
  if (vow === undefined) throw Error(memoryLost)
  if (vow !== null) await checkVein(home)
}

async function extractor(home: Home, structId: string) {
  const { Struct: unit } = await lcd<{
    Struct: { id: string; owner: string; locationId: string; locationType: string; type: string }
  }>('/structs/struct/' + id(structId, 5))
  if (
    unit?.id !== structId ||
    unit.owner !== home.id ||
    typeof unit.type !== 'string' ||
    !/^[1-9]\d*$/.test(unit.type)
  )
    throw Error('Uncertain vein.')
  if (unit.type !== '14') return false
  if (unit.locationType !== 'planet' || unit.locationId !== home.planetId) throw Error('Uncertain vein.')
  return true
}

// A duty may have been queued, working or awaiting a response when the player
// decided. Only lock the synchronous transition into sendOnce (including its
// fetch), never a read, computation or the wait for the result. A new promise
// made during the lock request forces a check before dispatch. Other tabs
// using this client participate. Other clients and previous sends cannot.
export async function preserve<T>(owner: Identity, order: Order, signal: AbortSignal, send: () => Promise<T>) {
  if (order.kind !== 'mine' && order.kind !== 'activate') return send()
  const home = { id: owner.playerId, planetId: owner.planetId }
  let checked = false
  for (;;) {
    const sent = await navigator.locks.request(vowKey(home), { signal }, () => {
      signal.throwIfAborted()
      const vow = readVow(home)
      if (vow === undefined) throw Error(memoryLost)
      if (!checked && vow !== null) return null
      return { receipt: send() }
    })
    if (sent) return sent.receipt
    if (order.kind === 'mine' || (await extractor(home, order.structId))) await checkVein(home)
    checked = true
  }
}
