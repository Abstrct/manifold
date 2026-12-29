// Two views of an invented mind, sharing only an isolated temporary origin.
// No game endpoints, accounts or order transport are included.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'

test('a live vow stays with its own world across tabs, release and reload', async (t) => {
  const entry = 'src/last-ore-view.tsx'
  const result = await build({
    configFile: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'invented-mind',
        enforce: 'pre',
        load(id) {
          if (id.endsWith('/src/hearing.ts')) return 'export const sound={play:(cue)=>window.heard.push(cue)}'
          if (id.endsWith('/' + entry))
            return (
              readFileSync(id, 'utf8') +
              `
          import { createRoot } from 'react-dom/client'
          import { MindContext } from './model'
          import { CHAIN } from './orders/protocol'
          import './style.css'
          import './second.css'
          window.heard = []
          const root = createRoot(document.getElementById('app'))
          window.fixture = (status = 'live', preview = false) => {
            const bodies = ['Rain', 'Frost'].map((name,i) => ({
              id:'1-'+(i+1), planetId:'2-'+(i+1), name:'Hand '+(i+1), planetName:name,
              observedAt:Date.now(),height:70,planetOre:i+1,ore:4,
            }))
            const m = {
              state: {
                time:new Date().toISOString(), chainId:CHAIN, height:70, player:bodies[0],
                bodies:{'1-1':bodies[0],'1-2':bodies[1]}, bodyStatus:{'1-1':status,'1-2':status},
              },
              own:true,preview,bodies,hearing:{active:true},
              identities:bodies.map(p=>({playerId:p.id})),
            }
            root.render(<MindContext.Provider value={m}><div className="y2"><LastOre quiet/></div></MindContext.Provider>)
          }
          window.fixture()
        `
            )
        },
      },
    ],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: { lib: { entry, formats: ['es'] }, write: false, copyPublicDir: false },
  })
  const files = [result].flat().flatMap((r) => r.output)
  const script = files.find((v) => v.isEntry)
  const style = files.find((v) => v.fileName.endsWith('.css'))
  const executablePath = process.env.CHROMIUM_PATH
  const channel = !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined
  const browser = await chromium.launch({ executablePath, channel })
  t.after(() => browser.close())
  const context = await browser.newContext({
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    viewport: { width: 320, height: 710 },
  })
  const origin = 'https://last-ore.test'
  const errors = []
  await context.routeWebSocket('**/*', (socket) => socket.close())
  await context.route('**/*', (route) => {
    const request = route.request(),
      url = new URL(request.url())
    if (url.origin === origin && request.method() === 'GET') {
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html',
          body: `<!doctype html><link rel="stylesheet" href="/${style.fileName}"><div id="app"></div><script type="module" src="/${script.fileName}"></script>`,
        })
      const file = files.find((f) => '/' + f.fileName === url.pathname)
      if (file)
        return route.fulfill({
          contentType: file.isEntry ? 'application/javascript' : 'text/css',
          body: file.code ?? file.source,
        })
    }
    errors.push(request.url())
    return route.abort()
  })
  const keeper = (page) => page.getByRole('button', { name: 'Leave one underground' })
  const release = (page) => page.getByRole('button', { name: 'Release my vow' })
  const pick = (page, index) => page.getByLabel('Choose a world').selectOption({ index })
  async function tab() {
    const page = await context.newPage()
    page.setDefaultTimeout(7500)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(origin)
    await keeper(page).waitFor()
    return page
  }
  const a = await tab(),
    b = await tab()
  await keeper(a).click()
  await release(b).waitFor()
  await pick(b, 2)
  await keeper(b).click()
  await release(b).waitFor()
  await a.bringToFront()
  await a.getByRole('button', { name: 'Day 2 · Held' }).click()
  await a.waitForFunction(() => window.heard.includes('steady'))
  await a.getByRole('button', { name: 'Try stored ore' }).click()
  await a.getByRole('button', { name: 'Day 6 · Alpha' }).click()
  await a.getByText(/vein is still intact/).waitFor()
  assert.equal(await a.evaluate(() => document.documentElement.scrollWidth), 320)
  assert.equal(
    await a.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('echo.last-ore.')).length),
    2,
  )
  await release(a).click()
  await keeper(a).waitFor()
  await a.reload()
  await release(a).waitFor()
  await a.locator('.lo-place').filter({ hasText: 'Frost' }).waitFor()
  await a.evaluate(() => window.fixture('stale'))
  await a.getByText(/I need a fresh reading/).waitFor()
  assert.equal(await release(a).isDisabled(), true)
  await release(b).click()
  await keeper(a).waitFor()
  assert.equal(
    await a.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('echo.last-ore.')).length),
    0,
  )
  assert.deepEqual(errors, [])
})
