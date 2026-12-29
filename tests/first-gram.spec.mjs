import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const origin = Date.UTC(2026, 11, 29, 12)
const daily = 86400000
const day = Math.floor(origin / daily)
const iso = (at) => new Date(at).toISOString()
const id = '1-8',
  owner = '1-1',
  planetId = '2-17',
  chain = 'test-only'
function library(locks) {
  const db = new Map(),
    window = new EventTarget()
  let clock = origin
  const storage = {
    getItem: (key) => db.get(key) ?? null,
    setItem: (k, v) => db.set(k, v),
    removeItem: (k) => db.delete(k),
  }
  const modules = { react: {}, './network': { LCD: 'never.invalid' }, './orders/protocol': { CHAIN: chain } }
  for (const name of [
    'energy-path',
    'ore-memory',
    'last-ore',
    'metabolism-model',
    'first-gram-model',
    'first-gram-track',
  ]) {
    const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    })
    const api = {}
    compileFunction(outputText, ['exports', 'require', 'localStorage', 'window', 'Date', 'navigator'])(
      api,
      (path) => {
        assert.ok(modules[path], path)
        return modules[path]
      },
      storage,
      window,
      class extends Date {
        static now() {
          return clock
        }
      },
      { locks },
    )
    modules['./' + name] = api
  }
  return {
    db,
    storage,
    at: (ms) => (clock = ms),
    ...modules['./metabolism-model'],
    ...modules['./first-gram-model'],
    ...modules['./first-gram-track'],
  }
}
const { begin, imprint, restore, remember, matched, review, road, listen, predict, maxReadings } = library()
function p({
  offset = 0,
  height = 101,
  ore = 1,
  buried = 3,
  alpha = 0,
  mine = 0,
  refine = 0,
  mined = false,
  refined = false,
  visitor = false,
  mLast,
  rLast,
} = {}) {
  const observedAt = origin + offset
  const today = Math.floor(observedAt / daily)
  function slot(type, step, locked, last) {
    const solved = last ?? (locked ? today : step ? today - 1 : -1)
    return {
      progress: step,
      required: type === 14 ? 3 : 6,
      online: false,
      structId: '5-' + type,
      solvedToday: locked,
      hasSolved: solved >= 0,
      solvedDay: String(Math.max(0, solved)),
    }
  }
  return {
    id,
    planetId,
    height,
    productionHeight: height,
    observedAt,
    windowSeconds: 86400,
    deadline: (today + 1) * 86400,
    ore,
    planetOre: buried,
    alpha,
    inventoryVerified: true,
    visitor: visitor ? '9-9' : '',
    mine: slot(14, mine, mined, mLast),
    refine: slot(15, refine, refined, rLast),
    structs: [14, 15].map((type) => ({ id: '5-' + type, type, hp: 4, built: true, locationId: planetId })),
  }
}
const take = (body, keep = false) => imprint(body, keep, body.observedAt, iso(body.observedAt))
const read = (args, keep) => {
  const r = take(p(args), keep)
  assert.ok(r)
  return r
}
const goal = (k, ...args) => args.slice(1).reduce((g, r) => remember(g, r), begin(owner, k, args[0]))
const moments = (g, fresh = true) => listen(review(g), g.kind, fresh).map((b) => b.tone)

