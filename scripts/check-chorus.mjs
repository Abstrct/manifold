// Read-only live smoke check for the distributed static client. Uses a
// temporary browser and never opens the local profile or calls a game order.
import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const ids = JSON.parse(await readFile(new URL('../src/chorus.json', import.meta.url), 'utf8'))
const origin = 'http://127.0.0.1:5173'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({
    viewport: { width: 1350, height: 980 },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  let limited = 0
  const readers = []
  const profiles = new Map(),
    frames = new Map(),
    supplies = new Map(),
    homes = new Map()
  page.on('response', (r) => {
    if (r.status() === 429) limited++
    if (r.status() !== 200) return
    const part = new URL(r.url()).pathname
    if (!/^\/structs\/(player|planet|substation|struct)\/[1-9]-\d+$/.test(part)) return
    readers.push(
      r
        .json()
        .then((x) => {
          if (x.Player && ids.includes(x.Player.id)) profiles.set(x.Player.id, x)
          if (x.Substation) supplies.set(x.Substation.id, Number(x.gridAttributes.connectionCapacity))
          if (x.Planet) homes.set(x.Planet.id, x.Planet.name)
          if (
            x.Struct &&
            ids.includes(x.Struct.owner) &&
            x.structAttributes?.isBuilt &&
            !x.structAttributes?.isDestroyed
          )
            frames.set(x.Struct.id, x.Struct)
        })
        .catch(() => {}),
    )
  })
  await page.route('**/*', (r) => {
    const url = new URL(r.request().url())
    if (!['GET', 'HEAD', 'OPTIONS'].includes(r.request().method())) return r.abort()
    if (url.origin !== origin) return r.continue()
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    if (name.includes('..')) return r.abort()
    return r.fulfill({ path: dist + name })
  })
  await page.goto(origin + '/#live')
  await page.waitForFunction(
    (n) => document.querySelector('.nerve')?.textContent.includes(n + '/' + n),
    ids.length,
    {
      timeout: 100000,
    },
  )
  console.log(new Date().toISOString(), await page.locator('.ct-options').first().innerText())
  await page.keyboard.press('j')
  await page.locator('.ch-stat').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Run chorus' }).count(), 0)
  assert.equal(await page.locator('.ch-orchestra button').count(), ids.length)
  console.log(
    (await page.locator('.ch-stat').innerText()).replace(/\s+/g, ' '),
    await page.locator('.ch-legend').first().innerText(),
  )
  await Promise.all(readers)
  const cards = ids.map((id) => {
    const { Player: p, gridAttributes: g } = profiles.get(id)
    const owns = (type) =>
      [...frames.values()].some((f) => f.owner === id && Number(f.type) === type && f.locationId === p.planetId)
    const load = (Number(g.load) + Number(g.structsLoad)) / 1000
    const reserve = (Number(g.capacity) + supplies.get(p.substationId)) / 1000 - load
    return {
      world: homes.get(p.planetId),
      guild: p.guildId,
      extractor: owns(14),
      refinery: owns(15),
      load,
      reserve,
      ore: Number(g.ore),
    }
  })
  assert.equal(new Set(cards.map((x) => x.world)).size, ids.length)
  assert.equal(cards.filter((x) => Number.isFinite(x.reserve)).length, ids.length)
  console.log(
    JSON.stringify(
      {
        guilds: Object.fromEntries(
          [...new Set(cards.map((c) => c.guild))].map((g) => [g, cards.filter((c) => c.guild === g).length]),
        ),
        loadW: cards.reduce((a, c) => a + c.load, 0),
        smallestReserveW: Math.min(...cards.map((c) => c.reserve)),
        unfinished: cards.filter((c) => !c.extractor || !c.refinery),
        stocked: cards.filter((c) => c.ore),
        limited,
      },
      null,
      2,
    ),
  )
} finally {
  await browser.close()
}
