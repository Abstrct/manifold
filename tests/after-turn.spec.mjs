// Real EnergyDuties → AfterTurn → Instinct. Every reading, lock and
// production result is local and deterministic. No order module is loaded.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const day = 86400,
  minute = 60000,
  start = (day * 100 + 60) * 1000
const flush = () => new Promise((done) => setImmediate(done))
const tabs = new Map()
const clock = { now: start }
const locks = {
  request: async (key, _options, fn) => {
    if (key === 'echo.chorus' && locks.delay)
      return new Promise((resolve) => {
        locks.deliver = () => resolve(fn({}))
      })
    return fn({})
  },
}
const noTimer = () => ({})
const environment = {
  Date: class extends Date {
    static now() {
      return clock.now
    }
  },
  navigator: { locks },
  localStorage: { getItem: (key) => tabs.get(key) ?? null },
  setTimeout: noTimer,
  clearTimeout: noTimer,
  setInterval: noTimer,
  clearInterval: noTimer,
}
const net = {}
const protocol = { CHAIN: 'offline' }
const modules = {
  react: {},
  './network': net,
  './orders/protocol': protocol,
  './campaign': { canPatrol: () => false },
  './strategy': {},
}
for (const name of [
  'shifts',
  'collective',
  'last-ore',
  'energy-path',
  'energy',
  'conductor-build',
  'instinct-watch',
  'conductor',
  'metabolism-scope',
  'after-turn-guard',
  'after-turn',
]) {
  const file = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const code = ts.transpileModule(file, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const out = {}
  compileFunction(code.outputText, ['exports', 'require', ...Object.keys(environment)])(
    out,
    (id) => {
      assert.ok(Object.hasOwn(modules, id), 'Unexpected import ' + id)
      return modules[id]
    },
    ...Object.values(environment),
  )
  modules['./' + name] = out
}
const { EnergyDuties, defaultRule } = modules['./energy']
const { ConductorController } = modules['./conductor']
const { AfterTurn } = modules['./after-turn']
const { continuation } = modules['./after-turn-guard']
const rule = { ...defaultRule, mode: 'mine' }
const plan = { minutes: 90, reserve: 150, workers: 4, frames: 6, rest: true, patrols: 4, first: 'mine' }
function body(n) {
  const planetId = '2-' + n
  const slot = (type) => ({
    online: true,
    solvedToday: false,
    attempt: 'trial',
    progress: 0,
    required: type === 14 ? 3 : 6,
    structId: '5-' + (n * 100 + type),
  })
  return {
    id: '1-' + n,
    name: 'Hand ' + n,
    guildId: '0-1',
    planetId,
    fleetId: '9-' + n,
    fleetStatus: 'onStation',
    fleetLocation: planetId,
    substationId: '4-1',
    powerVerified: true,
    capacity: 1900,
    load: 1075,
    charge: 10,
    ore: n === 1 ? 1 : 0,
    planetOre: 3,
    visitor: '',
    observedAt: start,
    height: 101,
    deadline: day * 101,
    windowSeconds: day,
    mine: slot(14),
    refine: slot(15),
    structs: [14, 15, 8].map((type) => ({
      id: slot(type).structId,
      type,
      built: type !== 8,
      hp: 4,
      maxHp: 4,
      online: type !== 8,
      name: 'Rig ' + type,
      locationId: type === 8 ? '9-' + n : planetId,
    })),
  }
}
function fixture(t, count = 3) {
  clock.now = start
  tabs.clear()
  environment.navigator.locks = locks
  locks.delay = false
  delete locks.deliver
  const bodies = Array.from({ length: count }, (_, i) => body(i + 1))
  const state = {
    chainId: 'offline',
    height: 101,
    time: new Date(start).toISOString(),
    bodyStatus: Object.fromEntries(bodies.map((p) => [p.id, 'live'])),
    bodies: Object.fromEntries(bodies.map((p) => [p.id, p])),
  }
  const commands = [],
    refresh = [],
    notes = [],
    forbidden = []
  const m = {
    own: true,
    preview: false,
    state,
    identities: bodies.map((p) => ({
      playerId: p.id,
      address: 'A' + p.id,
      guildId: p.guildId,
      permissions: '16777215',
    })),
    assembly: { frames: [] },
    tasks: {},
    memories: [],
    chronicle: { records: [] },
    sortie: {},
    campaign: {
      fleets: {},
      records: [],
      policy: () => ({}),
      start() {
        forbidden.push('patrol')
      },
    },
    save() {},
    refresh(id) {
      refresh.push(id)
    },
    notify(note) {
      notes.push(note)
    },
  }
  const receipts = {}
  net.readPlayer = async (id) => structuredClone(receipts[id] ?? state.bodies[id])
  protocol.lcd = async (path) => {
    const id = path.split('/').at(-1)
    if (!path.startsWith('/structs/production/struct/')) {
      forbidden.push(path)
      throw Error('Forbidden')
    }
    const p = bodies.find((p) => p.structs.some((u) => u.id === id))
    const key = p.mine.structId === id ? 'mine' : 'refine'
    return {
      window: {
        height: String(p.height),
        day: '100',
        version: 1,
        deadline: String(p.deadline),
        chainId: 'offline',
        rules: { windowSeconds: day },
      },
      production: {
        ...p[key],
        planetId: p.planetId,
        playerId: p.id,
        kind: key === 'mine' ? 1 : 2,
        hasOre: true,
        underRaid: false,
        activationBlocker: p[key].online ? 'active' : '',
        submissionBlocker: '',
        firstLegalHeight: '101',
        job: p[key].online ? { version: 1, challenge: 'sample', step: 1, day: '100', draw: '500000' } : undefined,
      },
    }
  }
  function produce(order, name, id, signal, authorized) {
    const p = state.bodies[id]
    assert.equal(authorized(), true)
    m.tasks[id] = { name, owner: { id, planetId: p.planetId } }
    return new Promise((resolve) => {
      commands.push({
        id,
        order,
        signal,
        authorized,
        finish(status = 'confirmed', echo = true) {
          if (status === 'confirmed') {
            const after = structuredClone(p)
            if (order.kind === 'activate') {
              const key = after.structs.find((r) => r.id === order.structId).type === 14 ? 'mine' : 'refine'
              after[key].online = true
              after.structs.find((r) => r.id === order.structId).online = true
              after.load += 500
            } else after[order.kind].solvedToday = true
            if (echo) Object.assign(p, after)
            else receipts[id] = after
          }
          delete m.tasks[id]
          resolve({ status, height: 101 })
        },
      })
    })
  }
  const d = new EnergyDuties(m, produce, [], () => {})
  m.duties = d.view()
  const c = new ConductorController(
    m,
    () => {},
    () => {
      forbidden.push('frame')
    },
    () => {
      forbidden.push('care')
    },
  )
  m.conductor = c.view(m)
  const w = new AfterTurn(m, () => {})
  function sync() {
    d.sync(m, produce, [])
    m.duties = d.view()
    c.sync(m)
    m.conductor = c.view(m)
    w.sync(m)
  }
  async function pump() {
    for (let i = 0; i < 3; i++) {
      await flush()
      sync()
    }
  }
  function advance(ms) {
    clock.now += ms
    state.time = new Date(clock.now).toISOString()
    for (const p of bodies) p.observedAt = clock.now
    sync()
    d.tick()
    c.tick()
    sync()
  }
  async function begin(r = rule) {
    assert.equal(m.duties.start(bodies[0].id, r), true)
    await pump()
    assert.equal(commands.length, 1)
    assert.equal(commands[0].order.kind, 'mine')
  }
  function arm(minutes = 90, ids = ['1-1']) {
    const offer = continuation(m, { ...plan, minutes })
    assert.ok(offer)
    assert.equal(w.view().arm(offer, ids), true)
    assert.equal(w.view().active.phase, 'waiting')
    assert.equal(w.view().arm(offer, ids), false)
    return offer
  }
  t.after(() => {
    w.close()
    c.close()
    d.close()
    assert.deepEqual(forbidden, [])
  })
  return { bodies, m, c, w, d, commands, notes, refresh, sync, pump, advance, begin, arm, receipts }
}

test('the watch keeps the voices of new hands when the game gives a world its number as a name', async (t) => {
  const h = fixture(t)
  Object.assign(h.bodies[0], { name: 'Cinder', planetName: h.bodies[0].planetId })
  Object.assign(h.bodies[1], { name: 'Briar', planetName: 'Grove' })
  await h.begin()
  h.arm(90, ['1-1', '1-2'])
  assert.deepEqual(h.w.view().active.names, ['Cinder', 'Grove'])
})

test('an hour-long cut passes to a different rig and a second selected hand, never the third or its unfinished frame', async (t) => {
  const h = fixture(t)
  await h.begin({ ...rule, reserve: 190 })
  h.arm(90, ['1-1', '1-2'])
  for (let i = 0; i < 63; i++) h.advance(minute)
  assert.equal(h.commands.length, 1)
  assert.equal(h.commands[0].signal.aborted, false)
  h.commands[0].finish('confirmed', false)
  await h.pump()
  assert.equal(h.w.view().active.phase, 'reading')
  assert.deepEqual(h.refresh, ['1-1'])
  assert.equal(h.commands.length, 1)
  Object.assign(h.bodies[0], h.receipts['1-1'])
  delete h.receipts['1-1']
  h.advance(1000)
  await h.pump()
  const view = h.c.view()
  assert.equal(h.w.view().active.phase, 'working')
  assert.deepEqual(
    view.rows.map((r) => r.id),
    ['1-1', '1-2'],
  )
  assert.equal(view.until, start + 90 * minute)
  assert.equal(view.options.reserve, 190)
  assert.equal(view.options.workers, 2)
  assert.equal(view.options.patrols, 0)
  assert.equal(view.instinct.frames, 0)
  assert.equal(view.instinct.rest, false)
  assert.deepEqual(
    h.commands.map((c) => c.order.structId),
    ['5-114', '5-115', '5-214'],
  )
  for (const cmd of h.commands.slice(1)) {
    assert.ok(cmd.authorized())
    assert.equal(h.m.duties.plans[cmd.id].until, view.until)
  }
  h.w.view().stop()
  assert.equal(h.c.view().active, false)
  assert.ok(h.commands.slice(1).every((cmd) => cmd.signal.aborted && !cmd.authorized()))
})
for (const minutes of [30, 60, 90]) {
  test('the original ' + minutes + ' minute cutoff wins even before delayed timers run', async (t) => {
    const h = fixture(t)
    await h.begin()
    h.arm(minutes)
    for (let i = 0; i < minutes - 1; i++) h.advance(minute)
    h.commands[0].finish()
    await h.pump()
    assert.equal(h.commands[1].order.kind, 'refine')
    assert.equal(h.c.view().until, start + minutes * minute)
    h.advance(54000)
    assert.ok(h.commands[1].authorized())
    clock.now += 6000
    assert.equal(h.commands[1].authorized(), false)
    h.w.tick()
    assert.equal(h.w.view().active, undefined)
    assert.equal(h.c.view().active, false)
  })
}
test('if the cut consumes the whole budget it continues untouched and cannot start a watch later', async (t) => {
  const h = fixture(t)
  await h.begin()
  h.arm(30)
  for (let i = 0; i < 31; i++) h.advance(minute)
  assert.equal(h.w.view().active, undefined)
  assert.equal(h.commands[0].signal.aborted, false)
  h.commands[0].finish()
  await h.pump()
  assert.equal(h.commands.length, 1)
})
test('an only cutter reports credit and releases early when no further step can happen today', async (t) => {
  const h = fixture(t, 1)
  h.bodies[0].structs.splice(1, 1)
  await h.begin()
  h.arm()
  h.commands[0].finish()
  await h.pump()
  assert.equal(h.w.view().active, undefined)
  assert.equal(h.c.view().active, false)
  assert.match(h.notes.at(-1), /Credit verified.+new hand/)
})
for (const status of ['pending', 'rejected', 'busy']) {
  test('the watch never inherits a ' + status + ' result', async (t) => {
    const h = fixture(t)
    await h.begin()
    h.arm()
    h.commands[0].finish(status)
    await h.pump()
    assert.equal(h.w.view().active, undefined)
    assert.equal(h.commands.length, 1)
    assert.equal(h.c.view().active, false)
  })
}
test('withdrawing, unmounting, reloading and a later credit never revive an intention', async (t) => {
  const h = fixture(t)
  await h.begin()
  h.arm()
  h.w.view().stop()
  assert.ok(h.commands[0].authorized())
  h.arm()
  h.w.close()
  assert.equal(h.w.view().active, undefined)
  h.commands[0].finish()
  await h.pump()
  const reopened = new AfterTurn(h.m, () => {})
  reopened.tick()
  assert.equal(reopened.view().active, undefined)
  assert.equal(h.commands.length, 1)
})
test('identical untagged replacement and a transient independent newcomer are both rejected', async (t) => {
  const h = fixture(t)
  await h.begin()
  h.arm()
  h.m.duties.start('1-2', rule)
  h.m.duties.stop('1-2')
  h.sync()
  assert.equal(h.w.view().active, undefined)
  h.arm()
  h.m.duties.stop('1-1')
  h.m.duties.start('1-1', rule)
  h.sync()
  assert.equal(h.w.view().active, undefined)
  assert.ok(h.m.duties.plans['1-1'].enabled)
})
test('a real manual watch is neither replaced nor stopped by the former intention', async (t) => {
  const h = fixture(t, 1)
  h.bodies[0].structs.pop()
  await h.begin()
  h.arm()
  h.c.view().start({ minutes: 20, patrols: 0 })
  h.sync()
  assert.equal(h.w.view().active, undefined)
  assert.ok(h.c.view().active)
  assert.equal(h.c.view().gentle, undefined)
  assert.equal(h.commands[0].signal.aborted, false)
})
test('withdrawal before a delayed lock grant prevents every later commission', async (t) => {
  const h = fixture(t)
  await h.begin()
  h.arm()
  locks.delay = true
  h.commands[0].finish()
  await h.pump()
  assert.equal(h.w.view().active.phase, 'starting')
  h.w.view().stop()
  locks.deliver()
  await h.pump()
  assert.equal(h.c.view().active, false)
  assert.equal(h.commands.length, 1)
})
for (const [label, change] of Object.entries({
  'lost signal': ({ m }) => {
    m.state.bodyStatus['1-1'] = 'stale'
  },
  'stale sibling': ({ bodies }) => {
    bodies[1].observedAt -= 106000
  },
  'a damaged rig': ({ bodies }) => {
    bodies[0].structs[1].hp = 0
  },
  'an exchanged rig': ({ bodies }) => {
    bodies[1].structs[1].id = '5-999'
  },
  'a new profile': ({ m }) => {
    m.identities[0].address = 'X'
  },
  'another roster': ({ m }) => {
    m.identities.reverse()
  },
  'an unselected newcomer': ({ m }) => {
    m.identities.push({ playerId: '1-9', address: 'Q' })
  },
  'a different fleet': ({ bodies }) => {
    bodies[0].fleetId = '9-99'
  },
  'an intruder': ({ bodies }) => {
    bodies[1].visitor = '9-7'
  },
  'a contradicted credit': ({ bodies }) => {
    bodies[0].mine.solvedToday = false
  },
  'an uncertain earlier order': () => {
    tabs.set('structs.echo.pending.A1-2', '?')
  },
  survey: ({ m }) => {
    m.campaign.fleets['1-3'] = { phase: 'scouting' }
  },
  war: ({ m }) => {
    m.campaign.war = { active: true }
  },
  sortie: ({ m }) => {
    m.sortie.activeId = '1-3'
  },
  'independent assembly': ({ m }) => {
    m.assembly.frames = [{ owner: { id: '1-3' } }]
  },
  'other task': ({ m }) => {
    m.tasks['1-3'] = { name: 'An order' }
  },
  'unknown power': ({ bodies }) => {
    bodies[1].powerVerified = false
  },
  'inadequate reserve': ({ bodies }) => {
    bodies[0].capacity = 1100
  },
  'a missing lock API': () => {
    environment.navigator.locks = undefined
  },
  'a clock reversal': () => {
    clock.now--
  },
  'a sleep gap': () => {
    clock.now += 91000
  },
})) {
  test('failure closed at a delayed lock grant after ' + label, async (t) => {
    const h = fixture(t)
    await h.begin()
    h.arm(60, ['1-1', '1-2'])
    locks.delay = true
    h.commands[0].finish()
    await h.pump()
    assert.ok(locks.deliver)
    change(h)
    locks.deliver()
    await h.pump()
    assert.equal(h.commands.length, 1)
    assert.equal(h.c.view().active, false)
    assert.equal(h.w.view().active, undefined)
  })
}
test('a delayed profile can disagree only briefly, with three additional reads at most', async (t) => {
  const h = fixture(t)
  await h.begin()
  h.arm()
  h.commands[0].finish('confirmed', false)
  await h.pump()
  for (let j = 0; j < 3; j++) h.advance(15000)
  assert.equal(h.refresh.length, 3)
  assert.equal(h.w.view().active, undefined)
  assert.equal(h.commands.length, 1)
  assert.match(h.notes.at(-1), /disagree/)
})
test('a chosen, finished refinery can be booked and tended after a separate read', async (t) => {
  const h = fixture(t, 1)
  const p = h.bodies[0]
  p.refine.online = p.structs[1].online = false
  p.load -= 500
  await h.begin()
  h.arm()
  h.commands[0].finish()
  await h.pump()
  assert.deepEqual(h.commands[1].order, { kind: 'activate', structId: p.refine.structId })
  h.commands[1].finish()
  await h.pump()
  h.advance(6500)
  await h.pump()
  assert.equal(h.commands[2].order.kind, 'refine')
  h.commands[2].finish()
  await h.pump()
  h.advance(3000)
  assert.equal(h.w.view().active, undefined)
  assert.equal(h.m.duties.plans[p.id].credits, 1)
})
test('a new pledge protects additional power at the last release check', async (t) => {
  const h = fixture(t)
  await h.begin()
  h.arm()
  h.commands[0].finish()
  await h.pump()
  const last = h.commands[1]
  assert.equal(last.authorized(), true)
  tabs.set(
    'echo.collective.pledges',
    JSON.stringify([
      {
        id: 'pledge',
        playerId: '1-1',
        role: 'Stabilize power',
        guildId: '0-1',
        watts: 700,
        target: 'Reserve',
        rehearsal: false,
        createdAt: start,
        expiresAt: start + minute,
      },
    ]),
  )
  assert.equal(last.authorized(), false)
  h.sync()
  assert.ok(last.signal.aborted)
})
test('a newcomer after launch keeps its place and only the gentle jobs are revoked', async (t) => {
  const h = fixture(t)
  await h.begin()
  h.arm()
  h.commands[0].finish()
  await h.pump()
  assert.equal(h.commands[1].authorized(), true)
  assert.equal(h.m.duties.start('1-2', rule), true)
  assert.equal(h.commands[1].authorized(), false)
  await h.pump()
  assert.ok(h.commands[1].signal.aborted)
  assert.equal(h.commands[2].id, '1-2')
  assert.equal(h.commands[2].signal.aborted, false)
  assert.equal(h.w.view().active, undefined)
})
test('the opt-in cannot enroll an extra body, an unobserved rig or a later turn', async (t) => {
  const h = fixture(t)
  await h.begin()
  const offer = continuation(h.m, plan)
  assert.equal(h.w.view().arm(offer, ['1-1', '1-4']), false)
  assert.equal(h.w.view().arm(offer, ['1-2']), false)
  assert.equal(h.w.view().arm(offer, ['1-1', '1-1']), false)
  h.bodies[0].structs[1].id = h.bodies[0].refine.structId = '5-900'
  assert.equal(h.w.view().arm(offer, ['1-1']), false)
  assert.equal(continuation(h.m, { ...plan, minutes: 91 }), undefined)
})
test('a multi-window duty is never quietly reduced to one step', async (t) => {
  const h = fixture(t)
  await h.begin({ ...rule, windows: 3 })
  assert.equal(continuation(h.m, plan), undefined)
  assert.ok(h.commands[0].authorized())
})
test('a second hand loses authority if another required reading fades during work', async (t) => {
  const h = fixture(t)
  await h.begin()
  h.arm(60, ['1-1', '1-2'])
  h.commands[0].finish()
  await h.pump()
  assert.ok(h.commands[2].authorized())
  h.m.state.bodyStatus['1-1'] = 'stale'
  assert.ok(!h.commands[2].authorized())
  h.sync()
  assert.ok(h.commands.slice(1).every((job) => job.signal.aborted))
  assert.equal(h.w.view().active, undefined)
})
test('quiet hours can defer the follow-up while preserving the first cut', async (t) => {
  const h = fixture(t)
  const shifts = modules['./shifts']
  const from = shifts.atClock(start)
  h.c.view().shift.setPlan({ ...shifts.rhythm, from, to: (from + 10) % 1440, production: false })
  await h.begin()
  h.arm()
  h.commands[0].finish()
  await h.pump()
  assert.ok(h.c.view().active)
  assert.equal(h.commands.length, 1)
  for (let i = 0; i < 60; i++) h.advance(10000)
  await h.pump()
  assert.equal(h.commands[1].order.kind, 'refine')
})
test('the ordinary one-minute Instinct opening uses singular units', async (t) => {
  const h = fixture(t, 1)
  h.bodies[0].structs.pop()
  assert.ok(
    await h.c.view().startInstinct({ ...plan, minutes: 1, workers: 1, rest: false, frames: 0, patrols: 0 }),
  )
  const record = h.c.view().shift.records.find((entry) => entry.kind === 'opened')
  assert.equal(record.after, '1 hand · 1 minute at most.')
})