test('the individual path agrees with both production slots and the full rehearsal', () => {
  for (const mine of [0, 1, 2])
    for (const refine of [0, 1, 2, 3, 4, 5])
      for (const mined of [true, false])
        for (const refined of [true, false])
          for (const ore of [0, 1])
            for (const buried of [0, 1, 2])
              for (const keep of [true, false]) {
                const body = p({ mine, refine, mined, refined, ore, buried })
                const baseline = predict(body, keep)
                for (const k of ['mine', 'refine']) {
                  const forecast = road(take(body, keep), k)
                  const i = baseline.turns.findIndex((r) => r.marks[k] === 'paid')
                  assert.equal(forecast.earliest, i < 0 ? undefined : day + i)
                  assert.ok(!forecast.path.some((s) => s.day === day && body[s.rig].solvedToday))
                  assert.ok(!forecast.path.some((s) => s.rig !== 'mine' && k === 'mine'))
                  assert.equal(new Set(forecast.path.map((s) => s.day + '-' + s.rig)).size, forecast.path.length)
                }
              }
})
test('an empty store can pass its third cut to the refinery in the same turn', () => {
  const r = read({ ore: 0, mine: 2 })
  const x = road(r, 'refine')
  assert.equal(x.earliest, day + 5)
  assert.deepEqual(x.path.slice(0, 2), [
    { day, rig: 'mine', step: 3 },
    { day, rig: 'refine', step: 1 },
  ])
  const held = read({ ore: 0, buried: 1 }, true)
  assert.match(road(held, 'mine').need, /last ore/)
  assert.equal(road(held, 'refine').earliest, undefined)
  assert.deepEqual(moments(goal('refine', held)), ['steady', 'stalled'])
  assert.equal(road(read({ ore: 1, buried: 0 }), 'mine').earliest, undefined)
  assert.equal(road(read({ ore: 1, buried: 0 }), 'refine').earliest, day + 5)
  const broken = p({ ore: 0 })
  broken.structs.pop()
  assert.equal(road(take(broken), 'refine').earliest, undefined)
  assert.equal(road(take(broken), 'refine').path.length, 3)
  assert.deepEqual(moments(goal('refine', take(broken))), ['steady', 'ready', 'mine', 'mine', 'mine', 'stalled'])
})

test('widening a goal keeps the cut and measures the first Alpha forecast from the actual choice', () => {
  const { towardAlpha, expected } = library()
  const opening = read({ ore: 0 })
  const credited = read({ ore: 0, offset: daily, mine: 1, mined: true, height: 102 })
  const g = goal('mine', opening, credited)
  assert.equal(towardAlpha(goal('mine', opening), opening), undefined)
  let wider = towardAlpha(g, credited)
  assert.equal(g.kind, 'mine')
  assert.equal(wider.kind, 'refine')
  assert.equal(wider.alphaAt, credited.at)
  assert.deepEqual(wider.notes, g.notes)
  for (let i = 1; i < 30; i++)
    wider = remember(wider, read({ ore: 0, offset: daily + i * 1000, mine: 1, mined: true, height: 102 + i }))
  const view = review(wider)
  assert.equal(view.first.at, opening.at)
  assert.equal(view.origin.at, credited.at)
  assert.equal(view.initial.earliest, day + 8)
  assert.equal(view.mine, 1)
  assert.equal(view.misses, 0)
  assert.equal(expected(view, true)[0].day, day + 1)
  assert.equal(expected(view, true)[1].day, day + 2)
  assert.deepEqual(restore(structuredClone(wider), owner), wider)
  assert.equal(restore({ ...wider, alphaAt: credited.at + 31 }, owner), undefined)
  assert.equal(restore({ ...g, alphaAt: credited.at }, owner), undefined)
})

