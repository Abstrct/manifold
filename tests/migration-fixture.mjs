import { scenario } from './formation-fixture.mjs'
export function home(now = Date.now()) {
  const source = scenario(now)
  const { p, rig, m, owner } = source
  Object.assign(p, {
    planetName: 'Ardent',
    sector: 377,
    planetOre: 0,
    ore: 2,
    alpha: 1.75,
    shield: 8,
    inventoryVerified: true,
    productionHeight: p.height,
    substationId: '',
  })
  p.structs.push(
    { ...rig, built: true, draw: 0 },
    { ...rig, built: true, type: 15, name: 'Ore Refinery', slot: 2, id: '5-21', draw: 0 },
  )
  const planet = {
    id: p.planetId,
    name: p.planetName,
    owner: p.id,
    sector: p.sector,
    ore: 0,
    maxOre: 5,
    shield: 8,
    visitor: '',
    status: 'active',
    structs: p.structs.slice(1),
  }
  Object.assign(owner, { wallet: 'guest', planetId: p.planetId, fleetId: p.fleetId })
  Object.assign(m.state, { status: 'live', events: [], bodies: { [p.id]: p } })
  Object.assign(m.conductor, { shift: { active: false } })
  Object.assign(m, {
    scoped: p.id,
    distributed: true,
    chronicle: { records: [], places: [] },
    hearing: {
      active: false,
      mix: { level: 0.45, still: false, pitch: 1, mono: false, width: 1 },
      relayGate: { speaking: false, blocked: 0 },
    },
  })
  return { ...source, planet }
}

export function arrive(p, at = Date.now() + 1) {
  return {
    ...p,
    planetId: '2-99',
    planetName: 'Morrow',
    sector: 804,
    height: p.height + 3,
    productionHeight: p.height + 3,
    fleetLocation: '2-99',
    planetOre: 5,
    ore: 2,
    observedAt: at,
    structs: [p.structs[0]],
    capacity: 875,
  }
}
export function readings(p, planet, chainId) {
  const structs = p.structs.map((u) => [
    'struct/' + u.id,
    {
      Struct: {
        id: u.id,
        type: String(u.type),
        owner: p.id,
        locationId: u.locationId,
        operatingAmbit: u.ambit,
        slot: String(u.slot),
      },
      structAttributes: { health: String(u.hp), isOnline: u.online, isBuilt: u.built, isDestroyed: false },
    },
  ])
  const positions = { air: [], land: [], water: [], space: [] }
  return Object.fromEntries([
    [
      'player/' + p.id,
      {
        Player: {
          id: p.id,
          name: p.name,
          planetId: p.planetId,
          guildId: p.guildId,
          fleetId: p.fleetId,
          substationId: '',
        },
        gridAttributes: {
          capacity: String(p.capacity * 1000),
          load: '25000',
          structsLoad: '50000',
          ore: String(p.ore),
          lastAction: '226',
        },
        playerInventory: { rocks: { amount: String(p.alpha * 1e6) } },
      },
    ],
    [
      'planet/' + p.planetId,
      {
        Planet: {
          ...positions,
          land: ['5-19', '', '5-21', ''],
          id: p.planetId,
          name: planet.name,
          sector: planet.sector,
          status: 'active',
          owner: p.id,
          maxOre: '5',
          locationListStart: '',
          locationListLast: '',
          locationListCount: '0',
        },
        planetAttributes: { planetaryShield: 8 },
        gridAttributes: { ore: '0' },
      },
    ],
    [
      'fleet/' + p.fleetId,
      {
        Fleet: {
          ...positions,
          id: p.fleetId,
          owner: p.id,
          commandStruct: '5-7',
          locationId: p.planetId,
          status: 'onStation',
        },
      },
    ],
    [
      'production/player/' + p.id,
      {
        window: { chainId, height: p.height, deadline: p.deadline, rules: { windowSeconds: 86400 } },
        mine: { ...p.mine },
        refine: { ...p.refine },
      },
    ],
    ...structs,
  ])
}
