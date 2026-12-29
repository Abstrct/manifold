import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const source = readFileSync(new URL('../src/ore-memory.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
})
const {
  sampleOre,
  restoreCells,
  recordFor,
  rememberOre,
  describeCell,
  sequence,
  intervention,
  isMira,
  oreLandmarks,
  eightDays,
} = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'))
const seconds = 86400
const now = Date.UTC(2026, 11, 29, 12)
const deadline = now / 1000 + seconds / 2
const clock = new Date(now).toISOString()
const p = {
  id: '1-16084',
  planetId: '2-136728',
  height: 5055555,
  observedAt: now - 500,
  deadline,
  windowSeconds: seconds,
  ore: 1,
  alpha: 0,
  visitor: '',
  refine: { progress: 1, solvedToday: true, required: 6, online: false, structId: '5-1377' },
}
const reading = (player = p, live = true, at = now, stamp = clock) => sampleOre(player, live, at, stamp)
const first = reading()

test('Chronicle landmarks include only local readings and work in this body up to the observed cycle', () => {
  const base = {
    playerId: first.id,
    planetId: first.world,
    world: 'Mira',
    time: clock,
    height: first.height,
    via: 'sensed',
    label: 'Stores and progress',
    detail: '1 stored · 0.5 g Alpha · Extraction 3 · Refining 1',
  }
  const rows = [
    base,
    base,
    { ...base, via: 'personal' },
    {
      ...base,
      via: 'action',
      label: 'Work started',
      detail: 'Refining ore',
      time: new Date(first.at - 5000).toISOString(),
    },
    { ...base, label: 'Visitor present', detail: '5-345', time: new Date(first.at - 30000).toISOString() },
    ...[
      { planetId: '2-4' },
      { playerId: '1-13' },
      { via: 'recorded' },
      { via: 'guild' },
      { via: 'personal' },
      { time: 'bad' },
      { time: new Date(first.at + 5000).toISOString() },
      { height: first.height + 1 },
    ].map((change) => ({ ...base, label: 'Orbit clear', ...change })),
    { ...base, detail: 'unexpected content' },
  ]
  assert.deepEqual(
    oreLandmarks(rows.reverse(), first).map((e) => e.line),
    ['1 stored · 0.5 g Alpha · 1/6', 'Refining duty started', 'Visitor present'],
  )
})

test('Only current six-window readings can enter the shell. The recorded watch is tied to Mira and her world.', () => {
  assert.equal(isMira(first.id, first.world), true)
  assert.equal(isMira('1-2', first.world), false)
  assert.equal(isMira(first.id, '2-1'), false)
  assert.equal(first.ore, 1)
  assert.equal(first.creditedToday, true)
  assert.equal(reading(p, false), undefined)
  for (const change of [
    { windowSeconds: 0 },
    { ore: -1 },
    { alpha: NaN },
    { refine: { ...p.refine, required: 5 } },
    { refine: { ...p.refine, solvedToday: undefined } },
    { observedAt: now - 105001 },
    { observedAt: now + 1 },
    { deadline: deadline + 1 },
    { planetId: '' },
  ])
    assert.equal(reading({ ...p, ...change }), undefined)
  assert.equal(reading(p, true, now, 'missing'), undefined)
  assert.equal(reading(p, true, now, new Date(now - 20001).toISOString()), undefined)
  const due = deadline * 1000
  assert.equal(reading({ ...p, observedAt: due - 1 }, true, due, new Date(due).toISOString()), undefined)
})

test('A visitor cannot undo a credit. A blockade lasting through close resets the unfinished streak.', () => {
  const paid = sequence(first, 0)
  assert.equal(paid[0].end, first.deadline)
  assert.equal(paid[0].status, 'kept')
  assert.equal(paid.at(-1).progress, 6)
  const due = sequence({ ...first, creditedToday: false }, 3)
  assert.equal(due[1].end, first.deadline)
  assert.equal(due[3].status, 'interrupted')
  assert.deepEqual(
    due.map((r) => r.progress),
    [1, 2, 3, 0, 1, 2],
  )
  assert.equal(due[5].separate, true)
  assert.equal(due[3].end + 6 * seconds - due[5].end, 4 * seconds)
  assert.equal(sequence({ ...first, step: 0 }, null).at(-1).status, 'kept')
  assert.equal(first.step, 1)
})

