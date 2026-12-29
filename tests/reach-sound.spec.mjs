// No browser speakers, network, profile or game data needed. Render the real
// envelopes and record graph operations on the production mixer.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function load(file, deps = {}, globals = {}) {
  const source = readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source.replace('import.meta.env.BASE_URL', "'/'"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  compileFunction(outputText, ['exports', 'require', ...Object.keys(globals)])(
    exports,
    (name) => deps[name],
    ...Object.values(globals),
  )
  return exports
}
const sonify = load('sonify')
const reach = load('reach-sound', { './sonify': sonify })
const dreaming = load('dream-sound', { './sonify': sonify })
const { reachPCM } = reach
const { sampleRate, bearing } = sonify
const states = ['working', 'waiting', 'ready', 'credited', 'blocked', 'charge', 'power', 'visitor', 'lost']
const events = ['handoff', 'credit', 'payout', 'late', 'surprise', 'arrival']
const hands = Array.from({ length: 32 }, (_, slot) => ({ slot, state: states[slot % states.length] }))

const rms = (pcm, from, to) => {
  const region = pcm.subarray(Math.round(from * sampleRate), Math.round(to * sampleRate))
  return Math.sqrt(region.reduce((sum, x) => sum + x * x, 0) / region.length)
}

test('the unanswered third beat is empty on every channel until the projection answers', () => {
  const vacant = reachPCM('vacant')
  assert.ok(rms(vacant, 0.03, 0.2) > 0.08)
  assert.ok(rms(vacant, 0.53, 0.7) > 0.08)
  assert.equal(rms(vacant, 1.03, 2.32), 0)
  for (const kind of ['body', 'turn', 'supply', 'unknown']) {
    const reply = reachPCM(kind)
    const start = Math.round(1.03 * sampleRate)
    assert.deepEqual(reply.subarray(0, start), vacant.subarray(0, start))
    assert.ok(rms(reply, 1.03, 1.5) > 0.04)
  }
  assert.equal(rms(reachPCM('turn'), 1.51, 2.32), 0)
  assert.ok(rms(reachPCM('body'), 1.03, 1.07) > 0.15)
  assert.ok(rms(reachPCM('supply'), 1.03, 1.07) < 0.04)
  assert.ok(rms(reachPCM('supply'), 1.55, 1.9) > 0.04)
})

test('all contacts, transitions and predictions are repeatable, audible and bounded', () => {
  const kinds = [...states, ...events, 'open', 'withdraw', 'vacant', 'body', 'turn', 'supply', 'unknown']
  const levels = new Set()
  for (const kind of kinds) {
    const pcm = reachPCM(kind)
    const level = rms(pcm, 0, pcm.length / sampleRate)
    levels.add(level)
    assert.ok(level > 0.02 && level < 0.18, kind)
    assert.ok(
      pcm.every((x) => Math.abs(x) < 0.76),
      kind,
    )
    assert.equal(pcm[0], 0)
    assert.ok(Math.abs(pcm.at(-1)) < 0.001)
    assert.deepEqual(pcm, reachPCM(kind))
  }
  assert.equal(levels.size, kinds.length)
  assert.equal(rms(reachPCM('lost'), 0.84, 1.28), 0)
})

function param(value = 1) {
  return {
    value,
    ramps: 0,
    cancelScheduledValues() {},
    setTargetAtTime(x) {
      this.ramps++
      this.value = x
    },
    setValueAtTime(x) {
      this.value = x
    },
    linearRampToValueAtTime(x) {
      this.value = x
    },
  }
}
function node(fields = {}) {
  return {
    connect(target) {
      return (this.target = target)
    },
    disconnect() {
      this.target = undefined
    },
    ...fields,
  }
}
class Context {
  state = 'running'
  currentTime = 1
  sources = []
  oscillators = []
  destination = node()
  createDynamicsCompressor() {
    return node({ threshold: param(), knee: param(), ratio: param(), release: param() })
  }
  createGain() {
    return node({ gain: param() })
  }
  createStereoPanner() {
    return node({ pan: param() })
  }
  createBuffer(channels, size) {
    const samples = new Float32Array(size)
    return { getChannelData: () => samples }
  }
  createBufferSource() {
    const s = node({
      playbackRate: param(),
      start(t, offset) {
        this.at = t
        this.offset = offset
      },
      stop(t) {
        this.end = t
      },
    })
    this.sources.push(s)
    return s
  }
  createOscillator() {
    const s = node({
      frequency: param(),
      start() {},
      stop(t) {
        this.end = t
      },
    })
    this.oscillators.push(s)
    return s
  }
}

