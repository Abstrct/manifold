// A dynamic pair of public readings. Keep a useful grid reading even when
// there is no ship, but never turn a missing ship into a gesture.
import { CHAIN, LCD, uint, type Identity } from './orders/protocol'
import { identify, fresh, type Contact, type End } from './contact'
import { units } from './collective'
import type { Mind } from './model'

export const playerId = (s: unknown): s is string => typeof s === 'string' && /^1-[1-9]\d{0,18}$/.test(s)
export const guildId = (s: unknown): s is string => typeof s === 'string' && /^0-[1-9]\d{0,18}$/.test(s)
export const siteId = (s: unknown): s is string => typeof s === 'string' && /^[24]-[1-9]\d{0,18}$/.test(s)
const ref = (id: unknown, type: string) =>
  typeof id === 'string' && id.startsWith(type + '-') && /^\d-[1-9]\d{0,18}$/.test(id) ? id : ''
export interface Side extends End {
  guild: string
  station: string
  margin: number | null
  visitor: boolean | null
  contact: Contact | null
  fleetHome: boolean | null
}
export type Pair = { at: number; height: number; near: Side; far: Side }
type Witness = Parameters<typeof identify>[3]
type Grid = Record<string, unknown>
type Reading = {
  Player: Witness['Player'] & { guildId: string; name: string; substationId: string }
  gridAttributes: Grid
}
let until = 0
export async function publicGet<T>(path: string, signal: AbortSignal): Promise<T> {
  if (Date.now() < until) throw Error('Resting')
  const res = await fetch(LCD + path, { credentials: 'omit', cache: 'no-store', redirect: 'error', signal })
  if (res.status === 429 || res.status === 503) {
    const after = Number(res.headers.get('Retry-After'))
    until = Math.max(until, Date.now() + 1000 * Math.min(600, Math.max(15, after || 30)))
  }
  if (!res.ok) throw Error('No reading')
  return res.json()
}
export function spare(grid: Grid, share: unknown) {
  const capacity = units(grid?.capacity),
    load = units(grid?.load),
    structs = units(grid?.structsLoad),
    supply = units(share)
  if (capacity == null || load == null || structs == null || supply == null) return null
  const mw = Number(capacity + supply - load - structs)
  return Number.isSafeInteger(mw) ? mw / 1000 : null
}
async function body(id: string, signal: AbortSignal) {
  const { Player, gridAttributes } = await publicGet<Reading>('/structs/player/' + id, signal)
  if (Player?.id !== id) throw Error('Identity changed')
  const world = ref(Player.planetId, '2'),
    fleet = ref(Player.fleetId, '9'),
    station = ref(Player.substationId, '4')
  const get = async <T>(type: string, key: string) =>
    key ? publicGet<T>('/structs/' + type + '/' + key, signal).catch(() => null) : null
  async function command() {
    const Fleet = (await get<Pick<Witness, 'Fleet'>>('fleet', fleet))?.Fleet
    if (!Fleet || Fleet.id !== fleet || Fleet.owner !== id) return null
    const ship = ref(Fleet.commandStruct, '5')
    const vessel = await get<Pick<Witness, 'Struct' | 'structAttributes'>>('struct', ship)
    return { Fleet, ship, vessel }
  }
  const [home, force, relay] = await Promise.all([
    get<Pick<Witness, 'Planet'>>('planet', world),
    command(),
    get<{ Substation: { id: string }; gridAttributes: Grid }>('substation', station),
  ])
  const Planet = home?.Planet?.owner === id && home.Planet.id === world ? home.Planet : null
  const visitor = Planet?.locationListStart
  const share =
    Player.substationId === ''
      ? 0
      : station && relay?.Substation?.id === station
        ? relay.gridAttributes?.connectionCapacity
        : undefined
  const f = force?.Fleet
  const side: Side = {
    id,
    name: typeof Player.name === 'string' && Player.name ? Player.name.slice(0, 40) : id,
    guild: guildId(Player.guildId) ? Player.guildId : '',
    world: Planet ? world : '',
    fleet,
    ship: force?.ship || '',
    station,
    margin: spare(gridAttributes, share),
    visitor: visitor === '' ? false : ref(visitor, '9') ? true : null,
    contact: null,
    fleetHome:
      !Planet || !f
        ? null
        : f.status === 'onStation' && f.locationId === world
          ? true
          : f.status === 'away' && ref(f.locationId, '2') && f.locationId !== world
            ? false
            : null,
  }
  return { side, Player, Planet, force }
}

