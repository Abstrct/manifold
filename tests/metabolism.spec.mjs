import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const origin = 'https://metabolism.test'
const dist = new URL('../dist/', import.meta.url)
const button = (p, name) => p.getByRole('button', { name, exact: true })
test('a read-only Mira separates her present from an interrupted fourteen-turn future', async (t) => {
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  const ctx = await browser.newContext({
    viewport: { width: 1380, height: 830 },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  t.after(async () => {
    await ctx.close()
    await browser.close()
  })
  const errors = []
  const p = await ctx.newPage()
  p.setDefaultTimeout(16000)
  p.on('pageerror', (e) => errors.push(e.message))
  let height = 21130
  const planetId = '2-136728',
    mira = '1-16084'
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
    if (url.hostname === 'public.testnet.structs.network') {
      const id = path.split('/').at(-1)
      const world = id === mira ? planetId : '2-' + id.slice(2)
      const send = (json) => route.fulfill({ json })
      if (path.startsWith('/structs/player/'))
        return send({
          Player: { id, name: id, planetId: world, fleetId: '', guildId: '0-1' },
          gridAttributes: {
            capacity: 7000000,
            load: 55000,
            structsLoad: 0,
            lastAction: 12000,
            ore: id === mira ? 1 : 0,
          },
        })
      if (path.startsWith('/structs/planet/'))
        return send({
          Planet: {
            id,
            name: id,
            locationListStart: '',
            land: id === planetId ? ['5-51', '5-52'] : [],
            space: [],
            air: [],
            water: [],
          },
          gridAttributes: { ore: '5' },
          planetAttributes: { planetaryShield: 0 },
        })
      if (path === '/structs/struct_type')
        return send({
          StructType: [14, 15]
            .map((type) => ({ id: type, maxHealth: 6 }))
            .concat([
              { id: '20', maxHealth: 8, passiveDraw: '500000', buildDraw: '500000', generatingRate: '2' },
              { id: '22', maxHealth: 10, passiveDraw: '100000000', buildDraw: '100000000', generatingRate: '10' },
            ]),
        })
      if (path.startsWith('/structs/struct/'))
        return send({
          Struct: {
            id,
            type: id === '5-51' ? 14 : 15,
            locationId: planetId,
            operatingAmbit: 'land',
            slot: id === '5-51' ? 0 : 1,
          },
          structAttributes: { health: 6, isBuilt: true, isOnline: false },
        })
      if (path.startsWith('/structs/production/player/'))
        return send({
          window: {
            height,
            deadline: (Math.floor(Date.now() / 86400000) + 1) * 86400,
            rules: { windowSeconds: 86400 },
          },
          mine: {
            structId: id === mira ? '5-51' : '',
            progress: 0,
            required: 3,
            solvedToday: false,
            online: false,
          },
          refine: {
            structId: id === mira ? '5-52' : '',
            progress: id === mira ? 1 : 0,
            required: 6,
            solvedToday: id === mira,
            online: false,
          },
        })
      if (path.endsWith('/latest'))
        return send({
          block: { header: { height: ++height, time: new Date().toISOString(), chain_id: 'offline' } },
        })
    }
    return route.abort()
  })
  await p.goto(origin + '/#metabolism')
  const room = p.locator('.mt-room')
  await room.getByText('5 days.', { exact: true }).waitFor()
  assert.equal(await p.getByLabel('Feel a world').inputValue(), mira)
  assert.equal(await room.locator('.mt-rig b').first().innerText(), '1/6')
  assert.equal(await room.locator('.mt-shape span').count(), 14)
  assert.equal(await button(p, 'Refine ore').count(), 0)
  const viewport = async () => assert.ok(await room.evaluate((el) => el.clientWidth >= el.scrollWidth))
  await viewport()
  await button(p, 'Feel one gram').click()
  const fire = room.locator('.fr-room')
  await fire.getByText(/8,445 W spare/i).waitFor()
  assert.equal(await button(p, 'Plan Field Generator').count(), 0)
  await p.setViewportSize({ width: 320, height: 599 })
  await viewport()
  await p.getByLabel('Imagine a generator').selectOption('22')
  assert.match(await fire.innerText(), /83,055 W short/)
  await p.getByRole('button', { name: /Just enough/ }).click()
  assert.equal(await p.getByLabel('Imagined Alpha').inputValue(), '931')
  await button(p, 'Hear the change').click()
  await fire.locator('text=Stop listening').waitFor()
  await room.locator('.fr-room[data-stage="1"]').waitFor({ timeout: 5200 })
  await button(p, 'Stop listening').click()
  await button(p, 'Hear the change').waitFor()
  await button(p, 'Hear the change').click()
  await room.locator('.fr-room[data-stage="0"]').waitFor()
  await p.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await button(p, 'Hear the change').waitFor()
  await button(p, 'Back to furnace').click()
  assert.equal(await p.getByLabel('Feel a world').inputValue(), mira)
  await p.setViewportSize({ width: 1380, height: 830 })
  await p.keyboard.press('ArrowRight')
  await p.keyboard.press('ArrowRight')
  await button(p, 'Miss turn 2').click()
  await room.getByText('7 days.', { exact: true }).waitFor()
  await room.getByText(/2 days later/).waitFor()
  assert.equal(await button(p, 'Awaken').count(), 0)
  await button(p, 'Restore turn').click()
  await room.getByText('5 days.', { exact: true }).waitFor()
  await p.getByLabel('Projected turn').press('End')
  await button(p, 'Miss turn 14').waitFor()
  await p.setViewportSize({ width: 328, height: 706 })
  await viewport()
  const slider = p.getByLabel('Projected turn')
  await slider.scrollIntoViewIfNeeded()
  const bounds = await slider.boundingBox()
  for (const i of [0, 5, 13]) {
    await p.mouse.click(bounds.x + (bounds.width * (i + 0.5)) / 14, bounds.y + bounds.height / 2)
    await button(p, 'Miss turn ' + (i + 1)).waitFor()
  }
  await button(p, 'Return to now').click()
  assert.equal(await room.locator('.mt-rig b').first().innerText(), '1/6')
  await room.locator('summary').click()
  assert.equal(await room.locator('.mt-recent li').count(), 14)
  assert.match(await room.locator('.mt-recent p').first().innerText(), /1 refining step/)
  await button(p, 'Hear 14 turns').click()
  await button(p, 'Pause').click()
  await p.keyboard.press('n')
  await room.locator('[data-phase="present"]').waitFor()
  await p.getByLabel('Feel a world').selectOption('1-16058')
  await room.getByText('I need a refinery.', { exact: true }).waitFor()
  await viewport()
  assert.deepEqual(errors, [])
})
