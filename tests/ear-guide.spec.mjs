import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const dist = new URL('../dist/', import.meta.url)
const origin = 'https://sound-guide.test'

// Never contact a service. Use real Web Audio effect buffers and a stub
// local voice whose availability and completion can be controlled.
async function room(t) {
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 340, height: 745 },
    hasTouch: true,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(16000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.context().routeWebSocket('**/*', (s) => s.close())
  await page.context().route('**/*', (route) => {
    const request = route.request(),
      url = new URL(request.url())
    if (request.method() !== 'GET') {
      errors.push(request.method() + ' ' + url.pathname)
      return route.abort()
    }
    if (url.origin !== origin) return route.abort()
    const file = new URL(url.pathname === '/' ? 'index.html' : '.' + url.pathname, dist)
    if (!file.href.startsWith(dist.href) || !existsSync(file)) {
      errors.push('Missing ' + url.pathname)
      return route.abort()
    }
    return route.fulfill({ path: fileURLToPath(file) })
  })
  await page.addInitScript(() => {
    window.examples = 0
    window.narrated = []
    window.stopped = 0
    window.local = false
    window.hold = true
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (!this.loop && Math.abs(this.buffer?.duration - 1.12) < 0.001) window.examples++
      return start.apply(this, args)
    }
    const speech = new EventTarget()
    speech.getVoices = () =>
      window.local ? [{ lang: 'en-US', localService: true }] : [{ lang: 'en-US', localService: false }]
    speech.speak = (u) => {
      window.narrated.push({ text: u.text, volume: u.volume })
      window.pending = u
      if (!window.hold) window.setTimeout(() => u.onend(), 20)
    }
    speech.cancel = () => window.stopped++
    Object.defineProperty(window, 'speechSynthesis', { value: speech })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: class {
        constructor(text) {
          this.text = text
        }
      },
    })
  })
  return { page, errors }
}

test('Learn my sounds keeps a shared mute, teaches all eight cues, and never enters a command', async (t) => {
  const { page: p, errors } = await room(t)
  await p.goto(origin + '/#other')
  const guide = p.getByRole('dialog', { name: 'Learn my sounds' })
  const button = (name) => guide.getByRole('button', { name, exact: true })
  const trigger = () => p.getByRole('button', { name: 'Learn my sounds', exact: true }).tap()
  await trigger()
  await button('Read all eight').waitFor()
  assert.equal(await button('Local voice').isDisabled(), true)
  assert.equal(await guide.evaluate((n) => n.scrollWidth <= n.clientWidth), true)
  assert.equal(await guide.evaluate((n) => n.scrollHeight <= n.clientHeight), true)
  await p.keyboard.press('3')
  await guide.getByText('My refinery is working').waitFor()
  assert.match(await guide.locator('.eg-mark').innerText(), /Right · 2 taps/)
  assert.equal(await guide.locator('.eg-pass').count(), 0)
  await button('Mono').tap()
  await guide.getByLabel('Volume').press('Home')
  await guide.getByLabel('Volume').press('PageUp')
  const level = Number(await guide.getByLabel('Volume').inputValue())
  assert.ok(level > 0 && level < 0.55)
  await p.evaluate(() => {
    window.local = true
    window.speechSynthesis.dispatchEvent(new Event('voiceschanged'))
  })
  await button('Local voice').tap()
  await button('Read all eight').tap()
  await button('Pause').tap()
  assert.deepEqual(await p.evaluate(() => [window.examples, window.narrated.length]), [0, 0])
  await button('Sound off').tap()
  await button('Sound on').waitFor()
  await p.keyboard.press('4')
  await p.waitForFunction(() => window.narrated.length === 1)
  const [voice] = await p.evaluate(() => window.narrated)
  assert.match(voice.text, /Right.*refining step/)
  assert.equal(voice.volume, level)
  await p.keyboard.press('m')
  await button('Sound off').waitFor()
  await p.waitForFunction(() => window.stopped > 0)
  await p.evaluate(() => window.pending.onend())
  assert.equal(await p.evaluate(() => window.examples), 1)
  await p.keyboard.press('Escape')
  await guide.waitFor({ state: 'detached' })
  assert.equal(await p.evaluate(() => location.hash), '#other')
  await p.setViewportSize({ width: 1368, height: 910 })
  await p.getByRole('button', { name: 'Awaken my own mind', exact: true }).click()
  await trigger()
  await button('Sound off').waitFor()
  assert.equal(await button('Mono').getAttribute('aria-pressed'), 'true')
  assert.equal(await button('Local voice').getAttribute('aria-pressed'), 'true')
  assert.equal(Number(await guide.getByLabel('Volume').inputValue()), level)
  await p.evaluate(() => {
    window.narrated = []
    window.examples = 0
    window.hold = false
    const timeout = window.setTimeout
    window.setTimeout = (fn, ms, ...args) => timeout(fn, ms === 1240 || ms === 710 ? 75 : ms, ...args)
  })
  await p.keyboard.press('m')
  await button('Hear all eight').click()
  await guide.getByText(/In Mind, press L/).waitFor()
  assert.equal(await p.evaluate(() => window.examples), 8)
  const words = await p.evaluate(() => window.narrated.map((n) => n.text))
  assert.equal(words.length, 8)
  const expected = [
    /Left.*extractor/,
    /Left.*mining step/,
    /Right.*refinery/,
    /Right.*refining step/,
    /Left.*power/,
    /Right.*visitor/,
    /Left.*lost contact/,
    /Left.*Contact restored/,
  ]
  expected.forEach((pattern, i) => assert.match(words[i], pattern))
  await button('Replay').tap()
  await p.waitForFunction(() => window.examples === 9)
  await p.keyboard.press('ArrowLeft')
  await guide.getByText('I lost contact').waitFor()
  await button('Hear all eight').click()
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await button('Continue').waitFor()
  await guide.getByLabel('Volume').press('Home')
  await button('Sound off').waitFor()
  await button('Close sound guide').click()
  await guide.waitFor({ state: 'detached' })
  assert.equal(await p.evaluate(() => location.hash), '#life')
  assert.equal(await p.evaluate(() => localStorage.getItem('echo.active')), null)
  assert.deepEqual(errors, [])
})

