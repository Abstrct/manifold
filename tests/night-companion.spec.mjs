import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, stat, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compileFunction } from 'node:vm'
import { checkpoint, dreamPage, parse, runWatch } from '../scripts/night-companion.mjs'
import { snapshot, requireProfile } from '../scripts/night-browser.mjs'
import { acquire, lease, readReport, signalNight } from '../scripts/night-state.mjs'

// A temporary directory, simulated Dream UI and accelerated clock only.
// Never launch Chrome, use a real profile or import an order adapter.
async function space(t) {
  const dir = await mkdtemp(join(tmpdir(), 'manifold-night-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('night options have one bounded duration and never accept a hostname, guest or profile', () => {
  assert.deepEqual(parse([]), { mode: 'watch', minutes: 480 })
  for (const h of [1, 4, 6, 8, 10, 12]) assert.equal(parse(['--hours', String(h)]).minutes, h * 60)
  for (const input of [
    ['--hours', '0'],
    ['--hours', '13'],
    ['--hours', '2'],
    ['--hours', '1.5'],
    ['--hours', '4', '--hours', '8'],
    ['--profile', '/tmp'],
    ['--stop', '../'],
    ['--stop'],
    ['--repeat'],
  ])
    assert.throws(() => parse(input))
  assert.equal(parse(['--status']).mode, 'status')
})

test('two simultaneous claims admit one process, a stop belongs to that watch and the report contains only aggregate counters', async (t) => {
  const dir = await space(t)
  const grants = await Promise.allSettled([acquire(dir), acquire(dir)])
  assert.equal(grants.filter((g) => g.status === 'fulfilled').length, 1)
  const handle = grants.find((g) => g.status === 'fulfilled').value
  assert.equal((await lease(dir)).alive, true)
  assert.equal(await handle.stopped(), false)
  await assert.rejects(() => signalNight(dir, handle.ticket, true), /running/)
  await signalNight(dir, handle.ticket)
  assert.equal(await handle.stopped(), true)
  await handle.report('dreaming', {
    hands: 33,
    mine: 1,
    refine: 3,
    name: 'private',
    wallet: 'private',
    keys: ['private'],
    logs: ['private'],
  })
  const report = await readReport(dir)
  assert.equal(report.refine, 3)
  assert.equal(report.hands, 33)
  assert.equal((await stat(join(dir, 'status.json'))).mode & 0o777, 0o600)
  assert.doesNotMatch(await readFile(join(dir, 'status.json'), 'utf8'), /private|wallet/)
  await handle.release()
  const next = await acquire(dir)
  await assert.rejects(() => signalNight(dir, handle.ticket), /no longer/)
  await writeFile(join(dir, 'stop-' + handle.ticket), '')
  assert.equal(await next.stopped(), false)
  assert.notEqual(next.ticket, handle.ticket)
  await next.release()
  assert.equal(await lease(dir), undefined)
})

test('a stale lock requires its exact recovery ticket and never starts work', async (t) => {
  const dir = await space(t)
  const handle = await acquire(dir)
  // Outside the macOS and Linux PID ranges. A liveness probe only.
  await writeFile(join(dir, 'active', 'run-' + handle.ticket + '.json'), JSON.stringify({ pid: 2_000_000_000 }))
  assert.equal((await lease(dir)).alive, false)
  await assert.rejects(() => acquire(dir), /holds/)
  await assert.rejects(() => signalNight(dir, handle.ticket), /interrupted/)
  await signalNight(dir, handle.ticket, true)
  assert.equal(await lease(dir), undefined)
})

test('the launcher declines missing or busy installations and never removes their browser locks', async (t) => {
  const root = await space(t)
  const profile = join(root, 'fake')
  await assert.rejects(() => requireProfile(profile), /no existing/)
  await mkdir(join(profile, 'Default'), { recursive: true })
  await requireProfile(profile)
  await symlink('dummy-1', join(profile, 'SingletonLock'))
  await assert.rejects(() => requireProfile(profile), /already open/)
  await unlink(join(profile, 'SingletonLock'))
})

test('an immutable in-memory snapshot cannot fall through to another local service', async (t) => {
  const root = await space(t)
  await assert.rejects(() => snapshot(root), /Build/)
  await writeFile(join(root, 'index.html'), '<script src="app.js"></script>')
  await writeFile(join(root, 'app.js'), 'local')
  const serve = await snapshot(root)
  await writeFile(join(root, 'app.js'), 'later')
  async function route(url, type = 'script') {
    return serve({
      request: () => ({
        url: () => url,
        method: () => 'GET',
        isNavigationRequest: () => type === 'document',
        resourceType: () => type,
      }),
      fulfill: (res) => res,
      continue: () => 'allowed',
      abort: () => 'blocked',
    })
  }
  const site = 'http://127.0.0.1:5173/'
  assert.match((await route(site + '#dream', 'document')).body.toString(), /app.js/)
  assert.equal((await route(site + 'app.js?v=10')).body.toString(), 'local')
  assert.equal((await route(site + 'missing')).status, 404)
  assert.equal(await route('https://example.invalid/script.js'), 'blocked')
  assert.equal(await route('https://example.invalid/', 'document'), 'blocked')
  assert.equal(await route('https://example.invalid/reading', 'fetch'), 'allowed')
  await symlink(join(root, 'app.js'), join(root, 'link.js'))
  await assert.rejects(() => snapshot(root), /asset links/)
})

function fixture(options = {}) {
  const map = new Map([
    ['echo.dream.v1.public', 'private'],
    ['other', 'private'],
  ])
  const key = 'echo.dream.v1.1-42'
  if (options.prior) map.set(key, JSON.stringify({ started: 123, public: false }))
  const storage = {
    get length() {
      return map.size
    },
    key: (i) => [...map.keys()][i],
    getItem: (k) => {
      assert.equal(k, key)
      return map.get(k)
    },
  }
  const view = compileFunction('return (' + checkpoint.toString() + ')', ['localStorage', 'location'])(storage, {
    origin: 'http://127.0.0.1:5173',
  })
  const actions = [],
    reports = []
  let now = 1_800_000_000_000,
    minutes = 480,
    phase = 'evening',
    dark = false,
    steps = 0,
    night
  function store() {
    map.set(key, JSON.stringify(night))
  }
  function wake() {
    phase = 'dawn'
    night.ended = Math.min(night.until, now)
    store()
  }
  const buttons = {
    'Work & dream': () => phase === 'evening' && !options.public,
    'Go dark': () => phase === 'night' && !dark,
    'Reveal Dreaming': () => dark,
    'Wake now': () => phase === 'night' && !dark,
    Cancel: () => false,
  }
  const page = {
    getByRole(role, { name, exact }) {
      assert.equal(role, 'button')
      assert.equal(exact, true)
      assert.ok(Object.hasOwn(buttons, name), name)
      return {
        isVisible: buttons[name],
        isEnabled: () => !options.busy,
        click() {
          assert.ok(buttons[name](), name)
          actions.push(name)
          if (name === 'Work & dream') {
            phase = 'night'
            night = {
              started: now,
              last: now,
              until: now + minutes * 60_000,
              public: false,
              working: true,
              interrupted: false,
              suspensions: 0,
              discarded: 0,
              moments: [{ detail: 'private' }],
              hands: Array.from({ length: 33 }, (_, i) => ({
                playerId: '1-' + i,
                live: true,
                name: 'private',
                totals: { mine: 0, refine: 0, builds: 0, gaps: 0 },
                evidence: { unanswered: 0 },
              })),
            }
            store()
          } else if (name === 'Go dark') dark = true
          else if (name === 'Reveal Dreaming') dark = false
          else if (name === 'Wake now') wake()
        },
      }
    },
    getByLabel(name) {
      assert.equal(name, 'Dream duration')
      return {
        selectOption: (n) => {
          minutes = Number(n)
        },
        inputValue: () => String(minutes),
      }
    },
    locator(selector) {
      if (selector === '.dream[data-phase=evening] .dm-kicker')
        return {
          textContent: () => (options.partial ? '32 / 33 in reach · My hands' : ' 33 / 33 in reach · My hands'),
        }
      assert.equal(selector, '.dream[data-phase=dawn]')
      return { waitFor: () => assert.equal(phase, 'dawn') }
    },
    evaluate(fn, since) {
      assert.equal(fn, checkpoint)
      if (since && options.crash && steps > 0) throw new Error('closed')
      if (since && options.forget) return null
      const result = view(since)
      if (result) assert.doesNotMatch(JSON.stringify(result), /private|1-42/)
      return result
    },
  }
  const opts = {
    minutes: options.minutes ?? 60,
    now: () => now,
    hold: async () => actions.push('awake'),
    stopped: async () => options.stop === steps,
    report: async (state, totals) => reports.push({ state, totals }),
    pause: async (ms) => {
      now += ms
      if (phase !== 'night') return
      steps++
      if (options.suspend) now += 100000
      if (options.backward) now -= 180000
      if (options.stale) return
      if (options.cut) {
        night.interrupted = true
        night.suspensions++
        wake()
        return
      }
      night.last = Math.min(night.until, now)
      if (steps === 2) {
        night.hands[0].totals.mine++
        night.hands[32].totals.refine++
      }
      if (now >= night.until) wake()
      else store()
    },
  }
  return { run: () => runWatch(dreamPage(page), opts), reports, actions, read: () => JSON.parse(map.get(key)) }
}
test('one simulated hour uses the regular Dream controls and preserves the complete in-profile morning', async () => {
  const h = fixture()
  await h.run()
  assert.deepEqual(h.actions, ['awake', 'Work & dream', 'Go dark', 'Reveal Dreaming'])
  const { state, totals } = h.reports.at(-1)
  assert.equal(state, 'dawn')
  assert.equal(totals.ended - totals.started, 3_600_000)
  assert.equal(totals.mine, 1)
  assert.equal(totals.refine, 1)
  assert.equal(totals.hands, 33)
  assert.deepEqual(h.read().moments, [{ detail: 'private' }])
})
test('manual wake saves early. A stop before launch leaves the work button untouched', async () => {
  const h = fixture({ minutes: 720, stop: 3 })
  await h.run()
  assert.deepEqual(h.actions.slice(-2), ['Reveal Dreaming', 'Wake now'])
  const { state, totals } = h.reports.at(-1)
  assert.equal(state, 'stopped')
  assert.equal(totals.until - totals.started, 12 * 3_600_000)
  assert.equal(totals.ended - totals.started, 15000)
  const stopped = fixture({ stop: 0 })
  await stopped.run()
  assert.deepEqual(stopped.actions, [])
})
test('a public view, busy watch, partial roster or previous unfinished Dream cannot be granted', async () => {
  for (const option of ['public', 'busy', 'partial', 'prior']) {
    const h = fixture({ [option]: true })
    await assert.rejects(h.run)
    assert.deepEqual(h.actions, [])
  }
})
test('lost storage, page failure, clock movement, stale checkpoints and app interruptions never restart a watch', async () => {
  for (const option of ['crash', 'forget', 'suspend', 'backward', 'stale', 'cut']) {
    const h = fixture({ [option]: true })
    await assert.rejects(h.run)
    assert.equal(h.actions.filter((n) => n === 'Work & dream').length, 1, option)
    assert.equal(h.reports.at(-1).state, 'interrupted', option)
  }
})

test('the private desktop field is opt-in, strips all free text and never carries a stop capability', async (t) => {
  const dir = await space(t)
  const handle = await acquire(dir)
  const item = {
    state: 'mine',
    watts: 50,
    mine: 1,
    refine: 0,
    gaps: 0,
    visits: 1,
    playerId: '1-440',
    name: 'private',
    message: 'private',
  }
  const path = join(dir, 'field.json')
  await handle.report('waiting')
  await assert.rejects(() => readFile(path), /ENOENT/)
  await handle.report('dreaming', {
    hands: 2,
    field: [item, { ...item, state: 'lost' }],
    started: 1,
    last: 2,
    until: 10000,
    guest: 'private',
  })
  const raw = await readFile(path, 'utf8')
  assert.equal((await stat(path)).mode & 0o777, 0o600)
  assert.equal(raw.includes(handle.ticket), false)
  assert.doesNotMatch(raw, /1-440|private|name|playerId/)
  assert.equal(JSON.parse(raw).field[1].watts, null)
  assert.doesNotMatch(await readFile(join(dir, 'status.json'), 'utf8'), /watts|field/)
  await handle.report('waiting')
  await handle.report('dreaming', { hands: 1, field: [{ ...item, state: 'private' }] })
  await assert.rejects(() => readFile(path), /ENOENT/)
  await handle.release()
})
