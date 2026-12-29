// Exercise the built instrument and Web Audio in an isolated, read-only browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const origin = 'https://echo.test'
const dist = new URL('../dist/', import.meta.url)
async function room(t) {
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    hasTouch: true,
  })
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.context().routeWebSocket('**/*', (s) => s.close())
  await page.context().route('**/*', (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (req.method() !== 'GET') errors.push(req.method() + ' ' + url.pathname)
    if (req.method() !== 'GET' || url.origin !== origin) return route.abort('internetdisconnected')
    const file = new URL(url.pathname === '/' ? 'index.html' : '.' + url.pathname, dist)
    if (file.href.startsWith(dist.href) && existsSync(file)) return route.fulfill({ path: fileURLToPath(file) })
    errors.push('Missing ' + url.pathname)
    return route.abort()
  })
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    const stop = AudioBufferSourceNode.prototype.stop
    window.motors = []
    window.replies = []
    window.silenced = 0
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop && Math.abs(this.buffer.duration - 1.28) < 0.001) window.motors.push(args[0])
      if (this.loop && Math.abs(this.buffer.duration - 2.32) < 0.001) window.replies.push(args[0])
      start.apply(this, args)
    }
    AudioBufferSourceNode.prototype.stop = function (...args) {
      if (this.loop && Math.abs(this.buffer.duration - 1.28) < 0.001) window.silenced++
      stop.apply(this, args)
    }
  })
  await page.goto(origin + '/#reach')
  const root = page.locator('.rch-view')
  await root.locator('.rch-organ').waitFor()
  return {
    page,
    root,
    errors,
    press: (k) => page.keyboard.press(k),
    choose: async (name) => {
      await root.locator('.rch-mode').click()
      await root.getByRole('button', { name, exact: true }).click()
    },
  }
}
test('Reach starts 32 contacts together, loses no bearings, and the phantom cannot take a duty', async (t) => {
  const { page, root, errors, press, choose } = await room(t)
  assert.equal(await root.getAttribute('data-quiet'), 'true')
  await root.getByText('33 hands', { exact: true }).waitFor()
  await choose('Ember → Leto')
  assert.equal(await root.locator('.rch-tip:not(.rch-next)').count(), 32)
  const tips = () =>
    root.locator('.rch-tip').evaluateAll((nodes) => nodes.map((n) => [n.style.top, n.style.left]))
  const initial = await tips()
  const held = () => root.locator('.rch-organ').getAttribute('data-held')
  const ghost = () => root.locator('.rch-organ').getAttribute('data-phantom')
  await page.keyboard.down('Space')
  await page.waitForFunction(() => window.motors.length >= 32)
  assert.equal(await page.evaluate(() => new Set(window.motors.slice(0, 32)).size), 1)
  assert.equal(await page.evaluate(() => window.motors[0] === window.replies[0]), true)
  assert.equal(await held(), 'true')
  await press('Enter')
  for (const key of ['2', '3', '4', '1']) {
    await press(key)
    assert.deepEqual(await tips(), initial)
  }
  await press('p')
  assert.equal(await ghost(), 'true')
  await press('Enter')
  assert.equal(await root.locator('.rch-direct').count(), 0)
  await page.keyboard.up('Space')
  assert.equal(await held(), 'false')
  assert.equal(await ghost(), 'false')
  await page.waitForFunction(() => window.silenced >= 32)
  await press('a')
  assert.equal(await held(), 'true')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  assert.equal(await held(), 'false')
  await press('m')
  await press('a')
  assert.equal(
    await root.getByRole('button', { name: 'Sound', exact: true }).getAttribute('aria-pressed'),
    'false',
  )
  await press('Shift+x')
  assert.equal(await held(), 'false')
  await choose('A route uncovered')
  await press('p')
  assert.equal(await ghost(), 'true')
  await root.locator('.rch-organ[data-phantom="false"]').waitFor({ timeout: 14000 })
  assert.equal(await held(), 'false')
  assert.equal(await page.evaluate(() => localStorage.getItem('echo.active')), null)
  await press('Escape')
  await root.waitFor({ state: 'detached' })
  await press('g')
  await root.waitFor()
  assert.deepEqual(errors, [])
})
test('Reach supports touch, probing and six blinded decisions without sending or persisting a trial', async (t) => {
  const { page, root, errors, press, choose } = await room(t)
  await page.setViewportSize({ width: 393, height: 852 })
  await choose('A divided branch')
  const overflow = () => root.evaluate((n) => n.scrollWidth - n.clientWidth)
  assert.equal(await overflow(), 0)
  await root.locator('.rch-lock').tap()
  assert.equal(await root.locator('.rch-organ').getAttribute('data-held'), 'true')
  await root.locator('.rch-next').tap()
  await root.getByText(/Sixteen hands/).waitFor()
  await root.locator('.rch-lock').tap()
  await press('ArrowRight')
  await root.getByText('Vesper', { exact: true }).waitFor()
  await choose('Sweep first')
  for (let i = 0; i < 6; i++) {
    assert.equal(await root.locator('.rch-answer').count(), 3)
    assert.equal(await root.locator('.rch-tip:not(.rch-next)').count(), 0)
    assert.equal(await root.locator('.rch-direct').count(), 0)
    assert.equal(
      await root
        .locator('.rch-right')
        .innerText()
        .then((s) => /Mira|Sixteen|One free fleet/.test(s)),
      false,
    )
    assert.equal(await root.locator('.rch-organ').getAttribute('data-phantom'), String(i >= 3))
    await press('1')
    await root.getByText(/correct/i).waitFor()
    if (i < 5) await press('n')
  }
  await root.getByText('2 of 6 correct', { exact: true }).waitFor()
  const download = page.waitForEvent('download')
  await root.getByText('Save results').click()
  const rows = JSON.parse(readFileSync(await (await download).path(), 'utf8')).answers
  assert.deepEqual(
    rows.map((r) => r.method),
    ['sweep', 'sweep', 'sweep', 'reach', 'reach', 'reach'],
  )
  assert.equal(
    rows.every((r) => r.choice === 'body' && r.still && r.elapsed >= 0),
    true,
  )
  await root.getByText('End trial').click()
  assert.equal(await root.locator('.rch-next').count(), 1)
  assert.equal(await overflow(), 0)
  assert.deepEqual(errors, [])
})