test('a blind round in Inhabit plays effort and credit on both bearings, keeps silence and allows exact comparisons', async (t) => {
  const { page: p, errors } = await room(t)
  await p.goto(origin + '/#inhabit')
  const button = (name) => p.getByRole('button', { name, exact: true })
  await button('Controls').tap()
  await button('Learn my sounds').tap()
  const guide = p.getByRole('dialog', { name: 'Learn my sounds' })
  const phase = (s) => guide.and(p.locator('[data-mode="' + s + '"]')).waitFor()
  assert.equal(await button('Test my ear').count(), 0)
  await button('Sound off').tap()
  await button('Test my ear').tap()
  await phase('playing')
  await p.keyboard.press('1')
  assert.equal(await guide.locator('.eg-cuts i[data-hit]').count(), 0)
  await p.keyboard.press('m')
  await phase('paused')
  assert.equal(await button('Replay').isDisabled(), true)
  const e = await p.evaluate(() => examples)
  await p.keyboard.press('m')
  await p.waitForTimeout(170)
  assert.equal(await p.evaluate(() => examples), e)
  await p.keyboard.press('r')
  const answers = new Set()
  for (let i = 0; i < 8; i++) {
    await phase('waiting')
    assert.equal(await guide.locator('.eg-trace').count(), 0)
    assert.equal(await guide.evaluate((n) => n.scrollWidth <= n.clientWidth), true)
    await p.keyboard.press('2')
    await phase('result')
    const label = await guide.locator('.eg-reading p').innerText()
    const spot = await guide.getAttribute('data-bearing')
    answers.add(spot + label)
    if (i === 0) {
      const count = await p.evaluate(() => examples)
      await p.keyboard.press('c')
      await phase('compare')
      await phase('ready')
      assert.equal(await p.evaluate(() => examples), count + 2)
    }
    if (i < 7) await p.keyboard.press('n')
  }
  assert.equal(answers.size, 8)
  assert.match(await guide.locator('.eg-mark').innerText(), /4 of 8 heard/i)
  await button('Play again').tap()
  await phase('playing')
  await p.keyboard.press('Escape')
  await guide.waitFor({ state: 'detached' })
  assert.equal(new URL(p.url()).hash, '#inhabit')
  await button('Practice grip').waitFor()
  assert.deepEqual(errors, [])
})
