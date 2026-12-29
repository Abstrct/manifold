import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { acquire, lease, NightError, readReport, signalNight, ticketPattern } from './night-state.mjs'
import { keepAwake, launchNight, requireProfile, snapshot } from './night-browser.mjs'

const names = 'node scripts/night-companion.mjs'
const choices = [1, 4, 6, 8, 10, 12]
const help = [
  'Keep Dreaming uses this Mac’s private Chorus profile for one silent watch.',
  names + ' [--hours 1|4|6|8|10|12] [--field]    Default 8 hours',
  names + ' --status',
  names + ' --stop <watch-id>',
  names + ' --clear-stale <watch-id>',
  'Keep the lid up. Press Control+C to wake early. No restart on interruption.',
].join('\n')

export function parse(args) {
  if (!args.length) return { mode: 'watch', minutes: 480 }
  if (args.includes('--field')) {
    const rest = args.filter((v) => v !== '--field')
    if (rest.length !== args.length - 1) throw new NightError(help)
    const plan = parse(rest)
    if (plan.mode !== 'watch') throw new NightError(help)
    return { ...plan, field: true }
  }
  const [flag, value] = args
  if (args.length === 1 && ['--status', '--help'].includes(flag)) return { mode: flag.slice(2) }
  if (args.length === 2 && flag === '--hours' && choices.map(String).includes(value))
    return { mode: 'watch', minutes: Number(value) * 60 }
  if (args.length === 2 && ['--stop', '--clear-stale'].includes(flag) && ticketPattern.test(value))
    return { mode: flag.slice(2), ticket: value }
  throw new NightError(help)
}

// Executed in the local static page. Only inspect Manifold's private Dream
// checkpoint keys. Never return a roster, text, identities or individual records.
export function checkpoint(arg) {
  if (location.origin !== 'http://127.0.0.1:5173') return { invalid: true }
  const since = typeof arg === 'number' ? arg : arg?.since
  const valid = (n) => Number.isSafeInteger(n) && n >= 0
  let result = null
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!/^echo\.dream\.v1\.1-[1-9]\d{0,19}$/.test(key)) continue
    const log = JSON.parse(localStorage.getItem(key))
    if (!valid(log?.started) || log.public !== false) return { invalid: true }
    if (!since) {
      if (!valid(log.ended)) return { unfinished: true }
      continue
    }
    if (log.started < since) continue
    if (
      result ||
      !log.working ||
      !valid(log.last) ||
      !valid(log.until) ||
      log.last < log.started ||
      log.last > log.until ||
      (log.ended !== undefined && (!valid(log.ended) || log.ended < log.last || log.ended > log.until)) ||
      !Array.isArray(log.hands) ||
      !log.hands.length ||
      log.hands.length > 128 ||
      !Array.isArray(log.moments) ||
      !valid(log.discarded) ||
      typeof log.interrupted !== 'boolean' ||
      !valid(log.suspensions)
    )
      return { invalid: true }
    result = {
      started: log.started,
      until: log.until,
      last: log.last,
      ended: log.ended,
      interrupted: log.interrupted || log.suspensions > 0,
      hands: log.hands.length,
      live: 0,
      mine: 0,
      refine: 0,
      builds: 0,
      gaps: 0,
      unknown: 0,
      discarded: log.discarded,
    }
    if (arg?.field) result.field = []
    for (const hand of log.hands) {
      if (typeof hand?.live !== 'boolean') return { invalid: true }
      result.live += Number(hand.live)
      for (const k of ['mine', 'refine', 'builds', 'gaps']) {
        if (!valid(hand.totals?.[k])) return { invalid: true }
        result[k] += hand.totals[k]
      }
      const unanswered = hand.evidence?.unanswered ?? 0
      if (!valid(unanswered)) return { invalid: true }
      result.unknown += unanswered
      if (result.field) {
        const state =
          ['mine', 'refine', 'build', 'rest', 'ready', 'blocked', 'lost', 'visitor', 'credit'].includes(
            hand.state,
          ) && hand.live
            ? hand.state
            : 'lost'
        const watts =
          state !== 'lost' &&
          hand.evidence?.powerKnown === true &&
          Number.isFinite(hand.capacity) &&
          Number.isFinite(hand.load)
            ? Math.floor(hand.capacity - hand.load)
            : null
        result.field.push({
          state,
          watts,
          mine: hand.totals.mine,
          refine: hand.totals.refine,
          gaps: hand.totals.gaps,
          visits: valid(hand.totals.visits) ? hand.totals.visits : 0,
        })
      }
    }
  }
  return result
}

