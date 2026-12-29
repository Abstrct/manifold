import { chromium } from 'playwright'
import { homedir } from 'node:os'
import { readlink, stat } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { entrance, sessionAssets } from './launcher-files.mjs'
import { duringLaunch, lease, NightError, ownerNotice } from './night-state.mjs'

// Reopen the existing local installation. An arbitrary service listening on
// the same port must never supply the code that controls these guest players.
const root = join(homedir(), 'Library', 'Application Support', 'Structs Echo')
const night = join(root, 'Night')
const origin = 'http://127.0.0.1:5173'
export async function openManifold(beforeLoad, room = 'awaken', peer = false, headless = peer) {
  const profile = join(root, peer ? 'Iris' : 'Chorus')
  if (!peer) {
    const notice = ownerNotice(await lease(night))
    if (notice) return console.log(notice)
  }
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
      const notice = ownerNotice(await lease(night))
      if (notice) return console.log(notice)
      console.log(
        'Chorus is already open. Return to that window in Chrome. It keeps the build it started with, even if you refresh. Finish any work and close that window before opening an updated build.',
      )
      execFileSync('/usr/bin/open', ['-a', 'Google Chrome'])
      return
    }
  }
  const { assets, build } = await sessionAssets()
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
  const launch = () =>
    chromium.launchPersistentContext(profile, {
      channel: 'chrome',
      headless,
      viewport: headless ? { width: 1440, height: 900 } : null,
      serviceWorkers: 'block',
      // The silent watch can start when macOS has no active display link.
      // Keep the ordinary window on its native rendering path.
      args: [
        '--window-size=1510,1000',
        '--no-first-run',
        ...(headless && process.platform === 'darwin'
          ? ['--disable-gpu', '--disable-gpu-vsync', '--disable-renderer-backgrounding']
          : []),
      ],
    })
  const ctx = peer
    ? await launch()
    : await duringLaunch(night, launch).catch(async (error) => {
        if (!(error instanceof NightError)) throw error
        console.log(ownerNotice(await lease(night)) || error.message)
      })
  if (!ctx) return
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
    if (!peer && process.platform === 'darwin') {
      // Keep idle sleep from interrupting an explicitly requested watch. The display
      // can still sleep. A crashed tab or a closed launcher also ends the assertion.
      let hold
      function release() {
        hold?.kill()
        hold = undefined
      }
      page.on('framenavigated', (frame) => {
        if (frame === page.mainFrame()) release()
      })
      page.on('close', release)
      page.on('crash', release)
      ctx.on('close', release)
      await page.exposeBinding('manifoldAwake', async ({ frame }, until) => {
        if (frame !== page.mainFrame() || new URL(frame.url()).origin !== origin) return false
        if (until === 0) {
          release()
          return true
        }
        const seconds = Math.ceil((until - Date.now()) / 1000)
        if (!Number.isSafeInteger(until) || seconds <= 0 || seconds > 43200) return false
        release()
        const child = (hold = spawn(
          '/usr/bin/caffeinate',
          ['-i', '-t', String(seconds), '-w', String(process.pid)],
          { stdio: 'ignore' },
        ))
        return new Promise((resolve) => {
          child.once('spawn', () => resolve(hold === child))
          child.once('error', () => resolve(false))
        })
      })
    }
    await beforeLoad?.(page)
    await page.goto(origin + '/#' + entrance(room), {
      waitUntil: 'domcontentloaded',
    })
    await page.bringToFront()
    return { ctx, page, build }
  } catch (error) {
    await ctx.close().catch(() => {})
    throw error
  }
}
// Keep existing local tooling and the original profile path usable.
export const openEcho = (beforeLoad, room = 'reach', peer = false) => openManifold(beforeLoad, room, peer)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const room = ['dream', 'inhabit', 'become', 'metabolism'].includes(process.argv[2]) ? process.argv[2] : 'awaken'
  try {
    const opened = await openManifold(undefined, room)
    if (opened) {
      const welcome = {
        dream: 'Choose your watch in Dreaming. Keep this window open and the lid up.',
        inhabit: 'Press Space to hear all hands together. Use the arrows to follow a single hand.',
        become: 'Choose what you want. Press I to feel all your hands.',
        metabolism: 'Find the next opening. Press I to feel all your hands.',
        awaken: 'Press Space to awaken or Esc to skip. Keep this window open during play.',
      }
      console.log('Manifold · local build ' + opened.build)
      console.log(welcome[room])
      await new Promise((resolve) => opened.ctx.once('close', resolve))
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
