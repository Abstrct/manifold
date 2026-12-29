// In-memory work queues and an isolated guest transport. No real storage,
// guild, account, sound hardware or game service is used.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

const compiled = new Map()
function module(name, deps = {}, globals = {}) {
  if (!compiled.has(name))
    compiled.set(
      name,
      ts.transpileModule(readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      }).outputText,
    )
  const out = {}
  compileFunction(compiled.get(name), ['exports', 'require', ...Object.keys({ fetch: null, ...globals })])(
    out,
    (path) => {
      assert.ok(path in deps, 'unexpected dependency ' + path)
      return deps[path]
    },
    ...Object.values({
      fetch: () => {
        throw Error('No transport')
      },
      ...globals,
    }),
  )
  return out
}
const base = Date.parse('2026-12-29T15:23:00Z')
const proto = module('orders/protocol')
const model = module('undertone-model', { './orders/protocol': proto })
const actor = '1-25',
  guild = '0-1'
const row = (n = 1, kind = 'BUILD', id = actor, start = '4800010') => ({
  player_id: id,
  category: kind,
  object_id: (kind === 'RAID' ? '9-' : '5-') + n,
  block_start: start,
  challenge: 'sensitive',
  target_id: 'unnecessary',
  username: 'unnecessary',
})
const stamp = (data, meta = {}) => ({
  success: true,
  data,
  meta: {
    chain_id: proto.CHAIN,
    protocol: 'v0.24.0',
    observed_protocol: 'v0.24.0',
    height: '4800030',
    indexed_height: '4800030',
    observed_tip: '4800031',
    source_time: '2026-12-29 15:23:00+00',
    data_ready: true,
    transaction_ready: false,
    models: { work: { ready: true, height: '4800030' } },
    required_models: ['work'],
    ...meta,
  },
})
const stats = {
  success: true,
  data: { guild_id: guild, total_load: '2', total_load_p: '2219030', total_capacity_p: '8315500' },
}
const { queue, power, divide, counts, changes, recent, projected, span } = model
const { sweep, texture } = module('undertone-sound', {
  react: {},
  './hearing': {},
  './sonify': module('sonify'),
  './undertone-model': model,
})
const { include } = module('undertone-watch', { react: {}, './undertone-model': model, './undertone-read': {} })
test('count each machine once, distinguish a waiting task and honor known and muted hands', () => {
  const sample = queue(
    stamp([
      row(),
      row(),
      row(3, 'MINE', '1-45'),
      row(4, 'REFINE', '1-65'),
      row(13, 'RAID', '1-12'),
      row(44, 'BUILD', actor, '0'),
    ]),
    base,
  )
  assert.equal(sample.waiting, 1)
  assert.equal(sample.jobs.length, 4)
  assert.doesNotMatch(JSON.stringify(sample), /unnecessary|sensitive|challenge|target_id/)
  const { within, beyond } = divide(sample, new Set([actor, '1-45']), new Set(['1-65']))
  assert.deepEqual(counts(within), { BUILD: 1, MINE: 1, REFINE: 0, RAID: 0 })
  assert.deepEqual(counts(beyond), { BUILD: 0, MINE: 0, REFINE: 0, RAID: 1 })
  assert.equal(queue(stamp(Array.from({ length: 100 }, (_, i) => row(i + 1))), base).partial, true)
  assert.equal(queue(stamp(Array.from({ length: 101 }, (_, i) => row(i + 1))), base), undefined)
  assert.equal(queue(stamp([]), base).jobs.length, 0)
})
test('incomplete, stale, off-world and wrong-hand answers never become zero readings', () => {
  for (const invalid of [
    { data_ready: false },
    { chain_id: 'another' },
    { height: null },
    { indexed_height: '4800029' },
    { observed_tip: '4800079' },
    { observed_tip: '4800001' },
    { models: { work: { height: '4800028', ready: true } } },
    { models: { work: { height: '4800030', ready: false } } },
    { required_models: [] },
    { source_time: '2026-12-01' },
    { source_time: 'invalid' },
    { observed_protocol: 'v0.23.0' },
  ])
    assert.equal(queue(stamp([], invalid), base), undefined)
  assert.equal(queue(stamp([row()]), base, '1-99'), undefined)
  for (const patch of [
    { category: 'FOREIGN' },
    { block_start: null },
    { block_start: '4800031' },
    { object_id: '9-90' },
    { player_id: '..' },
  ])
    assert.equal(queue(stamp([{ ...row(), ...patch }]), base), undefined)
  assert.equal(queue(stamp([row(), row(1, 'MINE')]), base), undefined)
  assert.equal(recent(queue(stamp([]), base), base + 50001), undefined)
  assert.equal(recent(queue(stamp([]), base), base - 5001), undefined)
})
test('separate power statistics never read rounded fields or turn missing capacity into zero', () => {
  assert.deepEqual(power(stats, guild, base), { load: 2219.03, capacity: 8315.5, at: base })
  assert.equal(power(stats, '0-5', base), undefined)
  for (const n of [null, 3.1, '123.5', '99999999999999999999999', true, ''])
    assert.equal(power({ ...stats, data: { ...stats.data, total_capacity_p: n } }, guild, base), undefined)
  assert.equal(power({ ...stats, success: false }, guild, base), undefined)
})
test('local fallback counts unfinished frames and booked rigs, ignores elapsed and absent hands', () => {
  const p = {
    id: actor,
    guildId: guild,
    observedAt: base,
    structs: [
      { id: '5-22', built: true },
      { id: '5-42', built: false, hp: 0 },
    ],
    mine: { online: true, structId: '5-12' },
    refine: { online: false, structId: '5-23' },
    fleetStatus: 'away',
  }
  const { jobs, reached } = model.physical(
    [undefined, p, { ...p, guildId: '0-5' }, { ...p, observedAt: base - 110000 }],
    guild,
    base,
  )
  assert.equal(reached, 1)
  assert.deepEqual(counts(jobs), { BUILD: 1, MINE: 1, REFINE: 0, RAID: 0 })
})
test('successive queues distinguish changing pages, restarts and a single observed frame', () => {
  const first = queue(stamp([row(), row(11, 'RAID', '1-99')]), base)
  const second = { ...queue(stamp([row(1, 'BUILD', actor, '4800011')]), base + 20000), height: first.height + 1 }
  const delta = changes(first, second)
  assert.equal(delta.arrived.length, 1)
  assert.equal(delta.left.length, 2)
  assert.equal(changes(first, { ...second, at: base + 90000 }), undefined)
  assert.equal(changes(second, first), undefined)
  const zero = { frames: new Map(), log: [] },
    muted = new Set(['1-99'])
  const a = include(zero, { guild: first, hand: { ...first, jobs: first.jobs.slice(0, 1) } }, muted)
  const b = include(a, { guild: second, hand: second }, muted)
  assert.equal(b.frames.get('5-1'), first.height)
  assert.doesNotMatch(JSON.stringify(b.log), /raid|paid|succeeded|finished|2 tasks/i)
  assert.match(b.log[0].text, /came into view.*faded/)
  assert.equal(include(b, { guild: first }, muted).report.guild, undefined)
})
test('the pressure breath and near and far machine textures remain distinct in mono', () => {
  const c = { BUILD: 1, MINE: 3, REFINE: 2, RAID: 1 }
  const field = { within: c, beyond: c, power: power(stats, guild, base) }
  const wave = sweep(field)
  assert.equal(wave.length, 9)
  assert.equal(wave[0].side, 'center')
  assert.deepEqual(sweep(projected(field, 'beyond', 'MINE')), [{ kind: 'MINE', side: 'beyond', count: 3 }])
  assert.equal(sweep({}).length, 0)
  const rms = (data, start = 0, end = 0.736) => {
    const cut = data.slice(32000 * start, 32000 * end)
    return Math.sqrt(cut.reduce((sum, v) => sum + v * v, 0) / cut.length)
  }
  for (const mark of wave) {
    const data = texture(mark)
    assert.equal(data.length, 32000 * 0.736)
    assert.ok(data.every((x) => Number.isFinite(x) && Math.abs(x) < 0.75))
    assert.ok(rms(data) > 0.005)
    if (mark.side === 'beyond') {
      assert.equal(rms(data, 0.28, 0.38), 0)
      assert.ok(rms(data, 0.04, 0.2) > 0.004 && rms(data, 0.42, 0.59) > 0.004)
    } else if (mark.side === 'within') assert.ok(rms(data, 0.28, 0.38) > 0)
  }
})
function reader() {
  const calls = [],
    publicReads = [],
    control = new AbortController(),
    state = { now: base, answer: stats }
  const service = module(
    'undertone-read',
    {
      './orders/protocol': proto,
      './undertone-model': model,
      './orders': {
        async guildWorkRead(id, g, scope, signal) {
          assert.equal(signal, control.signal)
          calls.push({ id, g, scope })
          if (state.busy) throw new proto.ApiError(429, 'busy')
          return stamp([row()], scope === 'hand' && state.gap ? { data_ready: false } : {})
        },
      },
    },
    {
      Date: class extends Date {
        static now() {
          return state.now
        }
      },
      fetch: async (url, options) => {
        publicReads.push({ url, options })
        return { ok: !state.retry, headers: { get: () => state.retry }, json: async () => state.answer }
      },
    },
  )
  return { calls, publicReads, state, control, service }
}
test('public observation never calls private services, posts, redirects or uses credentials', async () => {
  const { calls, publicReads, state, control, service } = reader()
  const data = await service.observe({ guild, at: base }, control.signal)
  assert.ok(data.power && !data.guild && !data.hand)
  assert.equal(calls.length, 0)
  const [{ url, options }] = publicReads
  assert.equal(url, 'https://crew.oh.energy/api/guild/0-1/power/stats')
  assert.ok(!options.headers && !options.body && !options.method)
  assert.equal(options.credentials, 'omit')
  assert.equal(options.redirect, 'error')
  assert.equal(options.referrerPolicy, 'no-referrer')
  state.now += span
  await assert.rejects(service.observe({ guild, at: base }, control.signal))
  await assert.rejects(service.observe({ guild: '0-99', at: state.now }, control.signal))
  await assert.rejects(service.observe({ guild, hand: '../', at: state.now }, control.signal))
  assert.equal(publicReads.length, 1)
})
test('a linked observation preserves each answer independently, cancellation discards late observations', async () => {
  const { calls, state, control, service } = reader()
  const rule = { guild, hand: actor, at: base }
  state.gap = true
  const sample = await service.observe(rule, control.signal)
  assert.ok(sample.guild && sample.power && !sample.hand)
  assert.deepEqual(
    calls.map((c) => c.scope),
    ['guild', 'hand'],
  )
  assert.ok(calls.every((c) => c.id === actor && c.g === guild))
  const pending = service.observe(rule, control.signal)
  control.abort()
  await assert.rejects(pending)
  await assert.rejects(service.observe(rule, control.signal))
  assert.equal(calls.length, 4)
})
test('public and signed read limits prevent further requests during backoff', async () => {
  const { calls, state, control, service, publicReads } = reader()
  const rule = { guild, hand: actor, at: base }
  state.busy = true
  state.retry = '120'
  await service.observe(rule, control.signal)
  state.now += 90000
  await service.observe(rule, control.signal)
  assert.equal(calls.length, 2)
  assert.equal(publicReads.length, 1)
  state.now += 31000
  await service.observe(rule, control.signal)
  assert.equal(publicReads.length, 2)
})
test('the signed read is pinned to the selected hand and guild, preserving stamps only for work', async () => {
  const identity = { wallet: 'guest', address: 'synthetic', playerId: actor, guildId: guild }
  const device = { pubkey: new Uint8Array([1, 2]) }
  const calls = [],
    signed = [],
    control = new AbortController()
  const gateway = module('orders/guild', {
    '@scure/base': { hex: { encode: () => 'unused' } },
    './keys': {
      signText: async (_, message) => {
        signed.push(message)
        return 'login'
      },
    },
    './protocol': {
      ...proto,
      request: async (url, body, token) => {
        const path = new URL(url).pathname
        calls.push({ path, url, body, token })
        if (path === '/api/timestamp') return { data: { unix_timestamp: '1797999999' } }
        if (path === '/api/auth/token')
          return { data: { player_id: actor, access_token: 'never-persist', expires_in: 300 } }
        return stamp([row()])
      },
    },
  })
  const orders = module('orders', {
    './orders/guild': { ...gateway, guestConnection: async () => ({ identity, device }) },
    './orders/protocol': proto,
    './orders/keys': {},
    './orders/tx': {},
    './orders/errors': {},
  })
  await orders.connectWallet()
  for (const [id, g, scope] of [
    ['1-27', guild, 'guild'],
    [actor, '0-5', 'hand'],
    [actor, guild, '../'],
    ['0-25', guild, 'hand'],
  ])
    await assert.rejects(orders.guildWorkRead(id, g, scope, control.signal))
  assert.equal(calls.length, 0)
  const [mine, community] = await Promise.all(
    ['hand', 'guild'].map((s) => orders.guildWorkRead(actor, guild, s, control.signal)),
  )
  assert.equal(mine.meta.height, '4800030')
  assert.equal(community.data[0].object_id, '5-1')
  assert.equal(signed.length, 1)
  assert.match(signed[0], /^LOGIN_GUILD0-1ADDRESSsyntheticDATETIME/)
  assert.ok(calls.every((c) => new URL(c.url).origin === 'https://crew.oh.energy'))
  assert.deepEqual(
    calls
      .slice(2)
      .map((c) => c.path)
      .sort(),
    ['/api/work/guild/0-1/page/1', '/api/work/player/1-25'],
  )
  assert.ok(calls.slice(2).every((c) => !c.body && c.token === 'never-persist'))
  assert.deepEqual(await orders.guildRead('/another', actor), [row()])
  control.abort()
  await assert.rejects(orders.guildWorkRead(actor, guild, 'hand', control.signal))
  assert.equal(calls.length, 5)
})
