import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'
import { room } from './public-room.mjs'

const mods = {}
for (const file of [
  'sonify',
  'dream-sound',
  'nocturne',
  'nocturne-art',
  'nocturne-cues',
  'nocturne-fold',
  'fold-light',
]) {
  const js = ts.transpileModule(readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const out = {}
  compileFunction(js.outputText, ['exports', 'require'])(out, (k) => mods[k])
  mods['./' + file] = out
}

const { foldSound, foldPlan, foldWav, original, earnedSteps } = mods['./nocturne-fold']
const { sampleRate } = mods['./sonify']
const { kite } = mods['./nocturne']
const { needle } = mods['./fold-light']
const { position, souvenir } = mods['./nocturne-art']
function power(track, from = 0, to = track.length / sampleRate) {
  let sum = 0
  for (let i = Math.round(from * sampleRate); i < Math.round(to * sampleRate); i++) sum += track[i] * track[i]
  return sum
}

test('Only credited steps enter the short replay. A start is never invented or used twice', () => {
  const start = { at: 1, slot: 0, kind: 'start', state: 'mine' }
  const cut = { at: 9, slot: 0, kind: 'mine', state: 'credit' }
  const other = { at: 2, slot: 1, kind: 'start', state: 'refine' }
  const refine = { at: 9, slot: 1, kind: 'refine', state: 'credit' }
  const n = {
    ...kite,
    notes: [
      start,
      other,
      { at: 3, slot: 1, kind: 'stores', state: 'credit' },
      { at: 4, slot: 0, kind: 'power', state: 'mine' },
      refine,
      cut,
      { ...cut },
      { ...start, at: 10, state: 'build' },
      { at: 14, slot: 0, kind: 'build', state: 'credit' },
      { ...start, at: 17 },
    ],
  }
  const record = souvenir(n)
  const sound = foldWav(foldSound(n))
  assert.deepEqual(earnedSteps(n), [
    { note: refine, start: other },
    { note: cut, start },
    { note: cut, start: undefined },
  ])
  assert.deepEqual(earnedSteps(n, 1), [{ note: refine, start: other }])
  assert.deepEqual(earnedSteps(kite, 0), [])
  assert.equal(souvenir(n), record)
  assert.deepEqual(foldWav(foldSound(n)), sound)
})

test('Isolating a productive hand never bridges a break in evidence or a change of rig', () => {
  const start = { at: 10, slot: 1, kind: 'start', state: 'mine' }
  const cut = { at: 90, slot: 1, kind: 'mine', state: 'credit' }
  for (const cause of [
    'suspension',
    'gap',
    'hold',
    'expiry',
    'interruption',
    'loss',
    'world',
    'return',
    'power',
    'start',
  ]) {
    const stop = {
      at: 20,
      slot: cause === 'suspension' ? -1 : 1,
      kind: cause,
      state: cause === 'power' ? 'blocked' : cause === 'start' ? 'refine' : 'lost',
    }
    const n = { ...kite, notes: [start, stop, cut] }
    assert.deepEqual(earnedSteps(n, 1), [{ note: cut, start: undefined }], cause)
  }
  assert.equal(earnedSteps({ ...kite, notes: [{ ...start, at: 90 }, cut] })[0].start, undefined)
})

test('A working thread needs both ends on the same hand, with no loss of contact', () => {
  const plan = foldPlan(kite)
  assert.equal(plan.strands.length, 2)
  assert.equal(plan.strands[1].slot, 1)
  assert.equal(plan.strands[1].state, 'mine')
  assert.equal(plan.events.length, kite.notes.length)
  assert.equal(plan.events[1].at, plan.events[2].at)
  for (const e of plan.events) {
    assert.ok(Math.abs(original(e.at, plan, kite) - e.note.at) < 0.00001)
    assert.deepEqual(needle(e.at, plan, kite), position(e.note, kite))
  }
  const notes = kite.notes.slice(5, 7)
  const withChange = (kind, slot, state = 'lost') =>
    foldPlan({ ...kite, notes: [notes[0], { kind, slot, state, at: 100 }, notes[1]] }).strands.length
  assert.equal(withChange('gap', 1), 0)
  assert.equal(withChange('gap', 0), 1)
  assert.equal(withChange('power', 1, 'blocked'), 0)
  assert.equal(withChange('hold', 1, 'rest'), 0)
  assert.equal(withChange('suspension', -1), 0)
  assert.equal(foldPlan({ ...kite, notes: [notes[0], { ...notes[1], slot: 0 }] }).strands.length, 0)
  assert.equal(foldPlan({ ...kite, span: 0, notes: [] }).duration, 22)
})

test('Kite turns on the right. Losing Kite leaves the other hand alone at the end', () => {
  const plan = foldPlan(kite)
  const { left, right } = foldSound(kite)
  assert.ok(power(right, 7, 11) > 7 * power(left, 7, 11))
  const solo = foldSound({ ...kite, hands: [kite.hands[0], { ...kite.hands[1], state: 'lost' }] })
  assert.ok(power(solo.left, plan.join) > 8 * power(solo.right, plan.join))
  assert.ok(power(right, plan.join) > power(solo.right, plan.join) * 4)
  const mono = foldSound(kite, 1, 0)
  assert.deepEqual(mono.left, mono.right)
  const empty = foldSound({ ...kite, notes: [], hands: kite.hands.map((h) => ({ ...h, state: 'lost' })) })
  assert.equal(power(empty.left, plan.join), 0)
  assert.equal(power(empty.right, plan.join), 0)
  const file = Buffer.from(foldWav({ left, right }))
  assert.equal(file.subarray(0, 4).toString(), 'RIFF')
  assert.equal(file.subarray(8, 16).toString(), 'WAVEfmt ')
  assert.equal(file.readUInt16LE(22), 2)
  assert.equal(file.readUInt32LE(24), sampleRate)
  assert.equal(file.readUInt32LE(40), left.length * 4)
  assert.equal(file.length, 44 + plan.duration * sampleRate * 4)
  const frame = sampleRate * 8
  assert.equal(file.readInt16LE(44 + frame * 4 + 2), Math.round(32767 * right[frame]))
})

test('A full year of timing, 128 bearings and 768 retained changes fit in 54 seconds', () => {
  const crowded = {
    ...kite,
    span: 31536000,
    hands: Array.from({ length: 128 }, (_, slot) => ({ slot, state: 'mine', pressure: 3 })),
    notes: Array.from({ length: 768 }, (_, i) => ({
      at: i < 512 ? 1300 : 31536000,
      slot: i % 128,
      kind: i < 512 ? 'power' : 'mine',
      state: i < 512 ? 'rest' : 'credit',
    })),
  }
  const plan = foldPlan(crowded)
  assert.equal(plan.duration, 54)
  assert.equal(plan.events.length, 768)
  const { left, right } = foldSound(crowded, 0.68, 1)
  for (const track of [left, right]) {
    assert.ok(track.every((x) => Number.isFinite(x) && Math.abs(x) < 0.87))
    assert.ok(power(track, plan.join + 2) > 0)
  }
})

test('A listener can fold, skip to a step, mute, scrub, leave, and carry the sound without a watch', async (t) => {
  const { p, errors } = await room(t)
  const button = (name) => p.getByRole('button', { name, exact: true })
  await p.keyboard.press('z')
  await button('Kite’s first night').tap()
  if ((await button('Sound').getAttribute('aria-pressed')) !== 'true') await button('Sound').tap()
  const count = await p.evaluate(() => window.played)
  await button('Fold time').tap()
  await p.waitForFunction((initial) => window.played > initial, count)
  const scrub = p.getByLabel('Time in the fold')
  await button('Pause').tap()
  await p.setViewportSize({ width: 320, height: 649 })
  await button('Next step').tap()
  await p
    .locator('.ft .nc-line')
    .filter({ hasText: /One cut answered/ })
    .waitFor()
  await p.keyboard.press('m')
  await p.waitForFunction(
    () => document.querySelector('.ft button[aria-label=Sound]').getAttribute('aria-pressed') === 'false',
  )
  await scrub.fill('4')
  await button('Continue').waitFor()
  const muted = await p.evaluate(() => window.played)
  assert.equal(await button('Next step').count(), 1)
  const [file] = await Promise.all([p.waitForEvent('download'), button('Save sound · WAV').tap()])
  assert.equal(file.suggestedFilename(), 'Manifold-Nocturne.wav')
  assert.equal(readFileSync(await file.path()).length, 44 + 4 * sampleRate * foldPlan(kite).duration)
  assert.ok(
    await p
      .locator('.ft')
      .evaluate(
        (el) =>
          el.clientWidth === el.scrollWidth &&
          [...el.querySelectorAll('button')].every((b) => b.getBoundingClientRect().right <= innerWidth + 1),
      ),
  )
  await scrub.fill(String(foldPlan(kite).join))
  await button('Continue').tap()
  await p.getByText('2 of 2 in reach at the last reading.').waitFor()
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await button('Continue').waitFor()
  await p.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  assert.equal(await p.evaluate(() => window.played), muted)
  await p.keyboard.press('Escape')
  await button('Play Nocturne').waitFor()
  await p.keyboard.press('Escape')
  await p.getByLabel('Choose a Nocturne').setInputFiles({
    name: 'night.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(souvenir({ ...kite, broken: true, missing: 7 })),
  })
  await button('Fold time').tap()
  await p.getByText(/File · unverified/).waitFor()
  await p.getByText(/Interrupted.*7 earlier changes missing/).waitFor()
  assert.deepEqual(
    await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('echo.dream.v1.'))),
    [],
  )
  assert.deepEqual(errors, [])
})

