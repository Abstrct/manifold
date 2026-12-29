import { scenario } from './predation-pack-fixture.mjs'

// Entirely inert roster. The stamp recorder verifies only exact fixtures
// previously approved by the two synthetic hosts. There are no credentials.
export function garden(clock = Date.now) {
  const hands = scenario(clock())
  const guest = hands.bodies
  const hosts = ['Fog', 'Foam'].map((name, i) => ({
    ...structuredClone(guest[0]),
    id: '1-' + (21 + i),
    name,
    planetName: name,
    guildId: '0-2',
    fleetId: '9-' + (21 + i),
    planetId: '2-' + (21 + i),
    fleetLocation: '2-' + (21 + i),
    substationId: '4-9',
  }))
  const all = [...hosts, ...guest]
  const ids = all.map((p) => p.id)
  const approvals = []
  const events = [],
    attempts = [],
    arrivals = new Map()
  let tick = 2000
  function owner(p) {
    return {
      playerId: p.id,
      guildId: p.guildId,
      planetId: p.planetId,
      fleetId: p.fleetId,
      wallet: 'guest',
      permissions: '8388609',
      address: 'fixture.' + p.id.slice(2),
    }
  }
  for (const p of all) {
    const n = p.id.slice(2)
    p.structs = [
      {
        ...p.structs[0],
        id: '5-' + n,
        hp: 6,
        maxHp: 6,
        name: 'Command Ship',
        locationId: p.fleetId,
        ambit: 'land',
      },
      { type: 14, id: '5-9' + n, hp: 6, online: false, built: true, name: 'Extractor', locationId: p.planetId },
    ]
  }
  function mind(bodies) {
    const m = {
      ...hands.m,
      identity: owner(bodies[0]),
      identities: bodies.map(owner),
      bodies,
      protection() {
        return this.memories
      },
      state: {
        ...hands.m.state,
        bodies: Object.fromEntries(bodies.map((p) => [p.id, p])),
        player: bodies[0],
        bodyStatus: Object.fromEntries(bodies.map((p) => [p.id, 'live'])),
      },
      campaign: {
        warRow: () => ({}),
        records: [],
        lessons: [],
        readGuarded: () => [],
        fleets: {},
        safeguards: { limit: 2 },
        belief: () => ({ available: 2 }),
        policy: () => ({ risk: 40, yieldBias: 55, minOre: 1, reserveWatts: 60 }),
      },
    }
    return { ...hands.b, m, hands: bodies.map((p, slot) => ({ id: p.id, slot, name: p.name })) }
  }
  const guestMind = mind(guest),
    hostMind = mind(hosts)
  function at(n = tick) {
    tick = n
    for (const p of all) {
      p.observedAt = clock()
      p.height = tick
    }
    for (const b of [guestMind, hostMind]) {
      b.m.state.height = tick
      b.m.state.time = new Date(clock()).toISOString()
    }
  }
  function setup(local, b) {
    local.setItem('echo.active', '"linked"')
    local.setItem('echo.bodyBearings', JSON.stringify(b.hands.map((h) => h.id)))
  }
  function body(id) {
    const p = all.find((v) => v.id === id)
    if (!p) throw Error('Wrong hand')
    return p
  }
  function byAddress(a) {
    return body('1-' + a.split('.')[1])
  }
  function publicLabel(n) {
    const arr = new Uint8Array(33)
    arr[0] = 2
    arr[32] = Number(n)
    return arr
  }
  const api = {
    ids,
    guest,
    hosts,
    guestMind,
    hostMind,
    events,
    attempts,
    approvals,
    arrivals,
    all,
    setup,
    at,
    addressFor: (k) => 'fixture.' + k[32],
    loadGuest: async (a) => ({ playerId: byAddress(a).id, pubkey: publicLabel(a.split('.')[1]) }),
    identify: async (_, a) => owner(byAddress(a)),
    signText: async (address, text) => {
      approvals.push({ address, text })
      return approvals.length.toString(16).padStart(128, '0')
    },
    verify(sig, text, key) {
      const proof = approvals[sig[63] - 1]
      return proof && proof.text === new TextDecoder().decode(text) && proof.address === api.addressFor(key)
    },
    readPlayer: async (id, opt) => {
      if (!opt?.requireKnownOre) throw Error('Unbounded reading')
      const p = structuredClone(body(id))
      p.observedAt = clock()
      return p
    },
    async get(path, signal) {
      signal.throwIfAborted()
      if (path.includes('blocks/latest'))
        return {
          block: {
            header: { height: String(tick), chain_id: 'inert-pack', time: new Date(clock()).toISOString() },
          },
        }
      const [, service, kind, token, what] = path.split('/')
      if (service !== 'structs') throw Error('Off course')
      const key = token === 'raid' ? what : token
      const p = body('1-' + key.slice(2))
      const o = all.find((a) => a.visitor === p.fleetId)
      switch (kind) {
        case 'player':
          return {
            Player: { id: p.id, fleetId: p.fleetId, guildId: p.guildId, planetId: p.planetId },
            gridAttributes: { ore: String(p.ore) },
          }
        case 'planet':
          return {
            Planet: {
              id: p.planetId,
              owner: p.id,
              status: 'active',
              locationListStart: p.visitor,
              locationListLast: p.visitor,
              locationListCount: p.visitor ? '1' : '0',
              locationListExtra: '0',
            },
            planetAttributes: {
              blockRaiderArrived: String(arrivals.get(p.id) || 0),
              planetaryShield: String(p.shield),
            },
          }
        case 'fleet':
          return {
            Fleet: {
              id: p.fleetId,
              owner: p.id,
              status: p.fleetStatus,
              locationId: p.fleetLocation,
              commandStruct: p.structs[0].id,
              locationListBackward: '',
              locationListForward: '',
            },
          }
        case 'struct':
          return {
            Struct: { type: '1', id: p.structs[0].id, owner: p.id, locationType: 'fleet', locationId: p.fleetId },
            structAttributes: { isBuilt: true, isDestroyed: false, isOnline: p.structs[0].online },
          }
        case 'work':
          return {
            category: 'raid',
            objectId: p.fleetId,
            planetId: o.planetId,
            proofVersion: 1,
            status: o.structs[0].online ? 'closed' : 'waiting',
            firstLegalHeight: String(tick + 10),
            height: String(tick),
          }
      }
      throw Error('Unknown fixture')
    },
    move(i, home = false) {
      const p = guest[i],
        h = hosts[i]
      at(tick + 1)
      p.fleetLocation = home ? p.planetId : h.planetId
      p.fleetStatus = home ? 'onStation' : 'away'
      h.visitor = home ? '' : p.fleetId
      if (!home) arrivals.set(h.id, tick)
    },
    async submit(id, order, opts) {
      if (order.kind !== 'move' || !opts.stillAuthorized) throw Error('Unexpected command')
      const i = guest.findIndex((g) => g.id === id)
      if (i < 0 || i > 1) throw Error('Unexpected hand')
      const home = !!order.relief
      if (order.planetId !== (home ? guest[i].planetId : hosts[i].planetId)) throw Error('Unexpected destination')
      const check = () => {
        if (opts.signal.aborted || !opts.stillAuthorized()) throw Error('Held')
      }
      attempts.push({ id, order })
      check()
      if (api.wait) await api.wait(i, home)
      if (!home && !(await opts.recheckPosition('afterSimulation'))) throw Error('Did not rendezvous')
      if (api.late) await api.late(i, home)
      check()
      events.push({ id, order })
      if (api.result) return api.result(i, home)
      return { status: 'confirmed', height: tick + i + 1 }
    },
  }
  at()
  return api
}
