import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

// Actual hearing hooks, foreground queue and existing hand marks. A small
// hook host and silent audio graph exercise the channel without a browser.
function offline(name) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  return compileFunction(
    ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    ['exports', 'require', 'window', 'Date', 'document'],
  )
}
const loadListener = offline('listener')
const sensory = {},
  sonify = {}
const deny = () => assert.fail('Unexpected dependency')
offline('sonify')(sonify, deny)
offline('sensory')(sensory, deny)

function hearing() {
  let now = 1_800_000_000_000,
    serial = 0
  const timers = new Map(),
    played = []
  const win = {
    clearTimeout: (n) => timers.delete(n),
    setTimeout(fn, delay) {
      timers.set(++serial, { fn, at: now + delay })
      return serial
    },
  }
  function advance(ms) {
    const stop = now + ms
    for (;;) {
      const task = [...timers].sort((a, b) => a[1].at - b[1].at)[0]
      if (!task || task[1].at > stop) break
      timers.delete(task[0])
      now = task[1].at
      task[1].fn()
    }
    now = stop
  }
  const doc = Object.assign(new EventTarget(), { hidden: false })
  const master = {}
  const node = () => ({
    connect(to) {
      this.to = to
      return to
    },
    disconnect() {
      this.to = undefined
    },
  })
  const ctx = Object.assign(new EventTarget(), {
    state: 'running',
    resume: deny,
    createBuffer(channels, n, rate) {
      assert.equal(channels, 1)
      assert.equal(rate, sonify.sampleRate)
      const data = new Float32Array(n)
      return { getChannelData: () => data }
    },
    createStereoPanner: () => ({ ...node(), pan: {} }),
    createGain: () => ({ ...node(), gain: {} }),
    createBufferSource: () => ({
      ...node(),
      playbackRate: {},
      stop() {
        this.stopped = true
      },
      start() {
        const pan = this.to,
          level = pan.to
        played.push({ source: this, at: now, master: level.to, pan: pan.pan.value, volume: level.gain.value })
      },
    }),
  })
  const sound = {
    ctx,
    isolated: false,
    outer: master,
    play() {},
    hush() {},
    stop() {},
    drive() {},
    say: () => false,
  }
  let index = 0
  const states = [],
    effects = []
  let pending = []
  const react = {
    useState(initial) {
      const key = index++
      if (!(key in states)) states[key] = typeof initial === 'function' ? initial() : initial
      return [
        states[key],
        (v) => {
          states[key] = typeof v === 'function' ? v(states[key]) : v
        },
      ]
    },
    useRef(value) {
      return react.useState({ current: value })[0]
    },
    useEffect(fn, deps) {
      const k = index++
      const prev = effects[k]
      if (!prev || !deps || deps.some((v, i) => v !== prev.deps[i]))
        pending.push(() => {
          prev?.cleanup?.()
          effects[k] = { cleanup: fn(), deps }
        })
    },
  }
  let incoming = []
  const deps = {
    react,
    './hearing': { sound },
    './sonify': sonify,
    './sensory': sensory,
    './last-ore': {},
    './perception': {
      locations: () => [],
      Perception: class {
        update() {
          const rows = incoming
          incoming = []
          return rows
        }
      },
    },
  }
  const api = {}
  loadListener(
    api,
    (id) => {
      assert.ok(id in deps, id)
      return deps[id]
    },
    win,
    class extends Date {
      static now() {
        return now
      }
    },
    doc,
  )
  const mix = { active: true, still: false, width: 0.72, pitch: 1, level: 0.6 }
  const conductor = {
    instinct: {},
    relays: [],
    relayAudible: (e) => conductor.relays.includes(e) && !!conductor.instinct,
  }
  const input = { state: { bodies: {} }, tasks: {}, assembly: { frames: [] }, identities: [{}] }
  const mind = { conductor }
  const render = (enabled = true) => {
    index = 0
    mind.hearing = api.useHearing(input, mix, deny)
    mind.hearing.readings = ['a', 'b', 'c'].map((id, slot) => ({ id, slot, kind: 'steady' }))
    api.useInstinctRelay(mind, enabled)
    for (const fn of pending) fn()
    pending = []
  }
  let seq = 0
  const add = (from = 'a', to = 'b') => {
    const event = Object.freeze({ id: ++seq, at: now, creditedAt: now, credit: 'mine', next: 'mine', from, to })
    conductor.relays = [event, ...conductor.relays.slice(0, 7)]
  }
  const alarm = () => {
    incoming = [{ id: 'a', slot: 0, name: 'A', kind: 'visitor', detail: 'Visiting fleet.', priority: 98 }]
    input.state = { bodies: {} }
    render()
  }
  const leave = () => {
    for (const effect of effects) effect?.cleanup?.()
  }
  return { render, mind, add, alarm, conductor, mix, sound, master, doc, ctx, advance, played, leave }
}

