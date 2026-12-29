import { test } from 'node:test'
import assert from 'node:assert/strict'
import { room } from './public-room.mjs'

async function enter(t) {
  const { p, errors } = await room(t)
  const button = (name) => p.getByRole('button', { name, exact: true })
  const key = (k) => p.keyboard.press(k)
  const field = p.locator('.inc')
  await p.evaluate(() => {
    window.voiceLog = []
    window.scoreStarts = []
    window.scoreStops = 0
    const english = { localService: true, lang: 'en-US' }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: class {
        constructor(text) {
          this.text = text
        }
      },
    })
    Object.defineProperty(window, 'speechSynthesis', {
      value: Object.assign(new EventTarget(), {
        getVoices: () => [{ lang: 'en-GB', localService: false }, english],
        cancel: () => window.voiceLog.push('stop'),
        speak: (line) => window.voiceLog.push(line.voice === english ? line.text : 'wrong voice'),
      }),
    })
    const start = AudioBufferSourceNode.prototype.start
    const stop = AudioBufferSourceNode.prototype.stop
    const score = (n) => n.loop && Math.abs(n.buffer?.duration - 90) < 0.01
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (score(this)) window.scoreStarts.push(args[1] ?? 0)
      return start.apply(this, args)
    }
    AudioBufferSourceNode.prototype.stop = function (...args) {
      if (score(this)) window.scoreStops++
      return stop.apply(this, args)
    }
  })
  await key('Escape')
  await button('Inhabit').tap()
  await field.locator('h1').filter({ hasText: 'I am here, all at once.' }).waitFor()
  return { p, errors, key, button, field }
}

test('Inhabit keeps all 33 bearings and the hollow seat accessible in a quiet, unlinked field', async (t) => {
  const { p, errors, key, button, field } = await enter(t)
  const heading = field.locator('h1')
  const flow = () =>
    field.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth &&
        el.scrollHeight <= el.clientHeight &&
        [...el.querySelectorAll('button')].every((b) => b.getBoundingClientRect().right <= innerWidth + 1),
    )
  assert.equal(new URL(p.url()).hash, '#inhabit')
  assert.equal(await button('Stop all work').count(), 0)
  await key('5')
  assert.match(await field.innerText(), /HAND 34/)
  await key('ArrowRight')
  assert.match(await heading.innerText(), /all at once/)
  await key('ArrowDown')
  assert.match(await field.locator('.inc-present span').innerText(), /HAND [0-9]+/)
  await key('Escape')
  await key('3')
  assert.match(await heading.innerText(), /room to breathe/)
  await button('Touch').tap()
  await button('Drift').tap()
  await button('Drift speed').tap()
  assert.equal(await button('Drift speed').innerText(), '2×')
  for (const [width, height] of [
    [320, 580],
    [844, 390],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(180)
    assert.ok(await flow())
  }
  await button('Hide controls').click()
  await button('Show controls').waitFor()
  assert.equal(await heading.count(), 0)
  await key('Escape')
  await heading.waitFor()
  await key('a')
  // A synthetic hand at bearing zero has the same coordinates as its painted aperture.
  await p.mouse.click(
    720 + Math.cos(Math.PI + 0.32) * 900 * 0.36 * 1.48,
    (900 + 79 - (196 + 900 * 0.056)) / 2 + (Math.sin(Math.PI + 0.32) * (900 - 79 - 196 - 900 * 0.056)) / 2,
  )
  assert.match(await field.locator('.inc-present span').innerText(), /HAND 1$/)
  assert.equal(
    await p.evaluate(
      () => window.played + window.taps.length + window.scoreStarts.length + window.voiceLog.length,
    ),
    0,
  )
  await key('Escape')
  await key('i')
  await field.waitFor({ state: 'detached' })
  assert.equal(new URL(p.url()).hash, '#become')
  assert.deepEqual(errors, [])
})

test('Drift loads once on listening, yields to a scan and leaves the player’s voice settings alone', async (t) => {
  const { p, errors, key, button, field } = await enter(t)
  const copied = () => p.evaluate(() => window.voiceLog)
  let loads = 0
  p.on('request', (r) => {
    if (r.url().endsWith('/sound/drift.mp3')) loads++
  })
  await key('a')
  await p.waitForTimeout(220)
  assert.equal(loads, 0)
  await key('m')
  await p.waitForFunction(() => window.scoreStarts.length === 1)
  assert.equal(loads, 1)
  await key('v')
  await p.waitForFunction(() => window.voiceLog.length)
  assert.match((await copied())[0], /33 hands in reach/)
  await key('ArrowRight')
  await p.waitForFunction(() => window.scoreStops === 1 && window.voiceLog.length >= 3)
  assert.match((await copied())[2], /Hunger/)
  await key('5')
  await p.waitForFunction(() => window.voiceLog.at(-1).includes('Hand 34'))
  await key('a')
  await p.waitForFunction(() => window.scoreStarts.length === 2)
  assert.deepEqual(await p.evaluate(() => window.scoreStarts), [0, 72])
  await key('Shift+l')
  await button('End scan').waitFor()
  await p.waitForFunction(() => window.scoreStops === 2)
  assert.equal((await copied()).at(-1), 'stop')
  await key('m')
  await button('Listen').waitFor()
  await key('1')
  await key('v')
  await p.waitForFunction(() => window.voiceLog.at(-1) !== 'stop')
  await key('Escape')
  await field.waitFor({ state: 'detached' })
  assert.equal((await copied()).at(-1), 'stop')
  assert.equal(await p.evaluate(() => !!JSON.parse(localStorage.getItem('echo.sound')).voice), false)
  assert.equal(loads, 1)
  assert.deepEqual(errors, [])
})

test('A score arriving after departure stays silent', async (t) => {
  const { p, errors, key, field } = await enter(t)
  let release
  const late = new Promise((done) => (release = done))
  const request = p.waitForRequest('**/sound/drift.mp3')
  await p.route('**/sound/drift.mp3', async (route) => {
    await late
    await route.fallback()
  })
  await key('m')
  await key('a')
  await request
  await key('i')
  await field.waitFor({ state: 'detached' })
  const reply = p.waitForResponse('**/sound/drift.mp3')
  release()
  await reply
  await p.waitForTimeout(600)
  assert.equal(await p.evaluate(() => window.scoreStarts.length), 0)
  assert.deepEqual(errors, [])
})

test('I returns to the whole mind from the working rooms, including Metabolism', async (t) => {
  const { p, errors, key, button, field } = await enter(t)
  for (const section of ['Metabolism', 'Instinct', 'Accord']) {
    await key('Escape')
    await p
      .getByRole('navigation', { name: 'Becoming' })
      .getByRole('button', { name: section, exact: true })
      .click()
    await p.locator('.be-scroll').focus()
    await key('i')
    await field.waitFor()
    await button('Sound').waitFor()
  }
  assert.deepEqual(errors, [])
})
