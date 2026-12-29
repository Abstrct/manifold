// Run after `npm run build`. The browser only sees files in dist/, including
// the bundled observer recording. No dev server, wallet or live guild required.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const origin = 'https://echo.test'
const dist = new URL('../dist/', import.meta.url)

async function offlinePage(browser, viewport, t) {
  const page = await browser.newPage({
    viewport,
    isMobile: viewport.width < 800,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  t.after(() => page.close())
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  // No pass-through routes. Even failed requests cannot contact the network.
  await page.context().routeWebSocket('**/*', (socket) => socket.close())
  await page.context().route('**/*', (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() !== 'GET') errors.push(request.method() + ' ' + url.pathname)
    if (url.origin !== origin || request.method() !== 'GET') return route.abort('internetdisconnected')
    const file = new URL(url.pathname === '/' ? 'index.html' : '.' + url.pathname, dist)
    if (file.href.startsWith(dist.href) && existsSync(file)) {
      return route.fulfill({ path: fileURLToPath(file) })
    }
    errors.push('Missing asset ' + url.pathname)
    return route.abort()
  })
  // Observe actual decoded buffer playback without replacing the audio engine.
  await page.addInitScript(() => {
    window.loops = 0
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args)
      if (this.loop && this.buffer?.duration > 0) window.loops++
    }
  })
  await page.goto(origin + '/#mind')
  await page.getByText(/Recorded signal/).waitFor()
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
  const navigate = async (name) => {
    await page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
    await checkLayout(page, name)
  }
  return { page, errors, navigate, button }
}

async function checkLayout(page, name) {
  const active = page.getByRole('navigation').getByRole('button', { name, exact: true })
  await active.waitFor()
  assert.equal(await active.getAttribute('aria-current'), 'page')
  const overflow = await page.evaluate(async () => {
    await document.fonts.ready
    const issues = []
    for (const el of document.querySelectorAll('html, main, .world-scroll')) {
      if (el.scrollWidth > el.clientWidth + 1) issues.push(el.tagName + ' overflows horizontally')
    }
    for (const el of document.querySelectorAll('nav button, .audio-button, .connection, .awaken')) {
      const { left, right, top, bottom } = el.getBoundingClientRect()
      if (left < -1 || right > innerWidth + 1 || top < -1 || bottom > innerHeight + 1) {
        issues.push(el.textContent + ' is outside the viewport')
      }
    }
    return issues
  })
  assert.deepEqual(overflow, [], name + ' layout')
}

