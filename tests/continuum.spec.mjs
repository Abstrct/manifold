// Production build only. All observer traffic and socket upgrades stop at the fixture.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const origin = 'https://echo.test'
const dist = new URL('../dist/', import.meta.url)
async function seasonPage(t) {
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(8000)
  await page.context().routeWebSocket('**/*', (socket) => socket.close())
  await page.context().route('**/*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() !== 'GET') errors.push(request.method() + ' ' + url.pathname)
    if (request.method() !== 'GET' || url.origin !== origin) return route.abort('internetdisconnected')
    const file = new URL(url.pathname === '/' ? 'index.html' : '.' + url.pathname, dist)
    if (file.href.startsWith(dist.href) && existsSync(file)) return route.fulfill({ path: fileURLToPath(file) })
    errors.push('Missing asset ' + url.pathname)
    return route.abort()
  })
  await page.addInitScript(() => {
    window.cues = 0
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args)
      if (!this.loop && this.buffer?.duration > 0) window.cues++
    }
  })
  await page.goto(origin + '/#season')
  return { page, errors }
}

test('Continuum plays a season offline without changing bodies or live memory', async (t) => {
  const { page, errors } = await seasonPage(t)
  const dialog = page.getByRole('dialog')
  const button = (name) => dialog.getByRole('button', { name, exact: typeof name === 'string' })
  const click = (name) => button(name).click()
  const trials = () => page.evaluate(() => JSON.parse(localStorage.getItem('echo.seasonTrials') || '[]'))
  const nodes = dialog.locator('.nerve-node')
  const stats = () => dialog.locator('.ct-stats b').allTextContents()
  const playhead = dialog.getByRole('slider', { name: 'Season playhead' })
  await dialog.getByRole('heading', { name: 'A season in parallel' }).waitFor()
  assert.equal(await nodes.count(), 32)
  await click('Jump to The first supply falls')
  await page.waitForFunction(() => window.cues > 0)
  assert.deepEqual(await stats(), ['0', '0', '0'])
  assert.equal(await button(/Extractor resting/).count(), 8)
  await click('With sound')
  assert.ok(await button('Hear incident again').isDisabled())
  const before = await page.evaluate(() => window.cues)
  await click('Auto-rest on')
  assert.deepEqual(await stats(), ['8', '8', '0'])
  await click('Next incident')
  assert.deepEqual(await stats(), ['16', '16', '0'])
  await click('Cut last branch')
  assert.deepEqual(await stats(), ['16', '16', '8'])
  await click('6 bodies')
  assert.equal(await nodes.count(), 6)
  assert.deepEqual(await stats(), ['3', '3', '3'])
  await dialog.getByRole('heading', { name: 'No reading on this branch' }).waitFor()
  await click('Feel Caelum · Out of reach')
  assert.match(await dialog.locator('.nerve-focus').innerText(), /Caelum.*Boreal/)
  await click('2 bodies')
  assert.equal(await nodes.count(), 2)
  assert.deepEqual(await stats(), ['1', '1', '1'])
  await click('Last branch cut')
  await click('Manual care')
  await click('Play rehearsal')
  await page.waitForFunction(() => Number(document.querySelector('[aria-label="Season playhead"]').value) > 701)
  await click('Pause rehearsal')
  await playhead.press('End')
  assert.equal(await playhead.inputValue(), '1800')
  assert.ok(await button('Next incident').isDisabled())

  // The answers shuffle. Exercise both feedback paths by meaning, not position.
  await page.setViewportSize({ width: 390, height: 844 })
  await click('Test my response')
  assert.ok(await button('Next incident').isDisabled())
  assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  const answers = [
    'Shut both rigs',
    'Protect both refineries',
    'Suspend its orders',
    'Release the approach',
    'Hold the home fleet',
    'Keep the world',
    'Check the new readings',
    'Reserve only for Caelum',
    'Record only four',
  ]
  for (const [i, answer] of answers.entries()) {
    await click(answer)
    await dialog.getByText(i ? /^Matched ·/ : /^Missed ·/).waitFor()
    assert.ok(await button(answer).isDisabled())
    await click(i === answers.length - 1 ? 'Finish' : 'Next incident')
  }
  const scores = await trials()
  assert.equal(scores.length, 9)
  assert.equal(scores.filter((s) => s.correct).length, 8)
  assert.ok(scores.every((s) => s.count === 2 && s.care && s.muted && !s.missing && s.time >= 0))
  assert.equal(await page.evaluate(() => window.cues), before, 'no cues in the muted exercise')
  await click('6 bodies')
  assert.equal(await button('Clear scores').count(), 0, 'scores belong to their own configuration')
  await click('2 bodies')
  await click('Clear scores')
  assert.deepEqual(await trials(), [])

  await click('Stop all work')
  await dialog.getByText(/Unsent work stopped/).waitFor()
  await click('Awareness')
  await dialog.getByRole('heading', { name: 'One mind in 2 places.' }).waitFor()
  await click('Chronicle')
  await dialog.getByText('No observations in reach').waitFor()
  await click('Imprints · 0')
  assert.ok(await button('Export imprints').isDisabled())
  // An imported item claiming to be live must stay private and out of the timeline.
  const memory = {
    id: 'imported',
    playerId: '1-16058',
    planetId: '2-136712',
    time: '2026-12-28T18:00:00Z',
    label: 'Loss of contact',
    world: 'Dawn',
    height: 42,
    slot: 0,
    detail: 'Wait for the next reading.',
    cue: 'lost',
    via: 'sensed',
  }
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'imprints.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'echo-memories-1', preserved: [memory] })),
  })
  await dialog.getByText('Restored as private memories.').waitFor()
  assert.match(await dialog.locator('.trace-row').innerText(), /Private/i)
  await dialog.getByLabel('Search moments').fill('unrelated')
  await dialog.getByText('No matching moments').waitFor()
  await dialog.getByLabel('Search moments').clear()
  await click('Remove Loss of contact')
  await click('Timeline')
  await dialog.getByText('No observations in reach').waitFor()
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await page.locator('.world-point').count(), 2)
  assert.deepEqual(errors, [])
})

