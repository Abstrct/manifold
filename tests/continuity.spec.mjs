import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { readFileSync } from 'node:fs'
async function load(entry) {
  const built = await build({
    logLevel: 'error',
    configFile: false,
    build: {
      lib: { entry: 'src/' + entry + (entry === 'intentions' ? '.tsx' : '.ts'), formats: ['es'] },
      write: false,
      copyPublicDir: false,
      rolldownOptions: { output: { codeSplitting: false } },
    },
  })
  const js = [built].flat()[0].output.find((x) => x.isEntry)
  return import('data:text/javascript;base64,' + Buffer.from(js.code).toString('base64'))
}
const {
  instant,
  decodeRows,
  sortTraces,
  fromEvent,
  changes,
  footprint,
  recoverEvents,
  restoreTraces,
  exportTraces,
} = await load('history')
const [a, b] = JSON.parse(readFileSync(new URL('../src/echoes.json', import.meta.url), 'utf8'))
const first = footprint(a, 0, '', '', 1000)
const row = {
  time: '2026-10-30 12:34:56.123456+00',
  seq: '4',
  planet_id: a.planetId,
  block_height: '3353001',
  category: 'fleet_arrive',
  detail_json: { fleet_id: '9-15' },
}
test('a streamed event and its historical copy share a key including microseconds and planet', () => {
  assert.equal(instant(row.time), '2026-10-30T12:34:56.123456Z')
  const older = decodeRows(
    [row, { ...row, time: row.time.replace('456', '455') }, { ...row, planet_id: b.planetId }],
    first,
  )
  const e = older[0]
  assert.equal(e.label, 'Fleet arrival')
  const live = fromEvent({ ...e, time: '2026-10-30T12:34:56.123456Z' }, first, 'sensed')
  const combined = sortTraces([live, ...older])
  assert.equal(combined.length, 3)
  assert.equal(combined.filter((e) => e.via === 'sensed').length, 1)
  assert.equal(sortTraces([live, { ...e, playerId: b.id }]).length, 2)
})
test('guild recovery overlaps the boundary, isolates owners, stops pagination and marks truncation', async () => {
  let calls = 0
  const fetch = async (url, id) => {
    assert.equal(id, a.id)
    assert.ok(url.endsWith('order=asc&since_height=3353000'))
    assert.ok(url.includes('/page/' + ++calls + '?limit=25'))
    return Array.from({ length: 25 }, (_, i) => ({ ...row, seq: calls * 25 + i }))
  }
  const full = await recoverEvents(first, 3353001, fetch, () => false)
  assert.ok(full.partial)
  assert.equal(full.events.length, 125)
  assert.equal(calls, 5)
  assert.equal((await recoverEvents(first, 3353001, fetch, () => true)).events.length, 0)
  const malformed = await recoverEvents(
    first,
    0,
    async () => [{ ...row, time: 'no' }],
    () => false,
  )
  assert.ok(malformed.partial)
  assert.equal(malformed.events.length, 0)
})
test('a retired planet keeps its own bearing, identity and final inventory', () => {
  const p = footprint({ ...a, planetName: 'Old world' }, 3, '', '', 1000)
  const next = footprint(
    { ...a, planetId: '2-99', planetName: 'New world', planetOre: 0, height: a.height + 5 },
    3,
    '',
    '',
    2000,
  )
  const notes = changes(p, next)
  assert.deepEqual(
    notes.map((x) => x.label),
    ['Last imprint', 'New world'],
  )
  assert.equal(notes[0].world, 'Old world')
  assert.equal(notes[0].slot, 3)
  assert.match(notes[0].detail, /5 below/)
  assert.equal(notes[1].world, 'New world')
  assert.deepEqual(changes(next, p), [])
  const archive = restoreTraces(
    exportTraces(notes.map((n) => ({ ...n, instruction: 'live-order', secret: 'x' }))),
  )
  assert.ok(archive.every((n) => n.via === 'personal' && !n.instruction && !n.secret))
  assert.throws(() => restoreTraces('{"format":"echo-memories-1","preserved":[{"via":"action"}]}'))
  assert.throws(() => restoreTraces(exportTraces([{ ...notes[0], cue: 'run' }])))
})
const { episode, scenes } = await load('season')
test('same season scrubs deterministically, stays unlinked and keeps a missing body visible', () => {
  for (const count of [2, 6, 32]) {
    const a = episode(count, 2, false)
    assert.equal(a.exposed, count / (count === 32 ? 4 : 2))
    assert.equal(episode(count, 3, false).exposed, a.exposed * 2)
    assert.equal(episode(count, 3, true).exposed, 0)
    assert.equal(episode(count, 4).silent, 1)
    assert.equal(episode(count, 4).bodies[1].free, null)
    assert.equal(episode(count, 8).silent, 0)
    assert.deepEqual(episode(count, 2, false), a)
    let asks = 0
    for (let i = 0; i < scenes.length; i++) {
      const now = episode(count, i, false)
      assert.ok(now.asks >= asks)
      asks = now.asks
      assert.equal(now.bodies.length, count)
      assert.ok(now.bodies.every((b) => b.id.startsWith('scene-')))
      assert.equal(episode(count, i, true, true).bodies.at(-1).live, false)
    }
  }
  assert.ok(episode(6, 11).asks <= episode(2, 11, false).asks)
  assert.equal(episode(32, 4, true, true).silent, 9)
  assert.equal(episode(32, 7).bodies[scenes[7].source].live, true)
})
test('a shared order keeps local duties and promises intact and explains every omission', async () => {
  const { partition } = await load('intentions')
  const bodies = Array.from({ length: 7 }, (_, i) => ({
    ...a,
    id: '1-' + (i + 1),
    planetOre: 20,
    charge: 4,
    visitor: '',
    capacity: 680,
    load: 75,
    deadline: Date.now() / 1000 + 900,
    windowSeconds: 86400,
    powerVerified: true,
    mine: { solvedToday: false },
    structs: [{ id: '5-' + i, built: true, type: 14, hp: 10, locationId: a.planetId }],
  }))
  bodies[5].visitor = '9-123'
  const m = {
    bodies,
    identities: bodies.map((p) => ({ playerId: p.id })),
    tasks: {},
    state: { bodyStatus: Object.fromEntries(bodies.slice(0, -1).map((p) => [p.id, 'live'])) },
    campaign: { fleets: { '1-3': { enabled: true } } },
    duties: { plans: { '1-4': { enabled: true } } },
  }
  const { ready, held } = partition(
    m,
    bodies.map((p) => ({ p, action: { rig: 'mine', order: { kind: 'activate' } } })),
    [{ playerId: '1-5', watts: 125, createdAt: Date.now(), expiresAt: Date.now() + 60000 }],
  )
  assert.deepEqual(
    ready.map((x) => x.p.id),
    ['1-1', '1-2'],
  )
  assert.deepEqual(
    held.map((h) => h.reason),
    [
      'Patrol active.',
      'On production duty.',
      'I need more power to keep the reserve.',
      'A visitor blocks submission.',
      'Out of reach.',
    ],
  )
})
