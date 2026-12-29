import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, stat, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compileFunction } from 'node:vm'
import { checkpoint, dreamPage, holdForWatch, parse, runWatch } from '../scripts/night-companion.mjs'
import { snapshot, requireProfile } from '../scripts/night-browser.mjs'
import { acquire, duringLaunch, lease, ownerNotice, readReport, signalNight } from '../scripts/night-state.mjs'
import { revealMorning, waitForMorning } from '../scripts/night-wake.mjs'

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
    ['--wake', '--field'],
    ['--wake', '--hours', '4'],
  ])
    assert.throws(() => parse(input))
  assert.equal(parse(['--status']).mode, 'status')
  assert.equal(parse(['--wake']).mode, 'wake')
})

test('only a deliberate while-awake watch leaves sleep alone. Failed holds do not fall back', async () => {
  for (const args of [
    ['--while-awake', '--status'],
    ['--wake', '--while-awake'],
    ['--while-awake', '--while-awake'],
    ['--while-awake', '--field', '--stop', '0'.repeat(32)],
    ['--while-awake', '--hours', '0'],
  ])
    assert.throws(() => parse(args))
  const short = parse(['--field', '--hours', '1', '--while-awake'])
  assert.deepEqual(short, { mode: 'watch', minutes: 60, field: true, whileAwake: true })
  assert.deepEqual(parse(['--while-awake', '--hours', '1', '--field']), short)
  let attempts = 0
  const denied = async (minutes) => {
    attempts++
    assert.equal(minutes, 480)
    throw Error('Unavailable')
  }
  await assert.rejects(holdForWatch(parse([]), () => {}, denied), /Unavailable/)
  assert.equal(await holdForWatch(short, () => {}, denied), undefined)
  assert.equal(attempts, 1)
})

test('a regular launch excludes the companion until Chrome has opened, and wake can never stop this launcher', async (t) => {
  const dir = await space(t)
  let launched = 0
  await duringLaunch(dir, async () => {
    const active = await lease(dir)
    assert.equal(active.role, 'launcher')
    assert.match(ownerNotice(active), /regular Chorus/)
    await assert.rejects(waitForMorning(dir), /regular Chorus/)
    await assert.rejects(signalNight(dir, active.ticket), /regular Chorus/)
    await assert.rejects(acquire(dir), /holds/)
    await assert.rejects(
      duringLaunch(dir, () => launched++),
      /holds/,
    )
    assert.equal(launched, 0)
  })
  assert.equal(await lease(dir), undefined)
  await assert.rejects(
    duringLaunch(dir, () => {
      throw Error('startup interrupted')
    }),
    /interrupted/,
  )
  assert.equal(await lease(dir), undefined)
  const active = await acquire(dir)
  assert.match(ownerNotice(await lease(dir)), /Wake Manifold/)
  await assert.rejects(
    duringLaunch(dir, () => launched++),
    /holds/,
  )
  assert.equal(launched, 0)
  await active.release()
})

test('wake waits for the exact watch to release before offering its saved morning again', async (t) => {
  const dir = await space(t)
  await assert.rejects(waitForMorning(dir), /No companion reading/)
  const watch = await acquire(dir)
  const record = { started: 1000, last: 4000, hands: 33, live: 33 }
  await watch.report('dreaming', record)
  let pauses = 0
  const result = await waitForMorning(dir, {
    pause: async () => {
      assert.equal(await watch.stopped(), true)
      if (++pauses === 1) await watch.report('stopped', { ...record, ended: 4000 })
      if (pauses === 3) await watch.release()
    },
  })
  assert.equal(pauses, 3)
  assert.equal(result.ticket, watch.ticket)
  assert.equal(result.state, 'stopped')
  assert.deepEqual(await waitForMorning(dir), result)
  const aborted = await acquire(dir)
  await aborted.report('stopped')
  await aborted.release()
  await assert.rejects(waitForMorning(dir), /No companion reading/)
})

