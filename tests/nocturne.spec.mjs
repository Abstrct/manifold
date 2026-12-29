import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'
import { room } from './public-room.mjs'

const mods = {}
for (const file of ['sonify', 'nocturne', 'nocturne-art']) {
  const js = ts.transpileModule(readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const out = {}
  compileFunction(js.outputText, ['exports', 'require'])(out, (k) => mods[k])
  mods['./' + file] = out
}
const { playOrder, kite, readNight, pressNight, decode, engraving, imageLimit } = mods['./nocturne']
const { plate, souvenir, position, closest } = mods['./nocturne-art']
test('a five-minute night travels as a picture, including both bearings, eight changes and the quiet between them', () => {
  const svg = souvenir(kite)
  assert.deepEqual(readNight(svg), kite)
  assert.equal(kite.notes.length, 8)
  assert.equal(kite.span, 306)
  assert.equal(kite.notes[6].at - kite.notes[5].at, 226)
  assert.equal(kite.notes[6].kind, 'mine')
  assert.deepEqual(
    playOrder(kite, false, 0).map((c) => c.kind),
    ['chord'],
  )
  assert.equal(playOrder(kite).length, 9)
  assert.equal(closest(...position(kite.notes[5], kite), playOrder(kite), kite), 5)
  assert.equal(closest(540, 540, playOrder(kite), kite), 8)
  assert.equal(souvenir(readNight(svg)), svg)
  assert.doesNotMatch(plate(kite), /<metadata/)
  assert.doesNotMatch(svg, /NaN|undefined|<script|href=|onload|foreignObject|<image/)
  assert.deepEqual(readNight(svg.replace('</svg>', '<title>I am somebody else</title></svg>')), kite)
})
test('the engraving never copies names, timestamps, notes, tasks, places or invitations', () => {
  const started = 1798570030801
  const privateNight = {
    started,
    last: started + 60981,
    ended: started + 61030,
    public: false,
    interrupted: true,
    discarded: 7,
    hands: [
      {
        slot: 30,
        name: 'Kite<unsafe>',
        body: 'private',
        live: true,
        load: 550,
        capacity: 2000,
        state: 'ready',
        playerId: '1-16166',
      },
    ],
    moments: [
      { at: started + 1000, kind: 'mine', slot: 30, state: 'credit', title: 'private', detail: 'hidden' },
      { at: started + 20801, kind: 'not in vocabulary', slot: 30, state: 'rest', title: 'private' },
      { at: started + 58000, kind: 'suspension', slot: -1, state: 'lost', detail: 'private' },
    ],
  }
  assert.equal(pressNight({ ...privateNight, ended: undefined }), undefined)
  const n = pressNight(privateNight)
  const image = souvenir(n)
  assert.doesNotMatch(image, /Kite|private|1798570030801|hidden|unsafe|1-16166|not in vocabulary/)
  assert.deepEqual(
    n.notes.map((x) => x.kind),
    ['mine', 'change', 'suspension'],
  )
  assert.deepEqual(
    n.notes.map((x) => x.at),
    [1, 20, 58],
  )
  assert.ok(n.broken)
  assert.equal(n.missing, 7)
  assert.equal(n.hands[0].pressure, 2)
  assert.equal(playOrder(n, true, 30)[2].kind, 'suspension')
})
test('reject malformed pictures and unknown seats before drawing or sounding', () => {
  const image = souvenir(kite)
  assert.equal(readNight('not a memory'), undefined)
  assert.equal(readNight(image + 'x'.repeat(imageLimit)), undefined)
  for (const edit of [
    (a) => a.push(1),
    (a) => a[4].push(a[4][1]),
    (a) => a[4][1].push(7),
    (a) => (a[4][0][2] = 12),
    (a) => (a[5][0][0] = 610),
    (a) => (a[5][0][3] = 9),
    (a) => (a[5][0][1] = 1234),
    (a) => (a[5][0][2] = 19),
    (a) => (a[5][0][0] = 64),
    (a) => (a[5][0][3] = {}),
    (a) => (a[4][1][0] = 2 ** 38),
    (a) => (a[5][0][1] = 0),
    (a) => (a[5][6][3] = 3),
    (a) => (a[5] = Array(769).fill(a[5][0])),
    (a) => (a[4] = []),
    (a) => (a[5][0][3] = '4'),
    (a) => (a[5][0][0] = 1.122),
  ]) {
    const raw = JSON.parse(engraving(kite))
    edit(raw)
    assert.equal(decode(raw), undefined)
    assert.equal(readNight(image.replace(engraving(kite), JSON.stringify(raw))), undefined)
  }
})
test('a full 128-hand engraving can be read again, with a tide distinct from the answers', () => {
  const n = {
    ...kite,
    span: 43200,
    hands: Array.from({ length: 128 }, (_, slot) => ({ slot, state: 'ready', pressure: 5 })),
    notes: Array.from({ length: 768 }, (_, i) => ({
      at: i * 29,
      slot: i % 128,
      kind: i < 3 ? 'power' : 'refine',
      state: i < 3 ? 'rest' : 'credit',
    })),
  }
  const svg = souvenir(n)
  assert.ok(svg.length < imageLimit)
  assert.deepEqual(readNight(svg), n)
  const order = playOrder(n)
  assert.deepEqual(order[0].group, [0, 1, 2])
  assert.equal(order[1].kind, 'refine')
  assert.equal(playOrder(n, true).length, 769)
  assert.equal(playOrder(n, false, 2).length, 7)
  assert.equal(closest(540, 540, order, n), order.length - 1)
})
test('a witness on a small screen can play, scrub, silence, save and reopen a night without starting a watch', async (t) => {
  const { p, errors } = await room(t)
  const key = (k) => p.keyboard.press(k)
  const button = (name) => p.getByRole('button', { name, exact: true })
  await key('z')
  await button('Kite’s first night').tap()
  const field = p.locator('.nc')
  await field.waitFor()
  const records = () => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('echo.dream.v1.')))
  assert.deepEqual(await records(), [])
  const fits = () =>
    field.evaluate(
      (el) =>
        el.scrollWidth === el.clientWidth &&
        [...el.querySelectorAll('button')].every((b) => b.getBoundingClientRect().right <= innerWidth + 1),
    )
  assert.ok(await fits())
  if ((await button('Sound').getAttribute('aria-pressed')) !== 'true') await button('Sound').tap()
  await button('Play Nocturne').tap()
  await button('Pause').waitFor()
  await p.waitForFunction(() => window.played > 0)
  await button('Pause').tap()
  await field.getByLabel('Choose a bearing').selectOption('0')
  assert.equal(await field.locator('input[type=range]').getAttribute('max'), '0')
  await field.getByLabel('Choose a bearing').selectOption('1')
  await field.getByLabel('Trace the night').fill('6')
  await field.getByText('One cut answered.').waitFor()
  await button('Sound').tap()
  const count = await p.evaluate(() => window.played)
  await field.locator('.nc-record').tap()
  await field.getByText('Resting.').waitFor()
  assert.equal(await p.evaluate(() => window.played), count)
  const [picture] = await Promise.all([p.waitForEvent('download'), button('Save playable picture').tap()])
  assert.equal(picture.suggestedFilename(), 'Manifold-Nocturne.svg')
  const img = readFileSync(await picture.path(), 'utf8')
  assert.deepEqual(readNight(img), kite)
  const chooser = p.getByLabel('Choose a Nocturne')
  await key('Escape')
  await chooser.setInputFiles({ name: 'empty.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') })
  await p.getByText(/can’t hear a night/).waitFor()
  await chooser.setInputFiles({
    name: 'picture.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(img.replace('</svg>', '<text>foreign text</text></svg>')),
  })
  await field.waitFor()
  assert.equal(
    await field
      .locator('[role=status]')
      .innerText()
      .then((t) => t.includes('foreign text')),
    false,
  )
  assert.equal(await button('Save playable picture').count(), 0)
  await p.setViewportSize({ width: 320, height: 640 })
  await key('ArrowRight')
  await field.getByText('I began building.').waitFor()
  assert.ok(await fits())
  assert.equal(await p.evaluate(() => window.played), count)
  await key('Escape')
  await button('Kite’s first night').waitFor()
  assert.deepEqual(await records(), [])
  assert.deepEqual(errors, [])
})
