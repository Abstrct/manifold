import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  acquire,
  lease,
  NightError,
  ownerNotice,
  readReport,
  signalNight,
  ticketPattern,
} from './night-state.mjs'
import { keepAwake, launchNight, requireProfile, snapshot } from './night-browser.mjs'
import { revealMorning, waitForMorning } from './night-wake.mjs'

const names = 'node scripts/night-companion.mjs'
const choices = [1, 4, 6, 8, 10, 12]
const help = [
  'Keep Dreaming uses this Mac’s private Chorus profile for one silent watch.',
  names + ' [--hours 1|4|6|8|10|12] [--field] [--while-awake]    Default 8 hours',
  names + ' --status',
  names + ' --wake    Wake the current companion and open its linked morning',
  names + ' --stop <watch-id>',
  names + ' --clear-stale <watch-id>',
  '--while-awake leaves idle sleep unchanged. This watch can be interrupted if the Mac sleeps.',
  'Keep the lid up. Press Control+C to wake early. No restart on interruption.',
].join('\n')

export function parse(args) {
  if (!args.length) return { mode: 'watch', minutes: 480 }
  const option = args.find((v) => v === '--field' || v === '--while-awake')
  if (option) {
    const rest = args.filter((v) => v !== option)
    if (rest.length !== args.length - 1) throw new NightError(help)
    const plan = parse(rest)
    if (plan.mode !== 'watch') throw new NightError(help)
    return option === '--field' ? { ...plan, field: true } : { ...plan, whileAwake: true }
  }
  const [flag, value] = args
  if (args.length === 1 && ['--status', '--help', '--wake'].includes(flag)) return { mode: flag.slice(2) }
  if (args.length === 2 && flag === '--hours' && choices.map(String).includes(value))
    return { mode: 'watch', minutes: Number(value) * 60 }
  if (args.length === 2 && ['--stop', '--clear-stale'].includes(flag) && ticketPattern.test(value))
    return { mode: flag.slice(2), ticket: value }
  throw new NightError(help)
}

// Only an explicit choice can skip the assertion. A failed hold must
// never silently start a less reliable watch.
export async function holdForWatch(plan, failed, hold = keepAwake) {
  if (plan.whileAwake === true) return
  return hold(plan.minutes, failed)
}

