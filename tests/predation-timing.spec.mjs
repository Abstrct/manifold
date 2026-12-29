import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'
import { timingFixture } from './predation-timing-fixture.mjs'

const modules = {}
for (const file of ['predation-pack', 'predation-timing']) {
  const { outputText } = ts.transpileModule(
    readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  )
  modules[file] = compileFunction(outputText, ['exports', 'require'])
}
function load() {
  const x = timingFixture()
  const deps = {
    './orders/protocol': { CHAIN: 'inert-pack' },
    './model': { read: (k, d) => (k === 'active' ? 'linked' : k === 'paired.visits.v1' ? x.book : d) },
  }
  for (const [name, compile] of Object.entries(modules)) {
    const target = (deps['./' + name] = {})
    compile(target, (k) => {
      assert.ok(deps[k], k)
      return deps[k]
    })
    Object.assign(x, target)
  }
  x.c = x.crossing(x.b)
  return x
}
test('the current three guests hear only their two matched arrivals. No host identifiers leave the projection', () => {
  const x = load()
  assert.equal(x.memoryLine(x.c), 'Opal reached first. Kestrel arrived 1 cycle later.')
  assert.deepEqual(
    x.c.visitors.map((v) => [v.id, v.cycles]),
    [
      ['1-11', 2],
      ['1-12', 3],
    ],
  )
  for (const text of ['1-21', '2-21', '1-22', '2-22', 'fixture.', 'nonce', 'address', 'permissions', 'height'])
    assert.ok(!JSON.stringify(x.c).includes(text))
  const t = x.memory.tracks[0]
  t.sent = t.arrival = 2004
  assert.match(x.memoryLine(x.crossing(x.b)), /^Kestrel reached first/)
  t.sent = t.arrival = 2003
  assert.match(x.memoryLine(x.crossing(x.b)), /same cycle/)
  x.book = undefined
  assert.equal(x.crossing(x.b), undefined)
})
test('same-cycle approaches keep a name even if every world is unnamed', () => {
  const x = load()
  for (const [i, h] of x.b.hands.entries()) {
    const p = x.b.m.state.bodies[h.id]
    h.name = p.planetName = p.planetId
    if (i !== 0) p.name = p.id
  }
  x.memory.together = 2002
  x.memory.tracks[1].sent = x.memory.tracks[1].arrival = 2002
  assert.equal(x.memoryLine(x.crossing(x.b)), 'Opal and Second visitor arrived in the same cycle.')
  x.b.m.state.bodies['1-11'].name = '11'
  assert.equal(x.crossing(x.b).visitors[0].name, 'First visitor')
})
test('a paired trace survives reload and an equal arrival changes the first assignment. Later returns teach no new speed', () => {
  const x = load()
  const { outputText } = ts.transpileModule(
    readFileSync(new URL('../src/predation-visit-log.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  )
  const log = {}
  let raw = null
  compileFunction(outputText, ['exports', 'require', 'localStorage'])(
    log,
    (k) => {
      assert.equal(k, './predation-visit-mark')
      return {
        expect: assert.ok,
        validVisit: (v) => v.nonce === x.memory.visit.nonce,
        lifetime: 600000,
        inTime: () => true,
      }
    },
    {
      getItem: (key) => {
        assert.equal(key, 'echo.paired.visits.v1')
        return raw
      },
      setItem: (key, v) => {
        assert.equal(key, 'echo.paired.visits.v1')
        raw = v
        x.book = JSON.parse(raw)
      },
    },
  )
  x.trial.at(2080)
  const m = log.remember(x.memory.visit, 'guest', 2000)
  assert.equal(x.crossing(x.b), undefined)
  m.together = 2002
  m.checked = Date.now()
  m.tracks = [0, 1].map(() => ({ motion: 'returned', sent: 2002, arrival: 2002, home: 2041 }))
  log.save(m)
  const approach = x.crossing(x.b)
  const study = x.training(approach)
  assert.equal(approach.gap, 0)
  assert.equal(x.attempt(study, approach, 20).instant.length, 1)
  assert.equal(x.attempt(study, approach, 20).timed.length, 0)
  assert.equal(x.attempt(study, approach, 21).timed.length, 1)
  const again = log.trace()
  again.tracks[0].home = 2070
  log.save(again)
  assert.deepEqual(x.crossing(x.b), approach)
  log.clear(again)
  assert.equal(x.crossing(x.b), undefined)
})
test('a host view, missing or mismatched evidence, another roster, a lost exposure or a rehearsal teach nothing', () => {
  for (const change of [
    (x) => (x.b.linked = false),
    (x) => (x.b.m.identity = null),
    (x) => (x.b.m.preview = true),
    (x) => (x.b.m.own = false),
    (x) => (x.b.m.state.chainId = 'other'),
    (x) => x.b.m.identities.pop(),
    (x) => (x.b.m.identities[1].fleetId = '9-5'),
    (x) => (x.b.m.identities[2].guildId = '0-7'),
    (x) => (x.b.m.identities[1].planetId = '2-70'),
    (x) => x.b.m.identities.push({ playerId: '1-21' }),
    (x) => (x.b.hands = []),
    (x) => (x.memory.side = 'host'),
    (x) => (x.memory.start += 650000),
    (x) => (x.memory.checked -= 500000),
    (x) => (x.memory.visit.seats[2].ship = '5-21'),
    (x) => (x.book.used = []),
    (x) => x.book.used[0].until++,
    (x) => (x.memory.visit.nonce = ''),
    (x) => (x.memory.height = 2010),
    (x) => (x.memory.together = 0),
    (x) => (x.memory.together = 2002),
    (x) => (x.memory.together = 2050),
    (x) => (x.memory.tracks.length = 1),
    (x) => x.memory.tracks[0].sent++,
    (x) => (x.memory.tracks[1].home = 0),
    (x) => (x.memory.tracks[0].home = 2041),
    (x) => (x.memory.tracks[0].motion = 'asking'),
    (x) => (x.memory.tracks[0].motion = 'returning'),
    (x) => (x.book = 'invalid'),
  ]) {
    const x = load()
    assert.ok(x.c)
    change(x)
    assert.equal(x.crossing(x.b), undefined, String(change))
  }
})
test('only a complete shield band strictly inside the guard window fits. Unbounded upper delays remain uncertain', () => {
  const { passage } = load()
  for (const [shield, first, last] of [
    [25, 18, 18],
    [26, 18, 96],
    [211, 18, 96],
    [212, 96, 96],
    [219, 96, 101],
    [225, 101, 101],
    [226, 101, Infinity],
  ]) {
    const x = passage(shield, 3, first + 3)
    assert.equal(x.first, first + 3)
    assert.equal(x.last, last + 3)
    assert.equal(x.state, 'late')
    assert.equal(passage(shield, 3, first + 4).state, first === last ? 'fits' : 'uncertain')
    if (Number.isFinite(last)) assert.equal(passage(shield, 3, last + 4).state, 'fits')
  }
  for (const s of [24, -1, NaN, null, '25']) assert.equal(passage(s, 0, 999).state, 'unknown')
})
test('a real offset crosses a one-cycle decision edge. Assignment can re-route or hold without changing the board', () => {
  const { board, c, attempt } = load()
  for (const h of board.hands.slice(0, 2)) h.worlds = h.worlds.slice(0, 2)
  board.hands[0].worlds[1].rank = 50
  const previous = structuredClone(board)
  const spend = attempt(board, c, 99)
  assert.equal(spend.instant.length, 2)
  assert.equal(spend.instant[0].world.name, 'Wind')
  assert.equal(spend.timed[0].world.name, 'Fog')
  assert.equal(spend.timed[1].world.name, 'Wind')
  assert.equal(spend.next, 100)
  const tight = attempt(board, c, 21)
  assert.equal(tight.instant.length, 1)
  assert.equal(tight.timed[0].hand.name, 'Opal')
  assert.equal(tight.next, 22)
  const tooSoon = attempt(board, c, 20)
  assert.equal(tooSoon.timed.length, 0)
  assert.deepEqual(board, previous)
})
test('an imagined guard departure cannot release any actual hold, make up a surface or claim another destination', () => {
  const { board, c, attempt } = load()
  for (const h of board.hands) for (const q of h.worlds) q.hold = 'Command Ship on station'
  const result = attempt(board, c, 201)
  assert.equal(result.timed.length, 0)
  assert.equal(result.instant.length, 0)
  assert.equal(result.reason(0, board.hands[1].worlds[3]), 'Command Ship on station')
  for (const h of board.hands) for (const q of h.worlds) q.hold = undefined
  board.hands[2].guardHold = 'No reserve'
  assert.equal(attempt(board, c, 201).timed.length, 0)
  board.hands[2].guardHold = undefined
  board.hands[0].limit = 1
  assert.equal(attempt(board, c, 201).timed.length, 1)
  board.hands[0].hold = 'At work'
  board.hands[1].worlds = []
  assert.equal(attempt(board, c, 201).timed.length, 0)
})
test('a fourth hand stays home and its conflicting reports and supply limits carry into both plans', () => {
  const { board, c, pairBoard, attempt } = load()
  const sibling = structuredClone(board.hands[0])
  sibling.id = '1-55'
  sibling.slot = 9
  sibling.name = 'Other'
  board.hands.unshift(sibling)
  for (const q of sibling.worlds) q.at++
  const newest = pairBoard(board, c)
  assert.equal(newest.hands[0].id, '1-11')
  assert.equal(attempt(newest, c, 201).instant.length, 0)
  assert.equal(attempt(newest, c, 201).timed.length, 0)
  for (const q of sibling.worlds) {
    q.at--
    q.shield++
  }
  assert.equal(attempt(newest, c, 201).timed.length, 0)
  sibling.worlds.length = 0
  sibling.limit = 1
  assert.equal(attempt(newest, c, 201).timed.length, 1)
  board.hands.push(sibling)
  assert.equal(pairBoard(board, c), undefined)
})
test('an empty sweep still has a fork to play. Both imaginary routes keep unreachable identifiers', () => {
  const { training, pairBoard, board, c, attempt } = load()
  assert.equal(pairBoard({ ...board, hands: [] }, c), undefined)
  const rehearsal = training(c)
  assert.ok(
    rehearsal.hands.every((h) => h.id.startsWith('hand.') && h.worlds.every((w) => w.id.startsWith('shore.'))),
  )
  assert.equal(attempt(rehearsal, c, 21).timed.length, 1)
  assert.equal(attempt(rehearsal, c, 99).timed.length, 2)
  assert.equal(attempt(rehearsal, c, 202).next, Infinity)
})