test('only a matching live reading can carry a closed ore path to the next gram', async () => {
  const api = library()
  const a = p({ ore: 0, mine: 2, buried: 3 })
  const b = p({ ore: 1, mined: true, buried: 2, offset: 10000, height: 102 })
  const c = p({ ore: 1, mined: true, buried: 2, offset: 40000, height: 103 })
  const initial = api.observeGoal(mind(a)).session
  assert.equal(await api.startGram(mind(a), initial, take(a), 'mine'), '')
  api.at(b.observedAt)
  await api.recordGram(mind(b))
  const { session, goal } = api.observeGoal(mind(b))
  assert.ok(review(goal).gained)
  api.at(c.observedAt)
  for (const edit of [
    { ore: 0 },
    { planetId: '2-999' },
    { inventoryVerified: false },
    { alpha: 2 },
    { height: 101, productionHeight: 101 },
  ]) {
    const elsewhere = { ...c, ...edit }
    assert.ok(await api.followAlpha(mind(elsewhere), session, take(c)))
    if (edit.inventoryVerified !== false) assert.equal(api.towardAlpha(goal, take(elsewhere)), undefined)
  }
  assert.ok(await api.followAlpha(mind(c), initial, take(c)))
  assert.ok(await api.followAlpha(mind(c), session, take(b)))
  assert.equal(await api.followAlpha(mind(c), session, take(c)), '')
  assert.ok(await api.followAlpha(mind(c), session, take(c)))
  const continued = api.observeGoal(mind(c)).goal
  assert.equal(continued.kind, 'refine')
  assert.equal(continued.notes.length, 3)
  assert.equal(review(continued).rows[0].pair, 'mine')
  assert.equal(review(continued).gained, undefined)
  assert.equal(api.db.size, 1)
})
test('a built unbound rig can work. A different bound rig cannot be assumed ready', () => {
  const body = p()
  body.mine.structId = ''
  assert.equal(road(take(body), 'mine').earliest, day + 2)
  body.mine.structId = '5-3333'
  assert.equal(road(take(body), 'mine').earliest, undefined)
})
test('the first step already held at save time is heard and excluded from new totals', () => {
  const a = read({ refine: 1, refined: true })
  const g = goal('refine', a)
  const view = review(g)
  assert.equal(view.current.earliest, day + 5)
  assert.equal(view.refine, 0)
  assert.deepEqual(moments(g), ['refined', 'ready', ...Array(5).fill('refine')])
  assert.deepEqual(moments(g, false), ['refined'])
  assert.ok(!moments(g).includes('done'))
})
test('local timestamps, actual production heights and current slot facts must agree', () => {
  const body = p()
  for (const patch of [
    { inventoryVerified: false },
    { productionHeight: undefined },
    { productionHeight: 0 },
    { planetOre: -1 },
    { ore: null },
    { alpha: 0.9999999 },
    { alpha: Infinity },
    { height: NaN },
    { deadline: body.deadline + 7 },
    { windowSeconds: 0 },
    { deadline: Number.MAX_SAFE_INTEGER },
    { id: '1-no' },
    { planetId: '2-0' },
    { observedAt: -100 },
    ...[
      { progress: 3 },
      { progress: 1 },
      { required: 6 },
      { solvedDay: undefined },
      { solvedDay: 'no' },
      { solvedToday: true },
      { solvedDay: '1' },
      { hasSolved: undefined },
      { hasSolved: true, solvedDay: String(day + 1) },
    ].map((m) => ({ mine: { ...body.mine, ...m } })),
  ])
    assert.equal(take({ ...body, ...patch }), undefined, JSON.stringify(patch))
  assert.equal(imprint(body, false, origin + 105000, iso(origin + 105000)), undefined)
  assert.equal(imprint(body, false, origin, iso(origin + 6000)), undefined)
  assert.equal(imprint(body, false, origin, iso(origin - 21000)), undefined)
  assert.equal(imprint(body, false, origin, 'bad date'), undefined)
  const edge = p({ offset: daily / 2 - 1000 })
  assert.equal(imprint(edge, false, edge.observedAt, iso(edge.observedAt + 1000)), undefined)
})
test('a non-daily clock follows its real exclusive deadline', () => {
  const body = p({ ore: 0 })
  body.windowSeconds = 600
  body.deadline = (Math.floor(origin / 600000) + 1) * 600
  const r = take(body)
  assert.equal(road(r, 'refine').earliest, r.day + 7)
  assert.equal(road(r, 'mine').earliest, r.day + 2)
})

