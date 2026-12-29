// Run after node docs/horizon/render.mjs. Local files only, with no access to player identities.
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
const executablePath = process.env.CHROMIUM_PATH
const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
const b = await chromium.launch({ channel, executablePath, headless: true })
const url = new URL('../the-33rd-body.html', import.meta.url).href
try {
  for (const [width, height] of [
    [820, 1000],
    [1440, 960],
    [390, 844],
    [320, 700],
  ]) {
    const p = await b.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('request', (r) => {
      if (/^http/.test(r.url())) errors.push(r.url())
    })
    await p.route('**/*', (r) => (r.request().url().startsWith('file:') ? r.continue() : r.abort()))
    p.setDefaultTimeout(5000)
    await p.goto(url)
    await p.evaluate(() => document.fonts.ready)
    console.log(width, errors, await p.locator('#bank details').count())
    assert.equal(await p.locator('#bank details').count(), 100)
    assert.equal(await p.locator('.rank').count(), 20)
    const click = (s) => p.locator(s).first().click()
    const overflow = async (name) => {
      const w = await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth])
      assert.equal(w[0], w[1], name)
    }
    await overflow('start')
    await click('#motion')
    await click('#motion')
    await click('#listen')
    await p.waitForFunction(() => document.querySelector('audio').currentTime > 0.18)
    await click('#listen')
    await click('a[href="#feel"]')
    for (let i = 0; i < 3; i++) {
      await p.locator('#cases button').nth(i).click()
      await click('#instead')
      const a = await p.locator('#count').innerText()
      await click('#grow')
      assert.notEqual(await p.locator('#count').innerText(), a)
      await overflow('trial')
    }
    await click('a[href="#twenty"]')
    await click('.rank summary')
    await click('.rank a')
    await p.locator('#q14').waitFor()
    assert.equal(new URL(p.url()).hash, '#q14')
    await click('a[href="#years"]')
    for (let i = 0; i < 5; i++) {
      await p.locator('#tabs button').nth(i).click()
      assert.equal(await p.locator('article:visible .quarter').count(), 4)
      await overflow('quarter')
    }
    await click('a[href="#archive"]')
    await p.selectOption('#topic', 'Time')
    await p.selectOption('#cut', 'yes')
    assert.equal(await p.locator('#bank details').count(), 2)
    await p.fill('#query', 'sleep')
    assert.equal(await p.locator('#bank details').count(), 1)
    await click('#reset')
    await click('#expand')
    assert.equal(await p.locator('#bank details[open]').count(), 100)
    await overflow('archive')
    assert.deepEqual(errors, [])
    await p.close()
  }
} finally {
  await b.close()
}
