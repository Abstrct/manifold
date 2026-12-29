// Public observation only. No cookies, wallet, or signing session is needed.
import type { NatsConnection, Msg, Subscription } from '@nats-io/nats-core'
import observer from './observer.json' with { type: 'json' }

export const LCD = 'https://public.testnet.structs.network'
export const GUILD_API = 'https://beta.playstructs.com/api'
export const GRASS = 'wss://beta.playstructs.com:1443'
export const DEFAULT_PLAYER = '1-1309'

export interface NetworkEvent {
  id: string
  height: number
  time: string
  label: string
  detail: string
  playerId: string
  planetId: string
  structId: string
}

export interface Guild {
  id: string
  name: string
  members: number
  alpha: number // g
}

export interface Member {
  id: string
  name: string
  guildId: string
  alpha: number
}

export interface Struct {
  id: string
  name: string
  type: number
  hp: number
  maxHp: number
  online: boolean
  built: boolean
  ambit: string
  slot: number
  locationId: string
  draw: number // W
}

export interface Production {
  progress: number
  required: number
  online: boolean
  solvedToday: boolean
  hasSolved?: boolean
  solvedDay?: string
  structId?: string
  activationBlocker?: string
  submissionBlocker?: string
  attempt?: string
}

export interface Player extends Member {
  height: number
  productionHeight?: number // immutable cycle of the last full production reading
  planetId: string
  planetName: string
  fleetId: string
  fleetStatus: string
  fleetLocation: string
  sector: number
  ore: number
  planetOre: number
  shield: number
  visitor: string
  capacity: number // W
  substationId?: string
  personalCapacity?: number // W
  supplyShare?: number // W
  supplyCount?: number
  supplyLimits?: { capacity: number; load: number; cap: number } // W
  deadline?: number // exclusive Unix seconds
  windowSeconds?: number
  observedAt?: number // milliseconds of profile read, independent of clock ticks
  powerVerified?: boolean // no fallback values in an automated power decision
  inventoryVerified?: boolean // no fallback quantities in a remembered balance
  load: number // W
  charge: number // blocks since last action
  structs: Struct[]
  mine: Production
  refine: Production
}

export interface Planet {
  id: string
  name: string
  owner: string
  sector: number
  ore: number
  maxOre: number
  shield: number
  visitor: string
  orbit?: VisitorSpace
  status: string
  structs: Struct[]
}

export interface NetworkState {
  status: 'connecting' | 'live' | 'stale' | 'offline'
  stream: boolean
  height: number
  time: string
  chainId: string
  guilds: Guild[]
  events: NetworkEvent[]
  player: Player
  // The public observation target can be independent of the linked bodies.
  // A newly linked body has a status before it has an authoritative profile.
  bodies: Record<string, Player>
  bodyStatus: Record<string, NetworkState['status']>
  error: string
}

export interface Network {
  focus: (playerId: string) => Promise<void>
  watchUntil: (until: number) => void
  watchBodies: (ids: string[]) => void
  refresh: (id?: string) => void
  stop: () => void
}

type Value = number | string
type Grid = Record<string, Value>
type Slots = Record<'space' | 'air' | 'land' | 'water', string[]>
interface PlanetData {
  Planet: Slots & {
    id: string
    name: string
    owner: string
    sector: Value
    maxOre: Value
    locationListStart: string
    locationListLast?: string
    locationListCount?: Value
    locationListExtra?: Value
    status: string
  }
  gridAttributes: Grid
  planetAttributes: Grid
}
interface FleetData {
  Fleet: Slots & { id: string; owner?: string; commandStruct: string; locationId: string; status: string }
}
interface PlayerData {
  Player: { id: string; name: string; guildId: string; planetId: string; fleetId: string; substationId: string }
  gridAttributes: Grid
  playerInventory: { rocks?: { amount: Value } }
}
interface StructData {
  Struct: {
    id: string
    owner?: string
    type: string
    operatingAmbit: string
    slot: Value
    locationId: string
    locationType?: string
  }
  structAttributes: { health: Value; isOnline: boolean; isBuilt: boolean; isDestroyed: boolean }
}
export interface TypeData {
  id: string
  class: string
  type: string
  maxHealth: Value
  passiveDraw: Value
  buildDraw: Value
  buildCharge: Value
  activateCharge: Value
  buildLimit?: Value
  generatingRate?: Value
}
interface WorkData {
  window: { height: Value; chainId: string; deadline?: Value; rules?: { windowSeconds: Value } }
  mine: Production
  refine: Production
}

const number = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0)

function requireId(id: string, kind: 'player' | 'planet' | 'guild') {
  const prefix = { player: '1', planet: '2', guild: '0' }[kind]
  if (!/^\d-[1-9]\d{0,18}$/.test(id) || id[0] !== prefix) {
    throw new Error(`Enter a ${kind} ID like ${prefix}-12.`)
  }
}

// Share simultaneous reads from the UI and stream refresh. After a rate
// limit, respect Retry-After for that service, including queued slot reads.
const pending = new Map<string, Promise<unknown>>()
const resume = new Map<string, number>()
const busy = 'The network is busy. Try again shortly.'

function get<T>(url: string): Promise<T> {
  const existing = pending.get(url)
  if (existing) return existing as Promise<T>
  const read = request<T>(url).finally(() => {
    pending.delete(url)
  })
  pending.set(url, read)
  return read
}

