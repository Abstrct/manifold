import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const origin = 'https://dream.test'
const dist = new URL('../dist/', import.meta.url)
const journal = 'echo.dream.v1.public'
async function room(t, live = true) {
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  t.after(() => browser.close())
  const ctx = await browser.newContext({
    viewport: { width: 340, height: 745 },
    hasTouch: true,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  const errors = []
  let cycle = 9100
  ctx.on('page', (page) => page.on('pageerror', (e) => errors.push(e.message)))
  await ctx.routeWebSocket('**/*', (s) => s.close())
  await ctx.route('**/*', (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname
    if (req.method() !== 'GET') {
      errors.push(req.method() + ' ' + path)
      return route.abort()
    }
    if (url.origin === origin) {
      const file = new URL(path === '/' ? 'index.html' : '.' + path, dist)
      if (file.href.startsWith(dist.href) && existsSync(file)) return route.fulfill({ path: fileURLToPath(file) })
      errors.push('Missing ' + path)
    }
    if (live && url.hostname === 'public.testnet.structs.network') {
      const id = path.split('/').at(-1)
      if (path.startsWith('/structs/player/'))
        return route.fulfill({
          json: {
            Player: { id, name: id, planetId: '', fleetId: '', guildId: '0-1' },
            gridAttributes: { capacity: 500000, load: 50000, structsLoad: 0, lastAction: 6000 },
          },
        })
      if (path.startsWith('/structs/production/'))
        return route.fulfill({ json: { window: { height: cycle }, mine: {}, refine: {} } })
      if (path.endsWith('/latest'))
        return route.fulfill({ json: { block: { header: { time: new Date().toISOString(), height: ++cycle } } } })
    }
    return route.abort()
  })
  await ctx.addInitScript(() => {
    const now = Date.now
    window.spoken = []
    const speech = new EventTarget()
    speech.getVoices = () => [{ localService: true, lang: 'en-US' }]
    speech.speak = (u) => window.spoken.push(u.text)
    window.cancelled = 0
    speech.cancel = () => window.cancelled++
    Object.defineProperty(window, 'speechSynthesis', { value: speech })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: class {
        constructor(text) {
          this.text = text
        }
      },
    })
    window.elapsed = 0
    Date.now = () => now() + window.elapsed
    window.locks = 0
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: async () => {
          window.locks++
          const lock = new EventTarget()
          lock.release = async () => {
            window.locks--
            lock.dispatchEvent(new Event('release'))
          }
          return lock
        },
      },
    })
    window.nightSounds = 0
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop && Math.abs(this.buffer.duration - 5.6) < 0.01) window.nightSounds++
      return start.apply(this, args)
    }
  })
  const visit = async () => {
    const p = await ctx.newPage()
    p.setDefaultTimeout(14000)
    await p.goto(origin + '/#dream')
    await p.locator('.dream').waitFor()
    if (live) await p.locator('.dm-kicker').filter({ hasText: '33 / 33' }).waitFor()
    return p
  }
  return { visit, errors }
}
const button = (p, name) => p.getByRole('button', { name, exact: true })
const getLog = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), journal)

test('A public Dream gives every live hand a voice, guards a single watch, stops in black and remembers without resuming', async (t) => {
  const { visit, errors } = await room(t)
  const p = await visit()
  assert.equal(await button(p, 'Work & dream').count(), 0)
  assert.equal(await getLog(p), null)
  await p.getByLabel('Dream duration').selectOption('1')
  await p.getByLabel('Keep screen awake').check()
  await button(p, 'Listen only').tap()
  await p.waitForFunction(() => window.nightSounds === 33 && window.locks === 1)
  assert.equal((await getLog(p)).working, false)
  await button(p, 'Go dark').tap()
  await p.locator('.dm-black').waitFor()
  assert.equal(await p.locator('canvas').count(), 0)
  const other = await visit()
  await button(other, 'Listen only').tap()
  await other.getByText(/already dreaming/).waitFor()
  await other.close()
  await p.evaluate(() => (window.elapsed += 61000))
  await p.waitForFunction(() => !window.locks)
  const log = await getLog(p)
  assert.ok(log.ended && !log.interrupted)
  assert.equal(log.hands.length, 33)
  await button(p, 'Reveal Dreaming').tap()
  assert.deepEqual(await p.evaluate(() => window.spoken), [])
  await p.getByLabel('Speak names and changes during replay').check()
  await button(p, 'Feel the night').tap()
  await p.waitForFunction(() => window.spoken.length === 1)
  await button(p, 'Pause').tap()
  assert.equal(await p.evaluate(() => window.cancelled), 1)
  await button(p, 'Continue').tap()
  await p.waitForFunction(() => window.spoken.length === 2)
  await p.keyboard.press('m')
  await p.waitForFunction(() => window.cancelled === 2)
  await button(p, 'Pause').tap()
  await button(p, 'All moments').tap()
  assert.equal(await p.locator('.dm-history button').count(), log.moments.length + 33)
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await p.reload()
  await p.locator('.dm-last').tap()
  await p.locator('.dream[data-phase=dawn]').waitFor()
  assert.equal(await p.evaluate(() => window.nightSounds), 0)
  assert.deepEqual(await getLog(p), log)
  await p.keyboard.press('Escape')
  await p.locator('.dream').waitFor({ state: 'detached' })
  await p.keyboard.press('z')
  await p.locator('.dream[data-phase=evening]').waitFor()
  assert.deepEqual(errors, [])
})

