// The pair are in different installations. Only public attested links identify
// the far end. A matching name, a supply change or a clock tick cannot do it.
export const vela = { id: '1-16128', name: 'Vela', world: '2-137096', fleet: '9-16128', ship: '5-1238915' }
export const iris = { id: '1-16133', name: 'Iris', world: '2-137098', fleet: '9-16133', ship: '5-1239054' }
export type End = typeof iris
export type Plane = 'land' | 'air' | 'water' | 'space'
export type Contact = {
  at: number
  height: number
  layer: Plane
  there: boolean
  owner: string
  fleet: string
  ship: string
  position: string
}
export type Signal = 'call' | 'visitor' | 'answer' | 'return' | 'clear' | 'quiet' | 'uncertain'
type Witness = {
  Player: { id: string; planetId: string; fleetId: string }
  Struct: { owner: string; id: string; type: string | number; locationId: string; operatingAmbit: string }
  structAttributes: { health: string | number; isOnline: boolean; isBuilt: boolean; isDestroyed: boolean }
  Fleet: { owner: string; id: string; commandStruct: string; status: string; locationId: string }
  Planet: { id: string; owner: string; locationListStart: string }
}
// Counters may arrive as decimal strings. Boolean, non-finite and fractional
// coercions must never turn a partial sighting into a healthy command ship.
const positive = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0
const healthy = (hp: unknown) =>
  positive(hp) || (typeof hp === 'string' && /^[1-9]\d*$/.test(hp) && positive(Number(hp)))
const lifetime = 16_000
export function identify(
  far: End,
  near: End,
  local: string[],
  w: Witness,
  at: number,
  height: number,
): Contact | null {
  if (!w) return null
  const { Player: p, Fleet: f, Struct: s, structAttributes: a, Planet: home } = w
  if (
    local.includes(far.id) ||
    far.id === near.id ||
    far.world === near.world ||
    far.fleet === near.fleet ||
    far.ship === near.ship ||
    !p ||
    p.id !== far.id ||
    p.planetId !== far.world ||
    p.fleetId !== far.fleet ||
    !f ||
    f.owner !== p.id ||
    f.id !== p.fleetId ||
    f.commandStruct !== far.ship ||
    !s ||
    s.owner !== p.id ||
    s.id !== f.commandStruct ||
    s.locationId !== f.id ||
    (s.type !== '1' && s.type !== 1) ||
    !a ||
    a.isOnline !== true ||
    a.isBuilt !== true ||
    a.isDestroyed !== false ||
    !healthy(a.health) ||
    !['land', 'water', 'air', 'space'].includes(s.operatingAmbit) ||
    !home ||
    home.id !== near.world ||
    home.owner !== near.id ||
    typeof home.locationListStart !== 'string' ||
    !positive(height) ||
    !positive(at)
  )
    return null
  const there = f.locationId === near.world && f.status === 'away'
  if (
    there !== (home.locationListStart === f.id) ||
    (!there && (f.status !== 'onStation' || f.locationId !== p.planetId))
  )
    return null
  return {
    at,
    height,
    layer: s.operatingAmbit as Plane,
    there,
    owner: p.id,
    position: f.locationId,
    ship: s.id,
    fleet: f.id,
  }
}
export function edge(before: Contact | null, now: Contact | null): Signal | null {
  if (
    !before ||
    !now ||
    before.owner !== now.owner ||
    before.ship !== now.ship ||
    before.fleet !== now.fleet ||
    now.at <= before.at ||
    !fresh(before, now.at) ||
    !positive(now.height) ||
    now.height < before.height
  )
    return null
  if (before.there !== now.there) return now.there ? 'visitor' : 'return'
  if (now.layer === before.layer || now.position !== before.position) return null
  return now.layer === 'land' ? 'clear' : now.layer === 'air' ? 'call' : now.layer === 'water' ? 'answer' : null
}
export function fresh(c: Contact | null, t: number) {
  return !!c && positive(c.at) && positive(c.height) && positive(t) && t >= c.at && t - c.at < lifetime
}
export const contactNotes: Record<Signal, string> = {
  call: 'A hand turns toward the sky.',
  visitor: 'Another fleet touches my orbit.',
  answer: 'A different rhythm reaches back.',
  return: 'The pressure lifts. Their ship is home.',
  clear: 'The signal folds back into land.',
  quiet: 'Their ship is still.',
  uncertain: 'I lose the thread. I cannot tell who moved.',
}