async function request<T>(url: string): Promise<T> {
  const { origin } = new URL(url)
  if (Date.now() < (resume.get(origin) || 0)) throw new Error(busy)
  const response = await fetch(url, {
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {
    throw new Error('Cannot reach the Structs network.')
  })
  if (response.status === 429) {
    const delay = number(response.headers.get('Retry-After')) || 20
    resume.set(origin, Date.now() + delay * 1000)
    throw new Error(busy)
  }
  if (!response.ok) {
    const message = (await response.json().catch(() => null))?.message || ''
    const id = url.split('/').pop()
    if (message.includes('code 1050') || response.status === 404)
      throw new Error(`${id} was not found on this network.`)
    throw new Error('Signal interrupted. Try again shortly.')
  }
  return response.json().catch(() => {
    throw new Error('Incomplete signal. Try again shortly.')
  })
}

async function guildRows<T>(route: string): Promise<T[]> {
  const response = await get<{ success: boolean; data: T[] }>(GUILD_API + route)
  if (!response.success || !Array.isArray(response.data)) throw new Error('Guild records unavailable.')
  return response.data
}

// Public directory lists guilds with indexed members, not every on-chain guild.
export async function readGuilds(): Promise<Guild[]> {
  const rows = await guildRows<{ guild_id: string; name: string; members: Value; alpha: Value }>(
    '/guild/directory',
  )
  return rows.map((g) => ({
    id: g.guild_id,
    name: g.name || g.guild_id,
    members: number(g.members),
    alpha: number(g.alpha),
  }))
}

const rosters = new Map<string, { at: number; members: Promise<Member[]> }>()

export async function readRoster(guildId: string): Promise<Member[]> {
  requireId(guildId, 'guild')
  const cached = rosters.get(guildId)
  if (cached && Date.now() - cached.at < 300_000) return cached.members
  const members = guildRows<{ id: string; username: string; alpha_p: Value }>(`/guild/${guildId}/roster`)
    .then((rows) =>
      rows.map((m) => ({ id: m.id, name: m.username || m.id, guildId, alpha: number(m.alpha_p) / 1e6 })),
    )
    .catch((error) => {
      rosters.delete(guildId)
      throw error
    })
  rosters.set(guildId, { at: Date.now(), members })
  return members
}

let catalogue: Promise<Map<string, TypeData>> | undefined

export function readTypes() {
  return (catalogue ??= get<{ StructType: TypeData[] }>(LCD + '/structs/struct_type?pagination.limit=100')
    .then((data) => new Map(data.StructType.map((type) => [type.id, type])))
    .catch((error) => {
      catalogue = undefined
      throw error
    }))
}

export type GeneratorSupply = {
  observedAt: number
  source: string
  rate: number
  fuel: number // micrograms
  output: number // mW credited to this hand
  historical: number // existing output above or below today's rate, mW
  onBurn: number | null // change to earlier fuel when the paying position is updated
}

// Changing even the shared part of the margin requires a fresh forecast.
export function generatorSource(p: Player, u: Struct) {
  return JSON.stringify([
    p.id,
    p.guildId,
    p.planetId,
    p.fleetId,
    p.substationId,
    p.personalCapacity,
    p.supplyShare,
    p.capacity,
    p.load,
    u.id,
    u.type,
    u.locationId,
    u.ambit,
    u.slot,
    u.draw,
  ])
}

type FuelPage = {
  Infusion: Array<{
    address: string
    destinationId: string
    destinationType: string
    ownerId: string
    playerId: string
    generatorDisabled: boolean
    fuel: Value
    power: Value
    ratio: Value
    commission: Value
    defusing: Value
  }>
  pagination: { next_key: string | null; total?: Value }
}

// Read just the generator being inspected. Infusions are per address, so
// neither the first row nor the player's entire personal capacity suffices.
// Never combine a partial page with a later reading to authorize shutdown.
export async function readGeneratorSupply(
  p: Player,
  u: Struct,
  rate: number,
  dispatch = false,
): Promise<GeneratorSupply> {
  const observedAt = Date.now()
  const source = generatorSource(p, u)
  const hold = Error('Generator supply changed.')
  function whole(value: unknown) {
    if (
      (typeof value !== 'number' && typeof value !== 'string') ||
      !/^\d+$/.test(String(value)) ||
      !Number.isSafeInteger(Number(value))
    )
      throw hold
    return Number(value)
  }
  const mw = (w?: number) => whole(typeof w === 'number' ? Math.round(w * 1000) : NaN)
  if (
    !p.powerVerified ||
    !u.built ||
    !u.online ||
    !(u.hp > 0) ||
    !/^5-[1-9]\d{0,18}$/.test(u.id) ||
    u.locationId !== p.planetId ||
    (u.ambit !== 'land' && u.ambit !== 'water') ||
    ![0, 1, 2, 3].includes(u.slot) ||
    ![20, 21, 22].includes(u.type) ||
    rate !== [2, 5, 10][u.type - 20] ||
    mw(p.personalCapacity) + mw(p.supplyShare) !== mw(p.capacity) ||
    mw(u.draw) > mw(p.load)
  )
    throw hold
  requireId(p.id, 'player')
  requireId(p.planetId, 'planet')
  if (!/^9-[1-9]\d{0,18}$/.test(p.fleetId) || (p.substationId && !/^4-[1-9]\d{0,18}$/.test(p.substationId)))
    throw hold

  const home = LCD + '/structs/'
  const [page, machine, owner, station, planet, fleet] = await Promise.all([
    request<FuelPage>(home + 'infusion_by_destination/' + u.id + '?pagination.limit=1000'),
    request<StructData>(home + 'struct/' + u.id),
    dispatch ? request<PlayerData>(home + 'player/' + p.id) : undefined,
    dispatch && p.substationId
      ? request<{ Substation: { id: string }; gridAttributes: Grid }>(home + 'substation/' + p.substationId)
      : undefined,
    dispatch ? request<PlanetData>(home + 'planet/' + p.planetId) : undefined,
    dispatch ? request<FleetData>(home + 'fleet/' + p.fleetId) : undefined,
  ])
  const { Struct: row, structAttributes: a } = machine
  if (
    row.id !== u.id ||
    row.owner !== p.id ||
    row.locationType !== 'planet' ||
    row.locationId !== p.planetId ||
    row.type !== String(u.type) ||
    row.operatingAmbit !== u.ambit ||
    whole(row.slot) !== u.slot ||
    a.isDestroyed !== false ||
    a.isBuilt !== true ||
    a.isOnline !== true ||
    !whole(a.health) ||
    !Array.isArray(page.Infusion) ||
    page.pagination?.next_key !== null ||
    page.Infusion.length > 1000
  )
    throw hold
  const total = whole(page.pagination.total ?? 0)
  if (total && total !== page.Infusion.length) throw hold
  let fuel = 0,
    output = 0
  const seen = new Set<string>()
  const changes = new Map<string, number>()
  for (const r of page.Infusion) {
    const ratio = whole(r.ratio)
    const amount = whole(r.fuel)
    const active = whole(r.power)
    if (
      r.destinationType !== 'struct' ||
      r.destinationId !== u.id ||
      typeof r.address !== 'string' ||
      !r.address.trim() ||
      seen.has(r.address) ||
      (r.ownerId || r.playerId) !== p.id ||
      (r.playerId && r.playerId !== p.id) ||
      r.generatorDisabled !== false ||
      !/^0(?:\.0+)?$/.test(String(r.commission)) ||
      whole(r.defusing) !== 0 ||
      ratio === 0 ||
      active !== amount * ratio
    )
      throw hold
    seen.add(r.address)
    fuel += amount
    output += active
    if (ratio !== rate) changes.set(r.address, amount * rate - active)
  }
  if (whole(output) > mw(p.personalCapacity)) throw hold
  // Old address positions retain their own rate. Adding fuel updates only
  // the paying vault position to today's rate, including its previous fuel.
  // An unknown payer can hold a burn without obscuring known active output.
  const historical = output - whole(fuel * rate)
  let onBurn: number | null = 0
  if (changes.size) {
    const vault = await request<{ ownerId: string; address: string; provisioned: boolean }>(
      home + 'vault/' + p.id,
    ).catch(() => null)
    onBurn =
      vault?.ownerId === p.id &&
      typeof vault.provisioned === 'boolean' &&
      /^structs1[a-z0-9]{38}$/.test(vault.address)
        ? (changes.get(vault.address) ?? 0)
        : null
  }
  if (generatorSource(p, u) !== source) throw hold
  // After preparation also verify the home and every live contribution to
  // the forecast independently of the UI's background refresh cadence.
  if (dispatch) {
    const hand = owner?.Player,
      grid = owner?.gridAttributes,
      world = planet?.Planet,
      ship = fleet?.Fleet
    if (
      !hand ||
      !grid ||
      !world ||
      !ship ||
      hand.id !== p.id ||
      hand.guildId !== p.guildId ||
      hand.planetId !== p.planetId ||
      hand.fleetId !== p.fleetId ||
      hand.substationId !== p.substationId ||
      whole(grid.capacity) !== mw(p.personalCapacity) ||
      whole(grid.structsLoad) < mw(u.draw) ||
      whole(grid.load) + whole(grid.structsLoad) !== mw(p.load) ||
      (p.substationId
        ? station?.Substation.id !== p.substationId ||
          whole(station.gridAttributes.connectionCapacity) !== mw(p.supplyShare)
        : mw(p.supplyShare) !== 0) ||
      world.id !== p.planetId ||
      world.owner !== p.id ||
      world.status !== 'active' ||
      world.locationListStart !== '' ||
      world.locationListLast ||
      whole(world.locationListCount) !== 0 ||
      world[u.ambit]?.[u.slot] !== u.id ||
      ship.id !== p.fleetId ||
      ship.owner !== p.id ||
      ship.status !== 'onStation' ||
      ship.locationId !== p.planetId
    )
      throw hold
  }
  return { observedAt, source, rate, fuel, output, historical, onBurn }
}

function slots(row?: Slots) {
  return row ? [...row.space, ...row.air, ...row.land, ...row.water].filter(Boolean) : []
}

interface ProfileRefresh {
  reuse?: Map<string, Struct>
  cancelled: () => boolean
}

async function readStructs(
  planet?: PlanetData,
  fleet?: FleetData,
  refresh?: ProfileRefresh,
  surveyOwner?: string,
): Promise<Struct[]> {
  const ids = [
    ...new Set(
      [fleet?.Fleet.commandStruct || '', ...slots(fleet?.Fleet), ...slots(planet?.Planet)].filter(Boolean),
    ),
  ]
  if (!ids.length) return []
  const types = await readTypes()
  // Limit concurrent reads, including when a developed planet has 33 occupied slots.
  const result: Struct[] = []
  let next = 0
  async function worker() {
    while (next < ids.length && !refresh?.cancelled()) {
      const index = next++
      const existing = refresh?.reuse?.get(ids[index])
      if (existing) {
        result[index] = existing
        continue
      }
      const { Struct: row, structAttributes: attrs } = await (surveyOwner ? request : get)<StructData>(
        `${LCD}/structs/struct/${ids[index]}`,
      )
      if (
        surveyOwner &&
        (row.id !== ids[index] ||
          row.owner !== surveyOwner ||
          attrs.isDestroyed !== false ||
          typeof attrs.isBuilt !== 'boolean' ||
          typeof attrs.isOnline !== 'boolean' ||
          !/^\d+$/.test(String(attrs.health)) ||
          !types.has(row.type))
      )
        throw Error('A machine changed under me.')
      if (attrs.isDestroyed) continue
      const kind = types.get(row.type)
      const draw = !attrs.isBuilt ? kind?.buildDraw : attrs.isOnline ? kind?.passiveDraw : 0
      result[index] = {
        id: row.id,
        name: kind?.class || kind?.type || `Type ${row.type}`,
        type: number(row.type),
        hp: number(attrs.health),
        maxHp: number(kind?.maxHealth),
        online: attrs.isOnline,
        built: attrs.isBuilt,
        ambit: row.operatingAmbit,
        slot: number(row.slot),
        locationId: row.locationId,
        draw: number(draw) / 1000,
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(4, ids.length) }, worker))
  } finally {
    next = ids.length // cancel queued reads if any worker fails
  }
  return result.filter(Boolean)
}