async function read(page, since = 0) {
  let timer
  try {
    const stall = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new NightError('I lost contact with the watch.')), 8000)
    })
    return await Promise.race([page.evaluate(checkpoint, since), stall])
  } finally {
    clearTimeout(timer)
  }
}

export function dreamPage(page, field = false) {
  const button = (name) => page.getByRole('button', { name, exact: true })
  const work = button('Work & dream')
  const duration = page.getByLabel('Dream duration', { exact: true })
  return {
    async ready() {
      if (!(await work.isVisible()) || !(await work.isEnabled())) return false
      const field = await page.locator('.dream[data-phase=evening] .dm-kicker').textContent()
      const counts = /^(\d+)\s*\/\s*(\d+) in reach\s*·\s*My hands$/.exec(field?.trim() || '')
      return counts && Number(counts[1]) === Number(counts[2]) && Number(counts[2]) <= 128
        ? Number(counts[2])
        : false
    },
    async choose(minutes) {
      await duration.selectOption(String(minutes))
      if ((await duration.inputValue()) !== String(minutes)) throw new NightError('Dream duration unavailable.')
    },
    async begin() {
      await work.click({ timeout: 2000 })
      await button('Go dark').click({ timeout: 8000 })
    },
    async wake() {
      const reveal = button('Reveal Dreaming')
      if (await reveal.isVisible()) await reveal.click()
      if (await button('Cancel').isVisible()) await button('Cancel').click()
      if (await button('Wake now').isVisible()) await button('Wake now').click()
      await page.locator('.dream[data-phase=dawn]').waitFor({ timeout: 6000 })
    },
    read: (since) => read(page, field && since ? { since, field: true } : since),
  }
}

// Use only Dream's original controls. A stop or a missing heartbeat never
// starts another watch. Even a failed startup can have acquired the grant.
export async function runWatch(ui, { minutes, stopped, report, now = Date.now, pause = sleep, hold }) {
  if (!choices.includes(minutes / 60)) throw new NightError('Unsupported Dream duration.')
  let hands = 0,
    previous = now()
  const startLimit = previous + 120_000
  const pulse = () => {
    const t = now()
    if (t < previous || t - previous > 90_000)
      throw new NightError('The watch lost time. Review gaps before starting again.')
    previous = t
    return t
  }
  await report('waiting')
  for (;;) {
    if (await stopped()) return report('stopped')
    if (pulse() >= startLimit)
      throw new NightError('I could not reach every linked hand. Open the regular launcher to check them.')
    const count = await ui.ready()
    if (count && count === hands) break
    hands = count
    await pause(1500)
  }
  const prior = await ui.read()
  if (prior) throw new NightError('A previous Dream needs review. Open Last dream in the regular launcher first.')
  await ui.choose(minutes)
  if ((await ui.ready()) !== hands) throw new NightError('The linked hands changed. No watch started.')
  if (await stopped()) return report('stopped')
  await hold()
  if (await stopped()) return report('stopped')
  const since = pulse()
  let last,
    failure,
    requested = false
  const witness = async () => {
    const value = await ui.read(since)
    if (
      !value ||
      value.invalid ||
      value.hands !== hands ||
      value.started < since ||
      value.started > since + 10_000 ||
      value.until - value.started !== minutes * 60_000 ||
      value.last > now() + 1000 ||
      (last && (value.started !== last.started || value.last < last.last))
    )
      throw new NightError('I could not verify this Dream in local memory.')
    last = value
    return value
  }
  try {
    await ui.begin()
    for (;;) {
      if (await stopped()) {
        requested = true
        break
      }
      const t = pulse()
      const value = await witness()
      if (value.ended !== undefined) break
      if (t - value.last > 90_000) throw new NightError('The local Dream checkpoint stopped advancing.')
      if (t >= value.until) break
      await report('dreaming', value)
      await pause(Math.min(5000, value.until - t))
    }
  } catch (err) {
    failure = err
  }
  try {
    await ui.wake()
    const final = await witness()
    if (final.ended === undefined || final.interrupted || (!requested && final.ended < final.until))
      throw new NightError('The watch ended with a gap. Check the last saved reading in Dreaming.')
  } catch (err) {
    failure ||= err
  }
  if (failure) {
    await report('interrupted', last)
    throw failure
  }
  return report(requested && last.ended < last.until ? 'stopped' : 'dawn', last)
}

