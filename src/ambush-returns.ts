import type { Visit } from './sortie'
import { encounterCycles, type RaidTarget } from './strategy'

// Keep a small shelf of terminal events per hand, independent of the most
// recent attempts. A series of refused or interrupted searches must not
// push a real return out of the shared wait. No capability lives here.
export type GuardedReturn = Readonly<{
  playerId: string
  world: string
  rival: string
  name: string
  departure: number
  height: number
  shots: number
  outcome: 'won' | 'lost' | 'withdrew'
  ore: number
}>
const prefix = 'ambush.returns.v1.'
export const guardedKey = (key: string) => key.startsWith('echo.' + prefix)
const history = 12
const hand = (id: string) => typeof id === 'string' && /^1-[1-9]\d{0,18}$/.test(id)
const scope = (chain: string) => typeof chain === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(chain)
function title(s: string) {
  if (typeof s !== 'string') return ''
  const clean = s
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .trim()
    .slice(0, 42)
    .trim()
  return /^(?:\d+-)?\d+$/.test(clean) ? '' : clean
}
const key = (chain: string, id: string) => prefix + chain + '.' + id
const whole = (n: number) => Number.isSafeInteger(n) && n >= 0
const descending = (a: GuardedReturn, b: GuardedReturn) => b.height - a.height || b.departure - a.departure
function retain(rows: GuardedReturn[]) {
  // No two returns of one hand can share a terminal cycle. Keep at least
  // the latest twelve and never evict an active wait to make room for one.
  return rows.sort(descending).filter((r, i) => i < history || rows[0].height - r.height < encounterCycles)
}

function valid(r: GuardedReturn, id: string) {
  return (
    r &&
    r.playerId === id &&
    hand(id) &&
    hand(r.rival) &&
    r.rival !== id &&
    typeof r.world === 'string' &&
    /^2-[1-9]\d{0,18}$/.test(r.world) &&
    typeof r.name === 'string' &&
    r.name === title(r.name) &&
    whole(r.departure) &&
    r.departure > 0 &&
    whole(r.height) &&
    r.height > r.departure &&
    whole(r.shots) &&
    r.shots <= 3 &&
    whole(r.ore) &&
    (r.outcome === 'won' || ((r.outcome === 'lost' || r.outcome === 'withdrew') && r.ore === 0)) &&
    Object.keys(r).length === 9
  )
}
function checked(raw: unknown, id: string): GuardedReturn[] {
  if (!Array.isArray(raw) || raw.length > encounterCycles) return []
  const observations: GuardedReturn[] = raw.filter((r) => valid(r, id))
  // One hand cannot have two different outcomes from the same departure
  // or return. Identical duplicates contribute one measurement.
  const departures = new Map<number, GuardedReturn | null>()
  const arrivals = new Map<number, GuardedReturn | null>()
  for (const r of observations) {
    const seen = departures.get(r.departure)
    if (seen && Object.entries(r).every(([k, v]) => seen[k as keyof GuardedReturn] === v)) continue
    departures.set(r.departure, seen === undefined ? r : null)
    arrivals.set(r.height, arrivals.has(r.height) ? null : r)
  }
  return retain([...departures.values()].filter((r): r is GuardedReturn => !!r && arrivals.get(r.height) === r))
}

// Refresh at the order boundary as storage events from another tab may be
// delayed. Ranking a whole matrix between changes reuses a single snapshot.
export class GuardedShelf {
  private roster = ''
  private shared: readonly GuardedReturn[] = []
  private unsaved = new Map<string, GuardedReturn[]>()
  constructor(
    private read: (key: string, fallback: null) => unknown,
    private write: (key: string, value: unknown) => void,
  ) {}
  invalidate() {
    this.roster = ''
  }
  private load(chain: string, id: string) {
    const k = key(chain, id)
    const saved = checked(this.read(k, null), id)
    const pending = this.unsaved.get(k)
    if (!pending) return saved
    return retain([...pending, ...saved.filter((v) => !pending.some((r) => r.departure === v.departure))])
  }
  entries(chain: string, identities: { playerId: string }[]) {
    if (!scope(chain) || !identities.length) return []
    const ids = [...new Set(identities.map((v) => v.playerId).filter(hand))]
    const roster = chain + '.' + ids.join('/')
    if (roster !== this.roster) {
      this.roster = roster
      this.shared = Object.freeze(ids.flatMap((id) => this.load(chain, id)).sort(descending))
    }
    return this.shared
  }
  keep(chain: string, id: string, t: Pick<RaidTarget, 'ownerId' | 'planetId' | 'name'>, visit: Visit) {
    const result = visit.result
    if (!scope(chain) || visit.uncertain !== false || visit.hold || !visit.sent || !result) return false
    const r: GuardedReturn = {
      playerId: id,
      world: t.planetId,
      rival: t.ownerId,
      name: title(t.name),
      departure: visit.sent,
      height: result.height,
      shots: visit.shots,
      outcome: result.outcome,
      ore: result.ore,
    }
    if (!valid(r, id)) return false
    const previous = this.load(chain, id)
    if (previous.some((v) => v.departure === r.departure || v.height === r.height)) return false
    const k = key(chain, id)
    const next = retain([r, ...previous])
    this.invalidate()
    // The ordinary storage adapter tolerates denied or full storage. Keep
    // the veto in this window even if the durable copy could not be made.
    this.write(k, next)
    if (JSON.stringify(this.read(k, null)) === JSON.stringify(next)) this.unsaved.delete(k)
    else this.unsaved.set(k, next)
    return true
  }
}