test('two real spatial marks per relay use the hand slots and shared mixer. Multiple renders cannot double-play', () => {
  const h = hearing()
  h.render()
  h.add()
  h.add('c', 'a')
  h.render()
  h.render()
  h.advance(405)
  h.render()
  h.advance(4000)
  assert.deepEqual(
    h.played.map((p) => p.pan),
    [0, 1, 2, 0].map((slot) => sonify.bearing(slot) * h.mix.width),
  )
  assert.equal(h.played[1].at - h.played[0].at, 340)
  assert.ok(h.played[0].volume < h.played[1].volume)
  for (const p of h.played) {
    assert.equal(p.master, h.master)
    assert.equal(p.source.stopped, true)
    assert.ok(p.source.buffer.getChannelData(0).some((v) => Math.abs(v) > 0))
  }
  h.render()
  h.advance(9000)
  assert.equal(h.played.length, 4)
  h.leave()
})

test('joining an active watch or enabling sound never plays an older observation', () => {
  const h = hearing()
  h.add()
  h.render()
  h.add()
  h.render(false)
  h.render(true)
  h.advance(500)
  h.mix.active = false
  h.add()
  h.render()
  h.mix.active = true
  h.render()
  h.advance(500)
  assert.deepEqual(h.played, [])
  h.add()
  h.render()
  h.advance(1300)
  assert.equal(h.played.length, 2)
  h.leave()
})

test('an alert, scan, lock loss, mute, silent mix, suspension, page exit or watch end cuts the pair before its answer', () => {
  for (const interrupt of [
    (h) => h.alarm(),
    (h) => h.mind.hearing.stop(),
    (h) => {
      h.mind.hearing.scanning = true
    },
    (h) => {
      h.mind.hearing.relayGate.speaking = true
    },
    (h) => {
      h.conductor.relayAudible = () => false
    },
    (h) => {
      h.mix.active = false
      h.render()
    },
    (h) => {
      h.mix.still = true
      h.render()
    },
    (h) => {
      h.mix.level = 0
      h.render()
    },
    (h) => {
      h.sound.isolated = true
    },
    (h) => {
      h.ctx.state = 'suspended'
      h.ctx.dispatchEvent(new Event('statechange'))
      h.ctx.state = 'running'
    },
    (h) => {
      h.doc.hidden = true
      h.doc.dispatchEvent(new Event('visibilitychange'))
      h.doc.hidden = false
    },
    (h) => {
      h.conductor.instinct = undefined
      h.render()
    },
    (h) => h.render(false),
    (h) => h.leave(),
  ]) {
    const h = hearing()
    h.render()
    h.add()
    h.render()
    h.advance(410)
    assert.equal(h.played.length, 1)
    interrupt(h)
    h.advance(2000)
    assert.equal(h.played.length, 1, String(interrupt))
    assert.equal(h.played[0].source.stopped, true)
  }
})

test('a suspended audio context stays locked, a deferred reading drops after six seconds, and the next new cue can answer', () => {
  const h = hearing()
  h.render()
  h.ctx.state = 'suspended'
  h.add()
  h.render()
  h.ctx.state = 'running'
  h.render()
  h.mind.hearing.relayGate.defer = 1_800_000_007_000
  h.add()
  h.render()
  h.advance(8000)
  assert.deepEqual(h.played, [])
  h.add()
  h.render()
  h.advance(1400)
  assert.equal(h.played.length, 2)
  h.leave()
})