async function fixture() {
  const vibrations = []
  const navigator = {
    vibrate(pattern) {
      vibrations.push(pattern)
      return true
    },
  }
  const { sound, defaults } = load(
    'hearing',
    {
      './sonify': sonify,
      './dream-sound': dreaming,
      './reach-sound': load('reach-sound', { './sonify': sonify }, { navigator }),
    },
    {
      AudioContext: Context,
      window: { clearTimeout() {}, setTimeout() {} },
      navigator,
    },
  )
  sound.load = async () => {} // No ambient asset fetch in the offline fixture.
  const mix = { ...defaults, active: true, haptics: true }
  await sound.mix(mix)
  const sources = sound.ctx.sources
  const loops = () => sources.filter((s) => s.loop && !s.end)
  return { sound, mix, vibrations, sources, loops }
}

const sleeping = Array.from({ length: 33 }, (_, slot) => ({ slot, state: 'mine', load: 300, capacity: 1000 }))
const dreamStates = ['mine', 'refine', 'build', 'rest', 'ready', 'blocked', 'lost', 'visitor', 'credit']

test('Dreaming textures have smooth seams, distinct levels and softened marks in mono', () => {
  const levels = new Set()
  for (const state of dreamStates) {
    const pcm = dreaming.dreamPCM(state)
    assert.deepEqual(pcm, dreaming.dreamPCM(state))
    assert.ok(
      pcm.every((x) => Math.abs(x) < 0.34),
      state,
    )
    assert.ok(Math.abs(pcm[0] - pcm.at(-1)) < 0.01, state)
    const level = rms(pcm, 0, pcm.length / sampleRate)
    assert.ok(level > 0.008 && level < 0.12, state)
    levels.add(level)
    for (const count of [1, 2, 3]) {
      const recall = dreaming.dreamPCM(state, count)
      assert.equal(Math.abs(recall[0]), 0)
      assert.ok(Math.abs(recall.at(-1)) < 0.0001)
      assert.ok(recall.every((x) => Math.abs(x) < 0.34))
      for (let i = 0; i < count; i++) {
        assert.ok(rms(recall, i * 0.17 + 0.05, i * 0.17 + 0.12) > 0.025)
        assert.ok(rms(recall, i * 0.17 + 0.165, i * 0.17 + 0.17) < 0.002)
      }
      if (state === 'lost') assert.equal(rms(recall, 1, 1.6), 0)
    }
  }
  assert.equal(levels.size, dreamStates.length)
})

test('Dreaming holds 33 separate bearings, fades lost and changed hands and tracks measured load', async () => {
  const { sound, mix, sources, loops } = await fixture()
  sound.dream(sleeping)
  const original = loops()
  assert.equal(original.length, 33)
  assert.equal(new Set(original.map((s) => s.offset)).size, 33)
  assert.equal(new Set(original.map((s) => s.buffer)).size, 1)
  assert.equal(sound.ctx.oscillators.length, 1)
  for (const [slot, s] of original.entries()) {
    assert.equal(s.target.target.pan.value, bearing(slot))
    assert.ok(s.target.gain.value > 0)
  }
  const rate = original[32].playbackRate.value
  const level = original[32].target.gain.value
  for (let i = 0; i < 300; i++) sound.dream(sleeping.toReversed())
  assert.equal(sources.length, 33)
  for (const s of original) {
    assert.equal(s.playbackRate.ramps, 0)
    assert.equal(s.target.gain.ramps, 1)
    assert.equal(s.target.target.pan.ramps, 0)
  }
  const next = sleeping
    .with(3, { ...sleeping[3], state: 'lost' })
    .with(5, { ...sleeping[5], state: 'refine' })
    .with(32, { ...sleeping[32], load: 920 })
  sound.dream(next)
  assert.equal(sources.length, 34)
  assert.equal(loops().length, 32)
  assert.equal(original[3].target.gain.value, 0)
  assert.equal(original[5].target.gain.value, 0)
  assert.ok(original[3].end > sound.ctx.currentTime + 2)
  assert.notEqual(sources.at(-1).buffer, original[5].buffer)
  assert.ok(original[32].playbackRate.value > rate)
  assert.ok(original[32].target.gain.value > level)
  assert.equal(original[0].target.gain.value, level)
  await sound.mix({ ...mix, mono: true, width: 0.75, level: 0.2, ambience: 0 })
  assert.equal(sources.length, 34)
  const master = original[0].target.target.target.target
  assert.equal(master.channelCount, 1)
  assert.equal(master.gain.value, 0.2)
  for (const s of loops()) assert.equal(s.target.gain.value, 0)
  assert.equal(original[32].target.target.pan.value, bearing(32) * 0.75)
  await sound.mix({ ...mix, active: false })
  assert.equal(master.gain.value, 0)
  assert.equal(loops().length, 0)
  assert.ok(sound.ctx.oscillators.every((s) => s.end))
  await sound.mix(mix)
  assert.equal(loops().length, 32)
  sound.dream(null)
  assert.equal(loops().length, 0)
  assert.ok(sound.ctx.oscillators.every((s) => s.end))
})