// Executed in the local static page. Only inspect Manifold's private Dream
// checkpoint keys. Never return a roster, text, identities or individual records.
export function checkpoint(arg) {
  if (location.origin !== 'http://127.0.0.1:5173') return { invalid: true }
  let since = typeof arg === 'number' ? arg : arg?.since
  const valid = (n) => Number.isSafeInteger(n) && n >= 0
  // The audible viewer follows only the watch actually displayed in its
  // window. Never export a prior recording opened directly from memory.
  const windowWatch = arg?.windowWatch === true
  let dawn = false
  if (windowWatch) {
    if (location.pathname !== '/' || location.hash !== '#dream' || !valid(since) || !since) return null
    const rooms = document.querySelectorAll(
      '.dream[data-private="true"][data-started], .dm-black[data-private="true"][data-started]',
    )
    if (rooms.length !== 1) return null
    const room = rooms[0]
    const started = Number(room.dataset.started)
    if (!valid(started) || started < since) return null
    dawn = room.dataset.phase === 'dawn'
    if (dawn ? started !== arg.current : room.dataset.phase !== 'night' && !room.classList.contains('dm-black'))
      return null
    since = started
  }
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
    if (windowWatch ? log.started !== since : log.started < since) continue
    // A timed ending stays dark until the player returns. Accept that
    // closing checkpoint only if we followed this exact Dream while live.
    if (windowWatch && (log.ended === undefined ? dawn : arg.current !== log.started)) return null
    if (
      result ||
      (windowWatch ? typeof log.working !== 'boolean' : log.working !== true) ||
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
    if (windowWatch) result.mode = log.working ? 'work' : 'listen'
    if (arg?.field) result.field = []
    const linked = new Set()
    for (const hand of log.hands) {
      if (
        typeof hand?.live !== 'boolean' ||
        typeof hand.playerId !== 'string' ||
        !/^1-[1-9]\d{0,19}$/.test(hand.playerId) ||
        linked.has(hand.playerId)
      )
        return { invalid: true }
      linked.add(hand.playerId)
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
    if (!linked.has(key.slice('echo.dream.v1.'.length))) return { invalid: true }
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
  const linked = page.locator('.dream[data-private="true"]')
  const button = (name) => linked.getByRole('button', { name, exact: true })
  const room = page.locator('.dream[data-private="true"][data-phase="evening"]')
  const work = room.getByRole('button', { name: 'Work & dream', exact: true })
  const duration = room.getByLabel('Dream duration', { exact: true })
  const saved = page.locator('[data-saved-hands]')
  const retry = page.locator('button[data-retry-saved="true"]')
  return {
    async retry() {
      if (!(await retry.isVisible()) || !(await retry.isEnabled())) return false
      await retry.click({ timeout: 2000 })
      return true
    },
    async ready() {
      if (!(await work.isVisible()) || !(await work.isEnabled())) return false
      // "32 / 32" can also be a partial restoration of 33. The browser
      // alone sees the saved identities and verifies their exact order.
      if ((await saved.count()) !== 1) return false
      const total = await saved.getAttribute('data-saved-hands', { timeout: 2000 })
      const field = await room.locator('.dm-kicker').textContent()
      const counts = /^(\d+)\s*\/\s*(\d+) in reach\s*·\s*My hands$/.exec(field?.trim() || '')
      return counts && counts[1] === total && counts[2] === total && Number(total) > 0 && Number(total) <= 128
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
      const reveal = page.locator('.dm-black[data-private="true"][aria-label="Reveal Dreaming"]')
      if (await reveal.isVisible()) await reveal.click()
      if (await button('Cancel').isVisible()) await button('Cancel').click()
      if (await button('Wake now').isVisible()) await button('Wake now').click()
      await page.locator('.dream[data-private="true"][data-phase="dawn"]').waitFor({ timeout: 6000 })
    },
    read: (since) => read(page, field && since ? { since, field: true } : since),
  }
}

// Use only Dream's original controls. A stop or a missing heartbeat never
// starts another watch. Even a failed startup can have acquired the grant.
export async function runWatch(ui, { minutes, stopped, report, now = Date.now, pause = sleep, hold }) {
  if (!choices.includes(minutes / 60)) throw new NightError('Unsupported Dream duration.')
  let hands = 0,
    retried = false,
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
      throw new NightError(
        'I could not reach every linked hand. Open Dream with Manifold.command and check for My hands. A public chorus cannot work. Older local builds need npm run build.',
      )
    const count = await ui.ready()
    if (count && count === hands) break
    if (!count && !retried && ui.retry && !(await stopped())) retried = await ui.retry()
    hands = count
    await pause(1500)
  }
  const prior = await ui.read()
  if (prior) throw new NightError('A previous Dream needs review. Open Last dream in the regular launcher first.')
  await ui.choose(minutes)
  if ((await ui.ready()) !== hands) throw new NightError('The linked hands changed. No watch started.')
  if (await stopped()) return report('stopped')
  await hold()
  if ((await ui.ready()) !== hands) throw new NightError('The linked hands changed. No watch started.')
  if (await stopped()) return report('stopped')
  const since = pulse()
  if (since >= startLimit) throw new NightError('I could not verify every hand in time. No watch started.')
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
    report.live + ' / ' + report.hands + ' linked hands in reach',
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
  if (active?.role === 'launcher') return console.log(ownerNotice(active))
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
  if (active?.alive || (!active && prior?.started))
    console.log('Open Wake Manifold.command to return to the linked recording.')
}

async function wake(dir, profile) {
  const record = await waitForMorning(dir, {
    onWake: () => console.log('Wake requested. Waiting for the last reading and Chrome to close.'),
  })
  const broken = record.state === 'interrupted' || record.state === 'dreaming'
  console.log(
    new Date(record.started).toLocaleString(),
    summary(broken ? 'last checkpoint' : record.state, record),
  )
  if (broken) console.log('Only recorded intervals can be recovered. Some time may be missing.')
  await requireProfile(profile)
  const { openManifold } = await import('./open-echo.mjs')
  const opened = await openManifold(undefined, 'dream')
  if (!opened) return
  const { ctx, page } = opened
  if (page.isClosed()) return
  const closed = new Promise((resolve) => ctx.once('close', resolve))
  try {
    const { muted } = await revealMorning(page, record.started)
    if (muted) console.log('Sound is off. Press M in Manifold to enable it.')
    console.log('Press B for the short memory, R for a passage through every hand, or choose Feel the night.')
  } catch (error) {
    console.log(
      error instanceof NightError ? error.message : 'Open Nights in memory and choose the matching start time.',
    )
  }
  await closed
}

export async function main(args) {
  const command = parse(args)
  if (command.mode === 'help') return console.log(help)
  if (process.platform !== 'darwin') throw new NightError('The night companion needs the Mac launcher.')
  const root = join(homedir(), 'Library', 'Application Support', 'Structs Echo')
  const profile = join(root, 'Chorus')
  const dir = join(root, 'Night')
  if (command.mode === 'status') return showStatus(dir)
  if (command.mode === 'wake') return wake(dir, profile)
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
  const notice = ownerNotice(await lease(dir))
  if (notice) throw new NightError(notice)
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
    recorded = false,
    logAt = 0
  const report = async (state, record) => {
    const changed = phase !== state
    await lock.report(state, record)
    phase = state
    recorded = !!record?.started
    if (changed || Date.now() - logAt >= 300_000) {
      logAt = Date.now()
      console.log(summary(state, record))
    }
  }
  const stopped = async () => {
    if (broken) throw new NightError('The Mac could not stay awake. Check Dreaming before trying another watch. See --while-awake in --help.')
    return stop.signal.aborted || (await lock.stopped())
  }
  try {
    console.log(
      'One silent ' +
        minutes / 60 +
        ' hour watch · up to two workers on 33 hands · production and existing frames only.',
    )
    console.log('Keep the lid up. Control+C stops here. Wake Manifold.command stops and opens the linked memory.')
    console.log('This watch uses the local linked Chorus. Public hands can never start work.')
    if (command.whileAwake)
      console.log('While awake only. If this Mac sleeps, work can stop and the night can have gaps.')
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
        release = await holdForWatch(command, () => {
          if (!stop.signal.aborted) broken = true
          cancel()
        })
      },
    })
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
  if (recorded && (phase === 'dawn' || phase === 'stopped'))
    console.log('Chorus is closed. Open Wake Manifold.command to feel a saved night.')
  else if (phase === 'stopped') console.log('Stopped before any work started.')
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