export type VisitorSpace = { count: number; capacity: number; front: string }
type QueueReading = Pick<
  PlanetData['Planet'],
  'status' | 'locationListStart' | 'locationListLast' | 'locationListCount' | 'locationListExtra'
>

// The home fleet occupies no visitor place. An absent or inconsistent
// count means unknown, even when the front of the queue looks empty.
export function visitorSpace(p: QueueReading): VisitorSpace | undefined {
  const integer = (v?: Value) =>
    v !== undefined && /^(0|[1-9]\d*)$/.test(String(v)) && Number.isSafeInteger(+v) ? +v : NaN
  const count = integer(p.locationListCount),
    capacity = 1 + integer(p.locationListExtra)
  const front = p.locationListStart,
    last = p.locationListLast
  if (
    p.status !== 'active' ||
    !Number.isSafeInteger(capacity) ||
    !Number.isSafeInteger(count) ||
    count > capacity
  )
    return
  const fleet = (f?: string) => typeof f === 'string' && /^9-[1-9]\d{0,18}$/.test(f)
  if (
    count === 0
      ? front !== '' || last !== ''
      : !fleet(front) || !fleet(last) || (front === last) !== (count === 1)
  )
    return
  return { count, capacity, front }
}

export async function readVisitorSpace(world: string, host: string) {
  requireId(world, 'planet')
  requireId(host, 'player')
  const { Planet: p } = await get<PlanetData>(LCD + '/structs/planet/' + world)
  return p.id === world && p.owner === host ? visitorSpace(p) : undefined
}