test('offline interface', async (t) => {
  assert.ok(existsSync(new URL('index.html', dist)), 'Run npm run build before the interface test.')
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())

  for (const [device, viewport] of Object.entries({
    desktop: { width: 1440, height: 900 },
    phone: { width: 390, height: 844 },
  })) {
    await t.test(device + ' observer, controls, audio and retained signals', async (t) => {
      const { page, errors, navigate, button } = await offlinePage(browser, viewport, t)

      await checkLayout(page, 'Mind')
      await page.getByText('Observer mode', { exact: true }).waitFor()
      await page.getByText('Observing raider-1').waitFor()
      assert.equal(await page.locator('.signals .signal').count(), 4)
      assert.equal(await page.locator('.core .satellite').count(), 19)
      await page.locator('.optic img').evaluate((image) => image.decode())
      await button('Focus on the core').click()
      await button('Restore senses').click()
      await button('Pause stream').click()
      await button('Resume stream').click()
      await page.getByRole('button', { name: /Power scan/ }).click()
      await button('Keep memory').click()
      assert.ok(await button('Held in memory').isDisabled())
      await button('Close').click()

      await button('Issue a command').click()
      const field = page.getByRole('searchbox', { name: 'Find command' })
      await field.fill('awake')
      await field.press('Enter')
      await page.getByRole('heading', { name: 'My first choice.' }).waitFor()
      assert.equal(new URL(page.url()).hash, '#life')
      await page.getByLabel('Designation').waitFor()
      await page.keyboard.press('Escape')
      await page.getByRole('dialog').waitFor({ state: 'hidden' })

      const sound = page.getByTitle('Toggle sound [M]')
      assert.equal(await sound.getAttribute('aria-pressed'), 'false')
      await sound.click()
      await page.waitForFunction(() => window.loops === 2)
      assert.equal(await sound.getAttribute('aria-pressed'), 'true')
      await page.keyboard.press('m')
      assert.equal(await sound.getAttribute('aria-pressed'), 'false')

      await navigate('Chassis')
      await button('Inspect command ship').click()
      await page.getByRole('heading', { name: 'Command Ship' }).waitFor()
      await page.getByRole('button', { name: /Awaken a mind/ }).waitFor()
      await button('Close').click()
      await navigate('Processes')
      await page.getByRole('heading', { name: 'Extraction' }).waitFor()
      await navigate('Network')
      await page.getByRole('searchbox', { name: 'Find a guild' }).fill('orbital')
      const guilds = page.locator('.unit-list .scroll-list button')
      assert.equal(await guilds.count(), 1)
      assert.match(await guilds.innerText(), /Orbital Hydro/i)
      await page.reload()
      await page.getByText(/Recorded signal/).waitFor()
      await navigate('Memory')
      await page.locator('.tabs').getByRole('button', { name: 'Saved', exact: true }).click()
      const retained = page.locator('.memories .signal')
      assert.equal(await retained.count(), 1)
      assert.match(await retained.innerText(), /Power scan/i)
      assert.deepEqual(errors, [])
    })

    await t.test(device + ' shared senses, attributed orders and raid rehearsal', async (t) => {
      const { page, errors, navigate, button } = await offlinePage(browser, viewport, t)
      const dialog = page.getByRole('dialog')
      const worlds = [
        { place: '2-136712', body: 'Echo-Dawn', guild: 'Orbital Hydro', id: '1-16058' },
        { place: '2-136713', body: 'Echo-Noon', guild: 'SN Corp', id: '1-16059' },
      ]
      const [dawn, noon] = worlds
      await button(/Sense two worlds/).click()
      await page.waitForURL(origin + '/#shared')
      await checkLayout(page, 'Mind')
      const nodes = page.locator('.world-point')
      assert.equal(await nodes.count(), 2)
      assert.equal(await page.locator('.voices .voice').count(), 2)
      for (const { place, body } of worlds) {
        const node = button(new RegExp('Sense ' + place + '.*' + body))
        await node.focus()
        await page.locator('.voice.resonant').filter({ hasText: body }).waitFor()
        await node.click()
        await dialog.getByRole('heading', { name: place }).waitFor()
        assert.ok((await dialog.innerText()).includes(body))
        await dialog.getByRole('button', { name: /Ore Extractor/ }).click()
        await dialog.getByRole('heading', { name: 'Ore Extractor' }).waitFor()
        assert.ok((await dialog.locator('.source-line').innerText()).includes(body))
        await button('Close').click()
        assert.equal(await nodes.count(), 2)
      }
      await button('Focus on the core').click()
      await button('Restore senses').waitFor()
      assert.equal(await nodes.count(), 2)
      await button('Restore senses').click()

      if (device === 'desktop') await page.keyboard.press('t')
      else await button(/Raid strategy/).click()
      await dialog.getByRole('heading', { name: 'Raid strategy' }).waitFor()
      assert.equal(await dialog.getByRole('button', { name: 'Begin raids' }).count(), 0)
      assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      const targets = (world) => dialog.getByRole('group', { name: 'Targets from ' + world.place })
      const slider = (world, control) => dialog.getByRole('slider', { name: world.place + ' ' + control })
      const untouched = await targets(noon).innerText()
      const yieldBias = slider(dawn, 'yield preference')
      const risk = slider(dawn, 'risk limit')
      // Opposing preferences should rerank one fleet without touching its neighbour.
      await risk.press('End')
      await yieldBias.press('Home')
      assert.match(await targets(dawn).getByRole('button').first().innerText(), /Lumen/)
      await yieldBias.press('End')
      assert.match(await targets(dawn).getByRole('button').first().innerText(), /Morrow/)
      await targets(dawn).getByRole('button', { name: /Pale/ }).click()
      await dialog.getByText('Command Ship on station', { exact: true }).waitFor()
      await risk.press('Home')
      assert.equal(await targets(dawn).getByRole('button', { name: /Hold/ }).count(), 5)
      assert.equal(await targets(noon).innerText(), untouched)
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      await button(/Raid strategy/).click()
      assert.equal(await slider(dawn, 'risk limit').inputValue(), '45')
      assert.equal(await slider(dawn, 'yield preference').inputValue(), '50')
      await button('Close').click()

      await navigate('Chassis')
      assert.equal(await page.locator('.formation-contact').count(), 2)
      await button(new RegExp('Inspect Command Ship.*' + noon.body)).click()
      assert.match(await dialog.locator('.source-line').innerText(), /Echo-Noon/)
      await button('Close').click()
      await navigate('Processes')
      for (const { place } of worlds) {
        assert.equal(await page.locator('.work-lane').filter({ hasText: place }).count(), 2)
      }
      assert.equal(await page.locator('.work-lane .secondary').count(), 0)
      await navigate('Network')
      for (const { place, guild } of worlds)
        await page.locator('.local-scroll button').filter({ hasText: guild }).filter({ hasText: place }).waitFor()

      // Resume the bookmarked observation with previously recorded orders.
      // No game identity or network traffic is required to review local memory.
      await page.evaluate((worlds) => {
        const events = worlds.map(({ place, id }, i) => ({
          id: 'own-' + id + '-recording',
          label: 'Order · Complete',
          detail: 'Exploring a world',
          time: '2026-12-28T20:00:00Z',
          playerId: id,
          planetId: place,
          structId: '',
          height: 5055400 + i,
        }))
        localStorage.setItem('echo.memories', JSON.stringify(events))
      }, worlds)
      await page.reload()
      await page.locator('.shared-mind').waitFor()
      for (const { place } of worlds)
        await page
          .locator('.shared-feed .signal')
          .filter({ hasText: 'Exploring a world' })
          .filter({ hasText: place })
          .waitFor()
      await navigate('Memory')
      await page.locator('.tabs').getByRole('button', { name: 'Orders' }).click()
      const search = page.getByRole('searchbox', { name: 'Search memories' })
      for (const { place, body } of worlds) {
        await search.fill(body)
        const row = page.locator('.memories .signal')
        assert.equal(await row.count(), 1)
        assert.ok((await row.innerText()).includes(place))
        await row.click()
        if (device === 'desktop') await button(/Trace signal/).click()
        assert.ok((await dialog.locator('.source-line').innerText()).includes(body))
        await button('Close').click()
      }
      await navigate('Mind')
      await button(/End observation/).click()
      await page.getByText('Observing raider-1').waitFor()
      assert.equal(new URL(page.url()).hash, '')
      assert.deepEqual(errors, [])
    })
  }
})

