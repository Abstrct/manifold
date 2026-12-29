import test from 'node:test'
import assert from 'node:assert/strict'
import ts from 'typescript'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'

const lib = {}
for (const source of ['will', 'sonify', 'portrait']) {
  const js = ts.transpileModule(readFileSync(new URL('../src/' + source + '.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(js.outputText, ['exports', 'require'])(api, (path) => lib[path])
  lib['./' + source] = api
}
const { impression, readPrints, printOn } = lib['./portrait']
const body = {
  id: '1-15555',
  privateNote: 'a signal in my spine',
  planetId: '2-15555',
  ore: 1,
  capacity: 8000,
  load: 575,
  mine: { progress: 1, required: 3 },
  refine: { progress: 2, required: 6 },
}
const hand = { slot: 0, status: 'working', body, task: 'working for a specific name' }
const options = { ink: 'ochre', folds: 7, tide: 30 }
const image = impression([hand, { slot: 1, status: 'missing' }], 'Multiply', 'kinship', options, 108)
test('a print holds anonymous pressure and preserves the absence of a hand', () => {
  assert.equal(image.traces[0].cut, 33)
  assert.equal(image.traces[0].heat, 33)
  assert.equal(image.traces[0].draw, 7)
  assert.equal(image.traces[1].state, 'missing')
  assert.deepEqual(readPrints([{ ...image, privateNote: body.privateNote }]), [image])
  assert.doesNotMatch(JSON.stringify(image), /1-15555|2-15555|signal|spine|specific name/)
})
test('a print cannot smuggle names, notes or instructions from storage', () => {
  const polluted = {
    ...image,
    traces: [{ ...image.traces[0], name: 'Rex', begin: true, issue: { kind: 'move' } }, image.traces[1]],
  }
  assert.deepEqual(readPrints([polluted]), [image])
  for (const c of [
    { traces: [image.traces[1]] },
    { traces: [...image.traces, image.traces[0]] },
    { ink: 'magenta' },
    { folds: 3333 },
    { drive: 'go' },
    { purpose: 'move' },
    { when: Infinity },
    { tide: 1.4 },
    { traces: [{ ...image.traces[0], draw: -1 }] },
  ]) {
    assert.deepEqual(readPrints([{ ...image, ...c }]), [])
  }
  assert.equal(readPrints(Array.from({ length: 19 }, (_, when) => ({ ...image, when: 200 - when }))).length, 12)
})
test('the saved instant redraws exactly, and a different charge on the grid changes its curves', () => {
  function draw(plate) {
    const arcs = [],
      offsets = []
    const noop = () => {}
    const ctx = new Proxy(
      {
        canvas: { width: 500 },
        arc: (...a) => arcs.push(a),
        moveTo: (...a) => offsets.push(a),
        createLinearGradient: () => ({ addColorStop: noop }),
        createRadialGradient: () => ({ addColorStop: noop }),
      },
      {
        get(target, k) {
          return target[k] || noop
        },
      },
    )
    printOn(ctx, plate)
    assert.ok(arcs.length > 6000 && offsets.length > 500)
    assert.ok(offsets.every((a) => a.every(Number.isFinite)))
    return offsets.slice(0, 70)
  }
  assert.deepEqual(draw(image), draw(readPrints([JSON.parse(JSON.stringify(image))])[0]))
  assert.notDeepEqual(
    draw(image),
    draw({ ...image, traces: [{ ...image.traces[0], draw: 90 }, image.traces[1]] }),
  )
})