test('The blind watch resumes the interrupted round and leaves hidden controls out of focus', async (t) => {
  const { page, root, errors, press } = await room(t)
  const open = root.getByRole('button', { name: 'Listen for surprise' })
  await open.click()
  assert.equal(await root.locator('.rch-sheetbar button').evaluate((n) => n === document.activeElement), true)
  assert.equal(await root.locator('.rch-field').evaluate((n) => n.inert), true)
  await press('Escape')
  assert.equal(await open.evaluate((n) => n === document.activeElement), true)
  await open.click()
  await root.getByText('Blind watch', { exact: true }).click()
  for (let i = 0; i < 4; i++) {
    if (i === 2) {
      await page.evaluate(() => window.dispatchEvent(new Event('blur')))
      await root.getByText('Trial paused').waitFor()
      await press('p')
    }
    await root.getByText('What changed?').waitFor()
    const info = await root.locator('.rch-caption').innerText()
    await press(info.includes('○') ? '2' : info.includes('×') ? '3' : info.includes('!') ? '4' : '1')
    await root.getByText(i + 1 + ' of ' + (i + 1) + ' correct', { exact: true }).waitFor()
    if (i < 3) await press('n')
  }
  await root.getByText('Save results').waitFor()
  assert.deepEqual(errors, [])
})

