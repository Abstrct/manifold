// Isolated council books, guest keys, clocks and local duties. The only
// identity lookups are intercepted here. No profiles or game connections.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import { createRequire } from 'node:module'
import { secp256k1 } from '@noble/curves/secp256k1'
import { sha256 } from '@noble/hashes/sha2'
import { hex } from '@scure/base'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const compiled = new Map()
const start = 1798000000000
const ids = ['1-124', '1-243', '1-329', '1-485', '1-567', '1-678', '1-703']
function council(size = 3) {
  const identities = new Map()
  const state = { time: start, lookups: [], inspect: undefined }
  class Time extends Date {
    static now() {
      return state.time
    }
  }
  async function checkAddress(wallet, address) {
    state.lookups.push(address)
    assert.equal(wallet, 'guest')
    const found = identities.get(address)
    assert.ok(found)
    if (state.inspect) await state.inspect(found)
    return found
  }
  const stations = ids.map((mine, i) => {
    const key = secp256k1.utils.randomPrivateKey(),
      pubkey = secp256k1.getPublicKey(key)
    const addressFor = (bytes) => 'synthetic' + hex.encode(bytes)
    const guildId = '0-' + (1 + (i % 3)),
      address = addressFor(pubkey)
    const identity = { wallet: 'guest', permissions: '1', address, playerId: mine, guildId }
    identities.set(address, identity)
    const values = new Map()
    const storage = {
      setItem: (k, v) => values.set(k, v),
      getItem: (key) => values.get(key) ?? null,
      removeItem: (key) => values.delete(key),
    }
    const seen = []
    const deps = {
      react: {},
      './hearing': {},
      './orders/keys': {
        addressFor,
        loadGuest: async (id) => {
          assert.equal(id, address)
          return { playerId: mine, pubkey, encrypted: 'secret words', name: 'local alias' }
        },
        signText: async (id, text) => {
          assert.equal(id, address)
          assert.match(text, /^MANIFOLD\.COUNCIL\.1\|structstestnet-111\|/)
          seen.push(text)
          return hex.encode(
            secp256k1
              .sign(sha256(new TextEncoder().encode(text)), key, { lowS: true, prehash: false })
              .toCompactRawBytes(),
          )
        },
      },
    }
    function model(name) {
      if (!compiled.has(name)) {
        const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
        compiled.set(
          name,
          ts.transpileModule(source, {
            compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
          }).outputText,
        )
      }
      const out = {}
      const sandbox = {
        Date: Time,
        localStorage: storage,
        fetch: async () => {
          throw Error('no transport')
        },
        window: { clearTimeout() {} },
        navigator: {
          locks: {
            request: async (k, fn) => {
              assert.ok(k.endsWith(mine))
              return fn()
            },
          },
        },
      }
      compileFunction(compiled.get(name), ['exports', 'require', ...Object.keys(sandbox)])(
        out,
        (mod) => {
          if (mod in deps) return deps[mod]
          assert.match(mod, /^@(noble|scure)\//)
          return require(mod)
        },
        ...Object.values(sandbox),
      )
      deps['./' + name] = out
      return out
    }
    const protocol = model('orders/protocol')
    protocol.identify = checkAddress
    const duties = model('collective')
    model('contact')
    const sensor = model('accord-sensor')
    sensor.publicGet = async (path, signal) => {
      assert.ok(signal instanceof AbortSignal)
      const p = stations.find((s) => path === '/structs/player/' + s.mine)
      return { Player: p && { id: p.mine, guildId: p.identity.guildId } }
    }
    const mark = model('accord-council-mark'),
      book = model('accord-council-book'),
      actions = model('accord-council-actions')
    const fleetId = '9-' + (11 + i),
      planetId = '2-' + (11 + i)
    const ship = { type: 1, id: '5-' + (11 + i), locationId: fleetId, built: true, online: true, hp: 6 }
    const body = {
      id: mine,
      guildId,
      planetId,
      fleetId,
      observedAt: start,
      capacity: 400,
      load: 120,
      powerVerified: true,
      fleetLocation: planetId,
      fleetStatus: 'onStation',
      visitor: '',
      structs: [ship],
    }
    const mind = {
      preview: false,
      identity,
      identities: [identity],
      tasks: {},
      sortie: {},
      duties: { plans: {} },
      campaign: { fleets: {} },
      conductor: { active: false, options: { reserve: 25 } },
      assembly: { frames: [] },
      state: { time: new Date(start).toISOString(), bodies: { [mine]: body }, bodyStatus: { [mine]: 'live' } },
    }
    const access = { mine, current: () => mind }
    const get = () => book.memory(mine).hearing
    const voice = () => book.response(get(), mine)
    const receive = (s) => actions.admit(access, s.raw)
    const answer = (action) => actions.answer(access, get(), action)
    const hold = () => actions.take(access, get())
    return {
      mine,
      storage,
      seen,
      mark,
      book,
      actions,
      duties,
      model,
      identity,
      access,
      mind,
      ship,
      body,
      get,
      voice,
      receive,
      answer,
      hold,
      seat: { id: mine, guild: guildId },
      vote: () => voice().vote,
      report: () => voice().report,
    }
  })
  const [h, b, c, d] = stations
  const call = (cause = 'home', term = 5) =>
    h.actions.propose(
      h.access,
      stations.slice(1, size).map((s) => s.seat),
      cause,
      term,
    )
  return { h, b, c, d, stations, state, call }
}

test('only addressed hands can admit a current, correctly bound Council mark after checking control', async () => {
  const { h, b, c, d, call, state } = council()
  const { actions, access, mark } = h
  const signal = new AbortController()
  assert.deepEqual(await actions.findSeat(access, b.mine, signal.signal), b.seat)
  for (const id of [h.mine, '1-0', '1-10\n', '1-[test]', 'https://example.test', '1-7364'])
    await assert.rejects(actions.findSeat(access, id, signal.signal))
  signal.abort()
  await assert.rejects(actions.findSeat(access, b.mine, signal.signal))
  for (const [guests, cause, term] of [
    [[b.seat], 'home', 5],
    [[c.seat, b.seat, b.seat], 'home', 5],
    [[b.seat, c.seat], 'trade', 5],
    [[b.seat, c.seat], 'spare', 20],
    [[b.seat, { ...c.seat, guild: 'other' }], 'home', 5],
    [[h.seat, b.seat], 'home', 5],
  ])
    await assert.rejects(actions.propose(access, guests, cause, term))
  assert.equal(h.seen.length, 0)
  await call()
  const invitation = h.vote(),
    raw = invitation.raw
  assert.equal(h.seen.length, 1)
  assert.equal(h.get().quorum, 2)
  assert.equal(h.get().supporters, 1)
  assert.ok(!h.get().passed)
  assert.ok(actions.shareable(access, invitation))
  assert.deepEqual(mark.previewCouncil(raw), invitation)
  assert.ok(raw.length < 730)
  assert.doesNotMatch(raw, /secret|synthetic|local alias|testnet|wrapped|transaction|wallet/i)
  assert.doesNotMatch(h.storage.getItem(h.book.bookKey(h.mine)), /secret|synthetic|local alias|testnet|wallet/)
  for (const altered of [
    raw + '|',
    raw + '\n',
    raw.replace('home', 'spare'),
    raw.replace('|5|', '|05|'),
    raw.replace('@0-1', '@0-2'),
    raw.replace('|call|', '|close|'),
    raw.replace(c.mine, d.mine),
    raw.replace('COUNCIL.1', 'HELLO.1'),
    raw.slice(0, -2),
  ])
    assert.throws(() => mark.previewCouncil(altered))
  assert.throws(() => mark.previewCouncil(raw, start - 1))
  assert.throws(() => mark.previewCouncil(raw, start + mark.sessionLength))
  await assert.rejects(d.receive(invitation))
  await assert.rejects(h.receive(invitation))
  const others = 'echo.bodyBearings',
    muted = 'echo.voices.' + b.mine + '.' + b.identity.guildId + '.muted'
  b.storage.setItem(others, JSON.stringify([b.mine, c.mine]))
  await assert.rejects(b.receive(invitation))
  b.storage.removeItem(others)
  b.storage.setItem(muted, JSON.stringify([c.mine]))
  await assert.rejects(b.receive(invitation))
  b.storage.removeItem(muted)
  const id = b.identity.guildId
  b.identity.guildId = '0-84'
  await assert.rejects(b.receive(invitation))
  b.identity.guildId = id
  assert.equal(state.lookups.length, 0)
  h.identity.permissions = '0'
  await assert.rejects(b.receive(invitation))
  assert.equal(b.get(), undefined)
  h.identity.permissions = '1'
  await b.receive(invitation)
  assert.deepEqual(state.lookups, [h.identity.address, h.identity.address])
  assert.equal(b.voice().stance, 'missing')
  assert.equal(b.seen.length, 0)
  assert.equal(b.actions.shareable(b.access, invitation), false)
  await assert.rejects(b.receive(invitation))
  await assert.rejects(b.answer('close'))
  await assert.rejects(h.answer('support'))
  await assert.rejects(h.answer('hold'))
  assert.deepEqual(h.duties.readPledges(), [])
})

test('six seats require four voices, overlapping votes count once and conflict never adds support', async () => {
  const { h, b, c, d, call, stations } = council(6)
  await call('spare', 30)
  const invite = h.vote()
  assert.equal(h.get().quorum, 4)
  for (const p of stations.slice(1, 6)) {
    await p.receive(invite)
    await p.answer('support')
  }
  await assert.rejects(b.answer('oppose'))
  await assert.rejects(b.hold())
  await h.receive(b.vote())
  await assert.rejects(h.receive(b.vote()))
  await h.receive(c.vote())
  assert.equal(h.get().supporters, 3)
  assert.ok(!h.get().passed)
  await assert.rejects(h.hold())
  await h.receive(d.vote())
  assert.ok(h.get().passed)
  const foreign = await b.mark.signVoice(b.identity, { ...b.vote().voice, action: 'oppose' }, () => true)
  await h.receive(foreign)
  assert.equal(h.get().supporters, 3)
  assert.equal(h.book.response(h.get(), b.mine).stance, 'conflict')
  assert.ok(!h.get().passed)
  await assert.rejects(h.receive(b.vote()))
  await b.answer('withdraw')
  await h.receive(b.vote())
  await assert.rejects(h.receive(foreign))
  assert.equal(h.book.response(h.get(), b.mine).stance, 'withdraw')
  await h.receive(stations[4].vote())
  await h.receive(stations[5].vote())
  assert.ok(h.get().passed)
  assert.equal(h.get().supporters, 5)
  const p = await h.hold()
  assert.equal(p.watts, 100)
  assert.equal(p.expiresAt - p.createdAt, 1800000)
  assert.equal(h.duties.reserveFor(h.duties.readPledges(), h.mine), 100)
  await assert.rejects(h.hold())
  await assert.rejects(h.actions.release(h.access, 'another.duty'))
  await assert.rejects(c.actions.release(c.access, p.id))
})

test('one duty is deliberate, cancellable and independent from withdrawal, release reports and closure', async () => {
  const { h, b, c, call, state } = council()
  await call()
  const invite = h.vote()
  await b.receive(invite)
  await c.receive(invite)
  await b.answer('support')
  const yes = b.vote()
  await c.answer('oppose')
  await assert.rejects(c.hold())
  await assert.rejects(h.answer('hold'))
  const watch = await b.hold()
  assert.equal(watch.rehearsal, false)
  assert.equal(watch.watts, 0)
  assert.equal(watch.expiresAt, start + 300000)
  assert.equal(b.duties.dutyFor(b.duties.readPledges(), b.mine).id, watch.id)
  await b.answer('hold')
  const report = b.report()
  await assert.rejects(h.receive(report))
  await h.receive(yes)
  await h.receive(report)
  assert.equal(h.get().supporters, 2)
  assert.ok(h.actions.shareable(h.access, invite))
  const chairDuty = await h.hold()
  assert.ok(b.actions.shareable(b.access, report))
  await h.receive(c.vote())
  await c.receive(yes)
  assert.ok(c.get().passed)
  await assert.rejects(c.hold())
  state.time += 1000
  await b.actions.release(b.access, watch.id)
  assert.ok(!b.actions.shareable(b.access, report))
  await assert.rejects(b.hold())
  await b.answer('release')
  await h.receive(b.report())
  assert.equal(h.book.response(h.get(), b.mine).report.voice.action, 'release')
  await assert.rejects(h.receive(report))
  await b.answer('withdraw')
  assert.ok(!b.actions.shareable(b.access, yes))
  assert.ok(!b.actions.shareable(b.access, report))
  await h.receive(b.vote())
  assert.equal(h.get().supporters, 1)
  assert.ok(!h.get().passed)
  await assert.rejects(h.receive(yes))
  await assert.rejects(b.answer('support'))
  assert.equal(h.duties.dutyFor(h.duties.readPledges(), h.mine).id, chairDuty.id)
  await h.answer('close')
  assert.ok(h.actions.shareable(h.access, h.vote()))
  assert.ok(!h.actions.shareable(h.access, invite))
  await b.receive(h.vote())
  assert.ok(b.get().closed)
  await assert.rejects(b.receive(c.vote()))
  h.book.forgetHere(h.mine, h.get().proposal.id)
  assert.equal(h.get(), undefined)
  await h.actions.release(h.access, chairDuty.id)
  assert.equal(h.duties.dutyFor(h.duties.readPledges(), h.mine), undefined)
  assert.deepEqual(c.duties.readPledges(), [])
})

test('late votes cannot undo withdrawal, forgetting, an early close, or the 15 minute expiry', async () => {
  const { h, b, c, state, call } = council()
  await call('spare', 15)
  const invite = h.vote()
  await b.receive(invite)
  await b.answer('support')
  const yes = b.vote()
  await b.answer('withdraw')
  await h.receive(b.vote())
  assert.equal(h.book.response(h.get(), b.mine).stance, 'withdraw')
  await assert.rejects(h.receive(yes))
  await h.answer('close')
  await c.receive(h.vote())
  assert.equal(c.get(), undefined)
  await assert.rejects(c.receive(invite))
  b.book.forgetHere(b.mine, b.get().proposal.id)
  await assert.rejects(b.receive(invite))
  state.time += h.mark.sessionLength
  for (const p of [h, b, c]) {
    assert.equal(p.get(), undefined)
    assert.ok(!p.actions.shareable(p.access, invite))
    await p.book.prune(p.mine)
    assert.equal(p.storage.getItem(p.book.bookKey(p.mine)), null)
  }
  b.storage.setItem(
    b.book.bookKey(b.mine),
    JSON.stringify({ forgotten: [], marks: [invite.raw], until: state.time + 5000 }),
  )
  assert.throws(b.get)
})

test('changing authority, cancellation, conflicting duties and new marks block a pending hold', async () => {
  const { h, b, c, state, call } = council()
  await call()
  await b.receive(h.vote())
  await b.answer('support')
  await h.receive(b.vote())
  await c.receive(h.vote())
  await c.answer('oppose')
  const id = h.mine
  for (const [object, key, value] of [
    [h.mind, 'preview', true],
    [h.mind.conductor, 'active', true],
    [h.mind.tasks, id, {}],
    [h.mind.sortie, 'activeId', id],
    [h.mind.state.bodyStatus, id, 'stale'],
    [h.mind.state, 'time', new Date(start - 22000).toISOString()],
    [h.body, 'powerVerified', false],
    [h.body, 'capacity', 122],
    [h.body, 'visitor', '9-4'],
    [h.body, 'fleetStatus', 'away'],
    [h.ship, 'online', false],
    [h.ship, 'hp', 0],
  ]) {
    const old = object[key]
    object[key] = value
    await assert.rejects(h.hold())
    object[key] = old
  }
  b.identity.permissions = '0'
  await assert.rejects(h.hold())
  b.identity.permissions = '1'
  let alive = true
  const access = { mine: id, current: () => (alive ? h.mind : undefined) }
  state.inspect = () => {
    alive = false
  }
  await assert.rejects(h.actions.take(access, h.get()))
  state.inspect = (found) => {
    if (found.playerId === b.mine) h.book.keep(id, c.vote())
  }
  await assert.rejects(h.hold())
  state.inspect = undefined
  assert.deepEqual(h.duties.readPledges(), [])
  const another = {
    id: 'another',
    playerId: id,
    guildId: h.identity.guildId,
    role: h.duties.roles[1],
    watts: 0,
    target: 'A different watch',
    createdAt: start,
    expiresAt: start + 50000,
    rehearsal: false,
  }
  assert.equal(h.duties.pledge(another, 200), '')
  await assert.rejects(h.hold())
  assert.equal(h.duties.readPledges().length, 1)
})

test('a power vote holds only the agreed margin above existing promises and current safety limits', async () => {
  const { h, b, call, state } = council()
  await call('spare', 30)
  await b.receive(h.vote())
  await b.answer('support')
  await h.receive(b.vote())
  const p = {
    id: 'another',
    playerId: h.mine,
    guildId: h.identity.guildId,
    role: h.duties.roles[0],
    watts: 60,
    target: 'A different watch',
    createdAt: start,
    expiresAt: start + 3600000,
    rehearsal: false,
  }
  assert.equal(h.duties.pledge(p, 300), '')
  h.mind.conductor.options.reserve = 120
  h.body.capacity = 399
  await assert.rejects(h.hold())
  h.body.capacity = 400
  const held = await h.hold()
  assert.equal(h.duties.reserveFor(h.duties.readPledges(), h.mine), 160)
  state.time += h.mark.sessionLength + 1
  assert.equal(h.get(), undefined)
  assert.equal(h.duties.reserveFor(h.duties.readPledges(), h.mine), 160)
  await h.actions.release(h.access, held.id)
  assert.equal(h.duties.reserveFor(h.duties.readPledges(), h.mine), 60)
})

test('Council sound preserves six distinct seat counts and the absence of an answer in mono', () => {
  const { h } = council()
  const { sampleRate } = h.model('sonify')
  const { position, answerPCM } = h.model('accord-council-sound')
  assert.equal(position(1, 6), -1)
  assert.equal(position(6, 6), 1)
  const level = (pcm, a, b) =>
    pcm.slice(Math.round(a * sampleRate), Math.round(b * sampleRate)).reduce((m, n) => m + Math.abs(n), 0)
  for (let n = 1; n <= 6; n++) {
    const miss = answerPCM({ n, stance: 'missing', holding: false })
    for (let i = 0; i < n; i++) assert.ok(level(miss, i * 0.087, i * 0.087 + 0.05) > 0)
    assert.equal(level(miss, n * 0.087 + 0.1, 1.41), 0)
    const voices = ['support', 'oppose', 'withdraw', 'conflict'].map((stance) =>
      answerPCM({ n, stance, holding: false }),
    )
    for (const pcm of voices) {
      assert.ok(level(pcm, n * 0.087 + 0.12, 1.3) > 0)
      assert.ok(pcm.every((v) => Number.isFinite(v) && Math.abs(v) < 1))
    }
    const sums = voices.map((x) => level(x, n * 0.087 + 0.12, 1.3))
    assert.equal(new Set(sums).size, 4)
    const held = answerPCM({ n, stance: 'support', holding: true })
    assert.ok(level(held, n * 0.087 + 0.57, 1.4) > level(voices[0], n * 0.087 + 0.57, 1.4))
  }
})

test('overlap reports keep testimony separate from my real hold and lose quorum on withdrawal or early release', async () => {
  const { h, b, c, state, call } = council()
  await call('home', 5)
  const yes = h.vote()
  await b.receive(yes)
  await c.receive(yes)
  await b.answer('support')
  await c.answer('support')
  await h.receive(b.vote())
  await h.receive(c.vote())
  const overlap = () => h.actions.overlap(h.get(), h.mine, h.duties.readPledges(), state.time)
  assert.deepEqual(overlap(), { local: false, reports: 0, until: undefined })
  const p = await b.hold()
  await b.answer('hold')
  await h.receive(b.report())
  assert.deepEqual(overlap(), { local: false, reports: 1, until: undefined })
  state.time += 1000
  await c.hold()
  await c.answer('hold')
  await h.receive(c.report())
  assert.deepEqual(overlap(), { local: false, reports: 2, until: start + 300000 })
  state.time += 1000
  const local = await h.hold()
  await h.answer('hold')
  assert.deepEqual(overlap(), { local: true, reports: 2, until: start + 301000 })
  await h.actions.release(h.access, local.id)
  assert.deepEqual(overlap(), { local: false, reports: 2, until: start + 300000 })
  await b.actions.release(b.access, p.id)
  await b.answer('release')
  await h.receive(b.report())
  assert.deepEqual(overlap(), { local: false, reports: 1, until: undefined })
  await c.answer('withdraw')
  await h.receive(c.vote())
  assert.deepEqual(overlap(), { local: false, reports: 0, until: undefined })
})

test('four and five seats need three explicit voices and whole-proposal agreement', async () => {
  for (const size of [4, 5]) {
    const { h, b, c, call } = council(size)
    await call('spare', 15)
    assert.equal(h.get().quorum, 3)
    await b.receive(h.vote())
    await c.receive(h.vote())
    await b.answer('support')
    await h.receive(b.vote())
    assert.ok(!h.get().passed)
    await c.answer('support')
    const original = c.vote().voice
    for (const change of [{ cause: 'home' }, { minutes: 5 }, { seats: [...original.proposal.seats].reverse() }]) {
      const different = { ...original.proposal, ...change }
      const seal = await c.mark.signVoice(c.identity, { ...original, proposal: different }, () => true)
      await assert.rejects(h.receive(seal))
      assert.ok(!h.get().passed)
    }
    await h.receive(c.vote())
    assert.ok(h.get().passed)
  }
})

test('a stale local signer or corrupted signer mapping cannot create a local duty', async () => {
  const { h, b, call } = council()
  await call()
  await b.receive(h.vote())
  await b.answer('support')
  await h.receive(b.vote())
  const original = h.identity.address
  h.identity.address = 'changed'
  await assert.rejects(h.hold())
  h.identity.address = original
  const publicKey = b.identity.address
  b.identity.address = 'changed'
  await assert.rejects(h.hold())
  b.identity.address = publicKey
  const k = h.book.bookKey(h.mine)
  const record = JSON.parse(h.storage.getItem(k))
  record.marks[1] = record.marks[1].replace('support', 'oppose')
  h.storage.setItem(k, JSON.stringify(record))
  assert.throws(h.get)
  assert.deepEqual(h.duties.readPledges(), [])
})