function summary(state, report) {
  const when = (t) => new Date(t).toLocaleTimeString()
  if (!report?.started) return state
  return [
    state,
    report.live + ' / ' + report.hands + ' in reach',
    report.mine + ' extraction and ' + report.refine + ' refining credits',
    report.builds + ' frame completions',
    report.gaps + ' hand gaps',
    report.unknown + ' unanswered',
    report.discarded + ' older moments outside replay',
    'last reading ' + when(report.last),
    'planned end ' + when(report.until),
  ].join(' · ')
}

async function showStatus(dir) {
  const active = await lease(dir)
  const prior = await readReport(dir)
  if (prior && (!active || prior.ticket === active.ticket)) {
    const stalled =
      ['waiting', 'dreaming'].includes(prior.state) && (!active?.alive || Date.now() - prior.at > 120_000)
    console.log(
      new Date(prior.at).toLocaleString(),
      summary(stalled ? 'last checkpoint · verify interruption' : prior.state, prior),
    )
  } else console.log(active ? 'Starting the watch.' : 'No night companion report on this Mac.')
  if (active) console.log(names + (active.alive ? ' --stop ' : ' --clear-stale ') + active.ticket)
}

export async function main(args) {
  const command = parse(args)
  if (command.mode === 'help') return console.log(help)
  if (process.platform !== 'darwin') throw new NightError('The night companion needs the Mac launcher.')
  const root = join(homedir(), 'Library', 'Application Support', 'Structs Echo')
  const profile = join(root, 'Chorus')
  const dir = join(root, 'Night')
  if (command.mode === 'status') return showStatus(dir)
  if (command.ticket) {
    const stale = command.mode === 'clear-stale'
    await signalNight(dir, command.ticket, stale)
    return console.log(
      stale
        ? 'Cleared the inactive companion lock. Check Dreaming before starting again.'
        : 'Wake requested. Check --status for the last checkpoint.',
    )
  }
  const { minutes } = command
  if (await lease(dir)) throw new NightError('A companion is running or needs recovery. Check --status.')
  await requireProfile(profile)
  const lock = await acquire(dir)
  const stop = new AbortController()
  const cancel = () => stop.abort()
  const signals = ['SIGINT', 'SIGHUP', 'SIGTERM']
  for (const sig of signals) process.on(sig, cancel)
  let browser,
    release,
    broken = false,
    phase = '',
    logAt = 0
  const report = async (state, record) => {
    const changed = phase !== state
    await lock.report(state, record)
    phase = state
    if (changed || Date.now() - logAt >= 300_000) {
      logAt = Date.now()
      console.log(summary(state, record))
    }
  }
  const stopped = async () => {
    if (broken) throw new NightError('The Mac released its idle sleep hold early.')
    return stop.signal.aborted || (await lock.stopped())
  }
  try {
    console.log(
      'One silent ' +
        minutes / 60 +
        ' hour watch · up to two workers on 33 hands · production and existing frames only.',
    )
    console.log('Keep the lid up. Control+C wakes early. This terminal shows totals only.')
    if (command.field)
      console.log('Tactile field enabled. This Mac keeps one anonymous reading per hand until the next watch.')
    console.log('Stop this instance with ' + names + ' --stop ' + lock.ticket)
    await report('waiting')
    const bundle = await snapshot(fileURLToPath(new URL('../dist/', import.meta.url)))
    if (await stopped()) return await report('stopped')
    browser = await launchNight(profile, bundle)
    await runWatch(dreamPage(browser.page, command.field), {
      minutes,
      stopped,
      report,
      pause: (ms) =>
        sleep(ms, undefined, { signal: stop.signal }).catch((err) => {
          if (!stop.signal.aborted) throw err
        }),
      hold: async () => {
        release = await keepAwake(minutes, () => {
          if (!stop.signal.aborted) broken = true
          cancel()
        })
      },
    })
    if (phase === 'dawn' || phase === 'stopped')
      console.log('Open Dream with Manifold and choose Last dream to feel a saved night.')
  } catch (err) {
    if (phase !== 'interrupted')
      await report(phase === 'dreaming' ? 'interrupted' : 'unavailable').catch(() => {})
    throw err
  } finally {
    release?.()
    try {
      await browser?.close()
    } finally {
      await lock.release()
      for (const sig of signals) process.off(sig, cancel)
    }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(
      err instanceof NightError
        ? err.message
        : 'Night companion stopped. Check the latest Dream in the regular launcher before restarting.',
    )
    process.exitCode = 1
  })
}
