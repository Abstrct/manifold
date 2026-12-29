// Only one small, aggregate report lives outside the browser. The actual
// memory, identities and order history stay in the existing launcher profile.
import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export class NightError extends Error {}
export const ticketPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const missing = (err) => {
  if (err.code === 'ENOENT') return null
  throw err
}
const active = (dir) => join(dir, 'active')
const file = (ticket) => 'run-' + ticket + '.json'
const stopFile = (dir, ticket) => join(dir, 'stop-' + ticket)
const status = (dir) => join(dir, 'status.json')
const projection = (dir) => join(dir, 'field.json')
async function publish(dir, path, data) {
  const key = join(dir, '.report-' + randomUUID())
  await writeFile(key, JSON.stringify(data) + '\n', { mode: 0o600, flag: 'wx' })
  await rename(key, path)
}

async function privateDirectory(dir) {
  const stat = await lstat(dir).catch(missing)
  if (stat && (!stat.isDirectory() || stat.mode & 0o077 || stat.uid !== process.getuid()))
    throw new NightError('The companion folder must be private to this Mac account.')
  return !!stat
}

export async function lease(dir) {
  if (!(await privateDirectory(dir)) || !(await privateDirectory(active(dir)))) return
  const entries = await readdir(active(dir)).catch(missing)
  if (!entries?.length) return
  const name = entries[0]
  const ticket = name.slice(4, -5)
  if (!ticketPattern.test(ticket) || file(ticket) !== name || entries.length !== 1)
    throw new NightError('Unrecognized companion lock. Check the active watch before continuing.')
  const key = join(active(dir), name)
  const stat = await lstat(key).catch(missing)
  if (!stat) return
  if (!stat.isFile() || stat.size > 1024) throw new NightError('Invalid companion lock.')
  const raw = await readFile(key, 'utf8').catch(missing)
  if (raw === null) return
  // An older owner record without a role belongs to Keep Dreaming.
  const { pid, role = 'companion' } = JSON.parse(raw)
  if (!Number.isSafeInteger(pid) || pid <= 1 || !['companion', 'launcher'].includes(role))
    throw new NightError('Invalid companion owner.')
  // Signal zero only tests liveness. Never signal an existing browser or
  // launcher, even if the user asks to stop a different companion instance.
  try {
    process.kill(pid, 0)
  } catch (e) {
    if (e.code === 'ESRCH') return { ticket, role, alive: false }
    throw e
  }
  return { ticket, role, alive: true }
}

export function ownerNotice(current) {
  if (!current) return
  if (!current.alive)
    return (
      'The last process ended unexpectedly. Leave any open Chrome window alone. Check its memory after clearing the inactive launcher lock with node scripts/night-companion.mjs --clear-stale ' +
      current.ticket
    )
  if (current.role === 'launcher') return 'The regular Chorus window is opening. Give it a moment.'
  return 'Keep Dreaming has the linked Chorus open in the background. Open Wake Manifold.command to end that watch and return to its memory.'
}

async function release(dir, ticket) {
  // Unlink only our unique generation, including during stale recovery.
  // A new nonempty directory at the old path cannot be removed by rmdir.
  await unlink(join(active(dir), file(ticket)))
  await rmdir(active(dir)).catch((err) => {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(err.code)) throw err
  })
  await unlink(stopFile(dir, ticket)).catch(missing)
}

export async function signalNight(dir, ticket, stale = false) {
  const current = await lease(dir)
  if (!ticketPattern.test(ticket) || current?.ticket !== ticket)
    throw new NightError('That watch is no longer current. Check --status.')
  if (stale) {
    if (current.alive) throw new NightError('The companion is still running. Use its stop command.')
    await release(dir, ticket)
    return
  }
  if (!current.alive) throw new NightError('The companion was interrupted. Check --status.')
  if (current.role !== 'companion') throw new NightError(ownerNotice(current))
  await writeFile(stopFile(dir, ticket), '', { flag: 'wx', mode: 0o600 }).catch((err) => {
    if (err.code !== 'EEXIST') throw err
  })
}

