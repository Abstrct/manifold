// Run after npm run build. These are isolated profiles and actual media playback.
// No game traffic or WebSockets can leave the browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const origin = 'https://manifold.test'
const dist = new URL('../dist/', import.meta.url)

async function opening(t, hash = '', mobile = false, soundUnavailable = false) {
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: mobile ? { width: 320, height: 680 } : { width: 1280, height: 800 },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: mobile ? 'reduce' : 'no-preference',
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(15000)
  const errors = []
  const remote = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.context().routeWebSocket('**/*', (socket) => {
    remote.push('websocket')
    return socket.close()
  })
  await page.context().route('**/*', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (req.method() !== 'GET') errors.push(req.method() + ' ' + url.pathname)
    if (url.origin !== origin) remote.push(url.pathname)
    if (url.origin !== origin || req.method() !== 'GET') return route.abort('internetdisconnected')
    const file = new URL(url.pathname === '/' ? 'index.html' : '.' + url.pathname, dist)
    if (!file.href.startsWith(dist.href) || !existsSync(file)) {
      errors.push('Missing ' + url.pathname)
      return route.abort()
    }
    // Chrome uses byte ranges to decode and seek real MP3s, including on
    // an isolated origin where the request never reaches a static host.
    if (file.pathname.endsWith('.mp3')) {
      if (soundUnavailable && file.pathname.endsWith('/awaken.mp3')) return route.abort('failed')
      const bytes = readFileSync(file)
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers().range || '')
      const headers = { 'Accept-Ranges': 'bytes' }
      if (range) {
        const first = Number(range[1])
        const last = Math.min(range[2] ? Number(range[2]) : bytes.length - 1, bytes.length - 1)
        if (first > last)
          return route.fulfill({ status: 416, headers: { 'Content-Range': 'bytes */' + bytes.length } })
        headers['Content-Range'] = 'bytes ' + first + '-' + last + '/' + bytes.length
        return route.fulfill({
          status: 206,
          contentType: 'audio/mpeg',
          headers,
          body: bytes.subarray(first, last + 1),
        })
      }
      return route.fulfill({ contentType: 'audio/mpeg', headers, body: bytes })
    }
    return route.fulfill({ path: fileURLToPath(file) })
  })
  await page.goto(origin + '/' + hash)
  const stage = page.locator('.awakening')
  const phase = (name) => page.locator('.awakening[data-phase="' + name + '"]').waitFor()
  const button = (name) => stage.getByRole('button', { name, exact: true })
  const choose = (name) => (mobile ? button(name).tap() : button(name).click())
  const unlinked = async () => {
    assert.deepEqual(
      await page.evaluate(() => ({
        active: localStorage.getItem('echo.active'),
        gameplay: ['bodyBearings', 'memories', 'first.pending', 'first.answer', 'watch'].filter(
          (key) => localStorage.getItem('echo.' + key) !== null,
        ),
        pending: Object.keys(localStorage).filter((k) => k.startsWith('structs.echo.pending.')),
      })),
      { active: null, gameplay: [], pending: [] },
    )
    assert.deepEqual(errors, [])
  }
  const clean = async () => {
    await unlinked()
    assert.equal(
      await page.evaluate(async () =>
        (await indexedDB.databases()).some((db) => db.name === 'structs.echo.guest'),
      ),
      false,
    )
  }
  const ready = async () => {
    await phase('ready')
    await button('Awaken').waitFor()
    assert.match(await page.title(), /Manifold/i)
    assert.equal(await page.locator('.app').count(), 0)
    assert.deepEqual(remote, [])
    assert.equal(await stage.locator('audio').evaluateAll((nodes) => nodes.every((a) => a.paused)), true)
    await clean()
  }
  const other = async () => {
    await page.locator('.ot').waitFor()
    await stage.waitFor({ state: 'hidden' })
    await page.waitForURL(origin + '/#other')
    assert.equal(await page.locator('.ot-signal').count(), 0)
    await clean()
  }
  const field = async () => {
    await page.locator('.inc').waitFor()
    await stage.waitFor({ state: 'hidden' })
    await page.waitForURL(origin + '/#inhabit')
    await page.getByRole('button', { name: 'Awaken my own mind', exact: true }).waitFor()
    await clean()
  }
  return { page, stage, ready, phase, button, choose, clean, unlinked, other, field }
}

test('Manifold stays quiet until invited, plays the opening and enters Inhabit as an observer', async (t) => {
  const { page, stage, ready, phase, button, choose, clean, field } = await opening(t)
  await ready()
  await choose('Awaken')
  await phase('playing')
  const audio = stage.locator('audio[src]')
  await page.waitForFunction(() => {
    const a = document.querySelector('.awakening audio')
    return a && !a.paused && a.currentTime > 0.15 && Number.isFinite(a.duration)
  })
  const duration = await audio.evaluate((a) => a.duration)
  assert.ok(Math.abs(duration - 33) < 0.5, 'a 33-second opening')
  await page.keyboard.press('m')
  await button('Unmute opening').waitFor()
  await page.keyboard.press('m')
  await button('Mute opening').waitFor()
  await page.keyboard.press('Space')
  await button('Resume opening').waitFor()
  assert.ok(await audio.evaluate((a) => a.paused))
  await page.keyboard.press('Space')
  await button('Pause opening').waitFor()
  await page.waitForFunction(() => !document.querySelector('.awakening audio').paused)
  await clean()
  // Keep the real playback clock and ended handler. Shorten only the wait.
  await audio.evaluate((a) => {
    a.currentTime = a.duration - 0.7
  })
  await field()
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
  await clean()
  await page.getByTitle('Sound [M]').and(page.locator('[aria-pressed=true]')).waitFor()
  await page.keyboard.press('o')
  await page.locator('.ot').waitFor()
  await clean()
})

