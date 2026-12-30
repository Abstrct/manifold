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
    await button('Awaken my own mind').waitFor()
    await button('Hear the opening · 33s').waitFor()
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
  const life = async () => {
    await page.waitForURL(origin + '/#life')
    await stage.waitFor({ state: 'hidden' })
    const form = page.getByRole('dialog', { name: 'First life' })
    await form.getByLabel('Designation').waitFor()
    await form.getByRole('button', { name: 'Awaken', exact: true }).waitFor()
    assert.equal(await page.locator('.inc, .shared-mind').count(), 0)
    await unlinked()
    return form
  }
  const field = async () => {
    await page.locator('.inc').waitFor()
    await stage.waitFor({ state: 'hidden' })
    await page.waitForURL(origin + '/#inhabit')
    await page.getByRole('button', { name: 'Awaken my own mind', exact: true }).waitFor()
    await unlinked()
  }
  return { page, stage, ready, phase, button, choose, clean, unlinked, other, field, life }
}

test('The first gesture opens my own voice without starting the film, the chorus or a new player', async (t) => {
  const { page, ready, choose, life, unlinked } = await opening(t)
  await ready()
  await page.evaluate(() => {
    window.films = 0
    document.addEventListener(
      'play',
      (e) => {
        if (e.target.closest('.awakening')) window.films++
      },
      true,
    )
  })
  await choose('Awaken my own mind')
  const form = await life()
  await form.getByTitle('Sound [M]').and(page.locator('[aria-pressed=true]')).waitFor()
  await form.getByLabel('Designation').fill('Alba')
  await form.getByRole('button', { name: 'Hear this name' }).click()
  assert.equal(await page.evaluate(() => window.films), 0)
  await unlinked()
})

test('The footer leaves the first gesture reachable on a landscape phone', async (t) => {
  const { page, ready, choose, life } = await opening(t, '', true)
  await page.setViewportSize({ width: 640, height: 320 })
  await ready()
  await choose('Awaken my own mind')
  await life()
})

test('A returning installation heads back to its hands and never enrolls again on Space', async (t) => {
  const { page, stage, button } = await opening(t)
  await page.evaluate(() => localStorage.setItem('echo.active', JSON.stringify('linked')))
  await page.reload()
  await button('Return to my mind').waitFor()
  await page.keyboard.press('Space')
  await page.waitForURL(origin + '/#inhabit')
  await stage.waitFor({ state: 'hidden' })
  await page.getByText(/My saved hands changed/).waitFor()
  assert.equal(await page.locator('.life-dialog').count(), 0)
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('echo.active'))), 'linked')
})

test('The optional opening carries sound to my own first life', async (t) => {
  const { page, stage, ready, phase, button, choose, clean, life } = await opening(t)
  await ready()
  await choose('Hear the opening · 33s')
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
  const form = await life()
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
  await form.getByTitle('Sound [M]').and(page.locator('[aria-pressed=true]')).waitFor()
})

test('A small reduced-motion screen can mute, pause, restart and skip a direct opening', async (t) => {
  const { stage, ready, button, choose, phase, life } = await opening(t, '#awaken', true)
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
  await choose('Hear the opening · 33s')
  await phase('playing')
  await choose('Mute opening')
  await choose('Unmute opening')
  await choose('Pause opening')
  await fits()
  await choose('Resume opening')
  await choose('Restart opening')
  await button('Skip opening').waitFor()
  await choose('Skip opening')
  await life()
})

test('Escape from the title opens my own life silently without creating a profile', async (t) => {
  const { page, ready, life } = await opening(t)
  await ready()
  await page.keyboard.press('Escape')
  const form = await life()
  assert.equal(await form.getByTitle('Sound [M]').getAttribute('aria-pressed'), 'false')
})

