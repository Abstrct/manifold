import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { build } from 'vite'
import { chromium } from '@playwright/test'

test('A full orbit can sound when a place opens. The listener has no way to send a fleet.', async (t) => {
  const entry = 'src/orbit-listen.tsx'
  const fixture = `
 import {createRoot} from 'react-dom/client'
 const world={id:'2-6',owner:'1-8',orbit:{count:1,capacity:1,front:'9-4'}}
 window.voices=[]
 window.scans=0
 window.reads=[]
 window.h={active:true,scanning:false,relayGate:{}}
 window.observe=()=>new Promise(done=>{window.reads.push(done)})
 createRoot(document.getElementById('view')).render(<ListenForRoom world={world} scan={()=>window.scans++}/>)
 `
  const pkg = await build({
    configFile: false,
    logLevel: 'error',
    build: { lib: { entry, formats: ['es'] }, write: false, copyPublicDir: false },
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [
      {
        name: 'wait-in-orbit',
        enforce: 'pre',
        load(id) {
          if (id.endsWith('/' + entry)) return readFileSync(id, 'utf8') + fixture
          if (id.endsWith('/src/network.ts'))
            return 'export const readVisitorSpace=(world,host)=>world==="2-6"&&host==="1-8"?window.observe():undefined'
          if (id.endsWith('/src/hearing.ts')) return 'export const sound={play:kind=>window.voices.push(kind)}'
          if (id.endsWith('/src/model.tsx'))
            return 'export const Row=({title,action})=><button onClick={action}>{title}</button>; export const useMind=()=>({hearing:window.h,notify:s=>window.latest=s})'
        },
      },
    ],
  })
  const script = [pkg].flat()[0].output.find((f) => f.isEntry).code
  const executablePath = process.env.CHROMIUM_PATH
  const browser = await chromium.launch({
    executablePath,
    channel: !executablePath && !existsSync(chromium.executablePath()) ? 'chrome' : undefined,
  })
  t.after(() => browser.close())
  const p = await browser.newPage({ viewport: { width: 320, height: 668 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(7000)
  await p.route('**/*', (r) => {
    if (r.request().url() === 'https://orbit.test/')
      return r.fulfill({
        contentType: 'text/html',
        body: '<div id="view"></div><script type="module" src="/view.js"></script>',
      })
    if (r.request().url() === 'https://orbit.test/view.js')
      return r.fulfill({ contentType: 'text/javascript', body: script })
    errors.push('unexpected request')
    return r.abort()
  })
  await p.goto('https://orbit.test')
  const button = p.getByRole('button', { name: /Listen for room/ })
  await button.waitFor()
  const begin = async () => {
    await button.click()
    await p.waitForFunction(() => window.reads.length === 1)
  }
  const answer = async (data) => p.evaluate((result) => window.reads.shift()(result), data)
  const empty = { count: 0, capacity: 1, front: '' }
  const verify = async (scans, voices) => {
    await button.waitFor()
    assert.deepEqual(await p.evaluate(() => [window.scans, window.voices]), [scans, voices])
  }
  await verify(0, [])
  await begin()
  await p.getByRole('button', { name: 'Stop listening' }).click()
  await answer(empty)
  await verify(0, [])
  await begin()
  await p.evaluate(() => window.dispatchEvent(new Event('manifold-rest')))
  await answer(empty)
  await verify(0, [])
  await begin()
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await answer(empty)
  await verify(0, [])
  await p.evaluate(() => {
    delete document.hidden
  })
  await begin()
  await answer()
  await p.getByText('I lost the orbit. Scan again.').waitFor()
  await verify(0, [])
  await begin()
  await answer({ count: 1, capacity: 1, front: '9-11' })
  await verify(1, [])
  await begin()
  await answer(empty)
  await verify(2, ['recovery'])
  await p.evaluate(() => (window.h.active = false))
  await begin()
  await answer(empty)
  await verify(3, ['recovery'])
  await begin()
  await p.evaluate(() => {
    const time = Date.now() + 121000
    Date.now = () => time
  })
  await answer(empty)
  await p.getByText(/two minutes are over/).waitFor()
  await verify(3, ['recovery'])
  assert.deepEqual(errors, [])
})
