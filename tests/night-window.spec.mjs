import test from 'node:test'
import assert from 'node:assert/strict'
import { compileFunction } from 'node:vm'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { checkpoint } from '../scripts/night-companion.mjs'
import { attachWindow, windowReading } from '../scripts/night-window.mjs'

const origin = 'http://127.0.0.1:5173'
const opened = 1_800_000_000_000
function watch(minutes = 1, n = 33, working = false) {
  return {
    started: opened + 1000,
    last: opened + 1000,
    until: opened + 1000 + minutes * 60_000,
    public: false,
    working,
    interrupted: false,
    suspensions: 0,
    discarded: 0,
    moments: [{ detail: 'sensitive' }],
    hands: Array.from({ length: n }, (_, i) => ({
      playerId: '1-' + (i + 1),
      name: 'sensitive',
      planetId: '2-' + i,
      live: true,
      state: 'rest',
      capacity: 600.2,
      load: 75.1,
      evidence: { powerKnown: true, unanswered: 0 },
      totals: { mine: 0, refine: 0, builds: 0, gaps: 0, visits: 0 },
    })),
  }
}
function testPage(log = watch()) {
  const storage = new Map()
  const original = 'echo.dream.v1.1-1'
  storage.set('unrelated', 'sensitive')
  storage.set('echo.dream.v1.public', 'sensitive')
  storage.set(original, log)
  const inspected = []
  const location = { origin, pathname: '/', hash: '#dream' }
  const room = {
    private: true,
    dataset: { started: String(log.started), phase: 'night' },
    classList: { contains: (name) => name === 'dm-black' && !room.dataset.phase },
  }
  const inspect = compileFunction('return (' + checkpoint.toString() + ')', [
    'localStorage',
    'location',
    'document',
  ])(
    {
      get length() {
        return storage.size
      },
      key: (n) => [...storage.keys()][n],
      getItem(key) {
        inspected.push(key)
        assert.match(key, /^echo\.dream\.v1\.1-[1-9]\d*$/)
        return JSON.stringify(storage.get(key))
      },
    },
    location,
    {
      querySelectorAll(selector) {
        assert.equal(
          selector,
          '.dream[data-private="true"][data-started], .dm-black[data-private="true"][data-started]',
        )
        return room.private ? [room] : []
      },
    },
  )
  const page = Object.assign(new EventEmitter(), {
    url: () => location.origin + location.pathname + location.hash,
    mainFrame: () => page,
    evaluate: (fn, args) => {
      assert.equal(fn, checkpoint)
      return inspect(args)
    },
  })
  const data = []
  const pipe = new PassThrough()
  pipe.on('data', (chunk) => {
    assert.ok(chunk.byteLength <= 32768)
    assert.doesNotMatch(chunk.toString(), /playerId|sensitive|planetId|detail|name|stop-|ticket/)
    data.push(JSON.parse(chunk))
  })
  let now = opened
  const feed = attachWindow(page, pipe, { now: () => now, interval: 0 })
  return {
    page,
    pipe,
    data,
    feed,
    room,
    location,
    inspect,
    inspected,
    storage,
    original,
    log,
    sample: async (time = log.last) => {
      now = time
      await feed.sample()
      return data.at(-1)
    },
  }
}

test('an audible Listen only follows its own one-minute linked Dream through dark and wake', async () => {
  const { log, room, inspect, inspected, sample, data, feed, pipe } = testPage()
  assert.deepEqual(inspect({ since: opened, field: true }), { invalid: true })
  let row = await sample()
  assert.equal(row.mode, 'listen')
  assert.equal(row.state, 'dreaming')
  assert.equal(row.field.length, 33)
  assert.deepEqual(row.field[0], { state: 'rest', mine: 0, refine: 0, visits: 0, watts: 525, gaps: 0 })
  assert.deepEqual([...new Set(inspected)], ['echo.dream.v1.1-1'])
  await sample()
  assert.equal(data.length, 1)
  delete room.dataset.phase
  log.last += 15000
  log.hands[9].state = 'refine'
  log.hands[15].totals.mine = 1
  log.hands[24].live = false
  row = await sample()
  assert.equal(row.field[9].state, 'refine')
  assert.equal(row.field[15].mine, 1)
  assert.equal(row.field[24].state, 'lost')
  assert.equal(row.field[24].watts, null)
  log.ended = log.last = log.until
  assert.equal((await sample()).state, 'dawn')
  room.dataset.phase = 'dawn'
  assert.equal((await sample()).state, 'dawn')
  room.dataset.phase = 'evening'
  assert.deepEqual(await sample(), { signal: 'clear' })
  feed.stop()
  assert.ok(pipe.writableEnded)
})

test('all linked rotations stay in order and wake early without changing the companion protocol', async () => {
  for (const duration of [1, 15, 30, 60, 240, 360, 480, 600, 720]) {
    const { log, room, inspect, sample, feed } = testPage(watch(duration, 128, true))
    const ordinary = inspect({ since: opened, field: true })
    assert.equal(ordinary.hands, 128)
    assert.equal('mode' in ordinary, false)
    log.hands.at(-1).state = 'visitor'
    const active = await sample()
    assert.equal(active.mode, 'work')
    assert.equal(active.field.length, 128)
    assert.equal(active.field.at(-1).state, 'visitor')
    room.dataset.phase = 'dawn'
    log.ended = log.last += 30000
    assert.equal((await sample()).state, 'stopped')
    feed.stop()
  }
})