export async function scoutPlanet(planetId: string): Promise<Planet> {
  requireId(planetId, 'planet')
  const data = await get<PlanetData>(`${LCD}/structs/planet/${planetId}`)
  const row = data.Planet
  return {
    id: row.id,
    name: row.name || row.id,
    owner: row.owner,
    sector: number(row.sector),
    status: row.status,
    ore: number(data.gridAttributes.ore),
    maxOre: number(row.maxOre),
    shield: number(data.planetAttributes.planetaryShield),
    visitor: row.locationListStart,
    orbit: visitorSpace(row),
    structs: await readStructs(data),
  }
}

function production({
  progress,
  required,
  online,
  solvedToday,
  hasSolved,
  solvedDay,
  structId,
  activationBlocker,
  submissionBlocker,
  attempt,
}: Production): Production {
  return {
    progress: number(progress),
    required: number(required),
    online,
    solvedToday,
    hasSolved,
    solvedDay,
    structId,
    activationBlocker,
    submissionBlocker,
    attempt,
  }
}

export function readPlayer(playerId: string, options?: { requireKnownOre: boolean }): Promise<Player> {
  return profile(playerId, undefined, options?.requireKnownOre)
}

// One complete, uncached reading for deliberate departure. Do not let
// display defaults, reused machinery or a previous planet authorize it.
type Departure = { planetId: string; fleetId: string; guildId: string; chainId: string }
export function surveyDeparture(playerId: string, from: Departure) {
  return profile(playerId, undefined, true, from)
}
async function profile(
  playerId: string,
  refresh?: ProfileRefresh,
  requireKnownOre = false,
  from?: Departure,
): Promise<Player> {
  requireId(playerId, 'player')
  const observedAt = Date.now()
  const read = from ? request : get
  const {
    Player: row,
    gridAttributes: grid,
    playerInventory,
  } = await read<PlayerData>(`${LCD}/structs/player/${playerId}`)
  if (refresh?.cancelled()) throw new Error('Observation cancelled.')
  if (row.id !== playerId) throw new Error('Unexpected player record.')
  if (from && (row.planetId !== from.planetId || row.fleetId !== from.fleetId || row.guildId !== from.guildId))
    throw Error('My home changed.')
  // A display fallback of zero must never qualify a world for combat.
  if (requireKnownOre) {
    const store = grid?.ore
    if (
      (typeof store !== 'number' && typeof store !== 'string') ||
      !/^(0|[1-9]\d{0,15})$/.test(String(store)) ||
      !Number.isSafeInteger(Number(store))
    )
      throw Error('I cannot verify the ore store.')
  }
  const [planet, fleet, substation, work] = await Promise.all([
    row.planetId ? read<PlanetData>(`${LCD}/structs/planet/${row.planetId}`) : undefined,
    row.fleetId ? read<FleetData>(`${LCD}/structs/fleet/${row.fleetId}`) : undefined,
    row.substationId
      ? read<{ Substation?: { id: string }; gridAttributes: Grid }>(
          `${LCD}/structs/substation/${row.substationId}`,
        )
      : undefined,
    read<WorkData>(`${LCD}/structs/production/player/${playerId}`),
  ])
  const height = number(work.window.height)
  if (
    substation &&
    (substation.Substation?.id !== row.substationId ||
      !Number.isSafeInteger(Number(substation.gridAttributes.connectionCapacity)))
  )
    throw Error('Incomplete supply reading.')
  // A projection is optional. Missing station details must neither invalidate
  // the observed share nor silently turn an unknown cap/load into zero.
  const station = substation?.gridAttributes
  const known = (value: unknown) =>
    (typeof value === 'string' || typeof value === 'number') &&
    /^\d+$/.test(String(value)) &&
    Number.isSafeInteger(Number(value))
  if (
    from &&
    (!planet ||
      !fleet ||
      work.window.chainId !== from.chainId ||
      !known(work.window.height) ||
      height <= 0 ||
      planet.Planet.id !== from.planetId ||
      planet.Planet.owner !== playerId ||
      planet.Planet.status !== 'active' ||
      planet.Planet.locationListStart !== '' ||
      planet.Planet.locationListLast !== '' ||
      !known(planet.Planet.locationListCount) ||
      Number(planet.Planet.locationListCount) !== 0 ||
      !known(planet.gridAttributes.ore) ||
      Number(planet.gridAttributes.ore) !== 0 ||
      !known(planet.Planet.sector) ||
      !known(planet.planetAttributes.planetaryShield) ||
      fleet.Fleet.id !== from.fleetId ||
      fleet.Fleet.owner !== playerId ||
      fleet.Fleet.status !== 'onStation' ||
      fleet.Fleet.locationId !== from.planetId ||
      ![planet.Planet, fleet.Fleet].every((place) =>
        [place.air, place.land, place.water, place.space].every(
          (list) =>
            Array.isArray(list) &&
            list.length <= 4 &&
            list.every((id) => id === '' || /^5-[1-9]\d{0,18}$/.test(id)),
        ),
      ) ||
      (fleet.Fleet.commandStruct !== '' && !/^5-[1-9]\d{0,18}$/.test(fleet.Fleet.commandStruct)) ||
      typeof row.substationId !== 'string' ||
      (row.substationId && !known(substation?.gridAttributes.connectionCapacity)) ||
      ![work.mine, work.refine].every(
        (w) =>
          w.online === false &&
          typeof w.solvedToday === 'boolean' &&
          known(w.progress) &&
          known(w.required) &&
          Number(w.required) > 0,
      ))
  )
    throw Error('I cannot verify this crossing.')
  return {
    id: row.id,
    name: row.name || row.id,
    guildId: row.guildId,
    height,
    productionHeight: height,
    planetId: row.planetId,
    planetName: planet?.Planet.name || row.planetId,
    sector: number(planet?.Planet.sector),
    planetOre: number(planet?.gridAttributes.ore),
    shield: number(planet?.planetAttributes.planetaryShield),
    visitor: planet?.Planet.locationListStart || '',
    fleetId: row.fleetId,
    fleetStatus: fleet?.Fleet.status || '',
    fleetLocation: fleet?.Fleet.locationId || '',
    ore: number(grid.ore),
    alpha: number(playerInventory?.rocks?.amount) / 1e6,
    capacity: (number(grid.capacity) + number(substation?.gridAttributes.connectionCapacity)) / 1000,
    personalCapacity: number(grid.capacity) / 1000,
    substationId: row.substationId,
    supplyShare: number(substation?.gridAttributes.connectionCapacity) / 1000,
    supplyCount: station && known(station.connectionCount) ? Number(station.connectionCount) : undefined,
    supplyLimits:
      station && [station.capacity, station.load, station.connectionCapacityMaximum].every(known)
        ? {
            capacity: Number(station.capacity) / 1000,
            load: Number(station.load) / 1000,
            cap: Number(station.connectionCapacityMaximum) / 1000,
          }
        : undefined,
    deadline: number(work.window.deadline) || undefined,
    windowSeconds: number(work.window.rules?.windowSeconds) || undefined,
    observedAt,
    powerVerified: ['capacity', 'load', 'structsLoad', 'lastAction'].every((key) => known(grid[key])),
    inventoryVerified:
      !!row.planetId &&
      planet?.Planet.id === row.planetId &&
      planet.Planet.owner === row.id &&
      [grid.ore, planet.gridAttributes.ore, playerInventory?.rocks?.amount].every(known) &&
      [work.mine, work.refine].every((w) => known(w.progress) && known(w.required) && Number(w.required) > 0),
    load: (number(grid.load) + number(grid.structsLoad)) / 1000,
    charge: Math.max(0, height - number(grid.lastAction)),
    structs: await readStructs(planet, fleet, refresh, from && playerId),
    mine: production(work.mine),
    refine: production(work.refine),
  }
}