for (const k of ['mine', 'refine']) {
  const mining = k === 'mine'
  const start = mining ? { mine: 2, ore: 1, buried: 3 } : { refine: 5, ore: 1, alpha: 0.123456 }
  const finish = mining
    ? { mine: 0, mined: true, ore: 2, buried: 2 }
    : { refine: 0, refined: true, ore: 0, alpha: 1.123456 }
  const a = read(start)
  const b = read({ ...finish, height: 102, offset: 65000 })
  test(k + ' needs one exact final credit and both matching balances', () => {
    assert.ok(matched(a, b, k))
    const g = goal(k, a, b)
    assert.ok(review(g).gained)
    assert.equal(review(g)[k], 1)
    assert.deepEqual(moments(g), [mining ? 'mined' : 'refined', 'done'])
    assert.equal(remember(g, read({ offset: 85000, height: 103 })), g)
    assert.deepEqual(restore(structuredClone(g), owner), g)
    for (const patch of [
      { at: a.at + 105000 },
      { height: a.height },
      { ore: a.ore },
      { world: '2-22' },
      { id: '1-4' },
      mining ? { buried: 1 } : { micro: b.micro - 1 },
      { [k]: { ...b[k], unit: '5-93', bound: '5-93' } },
      { [k]: { ...b[k], step: 1 } },
      { [k]: { ...b[k], last: day - 1 } },
      { [k]: { ...b[k], ready: false } },
    ])
      assert.ok(!matched(a, { ...b, ...patch }, k), JSON.stringify(patch))
    assert.ok(!matched({ ...a, [k]: { ...a[k], step: 1 } }, b, k))
    assert.ok(!matched({ ...a, [k]: { ...a[k], last: day } }, b, k))
  })
  test(k + ' holds a lock independently of a receipt after an observation gap', () => {
    const g = goal(k, a, { ...b, at: a.at + 120000 })
    assert.equal(review(g)[k], 1)
    assert.equal(review(g).gained, undefined)
    assert.ok(!moments(g).includes('done'))
    assert.equal(review(g).rows[0][k], 'credit')
  })
  test(k + ' retains the near pair through repeated equivalent readings', () => {
    let g = goal(k, a)
    for (let i = 1; i <= 80; i++) g = remember(g, read({ ...start, height: 101 + i, offset: i * 5000 }))
    assert.equal(g.notes.length, 2)
    assert.deepEqual(g.notes[0], a)
    const paired = remember(g, read({ ...finish, height: 182, offset: 405000 }))
    assert.ok(review(paired).gained)
    assert.equal(paired.notes.length, 3)
  })
}
test('a sale, gift, reward or theft cannot be diagnosed from a store or vault alone', () => {
  const a = read({ refine: 5, ore: 2 })
  const gift = read({ refine: 5, ore: 2, height: 102, offset: 10000, alpha: 1 })
  const loss = read({ refine: 5, ore: 1, height: 103, offset: 30000, visitor: true, alpha: 1 })
  const g = goal('refine', a, gift, loss)
  assert.equal(review(g).gained, undefined)
  assert.equal(review(g).rows[0].drop, 1)
  assert.deepEqual(moments(g, false), ['visitor', 'stalled'])
  assert.equal(review(g).refine, 0)
})
test('a later last-credit date proves a lapsed streak even with a gap', () => {
  const original = read({ refine: 2, refined: true })
  const later = read({ offset: daily * 2, height: 102, rLast: day })
  const g = goal('refine', original, later)
  const r = review(g)
  assert.equal(r.initial.earliest, day + 4)
  assert.equal(r.current.earliest, day + 7)
  assert.equal(r.gap, 1)
  assert.equal(r.misses, 1)
  assert.equal(r.lost, 2)
  assert.equal(r.rows[1].refine, 'miss')
  assert.deepEqual(moments(g, false), ['refined', 'lost', 'stalled', 'steady'])
})
test('a new lock does not tell me whether an intervening window was missed', () => {
  const original = read({ refine: 2, refined: true })
  const later = read({ offset: daily * 2, height: 102, refine: 1, refined: true })
  const g = goal('refine', original, later)
  const r = review(g)
  assert.equal(r.rows[1].refine, 'unknown')
  assert.equal(r.gap, 1)
  assert.equal(r.lost + r.misses, 0)
  assert.equal(r.refine, 1)
  assert.deepEqual(moments(g, false), ['refined', 'lost', 'refined'])
})
test('an absent observation can still have a dated owner credit without a paired yield', () => {
  const a = read({ refine: 2, refined: true })
  const b = read({ offset: daily * 2, height: 102, refine: 3 })
  const g = goal('refine', a, b)
  assert.equal(review(g).rows[1].refine, 'dated')
  assert.equal(review(g).refine, 1)
  assert.equal(review(g).misses, 0)
  assert.equal(review(g).gap, 1)
  assert.ok(!review(g).gained)
})
test('a replacement breaks continuity and forbids inference across the gap', () => {
  const a = read({ mine: 2, mined: true })
  const b = p({ offset: daily * 2, height: 102 })
  b.structs[0].id = b.mine.structId = '5-100'
  const g = goal('mine', a, take(b))
  assert.equal(review(g).rows[1].mine, 'unknown')
  assert.equal(review(g).rows[2].moved, true)
  assert.equal(review(g).lost, 0)
})
test('a long absence stays bounded, the player can still find the original hope', () => {
  const a = read({ ore: 1 })
  const b = read({ offset: daily * 400, height: 102 })
  const r = review(goal('mine', a, b))
  assert.equal(r.rows.length, 3)
  assert.equal(r.gap, 399)
  assert.equal(r.initial.earliest, day + 2)
  assert.equal(r.current.earliest, day + 402)
})
test('storage rejects altered dates, IDs, worlds, owners, rules and duplicate or backwards records', () => {
  const a = read()
  const b = read({ offset: 50000, height: 102 })
  const g = goal('mine', a, b)
  assert.equal(restore(g, '1-77'), undefined)
  for (const edit of [
    null,
    [],
    { ...g, v: 2 },
    { ...g, owner: '1-x' },
    { ...g, kind: 'build' },
    { ...g, notes: [] },
    ...[
      a,
      { ...b, height: 101 },
      { ...b, id: '1-3' },
      { ...b, world: '2-10' },
      { ...b, day: day + 1 },
      { ...b, seconds: 123 },
      { ...b, mine: null },
      { ...b, at: Infinity },
      { ...b, micro: 0.1 },
    ].map((next) => ({ ...g, notes: [a, next] })),
  ])
    assert.equal(restore(edit, owner), undefined)
  assert.equal(remember(g, { ...b, day: day + 1 }), g)
  assert.equal(remember(g, { ...b, seconds: 0 }), g)
  assert.equal(remember(g, a), g)
})
test('an extended stream has a fixed size and retains its starting point', () => {
  const first = read()
  let g = goal('mine', first)
  for (let i = 1; i < maxReadings + 40; i++)
    g = remember(g, read({ offset: i * 1000, height: 101 + i, visitor: i % 2 === 1 }))
  assert.equal(g.notes.length, maxReadings)
  assert.equal(g.notes[0], first)
})