export async function observe(near: string, far: string, local: string[], stop: AbortSignal): Promise<Pair> {
  if (!playerId(near) || !playerId(far) || near === far || local.includes(far)) throw Error('No separate mind')
  const signal = AbortSignal.any([stop, AbortSignal.timeout(8800)])
  const at = Date.now()
  const [a, b, clock] = await Promise.all([
    body(near, signal),
    body(far, signal),
    publicGet<{ block: { header: { chain_id: string; height: string; time: string } } }>(
      '/cosmos/base/tendermint/v1beta1/blocks/latest',
      signal,
    ),
  ])
  signal.throwIfAborted()
  const header = clock.block.header
  const height = Number(units(header.height))
  const age = Date.now() - Date.parse(header.time)
  if (
    header.chain_id !== CHAIN ||
    !Number.isSafeInteger(height) ||
    height <= 0 ||
    !(age >= -5000 && age < 20000) ||
    Date.now() < at ||
    Date.now() - at >= 9000
  )
    throw Error('Old reading')
  function sense(x: typeof a, other: typeof b, own: string[]) {
    if (!x.force?.vessel || !x.Planet || !other.Planet || !other.side.ship || !x.side.ship) return
    x.side.contact = identify(
      x.side,
      other.side,
      own,
      {
        Player: x.Player,
        Fleet: x.force.Fleet,
        Struct: x.force.vessel.Struct,
        structAttributes: x.force.vessel.structAttributes,
        Planet: other.Planet,
      },
      at,
      height,
    )
  }
  sense(a, b, [])
  sense(b, a, local)
  return { at, height, near: a.side, far: b.side }
}

export function current(pair: Pair | null, now: number) {
  return !!pair && now >= pair.at && now - pair.at < 16000
}
export function control(owner: Identity | undefined | null) {
  try {
    return !!owner && owner.wallet === 'guest' && !!(uint(owner.permissions) & 1n)
  } catch {
    return false
  }
}
export function ready(m: Mind, id: string, now: number) {
  const owner = m.identities.find((o) => o.playerId === id),
    p = m.state.bodies[id]
  if (m.preview || !m.identity || !owner || !control(owner) || !guildId(owner.guildId)) return
  const age = now - Date.parse(m.state.time)
  if (
    !p ||
    p.id !== id ||
    p.guildId !== owner.guildId ||
    m.state.bodyStatus[id] !== 'live' ||
    !(age >= -5000 && age < 20000) ||
    !p.observedAt ||
    !(now >= p.observedAt && now - p.observedAt < 105000) ||
    !p.powerVerified ||
    !Number.isFinite(p.capacity) ||
    !Number.isFinite(p.load) ||
    p.capacity < 0 ||
    p.load < 0
  )
    return
  return p
}
export function occupied(m: Mind, id: string) {
  return !!(
    m.tasks[id] ||
    m.sortie.activeId === id ||
    m.duties.plans[id]?.enabled ||
    m.campaign.fleets[id]?.enabled ||
    m.conductor.active ||
    m.assembly.frames.some((f) => f.owner.id === id)
  )
}
export type Shift = { kind: 'shift'; structId: string; ambit: 'land' | 'air' | 'water' }
// Only my own free, healthy command ship, in my own orbit. I can always
// fold back from air or water even if the other party has vanished.
export function shift(m: Mind, id: string, peer: string, pair: Pair | null, now: number): Shift | undefined {
  if (!playerId(peer) || m.identities.some((i) => i.playerId === peer)) return
  const p = ready(m, id, now)
  if (
    !p ||
    !ref(p.planetId, '2') ||
    !ref(p.fleetId, '9') ||
    p.fleetLocation !== p.planetId ||
    p.fleetStatus !== 'onStation' ||
    p.visitor !== '' ||
    p.capacity < p.load ||
    occupied(m, id)
  )
    return
  const ships = p.structs.filter((s) => s.type === 1 && s.locationId === p.fleetId)
  const ship = ships[0]
  if (ships.length !== 1 || !ship.built || !ship.online || !(ship.hp > 0) || !ref(ship.id, '5')) return
  const reset = ship.ambit === 'air' || ship.ambit === 'water'
  if (!pair || !current(pair, now)) return reset ? { kind: 'shift', structId: ship.id, ambit: 'land' } : undefined
  const a = pair.near,
    b = pair.far
  if (
    a.id !== id ||
    b.id !== peer ||
    a.guild !== p.guildId ||
    a.world !== p.planetId ||
    a.fleet !== p.fleetId ||
    a.ship !== ship.id ||
    a.visitor !== false ||
    a.fleetHome !== true ||
    a.margin === null ||
    a.margin < 0 ||
    !a.contact ||
    !fresh(a.contact, now) ||
    a.contact.there ||
    a.contact.layer !== ship.ambit
  )
    return
  if (reset) return { kind: 'shift', structId: ship.id, ambit: 'land' }
  if (
    ship.ambit !== 'land' ||
    !b.contact ||
    !fresh(b.contact, now) ||
    b.contact.there ||
    b.fleetHome !== true ||
    b.visitor !== false ||
    !['land', 'air'].includes(b.contact.layer)
  )
    return
  return { kind: 'shift', structId: ship.id, ambit: b.contact.layer === 'air' ? 'water' : 'air' }
}
