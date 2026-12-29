import { forecast } from './energy-path'
import type { Player } from './network'

// This is deliberately the entire exchange format. The two people agree
// privately on which supply they mean. No body, station or activity leaves.
export interface Offer {
  range: [number, number]
  expires: number
}
const maxAge = 15 * 60 * 1000
const mw = (w: number) => Math.round(w * 1000)
const watts = (v: unknown): v is number =>
  typeof v === 'number' && v >= 0 && Number.isSafeInteger(mw(v)) && mw(v) / 1000 === v

export function validOffer(o: unknown, now: number): o is Offer {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false
  const { range, expires } = o as Offer
  return (
    Object.keys(o).sort().join(',') === 'expires,range' &&
    Array.isArray(range) &&
    range.length === 2 &&
    watts(range[0]) &&
    watts(range[1]) &&
    range[1] <= 1e9 &&
    range[1] > range[0] &&
    Number.isSafeInteger(now) &&
    Number.isSafeInteger(expires) &&
    expires > now &&
    expires <= now + maxAge
  )
}

export function readOffer(text: string, now: number): Offer | undefined {
  if (text.length > 256) return
  try {
    const data: unknown = JSON.parse(text)
    if (validOffer(data, now)) return { range: [data.range[0], data.range[1]], expires: data.expires }
  } catch {
    /* an unreadable range gives no information */
  }
}

export type Branch = { capacity: number; load: number; cap: number; count: number; share: number }
export type Path = 'now' | 'elsewhere' | 'later' | 'feed'
export type Verdict = 'enough' | 'short' | 'unclear'
export type Exposure = {
  inside: Verdict
  outside: Verdict
  message: string
  incoming?: number
  change?: number
  room?: [number, number]
}
export const winter: Branch = { capacity: 13500, load: 0, cap: 0, count: 8, share: 1518.75 }
export const summer: Branch = { capacity: 14500, load: 0, cap: 0, count: 9, share: 1450 }
export const cost = 1075
export const overlap = 500

function intact(b?: Branch): b is Branch {
  return (
    !!b &&
    Number.isSafeInteger(b.count) &&
    b.count > 0 &&
    Number.isSafeInteger(b.count + 1) &&
    [b.capacity, b.load, b.cap, b.share].every(watts) &&
    forecast(b, 0) === b.share
  )
}

export function observeBranch(
  p: Player | undefined,
  live: boolean,
  clock: string,
  height: number,
  now: number,
): Branch | undefined {
  const lag = now - Date.parse(clock)
  if (
    !live ||
    !p?.substationId ||
    !p.powerVerified ||
    !p.supplyLimits ||
    p.supplyCount == null ||
    p.supplyShare == null ||
    !Number.isFinite(lag) ||
    lag < -5000 ||
    lag > 20000 ||
    !p.observedAt ||
    !Number.isFinite(p.observedAt) ||
    p.observedAt > now ||
    now - p.observedAt >= 105000 ||
    !Number.isSafeInteger(height) ||
    !(p.height === height || p.height === height + 1)
  )
    return
  const branch = { ...p.supplyLimits, count: p.supplyCount, share: p.supplyShare }
  if (intact(branch)) return branch
}

// Compare in milliwatts. Only a volunteered range can describe another
// player’s obligations and headroom, even if their grid is public.
export function compare(
  source: Branch | undefined,
  alternate: Branch | undefined,
  offer: Offer | undefined,
  path: Path,
  raise: number,
  reserve: number,
  now: number,
  practice = false,
): Exposure {
  const unknown = (message: string): Exposure => ({ inside: 'unclear', outside: 'unclear', message })
  if (!intact(source)) return unknown('The allocation is missing. Neither promise is clear.')
  const target = path === 'elsewhere' ? alternate : source
  if (!intact(target)) return unknown('I need a second, distinct supply with a fresh reading.')
  if (!watts(reserve) || reserve > 1e6 || !watts(raise) || raise > 1e9)
    return unknown('I need a clear power boundary.')
  if (path === 'later' && !practice)
    return unknown('Wait for their rig to rest. A later awakening needs new readings from both of us.')
  const capacity = (mw(target.capacity) + (path === 'feed' ? mw(raise) : 0)) / 1000
  if (!watts(capacity)) return unknown('I cannot price that much power.')
  const incoming = forecast({ ...target, capacity }, 1)
  const change = path === 'elsewhere' ? 0 : (mw(incoming) - mw(source.share)) / 1000
  const inside = mw(incoming) >= mw(cost) + mw(reserve) ? 'enough' : 'short'
  const left = { incoming, change, inside } as const
  const expired = offer && offer.expires <= now
  if (!offer || !validOffer(offer, now))
    return {
      ...left,
      outside: 'unclear',
      message: expired
        ? 'Their range expired. I cannot hear a promise in silence.'
        : 'I have no agreed range. Their margin stays unknown.',
    }
  // Only the two invented worlds promise to release 500 W later. A volunteer
  // never makes that pledge by disclosing their current range.
  const shift = mw(change) + (path === 'later' ? mw(overlap) : 0)
  const room: [number, number] = [(mw(offer.range[0]) + shift) / 1000, (mw(offer.range[1]) + shift) / 1000]
  const outside = room[0] >= overlap ? 'enough' : room[1] < overlap ? 'short' : 'unclear'
  const message =
    inside === 'short'
      ? 'My new hand would fall short.'
      : outside === 'short'
        ? 'I could wake. Their second rig would have to wait.'
        : outside === 'unclear'
          ? 'Their range crosses the threshold. I cannot promise both.'
          : path === 'elsewhere'
            ? 'Both fit. I leave their share untouched.'
            : path === 'later'
              ? 'Both fit once the first rig releases its draw.'
              : path === 'feed'
                ? 'Both fit if the additional supply holds.'
                : 'Both promises hold.'
  return { ...left, outside, room, message }
}
