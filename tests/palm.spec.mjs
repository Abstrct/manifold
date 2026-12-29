import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'
import { room } from './public-room.mjs'

const mods = {}
for (const file of ['sonify', 'palm-sense']) {
  const js = ts.transpileModule(readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const out = {}
  compileFunction(js.outputText, ['exports', 'require'])(out, (k) => mods[k])
  mods['./' + file] = out
}

const { material, byKey, gatherHands } = mods['./palm-sense']
const field = (n = 33) => {
  const place = (slot) => {
    const angle = Math.PI + 0.32 + (2 * Math.PI * slot) / (n + 1)
    return { slot, x: 200 + 170 * Math.cos(angle), y: 320 + 263 * Math.sin(angle), angle }
  }
  return {
    w: 400,
    h: 790,
    cx: 200,
    cy: 320,
    radius: 170,
    hands: Array.from({ length: n }, (_, slot) => ({ ...place(slot), state: 'idle', scar: 0 })),
    next: place(n),
  }
}
const point = (p, id = 1) => ({ id, x: p.x, y: p.y })
test('One touch in the heart gives every live hand exactly one place, plus one unfilled bearing', () => {
  for (const n of [1, 2, 33, 128]) {
    const s = field(n)
    const all = gatherHands(s, [{ x: s.cx, y: s.cy, id: 0 }])
    assert.equal(all.present.length, n)
    assert.equal(all.hollow, true)
    assert.equal(all.caught.length, n + 1)
    assert.equal(new Set(all.caught.map((c) => c.mark.slot)).size, n + 1)
    const edge = gatherHands(s, [byKey(s, 0)])
    assert.equal(edge.present.length, 0)
    assert.equal(edge.lost, 0)
    assert.ok(edge.hollow)
    for (const m of s.hands) {
      const contact = gatherHands(s, [point(m)])
      assert.deepEqual(
        contact.caught.map((v) => v.mark.slot),
        [m.slot],
      )
      assert.ok(!contact.hollow)
    }
  }
})
test('A second finger cannot double a voice or turn a lost hand into the next one', () => {
  const s = field(33)
  const a = point(s.hands[9], 1),
    b = point(s.hands[31], 2)
  assert.deepEqual(
    gatherHands(s, [a, b]).present.map((v) => v.mark.slot),
    [9, 31],
  )
  assert.equal(gatherHands(s, [a, { ...a, id: 3 }]).present.length, 1)
  s.hands[9].state = 'lost'
  const p = gatherHands(s, [a, b])
  assert.deepEqual([p.lost, p.present.length, p.hollow], [1, 1, false])
  const next = byKey(s, 1, s.next.slot)
  assert.equal(gatherHands(s, [next]).present[0].mark.slot, 0)
})
test('A powered cutter never acquires the sound of actual work from its draw alone', () => {
  const mark = { ...field().hands[0], state: 'ready', rig: 'mine' }
  assert.equal(material(mark), 'ready')
  assert.equal(material({ ...mark, work: 'mine' }), 'mine')
  assert.equal(material({ ...mark, work: 'refine' }), 'refine')
  assert.equal(material({ ...mark, state: 'lost', work: 'mine' }), 'lost')
  assert.equal(material({ ...mark, scar: 0.5 }), 'impact')
})
async function enter(t) {
  const { p, errors } = await room(t)
  await p.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start
    const end = AudioBufferSourceNode.prototype.stop
    const strands = new Set()
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop && this.buffer?.duration === 5.6) strands.add(this)
      return start.apply(this, args)
    }
    AudioBufferSourceNode.prototype.stop = function (...args) {
      strands.delete(this)
      return end.apply(this, args)
    }
    window.strands = () => strands.size
  })
  const button = (name) => p.getByRole('button', { name, exact: true })
  await p.keyboard.press('Escape')
  await button('Inhabit').tap()
  await p.locator('.inc h1').waitFor()
  return { p, button, errors }
}
test('Holding is transient, with all 33 sources and a silent gap, even when interrupted or muted', async (t) => {
  const { p, errors } = await enter(t)
  const ring = p.locator('.pm-thought')
  await p.keyboard.down('Space')
  await ring.getByText('All of me.').waitFor()
  await p.waitForFunction(() => window.strands() === 35) // 33, empty place, gain envelope
  await p.keyboard.press('ArrowUp')
  await ring.getByText('One more.').waitFor()
  await p.keyboard.press('ArrowRight')
  await ring.getByText(/1 in reach/i).waitFor()
  await p.keyboard.press('ArrowDown')
  await ring.getByText('All of me.').waitFor()
  await p.keyboard.press('m')
  await p.waitForFunction(() => window.strands() === 0)
  await ring.getByText('Sound is resting.').waitFor()
  await p.keyboard.up('Space')
  await p.locator('.inc-present').waitFor()
  await p.keyboard.down('Space')
  await ring.waitFor()
  await p.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await ring.waitFor({ state: 'detached' })
  assert.equal(await p.evaluate(() => window.strands()), 0)
  await p.keyboard.up('Space')
  assert.deepEqual(errors, [])
})
test('Two independent fingertips change their reach and let go without selecting or commanding a hand', async (t) => {
  const { p, errors, button } = await enter(t)
  await p.setViewportSize({ width: 390, height: 844 })
  // The viewport changes before ResizeObserver and React finish moving
  // the core. Aim both fingers using the new field's center.
  await p.waitForFunction(() => {
    const canvas = document.querySelector('.inc-sight')
    const core = document.querySelector('.inc-core')?.getBoundingClientRect()
    const width = Math.round(innerWidth * Math.min(2, devicePixelRatio))
    return canvas?.width === width && core && Math.abs(core.x + core.width / 2 - innerWidth / 2) < 1
  })
  const { x, y, width, height } = await button('Feel the whole field').boundingBox()
  const ox = x + width / 2,
    oy = y + height / 2
  const finger = (x, y, id) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 0.52 })
  const device = await p.context().newCDPSession(p)
  const tap = (type, ...touchPoints) =>
    device.send('Input.dispatchTouchEvent', { type: 'touch' + type, touchPoints })
  const view = p.locator('.pm-thought')
  await tap('Start', finger(ox - 74, oy - 77, 1), finger(ox + 85, oy + 52, 2))
  await view.waitFor()
  const count = Number((await view.locator('small').innerText()).split(' ')[0])
  assert.ok(count > 2 && count < 33)
  await tap('Move', finger(ox - 126, oy - 63, 1), finger(ox + 145, oy + 55, 2))
  await view.getByText('2 hands.').waitFor()
  await tap('End')
  await view.waitFor({ state: 'detached' })
  await p.locator('.inc-present').getByText('I am here, all at once.').waitFor()
  await tap('Start', finger(ox, oy, 1))
  await view.getByText('All of me.').waitFor()
  await tap('Cancel')
  await view.waitFor({ state: 'detached' })
  assert.equal(await p.evaluate(() => window.strands()), 0)
  assert.deepEqual(errors, [])
})
