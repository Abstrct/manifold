// Exercise the signal generator without Web Audio or a physical output device.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync(new URL('../src/sonify.ts', import.meta.url), 'utf8')
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
})
const {
  motorField,
  rotor,
  processField,
  processLoop,
  sampleRate,
  material,
  renderEffect,
  point,
  bearing,
  side,
  marker,
  taps,
} = await import('data:text/javascript;base64,' + Buffer.from(js.outputText).toString('base64'))

// Read PCM from the project's actual mono WAV. Walk the chunks because an
// editor may insert title or other metadata between the format and data.
function mechanisms() {
  const file = readFileSync(new URL('../public/sound/mechanisms.wav', import.meta.url))
  assert.equal(file.toString('ascii', 0, 4), 'RIFF')
  assert.equal(file.toString('ascii', 8, 12), 'WAVE')
  let rate
  for (let pos = 12; pos + 8 <= file.length;) {
    const kind = file.toString('ascii', pos, pos + 4)
    const size = file.readUInt32LE(pos + 4)
    pos += 8
    assert.ok(pos + size <= file.length, kind + ' truncated')
    if (kind === 'fmt ') {
      assert.equal(file.readUInt16LE(pos), 1, 'linear PCM')
      assert.equal(file.readUInt16LE(pos + 2), 1, 'mono')
      assert.equal(file.readUInt16LE(pos + 14), 16, '16-bit')
      rate = file.readUInt32LE(pos + 4)
    }
    if (kind === 'data') {
      assert.ok(size / 2 >= rate * 3.8)
      const pcm = Float32Array.from({ length: size / 2 }, (_, i) => file.readInt16LE(pos + 2 * i) / 32768)
      return material(pcm, rate)
    }
    pos += size + (size % 2)
  }
  assert.fail('No audio data')
}

const bank = mechanisms()
const cues = ['power', 'charge', 'lost', 'visitor', 'work', 'recovery']
const effects = [
  ...cues,
  'mine',
  'mined',
  'refine',
  'refined',
  'paired',
  'raid',
  'volley',
  'raidWon',
  'raidLost',
  'stalled',
  'generation',
  'linked',
  'newborn',
  'damage',
  'done',
  'arrival',
  'fleet',
  'steady',
  'ready',
  'bearing',
  'beat',
  'touch',
  'yes',
  'no',
]
const rms = (samples) => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length)
const at = (seconds) => Math.round(seconds * sampleRate)

test('the four real mechanism strips are audible and mixed into their respective signals', () => {
  assert.deepEqual(
    bank.map((s) => s.length),
    [1.45, 0.45, 1.5, 0.4].map(at),
  )
  for (const strip of bank) {
    assert.ok(strip.every(Number.isFinite))
    assert.ok(strip.some((x) => Math.abs(x) > 0.9))
  }
  for (const kind of ['power', 'charge', 'work', 'done']) {
    // Exclude the shared location taps when checking the sample layer.
    const tail = (foley) => renderEffect(kind, 0, foley).subarray(at(0.218))
    assert.notDeepEqual(tail(bank), tail(undefined), kind)
  }
})

test('audible bearings follow the same field coordinates as the display when new bodies join', () => {
  const positions = []
  for (let slot = 0; slot < 64; slot++) {
    const { x, y } = point(slot)
    assert.ok(Number.isFinite(y))
    const pan = bearing(slot)
    assert.ok(Math.abs(pan) <= 1)
    assert.equal(pan, x / 310)
    assert.equal(side(slot), x < 0 ? 'Left' : 'Right')
    positions.push({ x, y, pan })
  }
  assert.ok(positions[0].pan < -0.8 && positions[1].pan > 0.8, 'opening stereo pair')
  assert.ok(Math.abs(positions[0].pan + positions[1].pan) < 1e-10, 'balanced opening pair')
  assert.equal(new Set(positions.map((p) => p.pan.toFixed(6))).size, positions.length)
  positions.forEach((p, i) => assert.deepEqual({ ...point(i), pan: bearing(i) }, p))
})