test('A small reduced-motion screen can mute, pause, restart and skip a direct opening', async (t) => {
  const { stage, ready, button, choose, phase, field } = await opening(t, '#awaken', true)
  const fits = async () => {
    const overflow = await stage.evaluate(async (el) => {
      await document.fonts.ready
      const items = []
      if (document.documentElement.scrollWidth > innerWidth + 1) items.push('page')
      for (const b of el.querySelectorAll('button')) {
        const r = b.getBoundingClientRect()
        if (r.width && r.height && (r.left < -1 || r.right > innerWidth + 1))
          items.push(b.getAttribute('aria-label') || b.textContent)
      }
      return items
    })
    assert.deepEqual(overflow, [])
  }
  await ready()
  await fits()
  await choose('Awaken')
  await phase('playing')
  await choose('Mute opening')
  await choose('Unmute opening')
  await choose('Pause opening')
  await fits()
  await choose('Resume opening')
  await choose('Restart opening')
  await button('Skip opening').waitFor()
  await choose('Skip opening')
  await field()
})

test('Escape from a fresh title enters Inhabit silently without creating a profile', async (t) => {
  const { page, ready, field } = await opening(t)
  await ready()
  await page.keyboard.press('Escape')
  await field()
  assert.equal(await page.getByTitle('Sound [M]').getAttribute('aria-pressed'), 'false')
})

test('Explicit opening mute keeps Inhabit quiet until I choose sound', async (t) => {
  const { page, ready, field, choose } = await opening(t)
  await ready()
  await choose('Mute opening')
  await page.keyboard.press('Escape')
  await field()
  const sound = page.getByTitle('Sound [M]')
  assert.equal(await sound.getAttribute('aria-pressed'), 'false')
  await page.keyboard.press('m')
  await page.getByTitle('Sound [M]').and(page.locator('[aria-pressed=true]')).waitFor()
})

test('On a phone, Other and a direct life link offer enrollment without sending an order', async (t) => {
  const { page, other, unlinked } = await opening(t, '#other', true)
  await other()
  const begin = page.locator('.ot-life')
  assert.ok(await begin.evaluate((el) => el.getBoundingClientRect().right <= innerWidth))
  await begin.tap()
  await page.waitForURL(origin + '/#life')
  const form = page.getByRole('dialog')
  const inspect = async () => {
    await form.getByLabel('Designation').waitFor()
    await form.getByRole('button', { name: 'Awaken', exact: true }).waitFor()
    assert.equal(await page.locator('.waiting, .shared-mind').count(), 0)
    await unlinked()
    // Listing saved minds opens the guest store. Only a submitted name can fill it.
    const count = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('structs.echo.guest')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const db = open.result
            const rows = db.transaction('devices').objectStore('devices').count()
            rows.onsuccess = () => resolve(rows.result)
            rows.onerror = () => reject(rows.error)
            db.close()
          }
        }),
    )
    assert.equal(count, 0)
  }
  await inspect()
  await form.getByRole('button', { name: 'Close', exact: true }).tap()
  await page.waitForURL(origin + '/#other')
  await begin.tap()
  await inspect()
  await page.reload()
  await inspect()
  await form.getByRole('button', { name: 'Close', exact: true }).tap()
  await page.waitForURL(origin + '/#mind')
  await page.getByText('Observer mode', { exact: true }).waitFor()
  assert.equal(await page.locator('.waiting, .shared-mind').count(), 0)
  await unlinked()
})

test('A direct game link bypasses the title and HUD replay restores the same sense', async (t) => {
  const { page, stage, phase, clean } = await opening(t, '#mind')
  await page.getByText(/Recorded signal/).waitFor()
  assert.equal(await stage.count(), 0)
  const chassis = page.getByRole('navigation').getByRole('button', { name: 'Chassis', exact: true })
  await chassis.click()
  await page.getByRole('button', { name: 'Inspect command ship', exact: true }).waitFor()
  await page.locator('.brand').click()
  await phase('ready')
  await page.keyboard.press('Escape')
  await stage.waitFor({ state: 'hidden' })
  assert.equal(await chassis.getAttribute('aria-current'), 'page')
  await page.getByRole('button', { name: 'Inspect command ship', exact: true }).waitFor()
  await clean()
})

test('Missing speech asset keeps a clock, captions, controls and a silent exit', async (t) => {
  const { page, stage, choose, ready, field } = await opening(t, '', false, true)
  await ready()
  await choose('Awaken')
  await stage.getByText('Captions only').waitFor()
  await stage.getByText('I am here.', { exact: true }).waitFor()
  await choose('Pause opening')
  await choose('Skip opening')
  await field()
  assert.equal(await page.getByTitle('Sound [M]').getAttribute('aria-pressed'), 'false')
})
