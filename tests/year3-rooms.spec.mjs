// Drive the built rooms in fresh contexts. Only reads from dist are fulfilled.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const origin = 'https://echo.test'
const dist = new URL('../dist/', import.meta.url)

async function rooms(t, viewport) {
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport,
    reducedMotion: 'reduce',
    hasTouch: true,
    serviceWorkers: 'block',
  })
  const errors = []
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.context().routeWebSocket('**/*', (socket) => socket.close())
  await page.context().route('**/*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() !== 'GET') errors.push(request.method() + ' ' + url.pathname)
    if (url.origin !== origin || request.method() !== 'GET') return route.abort('internetdisconnected')
    const file = new URL(url.pathname === '/' ? 'index.html' : '.' + url.pathname, dist)
    if (file.href.startsWith(dist.href) && existsSync(file)) return route.fulfill({ path: fileURLToPath(file) })
    errors.push('Missing ' + url.pathname)
    return route.abort()
  })
  await page.goto(origin + '/#hunger')
  const view = page.locator('.second-dialog')
  const button = (name) => view.getByRole('button', { name, exact: typeof name === 'string' })
  const choose = (name) => (viewport.width < 500 ? button(name).tap() : button(name).click())
  const fits = async (room) => assert.ok(await view.evaluate((el) => el.scrollWidth <= el.clientWidth), room)
  const clean = async () => {
    assert.equal(await page.evaluate(() => localStorage.getItem('echo.active')), null)
    assert.deepEqual(errors, [])
  }
  return { view, button, choose, fits, clean }
}

test('Skin distinguishes a fallen guard from a return and War shows the cost of a lost report', async (t) => {
  const { view, button, choose, fits, clean } = await rooms(t, { width: 390, height: 844 })
  await choose('Skin')
  await choose('Rehearse third volley')
  await view.getByText('The guard falls', { exact: true }).waitFor()
  await view.getByText(/return is still unconfirmed/i).waitFor()
  await choose('Guard in Air')
  await view.getByText('Beyond my reach', { exact: true }).waitFor()
  assert.equal(await button('Rehearse return report').count(), 0)
  await fits('Skin')

  await choose('War')
  await choose('Defender returns')
  await view.getByText(/Guard on station · hold/).waitFor()
  await view.getByText(/Held before departure/).waitFor()
  await choose('Report lost')
  await view.getByText(/Return unresolved/).waitFor()
  await view.getByText(/Withdrew before seizure/).waitFor()
  assert.match(await view.locator('.wm-cost').innerText(), /\+ \?/)
  assert.equal(await button('Send once').count(), 0)
  await fits('War')
  await clean()
})

test('Rival can intercept a sealed opening and Hunt compares a single sight against the richest store', async (t) => {
  const { view, button, choose, fits, clean } = await rooms(t, { width: 1280, height: 800 })
  await choose('Rival')
  await view.getByText('Opening · sealed', { exact: true }).waitFor()
  await choose(/^Mira .*ore/)
  await choose('Play opening')
  await view.getByText('Mira · intercepted', { exact: true }).waitFor()
  await fits('Rival')

  await choose('Hunt')
  assert.equal(await button('Read now').count(), 0)
  await choose('Inspect fact')
  await view.getByText('Fleet away', { exact: true }).waitFor()
  await view.getByText(/My question settled more decisions/).waitFor()
  assert.equal(await button('Inspect fact').count(), 0)
  await button('New hunt').waitFor()
  await fits('Hunt')
  await clean()
})
