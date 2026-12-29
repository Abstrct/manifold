// Three controlled synthetic hands sharing an explicit exercise branch.
// The third is a standing guard. The first has the only line to Fane.
export function scenario(now = Date.now()) {
  const bodies = ['Opal', 'Kestrel', 'Juniper'].map((name, i) => {
    const n = 11 + i
    return {
      id: '1-' + n,
      guildId: '0-1',
      planetId: '2-' + n,
      fleetId: '9-' + n,
      substationId: '4-7',
      name,
      planetName: name,
      sector: 91,
      visitor: '',
      ore: i === 2 ? 1 : 0,
      planetOre: 5,
      shield: 25,
      fleetLocation: '2-' + n,
      fleetStatus: 'onStation',
      powerVerified: true,
      inventoryVerified: true,
      capacity: 1100,
      load: 75,
      supplyShare: 1100,
      supplyCount: 3,
      charge: 7,
      height: 2000,
      observedAt: now,
      mine: { required: 3, progress: 0, online: false, solvedToday: false },
      refine: { required: 6, progress: 0, online: false, solvedToday: false },
      structs: [{ type: 1, id: '5-' + n, hp: 5, maxHp: 5, locationId: '9-' + n, built: true, online: true }],
    }
  })
  const identities = bodies.map((p) => ({
    playerId: p.id,
    guildId: p.guildId,
    planetId: p.planetId,
    address: 'inert-' + p.id,
    wallet: 'guest',
    permissions: '8388609',
  }))
  const m = {
    state: {
      player: bodies[0],
      bodies: Object.fromEntries(bodies.map((p) => [p.id, p])),
      bodyStatus: Object.fromEntries(bodies.map((p) => [p.id, 'live'])),
      height: 2000,
      time: new Date(now).toISOString(),
      chainId: 'inert-pack',
    },
    identities,
    bodies,
    own: true,
    preview: false,
    memories: [],
    tasks: {},
    assembly: { frames: [] },
    sortie: {},
    afterTurn: {},
    duties: {
      plans: {},
      current() {
        return this
      },
    },
    conductor: {
      active: false,
      current() {
        return this
      },
      outstanding: () => false,
      shift: { active: false },
    },
    hearing: { active: false, mix: { mono: false, pitch: 1, width: 1, level: 0.5 }, relayGate: { blocked: 0 } },
    notify: () => {},
    save: () => {},
    refresh: () => {},
    open: () => {},
  }
  const targets = ['Weft', 'Fane'].map((name, i) => ({
    planetId: '2-' + (71 + i),
    ownerId: '1-' + (71 + i),
    name,
    guildId: '0-9',
    score: 0,
    risk: 0,
    reason: '',
    ore: i === 0 ? 9 : 4,
    away: true,
    shield: 25,
    cannons: 0,
    escorts: 0,
    observedAt: now,
    guarded: false,
    occupied: false,
  }))
  const b = {
    m,
    linked: true,
    hands: bodies.map((p, slot) => ({ id: p.id, slot, reserved: 0, name: p.name })),
    choice: { drive: 'Dominate', observeOnly: false, plan: { risk: 36, minOre: 2, reserve: 125 } },
    self: { purpose: 'garden', roles: { '1-13': 'guard' } },
  }
  const pledge = {
    id: 'one-watch',
    role: 'One relief window',
    watts: 0,
    guildId: '0-1',
    playerId: bodies[0].id,
    target: '1-28',
    createdAt: now - 1000,
    expiresAt: now + 200000,
    rehearsal: false,
  }
  return { b, m, bodies, targets, pledge }
}
export function seed(controller, targets) {
  for (let i = 0; i < 3; i++)
    controller.fleets['1-' + (11 + i)] = {
      enabled: false,
      phase: 'idle',
      reason: '',
      targets: targets.slice(0, i === 0 ? 2 : i === 1 ? 1 : 0),
    }
}
