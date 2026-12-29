import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const origin = 'https://observer.test'
const site = origin + '/manifold/'
const dist = new URL('../dist/', import.meta.url)
async function visit(t, start) {
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 320, height: 700 },
    hasTouch: true,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.context().routeWebSocket('**/*', (s) => s.close())
  await page.route('**/*', (r) => {
    const req = r.request(),
      url = new URL(req.url())
    if (req.method() !== 'GET') errors.push(req.method() + ' ' + url.pathname)
    if (url.origin !== origin || req.method() !== 'GET') return r.abort()
    const file = new URL(url.pathname.split('/manifold/')[1] || 'index.html', dist)
    if (url.href.startsWith(site) && file.href.startsWith(dist.href) && existsSync(file))
      return r.fulfill({ path: fileURLToPath(file) })
    errors.push('Missing ' + url.pathname)
    return r.abort()
  })
  page.setDefaultTimeout(16000)
  await page.goto(site + '#' + start)
  const room = page.locator('dialog.second-dialog')
  const choose = (name) => room.getByRole('button', { name, exact: typeof name === 'string' }).tap()
  async function fits() {
    assert.equal(await room.evaluate((e) => e.scrollWidth <= e.clientWidth), true)
    assert.deepEqual(errors, [])
    assert.equal(await page.evaluate(() => localStorage.getItem('echo.active')), null)
  }
  return { page, room, choose, fits }
}
test('A phone observer finds every legacy room from Other without an identity', async (t) => {
  const { page, room, choose, fits } = await visit(t, 'other')
  await choose('All senses')
  assert.equal(await room.locator('.y2-bands button').count(), 20)
  await page.keyboard.press('Escape')
  await room.locator('.y2-atlas').waitFor({ state: 'detached' })
  await room.locator('.ot-cross').tap()
  await room.locator('.cr-begin').waitFor()
  await fits()
  await choose('Lineage')
  await room.locator('.ln').waitFor()
  for (const key of ['r', '2', '2', '1']) await page.keyboard.press(key)
  await room.getByText('Ilex taught me to doubt.', { exact: false }).first().waitFor()
  await fits()
  await choose('Last ore')
  await choose('Leave one underground')
  await choose('Day 3 · Held')
  await fits()
  await choose('Eclipse')
  for (let i = 0; i < 10; i++) await choose(/Next opening/)
  await room.getByText('Hear the eclipse').waitFor()
  await fits()
  await choose('Chair')
  assert.equal(await room.getByText('Apply to automatic patrols').count(), 0)
  await room.locator('.ch-gold').tap()
  await room.locator('.cr-begin').waitFor()
  await fits()
})
test('Hold, fold, pause, carry a guest, remember three acts and forget them independently', async (t) => {
  const { page, room, choose, fits } = await visit(t, 'drift')
  // Accelerate the animation clock only. The browser still supplies every
  // pointer event, key release, focus, pause, viewport and storage change.
  await page.evaluate(() => {
    const tick = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (cb) => tick((time) => cb(time * 6))
  })
  const phase = (v) => room.locator('.cr[data-phase=' + v + ']').waitFor()
  await room.locator('.cr-begin:focus').waitFor()
  await page.keyboard.press('Space')
  await phase('intro')
  await page.keyboard.press('m')
  await choose('All senses')
  await room.locator('.cr[data-paused=true]').waitFor()
  await choose('Close map')
  await page.keyboard.press('p')
  await room.locator('.cr[data-gate=spark]').waitFor()
  await page.mouse.move(165, 330)
  await page.mouse.down()
  await room.locator('.cr[data-held=true]').waitFor()
  await room.locator('.cr[data-gate=storm]').waitFor()
  await page.mouse.up()
  await room.locator('.cr[data-held=false]').waitFor()
  // Respond to each signal using the same one-bit input a player has.
  await page.evaluate(() => {
    const root = document.querySelector('.cr')
    const next = () => {
      const { phase, gate, held } = root.dataset
      if (phase === 'over') return
      const open = phase === 'choice' || gate === 'spark'
      if ((held === 'true') !== open)
        document
          .querySelector('.cr-hand')
          ?.dispatchEvent(
            new KeyboardEvent(open ? 'keydown' : 'keyup', {
              key: ' ',
              code: 'Space',
              bubbles: true,
              cancelable: true,
            }),
          )
      requestAnimationFrame(next)
    }
    next()
  })
  await room.locator('.cr[data-fate=together]').waitFor({ timeout: 60000 })
  const saved = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem('echo.' + k)), key)
  assert.equal((await saved('crossing.v1')).hands, 17)
  await choose(/Take my seat/)
  const offer = room.locator('.ch-list button')
  for (const i of [0, 4, 9]) await offer.nth(i).tap()
  await choose(/Hear the objections/)
  await room.locator('.ch-act').nth(1).tap()
  await choose('Keep this memory')
  const story = await saved('chair.story')
  assert.equal(story.acts.length, 3)
  assert.equal(story.reject, 1)
  await choose('Feel storms 0.7 s sooner')
  await choose('Forget hearing')
  assert.equal(await saved('chair.story'), null)
  assert.equal(await saved('chair.tide'), true)
  assert.equal((await saved('crossing.v1')).hands, 17)
  await fits()
})