test('Space starts a new life silently after muting the title', async (t) => {
  const { page, ready, life } = await opening(t)
  await ready()
  await page.keyboard.press('m')
  await page.keyboard.press('Space')
  const form = await life()
  const sound = form.getByTitle('Sound [M]')
  assert.equal(await sound.getAttribute('aria-pressed'), 'false')
  await page.keyboard.press('m')
  await sound.and(page.locator('[aria-pressed=true]')).waitFor()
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

test('A new witness can learn by touch, find both practices and leave without giving an order', async (t) => {
  const { page, ready, choose, field, life, unlinked } = await opening(t, '', true)
  await page.setViewportSize({ width: 390, height: 844 })
  await ready()
  let height = 5400
  await page.route('https://public.testnet.structs.network/**', (route) => {
    const req = route.request()
    if (req.method() !== 'GET') return route.fallback()
    const path = new URL(req.url()).pathname
    const id = path.split('/').at(-1)
    if (path.startsWith('/structs/player/'))
      return route.fulfill({
        json: {
          Player: { id, name: id, planetId: '', fleetId: '', guildId: '0-1' },
          gridAttributes: { capacity: 5000000, load: 50000, structsLoad: 0, lastAction: 5300 },
        },
      })
    if (path.startsWith('/structs/production/'))
      return route.fulfill({ json: { window: { height }, mine: {}, refine: {} } })
    if (path.endsWith('/latest'))
      return route.fulfill({ json: { block: { header: { height: ++height, time: new Date().toISOString() } } } })
    return route.fallback()
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const intro = page.getByRole('button', { name: /another mind.*how to listen/i })
  const controls = page.getByRole('region', { name: 'Listening controls' })
  const fit = async () => {
    await controls.waitFor()
    assert.equal(await controls.evaluate((el) => el.scrollWidth <= el.clientWidth), true)
    assert.equal(await button('Awaken my own mind').count(), 0)
    assert.equal(await button('Stop all work').count(), 0)
    assert.match(await controls.innerText(), /without giving orders/)
    assert.match(await controls.innerText(), /stop unsent work/)
    for (const name of ['Return', 'Learn my sounds', 'Practice grip', 'Practice tending']) {
      assert.ok(
        await button(name).evaluate((el) => {
          const r = el.getBoundingClientRect()
          return (
            r.height >= 44 &&
            r.left >= 0 &&
            r.right <= innerWidth &&
            r.bottom <= innerHeight &&
            el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          )
        }),
        name + ' is within reach before scrolling',
      )
    }
  }
  await choose('Awaken my own mind')
  await life()
  await button('Observe the 33').tap()
  await field()
  const signal = page.getByText('33 hands in reach · 0 out of contact')
  await signal.waitFor()
  await intro.tap()
  await fit()
  await button('Learn my sounds').tap()
  await button('Mining step').tap()
  await button('Close sound guide').tap()
  await page.setViewportSize({ width: 320, height: 568 })
  await fit()
  await button('Practice grip').tap()
  await button('Hold to extract and refine').waitFor()
  await button('Leave grip').tap()
  await button('Controls').tap()
  await button('Practice tending').tap()
  await button('Hold to practice').waitFor()
  await button('Leave Tend').tap()
  await page.reload()
  await field()
  await signal.waitFor()
  await intro.waitFor()
  // The lowest bearing must remain touchable just above the introduction.
  await page.touchscreen.tap(169, 358)
  await button('Hear the name Hand 14').waitFor()
  await intro.waitFor({ state: 'hidden' })
  await button('Controls').tap()
  await controls.getByText('Keyboard shortcuts').tap()
  await button('Return').tap()
  await button('Awaken my own mind').tap()
  await page.getByLabel('Designation').fill('Test voice')
  await button('Close').tap()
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
  const { stage, choose, ready, life } = await opening(t, '', false, true)
  await ready()
  await choose('Hear the opening · 33s')
  await stage.getByText('Captions only').waitFor()
  await stage.getByText('I am here.', { exact: true }).waitFor()
  await choose('Pause opening')
  await choose('Skip opening')
  const form = await life()
  assert.equal(await form.getByTitle('Sound [M]').getAttribute('aria-pressed'), 'false')
})
