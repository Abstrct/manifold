// Run after a build. Every request is served from dist or blocked. Measures
// frame-to-frame wall time under Chrome, not GPU time or participant response.
import { chromium } from '@playwright/test'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const base = new URL('../dist/', import.meta.url)
const script = JSON.parse(readFileSync(new URL('../src/season.json', import.meta.url), 'utf8'))
const executablePath = process.env.CHROMIUM_PATH
const browser = await chromium.launch({
  executablePath,
  channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
})
try {
  const p = await browser.newPage({
    viewport: { width: 1440, height: 960 },
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
  })
  await p.routeWebSocket('**/*', (ws) => ws.close())
  await p.route('**/*', (r) => {
    const u = new URL(r.request().url())
    const path = new URL(u.pathname === '/' ? 'index.html' : '.' + u.pathname, base)
    if (u.origin !== 'https://echo.test' || !path.href.startsWith(base.href) || !existsSync(path))
      return r.abort()
    return r.fulfill({ path: fileURLToPath(path) })
  })
  await p.goto('https://echo.test/#season')
  await p.waitForSelector('.season .nerve-node')
  await p.addStyleTag({
    content: '.nerve{width:500px!important}.season .ct-split{grid-template-columns:510px 1fr}',
  })
  const run = () =>
    p.evaluate(async (events) => {
      const element = document.querySelector('.nerve')
      const input = document.querySelector('[aria-label="Season playhead"]')
      const native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      const frame = () => new Promise(requestAnimationFrame)
      const data = []
      let previous = await frame()
      for (let i = -12; i < 120; i++) {
        const index = i < 0 ? i + 12 : Math.floor(i / 10)
        if (i < 0 || i % 10 === 0) {
          native.call(input, String(events[index].second))
          input.dispatchEvent(new Event('input', { bubbles: true }))
        }
        const t = await frame()
        if (i >= 0) data.push(t - previous)
        previous = t
      }
      const ordered = [...data].sort((a, b) => a - b)
      return {
        nodes: element.querySelectorAll('button').length,
        pixels: element.clientWidth,
        samples: data.length,
        median: ordered[59],
        p95: ordered[113],
        max: ordered.at(-1),
        over34: data.filter((t) => t > 34).length,
      }
    }, script)
  console.log('Chrome', browser.version())
  console.log('Default', await run())
  await p.getByRole('button', { name: 'Auto-rest on' }).click()
  console.log('Manual', await run())
  await p.getByRole('button', { name: 'Manual care' }).click()
  await p.getByRole('button', { name: 'Cut last branch' }).click()
  console.log('Disconnected', await run())
  await p.getByRole('button', { name: 'Last branch cut' }).click()
  await p.getByRole('button', { name: 'With sound' }).click()
  await p.evaluate(() => document.querySelector('.app').classList.add('quiet-motion'))
  console.log('Reduced motion, muted', await run())
} finally {
  await browser.close()
}