test('Dreaming suppresses alerts, outer rooms, vibration and speech until morning replay is dismissed', async () => {
  const { sound, mix, sources, vibrations, loops } = await fixture()
  const room = sound.outer
  sound.reach(hands, 'Extract', false, 'body')
  sound.play('visitor', 1)
  const alert = sources.at(-1)
  sound.dream(sleeping)
  assert.equal(room.gain.value, 0)
  assert.equal(sound.outer, undefined)
  assert.equal(sound.isolated, true)
  assert.ok(alert.end)
  assert.equal(loops().length, 33)
  const count = sources.length
  const buzzes = vibrations.length
  sound.reachEvent('power', 32)
  sound.play('ready', 8, true)
  sound.hunger(hands)
  assert.equal(sound.say('unwelcome speech'), false)
  assert.equal(sources.length, count)
  assert.equal(vibrations.length, buzzes)
  sound.dream([])
  assert.equal(loops().length, 0)
  sound.dreamRecall(32, 'credit')
  const memory = sources.at(-1)
  assert.equal(memory.loop, false)
  assert.equal(memory.target.target.pan.value, bearing(32))
  assert.deepEqual(memory.buffer.getChannelData(0), dreaming.dreamPCM('credit', 3))
  sound.dreamRecall(3, 'lost')
  assert.ok(memory.end)
  const mostRecent = sources.at(-1)
  assert.equal(vibrations.length, buzzes)
  await sound.mix({ ...mix, active: false })
  assert.ok(mostRecent.end)
  sound.dreamRecall(1, 'build')
  assert.equal(sources.at(-1), mostRecent)
  await sound.mix(mix)
  sound.dream(null)
  assert.equal(room.gain.value, 1)
  assert.equal(sound.isolated, false)
  sound.play('power', 0)
  assert.notEqual(sources.at(-1), mostRecent)
  assert.ok(Array.isArray(vibrations.at(-1)))
})

test('a suspended morning gesture only plays the latest memory and cannot outlive dismissal', async () => {
  const { sound, sources } = await fixture()
  sound.dream([])
  const ctx = sound.ctx
  ctx.state = 'suspended'
  ctx.resume = async () => {
    await Promise.resolve()
    ctx.state = 'running'
  }
  await Promise.all([sound.dreamRecall(0, 'mine'), sound.dreamRecall(32, 'refine')])
  assert.equal(sources.length, 1)
  assert.equal(sources[0].target.target.pan.value, bearing(32))
  ctx.state = 'suspended'
  const interrupted = sound.dreamRecall(1, 'ready')
  sound.dream(null)
  await interrupted
  assert.equal(sources.length, 1)
  assert.ok(sources[0].end)
})