export async function readHead() {
  const { block } = await get<{ block: { header: { height: string; time: string; chain_id: string } } }>(
    LCD + '/cosmos/base/tendermint/v1beta1/blocks/latest',
  )
  return { height: number(block.header.height), time: block.header.time, chainId: block.header.chain_id }
}

// GRASS emits indexed planet activity under structs.planet.{planetId}.{ownerId}.
// playerId is the planet owner, including for actions by a visiting fleet.
export interface GrassEvent {
  category: string
  player_id: string
  planet_id: string
  block_height: Value
  seq: Value
  time: string
  detail?: Record<string, string>
}

export function activity(row: GrassEvent): NetworkEvent | null {
  const d = row.detail || {}
  const structId = d.struct_id || d.defender_struct_id || d.attackerStructId || ''
  const target = row.planet_id
  const status = number(d.status)
  const event = (label: string, detail: string): NetworkEvent => ({
    id: `${target}.${row.seq}.${row.time}`,
    height: number(row.block_height),
    time: row.time,
    label,
    detail,
    playerId: row.player_id === 'noPlayer' ? '' : row.player_id,
    planetId: target,
    structId,
  })
  const location = structId ? `${structId} · ${target}` : target
  switch (row.category) {
    case 'block_raid_start':
      return event(number(d.block_start_raid) ? 'Raid timer started' : 'Raid timer cleared', target)
    case 'raid_status': {
      const status = (d.status || 'detected').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
      return event('Raid signal', `${target} · ${status}`)
    }
    case 'shield_change':
      return event('Shield shift', `${target} · ${d.planetary_shield_old} → ${d.planetary_shield}`)
    case 'fleet_depart':
      return event('Fleet departure', `${d.fleet_id} · ${target}`)
    case 'fleet_arrive':
      return event('Fleet arrival', `${d.fleet_id} · ${target}`)
    case 'struct_health':
      return event('Hull change', `${structId} · ${d.health_old} → ${d.health} HP`)
    case 'struct_attack':
      return event('Weapons fire', location)
    case 'struct_move':
      return event('Struct movement', location)
    case 'struct_defense_add':
      return event('Guard assigned', `${structId} → ${d.protected_struct_id}`)
    case 'struct_defense_remove':
      return event('Guard withdrawn', location)
    case 'struct_status':
      if (status & 32) return event('Struct lost', location)
      if (status & 4) return event('Struct online', location)
      if (status & 2) return event('Struct offline', location)
      return event('Struct materializing', location)
    case 'struct_block_build_start':
      return event('Build cycle', location)
    case 'struct_block_ore_mine_start':
      return event('Mining cycle', location)
    case 'struct_block_ore_refine_start':
      return event('Refining cycle', location)
    default:
      return null
  }
}

