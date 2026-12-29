// Isolated 33-hand observer on a synthetic origin. Every path terminates here.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const origin = 'https://vast.test'
const dist = new URL('../dist/', import.meta.url)
export async function room(t) {
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  const ctx = await browser.newContext({
    viewport: { width: 348, height: 743 },
    hasTouch: true,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  t.after(async () => {
    await ctx.close()
    await browser.close()
  })
  const p = await ctx.newPage()
  p.setDefaultTimeout(15000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  let height = 5400
  await ctx.routeWebSocket('**/*', (s) => s.close())
  await ctx.route('**/*', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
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
        return route.fulfill({
          json: { block: { header: { height: ++height, time: new Date().toISOString() } } },
        })
    }
    return route.abort()
  })
  await p.addInitScript(() => {
    localStorage.setItem('echo.sound', JSON.stringify({ haptics: true, captions: false }))
    window.played = 0
    window.taps = []
    window.redraws = 0
    const clear = CanvasRenderingContext2D.prototype.clearRect
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.parentElement?.classList.contains('vs-reef')) window.redraws++
      return clear.apply(this, args)
    }
    Object.defineProperty(navigator, 'vibrate', {
      value: (pattern) => {
        if (Array.isArray(pattern)) window.taps.push(pattern)
        return true
      },
    })
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (!this.loop) window.played++
      return start.apply(this, args)
    }
  })
  await p.goto(origin + '/#vast')
  await p.getByRole('heading', { name: 'I sense 33 hands.' }).waitFor()
  return { p, errors }
}
