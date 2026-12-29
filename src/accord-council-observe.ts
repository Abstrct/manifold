// A single, cancelable look at the public conditions surrounding signed
// holds. Each request names one public object. The vote stays on device.
import { CHAIN, uint } from './orders/protocol'
import { guildId, playerId, publicGet, spare } from './accord-sensor'
import { enough, type Cause } from './accord-council-mark'
import { sampleLimit, type Moment, type Place, type Plan, type Sign } from './accord-council-breath'

type Grid = Record<string, unknown>
type Body = {
  Player: { id: string; guildId: string; name: string; fleetId: string; planetId: string; substationId: string }
  gridAttributes: Grid
}
type Entry = { sign: Sign; name?: string }
type Clock = { height: number; stamp: number }
export type Scan = Clock & Moment & { names: string[] }
type Get = <T>(path: string) => Promise<T>
const placeId = (s: string, k: number) =>
  typeof s === 'string' && s.startsWith(k + '-') && /^\d-[1-9]\d{0,18}$/.test(s)

async function condition(p: Body, cause: Cause, get: Get): Promise<Sign> {
  const { id, fleetId, planetId, substationId } = p.Player
  if (cause === 'home') {
    if (!placeId(planetId, 2) || !placeId(fleetId, 9)) return '?'
    const { Planet: world } = await get<{ Planet: { id: string; owner: string } }>('/structs/planet/' + planetId)
    if (world?.id !== planetId || world.owner !== id) return '?'
    const { Fleet: f } = await get<{ Fleet: { id: string; owner: string; status: string; locationId: string } }>(
      '/structs/fleet/' + fleetId,
    )
    if (f?.id !== fleetId || f.owner !== id || !placeId(f.locationId, 2)) return '?'
    if (f.status === 'onStation' && f.locationId === planetId) return '+'
    if (f.status === 'away' && f.locationId !== planetId) return '-'
    return '?'
  }
  // Only the public power margin can be observed, never the other
  // player's protected balance, standing duties or local reserve.
  let share: unknown = 0
  if (substationId !== '') {
    if (!placeId(substationId, 4)) return '?'
    const s = await get<{ Substation: { id: string }; gridAttributes: Grid }>(
      '/structs/substation/' + substationId,
    )
    if (s?.Substation?.id !== substationId) return '?'
    share = s.gridAttributes?.connectionCapacity
  }
  const watts = spare(p.gridAttributes, share)
  return watts === null ? '?' : watts >= 100 ? '+' : '-'
}

export function publicName(name: unknown) {
  if (typeof name !== 'string' || name.length > 120) return ''
  const readable = name.replace(/[\p{Cc}\p{Cf}]/gu, '').trim()
  return playerId(readable) ? '' : Array.from(readable).slice(0, 32).join('')
}

async function voice(v: Place, cause: Cause, get: Get): Promise<Entry> {
  if (!playerId(v.id) || !guildId(v.guild) || !/^[a-zA-Z0-9]{12,100}$/.test(v.address)) return { sign: '?' }
  // Reconfirm public control without a signing key. Reuse the one
  // player read for guild membership and the selected public condition.
  const owner = await get<{ address: string; playerId: string; permissions: string }>(
    '/structs/address/' + encodeURIComponent(v.address),
  )
  if (owner?.address !== v.address || owner.playerId !== v.id || !(uint(owner.permissions) & 1n))
    return { sign: '?' }
  const p = await get<Body>('/structs/player/' + v.id)
  if (p?.Player?.id !== v.id || p.Player.guildId !== v.guild) return { sign: '?' }
  return { sign: await condition(p, cause, get), name: publicName(p.Player.name) }
}

async function clock(get: Get, previous?: Clock) {
  const h = await get<{ block: { header: { chain_id: string; height: string; time: string } } }>(
    '/cosmos/base/tendermint/v1beta1/blocks/latest',
  )
  const header = h?.block?.header,
    height = Number(uint(header?.height))
  const stamp = typeof header?.time === 'string' ? Date.parse(header.time) : NaN
  if (
    header?.chain_id !== CHAIN ||
    !Number.isSafeInteger(height) ||
    height <= 0 ||
    !Number.isFinite(stamp) ||
    stamp > Date.now() + 5000 ||
    stamp < Date.now() - 20_000 ||
    (previous && (previous.height >= height || previous.stamp >= stamp))
  )
    throw Error('No fresh reading')
  return { height, stamp }
}

// Only called through the Council guard, with the exact eligible roster.
// At most two in flight. No retry. publicGet shares Accord's backoff.
export async function observeDuty(
  plan: Plan,
  stop: AbortSignal,
  guard: () => void,
  previous?: Clock,
): Promise<Scan> {
  const started = Date.now()
  const signal = AbortSignal.any([stop, AbortSignal.timeout(sampleLimit)])
  function fresh() {
    signal.throwIfAborted()
    guard()
    const now = Date.now()
    if (now < started || now - started >= sampleLimit || now >= plan.until) throw Error('Outside reading window')
  }
  if (
    !Number.isInteger(plan.seats) ||
    plan.seats < 3 ||
    plan.seats > 6 ||
    plan.places.length < enough(plan.seats) ||
    plan.places.length > plan.seats ||
    new Set(plan.places.map((v) => v.id)).size !== plan.places.length ||
    new Set(plan.places.map((v) => v.index)).size !== plan.places.length ||
    !plan.places.some((v) => v.index === plan.mine) ||
    plan.places.some(
      (v) =>
        !Number.isInteger(v.index) ||
        v.index < 0 ||
        v.index >= plan.seats ||
        v.since > started ||
        v.until < plan.until,
    ) ||
    (plan.cause !== 'home' && plan.cause !== 'spare')
  )
    throw Error('Outside council')
  const get: Get = (path) => {
    fresh()
    return publicGet(path, signal)
  }
  const first = await clock(get, previous)
  const marks = Array<string>(plan.seats).fill('.')
  const names = Array<string>(plan.seats).fill('')
  for (let i = 0; i < plan.places.length; i += 2) {
    fresh()
    await Promise.all(
      plan.places.slice(i, i + 2).map(async (v) => {
        const entry: Entry = await voice(v, plan.cause, get).catch(() => ({ sign: '?' as const }))
        fresh()
        names[v.index] = entry.name || ''
        marks[v.index] = entry.sign
      }),
    )
  }
  fresh()
  const at = Date.now()
  if (at - first.stamp >= 20_000) throw Error('Late reading')
  return { ...first, at, signs: marks.join(''), names }
}