// The first sweep establishes a baseline. Later sweeps fill in changes
// missed between stream messages, including when only HTTPS is reachable.
function scan(player: Player, time: string, previous?: Player): NetworkEvent[] {
  const { id: playerId, planetId, height, structs } = player
  const observation = (label: string, detail: string, structId = '') => ({
    id: `scan.${playerId}.${height}.${label}` + (structId ? '.' + structId : ''),
    height,
    time,
    label,
    detail,
    playerId,
    planetId,
    structId,
  })
  if (previous) {
    const updates: NetworkEvent[] = []
    if (previous.planetId !== planetId)
      updates.push(observation('World shift', player.planetName || planetId || 'Unbound'))
    if (previous.visitor !== player.visitor)
      updates.push(observation(player.visitor ? 'Fleet detected' : 'Fleet departed', planetId))
    if (previous.fleetLocation !== player.fleetLocation)
      updates.push(observation('Fleet position', player.fleetLocation || 'In transit'))
    if (previous.shield !== player.shield)
      updates.push(observation('Shield scan', `${previous.shield} → ${player.shield}`))
    if (previous.ore !== player.ore)
      updates.push(observation('Ore reserves', `${previous.ore} → ${player.ore} ore`))
    if (previous.alpha !== player.alpha)
      updates.push(observation('Alpha reserves', `${previous.alpha} → ${player.alpha} g`))
    for (const key of ['mine', 'refine'] as const) {
      const work = player[key]
      if (previous[key].progress !== work.progress || previous[key].solvedToday !== work.solvedToday)
        updates.push(
          observation(
            key === 'mine' ? 'Mining progress' : 'Refining progress',
            `${work.progress} / ${work.required}`,
          ),
        )
    }
    const before = new Map(previous.structs.map((s) => [s.id, s]))
    for (const unit of structs) {
      const old = before.get(unit.id)
      before.delete(unit.id)
      if (!old || old.built !== unit.built || old.online !== unit.online)
        updates.push(
          observation(
            'Struct scan',
            unit.name + (unit.online ? ' online' : unit.built ? ' dormant' : ' forming'),
            unit.id,
          ),
        )
      else if (unit.hp !== old.hp)
        updates.push(observation('Hull scan', `${unit.name} · ${old.hp} → ${unit.hp} HP`, unit.id))
    }
    for (const unit of before.values()) updates.push(observation('Struct unlinked', unit.name, unit.id))
    if (previous.load !== player.load || Math.round(previous.capacity) !== Math.round(player.capacity))
      updates.push(
        observation(
          'Power scan',
          `${player.load.toLocaleString()} / ${Math.round(player.capacity).toLocaleString()} W`,
        ),
      )
    return updates
  }
  const readings = [
    observation('Power scan', `${player.load.toLocaleString()} W · ${playerId}`),
    observation('Planet scan', planetId ? `${planetId} · ${player.planetOre} ore` : 'No homeworld detected'),
    observation(
      'Struct scan',
      structs.length
        ? `${structs.filter((s) => s.online).length} of ${structs.length} online`
        : 'No linked Structs',
    ),
  ]
  const damage = structs.find((s) => s.built && s.hp < s.maxHp)
  if (damage)
    readings.push(observation('Hull damage', `${damage.name} · ${damage.hp}/${damage.maxHp} HP`, damage.id))
  else if (player.fleetId)
    readings.push(observation('Fleet scan', `${player.fleetId} · ${player.fleetLocation || 'In transit'}`))
  else if (planetId) readings.push(observation('Shield scan', `${planetId} · ${player.shield}`))
  else
    readings.push(
      observation(
        'Reserve scan',
        `${player.alpha.toLocaleString(undefined, { maximumFractionDigits: 6 })} g Alpha`,
      ),
    )
  return readings
}

// Public LCD, SN Corp /guild/directory, and /production/player/1-1309,
// captured at block 5,054,153. No session data or wallet addresses retained.
export const initialState: NetworkState = {
  ...observer,
  bodies: {},
  bodyStatus: {},
  status: 'connecting',
  stream: false,
  error: '',
  events: scan(observer.player, observer.time),
}

interface Sensor {
  id: string
  player?: Player
  status: NetworkState['status']
  error: string
  subscriptions: Subscription[]
  dirty: Set<string>
  loading?: Promise<void>
  lastProfile: number
  requestTime: number
  due: number
  fullDue: number
}

function touches(sensor: Sensor, event: NetworkEvent) {
  return (
    event.playerId === sensor.id ||
    (!!event.planetId &&
      (event.planetId === sensor.player?.planetId || event.planetId === sensor.player?.fleetLocation))
  )
}