test('Eight windows, two bodies, no invented observations inside gaps or resets', () => {
  let saved = []
  const partner = { ...first, id: '1-3' }
  for (let i = 0; i < 8; i++) {
    const seen = {
      ...first,
      at: first.at + i * 1000 * seconds,
      deadline: deadline + i * seconds,
      height: p.height + i,
    }
    saved = rememberOre(saved, { ...seen, step: i < 3 ? i + 1 : 0, creditedToday: i < 2 })
    assert.equal(rememberOre(saved, partner), saved)
  }
  assert.equal(saved.length, 8)
  assert.match(describeCell(saved, 3), /reset/)
  assert.equal(restoreCells(saved, '1-3').length, 0)
  assert.equal(recordFor(saved, { ...first, world: '2-3' }).length, 0)
  const gap = rememberOre(saved, {
    ...first,
    step: 0,
    creditedToday: false,
    at: first.at + seconds * 10000,
    deadline: deadline + 10 * seconds,
    height: p.height + 10,
  })
  assert.match(describeCell(gap, 8), /unknown/)
  assert.equal(restoreCells([null, {}, ...gap], first.id).length, 9)
})

test('A final credit requires separate balance evidence to identify a matching gram. Mixed stocks stay ambiguous.', () => {
  const before = { ...first, ore: 2, booked: true, step: 5, creditedToday: false, visitor: true }
  const old = rememberOre([], before)
  const after = { ...first, ore: 1, alpha: 1, step: 0, at: now, height: first.height + 1 }
  const earned = rememberOre(old, after)
  assert.equal(earned.length, 1)
  assert.equal(earned[0].matchedGram, true)
  assert.equal(earned[0].mixed, true)
  assert.equal(earned[0].sawVisitor, true)
  assert.equal(earned[0].sawBooking, true)
  assert.match(describeCell(earned, 0), /rose by 1 g/)
  for (const change of [
    { ore: 2 },
    { alpha: 0.5 },
    { rig: '5-44' },
    { at: now + 106000 },
    { step: 4 },
    { world: '2-11' },
  ]) {
    const out = rememberOre(old, { ...after, ...change })
    assert.equal(out.at(-1).matchedGram, false)
  }
  assert.equal(rememberOre(earned, before), earned)
  const next = rememberOre(earned, { ...after, ore: 0, height: after.height + 1, at: now + 1000 })
  assert.equal(next[0].mixed, false)
})

test('The last time to start a new duty and the last time to work are distinct', () => {
  const due = deadline * 1000
  const open = { ...first, creditedToday: false }
  assert.match(intervention(open, due - 30001), /wake/i)
  assert.match(intervention(open, due - 30000), /too late/i)
  assert.match(intervention({ ...open, booked: true }, due - 25000), /booked/i)
  assert.match(intervention({ ...open, visitor: true }, due - 9000), /visitor/i)
  assert.match(intervention(open, due - 5000), /cutoff/)
  assert.match(intervention(first, due - 5000), /secure/)
})

test('Eight UTC days distinguish two guilds, a single guild, partial coverage, zero and absence', () => {
  const ids = Array.from({ length: 33 }, (_, i) => '1-' + (i + 1))
  const raw = reading({ ...p, guildId: '0-5', mine: { solvedToday: true } })
  assert.equal(raw.guild, '0-5')
  assert.equal(raw.extracted, true)
  const sample = (i, ago, patch = {}) => ({
    ...raw,
    id: ids[i],
    guild: i < 16 ? '0-1' : '0-5',
    deadline: deadline - ago * seconds,
    at: raw.at - ago * seconds * 1000,
    ...patch,
  })
  const full = ids.map((_, i) => sample(i, 0))
  const rows = [
    ...full,
    ...full,
    ...ids.map((_, i) => sample(i, 1, { guild: '0-1' })),
    ...ids.slice(0, 32).map((_, i) => sample(i, 2, { extracted: false })),
    sample(0, 3, { guild: undefined }),
    sample(1, 3, { extracted: undefined }),
    sample(1, 4, { id: '1-1000' }),
    sample(0, 5, { seconds: 43200 }),
    sample(2, 7, { creditedToday: false }),
    sample(3, 8),
    sample(1, 0, { at: now + 1000, guild: '0-5' }),
  ]
  const days = eightDays(rows, ids, now)
  assert.deepEqual(
    days.map((d) => d.hands),
    [1, 0, 0, 0, 0, 32, 33, 33],
  )
  assert.deepEqual(
    days.map((d) => d.complete),
    [false, false, false, false, false, false, false, true],
  )
  assert.equal(days[0].refined, 0)
  assert.equal(days[5].mined, 0)
  assert.deepEqual(
    days[7].guilds.map((g) => g.mined),
    [16, 17],
  )
  assert.equal(eightDays(full, ids.slice(0, 32), now)[7].complete, false)
  assert.equal(eightDays(full, ids, deadline * 1000)[7].hands, 0)
  assert.equal(eightDays([...full, sample(0, 0, { guild: '0-5', at: now })], ids, now)[7].guilds[0].hands, 15)
})