test('Afterglow carries sound and the rebuilt score alone, with steps and a last reading offline', async (t) => {
  const { p, errors } = await room(t)
  const score = { ...kite, missing: 3, broken: true, witness: true }
  const svg = souvenir(score)
  const tampered = svg.replace(
    '</svg>',
    '<title>PRIVATE WORDS</title><image href="https://unwanted.test/art"/></svg>',
  )
  await p.keyboard.press('z')
  await p.getByLabel('Choose a Nocturne').setInputFiles({
    name: 'PRIVATE NAME.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(tampered),
  })
  const tap = (name) => p.getByRole('button', { name, exact: true }).tap()
  await tap('Fold time')
  const [file] = await Promise.all([p.waitForEvent('download'), tap('Keep offline · HTML')])
  assert.equal(file.suggestedFilename(), 'Manifold-Afterglow.html')
  const body = readFileSync(await file.path(), 'utf8')
  assert.doesNotMatch(body, /PRIVATE|unwanted|@@|MANIFOLD_AFTERGLOW_SCORE|localStorage|fetch\(/)
  assert.ok(body.length < 11e6)
  const mix = body.match(/data:audio\/wav;base64,([A-Za-z0-9+\/=]+)/)[1]
  const img = body.match(/data:image\/svg\+xml;base64,([A-Za-z0-9+\/=]+)/)[1]
  assert.equal(Buffer.from(img, 'base64').toString(), svg)
  assert.equal(Buffer.from(mix, 'base64').length, 44 + 4 * sampleRate * foldPlan(score).duration)
  const night = await p.context().newPage()
  night.setDefaultTimeout(7000)
  night.on('pageerror', (e) => errors.push(e.message))
  const requests = []
  await night.route('**/*', (r) => {
    requests.push(r.request().url())
    if (requests.length === 1) return r.fulfill({ contentType: 'text/html', body })
    return r.abort()
  })
  await night.goto('https://offline.test/')
  await night.setViewportSize({ width: 320, height: 590 })
  await night.getByText(/File · unverified.*Public watch.*Interrupted.*3 earlier changes missing/).waitFor()
  await night.getByText('1 earned step').tap()
  const step = night.getByRole('button', { name: /Hand 2 · One cut answered/ })
  await step.tap()
  await night.waitForFunction(
    () => !document.querySelector('audio').paused && document.querySelector('audio').currentTime > 12,
  )
  assert.ok(
    await night.evaluate(() => document.body.scrollWidth <= innerWidth && document.images[0].naturalWidth > 0),
  )
  await night.getByRole('button', { name: 'Last reading' }).tap()
  await night.getByText('2 of 2 hands in reach at the end.').waitFor()
  await night.getByRole('button', { name: 'From the start' }).tap()
  await night.waitForFunction(() => document.querySelector('audio').currentTime < 2)
  assert.deepEqual(requests, ['https://offline.test/'])
  assert.deepEqual(errors, [])
})