export function startNetwork(listener: (state: NetworkState) => void, playerId = DEFAULT_PLAYER): Network {
  let state = initialState
  let stopped = false
  let watchingUntil = 0
  let offline = false
  let epoch = 0
  let polling = false
  let guildsDue = 0
  let pollDue = 0
  let height = 0
  let lastAdvance = 0
  let lastStream = 0
  let streamDue = 0
  let connection: NatsConnection | undefined
  let linked = new Set<string>()
  const sensors = new Map<string, Sensor>()
  let seeking: Sensor | undefined
  let focusVersion = 0

  function observe(id: string): Sensor {
    requireId(id, 'player')
    const existing = sensors.get(id)
    if (existing) return existing
    const sensor: Sensor = {
      id,
      status: 'connecting',
      error: '',
      subscriptions: [],
      dirty: new Set(),
      lastProfile: 0,
      requestTime: 0,
      due: 0,
      fullDue: 0,
    }
    sensors.set(id, sensor)
    subscribe(sensor)
    return sensor
  }
  let observerId = playerId
  let primary = observe(observerId)

  function prune() {
    for (const sensor of sensors.values()) {
      if (sensor === primary || sensor === seeking || linked.has(sensor.id)) continue
      sensors.delete(sensor.id)
      sensor.subscriptions.forEach((s) => s.unsubscribe())
    }
    // Public history remains public. Private sweeps disappear when detached.
    state = { ...state, events: state.events.filter((e) => !e.id.startsWith('scan.') || sensors.has(e.playerId)) }
  }

  function emit(changes: Partial<NetworkState> = {}) {
    if (stopped) return
    const bodies: NetworkState['bodies'] = {}
    const bodyStatus: NetworkState['bodyStatus'] = {}
    for (const id of linked) {
      const sensor = sensors.get(id)!
      bodyStatus[id] = sensor.status
      if (sensor.player) bodies[id] = sensor.player
    }
    state = {
      ...state,
      ...changes,
      bodies,
      bodyStatus,
      height: height || initialState.height,
      status: primary.status,
      error: primary.error,
      player: primary.player || initialState.player,
    }
    listener(state)
  }

  // Keep a rolling public feed plus four recent signals from each body.
  // A distant battle should never erase the only evidence of a local event.
  function history(incoming: NetworkEvent[], acquired?: string) {
    const recent = new Map<string, number>()
    const seen = new Set<string>()
    const old = acquired
      ? state.events.filter(
          (e) => !e.id.startsWith('scan.') || (e.playerId !== acquired && sensors.has(e.playerId)),
        )
      : state.events
    return [...incoming, ...old].filter((event, index) => {
      if (seen.has(event.id)) return false
      seen.add(event.id)
      let keep = index < 80
      for (const sensor of sensors.values()) {
        const count = recent.get(sensor.id) || 0
        if (count >= 4 || !touches(sensor, event)) continue
        recent.set(sensor.id, count + 1)
        keep = true
      }
      return keep
    })
  }

  function advance(next: number) {
    if (next <= height) return
    height = next
    lastAdvance = Date.now()
    for (const sensor of sensors.values()) {
      const player = sensor.player
      if (sensor.status === 'live' && player && height > player.height)
        sensor.player = { ...player, charge: player.charge + height - player.height, height }
    }
  }

  function head(next: number, time: string, stream: boolean, chainId = state.chainId) {
    if (!next || !time || next < height || offline || stopped) return
    if (stream) lastStream = Date.now()
    advance(next)
    emit({ time, stream: stream || (state.stream && Date.now() - lastStream < 8000), chainId })
  }

  async function poll() {
    if (polling || Date.now() < pollDue) return
    polling = true
    pollDue = Date.now() + 8000
    try {
      const latest = await readHead()
      head(latest.height, latest.time, false, latest.chainId)
    } catch {
      pollDue = Date.now() + 15_000
    } finally {
      polling = false
    }
  }

  function changed(sensor: Sensor, structId?: string) {
    if (structId) sensor.dirty.add(structId)
    if (sensor.status === 'live' || sensor.loading)
      sensor.due = Math.min(sensor.due, Math.max(Date.now() + 500, sensor.lastProfile + 8000))
  }

  function gridChanged(sensor: Sensor, error: Error | null, message: Msg) {
    if (error || stopped || offline || sensors.get(sensor.id) !== sensor) return
    changed(sensor)
    const player = sensor.player
    if (!player || !message.subject.startsWith('structs.grid.')) return
    try {
      const grid = message.json<{ category: string; object_id: string; value_p: Value }>()
      if (grid.object_id !== sensor.id || grid.category !== 'lastAction') return
      const lastAction = number(grid.value_p)
      if (lastAction > player.height - player.charge) {
        sensor.player = {
          ...player,
          height: Math.max(player.height, lastAction),
          charge: Math.max(0, player.height - lastAction),
        }
        emit()
      }
    } catch {
      // A REST refresh is already scheduled.
    }
  }

  function subscribe(sensor: Sensor) {
    if (!connection || sensor.subscriptions.length) return
    for (const subject of [
      `structs.grid.player.${sensor.id}.>`,
      `structs.grid.player.${sensor.id}`,
      `structs.player.*.${sensor.id}`,
    ]) {
      sensor.subscriptions.push(
        connection.subscribe(subject, {
          callback: (error, message) => gridChanged(sensor, error, message),
        }),
      )
    }
  }

  // One queue for the whole mind. Even a cold start with many bodies never
  // runs more than two profile sweeps (at most eight hull reads) at once.
  let reading = 0
  const waiting: Array<() => void> = []
  async function sweep(sensor: Sensor) {
    const generation = epoch
    const cancelled = () => stopped || generation !== epoch || sensors.get(sensor.id) !== sensor
    if (reading < 2) reading++
    else await new Promise<void>((ready) => waiting.push(ready))
    try {
      if (cancelled()) throw new Error('Observation cancelled.')
      const { player, id } = sensor
      const now = Date.now()
      sensor.requestTime = now
      const full = !player || !state.stream || now >= sensor.fullDue
      const reuse = full
        ? undefined
        : new Map(player.structs.filter((s) => !sensor.dirty.has(s.id)).map((s) => [s.id, s]))
      sensor.dirty.clear()
      if (full) sensor.fullDue = now + 90_000
      sensor.due = sensor.fullDue
      const next = await profile(id, { reuse, cancelled })
      if (cancelled()) throw new Error('Observation cancelled.')
      if (!next.height) throw new Error('Incomplete cycle reading.')
      sensor.lastProfile = Date.now()
      const previous = sensor.player
      const lastAction = Math.max(next.height - next.charge, previous ? previous.height - previous.charge : 0)
      advance(next.height)
      const at = Math.max(height, lastAction)
      sensor.player = { ...next, charge: at - lastAction, height: at }
      const stalled = sensor.lastProfile - lastAdvance > 20_000
      if (stalled) sensor.due = sensor.lastProfile + 20_000
      sensor.status = stalled ? 'stale' : 'live'
      sensor.error = stalled ? 'Waiting for the next cycle.' : ''
      const readings = scan(sensor.player, new Date().toISOString(), previous)
      emit(readings.length ? { events: history(readings, previous ? undefined : id) } : {})
    } catch (error) {
      if (!cancelled()) {
        sensor.fullDue = 0
        sensor.due = Date.now() + 20_000
        sensor.status = sensor.player ? 'stale' : 'offline'
        sensor.error = error instanceof Error ? error.message : 'Unable to synchronize.'
        emit()
      }
      throw error
    } finally {
      const next = waiting.shift()
      if (next) next()
      else reading--
    }
  }

  function load(sensor: Sensor) {
    return (sensor.loading ??= sweep(sensor).finally(() => {
      sensor.loading = undefined
    }))
  }

  function receive(error: Error | null, message: Msg) {
    if (error || stopped || offline) return
    try {
      if (message.subject === 'consensus') {
        const block = message.json<{ height: Value; updated_at: string }>()
        head(number(block.height), block.updated_at, true)
        return
      }
      const event = activity(message.json<GrassEvent>())
      if (!event || state.events.some((item) => item.id === event.id)) return
      for (const sensor of sensors.values()) if (touches(sensor, event)) changed(sensor, event.structId)
      emit({ events: history([event]) })
    } catch {
      // An unrecognized frame must not disconnect the other subscriptions.
    }
  }

  async function listen() {
    streamDue = Infinity
    try {
      const { wsconnect } = await import('@nats-io/nats-core')
      if (stopped) return
      const socket = await wsconnect({ servers: GRASS, timeout: 6000, reconnect: false, pingInterval: 15000 })
      if (stopped) return void socket.close()
      connection = socket
      for (const subject of ['consensus', 'structs.planet.*.*']) socket.subscribe(subject, { callback: receive })
      for (const sensor of sensors.values()) subscribe(sensor)
      await socket.closed()
    } catch {
      // Networks that block port 1443 can still play via HTTPS.
    } finally {
      connection = undefined
      for (const sensor of sensors.values()) {
        sensor.subscriptions = []
        sensor.due = Math.min(sensor.due, Date.now() + 30_000)
        sensor.fullDue = 0
      }
      streamDue = Date.now() + 30_000
      emit({ stream: false })
    }
  }

  function tick(force = false) {
    if (stopped || offline) return
    const now = Date.now()
    const hidden = !force && globalThis.document?.hidden && now >= watchingUntil
    if (!hidden && now >= streamDue) void listen()
    if (!hidden && now - lastStream > 8000) void poll()
    const lostStream = state.stream && now - lastStream > 8000
    let stale = false
    for (const sensor of sensors.values()) {
      if (sensor.status === 'live' && (now - lastAdvance > 20_000 || now - sensor.lastProfile > 110_000)) {
        sensor.due = sensor.fullDue = 0
        sensor.status = 'stale'
        sensor.error = 'Waiting for the next cycle.'
        stale = true
      }
      if ((!state.stream || lostStream) && sensor.status === 'live')
        sensor.due = Math.min(sensor.due, sensor.lastProfile + 45_000)
      if (!hidden && !sensor.loading && now >= sensor.due && now - sensor.requestTime >= 1500)
        void load(sensor).catch(() => {})
    }
    if (stale || lostStream) emit(lostStream ? { stream: false } : {})
    if (!hidden && now >= guildsDue) {
      guildsDue = now + 300_000
      void readGuilds()
        .then((guilds) => emit({ guilds }))
        .catch(() => {
          guildsDue = Date.now() + 60_000
        })
    }
  }

  function refresh(id?: string) {
    for (const sensor of sensors.values()) if (!id || id === sensor.id) sensor.due = sensor.fullDue = 0
    tick(true)
  }

  function disconnected() {
    offline = true
    epoch++
    lastStream = 0
    for (const sensor of sensors.values()) {
      sensor.status = sensor.player ? 'stale' : 'offline'
      sensor.error = 'Signal lost.'
    }
    emit({ stream: false })
  }
  function reconnect() {
    offline = false
    pollDue = 0
    refresh()
  }
  const visible = () => tick()
  const timer = setInterval(tick, 3000)
  globalThis.addEventListener?.('online', reconnect)
  globalThis.addEventListener?.('offline', disconnected)
  globalThis.document?.addEventListener('visibilitychange', visible)
  listener(state)
  queueMicrotask(() => tick())
  return {
    watchUntil(until) {
      watchingUntil = until
    },
    watchBodies(ids) {
      if (stopped) return
      const next = new Set(ids)
      if (next.size === linked.size && [...next].every((id) => linked.has(id))) return
      for (const id of next) requireId(id, 'player')
      for (const id of next) observe(id)
      // Suspend the observer while inhabiting a body. An explicit public
      // focus can still run alongside the collective without displacing it.
      if (!next.size) primary = observe(observerId)
      else if (!linked.size || linked.has(primary.id)) primary = observe(ids[0])
      linked = next
      prune()
      emit()
      tick(true)
    },
    async focus(id) {
      if (stopped || offline) throw new Error('Signal lost.')
      const target = observe(id)
      const request = ++focusVersion
      seeking = target
      prune()
      try {
        if (target.status !== 'live') await load(target)
        if (stopped || request !== focusVersion) throw new Error('Observation cancelled.')
        observerId = id
        primary = target
      } finally {
        if (request === focusVersion) {
          seeking = undefined
          prune()
          emit()
        }
      }
    },
    refresh,
    stop() {
      stopped = true
      clearInterval(timer)
      globalThis.removeEventListener?.('online', reconnect)
      globalThis.removeEventListener?.('offline', disconnected)
      globalThis.document?.removeEventListener('visibilitychange', visible)
      void connection?.close()
    },
  }
}
