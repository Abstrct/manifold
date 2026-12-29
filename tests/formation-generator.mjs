// Synthetic records for a single active machine with several contributing
// addresses. No local signers or reading of actual holdings.
export const generators = [500, 10000, 100000].map((watts, index) => ({
  id: String(index + 20),
  buildDraw: String(watts * 1000),
  passiveDraw: String(watts * 1000),
  buildLimit: '1',
  buildCharge: '1',
  activateCharge: '2',
  generatingRate: String([2, 5, 10][index]),
}))

export function generator(
  { p, rig },
  { type = 20, fuels = [250000, 750000], rates = [], payer = 0, share = 575, other = 0 } = {},
) {
  const design = generators[type - 20]
  const rate = Number(design.generatingRate)
  const personal = other + fuels.reduce((sum, fuel, i) => sum + ((rates[i] ?? rate) * fuel) / 1000, 0)
  const local = (i) => 'structs1' + String(i).padStart(38, 'a')
  const vault = { ownerId: p.id, address: local(payer), provisioned: true }
  Object.assign(rig, {
    type,
    name: 'Field Generator',
    draw: Number(design.passiveDraw) / 1000,
    online: true,
    built: true,
  })
  p.structs.push(rig)
  Object.assign(p, {
    substationId: '4-7',
    personalCapacity: personal,
    supplyShare: share,
    capacity: personal + share,
    alpha: 1,
    load: p.load + rig.draw,
  })
  const page = {
    Infusion: fuels.map((n, i) => ({
      address: local(i),
      ownerId: i ? '' : p.id,
      playerId: p.id,
      generatorDisabled: false,
      destinationType: 'struct',
      destinationId: rig.id,
      commission: '0.000000000000000000',
      ratio: String(rates[i] ?? rate),
      fuel: String(n),
      power: String(n * (rates[i] ?? rate)),
      defusing: '0',
    })),
    pagination: { next_key: null, total: '0' },
    status: [],
  }
  const machine = {
    Struct: {
      id: rig.id,
      type: String(type),
      owner: p.id,
      operatingAmbit: rig.ambit,
      slot: String(rig.slot),
      locationId: p.planetId,
      locationType: 'planet',
    },
    structAttributes: { health: '2', isBuilt: true, isDestroyed: false, isOnline: true },
  }
  const owner = {
    Player: {
      id: p.id,
      guildId: p.guildId,
      fleetId: p.fleetId,
      planetId: p.planetId,
      substationId: p.substationId,
    },
    gridAttributes: {
      capacity: String(Math.round(personal * 1000)),
      load: '25000',
      structsLoad: String((p.load - 25) * 1000),
    },
  }
  const station = {
    Substation: { id: p.substationId },
    gridAttributes: { connectionCapacity: String(Math.round(share * 1000)) },
  }
  const planet = {
    Planet: {
      id: p.planetId,
      owner: p.id,
      status: 'active',
      land: [rig.id, '', '', ''],
      locationListStart: '',
      locationListCount: '0',
    },
  }
  const fleet = {
    Fleet: { id: p.fleetId, owner: p.id, locationId: p.planetId, status: 'onStation' },
  }
  const routes = {
    ['infusion_by_destination/' + rig.id + '?pagination.limit=1000']: page,
    ['vault/' + p.id]: vault,
    ['struct/' + rig.id]: machine,
    ['player/' + p.id]: owner,
    ['substation/' + p.substationId]: station,
    ['planet/' + p.planetId]: planet,
    ['fleet/' + p.fleetId]: fleet,
  }
  const answer = (url) => {
    const target = routes[url.split('/structs/')[1]]
    if (!target) throw Error('Unexpected read')
    return Response.json(target)
  }
  return { rate, page, machine, owner, station, planet, fleet, vault, answer }
}