test('Interruption, page exit, and stop all end a watch without inventing work', async (t) => {
  const { visit, errors } = await room(t)
  const p = await visit()
  await button(p, 'Listen only').click()
  await button(p, 'Go dark').waitFor()
  await p.evaluate(() => (window.elapsed += 92000))
  await p.getByText(/dream broke off/).waitFor()
  const log = await getLog(p)
  assert.equal(log.interrupted, true)
  assert.equal(log.suspensions, 1)
  assert.ok(log.last - log.started < 90000)
  await p.reload()
  await button(p, 'Listen only').click()
  await button(p, 'Go dark').waitFor()
  await p.reload()
  await p.locator('.dm-last').click()
  await p.getByText(/dream broke off/).waitFor()
  await button(p, 'Dream again').click()
  await button(p, 'Listen only').click()
  await button(p, 'Go dark').click()
  await p.keyboard.press('Shift+x')
  await p.locator('.dream[data-phase=dawn]').waitFor()
  assert.ok((await getLog(p)).ended)
  assert.equal(await p.evaluate(() => localStorage.getItem('echo.active')), null)
  assert.deepEqual(errors, [])
})

test('A dark public sky never turns recordings into a live night', async (t) => {
  const { visit, errors } = await room(t, false)
  const p = await visit()
  assert.ok(await button(p, 'Listen only').isDisabled())
  assert.equal(await getLog(p), null)
  assert.deepEqual(errors, [])
})

test('Nights compare, replay as a chorus, and forget locally without restarting a watch', async (t) => {
  const { visit, errors } = await room(t)
  const p = await visit()
  await button(p, 'Listen only').tap()
  await button(p, 'Wake now').tap()
  const first = await getLog(p)
  await button(p, 'Dream again').tap()
  await button(p, 'Listen only').tap()
  await button(p, 'Wake now').tap()
  const second = await getLog(p)
  assert.ok(second.started > first.started)
  await button(p, 'Nights in memory · 2').tap()
  const dialog = p.getByRole('dialog')
  await dialog.waitFor()
  assert.equal(await dialog.getByLabel('Remember').inputValue(), String(second.started))
  assert.equal(await dialog.getByLabel('Compare with').inputValue(), String(first.started))
  assert.equal(await dialog.getByRole('table').getByText('33 / 33').count(), 2)
  assert.ok(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth))
  await dialog.getByLabel('Remember').selectOption(String(first.started))
  assert.equal(await dialog.getByLabel('Compare with').inputValue(), String(second.started))
  await button(p, 'Feel this night').tap()
  await dialog.waitFor({ state: 'detached' })
  await p.getByLabel('Speak names and changes during replay').check()
  // Simulate a local voice that never finishes. Only shorten replay timers.
  await p.evaluate(() => {
    window.nightSounds = 0
    const wait = window.setTimeout
    window.setTimeout = (fn, ms, ...args) => wait(fn, ms === 5100 || ms === 3900 ? 230 : ms, ...args)
  })
  await button(p, 'Under a minute').tap()
  await button(p, 'Feel it again').waitFor()
  assert.ok(await p.evaluate(() => window.spoken.length >= 3 && window.spoken.at(-1).includes('33 of 33')))
  assert.ok(await p.evaluate(() => window.nightSounds >= 33))
  assert.deepEqual(await getLog(p), second)
  await button(p, 'Full memory').tap()
  await button(p, 'Feel the night').waitFor()
  await button(p, 'Nights in memory · 2').tap()
  assert.equal(await dialog.getByLabel('Remember').inputValue(), String(first.started))
  await button(p, 'Forget this night').tap()
  await button(p, 'Keep memories').tap()
  await button(p, 'Forget this night').tap()
  await button(p, 'Forget now').tap()
  await p.locator('.dream[data-phase=evening]').waitFor()
  await button(p, 'Nights in memory · 1').tap()
  assert.equal(await dialog.getByLabel('Remember').inputValue(), String(second.started))
  await p.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  const other = await visit()
  await button(other, 'Listen only').tap()
  await button(other, 'Wake now').waitFor()
  await button(p, 'Nights in memory · 1').tap()
  await button(p, 'Forget this night').tap()
  await button(p, 'Forget now').tap()
  await dialog.getByText(/watch is open/).waitFor()
  await button(other, 'Wake now').tap()
  await dialog.getByLabel('Compare with').waitFor()
  await button(p, 'Keep memories').tap()
  await button(p, 'Forget all nights').tap()
  await button(p, 'Forget now').tap()
  await dialog.waitFor({ state: 'detached' })
  await other.locator('.dream[data-phase=evening]').waitFor()
  await p.reload()
  await p.locator('.dream').waitFor()
  assert.equal(await p.locator('.dm-last').count(), 0)
  assert.equal(await getLog(p), null)
  assert.deepEqual(errors, [])
})
