import { spawn } from 'node:child_process'
import { readdir, readFile, lstat } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { NightError } from './night-state.mjs'

const origin = 'http://127.0.0.1:5173'
const types = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain',
}

// Freeze the trusted local build before launch. Nothing listens on port 5173.
// An unrelated local process on that port cannot supply a page or worker.
export async function snapshot(dir) {
  const assets = new Map()
  async function load(path, prefix) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue
      if (entry.isSymbolicLink()) throw new NightError('Build Manifold locally without asset links.')
      const file = join(path, entry.name)
      const url = prefix + '/' + entry.name
      if (entry.isDirectory()) await load(file, url)
      else if (entry.isFile() && types[extname(file)])
        assets.set(url, { body: await readFile(file), contentType: types[extname(file)] })
    }
  }
  if (!(await metadata(dir))?.isDirectory()) throw new NightError('Build Manifold first with npm run build.')
  await load(dir, '')
  if (!assets.has('/index.html') || ![...assets.keys()].some((k) => k.endsWith('.js')))
    throw new NightError('Build Manifold first with npm run build.')
  return async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin) {
      // Only the static bundle supplies executable code and navigation.
      if (
        request.isNavigationRequest() ||
        ['document', 'script', 'stylesheet', 'worker'].includes(request.resourceType())
      )
        return route.abort('blockedbyclient')
      return route.continue()
    }
    let key
    try {
      key = url.pathname === '/' ? '/index.html' : decodeURI(url.pathname)
    } catch {
      return route.abort('failed')
    }
    const asset = assets.get(key)
    if (!asset || request.method() !== 'GET') return route.fulfill({ status: 404, body: '' })
    return route.fulfill(asset)
  }
}
async function metadata(path) {
  try {
    return await lstat(path)
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
  }
}

export async function requireProfile(profile) {
  if (!(await metadata(profile))?.isDirectory() || !(await metadata(join(profile, 'Default')))?.isDirectory())
    throw new NightError('This Mac has no existing Chorus installation. Open the regular launcher first.')
  if (await metadata(join(profile, 'SingletonLock')))
    throw new NightError('Chorus is already open or recovering. Finish there and close it normally first.')
}

export async function launchNight(profile, route) {
  const { chromium } = await import('playwright')
  await requireProfile(profile)
  const context = await chromium
    .launchPersistentContext(profile, {
      channel: 'chrome',
      headless: true,
      serviceWorkers: 'block',
      viewport: { width: 1440, height: 900 },
      // The runner wakes the watch and checks the saved morning before exit.
      handleSIGINT: false,
      handleSIGHUP: false,
      handleSIGTERM: false,
      args: ['--mute-audio', '--no-first-run'],
    })
    .catch(() => {
      throw new NightError(
        'Could not open the private Chrome profile. Leave any other window alone and try later.',
      )
    })
  try {
    await context.route('**/*', route)
    const pages = context.pages()
    if (pages.length > 1 || pages.some((p) => p.url() !== 'about:blank'))
      throw new NightError('Unexpected restored window. Reopen Manifold normally first.')
    const page = pages[0] || (await context.newPage())
    page.setDefaultTimeout(5000)
    await page.goto(origin + '/#dream', { waitUntil: 'domcontentloaded', timeout: 30_000 })
    return { page, close: () => context.close() }
  } catch (e) {
    await context.close().catch(() => {})
    throw e
  }
}

// Prevent idle sleep for this instance. The display may sleep. Lid closure,
// a restart or a power loss can interrupt the watch. The child belongs only
// to this runner and dies with it, including if the terminal vanishes.
export async function keepAwake(minutes, failed) {
  const deadline = Date.now() + minutes * 60_000
  const hold = spawn('/usr/bin/caffeinate', ['-i', '-w', String(process.pid), '-t', String(minutes * 60)], {
    stdio: 'ignore',
  })
  let done = false
  hold.once('exit', () => {
    if (!done && Date.now() + 1000 < deadline) failed()
  })
  await new Promise((resolve, reject) => {
    hold.once('spawn', resolve)
    hold.once('error', () => reject(new NightError('Could not hold idle sleep. No watch started.')))
  })
  return () => {
    done = true
    if (hold.exitCode === null && !hold.killed) hold.kill()
  }
}
