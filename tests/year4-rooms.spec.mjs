// Exercise local sharing in isolated browser contexts. Only served bytes are
// from dist. Both tabs have identical routing and the same temporary origin.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const origin = 'https://echo.test'
const dist = new URL('../dist/', import.meta.url)
const small = { width: 320, height: 720 }
async function rooms(t, viewport = small) {
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const context = await browser.newContext({
    viewport,
    reducedMotion: 'reduce',
    hasTouch: true,
    serviceWorkers: 'block',
  })
  const errors = []
  await context.routeWebSocket('**/*', (socket) => socket.close())
  await context.route('**/*', (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (req.method() !== 'GET') errors.push(req.method() + ' ' + url.pathname)
    if (url.origin !== origin || req.method() !== 'GET') return route.abort('internetdisconnected')
    const file = new URL(url.pathname === '/' ? 'index.html' : '.' + url.pathname, dist)
    if (file.href.startsWith(dist.href) && existsSync(file)) return route.fulfill({ path: fileURLToPath(file) })
    errors.push('Missing ' + url.pathname)
    return route.abort()
  })
  async function tab() {
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(origin + '/#other')
    const view = page.locator('.second-dialog')
    const button = (name) => view.getByRole('button', { name, exact: typeof name === 'string' })
    const choose = (name) => (viewport.width < 500 ? button(name).tap() : button(name).click())
    const fits = async (label) => {
      const issues = await view.evaluate(async (el) => {
        await document.fonts.ready
        const out = []
        if (el.scrollWidth > el.clientWidth + 1) out.push(el.scrollWidth + ' wide for ' + el.clientWidth)
        for (const item of el.querySelectorAll('section :is(button,input,select)')) {
          if (item.closest('header')) continue
          const r = item.getBoundingClientRect()
          if (r.width && (r.left < -1 || r.right > el.clientWidth + 1))
            out.push(item.getAttribute('aria-label') || item.textContent)
        }
        return out
      })
      assert.deepEqual(issues, [], label + ' fits ' + viewport.width + ' px')
    }
    const clean = async () => {
      assert.equal(await page.evaluate(() => localStorage.getItem('echo.active')), null)
      assert.deepEqual(errors, [])
    }
    return { page, view, button, choose, fits, clean, tab }
  }
  return tab()
}

const outcome = (side, keep, cycle) => ({
  name: side + '.json',
  mimeType: 'application/json',
  buffer: Buffer.from(
    JSON.stringify({
      format: 'echo.raid.1',
      side,
      exercise: true,
      planet: 5,
      fleet: 2,
      departure: 90,
      fragments: [{ cause: 'resolution', cycle, effect: 'taken', keep }],
    }),
  ),
})

test('Accounts preserves conflicting clocks and withholds a shared fragment until both permit it', async (t) => {
  const { view, choose, button, fits, clean } = await rooms(t)
  await choose('Accounts')
  await choose('Play both sides')
  await choose('Stop replay')
  await choose('Find first difference')
  await view.locator('.ac4-seam').getByText('We disagree').waitFor()
  assert.ok(await button('Keep this fragment').isDisabled())
  await fits('Accounts conflict')
  await choose('Prepare my side')
  const editor = view.locator('.ac4-edit')
  await editor.getByLabel('Source').selectOption('example')
  assert.ok(await button('Use my selection').isDisabled())
  await editor.getByRole('checkbox', { name: 'Outcome' }).check()
  const preview = JSON.parse(await editor.locator('pre').textContent())
  assert.equal(preview.fragments.length, 1)
  assert.equal(preview.fragments[0].keep, false)
  await editor.getByRole('checkbox', { name: 'I allow this selection' }).check()
  assert.ok(await button('Use my selection').isEnabled())
  await editor.getByRole('checkbox', { name: 'Departure' }).check()
  assert.ok(await button('Use my selection').isDisabled())
  await fits('Account editor')
  await choose('Close editor')
  const load = (side, keep, clock) =>
    view.getByLabel('Load ' + side + ' file').setInputFiles(outcome(side, keep, clock))
  await load('visitor', true, 120)
  await view.getByText('Waiting for the home account.').waitFor()
  await load('home', false, 125)
  await view.locator('.ac4-seam').getByText('Clocks differ').waitFor()
  assert.ok(await button('Keep this fragment').isDisabled())
  await load('home', true, 125)
  await choose('Keep this fragment')
  await button('Download shared fragment').waitFor()
  await fits('Shared fragment')
  await choose('Erase pairing')
  await view.getByText('No memory shared.').waitFor()
  assert.equal(await view.locator('.ac4-room pre').count(), 0)
  await clean()
})

