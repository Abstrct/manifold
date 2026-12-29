import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const api = {}
const text = readFileSync(new URL('../src/carried-ear-watch.ts', import.meta.url), 'utf8')
const module = ts.transpileModule(text, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const deny = () => assert.fail('Unexpected dependency, persistent read, activation or request')
compileFunction(module.outputText, ['exports', 'require', 'localStorage', 'fetch'])(api, deny, undefined, deny)
const { calm, possible, carry, follow, working, mayHear } = api
const now = 1_800_000_000_000

function fixture() {
  const live = { active: true, granted: true, generation: 11 }
  const member = (i) => ({ playerId: '1-' + i, address: 'local-' + i, guildId: '0-' + i })
  const reading = (i, name) => ({ id: '1-' + i, kind: 'steady', slot: i - 1, name })
  const identities = [member(1), member(2)]
  const conductor = {
    active: true,
    current: () => live,
    until: now + 900000,
    instinct: {},
    rows: identities.map((i) => ({ id: i.playerId })),
    shift: { active: false },
    relays: [],
    relayAudible: (e) => conductor.relays.includes(e) && !e.uncertain,
    startInstinct: deny,
    stop: deny,
    release: deny,
  }
  const m = {
    preview: false,
    conductor,
    identities,
    issue: deny,
    open: deny,
    hearing: { readings: [reading(1, 'Quill'), reading(2, 'Kite')], enable: deny },
  }
  const add = (id, extra = {}) => {
    const r = Object.freeze({
      id,
      at: now + id,
      creditedAt: now + id - 1,
      from: '1-1',
      to: '1-2',
      credit: 'mine',
      next: 'refine',
      ...extra,
    })
    conductor.relays = [r, ...conductor.relays].slice(0, 8)
    return r
  }
  return { m, conductor, add, live, member, reading }
}

test('only an existing granted multi-hand watch has a listening choice and past turns cannot enter it', () => {
  const { m, add, conductor } = fixture()
  const old = add(1)
  assert.equal(follow(undefined, m, 'inhabit', now + 1), undefined)
  const bound = carry(m, now + 1)
  assert.equal(bound.seen, 1)
  assert.equal(mayHear(bound.ear, m, old, now + 1), false)
  assert.strictEqual(follow(bound, m, 'undertone', now + 1), bound)
  const current = add(2)
  assert.equal(mayHear(bound.ear, m, current, now + 2), true)
  assert.equal(possible(m, conductor.until), false)
  for (const change of [
    ({ m }) => (m.preview = true),
    ({ conductor: c }) => (c.active = false),
    ({ conductor: c }) => (c.instinct = undefined),
    ({ live }) => (live.active = false),
    ({ live }) => (live.granted = false),
    ({ live }) => (live.gentle = {}),
    ({ conductor: c }) => (c.dreaming = true),
    ({ conductor: c }) => (c.gentle = {}),
    ({ m }) => m.identities.pop(),
    ({ conductor: c }) => c.rows.pop(),
    ({ conductor: c }) => (c.rows[1] = c.rows[0]),
    ({ m }) => m.identities.push(m.identities[1]),
  ]) {
    const f = fixture()
    change(f)
    assert.equal(carry(f.m, now), undefined, String(change))
  }
  const single = fixture()
  single.conductor.rows.pop()
  single.m.identities.pop()
  assert.equal(working(single.m, now), true, 'a first hand may look at Undertone')
  assert.equal(possible(single.m, now), false, 'there is no second turn to hear')
})

test('a new sibling can join the field. A change of watch, deadline, link or guild ends the listening choice', () => {
  for (const change of [
    ({ m }) => (m.preview = true),
    ({ live }) => live.generation++,
    ({ conductor: c }) => (c.instinct = {}),
    ({ conductor: c }) => (c.until += 20),
    ({ m, conductor: c, member }) => {
      m.identities.push(member(3))
      c.rows[1] = { id: '1-3' }
    },
    ({ m }) => m.identities.reverse(),
    ({ m }) => m.identities.pop(),
    ({ m }) => (m.identities[1].address = 'changed'),
    ({ m }) => (m.identities[1].guildId = '0-40'),
    ({ m }) => m.identities.push(m.identities[0]),
    ({ live }) => (live.granted = false),
  ]) {
    const f = fixture()
    const thread = carry(f.m, now)
    const event = f.add(1)
    change(f)
    assert.equal(follow(thread, f.m, 'become', now + 1), undefined, String(change))
    assert.equal(mayHear(thread.ear, f.m, event, now + 1), false, String(change))
  }
  const f = fixture(),
    thread = carry(f.m, now)
  f.m.identities.push(f.member(3))
  f.m.hearing.readings.push(f.reading(3, 'Tern'))
  assert.equal(mayHear(thread.ear, f.m, f.add(1), now + 1), true)
  assert.equal(
    mayHear(thread.ear, f.m, f.add(2, { to: '1-3' }), now + 2),
    false,
    'only seats in the original watch',
  )
  assert.equal(follow(thread, f.m, 'inhabit', now - 1), undefined)
})

test('one named, timed observation survives a quiet room change and never describes a payout', () => {
  const { m, add } = fixture()
  let state = carry(m, now)
  assert.equal(calm('inhabit'), 'Inhabit')
  assert.equal(calm('become'), 'Desire')
  assert.equal(calm('undertone'), 'Undertone')
  for (const [i, room] of [
    'autonomy',
    'predation',
    'temperament',
    'vast',
    'purpose',
    'inheritance',
    'accord',
    'continuity',
    'metabolism',
  ].entries()) {
    add(i + 1)
    assert.equal(calm(room), undefined, room)
    state = follow(state, m, room, now + i + 1)
    assert.equal(state.latest, undefined)
    assert.strictEqual(follow(state, m, 'inhabit', now + i + 1), state, 'a later room cannot claim this handoff')
  }
  add(10)
  const at = now + 10
  state = follow(state, m, 'undertone', at)
  assert.deepEqual(state.latest, {
    at,
    credit: 'mine',
    next: 'refine',
    from: 'Quill',
    to: 'Kite',
    first: 0,
    second: 1,
    where: 'Undertone',
  })
  assert.strictEqual(follow(state, m, 'autonomy', at + 1), state)
  add(11, { credit: 'refine', next: 'assembly', from: '1-2', to: '1-1' })
  state = follow(state, m, 'become', at + 1)
  assert.deepEqual(state.latest, {
    at: at + 1,
    credit: 'refine',
    next: 'assembly',
    from: 'Kite',
    to: 'Quill',
    first: 1,
    second: 0,
    where: 'Desire',
  })
  assert.doesNotMatch(JSON.stringify(state.latest), /local-|1-1|1-2|0-1|0-2|ore|Alpha|earned.*gram/)
  m.hearing.readings[0].name = 'Kite'
  add(12)
  const twin = follow(state, m, 'inhabit', at + 2)
  assert.equal(twin.latest.from, 'Kite · 1')
  assert.equal(twin.latest.to, 'Kite · 2')
  assert.equal(state.latest.to, 'Quill', 'the previous impression did not change')
})

test('stale, out-of-order, lost, quiet or unverified handoffs cannot replace a real one', () => {
  for (const change of [
    { uncertain: true },
    { from: '1-2' },
    { to: '1-20' },
    { at: now - 1 },
    { at: now + 5 },
    { creditedAt: now + 6 },
  ]) {
    const { m, add } = fixture()
    const start = carry(m, now)
    add(1)
    const prev = follow(start, m, 'become', now + 1)
    add(2, change)
    const skipped = follow(prev, m, 'inhabit', now + 2)
    assert.strictEqual(skipped.latest, prev.latest)
    assert.strictEqual(follow(skipped, m, 'undertone', now + 5), skipped)
  }
  const { m, conductor, add } = fixture(),
    start = carry(m, now)
  const late = add(3)
  assert.equal(mayHear(start.ear, m, late, now + 6004), false)
  assert.equal(follow(start, m, 'become', now + 6004).latest, undefined)
  conductor.shift.active = true
  assert.equal(mayHear(start.ear, m, late, now + 5), false)
  assert.equal(follow(start, m, 'become', now + 5).latest, undefined)
  conductor.shift.active = false
  m.hearing.readings[1].kind = 'lost'
  assert.equal(mayHear(start.ear, m, late, now + 5), false, 'no half of a pair')
  assert.equal(follow(start, m, 'inhabit', now + 5).latest, undefined)
  Object.assign(m.hearing.readings[1], { kind: 'steady', slot: 0 })
  assert.equal(mayHear(start.ear, m, late, now + 5), false, 'the two must have distinct bearings')
  m.hearing.readings.pop()
  assert.equal(mayHear(start.ear, m, late, now + 5), false)
  assert.equal(follow(start, m, 'undertone', now + 5).latest, undefined)
})

test('even during a long watch the line fades and an older observation cannot displace a newer one', () => {
  const { m, add, conductor } = fixture()
  conductor.until = now + 60 * 60000
  const start = carry(m, now)
  const event = add(3)
  const real = follow(start, m, 'undertone', now + 3)
  add(4, { at: now + 1, creditedAt: now })
  const back = follow(real, m, 'become', now + 4)
  assert.strictEqual(back.latest, real.latest)
  const absent = follow(back, m, 'autonomy', event.at + 30 * 60000)
  assert.equal(absent.latest, undefined)
  assert.strictEqual(absent.ear, real.ear)
  assert.strictEqual(follow(absent, m, 'inhabit', event.at + 30 * 60000), absent)
  assert.equal(follow(real, m, 'autonomy', now + 1), undefined)
  const next = add(5, { at: now + 31 * 60000, creditedAt: now + 31 * 60000 })
  assert.equal(follow(absent, m, 'inhabit', next.at).latest.at, next.at)
})

test('the watch can end while I listen beyond. One dated line remains briefly, with no new permission', () => {
  const { m, add, conductor, live } = fixture()
  let state = carry(m, now)
  const event = add(1)
  state = follow(state, m, 'undertone', now + 1)
  const ended = follow(state, m, 'autonomy', conductor.until)
  assert.equal(ended.ended, true)
  assert.equal(mayHear(ended.ear, m, event, conductor.until), false)
  assert.equal(ended.latest.where, 'Undertone')
  live.active = false
  conductor.active = false
  conductor.instinct = undefined
  conductor.relays = []
  assert.strictEqual(follow(ended, m, 'autonomy', conductor.until + 400), ended)
  assert.equal(follow(ended, m, 'autonomy', event.at + 1800000), undefined)
  live.generation++
  assert.equal(follow(ended, m, 'autonomy', conductor.until + 500), undefined)
})