function mind(body = p()) {
  return {
    own: true,
    preview: false,
    identities: [{ playerId: owner }, { playerId: id }],
    state: {
      chainId: chain,
      height: body.height,
      time: iso(body.observedAt),
      bodies: { [id]: body },
      bodyStatus: { [id]: 'live' },
    },
  }
}
test('only explicit save follows one linked owner in memory, never a visitor or a replacement', async () => {
  const api = library()
  const m = mind()
  for (const next of [m, { ...m, own: false }, { ...m, preview: true }]) await api.recordGram(next)
  assert.equal(api.db.size, 0)
  const session = api.observeGoal(m).session
  const first = api.sense(m, id)
  assert.ok(first)
  assert.ok(await api.startGram({ ...m, preview: true }, session, first, 'mine'))
  assert.equal(await api.startGram(m, session, first, 'mine'), '')
  assert.equal(api.db.size, 1)
  assert.ok(await api.startGram(m, session, first, 'refine'))
  const active = api.observeGoal(m)
  assert.equal(active.goal.kind, 'mine')
  assert.equal(active.pause, '')
  const b = p({ height: 102, offset: 30000, mine: 1, mined: true })
  api.at(b.observedAt)
  const fresh = mind(b)
  for (const next of [
    { ...fresh, own: false },
    { ...fresh, preview: true },
    { ...fresh, identities: [{ playerId: owner }] },
    mind({ ...b, planetId: '2-123' }),
    mind({ ...b, inventoryVerified: false }),
    { ...fresh, state: { ...fresh.state, chainId: 'different' } },
    { ...fresh, state: { ...fresh.state, bodyStatus: { [id]: 'stale' } } },
  ]) {
    await api.recordGram(next)
    assert.equal(api.observeGoal(m).goal.notes.length, 1)
  }
  await api.recordGram(fresh)
  await api.recordGram(fresh)
  assert.equal(api.observeGoal(fresh).goal.notes.length, 2)
  assert.equal(api.observeGoal(fresh).pause, '')
  assert.equal(api.observeGoal({ ...fresh, preview: true }).goal, undefined)
  assert.equal(api.observeGoal({ ...fresh, identities: [{ playerId: '1-9' }, { playerId: id }] }).goal, undefined)
  assert.match(api.observeGoal(mind({ ...b, planetId: '2-101' })).pause, /different world/)
  assert.match(api.observeGoal({ ...fresh, identities: [{ playerId: owner }] }).pause, /left my reach/)
  assert.ok(await api.releaseGram(fresh, active.session))
  assert.equal(await api.releaseGram(fresh, api.observeGoal(fresh).session), '')
  await api.recordGram(fresh)
  assert.equal(api.db.size, 0)
})
test('blocked or damaged memory is reported. Clearing a damaged path requires an explicit gesture', async () => {
  const api = library()
  const m = mind()
  const s = api.observeGoal(m).session
  const first = api.sense(m, id)
  assert.equal(await api.startGram(m, s, first, 'mine'), '')
  const key = Array.from(api.db.keys())[0]
  api.db.set(key, 'bad data')
  const broken = api.observeGoal(m)
  assert.match(broken.problem, /can’t read/)
  assert.ok(await api.startGram(m, broken.session, first, 'refine'))
  assert.equal(api.db.get(key), 'bad data')
  assert.equal(await api.releaseGram(m, broken.session), '')
  api.storage.setItem = () => {
    throw Error('full')
  }
  assert.match(await api.startGram(m, api.observeGoal(m).session, first, 'mine'), /can’t keep/)
  assert.equal(api.db.size, 0)
  api.storage.getItem = () => {
    throw Error('unavailable')
  }
  assert.match(api.observeGoal(m).problem, /can’t keep/)
})