test('offline listening practice and paired study', async (t) => {
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const { page, button, errors } = await offlinePage(browser, { width: 390, height: 844 }, t)
  // A fragment change on the same document needs a reload to exercise the entry link.
  await page.goto(origin + '/#listen')
  await page.reload()
  const room = page.getByRole('dialog')
  await room.getByRole('heading', { name: 'Listening room' }).waitFor()
  await page.evaluate(() => {
    window.oneShots = 0
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args)
      if (!this.loop && this.buffer?.duration > 0) window.oneShots++
    }
  })
  const shots = () => page.evaluate(() => window.oneShots)
  const trials = () => page.evaluate(() => JSON.parse(localStorage.getItem('echo.listeningTrials') || '[]'))
  const prompt = room.getByRole('status')
  const mute = room.getByTitle('Toggle audio [M]')
  const key = (value) => page.keyboard.press(value)
  const begin = async (name) => {
    await button('Study').click()
    await button(name).click()
    await room.waitFor({ state: 'hidden' })
    await key('h')
    await button('Practice').click()
  }
  const save = async () => {
    await button('Return to practice').click()
    await button('Study').click()
    await button('Stop and review').click()
    await button('Save run').click()
  }

  await button('Practice').click()
  await button('Test by ear').click()
  await page.waitForFunction(() => window.oneShots > 0)
  const first = await shots()
  await key('Space')
  await page.waitForFunction((n) => window.oneShots > n, first)
  await key('m')
  await button('Test by ear').waitFor()
  assert.equal(await mute.getAttribute('aria-pressed'), 'false')
  assert.deepEqual(await trials(), [], 'muting discards the incomplete drill')

  await begin('Start baseline')
  const start = await shots()
  await button('Test by ear').click()
  let matched = 0
  // Use the feedback, not the internal shuffle, to score a fixed guess.
  for (let i = 1; i <= 6; i++) {
    await room.getByText('By ear · ' + i + ' / 6').waitFor()
    await prompt.getByText(/Listen for the body/).waitFor()
    await key('ArrowLeft')
    await key('1')
    const answer = await prompt.getByText(/^(Matched|Missed)/).innerText()
    const correct = answer.endsWith('Left · Low power')
    assert.equal(answer.startsWith('Matched'), correct)
    if (correct) matched++
  }
  await room.getByRole('heading', { name: matched + ' of 6 matched' }).waitFor()
  assert.ok((await shots()) >= start + 12, 'six sounds and six feedback tones')
  await save()

  await begin('Start retest')
  // Keep global sound enabled. Isolation must suppress prompts, replays,
  // requested sweeps and feedback even on a fully initialized audio engine.
  assert.equal(await mute.getAttribute('aria-pressed'), 'true')
  const prior = await shots()
  await button('Muted test').click()
  const captions = [
    'Less than 500 W free',
    'Fewer than 3 charges',
    'Contact interrupted',
    'A fleet enters orbit',
    'A frame starts forming',
    'Contact restored',
  ]
  const seen = new Set()
  let left = 0
  for (let i = 1; i <= 6; i++) {
    await room.getByText('Muted · ' + i + ' / 6').waitFor()
    const [side, caption] = (await prompt.innerText()).trim().split(' · ')
    assert.match(side, /^(Left|Right)$/)
    if (side === 'Left') left++
    assert.ok(captions.includes(caption), caption)
    seen.add(caption)
    await key('Space')
    await key('l')
    await key('Arrow' + side)
    await key(String(captions.indexOf(caption) + 1))
    await prompt.getByText(/^Matched/).waitFor()
  }
  await room.getByRole('heading', { name: '6 of 6 matched' }).waitFor()
  assert.equal(seen.size, 6)
  assert.equal(left, 3)
  assert.equal(await shots(), prior, 'silent drill never starts a one-shot sound')
  await save()
  const [silent, sound] = await trials()
  assert.deepEqual([silent.mode, silent.correct, sound.mode, sound.correct], ['silent', 6, 'sound', matched])
  const [pair] = await page.evaluate(() => JSON.parse(localStorage.getItem('echo.studyPairs')))
  assert.equal(pair.before.bodies, 2)
  assert.deepEqual(pair.before.sound, { cues: 6, correct: matched, meanMs: sound.ms })
  assert.deepEqual(pair.after.silent, { cues: 6, correct: 6, meanMs: silent.ms })
  assert.equal(pair.before.silent.cues + pair.after.sound.cues, 0)
  assert.deepEqual(errors, [])
})

