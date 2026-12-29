// One visible Chrome window and its own anonymous, read-only native mirror.
// Nothing here selects a duration, activates sound or starts or stops a Dream.
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { checkpoint } from './night-companion.mjs'
import { projectField } from './night-state.mjs'

const dreamURL = 'http://127.0.0.1:5173/#dream'
const durations = [1, 15, 30, 60, 240, 360, 480, 600, 720]
const stamp = (n) => Number.isSafeInteger(n) && n > 0 && n < 5_000_000_000_000

// Treat the page as untrusted even after in-page filtering. No free text,
// process IDs, watches' stop tickets, credentials or arbitrary fields.
export function windowReading(record, opened, now, prior) {
  if (!record || record.invalid) return null
  const { mode, started, last, until, ended, interrupted } = record
  const field = projectField(record)
  if (
    !field ||
    !['listen', 'work'].includes(mode) ||
    typeof interrupted !== 'boolean' ||
    ![started, last, until].every(stamp) ||
    started < opened ||
    started > last ||
    last > now + 1000 ||
    last > until ||
    !durations.includes((until - started) / 60000) ||
    (ended !== undefined && (!stamp(ended) || ended < last || ended > until || ended > now + 1000))
  )
    return null
  if (prior?.started === started) {
    if (
      prior.mode !== mode ||
      prior.until !== until ||
      prior.last > last ||
      prior.field.length !== field.length ||
      (prior.ended !== undefined && prior.ended !== ended) ||
      field.some((hand, i) => ['mine', 'refine', 'gaps', 'visits'].some((k) => prior.field[i][k] > hand[k]))
    )
      return null
  } else if (ended !== undefined || (prior && started < prior.started)) return null
  const state = interrupted
    ? 'interrupted'
    : ended === undefined
      ? 'dreaming'
      : ended === until
        ? 'dawn'
        : 'stopped'
  return { version: 1, mode, state, started, last, until, ended, field }
}

export function attachWindow(page, pipe, { now = Date.now, interval = 2500 } = {}) {
  const opened = now()
  let prior, lastLine, timer
  let generation = 0
  let closed = false
  let busy = false
  function stop() {
    if (closed) return
    closed = true
    clearInterval(timer)
    page.off('close', stop)
    page.off('crash', stop)
    page.off('framenavigated', navigate)
    if (!pipe.destroyed) pipe.end()
  }
  function send(reading) {
    if (closed) return
    // A suspended reader must not build up a night's worth of stale events.
    if (pipe.destroyed || pipe.writableEnded) return stop()
    if (pipe.writableNeedDrain) return
    const line = JSON.stringify(reading) + '\n'
    if (line === lastLine) return
    if (Buffer.byteLength(line) > 32768) return stop()
    lastLine = line
    pipe.write(line)
  }
  function clear() {
    prior = undefined
    send({ signal: 'clear' })
  }
  function navigate(frame) {
    if (frame !== page.mainFrame()) return
    generation++
    clear()
  }
  async function sample() {
    if (closed || busy) return
    if (page.url() !== dreamURL) return clear()
    const token = generation
    busy = true
    try {
      const record = await page.evaluate(checkpoint, {
        windowWatch: true,
        field: true,
        since: opened,
        current: prior?.started,
      })
      if (closed || generation !== token || page.url() !== dreamURL) return
      const reading = windowReading(record, opened, now(), prior)
      if (!reading) return clear()
      prior = reading
      send(reading)
    } catch {
      if (generation === token && prior) send({ signal: 'missing' })
    } finally {
      busy = false
    }
  }
  pipe.on('error', stop)
  pipe.once('close', stop)
  page.once('close', stop)
  page.once('crash', stop)
  page.on('framenavigated', navigate)
  if (interval) timer = setInterval(sample, interval)
  return { stop, sample }
}

async function openPair() {
  const { openManifold } = await import('./open-echo.mjs')
  const tmp = await mkdtemp(join(tmpdir(), 'manifold-window-'))
  const binary = join(tmp, 'Field')
  const source = fileURLToPath(new URL('../native/Field.swift', import.meta.url))
  let mirror
  try {
    console.log('Preparing the local field. No watch has started.')
    await promisify(execFile)('/usr/bin/swiftc', [
      '-O',
      '-module-cache-path',
      join(tmp, 'cache'),
      source,
      '-o',
      binary,
    ])
    const opened = await openManifold(async (page) => {
      const viewer = spawn(binary, ['--window'], { stdio: ['pipe', 'ignore', 'ignore'] })
      await once(viewer, 'spawn')
      mirror = attachWindow(page, viewer.stdin)
      viewer.once('exit', mirror.stop)
      viewer.once('error', mirror.stop)
    }, 'dream')
    if (!opened) return
    console.log('In Chrome choose Listen only or Work & dream. Choose Sound there. Leave the lid up.')
    console.log('In the field press T to mark a reading. Return with D to see changes and A to hear them.')
    console.log('B speaks the full tally. Q closes just the field.')
    console.log('To end a Dream, return to Chrome and choose Wake now.')
    if (!opened.page.isClosed()) await once(opened.page, 'close')
  } finally {
    mirror?.stop()
    await rm(tmp, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  openPair().catch(() => {
    console.error(
      'I could not open the pair. Check Chrome, the Swift toolchain and your local build. Dream with Manifold.command opens the browser alone.',
    )
    process.exitCode = 1
  })
}
