import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

// Run the client detector and signal mapper against a clock and in-memory
// sightings only. The recorder gets no command, profile or network interface.
function load(name, imports = {}, globals = {}) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const out = {}
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  })
  compileFunction(outputText, ['exports', 'require', ...Object.keys(globals)])(
    out,
    (name) => {
      assert.ok(Object.hasOwn(imports, name))
      return imports[name]
    },
    ...Object.values(globals),
  )
  return out
}
const eclipse = load('eclipse')
const { quarters, week, exercise, nearer, imprint, EclipseWatch, validRecord } = eclipse
const { trace, touch, totality, duration } = load('eclipse-sound', { './hearing': {} })
const { glimpse } = load('eclipse-capture', {
  react: {},
  './model': { read: () => null },
  './eclipse': eclipse,
  './perception': { locations: (m) => m.locations, jobTone: () => 'work' },
})

test('Eclipse has one shared interval in a week and none in an unbroken week', () => {
  for (const sealed of [false, true]) {
    const cells = Array.from({ length: 7 * quarters }, (_, i) => exercise(i, sealed))
    const gaps = cells.flatMap((c, i) => (c.state === 'rest' ? [i] : []))
    assert.deepEqual(gaps, sealed ? [] : [451, 452, 453])
    for (const state of ['danger', 'lost'])
      assert.ok(cells.some((c) => c.state === state && c.motors.every((n) => n === 0)))
    const steps = []
    let t = 9
    for (let i = 0; i < 14; i++) {
      t = nearer(t, sealed)
      steps.push(t)
    }
    assert.equal(new Set(steps).size, 14)
    assert.equal(nearer(t, sealed), steps[0])
    assert.ok(steps.some((t) => cells[t].state === 'lost'))
    assert.ok(steps.some((t) => cells[t].state === 'danger'))
    assert.equal(
      steps.some((t) => cells[t].state === 'rest'),
      !sealed,
    )
  }
})

const epoch = Date.UTC(2026, 10, 25)
function observation(t, state = 'rest', overrides = {}) {
  return {
    at: epoch + t,
    oldest: epoch + t - 500,
    cycle: 100 + Math.floor(t / 3000),
    hands: 33,
    roster: 'private roster',
    motors: state === 'work' ? [11, 7, 2] : [0, 0, 0],
    state,
    ...overrides,
  }
}
test('A week of sightings records exactly one rest after work, never a second one for lingering silence', () => {
  for (const broken of [true, false]) {
    const watch = new EclipseWatch()
    const found = []
    for (let t = 0; t < week; t += 4000) {
      const silence = t >= week - 60000
      const cut = broken && silence && t % 12000 === 0
      const result = watch.take(observation(t, cut ? 'lost' : silence ? 'rest' : 'work'))
      if (result) found.push(result)
    }
    assert.equal(found.length, broken ? 0 : 1)
    if (!broken) {
      const r = found[0]
      assert.equal(r.at, epoch + week - 60000)
      assert.equal(r.confirmed, epoch + week - 48000)
      assert.deepEqual(Object.keys(r).sort(), ['at', 'confirmed', 'hands', 'print'])
      assert.deepEqual(r.print, Array(24).fill([11, 7, 2]))
    }
  }
})

test('A new profile of every hand is needed. A suspended tab, warning, changed roster or clock break voids the interval', () => {
  for (const interrupt of [
    (w) => w.interrupt(),
    (w) => w.take(observation(8000, 'danger')),
    (w) => w.take(observation(8000, 'lost')),
    (w) => w.take(observation(8000, 'rest', { roster: 'changed' })),
    (w) => w.take(observation(8000, 'rest', { hands: 1 })),
    (w) => w.take(observation(8000, 'rest', { cycle: 42 })),
    (w) => w.take(observation(8000, 'rest', { oldest: epoch + 9900 })),
    (w) => w.take(observation(8000, 'rest', { oldest: epoch - 120000 })),
    (w) => w.take(observation(8000, 'rest', { motors: [0, 1, 0] })),
    (w) => w.take(observation(3000)),
    () => {}, // Tab paused for 8 seconds
  ]) {
    const w = new EclipseWatch()
    w.take(observation(0, 'work'))
    w.take(observation(4000))
    interrupt(w)
    for (let t = 12000; t <= 30000; t += 2000) assert.equal(w.take(observation(t)), undefined)
  }
  const w = new EclipseWatch()
  w.take(observation(0, 'work'))
  for (let t = 2000; t <= 60000; t += 2000)
    assert.equal(w.take(observation(t, 'rest', { oldest: epoch + 1500 })), undefined)
  const r = w.take(observation(62000))
  assert.ok(validRecord(r, epoch + 62000))
  assert.deepEqual(r.print.slice(0, 23), Array(23).fill(null))
  assert.deepEqual(r.print[23], [11, 7, 2])
  for (const invalid of [
    null,
    {},
    { ...r, id: 'private' },
    { ...r, at: epoch + 53000 },
    { ...r, hands: 1 },
    { ...r, print: [] },
    { ...r, print: Array(24).fill(null) },
    { ...r, print: Array(24).fill([34, 0, 0]) },
  ]) {
    assert.equal(validRecord(invalid, epoch + 62000), false)
  }
  assert.equal(validRecord(r, epoch + 61000), false)
})

