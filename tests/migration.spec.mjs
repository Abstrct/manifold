import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'
import { home, arrive } from './migration-fixture.mjs'

const browser = { hidden: false }
const store = new Map()
const localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, v),
  removeItem: (k) => store.delete(k),
}
const sound = { isolated: false }
const modules = {
  react: {},
  './hearing': { sound },
  './model': { read: (key, d) => JSON.parse(store.get('echo.' + key) || JSON.stringify(d)) },
  './orders/protocol': { CHAIN: 'inert' },
  './orders/messages': {
    checkPermission: (i) => {
      if (!(+i.permissions & 1)) throw Error('Forbidden')
    },
  },
  './network': {
    surveyDeparture() {
      throw Error('No live worlds')
    },
  },
}
for (const name of [
  'collective',
  'last-ore',
  'perception',
  'sonify',
  'migration-places',
  'migration-sound',
  'migration',
]) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(outputText, ['exports', 'require', 'window', 'document', 'localStorage'])(
    api,
    (path) => modules[path],
    { dispatchEvent() {} },
    browser,
    localStorage,
  )
  modules['./' + name] = api
}
const { reviewHome, leaveHome } = modules['./migration']
const { arrivals, rememberPlace, forgetPlace, decodeAtlas, landscape, atlasKey } = modules['./migration-places']
const { surface, passageScore, mark, audible } = modules['./migration-sound']
const { vowKey } = modules['./last-ore']
const sample = () => {
  store.clear()
  store.set('echo.active', '"linked"')
  browser.hidden = false
  const data = home()
  const { m, p, planet } = data
  const entry = { owner: p.id, guild: p.guildId, slot: 7, from: landscape(p) }
  const view = (scope, dispatch = false, now = Date.now()) => reviewHome(m, p.id, planet, now, scope, dispatch)
  return { ...data, entry, view }
}
test('a booking, an unfinished hull, any promise, visitors and uncertain observations all stay the hand', () => {
  for (const alter of [
    ({ m }) => (m.own = false),
    ({ m }) => (m.preview = true),
    ({ m }) => (m.scoped = undefined),
    ({ m }) => (m.identity = { playerId: '1-9' }),
    ({ m }) => (m.state.chainId = 'rehearsal'),
    ({ m, p }) => (m.state.bodyStatus[p.id] = 'stale'),
    ({ m }) => (m.state.time = ''),
    ({ m }) => m.state.height++,
    ({ p }) => p.productionHeight++,
    ({ owner }) => (owner.permissions = '0'),
    ({ p }) => (p.observedAt -= 106000),
    ({ p }) => (p.inventoryVerified = false),
    ({ p }) => (p.powerVerified = false),
    ({ p }) => (p.fleetLocation = '2-99'),
    ({ p }) => (p.fleetStatus = 'away'),
    ({ p }) => (p.planetOre = 1),
    ({ p }) => (p.visitor = '9-2'),
    ({ p }) => (p.mine.online = true),
    ({ p }) => (p.refine.progress = 2),
    ({ p }) => (p.structs[2].online = true),
    ({ p }) => (p.structs[1].built = false),
    ({ p }) => (p.structs[1].type = 21),
    ({ p }) => (p.load = 1000),
    ({ planet }) => (planet.status = 'retired'),
    ({ planet }) => (planet.owner = '1-8'),
    ({ planet }) => (planet.ore = 1),
    ({ planet }) => (planet.structs = []),
    ({ planet }) => (planet.visitor = '9-87'),
    ({ m, p }) => (m.tasks[p.id] = { name: 'Working' }),
    ({ m, p }) => (m.sortie.activeId = p.id),
    ({ m, p }) => (m.duties.plans[p.id] = { enabled: true }),
    ({ m, p }) => (m.campaign.fleets[p.id] = { phase: 'scouting' }),
    ({ m, p }) => (m.campaign.fleets[p.id] = { enabled: true }),
    ({ m, frame }) => (m.assembly.frames = [frame]),
    ({ m }) => (m.afterTurn.active = { reserve: 0 }),
    ({ m }) => (m.conductor.active = true),
    ({ m }) => (m.conductor.outstanding = () => true),
    ({ m, p }) => (m.memories = [{ label: 'Order · Awaiting signal', playerId: p.id }]),
    ({ m, p }) =>
      (m.memories = [{ label: 'Order · Complete', playerId: p.id, detail: 'Leaving home · ' + p.planetId }]),
    ({ p }) => store.set(vowKey(p), 'malformed remains binding'),
    ({ pledge }) => store.set('echo.collective.pledges', JSON.stringify([pledge])),
    ({ pledge }) =>
      store.set('echo.collective.pledges', JSON.stringify([{ ...pledge, role: 'Watch the flank', watts: 0 }])),
    () => store.set('echo.collective.pledges', '[{}]'),
    () => store.delete('echo.active'),
  ]) {
    const data = sample()
    assert.ok(data.view().scope)
    alter(data)
    assert.ok(!data.view().scope, String(alter))
  }
})
test('the chosen home, old silhouette and watch generation remain bound, with no cross-hand transfer', () => {
  for (const alter of [
    ({ p }) => p.structs[0].hp--,
    ({ p }) => (p.structs[1].slot = 1),
    ({ p }) => (p.structs[1].type = 18),
    ({ p }) => p.ore++,
    ({ p }) => (p.substationId = '4-5'),
    ({ m }) => m.conductor.generation++,
    ({ owner }) => (owner.address = 'other'),
    ({ p, planet }) => (planet.name = p.planetName = 'Elsewhere'),
    ({ p, planet }) => (planet.id = p.planetId = p.fleetLocation = '2-22'),
  ]) {
    const data = sample()
    const scope = data.view().scope
    alter(data)
    assert.ok(!data.view(scope, true).scope, String(alter))
  }
  const { m, p, view, pledge } = sample()
  store.set('echo.collective.pledges', JSON.stringify([{ ...pledge, rehearsal: true }]))
  m.duties.plans['1-66'] = { enabled: true }
  const scope = view().scope
  assert.ok(scope)
  m.scoped = undefined
  m.state.player = { id: '1-66' }
  m.identity = { playerId: '1-66' }
  m.tasks[p.id] = { name: 'Leaving home · ' + p.planetId, owner: p }
  assert.ok(view(scope, true).scope)
  assert.ok(!view(scope, true, scope.created + 46000).scope)
})
test('a resolved earlier order still requires a later home reading', () => {
  const { m, p, view } = sample()
  const old = p.observedAt - 10000
  m.memories = [{ playerId: p.id, label: 'Order · Awaiting signal', time: new Date(old).toISOString() }]
  assert.ok(view().hold)
  m.chronicle.records = [
    { playerId: p.id, label: 'Order reached its destination', time: new Date(old - 200).toISOString() },
  ]
  assert.ok(view().hold)
  m.chronicle.records[0].time = new Date(p.observedAt).toISOString()
  assert.ok(view().hold)
  m.chronicle.records[0].time = new Date(p.observedAt - 1).toISOString()
  assert.ok(view().scope)
})
test('a first survey older than the cycle I chose cannot issue a departure', async () => {
  const { m, p, view, planet } = sample(),
    seen = []
  modules['./network'].surveyDeparture = async () => ({
    ...p,
    observedAt: Date.now(),
    height: p.height - 1,
    productionHeight: p.height - 1,
  })
  await leaveHome(
    () => m,
    planet,
    view().scope,
    (v) => seen.push(v.step),
  )
  assert.deepEqual(seen, ['reading', 'held'])
  assert.ok(!store.has(atlasKey))
})
test('losing a link during the first survey never starts departure', async () => {
  const { m, p, view, planet } = sample(),
    responses = []
  let count = 0
  modules['./network'].surveyDeparture = async () => {
    count++
    m.preview = true
    return { ...p, observedAt: Date.now() }
  }
  await leaveHome(
    () => m,
    planet,
    view().scope,
    (v) => responses.push(v.step),
  )
  assert.equal(count, 1)
  assert.deepEqual(responses, ['reading', 'held'])
  assert.ok(!store.has(atlasKey))
})
test('a named journey never sends from an old silhouette or stale opening and never turns a receipt into a site', async () => {
  for (const op of ['clear', 'gone', 'changed', 'hidden', 'locked', 'delayed', 'forgotten']) {
    const { m, p, view, planet } = sample(),
      events = []
    let calls = 0,
      order,
      sync,
      receipt
    modules['./network'].surveyDeparture = async () => {
      const copy = structuredClone(p)
      copy.observedAt = Date.now()
      if (++calls === 2) {
        if (op === 'changed') copy.structs[1].slot++
        if (op === 'gone') copy.planetId = '2-88'
        if (op === 'delayed') copy.height--
        if (op === 'hidden') browser.hidden = true
        if (op === 'forgotten') copy.inventoryVerified = false
        if (op === 'locked') m.duties.plans[p.id] = { enabled: true }
      }
      return copy
    }
    m.issue = (o, _, id, after, permit) => {
      order = o
      receipt = after
      sync = permit
      assert.equal(id, p.id)
    }
    await leaveHome(
      () => m,
      planet,
      view().scope,
      (v) => events.push(v.step),
    )
    assert.equal(calls, 1)
    assert.equal(order.kind, 'explore')
    assert.ok(sync(m))
    assert.equal(await order.origin.survey(), op === 'clear', op)
    assert.equal(await order.origin.survey(), false)
    assert.equal(calls, 2)
    if (op === 'clear') {
      assert.ok(sync(m))
      receipt('confirmed')
      assert.equal(events.at(-1), 'confirmed')
      assert.equal(decodeAtlas(store.get(atlasKey))[0].to, undefined)
    } else assert.ok(!store.has(atlasKey))
  }
})
test('place memory pairs only a later observation by the same linked hand and survives the next reload', () => {
  const { m, p, entry } = sample()
  assert.ok(rememberPlace(entry))
  const book = decodeAtlas(store.get(atlasKey))
  assert.deepEqual(book, [entry])
  const later = arrive(p, Date.now())
  assert.equal(arrivals(m, book), book)
  m.state.bodies[p.id] = later
  for (const edit of [
    { height: p.height, productionHeight: p.height },
    { id: '1-72' },
    { guildId: '0-9' },
    { inventoryVerified: false },
    { powerVerified: false },
    { observedAt: Date.now() - 120000 },
  ]) {
    m.state.bodies[p.id] = { ...later, ...edit }
    assert.equal(arrivals(m, book), book)
  }
  m.state.bodies[p.id] = later
  m.preview = true
  assert.equal(arrivals(m, book), book)
  m.preview = false
  const result = arrivals(m, book)
  assert.equal(result[0].to.id, '2-99')
  assert.equal(result[0].to.buried, 5)
  assert.deepEqual(decodeAtlas(JSON.stringify(result)), result)
  assert.deepEqual(decodeAtlas(JSON.stringify([{ ...entry, to: entry.from }])), [])
  assert.deepEqual(decodeAtlas(JSON.stringify([{ ...entry, address: 'external' }])), [])
  assert.deepEqual(
    decodeAtlas(
      JSON.stringify([{ ...entry, from: { ...entry.from, machines: Array(17).fill(entry.from.machines[0]) } }]),
    ),
    [],
  )
  assert.deepEqual(decodeAtlas('not JSON'), [])
  assert.equal(rememberPlace(result[0]), false)
  assert.ok(forgetPlace(entry))
  assert.equal(store.has(atlasKey), false)
})
test('the atlas is bounded and holds public sites without importing identity, authority or notes', () => {
  const { entry } = sample()
  for (let n = 1; n <= 72; n++) rememberPlace({ ...entry, from: { ...entry.from, id: '2-' + n } })
  const raw = store.get(atlasKey),
    all = decodeAtlas(raw)
  assert.equal(all.length, 64)
  assert.equal(all[0].from.id, '2-72')
  assert.equal(all.at(-1).from.id, '2-9')
  assert.doesNotMatch(raw, /local-only|address|wallet|permissions|private|Levee|note|survey/)
  assert.ok(forgetPlace())
  assert.deepEqual(decodeAtlas(store.get(atlasKey)), [])
})
test('the same bearing crosses a quiet gap. Machine clicks and ore change the texture, with bounded stereo and full release', () => {
  const { entry, m, p } = sample()
  const v = { ...entry, to: landscape(arrive(p, Date.now())) },
    score = passageScore(v)
  assert.deepEqual(
    score.map((e) => e.cue),
    ['bearing', 'surface', 'fleet', undefined, 'bearing', 'surface', 'arrival'],
  )
  const previous = surface(v.from)
  assert.deepEqual(previous, surface(v.from))
  assert.notDeepEqual(previous, surface(v.to))
  assert.ok(previous.every((a) => Math.abs(a) < 0.67))
  assert.ok(previous.some((a) => Math.abs(a) > 0.2))
  const pan = [],
    nodes = []
  const node = () => {
    const newNode = {
      gain: {},
      pan: {},
      playbackRate: {},
      connect(out) {
        return out
      },
      disconnect() {
        this.done = true
      },
      start() {},
      stop() {
        this.stopped = true
      },
    }
    nodes.push(newNode)
    return newNode
  }
  Object.assign(sound, {
    outer: {},
    ctx: {
      state: 'running',
      createBuffer(_, n) {
        return {
          getChannelData() {
            return new Float32Array(n)
          },
        }
      },
      createBufferSource: node,
      createGain: node,
      createStereoPanner() {
        const next = node()
        pan.push(next.pan)
        return next
      },
    },
  })
  const h = m.hearing
  assert.equal(audible(m), false)
  h.active = true
  for (const i of [0, 1, 3, 4, 5]) {
    const stop = mark(m, v, score[i])
    if (i === 3) assert.equal(stop, undefined)
    else {
      stop()
      stop()
    }
  }
  assert.equal(pan[0].value, pan[2].value)
  assert.ok(pan[1].value < 0 && pan[3].value > 0)
  h.mix.mono = true
  mark(m, v, score[1])()
  assert.equal(pan.at(-1).value, 0)
  assert.ok(nodes.every((n) => n.done))
  for (const o of [h.mix, h, m.conductor.shift, browser]) {
    const field = o === h.mix ? 'still' : o === h ? 'scanning' : o === browser ? 'hidden' : 'active'
    o[field] = true
    assert.equal(mark(m, v, score[2]), undefined)
    o[field] = false
  }
  h.caption = { priority: 80 }
  assert.equal(mark(m, v, score[2]), undefined)
})