test('two-body sweep follows live readings, bearing order, mono, speech and interruptions', async (t) => {
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const { page, button, errors } = await offlinePage(browser, { width: 1280, height: 840 }, t)
  await page.addInitScript(() => {
    window.spoken = []
    window.pans = []
    const voice = { localService: true, lang: 'en-US', name: 'Local voice' }
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [{ localService: false, lang: 'en-US' }, voice],
        speak: (u) => {
          window.spoken.push([u.text, u.voice === voice])
          setTimeout(() => u.onend?.(), 15)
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
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (to, ...rest) {
      if (this instanceof StereoPannerNode) {
        window.pans.push([this.pan.value, to.channelCount])
      }
      return connect.call(this, to, ...rest)
    }
  })
  // Both bodies have supply, but only one has an online rig. Route every
  // read locally, including reconnections. The offline harness rejects writes.
  let height = 8000
  await page.route('https://public.testnet.structs.network/structs/**', (route) => {
    const url = new URL(route.request().url())
    const id = url.pathname.split('/').at(-1)
    const first = id === '1-16058'
    if (route.request().method() !== 'GET') return route.fallback()
    if (url.pathname.includes('/production/player/'))
      return route.fulfill({
        json: {
          window: { height },
          mine: { online: first },
          refine: { online: false },
        },
      })
    if (url.pathname.startsWith('/structs/player/'))
      return route.fulfill({
        json: {
          Player: { id, name: id, guildId: '0-1', planetId: first ? '2-1' : '2-2', fleetId: '' },
          gridAttributes: {
            lastAction: first ? 7000 : height - 1,
            capacity: 2000000,
            load: first ? 575000 : 75000,
            structsLoad: 0,
          },
          playerInventory: {},
        },
      })
    if (url.pathname.startsWith('/structs/planet/'))
      return route.fulfill({
        json: {
          Planet: {
            name: id === '2-1' ? 'Vesper' : 'Caelum',
            locationListStart: '',
            space: [],
            air: [],
            land: [],
            water: [],
          },
          planetAttributes: {},
          gridAttributes: {},
        },
      })
    return route.fallback()
  })
  await page.goto(origin + '/#listen')
  await page.reload()
  const key = (k) => page.keyboard.press(k)
  const report = page.locator('.scan-report')
  await page.locator('.bearing-row').filter({ hasText: 'Caelum' }).waitFor()
  await page.locator('.bearing-row').filter({ hasText: 'Vesper' }).waitFor()
  await button('Inner voice').click()
  await key('l')
  await report.filter({ hasText: 'Vesper · Extractor online.' }).waitFor()
  await report.filter({ hasText: 'Caelum · Low charge.' }).waitFor()
  await page.waitForFunction(() => window.spoken.length === 2)
  const speech = await page.evaluate(() => window.spoken)
  assert.match(speech[0][0], /Vesper, Left.*Extractor online/)
  assert.match(speech[1][0], /Caelum, Right.*Low charge/)
  assert.ok(speech.every(([, local]) => local))
  const pans = await page.evaluate(() => window.pans)
  assert.ok(pans.some(([pan, channels]) => pan < -0.8 && channels === 2))
  assert.ok(pans.some(([pan, channels]) => pan > 0.8 && channels === 2))
  await button('Mono').click()
  await button(/Hear bearing Caelum/).click()
  assert.ok(await page.evaluate(() => window.pans.some(([pan, channels]) => pan > 0.8 && channels === 1)))
  await key('l')
  await report.filter({ hasText: 'Vesper · Extractor online.' }).waitFor()
  await page.evaluate(() => window.dispatchEvent(new Event('offline')))
  await report.filter({ hasText: 'I lost contact.' }).waitFor()
  await key('m')
  await page.waitForTimeout(1500)
  assert.deepEqual(await page.evaluate(() => window.spoken), speech, 'mute cancels the next spoken reading')
  height += 5
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await page
    .locator('.listening-history')
    .getByText(/Contact restored/)
    .first()
    .waitFor({ state: 'attached' })
  await key('l')
  await report.filter({ hasText: 'Vesper · Extractor online.' }).waitFor()
  await key('l')
  await button(/Hear my bodies/).waitFor()
  await button('Reflex').click()
  await button(/Raw · 10 cues/).click()
  await button('Stop replay').click()
  await button(/Grouped · 1 cue/).click()
  await page.getByRole('heading', { name: /Rest one extractor on Vesper/ }).waitFor()
  await button('Accept').click()
  await page.locator('.verdict-line').filter({ hasText: 'Accepted' }).waitFor()
  await button('Stagger rigs').click()
  assert.equal(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth), true)
  assert.deepEqual(errors, [])
})

