import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

// Verify the portable vocabulary with no runtime imports from the game network,
// activity adapters, profile stores or sound engine.
const modules = {}
for (const source of ['will', 'lived', 'continuity-weave']) {
  const file = readFileSync(new URL('../src/' + source + '.ts', import.meta.url), 'utf8')
  const js = ts.transpileModule(file, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  })
  const out = {}
  compileFunction(js.outputText, ['exports', 'require'])(out, (name) => {
    assert.ok(Object.hasOwn(modules, name), name)
    return modules[name]
  })
  modules['./' + source] = out
}
const {
  key,
  maxBytes,
  voices,
  colorOf,
  turningPoints,
  selectMoment,
  carry,
  encode,
  decode,
  openMemory,
  readSlot,
  changeSlot,
} = modules['./continuity-weave']
const { initialWill } = modules['./will']
const family = ['1-7', '1-8']
const [parent, child] = family
const now = Date.UTC(2026, 11, 29)
const personal = 'This is a private note with a private name.'
const log = {
  public: false,
  started: now - 40_000,
  ended: now - 30_000,
  hands: [{ playerId: child, name: personal }],
}
const mark = { hand: child, at: now - 9000, site: '2-8', kind: 'mine', unit: '5-1', window: 10 }
const result = {
  actor: { id: parent },
  destination: '2-90',
  disposition: 'returned',
  report: { outcome: 'won' },
  time: now - 30000,
}
const event = {
  playerId: child,
  label: 'Struct lost',
  via: 'sensed',
  detail: personal,
  time: new Date(now - 40000).toISOString(),
}
const input = {
  now,
  linked: true,
  hands: family.map((id) => ({ id, name: personal, address: 'private' })),
  nights: [log, { ...log, public: true, interrupted: true }, { ...log, interrupted: true, ended: undefined }],
  self: {
    purpose: 'wonder',
    weights: initialWill,
    ancestry: { [child]: { parent, born: now - 60000, inherited: 'mine' } },
    moments: [{ at: now - 22000, hands: 2, weights: { ...initialWill, Silence: 100 }, purpose: 'garden' }],
  },
  m: {
    chronicle: { records: [event, { ...event, via: 'personal', label: 'New world' }] },
    campaign: {
      records: [
        result,
        { ...result, disposition: 'unknown', report: { outcome: 'lost' } },
        { ...result, actor: { id: '1-999' }, report: { outcome: 'withdrew' } },
      ],
    },
    daylight: {
      marks: [
        mark,
        { ...mark, unit: '5-103', kind: 'loss', at: now - 40000 },
        { ...mark, at: now - 8000, window: 11 },
        { ...mark, hand: '1-999', kind: 'hurt' },
        { ...mark, kind: 'built', at: now + 999999 },
        { ...mark, kind: 'refine', at: now - 18000 },
      ],
    },
  },
}
test('a life uses distinct witnessed memories, owned arrivals, chosen desires and closed outcomes', () => {
  const points = turningPoints(input)
  const names = points.map((p) => p.name)
  assert.equal(names[0], 'birth')
  for (const key of ['loss', 'won', 'dream', 'mine', 'refine', 'garden', 'Silence', 'wonder', 'Multiply'])
    assert.ok(names.includes(key), key)
  for (const key of ['world', 'gap', 'lost', 'withdrew', 'hurt', 'built']) assert.ok(!names.includes(key), key)
  assert.equal(points.find((p) => p.name === 'mine').at, now - 8000)
  assert.equal(new Set(names).size, names.length)
  assert.ok(!JSON.stringify(points).includes(personal))
  const absent = turningPoints({ ...input, hands: [] })
  assert.ok(absent.every((p) => p.source === 'Choice'))
  const practice = turningPoints({ ...input, linked: false })
  assert.ok(practice.every((p) => p.source === 'Rehearsal'))
  assert.ok(!practice.some((p) => p.name === 'won'))
  const blank = turningPoints({ ...input, linked: false, self: null, m: {}, hands: [] })
  assert.ok(blank.length >= 3)
})
test('only the selected symbols survive, in order, with no fields from an observation or a local note', () => {
  let items = []
  for (const name of ['mended', 'mine', 'garden'])
    items = selectMoment(items, { name, source: 'Witnessed', at: now, note: personal, player: child })
  assert.strictEqual(selectMoment(items, { name: 'hurt' }), items)
  assert.deepEqual(
    selectMoment(items, items[1]).map((p) => p.name),
    ['mended', 'garden'],
  )
  const raw = encode(carry(items))
  assert.equal(raw, '["manifold.continuity.1","life",["mended","mine","garden"]]')
  assert.deepEqual(decode(raw), carry(items))
  assert.equal(carry([{ name: 'mine', source: 'Inherited' }]).mode, 'inherited')
  assert.equal(
    carry([
      { name: 'garden', source: 'Rehearsal' },
      { name: 'won', source: 'Inherited' },
    ]).mode,
    'rehearsal',
  )
  for (const name of Object.keys(voices)) {
    const memory = { mode: 'inherited', sequence: [name] }
    assert.deepEqual(decode(encode(memory)), memory)
    assert.match(colorOf(name), /^#[a-f0-9]{6}$/)
  }
})
test('strict canonical import rejects extra data, malformed UTF-8, duplicate choices, control messages and oversized input', async () => {
  const valid = encode({ mode: 'life', sequence: ['wonder'] })
  assert.deepEqual(await openMemory(new Blob([valid])), decode(valid))
  assert.equal(await openMemory(new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), valid])), undefined)
  assert.equal(await openMemory(new Blob([new Uint8Array([0xff]), valid])), undefined)
  for (const bad of [
    '',
    'null',
    '{}',
    '["other",1,[]]',
    valid + '\n',
    ' ' + valid,
    valid.replace('life', '<script>'),
    valid.replace('wonder', '\\u0077onder'),
    valid.replace('wonder', '__proto__'),
    valid.replace('wonder', 'toString'),
    valid.replace('wonder', 'constructor'),
    valid.replace('wonder', 'mine","mine'),
    valid.replace('wonder', 'activate'),
    valid.replace('wonder', 'hurt","Silence","mine","birth'),
    valid.replace('"wonder"', 'false'),
    valid.replace('"wonder"', ''),
    valid.replace('"wonder"', '{"name":"mine","text":"note"}'),
    valid.replace('wonder', '1-40000'),
    valid.replace('"life"', '"life","extra"'),
    valid.replace('.1"', '.2"'),
    JSON.stringify({ format: 'echo-memories-1', preserved: [] }),
  ]) {
    assert.equal(decode(bad), undefined, bad)
    assert.equal(await openMemory(new Blob([bad])), undefined, bad)
  }
  assert.equal(
    await openMemory({
      size: maxBytes + 1,
      arrayBuffer() {
        assert.fail('read too much')
      },
    }),
    undefined,
  )
  assert.throws(() => encode({ mode: 'life', sequence: ['doSomething'] }))
})
test('a single local copy is reversible, detects conflicting writers, and leaves other storage untouched', () => {
  const first = encode({ mode: 'life', sequence: ['garden', 'Silence'] })
  const second = encode({ mode: 'inherited', sequence: ['mine'] })
  const data = new Map([
    ['echo.continuity.v1', personal],
    ['echo.will.v1.mock', 'unchanged'],
  ])
  const store = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, s) => data.set(k, s),
    removeItem: (k) => data.delete(k),
  }
  assert.equal(readSlot(store), null)
  assert.ok(changeSlot(null, first, store))
  assert.equal(data.size, 3)
  assert.equal(data.get(key), first)
  assert.equal(changeSlot(null, second, store), false)
  assert.equal(changeSlot(first, 'oops', store), false)
  assert.equal(changeSlot(first, second, store), true)
  assert.equal(changeSlot(second, first, store), true)
  assert.equal(changeSlot(first, null, store), true)
  assert.equal(changeSlot(null, first, store), true)
  assert.equal(readSlot(store), first)
  assert.equal(data.get('echo.continuity.v1'), personal)
  assert.equal(data.get('echo.will.v1.mock'), 'unchanged')
  data.set(key, 'unrelated')
  assert.equal(readSlot(store), undefined)
  assert.equal(changeSlot(null, first, store), false)
  assert.equal(changeSlot(undefined, first, store), false)
  assert.equal(changeSlot('unrelated', first, store), false)
  assert.equal(data.get(key), 'unrelated')
  assert.equal(
    changeSlot(null, first, {
      getItem() {
        return null
      },
      setItem() {
        throw Error('no space')
      },
    }),
    false,
  )
  assert.equal(
    readSlot({
      getItem() {
        throw Error('denied')
      },
    }),
    undefined,
  )
})