test('all 32 bearings begin together, survive repeated updates and release independently of alerts', async () => {
  const { sound, mix, sources, vibrations, loops } = await fixture()
  sound.reach(hands, 'Extract', false, 'body')
  const original = loops()
  const count = sources.length
  assert.equal(original.length, 33)
  assert.equal(new Set(original.map((s) => s.at)).size, 1)
  assert.equal(new Set(original.slice(0, 32).map((s) => s.offset)).size, 32)
  for (const [slot, s] of original.entries()) {
    assert.equal(s.target.target.pan.value, bearing(slot))
    assert.ok(s.target.gain.value > 0)
  }
  sound.reach(hands.toReversed(), 'Extract', false, 'turn')
  assert.equal(sources.length, count)
  assert.deepEqual(vibrations, [[39, 461, 54]])
  const speed = original[0].playbackRate.value
  const pressure = original[0].target.gain.value
  sound.reach(hands.with(0, { ...hands[0], watts: -500, steps: 2 }), 'Extract', false, 'body')
  assert.ok(original[0].playbackRate.value < speed)
  assert.ok(original[0].target.gain.value < pressure)
  sound.reach(hands, 'Extract', false, 'body')
  assert.equal(sources.length, count)
  await sound.mix({ ...mix, width: 0.6, warmth: 1.2, pitch: 1.1, mono: true })
  assert.equal(original[0].target.target.pan.value, bearing(0) * 0.6)
  assert.equal(original[0].playbackRate.value, speed * 1.2)
  assert.equal(original[32].playbackRate.value, 1.1)
  const bus = original[0].target.target.target
  // The inner gate lets us quiet all hands while preserving the master
  // output for another mind and any urgent warnings.
  const gate = bus.target
  const master = gate.target
  assert.equal(gate.gain.value, 1)
  assert.equal(master.channelCount, 1)
  assert.equal(master.gain.value, mix.level)
  sound.holdBreath(true)
  assert.equal(gate.gain.value, 0)
  assert.equal(master.gain.value, mix.level)
  sound.holdBreath(false)
  assert.equal(gate.gain.value, 1)
  sound.reach(hands.with(1, { slot: 1, state: 'lost' }), 'Refine', true, 'body')
  assert.equal(sources.length, count + 2)
  assert.ok(original[1].end && original[32].end)
  assert.equal(loops().length, 33)
  assert.ok(vibrations.at(-1).length > 3)
  sound.reach(hands, 'Refine', false, 'body')
  assert.equal(loops().length, 33)
  assert.equal(vibrations.at(-1).length, 3)
  sound.stop()
  sound.play('power', 4)
  assert.equal(loops().length, 33)
  assert.ok(bus.gain.value < 0.25)
  const urgent = sources.at(-1)
  const warning = vibrations.at(-1)
  sound.releaseReach()
  assert.equal(loops().length, 0)
  assert.equal(vibrations.at(-1), warning)
  assert.equal(urgent.end, undefined)
})

test('mute, isolated training and cancelled gestures leave no orphaned contact or prediction', async () => {
  const { sound, mix, sources, vibrations, loops } = await fixture()
  await sound.mix({ ...mix, haptics: false })
  const before = vibrations.length
  for (const kind of events) sound.reachEvent(kind, 9)
  sound.reach(hands, 'Protect', true, 'supply')
  assert.equal(loops().length, 33)
  assert.equal(vibrations.length, before)
  sound.releaseReach(true)
  assert.ok(sources.every((s) => s.end))
  sound.reach(hands, 'Protect', true, 'turn')
  assert.equal(loops().length, 33)
  sound.training('sound')
  const count = sources.length
  sound.reach(hands, 'Protect', true, 'body')
  sound.reachEvent('credit', 9)
  assert.equal(sources.length, count)
  assert.equal(loops().length, 0)
  sound.training(null)
  sound.reach(hands, 'Replicate', false, 'unknown')
  await sound.mix({ ...mix, active: false })
  assert.equal(loops().length, 0)
  sound.reach(hands, 'Extract', false, 'body')
  sound.reachEvent('arrival', 32)
  assert.ok(sources.every((s) => s.end))
})

test('first light keeps every motor in place, answers on the left, and releases the whole response', async () => {
  const { sound, loops, sources, vibrations } = await fixture()
  const linked = hands.map((h) => ({ ...h, state: 'ready' }))
  sound.reach(linked, 'Extract', false, 'unknown')
  const initial = loops()
  sound.answerLight(8450)
  const joined = loops()
  assert.equal(joined.length, 34)
  assert.ok(initial.at(-1).end)
  for (let i = 0; i < 32; i++) assert.equal(initial[i], joined[i])
  const [pulse, motor] = joined.slice(-2)
  assert.equal(pulse.target.target.pan.value, bearing(32))
  assert.ok(bearing(32) < -0.8)
  assert.equal(motor.target.target.pan.value, bearing(32))
  assert.ok(Math.abs(motor.at - pulse.at - 1.03) < 1e-5)
  const returning = sources.slice(-32)
  assert.equal(new Set(returning.map((s) => s.target.target.pan.value)).size, 32)
  for (let i = 0; i < 32; i++) assert.ok(Math.abs(returning[i].at - pulse.at - 2.03 - 0.134 * i) < 1e-5)
  assert.deepEqual(vibrations.at(-1).slice(0, 5), [39, 461, 54, 446, 155])
  sound.releaseReach(true)
  assert.equal(loops().length, 0)
  assert.ok(returning.every((s) => s.end))
  const answered = [...linked, { slot: 32, state: 'waiting' }]
  sound.reach(answered, 'Refine', false, 'unknown')
  assert.equal(loops().length, 34)
  assert.equal(loops().at(-1).target.target.pan.value, bearing(32))
  assert.equal(vibrations.at(-1).length, 5)
  sound.reach(answered.with(32, { slot: 32, state: 'lost' }), 'Refine', false, 'unknown')
  assert.equal(vibrations.at(-1).length, 3)
})