test('a late observation cannot overwrite a release that got the lock first', async () => {
  const queue = []
  const api = library({
    request: (key, commit) =>
      new Promise((resolve) => {
        assert.match(key, /^echo\.first-gram\./)
        queue.push(() => resolve(commit()))
      }),
  })
  const m = mind()
  const start = api.startGram(m, api.observeGoal(m).session, api.sense(m, id), 'refine')
  queue.shift()()
  assert.equal(await start, '')
  const forget = api.releaseGram(m, api.observeGoal(m).session)
  const next = p({ offset: 10000, height: 102, refine: 1, refined: true })
  api.at(next.observedAt)
  const read = api.recordGram(mind(next))
  queue.shift()()
  assert.equal(await forget, '')
  queue.shift()()
  assert.match(await read, /changed/)
  assert.equal(api.db.size, 0)
})

test('a clock rewind, new policy or contradictory reading cannot supply a fresh forecast', async () => {
  const api = library(),
    m = mind()
  await api.startGram(m, api.observeGoal(m).session, api.sense(m, id), 'mine')
  api.at(origin - 2000)
  assert.match(api.observeGoal(m).problem, /ahead/)
  assert.equal(api.observeGoal(m).goal, undefined)
  api.at(origin)
  assert.match(api.observeGoal(mind(p({ ore: 5 }))).pause, /matching/)
  const changed = p()
  changed.windowSeconds = 3600
  changed.deadline = (Math.floor(origin / 3600000) + 1) * 3600
  assert.match(api.observeGoal(mind(changed)).pause, /length/)
  const first = read({ mine: 2, mined: true })
  const second = read({ mine: 1, mined: true, offset: 10000, height: 102 })
  assert.equal(goal('mine', first, second).notes.length, 1)
})
