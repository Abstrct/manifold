import { guildWorkRead } from './orders'
import { ApiError } from './orders/protocol'
import {
  guildId,
  handId,
  power,
  queue,
  span,
  type Guild,
  type Listen,
  type Power,
  type Queue,
} from './undertone-model'

export type Sample = { guild?: Queue; hand?: Queue; power?: Power; at: number }
const publicOrigin = { '0-5': 'https://beta.playstructs.com', '0-1': 'https://crew.oh.energy' }
const cool = new Map<string, number>()
async function statistics(guild: Guild, signal: AbortSignal) {
  if ((cool.get(guild) ?? 0) > Date.now()) return
  const response = await fetch(publicOrigin[guild] + '/api/guild/' + guild + '/power/stats', {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(9_000)]),
  })
  if (!response.ok) {
    const retry = response.headers.get('Retry-After')
    cool.set(
      guild,
      Date.now() + Math.max(60_000, 1000 * Number(retry) || Date.parse(retry || '') - Date.now() || 0),
    )
    return
  }
  return power(await response.json(), guild, Date.now())
}

async function listed(hand: string, guild: Guild, scope: 'hand' | 'guild', signal: AbortSignal) {
  const key = guild + '/work'
  if ((cool.get(key) ?? 0) > Date.now()) return
  try {
    const raw = await guildWorkRead(hand, guild, scope, signal)
    signal.throwIfAborted()
    return queue(raw, Date.now(), scope === 'hand' ? hand : undefined)
  } catch (e) {
    if (e instanceof ApiError && [429, 503].includes(e.status)) cool.set(key, Date.now() + span)
  }
}

// One round at a time. A missing service never borrows another service's
// age or status, and a hand is never selected by default inside transport.
export async function observe(rule: Listen, signal: AbortSignal): Promise<Sample> {
  const { guild: group, hand: owner } = rule
  signal.throwIfAborted()
  if (
    !guildId(group) ||
    (owner !== undefined && !handId(owner)) ||
    !Number.isSafeInteger(rule.at) ||
    Date.now() < rule.at ||
    Date.now() - rule.at >= span
  )
    throw Error('Watch ended.')
  const [guild, hand, power] = await Promise.all([
    owner ? listed(owner, group, 'guild', signal) : undefined,
    owner ? listed(owner, group, 'hand', signal) : undefined,
    statistics(group, signal).catch(() => undefined),
  ])
  signal.throwIfAborted()
  return { guild, hand, power, at: Date.now() }
}
