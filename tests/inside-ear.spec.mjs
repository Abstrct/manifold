// The real ear, contact marks and stereo samples on an inert clock. No
// browser, sound device, private profile or game connection is needed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function offline(file) {
  const source = readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8')
  return compileFunction(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    ['exports', 'require', 'window', 'document', 'navigator', 'Date'],
  )
}
const deny = () => assert.fail('Unexpected dependency or access to the shared listener')
const sonify = {}
offline('sonify')(sonify, deny)
const earModule = offline('inside-ear')
const mark = (slot, more = {}) => ({ slot, state: 'idle', strength: 1, scar: 0, ...more })
const scene = (hands, sense = 'whole', focus) => ({
  hands,
  sense,
  focus,
  next: { slot: Math.max(-1, ...hands.map((h) => h.slot)) + 1 },
  quiet: true,
})
const world = scene([
  mark(0, { work: 'mine', cut: 0.5 }),
  mark(1, { work: 'refine', heat: 0.1 }),
  mark(2, { state: 'power', strain: 1 }),
  mark(3, { state: 'visitor' }),
  mark(4, { state: 'lost', strain: 0.7, work: 'mine' }),
])
function harness() {
  let time = 1_800_000_000_000,
    serial = 0
  const timers = new Map(),
    played = [],
    pulses = [],
    cues = [],
    live = new Set()
  const win = Object.assign(new EventTarget(), {
    setTimeout(cb, ms) {
      timers.set(++serial, { cb, at: time + ms })
      return serial
    },
    clearTimeout(id) {
      timers.delete(id)
    },
  })
  const doc = Object.assign(new EventTarget(), { hidden: false })
  const navigator = {
    vibrate: (pulse) => {
      pulses.push(pulse)
      return true
    },
  }
  const master = {}
  const ctx = Object.assign(new EventTarget(), {
    state: 'running',
    resume: deny,
    createBuffer(channels, frames, hz) {
      assert.equal(hz, sonify.sampleRate)
      assert.equal(channels, 2)
      const data = [new Float32Array(frames), new Float32Array(frames)]
      return { data, getChannelData: (i) => data[i] }
    },
    createBufferSource() {
      return {
        playbackRate: {},
        connect(node) {
          this.node = node
          live.add(this)
        },
        disconnect() {
          live.delete(this)
        },
        start() {
          if (ctx.refuse) throw Error('No playback available')
          played.push({ at: time, source: this, active: live.size })
        },
        stop() {
          if (ctx.refuse) throw Error('Not started')
          this.stopped = true
        },
      }
    },
  })
  const sound = { ctx, outer: master, isolated: false, drive: deny, stop: deny, play: deny, attend: deny }
  const lib = {}
  earModule(
    lib,
    (id) => (id === './hearing' ? { sound } : id === './sonify' ? sonify : deny()),
    win,
    doc,
    navigator,
    { now: () => time },
  )
  const mix = { active: true, level: 0.5, still: false, mono: false, width: 1, pitch: 1, haptics: true }
  const gate = { defer: 0, blocked: 0, speaking: false }
  const hearing = { active: true, mix, relayGate: gate, scanning: false }
  const options = { pace: 1, onCue: (cue) => cues.push(cue) }
  const ear = new lib.InsideEar()
  function advance(ms) {
    const until = time + ms
    for (;;) {
      const entry = [...timers].sort((a, b) => a[1].at - b[1].at)[0]
      if (!entry || entry[1].at > until) break
      timers.delete(entry[0])
      time = entry[1].at
      entry[1].cb()
    }
    time = until
  }
  function clear() {
    assert.equal(timers.size, 0)
    assert.equal(live.size, 0)
    assert.notEqual(gate.cut, ear.stop)
  }
  return {
    ...lib,
    ear,
    gate,
    master,
    sound,
    hearing,
    mix,
    options,
    ctx,
    live,
    win,
    doc,
    navigator,
    advance,
    timers,
    played,
    pulses,
    cues,
    clear,
    update: (s = world) => ear.update(s, hearing, options),
    jump: (ms) => (time += ms),
  }
}
function stats(data) {
  let peak = 0,
    energy = 0,
    slope = 0,
    last = -1
  for (let i = 0; i < data.length; i++) {
    peak = Math.max(peak, Math.abs(data[i]))
    energy += data[i] ** 2
    if (i > 0) slope += (data[i] - data[i - 1]) ** 2
    if (data[i] !== 0) last = i
  }
  return {
    peak,
    rms: Math.sqrt(energy / data.length),
    brightness: slope / energy,
    last: last / sonify.sampleRate,
  }
}
function sample(hand, sense = 'whole', props = {}) {
  const h = harness()
  Object.assign(h.mix, props)
  h.update(scene([hand], sense))
  h.advance(330)
  h.ear.stop()
  return h.played[0].source.buffer.data.map(stats)
}