test('Hunger leaves a fourth space between the three impacts and the wave of 33', () => {
  const beat = reachPCM('hunger')
  for (const at of [0.03, 0.53, 1.03]) assert.ok(rms(beat, at, at + 0.2) > 0.08)
  assert.equal(rms(beat, 1.53, 2.08), 0)
  for (const reply of ['question', 'imagine', 'strain']) {
    const a = reachPCM(reply)
    assert.deepEqual(a.subarray(0, 1.53 * sampleRate), beat.subarray(0, 1.53 * sampleRate))
    assert.ok(rms(a, 1.53, 2.08) > 0.015)
  }
  const sweep = Array.from({ length: 33 }, (_, i) => reach.responseAt(i))
  assert.equal(new Set(sweep).size, 33)
  assert.ok(sweep.every((t) => t >= 2.08 && t + 0.36 < reach.hungerCycle))
})
test('33 voices start together, keep their phase through projection and lose one contact at a time', async () => {
  const { sound, loops } = await fixture()
  const group = Array.from({ length: 33 }, (_, slot) => ({ slot, state: slot === 32 ? 'working' : 'waiting' }))
  sound.hunger(group)
  const onset = loops()
  assert.equal(onset.length, 67)
  assert.equal(new Set(onset.map((s) => s.at)).size, 1)
  for (let i = 0; i < 33; i++)
    for (const k of [i, i + 33]) assert.equal(onset[k].target.target.pan.value, bearing(i))
  sound.hunger(group, true, 'body')
  assert.deepEqual(loops().slice(0, -1), onset.slice(0, -1))
  sound.hunger(group.with(2, { slot: 2, state: 'lost' }))
  assert.equal(loops().length, 66)
  assert.ok(onset[35].end)
  sound.hunger(group.with(32, { slot: 32, state: 'lost' }))
  assert.equal(loops().length, 34)
  sound.hunger(group)
  assert.equal(loops().length, 67)
  sound.releaseReach(true)
  assert.equal(loops().length, 0)
})

test('active rigs are distinct from a powered machine and finish before the fourth space', () => {
  const cut = reachPCM('cut'),
    smelt = reachPCM('smelt')
  assert.equal(rms(reachPCM('thread'), 0.4, 1.2), 0)
  assert.notDeepEqual(cut, smelt)
  for (const texture of [cut, smelt]) {
    assert.ok(rms(texture, 0.4, 1.2) > 0.025)
    assert.equal(rms(texture, 1.48, reach.hungerCycle), 0)
  }
})

test('only the hands sharing a measured supply change dip in pitch, without a phase reset', async () => {
  const { sound, loops } = await fixture()
  const group = Array.from({ length: 33 }, (_, slot) => ({ slot, state: 'waiting', watts: 7800 }))
  sound.hunger(group)
  const initial = loops()
  const speeds = initial.map((x) => x.playbackRate.value)
  sound.hunger(group.map((h) => ({ ...h, drop: h.slot % 2 === 0 ? 0.791 : 0 })))
  assert.equal(loops().length, 67)
  for (const [i, s] of loops().entries()) {
    assert.equal(s, initial[i])
    if (i <= 32 && i % 2 === 0) assert.ok(s.playbackRate.value < speeds[i])
    else assert.equal(s.playbackRate.value, speeds[i])
  }
  sound.hunger(group)
  assert.deepEqual(
    loops().map((s) => s.playbackRate.value),
    speeds,
  )
})