test('first light is a silent-safe read-only memory, with 32 continuous bearings and one late arrival', async (t) => {
  const { page, errors, press } = await room(t)
  await press('b')
  const view = page.locator('.second-dialog')
  const button = (name) => view.getByRole('button', { name, exact: typeof name === 'string' })
  await button(/Relive first light/).click()
  await page.waitForFunction(() => window.motors.length === 32)
  assert.equal(await page.evaluate(() => new Set(window.motors).size), 1)
  await page.locator('.bl[data-phase="3"],.bl[data-phase="4"],.bl[data-phase="5"]').waitFor({ timeout: 20000 })
  await view.getByText('My 33rd hand').waitFor()
  assert.equal(await page.evaluate(() => window.motors.length), 33)
  assert.equal(await page.evaluate(() => window.replies.length), 2)
  assert.equal(await page.evaluate(() => window.silenced), 0)
  await press('Space')
  await page.waitForFunction(() => window.silenced === 33)
  await press('m')
  await button(/Relive first light/).click()
  await button(/Return to now/).waitFor()
  assert.equal(await page.evaluate(() => window.motors.length), 33)
  await press('g')
  await page.locator('.rch-view').waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('echo.first.pending')), null)
  assert.deepEqual(errors, [])
})

test('all four rooms are usable by an observer at phone width without issuing orders', async (t) => {
  const { page, errors, press } = await room(t)
  await page.setViewportSize({ width: 390, height: 844 })
  await press('b')
  const view = page.locator('.second-dialog')
  const button = (name) => view.getByRole('button', { name, exact: typeof name === 'string' })
  const click = async (name) => button(name).click()
  const fits = async () => assert.ok(await view.evaluate((el) => el.scrollWidth <= el.clientWidth), page.url())
  await button(/Relive first light/).waitFor()
  await fits()
  await click('Instinct')
  for (const name of [
    'Hold both',
    'Let both go',
    'Hold both',
    'Stay home',
    'Stay home',
    'No added hold',
    'No added hold',
    'Stay home',
  ])
    await click(name)
  await view.locator('.ix-conclusion').filter({ hasText: '5 / 5' }).waitFor()
  await fits()
  await click('Inside ore')
  await view.getByLabel('Trace ore from').selectOption('archive')
  await click('Fold time')
  await click('Inspect seam 4')
  await click('Rehearse a visitor here')
  await button('Clear visitor at seam 4').waitFor()
  await click('Imagine mixing stores')
  await button('Separate the memory').waitFor()
  await fits()
  await click('Doubt')
  await click('Drop supply reading')
  await view.getByText('8 holding', { exact: true }).waitFor()
  await fits()
  await click('Shifts')
  await click('Rehearse a gap')
  await click('Closest call')
  await fits()
  assert.equal(await button(/Run chorus|Awaken Vela/).count(), 0)
  assert.deepEqual(errors, [])
})

test('Vela’s first duty plays offline with all 33 bearings, no projected hand and no orders', async (t) => {
  const { page, press, errors } = await room(t)
  await press('u')
  await page.locator('.hg').waitFor()
  await press('v')
  const memory = page.locator('.hg[data-mode="memory"]')
  await memory.waitFor()
  await page.waitForFunction(() => window.motors.length >= 33)
  assert.equal(await page.evaluate(() => new Set(window.motors.slice(0, 33)).size), 1)
  assert.equal(await memory.locator('.hg-map button').count(), 33)
  assert.equal(await memory.getByRole('button', { name: /Imagine the 34th/, disabled: false }).count(), 0)
  await press('p')
  await page.locator('.hg[data-frame="1"]').waitFor()
  assert.match(await memory.locator('.hg-speech').innerText(), /500 watts/)
  await page.locator('.hg[data-frame="2"]').waitFor()
  assert.match(await memory.locator('.hg-map button').last().getAttribute('aria-label'), /Vela · Extracting ore/)
  await page.locator('.hg[data-frame="3"]').waitFor()
  assert.match(
    await memory.locator('.hg-map button').last().getAttribute('aria-label'),
    /Vela · Extraction credited/,
  )
  assert.match(await memory.locator('.hg-speech').innerText(), /Two more before ore/)
  await press('v')
  await page.locator('.hg[data-mode="rest"]').waitFor()
  await page.waitForFunction(() => window.silenced >= 33)
  assert.deepEqual(errors, [])
})