test('Two signs solve all three visits with a sense swap and can teach a third listener', async (t) => {
  const { view, choose, button, fits, clean } = await rooms(t)
  await choose('Signs')
  await choose('Listen to signs')
  await choose('Mute signs')
  await fits('Signs')
  await choose('Pass & play')
  const read = async () => Number((await view.locator('.ge4-senses strong').first().innerText()).match(/\d+/)[0])
  const arrivals = []
  let teach
  for (let index = 0; index < 3; index++) {
    await choose('Take my sense')
    const power = await read()
    assert.ok(power >= 4 && power <= 6)
    assert.equal(await view.locator('.ge4-senses strong').count(), 1)
    if (index === 0) teach = power
    await choose('Send 1 pulse')
    assert.equal(await view.locator('.ge4-senses').count(), 0)
    await choose('Take my sense')
    const transit = await read()
    assert.ok(transit >= 1 && transit <= 3)
    await fits('Received gesture')
    if (index === 0) {
      const pad = button('Hold to send pressure')
      await pad.press('Space')
    } else await choose('Send 2 pulses')
    const beat = power - transit
    arrivals.push(beat)
    await choose('Depart on beat ' + beat)
    await choose('Take my sense')
    await choose('Depart on beat ' + beat)
    await fits('Two accounts')
    if (index === 0) await choose(/^Keep A/)
    if (index < 2) await choose('Swap senses')
  }
  assert.equal(new Set(arrivals).size, 3)
  await view.getByText('Three visits in harmony.').waitFor()
  await choose('Finish visits')
  await choose(/^Teach · Refine/)
  await choose('Replay sign')
  await choose('Refine on beat ' + teach)
  await view.getByText(/We understand each other/).waitFor()
  await choose('Back to dictionary')
  await choose('Forget signs')
  assert.equal(await view.locator('.ge4-book').count(), 0)
  await clean()
})

test('Two local tabs exchange a single pressure sign. Emergency stop clears both sides.', async (t) => {
  const a = await rooms(t, { width: 1280, height: 860 })
  const b = await a.tab()
  for (const p of [a, b]) {
    await p.choose('Signs')
    await p.choose('Pair two tabs')
  }
  await a.choose('Make a code')
  const code = await a.view.locator('.ge4-code').innerText()
  assert.match(code, /^\d{6}$/)
  await b.view.getByLabel('Pairing code').fill(code)
  await b.choose('Join tab')
  await a.choose('Send 3 pulses')
  await b.view.getByText('3 pulses', { exact: true }).waitFor()
  assert.equal(await a.view.locator('.ge4-senses').count(), 0)
  await b.choose('Send 2 pulses')
  await b.choose('Depart on beat 2')
  await a.view.getByText('2 pulses', { exact: true }).waitFor()
  await b.choose('Emergency stop')
  for (const p of [a, b]) {
    await p.view.getByText('The signal has stopped.').waitFor()
    assert.equal(await p.view.locator('.ge4-senses').count(), 0)
    assert.equal(await p.page.evaluate(() => localStorage.getItem('echo.pressure.v1')), null)
    await p.clean()
  }
})

test('Weather waits for both predictions, respects expired and missing reports, and previews a minimal offer', async (t) => {
  const { view, button, choose, fits, clean } = await rooms(t)
  await choose('Weather')
  await choose('My prediction · New hand')
  assert.ok(await button('Feel both sides').isDisabled())
  await choose('Their prediction · Both')
  await fits('Weather predictions')
  await choose('Feel both sides')
  await view.getByText(/Their second rig would have to wait/).waitFor()
  await choose('Other branch')
  await view.getByText(/I leave their share untouched/).waitFor()
  await choose('Wake later')
  await view.getByText(/Both fit once/).waitFor()
  await choose('Expired range')
  await view.getByText(/Their range expired/).waitFor()
  await choose('Missing allocation')
  await view.getByText(/The allocation is missing/).waitFor()
  await choose('Missing allocation')
  await choose('Raise supply')
  await view.getByLabel('Proposed supply increase').fill('500')
  await view.locator('.we4-exchange summary').tap()
  await view.getByLabel('Minimum spare watts').fill('50')
  await view.getByLabel('Maximum spare watts').fill('200')
  await choose('Preview my file')
  const data = JSON.parse(await view.locator('.we4-exchange code').innerText())
  assert.deepEqual(Object.keys(data).sort(), ['expires', 'range'])
  assert.deepEqual(data.range, [50, 200])
  await fits('Weather with volunteer preview')
  await clean()
})

test('Weave keeps an unresolved flight after a field goes dark on a small touch screen', async (t) => {
  const { view, button, choose, fits, clean } = await rooms(t)
  await choose('Weave')
  const counts = () => view.locator('.wv4-score b').allTextContents()
  await view.getByText('Together I see 7 more than any one of us.').waitFor()
  assert.deepEqual(await counts(), ['12', '3'])
  await fits('Shared constellation')
  await choose('Planet 2-7 · B and C')
  await view.getByText('Planet 2-7 · B + C').waitFor()
  await choose('Hear the seam')
  await view.getByText('Field A', { exact: true }).waitFor()
  await choose('Stop')
  await choose('Withdraw B')
  assert.deepEqual(await counts(), ['9', '1'])
  assert.equal(await button('Planet 2-6 · B').count(), 0)
  await choose('Planet 2-7 · C')
  await view.getByText('Planet 2-7 · C').waitFor()
  await view.getByText(/One order already in flight/).waitFor()
  await choose('Observe return')
  await view.getByText('Field B · Return observed.').waitFor()
  await fits('Two remaining fields')
  await choose('Rehearsal')
  assert.deepEqual(await counts(), ['12', '3'])
  await choose('Exchange files')
  assert.ok(await button('Hear the seam').isDisabled())
  await view.getByText(/I need fresh linked home worlds/).waitFor()
  await fits('Empty exchange')
  await clean()
})

