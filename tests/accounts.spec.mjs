// No profile, game service, storage or order adapter participates in replay.
import assert from 'node:assert/strict'
import test from 'node:test'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const file = readFileSync(new URL('../src/accounts.ts', import.meta.url), 'utf8')
const api = {}
compileFunction(
  ts.transpileModule(file, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  ['exports'],
)(api)
const { align, delays, cue, disagrees, lesson, prepare, loadAccount, keepPair, loadPair, fromWatch } = api

test('two separately edited accounts align by cause, leaving a gap and two disagreeing clocks', () => {
  const { visitor, home } = lesson()
  const a = prepare(visitor, { first: 'compare', second: 'compare', third: 'compare', resolution: 'keep' })
  const b = prepare(home, { departure: 'compare', second: 'compare', resolution: 'keep' })
  b.fragments.reverse()
  const files = {
    visitor: loadAccount(JSON.stringify(a), 'visitor'),
    home: loadAccount(JSON.stringify(b), 'home'),
  }
  const track = align(files)
  assert.equal(track.length, 6)
  assert.equal(track.findIndex(disagrees), 3)
  assert.equal(track[3].conflict, true)
  assert.deepEqual([track[3].left.cycle, track[3].right.cycle], [109, 111])
  assert.deepEqual(delays(track[3], 100), [0, 340])
  assert.deepEqual(delays(track[3], 0), [0, 0])
  assert.equal(track[4].right, undefined)
  assert.equal(track[4].gap, true)
  assert.equal(track[4].skew, null)
  assert.equal(track[5].conflict, false)
  assert.equal(track[5].skew, 1)
  assert.equal(cue(track[5].left, 'visitor'), 'raidWon')
  assert.equal(cue(track[5].right, 'home'), 'raidLost')
  track[5].right.cycle = null
  assert.equal(align(files)[5].skew, null)
})
test('a different encounter or missing side cannot be paired, mistaken for a lesson or retained', () => {
  const { visitor, home } = lesson()
  for (const wrong of [{ planet: 8 }, { departure: 101 }, { fleet: 40 }, { exercise: false }]) {
    const pair = { visitor, home: { ...home, ...wrong } }
    assert.deepEqual(align(pair), [])
    assert.equal(keepPair(pair, 'resolution'), null)
  }
  assert.deepEqual(align({ visitor }), [])
  assert.equal(prepare(home, {}), null)
  assert.equal(keepPair({ visitor, home: prepare(home, { resolution: 'compare' }) }, 'resolution'), null)
  const both = keepPair({ visitor, home }, 'resolution')
  assert.equal(both.visitor.fragments.length, 1)
  assert.equal(both.home.fragments.length, 1)
  assert.equal(align(loadPair(JSON.stringify(both)))[5].canKeep, true)
  both.home.fragments[0].keep = false
  assert.throws(() => loadPair(JSON.stringify(both)))
})
test('files allow only explicitly selected public observations and permission flags', () => {
  const { visitor } = lesson()
  const edited = prepare(
    { ...visitor, name: 'secret', fragments: visitor.fragments.map((f) => ({ ...f, stamp: 'private' })) },
    { third: 'compare' },
  )
  const clean = JSON.stringify(edited)
  assert.ok(!/secret|private|resolution/.test(clean))
  assert.equal(edited.fragments[0].keep, false)
  assert.throws(() => loadAccount(clean, 'home'))
  const [f] = edited.fragments
  for (const bad of [
    { address: 'x' },
    { side: 'home' },
    { planet: 1.2 },
    { fleet: -3 },
    { exercise: 1 },
    { fragments: [f, f] },
    { fragments: [] },
    ...[{ cycle: 'number' }, { effect: 'taken' }, { cause: 'order' }, { keep: 1 }, { hidden: {} }].map(
      (change) => ({ fragments: [{ ...f, ...change }] }),
    ),
  ]) {
    assert.throws(() => loadAccount(JSON.stringify({ ...edited, ...bad }), 'visitor'))
  }
  assert.throws(() => loadAccount(' '.repeat(8193), 'visitor'))
  assert.throws(() => loadAccount('{"x":', 'visitor'))
  assert.throws(() => loadAccount('null', 'home'))
})
test('a returned watch yields just two documented observations, with no assumed counterpart', () => {
  const record = {
    disposition: 'returned',
    actor: { fleetId: '9-100', actor: 'secret' },
    options: [{}],
    destination: '2-1234',
    departureHeight: 665,
    report: { height: 888, outcome: 'won', ore: 1 },
  }
  const account = fromWatch(record)
  assert.equal(account.exercise, false)
  assert.deepEqual(
    account.fragments.map((f) => f.cause),
    ['departure', 'resolution'],
  )
  assert.deepEqual(
    account.fragments.map((f) => f.keep),
    [false, false],
  )
  assert.equal(account.fragments[1].effect, 'taken')
  assert.ok(!JSON.stringify(account).includes('secret'))
  assert.deepEqual(align({ visitor: account }), [])
  for (const change of [
    { report: undefined },
    { disposition: 'unknown' },
    { departureHeight: 999 },
    { actor: { fleetId: '1-100' } },
    { report: { height: 888, outcome: 'won', ore: 0 } },
  ])
    assert.equal(fromWatch({ ...record, ...change }), null)
})

test('matching a no-fire visit never fills in the three missing shots', () => {
  const note = (side, cycle) =>
    loadAccount(
      JSON.stringify({
        format: 'echo.raid.1',
        side,
        exercise: false,
        planet: 1,
        fleet: 2,
        departure: 3,
        fragments: [
          { cause: 'arrival', effect: 'entered', cycle, keep: false },
          { cause: 'resolution', effect: 'withdrew', cycle: 10, keep: true },
        ],
      }),
      side,
    )
  const pair = { visitor: note('visitor', 5), home: note('home', 4) }
  const frames = align(pair)
  assert.equal(frames.findIndex(disagrees), 1)
  assert.deepEqual(delays(frames[1], 100), [170, 0])
  assert.ok(frames.slice(2, 5).every((m) => m.gap && !m.left && !m.right))
  assert.equal(frames[5].canKeep, true)
  assert.equal(cue(frames[5].right, 'home'), 'recovery')
  assert.equal(keepPair(pair, 'arrival'), null)
})