test('morning allows a slow reconnect, then only focuses the exact private recording', async () => {
  const actions = []
  const page = {
    locator(selector) {
      return {
        waitFor: ({ timeout }) => actions.push([selector, timeout]),
        isVisible: () => true,
        getByRole: (_, { name }) => ({
          focus: () => actions.push(name),
          getAttribute: () => 'false',
        }),
      }
    },
  }
  assert.deepEqual(await revealMorning(page, 123), { muted: true })
  assert.deepEqual(actions, [
    ['.dream[data-private="true"]', 120_000],
    ['.dream[data-private="true"][data-phase="dawn"][data-started="123"]', 12_000],
    'Under a minute',
  ])
})

test('a stuck or replaced companion cannot be relaunched or stopped under a second ticket', async (t) => {
  const dir = await space(t)
  const watch = await acquire(dir)
  await assert.rejects(waitForMorning(dir, { pause: async () => {} }), /Still waiting/)
  assert.equal((await lease(dir)).ticket, watch.ticket)
  let next
  await assert.rejects(
    waitForMorning(dir, {
      pause: async () => {
        await watch.release()
        next = await acquire(dir)
      },
    }),
    /different session/,
  )
  assert.equal(await next.stopped(), false)
  await next.release()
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
  await assert.rejects(waitForMorning(dir), /clear-stale/)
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
    missing = !!options.missing,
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
                playerId: '1-' + (i + 42),
                live: true,
                name: 'private',
                totals: { mine: 0, refine: 0, builds: 0, gaps: 0 },
                evidence: { unanswered: 0 },
              })),
            }
            if (options.duplicate) night.hands[1].playerId = night.hands[0].playerId
            if (options.missingOwner) night.hands[0].playerId = '1-900'
            if (options.switched) night.public = true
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
      if (selector === '.dream[data-private="true"]') return page
      if (selector === '.dream[data-private="true"][data-phase="evening"]') return page
      if (selector === '[data-saved-hands]')
        return {
          count: () => (missing || options.legacy ? 0 : 1),
          getAttribute: () => (options.mismatch || (options.changed && actions.includes('awake')) ? '34' : '33'),
        }
      if (selector === 'button[data-retry-saved="true"]')
        return {
          isVisible: () => missing,
          isEnabled: () => !options.busy,
          click: () => {
            actions.push('Reach again')
            if (options.recover) missing = false
          },
        }
      if (selector === '.dm-black[data-private="true"][aria-label="Reveal Dreaming"]')
        return page.getByRole('button', { name: 'Reveal Dreaming', exact: true })
      if (selector === '.dm-kicker')
        return {
          textContent: () =>
            missing
              ? '32 / 32 in reach · My hands'
              : options.partial
                ? '32 / 33 in reach · My hands'
                : ' 33 / 33 in reach · My hands',
        }
      assert.equal(selector, '.dream[data-private="true"][data-phase="dawn"]')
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
  for (const option of ['public', 'busy', 'partial', 'prior', 'mismatch', 'legacy']) {
    const h = fixture({ [option]: true })
    await assert.rejects(h.run)
    assert.deepEqual(h.actions, [])
  }
})
test('a partial reconnect gets one read-only retry, never a grant on 32 of 32 reachable survivors', async () => {
  const h = fixture({ missing: true })
  await assert.rejects(h.run, /every linked hand/)
  assert.deepEqual(h.actions, ['Reach again'])
  const blocked = fixture({ missing: true, busy: true })
  await assert.rejects(blocked.run)
  assert.deepEqual(blocked.actions, [])
  const retry = fixture({ missing: true, recover: true })
  await retry.run()
  assert.deepEqual(retry.actions, ['Reach again', 'awake', 'Work & dream', 'Go dark', 'Reveal Dreaming'])
  assert.equal(retry.reports.at(-1).totals.hands, 33)
  const changed = fixture({ changed: true })
  await assert.rejects(changed.run, /linked hands changed/)
  assert.deepEqual(changed.actions, ['awake'])
})
test('lost storage, page failure, clock movement, stale checkpoints and app interruptions never restart a watch', async () => {
  for (const option of [
    'crash',
    'forget',
    'suspend',
    'backward',
    'stale',
    'cut',
    'duplicate',
    'missingOwner',
    'switched',
  ]) {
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