test('a whole pressure print carries lived work and strain, with no invented work from a powered or lost rig', () => {
  const { insideCues } = harness()
  assert.deepEqual(insideCues(world, 0), [
    { kind: 'strain', slot: 2, count: 2 },
    { kind: 'pressure', slot: 2, count: 1 },
    { kind: 'grit', slot: 0, count: 1 },
    { kind: 'vapor', slot: 1, count: 1 },
  ])
  assert.equal(insideCues({ ...world, sense: 'touch' }, 0)[0].slot, 3)
  assert.deepEqual(insideCues({ ...world, sense: 'absence' }, 0), [{ kind: 'hollow', slot: 5, count: 0 }])
  assert.deepEqual(insideCues(world, 0, 4), [{ kind: 'hollow', slot: 4, count: 1 }])
  assert.deepEqual(insideCues(scene([mark(5, { rig: 'both' })], 'hunger'), 0), [
    { kind: 'quiet', slot: 5, count: 1 },
  ])
  assert.deepEqual(insideCues(scene([mark(5, { strain: undefined })], 'power'), 0), [])
  assert.deepEqual(insideCues(scene([]), 0, 'absence'), [])
  assert.deepEqual(insideCues(world, 0, 65535), [])
})

test('128 active hands share one finite stereo source while every bearing can be heard', () => {
  const h = harness()
  const s = scene(Array.from({ length: 128 }, (_, i) => mark(i, { work: 'mine', strain: 0.45 })))
  const slots = new Set()
  for (let n = 0; n < 128; n++) {
    const cues = h.insideCues(s, n)
    slots.add(cues.find((c) => c.kind === 'grit').slot)
    assert.ok(cues.length <= 4)
  }
  assert.equal(slots.size, 128)
  for (let i = 0; i < 200; i++) h.update({ ...s })
  assert.equal(h.timers.size, 1)
  h.advance(18_000)
  assert.ok(h.played.length >= 5)
  for (const entry of h.played) {
    assert.equal(entry.active, 1)
    assert.equal(entry.source.node, h.master)
    for (const channel of entry.source.buffer.data) {
      const { peak, rms, last } = stats(channel)
      assert.ok(peak < 0.35 && rms > 0 && rms < 0.05)
      assert.ok(last < 1.2)
      assert.equal(channel[0], 0)
    }
  }
  assert.equal(h.pulses.length, 0)
  h.ear.stop()
  h.clear()
})

test('vapor has the higher spectral edge, strain tightens supply and mono preserves the material', () => {
  const grit = sample(mark(0, { work: 'mine' }), 'hunger')[0]
  const steam = sample(mark(0, { work: 'refine' }), 'hunger')[0]
  const free = sample(mark(0, { strain: 0 }), 'power')[0]
  const load = sample(mark(0, { strain: 0.95 }), 'power')[0]
  assert.ok(steam.brightness > grit.brightness && grit.brightness > free.brightness)
  assert.ok(load.rms > free.rms * 1.6)
  assert.ok(load.last < free.last)
  const [a, b] = sample(mark(0, { work: 'mine' }), 'hunger', { mono: true })
  assert.deepEqual(a, b)
  const [near, far] = sample(mark(0, { work: 'mine' }), 'hunger')
  assert.ok(near.rms > far.rms * 2)
  const [left, right] = sample(mark(1, { work: 'mine' }), 'hunger')
  assert.ok(right.rms > left.rms * 2)
  const [narrow, opposite] = sample(mark(0, { work: 'mine' }), 'hunger', { width: 0.2 })
  assert.ok(narrow.rms > opposite.rms && narrow.rms < opposite.rms * 1.4)
})

