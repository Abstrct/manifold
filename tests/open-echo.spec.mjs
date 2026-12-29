// The process, clock, frame and every signal are simulated. Never open a
// launcher, start an assertion or touch a player installation in these tests.
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { installMacAwake } from '../scripts/open-echo.mjs'

async function simulated() {
  let request
  let now = 1_800_000_000_000
  const timers = new Set()
  const children = [],
    notices = [],
    drops = []
  const frame = { url: () => 'http://127.0.0.1:5173/#dream' }
  const page = Object.assign(new EventEmitter(), {
    mainFrame: () => frame,
    async exposeBinding(name, run) {
      assert.equal(name, 'manifoldAwake')
      request = (until, ticket, check, source = frame) => run({ frame: source }, until, ticket, check)
    },
    async evaluate(_, detail) {
      drops.push(detail)
    },
  })
  const ctx = new EventEmitter()
  await installMacAwake(page, ctx, {
    now: () => now,
    later(fn, ms) {
      const timer = { fn, at: now + ms }
      timers.add(timer)
      return timer
    },
    cancel: (timer) => timers.delete(timer),
    warn: (text) => notices.push(text),
    launch(path, args, options) {
      const child = Object.assign(new EventEmitter(), {
        path,
        args,
        options,
        exitCode: null,
        signalCode: null,
        killed: false,
        stderr: new EventEmitter(),
        end(code = 1) {
          this.exitCode = code
          this.emit('exit', code)
        },
        kill() {
          this.killed = true
          this.signalCode = 'SIGTERM'
          this.emit('exit', null, 'SIGTERM')
        },
      })
      children.push(child)
      return child
    },
  })
  function advance(ms) {
    const end = now + ms
    for (;;) {
      const next = [...timers].sort((a, b) => a.at - b.at)[0]
      if (!next || next.at > end) break
      now = next.at
      timers.delete(next)
      next.fn()
    }
    now = end
  }
  return { page, ctx, frame, request, children, notices, drops, timers, advance, until: now + 60_000 }
}

test('successful spawn followed by a 6 ms denial is never reported as an awake Mac', async () => {
  for (const failure of ['exit', 'stderr', 'error', 'timeout']) {
    const h = await simulated()
    const grant = h.request(h.until, 7)
    const [child] = h.children
    assert.equal(child.path, '/usr/bin/caffeinate')
    assert.deepEqual(child.args, ['-i', '-t', '60', '-w', String(process.pid)])
    if (failure !== 'timeout') child.emit('spawn')
    h.advance(6)
    if (failure === 'exit') child.end(1)
    if (failure === 'stderr') child.stderr.emit('data', 'private error')
    if (failure === 'error') child.emit('error', Error('private error'))
    h.advance(5500)
    assert.equal(await grant, false)
    assert.equal(await h.request(h.until, 7, true), false)
    assert.equal(h.children.length, 1)
    assert.equal(h.notices.length, 1)
    assert.match(h.notices[0], /Keep Mac awake/)
    assert.doesNotMatch(h.notices[0], /private/)
    assert.equal(h.timers.size, 0)
    assert.deepEqual(h.drops, [])
  }
})

test('a live hold stays scoped to one child and one time, with no retries after loss', async () => {
  const h = await simulated()
  const grant = h.request(h.until, 12)
  const [child] = h.children
  child.emit('spawn')
  h.advance(500)
  assert.equal(await h.request(h.until, 12, true), false)
  h.advance(100)
  assert.equal(await grant, true)
  assert.equal(await h.request(h.until, 12, true), true)
  assert.equal(await h.request(h.until, 12), true)
  assert.equal(await h.request(h.until, 13), false)
  assert.equal(await h.request(0, 13), false)
  assert.equal(await h.request(h.until + 1000, 12), false)
  assert.equal(child.killed, false)
  child.end(0)
  assert.deepEqual(h.drops, [{ ticket: 12, until: h.until }])
  assert.equal(h.notices.length, 1)
  assert.equal(await h.request(h.until, 12, true), false)
  assert.equal(h.children.length, 1)
  assert.equal(h.timers.size, 0)
})

test('a stale assertion cannot release a newer one or leave a delayed success behind', async () => {
  const h = await simulated()
  const old = h.request(h.until, 1)
  h.children[0].emit('spawn')
  assert.equal(await h.request(0, 1), true)
  assert.equal(await old, false)
  const current = h.request(h.until, 2)
  h.children[1].emit('spawn')
  h.advance(700)
  h.children[0].emit('error', Error('late'))
  assert.equal(await h.request(0, 1), false)
  assert.equal(await current, true)
  assert.equal(h.children[1].killed, false)
  h.advance(60_000)
  assert.ok(h.children.every((c) => c.killed))
  assert.deepEqual(h.drops, [])
  assert.deepEqual(h.notices, [])
  assert.equal(h.timers.size, 0)
})

test('only a bounded main-frame request can affect sleep. Exit, crash and navigation release the hold', async () => {
  for (const cause of ['close', 'crash', 'navigation', 'context', 'wake']) {
    const h = await simulated()
    for (const value of [null, '0', -1, h.until + 43_200_000, NaN, h.until + 0.25, 1n]) {
      assert.equal(await h.request(value, 19), false)
    }
    assert.equal(await h.request(h.until, -5), false)
    assert.equal(await h.request(h.until, 19, false, { url: h.frame.url }), false)
    const local = h.frame.url
    h.frame.url = () => 'https://example.invalid/#dream'
    assert.equal(await h.request(h.until, 19), false)
    h.frame.url = local
    assert.equal(h.children.length, 0)
    const grant = h.request(h.until, 19)
    const [child] = h.children
    child.emit('spawn')
    h.advance(900)
    assert.equal(await grant, true)
    h.page.emit('framenavigated', {})
    assert.equal(child.killed, false)
    if (cause === 'navigation') h.page.emit('framenavigated', h.frame)
    else if (cause === 'context') h.ctx.emit('close')
    else if (cause === 'wake') await h.request(0, 19)
    else h.page.emit(cause)
    assert.equal(child.killed, true)
    assert.equal(h.timers.size, 0)
    assert.equal(h.drops.length, cause === 'navigation' ? 1 : 0)
  }
})
