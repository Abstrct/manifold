import test from 'node:test'
import assert from 'node:assert/strict'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'
import { webcrypto } from 'node:crypto'
import { sha256 } from '@noble/hashes/sha2'
import ts from 'typescript'
const origin = Date.UTC(2026, 11, 29, 6)
const day = 86400000
const voice = { id: '1-334', name: 'Private hand', guild: '0-1' }
const ids = ['1-170', '1-334']
const hidden = new Set([...ids, '1-352'])
const rule = (at = origin) => ({ at, hand: voice.id, guild: voice.guild })
function mind() {
  return {
    own: true,
    preview: false,
    state: { chainId: 'trial' },
    identities: ids.map((playerId, i) => ({
      playerId,
      guildId: i ? '0-1' : '0-5',
      address: 'my private address ' + i,
      wallet: 'guest',
    })),
  }
}
function job(player, kind = 'MINE', n = 1) {
  return { kind, player: '1-' + player, object: '5-' + n + '23311', start: '122', destination: 'never visible' }
}
function group(ms = 0, jobs = [job(270), job(271, 'BUILD'), job(334, 'REFINE'), job(352)], height = 200 + ms) {
  return { at: origin + ms + 10, height, jobs, partial: jobs.length === 100, waiting: 0 }
}
function library() {
  let clock = origin + 15
  const db = new Map()
  const localStorage = {
    getItem: (key) => db.get(key) ?? null,
    setItem: (key, value) => db.set(key, value),
    removeItem: (key) => db.delete(key),
  }
  const navigator = { locks: { request: async (key, opts, run) => run({}) } }
  const document = { hidden: false }
  const modules = {
    react: {},
    './orders/protocol': { CHAIN: 'trial' },
    '@noble/hashes/sha2': { sha256 },
    './hearing': { sound: {} },
  }
  for (const name of [
    'undertone-model',
    'sonify',
    'undertone-sound',
    'undertone-accent',
    'undertone-kin-model',
    'undertone-kin-store',
    'undertone-kin-sound',
  ]) {
    const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    })
    const api = {}
    compileFunction(outputText, [
      'exports',
      'require',
      'crypto',
      'navigator',
      'localStorage',
      'Date',
      'document',
    ])(
      api,
      (path) => {
        assert.ok(modules[path], path)
        return modules[path]
      },
      webcrypto,
      navigator,
      localStorage,
      class extends Date {
        static now() {
          return clock
        }
      },
      document,
    )
    modules['./' + name] = api
  }
  return {
    ...modules['./undertone-kin-model'],
    ...modules['./undertone-kin-store'],
    ...modules['./undertone-kin-sound'],
    db,
    localStorage,
    navigator,
    document,
    move: (t) => (clock = t),
  }
}
const {
  scope,
  storageKey,
  empty,
  fresh,
  impression,
  compare,
  keep,
  visible,
  restore,
  alias,
  totals,
  maxBytes,
  renderEcho,
  half,
  what,
} = library()
const owner = scope(mind(), voice)
const start = empty(owner)
const first = impression(start, group(), origin, hidden)
const one = keep(start, first)
test('only this linked guest and guild can access a kept rhythm', () => {
  assert.ok(owner)
  assert.equal(scope(mind(), voice), owner)
  for (const patch of [
    (m) => (m.preview = true),
    (m) => (m.own = false),
    (m) => (m.state.chainId = 'unknown'),
    (m) => (m.identities[1].wallet = 'other'),
    (m) => (m.identities[1].guildId = '0-5'),
    (m) => (m.identities[1].address = ''),
    (m) => m.identities.splice(1),
  ]) {
    const m = mind()
    patch(m)
    assert.equal(scope(m, voice), undefined, String(patch))
  }
  for (const patch of [
    (m) => (m.identities[0].address += '!'),
    (m) => (m.identities[0].playerId = '1-2'),
    (m) => (m.identities[1].address += '!'),
  ]) {
    const m = mind()
    patch(m)
    const other = scope(m, voice)
    assert.notEqual(other, owner)
    assert.equal(restore(JSON.stringify(one), other, origin + 20), undefined)
  }
  assert.doesNotMatch(
    storageKey(owner) + JSON.stringify(one),
    /1-170|1-334|1-270|1-271|5-123311|[Aa]ddress|[Pp]rivate|never visible/,
  )
  const personal = impression(empty(owner), group(), origin, hidden)
  assert.notEqual(personal.voices[0].tag, first.voices[0].tag)
})
test('only a newer visit and a new cycle compare. A missing service is never an observed absence', () => {
  assert.ok(fresh(rule(), voice, group(), origin + 14))
  for (const [r, g, t] of [
    [rule(), group(), origin - 1],
    [rule(), group(), origin + 50011],
    [rule(), group(299999), origin + 300010],
    [{ ...rule(), hand: '1-1' }, group(), origin + 14],
    [{ ...rule(), guild: '0-5' }, group(), origin + 14],
    [rule(), group(0, [], 0), origin + 20],
    [rule(), group(0, [job(1, 'OTHER')]), origin + 14],
    [rule(), group(0, Array(101).fill(job(1))), origin + 14],
  ])
    assert.equal(fresh(r, voice, g, t), false)
  const future = impression(one, group(1000, []), origin + 1000, hidden)
  assert.equal(
    compare(first, future).every((v) => v.band === 'unheard'),
    true,
  )
  for (const patch of [
    { height: 199 },
    { height: 200 },
    { watch: origin },
    { watch: first.at },
    { watch: future.at + 1 },
  ]) {
    assert.equal(compare(first, { ...future, ...patch }), undefined)
    assert.equal(keep(one, { ...future, ...patch }), undefined)
  }
  assert.equal(keep(start, { ...first, voices: [] }), undefined)
})
test('familiar voices change work, preserve their rhythm, and can be hidden on both pages', () => {
  const next = impression(
    one,
    group(1000, [job(334), job(270, 'BUILD'), job(270, 'BUILD', 2), job(331, 'REFINE', 3), job(352)]),
    origin + 1000,
    hidden,
  )
  const pairs = compare(first, next)
  assert.equal(pairs.length, 3)
  const both = pairs.find((v) => v.band === 'again')
  assert.equal(both.then.tone, both.now.tone)
  assert.deepEqual(both.then.work, [0, 1, 0, 0])
  assert.deepEqual(both.now.work, [2, 0, 0, 0])
  assert.ok(pairs.find((v) => v.band === 'unheard' && !v.now))
  assert.ok(pairs.find((v) => v.band === 'only' && !v.then))
  assert.deepEqual(totals(next), [2, 0, 1, 0])
  const muted = visible(keep(one, next), new Set(['1-270', '1-331']))
  assert.deepEqual(
    muted.pages.map((v) => v.voices.length),
    [1, 0],
  )
  assert.equal(compare(...muted.pages)[0].band, 'unheard')
})
test('the largest four-page view has unique aliases, a bounded three-page book, and an expiry boundary', () => {
  let book = empty(owner)
  for (let n = 0; n < 6; n++) {
    const list = Array.from({ length: 100 }, (_, i) => job(500 + 100 * n + i, 'MINE', i + 1))
    const page = impression(book, group(n * day, list), origin + n * day, hidden)
    const voices = book.pages.concat([page]).flatMap((v) => v.voices)
    assert.equal(new Set(voices.map((v) => v.tone)).size, voices.length)
    assert.equal(new Set(voices.map((v) => alias(v.tone))).size, voices.length)
    book = keep(book, page)
    assert.equal(book.pages.length, Math.min(3, n + 1))
    assert.ok(JSON.stringify(book).length <= maxBytes)
  }
  const raw = JSON.stringify(book)
  assert.equal(restore(raw, owner, origin + 17 * day + 10).pages.length, 2)
  assert.equal(restore(raw, owner, origin + 19 * day + 10).pages.length, 0)
})
test('malformed records do not become aliases, clocks or apparent returns', () => {
  const latest = impression(one, group(1000), origin + 1000, hidden)
  const saved = keep(one, latest)
  for (const mutate of [
    (a) => (a.v = 2),
    (a) => (a.salt = ''),
    (a) => (a.scope = 'another'),
    (a) => (a.pages.length = 0),
    (a) => (a.pages[0].watch = latest.at + 1),
    (a) => (a.pages[1].at = latest.at + 500),
    (a) => (a.pages[0].height = latest.height),
    (a) => (a.pages[0].voices[0].extra = 'private'),
    (a) => (a.pages[0].voices[1].tone = a.pages[0].voices[0].tone),
    (a) => (a.pages[1].voices[0].tag = a.pages[0].voices[1].tag),
    (a) => (a.pages[1].voices[0].work = [0, 0, 0, 0]),
    (a) => (a.pages[1].voices[0].work = [100, 0, 0, 0]),
    (a) => (a.pages[1].voices[0].work = [-1, 1, 0, 0]),
  ]) {
    const a = structuredClone(saved)
    mutate(a)
    assert.equal(restore(JSON.stringify(a), owner, latest.at + 5), undefined, String(mutate))
  }
  assert.equal(restore('[', owner, latest.at + 5), undefined)
  assert.equal(restore('0'.repeat(maxBytes + 1), owner, latest.at + 5), undefined)
})
test('explicit Keep honors aborted, stale, hidden, changed, busy and forgotten local memories', async () => {
  const { revise, readBook, db, navigator, document, move, localStorage } = library()
  const save = { rule: rule(), voice, group: group(), hidden }
  const yes = () => true
  assert.equal(db.size, 0)
  assert.match(await revise(owner, null, () => false, save), /passed/)
  document.hidden = true
  assert.match(await revise(owner, null, yes, save), /passed/)
  document.hidden = false
  assert.equal(db.size, 0)
  assert.match(await revise(owner, null, yes, save), /kept/)
  const raw = readBook(owner)
  assert.match(await revise(owner, raw, yes, save), /later watch/)
  assert.equal(readBook(owner), raw)
  const second = { ...save, rule: rule(origin + 2000), group: group(2000) }
  move(origin + 2015)
  assert.match(await revise(owner, raw, yes), /Forgotten/)
  assert.match(await revise(owner, raw, yes, second), /changed/)
  assert.equal(db.size, 0)
  move(origin + 301000)
  assert.match(await revise(owner, null, yes, second), /passed/)
  move(origin + 2015)
  localStorage.setItem(storageKey(owner), '{')
  assert.match(await revise(owner, '{', yes, second), /unreadable|can’t read/)
  await revise(owner, '{', yes)
  let release,
    alive = true
  navigator.locks.request = (_, opts, fn) => new Promise((resolve) => (release = () => resolve(fn({}))))
  const pending = revise(owner, null, () => alive, second)
  alive = false
  release()
  assert.match(await pending, /passed/)
  assert.equal(db.size, 0)
  navigator.locks.request = (_, opts, fn) => fn(null)
  assert.match(await revise(owner, null, yes, second), /changed/)
  navigator.locks = undefined
  assert.match(await revise(owner, null, yes, second), /browser/)
  localStorage.getItem = () => {
    throw Error('private')
  }
  assert.equal(readBook(owner), undefined)
  assert.match(await revise(owner, null, yes, second), /browser/)
})
test('then and now have different bearings and a stable five-tap rhythm. Unheard leaves a real gap even in mono', () => {
  const active = { tone: 173, then: [0, 1, 0, 0], now: [0, 0, 0, 1] }
  const [l, r] = renderEcho(active, 1)
  const midpoint = Math.round(half(active) * 32000)
  const sum = (a) => a.reduce((sum, v) => sum + v * v, 0)
  assert.ok(sum(l.slice(0, midpoint)) > 4 * sum(r.slice(0, midpoint)))
  assert.ok(sum(r.slice(midpoint)) > 4 * sum(l.slice(midpoint)))
  const [m, s] = renderEcho(active, 0)
  assert.ok(m.every((v, i) => Math.abs(v - s[i]) < 1e-7))
  assert.deepEqual(m.slice(9500, 42500), m.slice(midpoint + 9500, midpoint + 42500))
  const [gone] = renderEcho({ ...active, now: undefined }, 0)
  assert.equal(sum(gone.slice(midpoint + 9200)), 0)
  assert.ok(sum(gone.slice(midpoint, midpoint + 9200)) > 0)
  assert.match(what({ ...active, now: undefined }, half(active) + 0.8).label, /unheard/)
  assert.match(what(active, 1.81).label, /Stone/)
  assert.match(what(active, half(active) + 2.5).label, /Engine/)
})