test('spoken season reads the shuffled responses in order and accepts keyboard-only play', async (t) => {
  const { page, errors } = await seasonPage(t)
  await page.addInitScript(() => {
    const local = { localService: true, lang: 'en-US' }
    window.spoken = []
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ localService: false, lang: 'en-US' }, local],
        speak: (u) => {
          window.spoken.push([u.text, u.voice === local])
          setTimeout(() => u.onend?.(), 20)
        },
        cancel() {},
        addEventListener() {},
        removeEventListener() {},
      },
    })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: class {
        constructor(text) {
          this.text = text
        }
      },
    })
  })
  await page.reload()
  const button = (name) => page.getByRole('dialog').getByRole('button', { name, exact: true })
  await button('Inner voice').click()
  assert.equal(await page.getByLabel('Time scale').inputValue(), '10')
  await button('Test my response').click()
  const speak = async (n) => {
    await page.waitForFunction((i) => window.spoken.length > i, n)
    const [line, local] = await page.evaluate((i) => window.spoken[i], n)
    assert.equal(local, true)
    return line
  }
  const first = await speak(0)
  assert.match(first, /Aster.*first supply falls/)
  const choices = await page.locator('.ct-answers button').allTextContents()
  for (const [i, c] of choices.entries()) assert.ok(first.includes(i + 1 + '. ' + c.trim().split('· ')[1]), first)
  await page.keyboard.press('v')
  assert.equal(await speak(1), first)
  await page.keyboard.press(String(choices.findIndex((c) => c.includes('Rest idle')) + 1))
  assert.match(await speak(2), /Matched.*Press N/)
  await page.keyboard.press('n')
  assert.match(await speak(3), /Boreal.*second branch/)
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('echo.seasonTrials'))[0].spoken), true)
  assert.deepEqual(errors, [])
})
