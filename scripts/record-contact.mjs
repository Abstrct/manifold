// Capture only the game mixer. All requests outside the static build are blocked.
// Run after npm run build. Requires Chrome and ffmpeg.
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
const dir = resolve('dist')
import { chromium } from 'playwright'
import * as base from 'node:fs/promises'
const b = await chromium.launch({ channel: 'chrome', headless: true })
const p = await b.newPage({ viewport: { width: 1440, height: 1000 } })
try {
  p.on('pageerror', (e) => console.log(e.message.slice(0, 100)))
  await p.route('**/*', (r) => r.abort())
  await p.routeWebSocket('**/*', (s) => s.close())
  const root = 'https://echo.test'

  const files = new Map()
  for (const f of await base.readdir(dir, { recursive: true })) {
    if ((await base.stat(resolve(dir, f))).isFile()) files.set('/' + f, await base.readFile(resolve(dir, f)))
  }
  await p.route(root + '/**', (r) => {
    const path = new URL(r.request().url()).pathname
    const file = path === '/' ? '/index.html' : path
    const mime = {
      html: 'text/html',
      js: 'application/javascript',
      css: 'text/css',
      woff2: 'font/woff2',
      svg: 'image/svg+xml',
      webp: 'image/webp',
      mp3: 'audio/mpeg',
      wav: 'audio/wav',
    }
    if (files.has(file))
      return r.fulfill({
        body: files.get(file),
        contentType: mime[file.split('.').pop()] || 'application/octet-stream',
      })
    return r.abort()
  })

  await p.addInitScript(() => {
    const old = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (dest, ...rest) {
      if (dest === this.context.destination && !window.rec) {
        const bus = this.context.createMediaStreamDestination()
        old.call(this, bus)
        const rec = (window.rec = new MediaRecorder(bus.stream, {
          mimeType: 'audio/webm;codecs=opus',
          audioBitsPerSecond: 192000,
        }))
        const chunks = []
        rec.ondataavailable = (e) => chunks.push(e.data)
        window.result = new Promise(
          (resolve) =>
            (rec.onstop = () => {
              const reader = new FileReader()
              reader.onload = () => resolve(reader.result.split(',')[1])
              reader.readAsDataURL(new Blob(chunks))
            }),
        )
        rec.start()
      }
      return old.call(this, dest, ...rest)
    }
  })
  await p.goto(root + '/#other')
  await p.locator('.ot-memory').click()
  await p.locator('.ot[data-mode="memory"]').waitFor()
  await p.locator('.ot[data-here=true]').waitFor()
  await p.waitForTimeout(390)
  await p.screenshot({ path: 'docs/contact.jpg', quality: 93 })
  await p.locator('.ot[data-mode="rest"]').waitFor({ timeout: 30000 })
  await p.waitForTimeout(750)
  const data = await p.evaluate(() => {
    window.rec.stop()
    return window.result
  })
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-i',
      'pipe:0',
      '-af',
      'volume=3dB,afade=t=out:st=33.13:d=0.62,apad=whole_dur=34',
      '-t',
      '34',
      '-b:a',
      '192k',
      'docs/first-contact.mp3',
    ],
    { input: Buffer.from(data, 'base64') },
  )
} finally {
  await b.close()
}
