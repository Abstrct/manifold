import { chromium } from 'playwright'
import { homedir } from 'node:os'
import { readdir, readFile, readlink, stat } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

// Reopen the existing local installation. An arbitrary service listening on
// the same port must never supply the code that controls these guest players.
const root = join(homedir(), 'Library', 'Application Support', 'Structs Echo')
const origin = 'http://127.0.0.1:5173'
const dir = fileURLToPath(new URL('../dist/', import.meta.url))
export async function openManifold(beforeLoad, room = 'awaken', peer = false) {
  const profile = join(root, peer ? 'Iris' : 'Chorus')
  const exists = await stat(join(profile, 'Default')).catch(() => null)
  if (!exists?.isDirectory())
    throw Error(
      peer
        ? 'This Mac has no Iris profile.'
        : 'This Mac has no Chorus profile. Use the live observation link in README.md.',
    )
  const lock = await readlink(join(profile, 'SingletonLock')).catch(() => '')
  const pid = Number(lock.split('-').at(-1))
  if (Number.isSafeInteger(pid) && pid > 1) {
    let running = false
    try {
      process.kill(pid, 0)
      running = true
    } catch {}
    if (running) {
      if (peer) throw Error('Iris is already awake.')
      console.log('Chorus is already open. Choose the existing Manifold window in Chrome.')
      execFileSync('/usr/bin/open', ['-a', 'Google Chrome'])
      return
    }
  }
  const assets = new Map()
  const mime = {
    html: 'text/html',
    js: 'application/javascript',
    css: 'text/css',
    woff2: 'font/woff2',
    svg: 'image/svg+xml',
    webp: 'image/webp',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    png: 'image/png',
    json: 'application/json',
  }
  for (const name of await readdir(dir, { recursive: true })) {
    const file = join(dir, name)
    if ((await stat(file)).isFile()) assets.set('/' + name, await readFile(file))
  }
  if (!assets.has('/index.html')) throw Error('Build Manifold first with npm run build.')
  const ctx = await chromium.launchPersistentContext(profile, {
    channel: 'chrome',
    headless: peer,
    viewport: null,
    serviceWorkers: 'block',
    args: ['--window-size=1510,1000', '--no-first-run'],
  })
  try {
    await ctx.route(origin + '/**', (route) => {
      const path = new URL(route.request().url()).pathname
      const file = path === '/' ? '/index.html' : decodeURI(path)
      const data = assets.get(file)
      if (!data) return route.fulfill({ status: 404, body: '' })
      const contentType = mime[file.split('.').pop()] || 'application/octet-stream'
      const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || '')
      if (range && contentType === 'audio/mpeg') {
        const first = Number(range[1])
        const last = Math.min(range[2] ? Number(range[2]) : data.length - 1, data.length - 1)
        if (first > last)
          return route.fulfill({ status: 416, headers: { 'Content-Range': 'bytes */' + data.length } })
        return route.fulfill({
          status: 206,
          body: data.subarray(first, last + 1),
          contentType,
          headers: {
            'Accept-Ranges': 'bytes',
            'Content-Range': 'bytes ' + first + '-' + last + '/' + data.length,
          },
        })
      }
      return route.fulfill({ body: data, contentType })
    })
    const page = ctx.pages()[0] || (await ctx.newPage())
    await beforeLoad?.(page)
    await page.goto(
      origin +
        (room === 'other'
          ? '/#other'
          : room === 'awaken'
            ? '/#awaken'
            : room === 'hunger'
              ? '/#hunger'
              : room === 'birth'
                ? '/#birth'
                : '/#reach'),
      {
        waitUntil: 'domcontentloaded',
      },
    )
    await page.bringToFront()
    return { ctx, page }
  } catch (error) {
    await ctx.close().catch(() => {})
    throw error
  }
}
// Keep existing local tooling and the original profile path usable.
export const openEcho = (beforeLoad, room = 'reach', peer = false) => openManifold(beforeLoad, room, peer)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opened = await openManifold()
  if (opened) {
    console.log('Manifold is open. Press Space to awaken and Esc to skip. Keep this window open during play.')
    await new Promise((resolve) => opened.ctx.once('close', resolve))
  }
}