for (const [mode, texture] of [
  ['with mechanisms', bank],
  ['without mechanisms', undefined],
]) {
  test('all effects are finite, bounded, audible and deterministic ' + mode, () => {
    for (const effect of effects) {
      const samples = renderEffect(effect, 2, texture)
      assert.ok(samples instanceof Float32Array)
      assert.ok(samples.length <= at(1.2), effect)
      assert.ok(
        samples.every((x) => Number.isFinite(x) && Math.abs(x) < 1),
        effect,
      )
      assert.ok(rms(samples) > 0.002, effect + ' is silent')
      assert.equal(samples[0], 0)
      assert.equal(samples.at(-1), 0)
      assert.deepEqual(renderEffect(effect, 2, texture), samples)
    }
  })

  test('actual tap groups match the spoken marker and precede every world signal ' + mode, () => {
    for (let slot = 0; slot < 12; slot++) {
      const sound = renderEffect('bearing', slot, texture)
      const windows = [0, 1, 2].map((i) => rms(sound.subarray(at(i * 0.066), at((i + 1) * 0.066))))
      const count = 1 + (slot % 3)
      assert.deepEqual(
        windows.map((energy) => energy > 0.01),
        [0, 1, 2].map((i) => i < count),
      )
      assert.equal(taps(slot), count)
      assert.equal(marker(slot), side(slot) + ' · ' + count + (count === 1 ? ' tap' : ' taps'))
      assert.equal(rms(sound.subarray(at(0.2))), 0, 'gap before the event')
      const expected = sound.subarray(0, at(0.218))
      const event = renderEffect(cues[slot % cues.length], slot, texture)
      assert.deepEqual(event.subarray(0, expected.length), expected)
    }
  })

  test('six core signals have distinct temporal envelopes beyond their location taps ' + mode, () => {
    // Compare normalized 45 ms RMS envelopes. A change in gain or a pitch
    // offset alone should not pass as a separate rhythm.
    const envelopes = cues.map((kind) => {
      const event = renderEffect(kind, 0, texture).subarray(at(0.218))
      const width = at(0.045)
      const levels = Array.from({ length: Math.floor(event.length / width) }, (_, i) =>
        rms(event.subarray(i * width, (i + 1) * width)),
      )
      const energy = Math.hypot(...levels)
      assert.ok(energy > 0.1, kind + ' missing after its marker')
      return levels.map((x) => x / energy)
    })
    for (let i = 0; i < cues.length; i++)
      for (let j = 0; j < i; j++) {
        const distance = Math.hypot(...envelopes[i].map((x, k) => x - envelopes[j][k]))
        assert.ok(distance > 0.15, cues[i] + ' and ' + cues[j] + ' envelopes are too similar')
      }
  })
}

test('live motors follow load and pressure while the spatial bed stays bounded', () => {
  const shaft = rotor(bank)
  assert.equal(shaft.length, at(1.31))
  assert.ok(shaft.every(Number.isFinite))
  assert.ok(rms(shaft) > 0.05)
  const a = { slot: 0, rigs: 1, reserve: 500, working: false }
  const b = { ...a, slot: 1, rigs: 0, reserve: 0 }
  const [left, right] = motorField([a, b]).values()
  assert.ok(left.pan < -0.85 && right.pan > 0.85)
  assert.ok(left.level > right.level && left.pressure < right.pressure)
  const job = [...motorField([{ ...a, working: true }]).values()][0]
  assert.ok(job.speed > left.speed)
  const many = [...motorField(Array.from({ length: 128 }, (_, slot) => ({ ...a, slot, working: true }))).values()]
  assert.ok(many.length <= 8)
  assert.ok(Math.abs(Math.hypot(...many.map((g) => g.level)) - job.level) < 1e-6)
  assert.equal(motorField([]).size, 0)
})

test('a full field has at most two beds per process, even with every rig and fleet active', () => {
  for (const count of [2, 32, 128]) {
    const bodies = Array.from({ length: count }, (_, slot) => ({ slot, mine: 1, refine: 1, raid: 1 }))
    const layers = processField(bodies)
    assert.equal(layers.size, 6)
    assert.ok(Math.abs(Math.hypot(...[...layers.values()].map((g) => g.level)) - 0.29) < 1e-6)
    const focus = processField(bodies, [0])
    assert.ok(focus.get('mineL').level > focus.get('mineR').level)
    assert.ok(focus.get('mineL').pan < 0 && focus.get('mineR').pan > 0)
    assert.ok(Math.hypot(...[...focus.values()].map((g) => g.level)) <= 0.290001)
  }
  assert.equal(processField([{ slot: 0, mine: 0, raid: 0 }]).size, 0)
  const strips = ['mine', 'refine', 'raid'].map(processLoop)
  for (const loop of strips) {
    assert.ok(loop.every((x) => Number.isFinite(x) && Math.abs(x) < 1))
    assert.ok(rms(loop) > 0.1 && rms(loop) < 0.14)
    assert.equal(Math.abs(loop[0]), 0)
    assert.ok(Math.abs(loop.at(-1)) < 0.001)
  }
  assert.notDeepEqual(strips[0], strips[1])
})

test('verified steps and outcomes keep their activity onset and have distinct endings', () => {
  for (const [activity, outcome] of [
    ['mine', 'mined'],
    ['refine', 'refined'],
    ['raid', 'raidWon'],
    ['raid', 'raidLost'],
  ]) {
    const a = renderEffect(activity, 14, bank),
      b = renderEffect(outcome, 14, bank)
    assert.deepEqual(a.slice(0, at(0.218)), b.slice(0, at(0.218)))
    assert.ok(rms(b.subarray(at(0.78))) > 0.01)
    assert.notDeepEqual(a.subarray(at(0.78)), b.subarray(at(0.78)))
  }
})

test('Grip separates both pressure pulses from the high release without a sample bank', () => {
  const rises = (v) => v.reduce((n, s, i) => n + Number(i > 0 && v[i - 1] <= 0 && s > 0), 0)
  const drawn = renderEffect('gripDraw', 0)
  const ready = renderEffect('gripLift', 32)
  for (const cue of [drawn, ready]) {
    assert.equal(cue.length, Math.ceil(sampleRate * 0.39))
    assert.ok(cue.every((s) => Number.isFinite(s) && Math.abs(s) < 0.45))
    assert.ok(cue.some((s) => Math.abs(s) > 0.09))
    assert.ok(cue.slice(-32).every((s) => s === 0))
  }
  assert.ok(rises(ready) > rises(drawn) * 3)
})
