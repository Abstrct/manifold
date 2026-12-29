// Recorded public observations and a fake audio graph. No sign-in, outbound
// request, microphone, room storage or order adapter enters these tests.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'
const source = (name) => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')
function load(name, deps = {}, api = {}) {
  const exports = {}
  const js = ts.transpileModule(source(name + '.ts').replaceAll('import.meta.env.BASE_URL', "''"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  compileFunction(js, ['exports', 'require', ...Object.keys(api)])(
    exports,
    (key) => {
      assert.ok(key in deps, 'Unexpected dependency ' + key)
      return deps[key]
    },
    ...Object.values(api),
  )
  return exports
}
const contact = load('contact')
const { iris, vela, identify, edge, fresh } = contact
const { observations, events, hands, accounts } = JSON.parse(source('contact-record.json'))
const chorus = JSON.parse(source('chorus.json'))
const [ready, call, arrival, home, clear] = observations
function witness(row = ready, far = iris, near = vela) {
  return {
    Player: { id: far.id, planetId: far.world, fleetId: far.fleet },
    Fleet: {
      owner: far.id,
      id: far.fleet,
      commandStruct: far.ship,
      locationId: row.where,
      status: row.where === near.world ? 'away' : 'onStation',
    },
    Struct: { id: far.ship, owner: far.id, type: '1', locationId: far.fleet, operatingAmbit: row.layer },
    structAttributes: { health: '75', isBuilt: true, isOnline: true, isDestroyed: false },
    Planet: { id: near.world, owner: near.id, locationListStart: row.guest },
  }
}
const read = (r, w = witness(r), local = chorus) => identify(iris, vela, local, w, r.at, r.height)

test('the public encounter reproduces its recorded edges at their true spacing after the local fourth beat', () => {
  assert.equal(new Set(chorus).size, 33)
  assert.equal(chorus[32], vela.id)
  assert.ok(!chorus.includes(iris.id))
  assert.equal(hands.length, 33)
  assert.ok(
    hands.every(
      (h, i) => h.slot === i && h.id === 'memory-' + i && Number.isFinite(h.watts) && !Object.hasOwn(h, 'owner'),
    ),
  )
  assert.equal(hands.at(-1).name, 'Vela')
  assert.deepEqual(
    observations.map((o) => o.kind),
    ['ready', 'call', 'visitor', 'return', 'clear'],
  )
  assert.equal(home.at - arrival.at, 13997)
  // Layer is Vela's. Position and visitor membership concern Iris.
  const sightings = observations.map((row) => read(row, witness({ ...row, layer: 'land' })))
  const own = observations.map((row, i) =>
    identify(
      vela,
      iris,
      [iris.id],
      witness({ ...row, where: vela.world, guest: '' }, vela, iris),
      row.at,
      row.height,
    ),
  )
  assert.ok(sightings.every((w) => w?.owner === iris.id))
  assert.ok(own.every((w) => w?.owner === vela.id))
  const replay = observations.slice(1).map((w, i) => {
    const side = i === 0 || i === 3 ? own : sightings
    return { signal: edge(side[i], side[i + 1]), time: (w.at - call.at + 7680) / 1000 }
  })
  assert.deepEqual(events, replay)
  assert.deepEqual(
    replay.map((e) => e.signal),
    ['call', 'visitor', 'return', 'clear'],
  )
  assert.equal(edge(null, sightings[2]), null)
  assert.equal(edge(sightings[2], null), null)
})

test('the two exported observations expose no fictional shot or seizure', () => {
  const { loadAccount, align } = load('accounts')
  const pair = {}
  for (const side of ['visitor', 'home']) {
    pair[side] = loadAccount(JSON.stringify(accounts[side]), side)
    const a = pair[side]
    assert.equal(a.exercise, false)
    assert.equal('2-' + a.planet, vela.world)
    assert.equal('9-' + a.fleet, iris.fleet)
    assert.equal(a.departure, arrival.height)
    assert.deepEqual(
      a.fragments.map((f) => [f.cycle, f.effect]),
      [
        [arrival.height, 'entered'],
        [home.height, 'withdrew'],
      ],
    )
  }
  const matches = align(pair)
  assert.ok(matches.slice(2, 5).every((m) => !m.left && !m.right))
  assert.deepEqual(
    matches.filter((m) => !m.gap).map((m) => m.cause),
    ['arrival', 'resolution'],
  )
})

test('my own body cannot impersonate a foreign signal, even if both installations acquire the same hands', () => {
  const valid = witness(arrival)
  assert.equal(read(arrival, valid, [...chorus, iris.id]), null)
  assert.equal(read(arrival, valid, []).there, true)
  assert.equal(identify(iris, iris, [], valid, arrival.at, arrival.height), null)
  const reverse = witness({ ...ready, where: vela.world }, vela, iris)
  assert.equal(identify(vela, iris, [iris.id], reverse, ready.at, ready.height).owner, vela.id)
  assert.equal(identify(vela, iris, chorus, reverse, ready.at, ready.height), null)
  const faults = {
    Player: { id: vela.id, planetId: vela.world, fleetId: vela.fleet },
    Fleet: {
      owner: vela.id,
      id: vela.fleet,
      commandStruct: vela.ship,
      locationId: iris.world,
      status: 'onStation',
    },
    Struct: { id: vela.ship, owner: vela.id, type: 4, locationId: vela.fleet, operatingAmbit: 'unknown' },
    structAttributes: { health: 0, isBuilt: false, isOnline: false, isDestroyed: true },
    Planet: { id: iris.world, owner: iris.id, locationListStart: vela.fleet },
  }
  for (const [key, changes] of Object.entries(faults)) {
    assert.equal(read(arrival, { ...valid, [key]: null }), null)
    for (const [field, value] of Object.entries(changes)) {
      assert.equal(read(arrival, { ...valid, [key]: { ...valid[key], [field]: value } }), null, key + '.' + field)
    }
  }
  assert.equal(read(ready, { ...witness(), Planet: valid.Planet }), null)
  assert.equal(read(arrival, { ...valid, Planet: witness().Planet }), null)
})

test('invalid numeric coercions never supply hull health, command type or a clock', () => {
  const w = witness()
  assert.ok(
    read(ready, {
      ...w,
      Struct: { ...w.Struct, type: 1 },
      structAttributes: { ...w.structAttributes, health: 1 },
    }),
  )
  for (const x of [
    true,
    '1.0',
    '0x01',
    '1e0',
    1.5,
    0,
    -2,
    null,
    [1],
    NaN,
    Infinity,
    'Infinity',
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.equal(read(ready, { ...w, Struct: { ...w.Struct, type: x } }), null)
    assert.equal(read(ready, { ...w, structAttributes: { ...w.structAttributes, health: x } }), null)
    assert.equal(read({ ...ready, height: x }), null)
    assert.equal(read({ ...ready, at: x }), null)
  }
})

test('correlated loads, clocks, fleet activity elsewhere, and stale readings cannot be replies', () => {
  const before = read(ready)
  const active = read(call)
  const noise = witness(call)
  noise.Struct.operatingAmbit = ready.layer
  noise.Player.name = iris.name
  noise.Player.capacity = 8450.121
  noise.Planet.locationListStart = '9-800'
  assert.equal(edge(before, read(call, noise)), null)
  for (const patch of [
    { owner: vela.id },
    { ship: vela.ship },
    { fleet: vela.fleet },
    { position: vela.world },
    { at: before.at },
    { at: before.at - 1 },
    { height: before.height - 1 },
    { height: NaN },
    { at: before.at + 16000 },
    { at: before.at + 60000 },
    { layer: 'space' },
  ]) {
    assert.equal(edge(before, { ...active, ...patch }), null)
  }
  assert.equal(fresh(before, before.at - 1), false)
  assert.equal(fresh(before, before.at + 15999), true)
  assert.equal(fresh(before, before.at + 16000), false)
  assert.equal(fresh(null, before.at), false)
  assert.equal(edge(before, { ...active, at: before.at + 15999 }), 'call')
  assert.equal(edge(before, { ...active, layer: 'water' }), 'answer')
  assert.equal(edge(before, read(arrival)), 'visitor')
})

test('a stale or unrelated public clock invalidates even matching hull and orbit readings', async () => {
  let header = { height: String(ready.height), time: new Date(ready.at).toISOString(), chain_id: 'local-test' }
  const { Player, Fleet, Struct, structAttributes, Planet } = witness()
  const feed = {
    '/structs/player/': { Player },
    '/structs/fleet/': { Fleet },
    '/structs/planet/': { Planet },
    '/structs/struct/': { Struct, structAttributes },
    '/cosmos/base/': { block: { header } },
  }
  const { sight } = load(
    'contact-radio',
    {
      react: {},
      './network': { LCD: 'offline:' },
      './orders/protocol': { CHAIN: 'local-test' },
      './contact': contact,
    },
    {
      Date: { now: () => ready.at, parse: Date.parse },
      fetch: async (path, request) => {
        assert.equal(request.credentials, 'omit')
        assert.equal(request.cache, 'no-store')
        const key = Object.keys(feed).find((k) => path.startsWith('offline:' + k))
        assert.ok(key)
        return { ok: true, json: async () => feed[key] }
      },
    },
  )
  const observe = () => sight(false, chorus, new AbortController().signal)
  assert.equal((await observe()).owner, iris.id)
  for (const offset of [5001, -20000]) {
    header.time = new Date(ready.at + offset).toISOString()
    assert.equal(await observe(), null)
  }
  header.time = new Date(ready.at).toISOString()
  header.chain_id = 'other'
  assert.equal(await observe(), null)
})

const tones = load('sonify')
const local = load('reach-sound', { './sonify': tones })
const { rate, remotePCM, edges, tide } = load('other-sound')
function rms(samples, from, to) {
  const cells = samples.subarray(Math.round(from * rate), Math.round(to * rate))
  return Math.sqrt(cells.reduce((sum, n) => sum + n * n, 0) / cells.length)
}
test('the projected fourth knock follows my clock. The foreign cue and repeating tide follow their own', () => {
  const gap = local.reachPCM('hunger'),
    ghost = local.reachPCM('imagine')
  assert.equal(rate, tones.sampleRate)
  assert.equal(local.hungerCycle * 2, events[0].time)
  assert.equal(rms(gap, 1.53, 2.08), 0)
  assert.ok(rms(ghost, 1.53, 2.08) > 0.04)
  assert.equal(tide, 2.719)
  assert.deepEqual(edges, [0.027, 0.223, 0.713])
  assert.ok(edges[1] - edges[0] < 0.2 && edges[2] - edges[1] > 0.48)
  const foreign = remotePCM('tide')
  assert.equal(foreign.length, Math.round(rate * tide))
  assert.ok(rms(foreign, 1.53, 2.08) > 0.01)
  for (const at of edges) assert.ok(rms(foreign, at, at + 0.053) > 0.04)
  assert.equal(rms(foreign, 0, 0.027), 0)
  const replies = []
  for (const key of ['visitor', 'call', 'clear', 'answer', 'uncertain', 'tide', 'presence']) {
    const samples = remotePCM(key)
    assert.deepEqual(samples, remotePCM(key))
    assert.ok(
      samples.every((n) => Number.isFinite(n) && Math.abs(n) < 1),
      key,
    )
    assert.ok(rms(samples, 0, samples.length / rate) > 0.01, key)
    assert.equal(samples[0], 0)
    assert.ok(Math.abs(samples.at(-1)) < 0.0001)
    assert.ok(!replies.some((r) => Buffer.compare(Buffer.from(r.buffer), Buffer.from(samples.buffer)) === 0))
    replies.push(samples)
  }
})

function param() {
  return {
    value: 1,
    history: [],
    setValueAtTime(x, t) {
      this.value = x
      this.history.push([x, t])
    },
    setTargetAtTime(x, t) {
      this.setValueAtTime(x, t)
    },
    linearRampToValueAtTime(x, t) {
      this.setValueAtTime(x, t)
    },
    cancelScheduledValues() {},
  }
}
const node = (data = {}) => ({
  ...data,
  connect(target) {
    this.link = target
    return target
  },
  disconnect() {
    this.link = undefined
  },
})
class Graph {
  currentTime = 5
  state = 'running'
  destination = node()
  sources = []
  createDynamicsCompressor() {
    return node({ threshold: param(), knee: param(), ratio: param(), release: param() })
  }
  createGain() {
    return node({ gain: param() })
  }
  createStereoPanner() {
    return node({ pan: param() })
  }
  createBuffer(channels, n, hz) {
    const pcm = new Float32Array(n)
    return { getChannelData: () => pcm, duration: n / hz }
  }
  createBufferSource() {
    const s = node({
      playbackRate: param(),
      start(t) {
        this.startTime = t
      },
      stop(t) {
        this.stopTime = t ?? 0
      },
    })
    this.sources.push(s)
    return s
  }
}
function audio() {
  const vibration = []
  const mocks = {
    window: { setTimeout() {}, clearTimeout() {} },
    navigator: {
      vibrate(n) {
        vibration.push(n)
        return true
      },
    },
    AudioContext: Graph,
  }
  const { RemoteVoice } = load('other-sound', {}, mocks)
  const { sound, defaults } = load(
    'hearing',
    {
      './sonify': tones,
      './reach-sound': local,
      './dream-sound': load('dream-sound', { './sonify': tones }),
      './name-call': load('name-call'),
    },
    mocks,
  )
  sound.load = async () => {}
  return { RemoteVoice, sound, vibration, settings: { ...defaults, active: true, haptics: false } }
}
// Measure effective routing, independently of how the buses are named.
function pathGain(source) {
  let gain = 1
  for (let n = source; n; n = n.link) if (n.gain) gain *= n.gain.value
  return gain
}
test('holding my breath silences every local hand and the phantom while an outside pulse continues', async () => {
  const { RemoteVoice, sound, settings } = audio()
  await sound.mix(settings)
  const graph = sound.ctx
  sound.hunger(hands, true, 'body')
  const inside = graph.sources.filter((s) => s.loop)
  const motors = inside.filter((s) => s.buffer.duration === 1.28)
  assert.equal(motors.length, 33)
  assert.equal(new Set(motors.map((s) => s.startTime)).size, 1)
  assert.ok(inside.every((s) => pathGain(s) > 0))
  const voice = new RemoteVoice(graph, sound.outer)
  graph.currentTime += 1.34
  voice.play('tide')
  const other = graph.sources.at(-1)
  assert.equal(other.buffer.duration, tide)
  assert.ok(other.loop)
  const count = graph.sources.length
  voice.play('tide')
  assert.equal(graph.sources.length, count)
  const level = pathGain(other)
  assert.ok(level > 0)
  sound.holdBreath(true)
  assert.ok(inside.every((s) => pathGain(s) === 0 && s.stopTime === undefined))
  assert.equal(pathGain(other), level)
  assert.equal(other.stopTime, undefined)
  voice.level(true)
  assert.ok(pathGain(other) < level * 0.25)
  voice.level(false)
  sound.holdBreath(false)
  assert.ok(inside.every((s) => pathGain(s) > 0 && s.stopTime === undefined))
  assert.equal(graph.sources.length, count)
  voice.rest()
  assert.notEqual(other.stopTime, undefined)
  voice.close()
  sound.releaseReach(true)
  assert.ok(inside.every((s) => s.stopTime !== undefined))
  await sound.mix({ ...settings, active: false })
  assert.equal(sound.outer, undefined)
})

test('call and visitor have opposite bearings and the foreign rhythm also has a tactile signature', () => {
  const { RemoteVoice, vibration } = audio(),
    graph = new Graph()
  const voice = new RemoteVoice(graph, graph.destination)
  voice.play('call')
  const call = graph.sources.at(-1)
  assert.ok(call.link.pan.value < 0)
  voice.play('visitor', 1, true)
  const arrival = graph.sources.at(-1)
  const [[start], [end]] = arrival.link.pan.history
  assert.ok(start > 0.8 && end > 0 && end < start)
  assert.deepEqual(vibration[0], [46, 150, 38, 452, 169])
  voice.play('visitor', 0)
  assert.equal(graph.sources.at(-1).link.pan.value, 0)
  assert.equal(vibration.length, 1)
  voice.close()
  assert.ok(graph.sources.every((s) => s.stopTime !== undefined))
  assert.equal(vibration[1], 0)
  voice.play('visitor', 1, true)
  assert.equal(vibration.length, 2)
})

test('a motionless presence has no arrival transients and cannot stack or trigger a vibration', () => {
  const { RemoteVoice, vibration } = audio()
  const graph = new Graph()
  const voice = new RemoteVoice(graph, graph.destination)
  assert.ok(remotePCM('quiet').every((sample) => sample === 0))
  voice.play('presence', 1, true)
  const baseline = graph.sources[0]
  assert.ok(baseline.loop)
  assert.equal(baseline.buffer.duration, tide)
  const swell = baseline.buffer.getChannelData(0)
  assert.ok(rms(swell, 0, 0.08) < 0.001)
  assert.ok(rms(swell, 0.56, 0.71) > 0.04)
  voice.play('presence', 1, true)
  assert.equal(graph.sources.length, 1)
  voice.play('tide', 1, true)
  assert.notEqual(baseline.stopTime, undefined)
  const pulse = graph.sources.at(-1)
  assert.equal(pulse.stopTime, undefined)
  assert.ok(rms(pulse.buffer.getChannelData(0), 0, 0.08) > 0.04)
  voice.play('presence')
  assert.notEqual(pulse.stopTime, undefined)
  voice.rest()
  assert.ok(graph.sources.every((s) => s.stopTime !== undefined))
  voice.play('quiet', 1, true)
  voice.close()
  assert.deepEqual(vibration, [])
})
