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
  const ctx = await browser.newContext({
    viewport: { width: 340, height: 745 },
    hasTouch: true,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  t.after(async () => {
    await ctx.close()
    await browser.close()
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
    window.felt = []
    Object.defineProperty(navigator, 'vibrate', {
      value: (pattern) => {
        if (Array.isArray(pattern)) window.felt.push(pattern)
        return true
      },
    })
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
  const black = p.locator('.dm-black')
  assert.equal(await black.getAttribute('data-started'), String((await getLog(p)).started))
  assert.equal(await black.getAttribute('data-private'), 'false')
  assert.equal(await p.locator('canvas').count(), 0)
  const other = await visit()
  await other.getByText(/A watch is running in another window/).waitFor()
  assert.equal(await other.locator('.dm-last').count(), 0)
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
  assert.equal(await button(p, 'Feel this night').getAttribute('data-started'), String(first.started))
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

test('a personal mix follows two taps, keeps the room quiet and gives each remembered hand a bearing', async (t) => {
  const { visit, errors } = await room(t)
  const p = await visit()
  await p.evaluate(() => {
    localStorage.setItem('echo.sound', JSON.stringify({ haptics: true }))
  })
  await p.reload()
  await p.locator('.dm-kicker').filter({ hasText: '33 / 33' }).waitFor()
  await button(p, 'Shape the sound').tap()
  await button(p, 'Listen for 20 s').tap()
  await p.waitForFunction(() => window.nightSounds === 33)
  await p.getByLabel('Resting motors').press('Home')
  await p.getByLabel('Working motors').press('Home')
  await p.getByLabel('Breath depth').press('End')
  await p.evaluate(() => {
    const now = performance.now.bind(performance)
    window.offset = 0
    performance.now = () => now() + window.offset
  })
  await button(p, 'Follow my breath').tap()
  await p.evaluate(() => {
    window.offset = 6300
  })
  await button(p, 'Next breath').tap()
  assert.ok(Number(await p.getByLabel('Breath length').inputValue()) >= 6.3)
  assert.equal(await getLog(p), null)
  assert.equal(await p.evaluate(() => window.nightSounds), 33)
  await button(p, 'End preview').tap()
  await button(p, 'Close sound controls').tap()
  await button(p, 'Listen only').tap()
  await p.waitForFunction(() => window.nightSounds === 66)
  assert.deepEqual(await p.evaluate(() => window.felt), [])
  await button(p, 'Wake now').tap()
  const record = await getLog(p)
  const target = record.hands[2]
  const before = target.evidence.opening
  assert.ok(before && before.at < record.last)
  assert.equal(target.tuning, undefined)
  // A damaged hand from a controlled recording. No live observations.
  target.totals.damage = 3
  target.evidence.closing = { ...before, at: record.last, ore: 2 }
  target.totals.ore = 2 - before.ore
  target.name = 'Hearth'
  record.moments.push({
    at: record.last,
    playerId: target.playerId,
    slot: target.slot,
    state: 'blocked',
    kind: 'damage',
    title: 'I felt a hit',
    detail: 'Hull reduced by 3',
  })
  await p.evaluate(([k, log]) => localStorage.setItem(k, JSON.stringify(log)), [journal, record])
  await p.reload()
  await button(p, 'Shape the sound').tap()
  assert.equal(await p.getByLabel('Resting motors').inputValue(), '0.1')
  await button(p, 'Reset mix').tap()
  assert.equal(await p.getByLabel('Breath length').inputValue(), '8.4')
  await button(p, 'Close sound controls').tap()
  await p.locator('.dm-last').tap()
  await p.getByText(/Hearth · I took hull damage/).waitFor()
  await p.keyboard.press('f')
  const panel = p.locator('.dm-hand')
  await panel.waitFor()
  assert.equal(await panel.getByLabel('Remember a hand').inputValue(), String(target.slot))
  assert.equal(
    await panel.locator('tbody tr').filter({ hasText: 'Ore in store' }).locator('td').last().innerText(),
    '2',
  )
  await p.waitForFunction(() => window.felt.some((v) => v.filter((ms) => ms === 132).length === 3))
  assert.equal(await panel.evaluate((el) => el.clientWidth >= el.scrollWidth), true)
  await p.keyboard.press('ArrowRight')
  assert.notEqual(await panel.getByLabel('Remember a hand').inputValue(), String(target.slot))
  await button(p, 'All hands').tap()
  await p.setViewportSize({ width: 1344, height: 850 })
  await button(p, 'Under a minute').tap()
  await p
    .locator('.dm-report')
    .getByText(/three returns/)
    .waitFor()
  await button(p, 'Pause').tap()
  await button(p, 'Follow a hand').tap()
  await panel.waitFor()
  await p.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  assert.deepEqual(await getLog(p), record)
  assert.deepEqual(errors, [])
})

test('Reentry shows the last gains without autoplay, sweeps all 33 bearings and returns to Desire', async (t) => {
  const { visit, errors } = await room(t)
  const p = await visit()
  await button(p, 'Listen only').tap()
  await button(p, 'Wake now').tap()
  const log = await getLog(p)
  // Exercise an older v1 memory with no profile pair or new fields.
  for (const hand of log.hands) delete hand.evidence
  Object.assign(log.hands[2].totals, { refine: 1, ore: -1, alpha: 0.25 })
  await p.evaluate(([k, log]) => localStorage.setItem(k, JSON.stringify(log)), [journal, log])
  await p.reload()
  const saved = p.locator('.dm-carry[data-age=recent]')
  await saved.waitFor()
  assert.equal(await saved.locator('.dm-last').getAttribute('data-started'), String(log.started))
  assert.match(await saved.innerText(), /1 refining step · Net stores -1 ore · \+0.25 g Alpha/)
  assert.equal(await p.evaluate(() => window.nightSounds + window.locks + window.spoken.length), 0)
  await p.evaluate(() => (location.hash = '#other'))
  await p.getByRole('button', { name: /First light · 1 refining step/ }).tap()
  await p.locator('.dream[data-phase=dawn][data-private=false][data-started="' + log.started + '"]').waitFor()
  assert.equal(await p.evaluate(() => window.nightSounds + window.locks + window.spoken.length), 0)
  await p.evaluate(() => {
    window.traversed = new Set()
    new MutationObserver(() => {
      const hand = document.querySelector('.dm-hand select')
      if (hand) window.traversed.add(Number(hand.value))
    }).observe(document.querySelector('.dm-controls'), { subtree: true, childList: true, characterData: true })
    const wait = window.setTimeout
    window.setTimeout = (fn, ms, ...args) => wait(fn, ms === 2300 ? 100 : ms === 3900 ? 640 : ms, ...args)
  })
  await button(p, 'Sunrise').tap()
  await button(p, 'Pause').tap()
  await button(p, 'Continue').waitFor()
  assert.equal(await p.locator('.dm-sky canvas').count(), 3)
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await button(p, 'Continue').tap()
  await p.getByText(/Sunrise · 33 of 33 in reach at the last reading/).waitFor()
  assert.deepEqual(
    await p.evaluate(() => [...window.traversed].sort((a, b) => a - b)),
    log.hands.map((h) => h.slot).sort((a, b) => a - b),
  )
  assert.equal(await p.locator('.dm-sky canvas').count(), 2)
  assert.equal(await p.evaluate(() => window.nightSounds), 33)
  await button(p, 'Next desire').tap()
  await p.locator('.becoming').waitFor()
  await button(p, 'Dreaming').waitFor()
  assert.equal(await p.evaluate(() => location.hash), '#become')
  assert.deepEqual(await getLog(p), log)
  assert.deepEqual(errors, [])
})

test('Reentry with an abandoned checkpoint is read-only and distinguishes stale readings', async (t) => {
  const { visit, errors } = await room(t)
  const p = await visit()
  await button(p, 'Listen only').tap()
  await button(p, 'Go dark').waitFor()
  const active = await getLog(p)
  await button(p, 'Wake now').tap()
  await p.locator('.dream[data-phase=dawn]').waitFor()
  await p.evaluate(([key, record]) => localStorage.setItem(key, JSON.stringify(record)), [journal, active])
  await p.reload()
  await p.locator('.dm-carry[data-age=recent][data-broken=true]').waitFor()
  await p.evaluate(() => (location.hash = '#become'))
  await p.getByRole('button', { name: /Broken dream/ }).tap()
  await p.getByText(/dream broke off/).waitFor()
  assert.equal(await p.evaluate(() => window.nightSounds + window.locks + window.spoken.length), 0)
  await button(p, 'Dream again').tap()
  await p.evaluate(() => {
    window.elapsed = 86410000
    window.dispatchEvent(new Event('focus'))
  })
  await p.locator('.dm-carry[data-age=older]').waitFor()
  await p.evaluate(() => {
    window.elapsed = -90000
    window.dispatchEvent(new Event('focus'))
  })
  await p.locator('.dm-carry[data-age=future]').waitFor()
  assert.deepEqual(await getLog(p), active)
  assert.deepEqual(errors, [])
})

test('First light gathers a supply shift, replays a single hand on demand and preserves the full record', async (t) => {
  const { visit, errors } = await room(t)
  const p = await visit()
  await button(p, 'Listen only').tap()
  await button(p, 'Wake now').tap()
  const raw = await getLog(p)
  raw.moments = raw.hands.map((h) => ({
    at: raw.last,
    slot: h.slot,
    playerId: h.playerId,
    state: 'ready',
    kind: 'power',
    title: 'My draw shifted',
    detail: '100 W free',
  }))
  await p.evaluate(([k, log]) => localStorage.setItem(k, JSON.stringify(log)), [journal, raw])
  await p.reload()
  await p.locator('.dm-last').tap()
  const bar = p.getByLabel('Night memory')
  await button(p, 'Hear each shift').waitFor()
  assert.equal(await bar.getAttribute('max'), '34')
  await button(p, 'Feel the night').tap()
  await p
    .getByText(/Power moved through 33 hands/)
    .first()
    .waitFor()
  await button(p, 'Hear each shift').tap()
  await button(p, 'Gather power shifts').waitFor()
  assert.equal(await bar.getAttribute('max'), '66')
  await button(p, 'All moments').tap()
  assert.equal(await p.locator('.dm-history button').count(), 66)
  await p.locator('.dm-history button').nth(30).tap()
  assert.equal(await bar.inputValue(), '31')
  await button(p, 'Gather power shifts').tap()
  assert.equal(await bar.getAttribute('max'), '34')
  assert.deepEqual(await getLog(p), raw)
  assert.deepEqual(errors, [])
})

test('Rise together keeps silence legible, rejoins 33 at once and follows a chosen hand into the present', async (t) => {
  const { visit, errors } = await room(t)
  const p = await visit()
  await button(p, 'Listen only').tap()
  await button(p, 'Wake now').click()
  await button(p, 'Rise together').click()
  const region = p.getByRole('region', { name: 'Rise together' })
  await region.waitFor()
  const saved = await getLog(p)
  await p.keyboard.press('1')
  assert.match(await region.innerText(), /No step/)
  await p.keyboard.press('2')
  assert.match(await region.innerText(), /No recorded visit/)
  await p.keyboard.press('4')
  assert.match(await region.innerText(), /33 of 33 in reach at the end/)
  await p.keyboard.press('ArrowDown')
  await button(p, 'Feel this hand now').waitFor()
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [700, 350],
    [1440, 920],
  ]) {
    await p.setViewportSize({ width, height })
    assert.equal(await region.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true)
  }
  await p.keyboard.press('f')
  assert.equal(await button(p, 'Feel this hand now').isVisible(), false)
  await p.keyboard.press('Escape')
  await p.keyboard.press('Escape')
  await p.keyboard.press('Escape')
  await button(p, 'Rise together').waitFor()
  await p.keyboard.press('w')
  await p.keyboard.press('4')
  await button(p, 'Next remembered hand').tap()
  await button(p, 'Feel this hand now').tap()
  await p.locator('.inc-name').waitFor()
  assert.equal(await button(p, 'Listen only').count(), 0)
  assert.deepEqual(await getLog(p), saved)
  assert.deepEqual(errors, [])
})
