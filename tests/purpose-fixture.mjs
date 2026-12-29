// Two synthetic samples go through the actual Dream recorder and its
// decoder. Only in-memory, invented bodies reach this fixture.
export function body(slot, at, options = {}) {
  const { mine = false, refine = false, low = 620, ore = 1, alpha = 0, unknown = false } = options
  const home = '2-' + (slot + 1)
  const cycle = (kind, solvedToday) => ({
    progress: Number(solvedToday),
    required: kind === 'mine' ? 3 : 6,
    solvedToday,
    structId: '5-' + (2 * slot + (kind === 'mine' ? 1 : 2)),
    online: true,
  })
  const p = {
    id: '1-' + (slot + 1),
    name: ['Aster', 'Kite', 'Snow'][slot] || 'Hand ' + (slot + 1),
    planetId: home,
    observedAt: at,
    planetOre: 5,
    ore,
    alpha,
    inventoryVerified: true,
    powerVerified: !unknown,
    mine: cycle('mine', mine),
    refine: cycle('refine', refine),
    visitor: '',
    fleetId: '9-' + (slot + 1),
    fleetStatus: 'onStation',
    fleetLocation: home,
    capacity: 2000,
    load: 2000 - low,
    deadline: Math.floor(at / 1000) + 3200,
    windowSeconds: 86400,
    height: 505,
    productionHeight: 505,
  }
  p.structs = [p.mine, p.refine].map((r, i) => ({
    id: r.structId,
    name: 'Rig',
    type: 14 + i,
    built: true,
    hp: 4,
    maxHp: 4,
    online: true,
    locationId: home,
  }))
  return p
}
export function dream(recorder, started, changes, options = {}) {
  const { working = true, interrupt = false, task = false } = options
  const state = (after) => {
    const bodies = changes.map((patch, i) => {
      const p = body(i, started + (after ? 4900 : -100), after ? patch : { low: 975 })
      p.height = after ? 506 : 505
      p.productionHeight = p.height
      p.deadline = Math.floor(started / 1000) + 4000
      return p
    })
    return {
      bodies,
      identities: bodies.map((p) => ({ playerId: p.id })),
      preview: false,
      chronicle: { records: [] },
      memories: [],
      tasks: task && after ? { '1-1': { name: 'Extracting ore' } } : {},
      state: {
        player: bodies[0],
        bodies: Object.fromEntries(bodies.map((p) => [p.id, p])),
        bodyStatus: Object.fromEntries(bodies.map((p, i) => [p.id, after && changes[i].gap ? 'stale' : 'live'])),
      },
    }
  }
  const opened = recorder.beginDream(state(false), started, started + 60000, working)
  const seen = recorder.observeDream(opened, state(true), started + 5000)
  const closed = recorder.endDream(seen, started + 5000, interrupt)
  const saved = recorder.restoreDream(JSON.parse(JSON.stringify(closed)))
  if (!saved) throw Error('Invalid fixture')
  return saved
}
