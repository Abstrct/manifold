// Inert synthetic bodies and a deliberately asymmetric hull. Both UI and
// model tests use the same milliwatt costs as the test catalogue.
export const catalogue = [
  ['1', 50000, 50000, 2, 1],
  ['8', 60000, 75000, 3, 0],
  ['14', 500000, 500000, 2, 1],
  ['15', 500000, 500000, 2, 1],
  ['18', 750000, 750000, 4, 0],
].map(([id, buildDraw, passiveDraw, buildCharge, buildLimit]) => ({
  id,
  buildDraw: String(buildDraw),
  passiveDraw: String(passiveDraw),
  buildCharge: String(buildCharge),
  buildLimit: String(buildLimit),
  activateCharge: '2',
}))
export function scenario(now = Date.now()) {
  const p = {
    id: '1-7',
    name: 'Levee',
    guildId: '0-1',
    planetId: '2-7',
    fleetId: '9-7',
    fleetStatus: 'onStation',
    fleetLocation: '2-7',
    height: 230,
    capacity: 820,
    load: 75,
    charge: 4,
    observedAt: now,
    powerVerified: true,
    visitor: '',
    ore: 2,
    planetOre: 5,
    deadline: Math.ceil(now / 1000) + 5000,
    windowSeconds: 86400,
    structs: [
      {
        id: '5-7',
        name: 'Command Ship',
        type: 1,
        locationId: '9-7',
        ambit: 'land',
        slot: 0,
        hp: 3,
        maxHp: 3,
        draw: 50,
        online: true,
        built: true,
      },
    ],
    mine: { online: false, progress: 0, solvedToday: false, required: 3 },
    refine: { online: false, progress: 0, solvedToday: false, required: 5 },
  }
  const owner = { playerId: p.id, guildId: p.guildId, address: 'local-only', permissions: '33554431' }
  const frame = {
    id: '5-19',
    name: 'Ore Extractor',
    owner: { id: p.id, planetId: p.planetId, name: p.name },
    start: 150,
    ready: 225,
  }
  const rig = {
    id: frame.id,
    type: 14,
    locationId: p.planetId,
    name: frame.name,
    ambit: 'land',
    slot: 0,
    built: false,
    online: false,
    draw: 500,
    hp: 2,
    maxHp: 2,
  }
  const pledge = {
    playerId: p.id,
    guildId: p.guildId,
    id: 'isolated',
    target: p.planetId,
    role: 'Stabilize power',
    watts: 45,
    createdAt: now - 1,
    expiresAt: now + 500000,
    rehearsal: false,
  }
  const m = {
    state: {
      time: new Date(now).toISOString(),
      chainId: 'inert',
      height: 230,
      player: p,
      bodies: { [p.id]: p },
      bodyStatus: { [p.id]: 'live' },
    },
    own: true,
    preview: false,
    identity: owner,
    identities: [owner],
    distributed: false,
    bodies: [p],
    conductor: {
      options: { reserve: 25 },
      rows: [{ id: p.id, phase: 'ready' }],
      generation: 0,
      active: false,
      current() {
        return { generation: this.generation, active: this.active }
      },
      outstanding: () => false,
    },
    afterTurn: {},
    campaign: { fleets: {}, policy: () => ({ reserveWatts: 125 }) },
    duties: {
      plans: {},
      current() {
        return { plans: this.plans }
      },
    },
    sortie: {},
    assembly: { frames: [], here: [] },
    memories: [],
    tasks: {},
    task: null,
    save() {},
    notify() {},
    open() {},
    refresh() {},
    go() {},
    issue() {
      throw Error('No automatic commands')
    },
  }
  return { m, p, owner, frame, rig, pledge }
}