function field() {
  const locations = ['A', 'B'].map((id) => ({
    id,
    live: true,
    player: {
      id,
      height: 20,
      observedAt: epoch - 200,
      powerVerified: true,
      capacity: 1200,
      load: 500,
      fleetStatus: 'onStation',
      fleetId: 'f' + id,
      planetId: 'p' + id,
      fleetLocation: 'p' + id,
      mine: { online: false },
      refine: { online: false },
    },
  }))
  return {
    locations,
    identities: locations.map((b) => ({ playerId: b.id })),
    own: true,
    preview: false,
    state: { time: new Date(epoch).toISOString(), height: 20 },
    hearing: { readings: [] },
    tasks: {},
    campaign: { fleets: {} },
    duties: { plans: {} },
    assembly: { frames: [] },
    sortie: {},
    conductor: { rows: [] },
  }
}
test('Public, stale, unverified or incomplete sightings are never counted as a true rest. All duty sources veto the gap', () => {
  assert.equal(glimpse(field(), epoch).state, 'rest')
  for (const [state, changes] of Object.entries({
    lost: [
      (m) => (m.preview = true),
      (m) => (m.own = false),
      (m) => m.identities.pop(),
      (m) => (m.locations[0].live = false),
      (m) => (m.state.time = ''),
      (m, p) => (p.height = 19),
      (m, p) => (p.observedAt = epoch - 106000),
      (m, p) => (p.powerVerified = false),
      (m, p) => (p.deadline = epoch / 1000),
    ],
    danger: [
      (m, p) => (p.visitor = 'incoming'),
      (m, p) => (p.load = 1400),
      (m) => (m.hearing.caption = { priority: 94 }),
    ],
    work: [
      (m, p) => (p.mine.online = true),
      (m, p) => (p.refine.online = true),
      (m, p) => (p.fleetStatus = 'away'),
      (m) => (m.tasks.A = { name: 'task' }),
      (m) => (m.campaign.fleets.A = { enabled: true }),
      (m) => (m.duties.plans.A = { enabled: true }),
      (m) => (m.sortie.activeId = 'A'),
      (m) => m.assembly.frames.push({ owner: { id: 'A' } }),
      (m) => (m.conductor = { active: true, rows: [{ id: 'A', phase: 'build' }] }),
    ],
  })) {
    for (const change of changes) {
      const m = field()
      change(m, m.locations[0].player)
      assert.equal(glimpse(m, epoch).state, state, String(change))
    }
  }
})

test('Even in mono the three false and true openings are distinct. Motors end before the pulse', () => {
  const signals = ['rest', 'danger', 'lost', 'work'].map((state) => {
    const [l, r] = trace({ state, motors: state === 'work' ? [1, 3, 8] : [0, 0, 0] }, 33, 0)
    assert.deepEqual(l, r)
    assert.ok(l.some((x) => Math.abs(x) > 0.01))
    return l
  })
  for (let i = 0; i < signals.length; i++)
    for (let j = 0; j < i; j++) assert.ok(signals[i].some((v, k) => v !== signals[j][k]))
  assert.equal(new Set(Object.values(touch).map((v) => v.join('/'))).size, 4)
  const a = trace(exercise(451), 33, 1, imprint(451))
  const b = trace(exercise(451), 33, 1, Array(24).fill(null))
  assert.ok(a[0].some((v, i) => v !== a[1][i]))
  assert.ok(a[0].some((v, i) => v !== b[0][i]))
  const edge = (totality / duration) * a[0].length
  assert.deepEqual(a[0].slice(edge), b[0].slice(edge))
  assert.ok(a[0].slice(edge).some((v) => Math.abs(v) > 0.1))
  for (const channel of a) assert.ok(channel.every((v) => Math.abs(v) < 1))
})

test('The optional watch sleeps until armed, stops on roster change and writes only the first print', () => {
  const m = field()
  let time = epoch,
    sample
  const writes = []
  const doc = { hidden: false, addEventListener: () => {} }
  const hooks = load(
    'eclipse-capture',
    {
      react: { useMemo: (f) => f(), useSyncExternalStore: (_, get) => get(), useEffect: (f) => f() },
      './model': {
        read: () => writes.at(-1),
        write: (key, value) => {
          assert.equal(key, 'eclipse')
          writes.push(value)
        },
      },
      './eclipse': eclipse,
      './perception': { locations: (m) => m.locations, jobTone: () => 'work' },
    },
    {
      window: {
        addEventListener: () => {},
        setInterval: (f) => {
          sample = f
        },
      },
      document: doc,
      Date: class extends Date {
        static now() {
          return time
        }
      },
    },
  )
  hooks.useEclipseCapture(m)
  assert.equal(sample, undefined)
  hooks.observeEclipse(m)
  hooks.useEclipseCapture(m)
  assert.ok(hooks.useEclipseLog().until)
  m.identities.pop()
  sample()
  assert.equal(hooks.useEclipseLog().until, 0)
  m.identities.push({ playerId: 'B' })
  time += 1000
  m.locations[0].player.mine.online = true
  hooks.observeEclipse(m)
  hooks.useEclipseCapture(m)
  function tick() {
    time += 2000
    m.state.time = new Date(time).toISOString()
    m.state.height++
    for (const { player } of m.locations) {
      player.observedAt = time - 30
      player.height = m.state.height
    }
    sample()
  }
  doc.hidden = true
  tick()
  doc.hidden = false
  m.locations[0].player.mine.online = false
  for (let i = 0; i < 10; i++) tick()
  assert.equal(writes.length, 0)
  for (let trial = 0; trial < 2; trial++) {
    m.locations[0].player.mine.online = true
    tick()
    m.locations[0].player.mine.online = false
    for (let i = 0; i < 10; i++) tick()
  }
  assert.equal(writes.length, 1)
  assert.ok(validRecord(writes[0], time))
  assert.equal(hooks.useEclipseLog().until, 0)
  assert.equal(hooks.forgetEclipse(), true)
  assert.equal(writes.at(-1), null)
})