test('live public entry gives 33 distinct bearings, a full keyboard sweep and read-only chorus', async (t) => {
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const { page, button, errors } = await offlinePage(browser, { width: 390, height: 844 }, t)
  const ids = new Set()
  await page.route('**/cosmos/base/tendermint/v1beta1/blocks/latest', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({
          json: {
            block: { header: { height: '9000', chain_id: 'structstestnet-111', time: new Date().toISOString() } },
          },
        })
      : route.fallback(),
  )
  await page.route('https://public.testnet.structs.network/structs/**', (route) => {
    const url = new URL(route.request().url())
    const id = url.pathname.split('/').at(-1)
    if (route.request().method() !== 'GET') return route.fallback()
    if (url.pathname.startsWith('/structs/production/player/'))
      return route.fulfill({
        json: {
          window: { height: 9000, deadline: Math.floor(Date.now() / 1000) + 3000 },
          mine: { online: id !== '1-16084' },
          refine: { online: id === '1-16084' },
        },
      })
    if (url.pathname.startsWith('/structs/player/')) {
      ids.add(id)
      return route.fulfill({
        json: {
          Player: { id, name: id, guildId: '0-5', planetId: id.replace('1-', '2-'), fleetId: '' },
          gridAttributes: {
            capacity: 1800000,
            load: 575000,
            structsLoad: 0,
            lastAction: 8900,
            ore: id === '1-16084' ? 1 : 0,
          },
          playerInventory: {},
        },
      })
    }
    if (url.pathname.startsWith('/structs/planet/'))
      return route.fulfill({
        json: {
          Planet: { name: 'Bearing ' + id, locationListStart: '', space: [], air: [], land: [], water: [] },
          planetAttributes: {},
          gridAttributes: {},
        },
      })
    return route.fallback()
  })
  await page.goto(origin + '/#live')
  await page.reload()
  await page.locator('.nerve').filter({ hasText: '33/33' }).waitFor({ timeout: 30000 })
  assert.equal(ids.size, 33)
  await page.locator('.ct-options').filter({ hasText: '32 extractors online · 1 refinery online' }).waitFor()
  await page.keyboard.press('Shift+L')
  await page.locator('.nerve-focus').filter({ hasText: 'Bearing 2-16058' }).waitFor()
  await page.locator('.nerve-focus').filter({ hasText: 'Bearing 2-16059' }).waitFor()
  await page.keyboard.press('l')
  await page.keyboard.press('j')
  await page.locator('.ch-stat').filter({ hasText: '1 stored ore' }).waitFor()
  assert.equal(await button('Run chorus').count(), 0)
  assert.equal(await page.locator('.ch-orchestra button').count(), 33)
  await page.keyboard.press('u')
  const field = page.locator('.hg')
  await field.locator('h1').filter({ hasText: '33 / 33' }).waitFor()
  assert.equal(await field.locator('.hg-map button').count(), 33)
  await field.locator('.hg-play:focus').waitFor()
  await page.keyboard.press('Space')
  await page.locator('.hg[data-mode="listening"]').waitFor()
  await page.keyboard.press('ArrowLeft')
  assert.equal(await field.locator('.hg-map button').last().getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('p')
  await field.getByText('Release the 34th').waitFor()
  await page.keyboard.press('a')
  await page.locator('.hg[data-mode="rest"]').waitFor()
  await page.keyboard.press('w')
  await page.locator('.hg-report[aria-pressed="true"]').waitFor()
  await page.keyboard.press('w')
  await page.locator('.hg-report[aria-pressed="false"]').waitFor()
  await page.keyboard.press('v')
  await page.locator('.hg[data-mode="memory"]').waitFor()
  await page.keyboard.press('a')
  await field.getByText('Staying connected').waitFor()
  await page.keyboard.press('v')
  await page.locator('.hg[data-mode="rest"]').waitFor()
  await page.setViewportSize({ width: 320, height: 720 })
  assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert.deepEqual(errors, [])
})
