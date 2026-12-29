// Invented room state shared by model and browser checks. No request adapters,
// local records or game credentials. The only active task is on the second hand.
export function firstGuildWorld(o = {}) {
  const now = o.now ?? Date.UTC(2026, 11, 29, 12)
  const today = Math.floor(now / 86400000)
  const count = o.count ?? 2
  const identities = [],
    hands = [],
    bodies = {},
    bodyStatus = {},
    tasks = {}
  const kind = o.kind || 'mine'
  const height = o.height ?? 250
  for (let slot = 0; slot < count; slot++) {
    const name = ['Wren', 'Thorn', 'Kite'][slot] || 'Vale ' + slot
    const id = '1-' + (slot + 1)
    const planetId = '2-' + (slot + 8)
    const guildId = slot ? '0-1' : '0-5'
    const active = slot === (o.active ?? 1)
    const credit = active && o.credit
    const working = active && !credit && !o.wait
    function rig(k) {
      const required = k === 'mine' ? 3 : 6
      const step = k === kind && active ? (o.step ?? 0) : 0
      const got = !!(k === kind && credit)
      const progress = got ? (step + 1) % required : step
      return {
        progress,
        required,
        online: !!(k === kind && working),
        structId: '5-' + (slot * 100 + (k === 'mine' ? 14 : 15)),
        hasSolved: got || !!step,
        solvedToday: got,
        solvedDay: got ? String(today) : step ? String(today - 1) : '0',
      }
    }
    const mine = rig('mine'),
      refine = rig('refine')
    const reward = credit && !o.noGain && !(kind === 'mine' ? mine : refine).progress
    const p = {
      id,
      name,
      planetName: name,
      planetId,
      guildId,
      observedAt: o.observedAt ?? now - 500,
      inventoryVerified: true,
      powerVerified: true,
      capacity: 2400,
      load: 575,
      ore: reward ? (kind === 'mine' ? 2 : 0) : 1,
      planetOre: reward && kind === 'mine' ? 7 : 8,
      alpha: reward && kind === 'refine' ? 1 : 0,
      height,
      productionHeight: height,
      deadline: (today + 1) * 86400,
      windowSeconds: 86400,
      mine,
      refine,
      structs: [mine, refine].map((s, i) => ({
        id: s.structId,
        type: i + 14,
        name: i ? 'Refinery' : 'Extractor',
        hp: 4,
        maxHp: 4,
        locationId: planetId,
        online: s.online,
        built: true,
      })),
    }
    if (working)
      tasks[id] = {
        owner: { id, name, planetId },
        name: kind === 'mine' ? 'Extracting ore' : 'Refining ore',
        attempts: 4,
      }
    bodies[id] = p
    bodyStatus[id] = 'live'
    identities.push({ playerId: id, wallet: 'guest', guildId, address: 'never-copy-this' })
    hands.push({
      id,
      name,
      body: p,
      slot,
      task: tasks[id]?.name,
      status: working ? 'working' : 'resting',
      pressure: 0.1,
      free: 1825,
      reserved: 0,
    })
  }
  const m = {
    state: {
      time: new Date(now).toISOString(),
      height,
      player: hands[0].body,
      bodies,
      bodyStatus,
      chainId: 'trial',
    },
    identities,
    tasks,
    own: true,
    preview: false,
    conductor: { active: false, shift: { active: false } },
    assembly: { frames: [] },
    campaign: { fleets: {} },
    sortie: {},
    duties: { active: 0 },
  }
  return {
    m,
    hands,
    linked: true,
    now,
    attention: { sense: 'whole', id: o.focus },
    choice: { drive: 'Consume' },
    vital: { total: count },
  }
}