test('Weave previews three local fields, applies a withdrawal and rejects replay', async (t) => {
  const { view, button, choose, fits, clean, page } = await rooms(t, { width: 1280, height: 860 })
  await choose('Weave')
  await choose('Exchange files')
  const expires = Date.now() + 240000
  const fields = [1, 2, 3].map((n) => ({
    field: 'dbf21625-42cd-4a17-95ad-' + String(n).padStart(12, '0'),
    sector: 11,
    planets: ['2-11', '2-' + n],
    expires,
  }))
  const load = (item) =>
    view.getByLabel('Coverage file').setInputFiles({
      name: 'field.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(item)),
    })
  const seats = () => view.locator('.wv4-seats > div').count()
  await load({ ...fields[0], expires: 0 })
  await view.getByText(/Unreadable, expired/).waitFor()
  assert.equal(await button('Accept field').count(), 0)
  for (const [i, field] of fields.entries()) {
    await load(field)
    await button('Accept field').waitFor()
    assert.deepEqual(JSON.parse(await view.locator('.wv4-files code').innerText()), field)
    assert.equal(await seats(), i)
    await choose('Accept field')
  }
  await choose('Planet 2-11 · A and B and C')
  await view.getByText('Planet 2-11 · A + B + C').waitFor()
  assert.deepEqual(await view.locator('.wv4-score b').allTextContents(), ['4', '1'])
  await load({ withdraw: fields[1].field })
  await button('Apply withdrawal').waitFor()
  assert.equal(await seats(), 3)
  await fits('Withdrawal preview')
  await page.setViewportSize(small)
  await fits('Mobile withdrawal preview')
  await button('Apply withdrawal').tap()
  await button('Planet 2-11 · A and C').waitFor()
  await load(fields[1])
  await button('Accept field').tap()
  await view.getByText(/I need a fresh, distinct field/).waitFor()
  assert.equal(await seats(), 2)
  await fits('Mobile field exchange')
  await button('Clear fields').tap()
  assert.equal(await seats(), 0)
  assert.equal(await view.locator('.wv4-files code').count(), 0)
  await clean()
})

test('First contact runs offline, lets go cleanly and cannot send an order', async (t) => {
  const { page, view, fits, clean, choose } = await rooms(t)
  const stage = view.locator('.ot')
  await stage.waitFor()
  await fits('Other')
  assert.equal(await stage.locator('.ot-signal').count(), 0)
  await page.keyboard.press('r')
  await view.locator('.ot[data-mode=memory]').waitFor()
  assert.match(await stage.locator('h1').textContent(), /^33/)
  await fits('Memory')
  await page.keyboard.press('m')
  await view.getByRole('button', { name: 'Listen', exact: true }).waitFor()
  await page.keyboard.press('m')
  await view.getByRole('button', { name: 'Mute', exact: true }).waitFor()
  await page.keyboard.press('r')
  await view.locator('.ot[data-mode=rest]').waitFor()
  await view.locator('.ot-play').tap()
  await page.keyboard.press('h')
  await view.locator('.ot[data-mode=live][data-breath=true]').waitFor()
  await page.keyboard.press('a')
  await view.locator('.ot[data-mode=rest][data-breath=false]').waitFor()
  await choose('Accounts')
  await choose('Vela & Iris')
  await view.getByText('I reach their orbit.').waitFor()
  await view.getByText('A fleet enters my orbit.').waitFor()
  assert.equal(await view.getByRole('button', { name: 'Check my memory' }).count(), 0)
  await fits('The recorded visit')
  await clean()
})
test('By ear takes six blind choices, rejects premature input and leaves no stored score', async (t) => {
  const { page, view, fits, clean } = await rooms(t)
  await view.locator('.ot').waitFor()
  await page.keyboard.press('t')
  await view.locator('.ot-blind').waitFor()
  await fits('By ear')
  const left = view.getByRole('button', { name: 'My hand' })
  await page.keyboard.press('ArrowLeft')
  assert.ok(await left.isDisabled())
  await page.keyboard.press('r')
  for (let i = 0; i < 6; i++) {
    await view.getByText('What survived the silence?').waitFor()
    await page.keyboard.press('ArrowLeft')
    await view
      .locator('.ot-question h2')
      .filter({ hasText: /That was/ })
      .waitFor()
  }
  // Exactly three of the six echoes come from each voice, in shuffled order.
  await view.getByText('3 of 6 recognized').waitFor()
  await page.keyboard.press('t')
  await view.locator('.ot[data-mode=rest]').waitFor()
  await clean()
})