test('never shares a public chorus, previous memory, mismatched tab, ambiguous owner or unobserved wake', async () => {
  for (const alter of [
    (d) => {
      d.room.private = false
    },
    (d) => {
      d.location.origin = 'https://example.invalid'
    },
    (d) => {
      d.location.pathname = '/elsewhere'
    },
    (d) => {
      d.location.hash = '#reach'
    },
    (d) => {
      d.room.dataset.phase = 'evening'
    },
    (d) => {
      d.room.dataset.phase = 'dawn'
      d.log.ended = d.log.last
    },
    (d) => {
      d.room.dataset.started = String(opened - 1)
      d.log.started = opened - 1
    },
  ]) {
    const d = testPage()
    alter(d)
    assert.deepEqual(await d.sample(), { signal: 'clear' })
    assert.equal(d.inspected.length, 0)
    d.feed.stop()
  }
  for (const alter of [
    (d) => {
      d.log.public = true
    },
    (d) => {
      d.log.working = 'sensitive'
    },
    (d) => {
      d.log.started += 1
    },
    (d) => {
      d.log.until += 1
    },
    (d) => {
      d.log.ended = d.log.last
    },
    (d) => {
      d.log.hands[1].playerId = '1-1'
    },
    (d) => {
      d.log.hands[0].playerId = '1-900'
    },
    (d) => {
      d.log.hands[0].totals.mine = -1
    },
    (d) => {
      d.storage.set('echo.dream.v1.1-23', d.log)
    },
    (d) => {
      d.storage.delete(d.original)
    },
  ]) {
    const d = testPage()
    alter(d)
    assert.deepEqual(await d.sample(), { signal: 'clear' })
    d.feed.stop()
  }
})

test('storage loss, a gap, and a navigation clear or end the current evidence', async () => {
  const d = testPage()
  await d.sample()
  const evaluate = d.page.evaluate
  d.page.evaluate = async () => {
    throw Error('temporary loss')
  }
  assert.deepEqual(await d.sample(), { signal: 'missing' })
  d.page.evaluate = evaluate
  assert.equal((await d.sample()).state, 'dreaming')
  d.log.suspensions++
  d.log.last += 1000
  assert.equal((await d.sample()).state, 'interrupted')
  d.storage.delete(d.original)
  assert.deepEqual(await d.sample(), { signal: 'clear' })
  d.storage.set(d.original, d.log)
  d.room.dataset.phase = 'dawn'
  d.log.ended = d.log.last
  assert.deepEqual(await d.sample(), { signal: 'clear' })
  d.feed.stop()

  const b = testPage()
  await b.sample()
  let release
  b.page.evaluate = (_fn, args) =>
    new Promise((done) => {
      release = () => done(b.inspect(args))
    })
  const pending = b.sample()
  b.page.emit('framenavigated', b.page)
  release()
  assert.deepEqual(await pending, { signal: 'clear' })
  assert.equal(b.data.length, 2)
  b.page.emit('crash')
  assert.ok(b.pipe.writableEnded)
  assert.deepEqual(b.page.eventNames(), [])
})

test('a lost viewer never closes or commands the browser and a stalled page can report only once', async () => {
  const d = testPage()
  let evaluations = 0
  let release
  d.page.evaluate = (_fn, args) => {
    evaluations++
    return new Promise((done) => {
      release = () => done(d.inspect(args))
    })
  }
  const pending = d.sample()
  await d.sample()
  assert.equal(evaluations, 1)
  d.pipe.emit('error', Error('viewer closed'))
  release()
  await pending
  assert.deepEqual(d.data, [])
  assert.deepEqual(d.page.eventNames(), [])
  d.feed.stop()
})

test('the native boundary projects only typed readings and rejects reversals, reshuffles and absurd durations', () => {
  const { inspect, feed } = testPage()
  const record = inspect({ windowWatch: true, since: opened, field: true })
  const reading = windowReading(record, opened, record.last)
  const input = { ...record, private: 'hidden', field: record.field.map((h) => ({ ...h, name: 'hidden' })) }
  assert.deepEqual(windowReading(input, opened, input.last, reading), reading)
  for (const edit of [
    (r) => {
      r.mode = 'hidden'
    },
    (r) => {
      r.mode = 'work'
    },
    (r) => {
      r.until += 100
    },
    (r) => {
      r.hands--
      r.field.pop()
    },
    (r) => {
      r.last += 3000
    },
    (r) => {
      r.field[0].watts = Infinity
    },
    (r) => {
      r.field[0].state = 'hidden'
    },
    (r) => {
      r.field[1].gaps = -1
    },
    (r) => {
      r.ended = r.until + 1
    },
  ]) {
    const copy = structuredClone(input)
    edit(copy)
    assert.equal(windowReading(copy, opened, input.last, reading), null)
  }
  feed.stop()
})