test('manual touch preserves the hand mark. Absence leaves more than 0.8 seconds of empty reply', () => {
  const h = harness()
  h.update()
  h.ear.feel(2)
  h.update({ ...world, focus: 2 })
  h.advance(600)
  assert.equal(h.played.length, 1)
  assert.equal(h.cues[0].slot, 2)
  assert.deepEqual(h.pulses, [[15, 44, 15, 44, 15]])
  h.ear.feel('absence')
  assert.equal(h.pulses.length, 1)
  assert.deepEqual(h.cues.at(-1), { kind: 'hollow', slot: 5, count: 0 })
  const channel = h.played.at(-1).source.buffer.data[0]
  assert.ok(stats(channel).last < 0.32)
  assert.ok(stats(channel).rms > 0)
  assert.ok(channel.subarray(sonify.sampleRate * 0.32).every((v) => v === 0))
  h.mix.haptics = false
  h.ear.feel(1)
  assert.equal(h.pulses.length, 1)
  h.ear.stop()
  h.clear()
})

test('releasing a focused hand immediately restores the group without a second answer after render', () => {
  const h = harness()
  h.update({ ...world, focus: 1 })
  h.ear.feel()
  assert.deepEqual(h.cues, [{ kind: 'strain', slot: 2, count: 2 }])
  h.update(world)
  h.advance(550)
  assert.equal(h.played.length, 1)
  h.ear.stop()
  h.clear()
})

test('shared mute, stillness, quiet hours, covers, sweeps, speech and urgent readings cut the foreground', () => {
  for (const change of [
    (h) => (h.mix.level = 0),
    (h) => (h.mix.active = false),
    (h) => (h.mix.still = true),
    (h) => (h.hearing.active = false),
    (h) => (h.options.quiet = true),
    (h) => (h.options.paused = true),
    (h) => (h.hearing.scanning = true),
    (h) => (h.gate.speaking = true),
    (h) => (h.gate.defer = Number.MAX_SAFE_INTEGER),
    (h) => (h.gate.blocked = Number.MAX_SAFE_INTEGER),
    (h) => (h.hearing.caption = { priority: 70 }),
    (h) => (h.sound.isolated = true),
    (h) => (h.sound.outer = undefined),
    (h) => (h.ctx.state = 'suspended'),
    (h) => (h.doc.hidden = true),
    (h) => (h.mix.width = NaN),
    (h) => (h.mix.pitch = 0),
  ]) {
    const h = harness()
    h.update()
    h.ear.feel(1)
    change(h)
    h.update()
    h.clear()
    h.ear.feel(0)
    h.advance(9000)
    assert.equal(h.played.length, 1)
    assert.ok(h.played[0].source.stopped)
  }
})

test('context transitions, page changes, listener interruption and remount leave no stale pulse', () => {
  for (const end of [
    (h) => h.ctx.dispatchEvent(new Event('statechange')),
    (h) => h.doc.dispatchEvent(new Event('visibilitychange')),
    (h) => h.doc.dispatchEvent(new Event('freeze')),
    (h) => h.win.dispatchEvent(new Event('pagehide')),
    (h) => h.gate.cut(),
    (h) => h.ear.stop(),
  ]) {
    const h = harness()
    h.update()
    h.ear.feel(1)
    const stale = [...h.timers.values()][0]
    end(h)
    h.clear()
    assert.equal(h.pulses.at(-1), 0)
    h.update()
    stale.cb()
    assert.equal(h.played.length, 1)
    h.advance(330)
    assert.equal(h.played.length, 2)
    h.played[1].source.onended()
    assert.equal(h.live.size, 0)
    h.ear.stop()
    h.ear.stop()
    h.clear()
  }
})

test('a busy shared gate, failed playback and late event loop cannot emit or replay a stale source', () => {
  const h = harness()
  h.gate.cut = deny
  h.update()
  assert.equal(h.gate.cut, deny)
  h.clear()
  delete h.gate.cut
  h.ctx.refuse = true
  h.update()
  h.ear.feel(1)
  h.clear()
  h.ctx.refuse = false
  h.update()
  const timer = [...h.timers.values()][0]
  h.timers.clear()
  h.jump(60000)
  timer.cb()
  h.clear()
  assert.equal(h.played.length, 0)
})

test('pace controls the interval independently of motion, master level and preferred signal pitch', () => {
  const counts = []
  for (const pace of [0.5, 1, 2]) {
    const h = harness()
    h.options.pace = pace
    h.mix.pitch = 0.92
    h.update()
    h.advance(12000)
    assert.ok(h.played.every((p) => p.source.playbackRate.value === 0.92))
    counts.push(h.played.length)
    h.ear.stop()
    h.clear()
  }
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2])
})