export async function acquire(dir, role = 'companion') {
  if (!['companion', 'launcher'].includes(role)) throw new NightError('Invalid launcher role.')
  await mkdir(dir, { mode: 0o700, recursive: true })
  await privateDirectory(dir)
  const ticket = randomUUID()
  const pending = join(dir, '.pending-' + ticket)
  await mkdir(pending, { mode: 0o700 })
  await writeFile(join(pending, file(ticket)), JSON.stringify({ pid: process.pid, role }), {
    flag: 'wx',
    mode: 0o600,
  })
  try {
    // Publish a nonempty directory in one rename. Contenders cannot see
    // half-written owners or replace another live lock.
    await rename(pending, active(dir))
  } catch (err) {
    await unlink(join(pending, file(ticket)))
    await rmdir(pending)
    if (['EEXIST', 'ENOTEMPTY'].includes(err.code))
      throw new NightError('Another watch holds this place. Check --status.')
    throw err
  }
  return {
    ticket,
    stopped: async () => !!(await lstat(stopFile(dir, ticket)).catch(missing)),
    release: () => release(dir, ticket),
    async report(state, record) {
      if (role !== 'companion') throw new NightError('The ordinary launcher cannot publish a night.')
      const summary = { ticket, state, at: Date.now(), ...totals(record) }
      await publish(dir, status(dir), summary)
      const field = projectField(record)
      if (field) {
        const { started, last, until, ended } = summary
        await publish(dir, projection(dir), { version: 1, state, started, last, until, ended, field })
      } else if (state === 'waiting') await unlink(projection(dir)).catch(missing)
    },
  }
}

// Cover the interval between a regular launch request and Chrome taking
// its own exclusive user-data-directory lock. No watch is granted here.
export async function duringLaunch(dir, launch) {
  const owner = await acquire(dir, 'launcher')
  try {
    return await launch()
  } finally {
    await owner.release()
  }
}

const counters = [
  'started',
  'last',
  'until',
  'ended',
  'hands',
  'live',
  'mine',
  'refine',
  'builds',
  'gaps',
  'unknown',
  'discarded',
]
// This optional projection has an ordinal position only. Never carry a name,
// external identifier, arbitrary string, location or Dream moment across.
export function projectField(record) {
  const rows = record?.field
  if (!Array.isArray(rows) || rows.length !== record.hands || !rows.length || rows.length > 128) return
  const field = []
  for (const row of rows) {
    if (!row) return
    const { state, watts, mine, refine, gaps, visits } = row
    if (
      !['mine', 'refine', 'build', 'rest', 'ready', 'blocked', 'lost', 'visitor', 'credit'].includes(state) ||
      (watts !== null && (!Number.isSafeInteger(watts) || Math.abs(watts) > 1e12)) ||
      ![mine, refine, gaps, visits].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000)
    )
      return
    field.push({ state, watts: state === 'lost' ? null : watts, mine, refine, gaps, visits })
  }
  return field
}
function totals(record) {
  return Object.fromEntries(
    counters.filter((k) => Number.isSafeInteger(record?.[k]) && record[k] >= 0).map((k) => [k, record[k]]),
  )
}
export async function readReport(dir) {
  if (!(await privateDirectory(dir))) return
  const stat = await lstat(status(dir)).catch(missing)
  if (!stat?.isFile() || stat.size > 2048) return
  const { ticket, state, at, ...rest } = JSON.parse(await readFile(status(dir), 'utf8'))
  if (
    !ticketPattern.test(ticket) ||
    !Number.isSafeInteger(at) ||
    !['waiting', 'dreaming', 'stopped', 'dawn', 'interrupted', 'unavailable'].includes(state)
  )
    return
  return { ticket, state, at, ...totals(rest) }
}
