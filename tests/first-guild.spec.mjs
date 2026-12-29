import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'
import { firstGuildWorld as world } from './first-guild-fixture.mjs'

const modules = { react: {}, './network': { LCD: 'never.invalid' }, './orders/protocol': { CHAIN: 'trial' } }
for (const name of [
  'energy-path',
  'ore-memory',
  'last-ore',
  'first-gram-model',
  'undertone-model',
  'first-guild-model',
  'sonify',
  'inside-lens',
]) {
  const source = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(outputText, ['exports', 'require'])(api, (path) => {
    assert.ok(modules[path], path)
    return modules[path]
  })
  modules['./' + name] = api
}
const { invitation, listenHome, parallel, anchor } = modules['./first-guild-model']
const { sceneFor } = modules['./inside-lens']
const id = '1-2',
  now = world().now
const newer = { now: now + 10000, height: 251 }
const events = ({ m }) => ({ p: m.state.bodies[id], job: m.tasks[id], i: m.identities[1] })

test('the invitation follows one real local turn and honors a held hand', () => {
  const b = world()
  const trip = invitation(b, now)
  assert.equal(trip.voice.id, id)
  assert.equal(trip.kind, 'mine')
  assert.equal(JSON.stringify(trip).includes('never-copy-this'), false)
  assert.equal(JSON.stringify(trip).includes('attempts'), false)
  assert.equal(invitation(world({ kind: 'refine' }), now).kind, 'refine')
  assert.equal(invitation(world({ focus: id }), now).voice.name, 'Thorn')
  assert.equal(invitation(world({ focus: '1-1' }), now), undefined)
  assert.equal(invitation(world({ count: 7 }), now), undefined)
  assert.equal(invitation(world({ count: 1, active: 0 }), now).voice.name, 'Wren')
  assert.equal(invitation(world({ count: 6 }), now).voice.name, 'Thorn')
  assert.equal(invitation(world({ credit: true }), now), undefined)
  const rejects = [
    (b) => (b.m.preview = true),
    (b) => (b.m.own = false),
    (b) => (b.m.state.chainId = 'unknown'),
    (b) => (b.m.state.bodyStatus[id] = 'stale'),
    (b) => (b.m.state.time = ''),
    (b) => (b.m.conductor.shift.active = true),
    (b) => (b.attention.hollow = true),
    (b) => (b.attention.sense = 'touch'),
    (b) => (b.hands[0].status = 'visitor'),
    (b) => (b.hands[1].status = 'strained'),
    (_, { p }) => (p.inventoryVerified = false),
    (_, { p }) => (p.powerVerified = false),
    (_, { p }) => p.height--,
    (_, { p }) => (p.observedAt = now - 105000),
    (_, { p }) => (p.mine.progress = 3),
    (_, { p }) => (p.mine.online = false),
    (_, { p }) => (p.mine.structId = '5-121'),
    (_, { p }) => (p.structs[0].online = false),
    (_, { job }) => (job.owner.id = '1-1'),
    (_, { job }) => (job.owner.planetId = '2-8'),
    (_, { job }) => (job.name = 'Listening for a response'),
    (_, { i }) => (i.wallet = 'other'),
    (_, { i }) => (i.guildId = '0-5'),
  ]
  for (const reject of rejects) {
    const hand = world()
    reject(hand, events(hand))
    assert.equal(invitation(hand, now), undefined, String(reject))
  }
})
test('a working hand goes quiet before a fresh, locked credit arrives. Unmatched yields stay unknown', () => {
  for (const kind of ['mine', 'refine']) {
    const required = kind === 'mine' ? 3 : 6
    for (let step = 0; step < required; step++) {
      const start = world({ kind, step })
      const trip = invitation(start, now)
      assert.equal(listenHome(trip, start, now), trip)
      const b = world({ kind, step, wait: true, ...newer })
      const waiting = listenHome(trip, b, b.now)
      assert.equal(waiting.state, 'waiting')
      assert.equal(waiting.credit, undefined)
      assert.equal(listenHome(waiting, b, b.now), waiting)
      const seen = world({ kind, step, now: now + 20000, height: 252, credit: true })
      const result = listenHome(waiting, seen, seen.now)
      assert.equal(result.state, 'credited')
      assert.equal(result.credit.gain, step === required - 1)
      assert.equal(result.credit.at, seen.now - 500)
      assert.equal(listenHome(result, b, now), result)
      const none = world({ kind, step, ...newer, credit: true, noGain: true })
      assert.equal(listenHome(trip, none, none.now).credit.gain, false)
    }
  }
})
test('a distant pair cannot prove a gain. A fresh predecessor in the room can', () => {
  const trip = invitation(world({ kind: 'refine', step: 5 }), now)
  const waiting = world({ kind: 'refine', step: 5, now: now + 260000, height: 272 })
  const paid = world({ kind: 'refine', step: 5, now: now + 280000, height: 275, credit: true })
  assert.equal(listenHome(trip, paid, paid.now).credit.gain, false)
  const next = listenHome(trip, waiting, waiting.now)
  assert.equal(listenHome(next, paid, paid.now).credit.gain, true)
})
test('a new guild, home, rig, window, stale cycle, missing evidence or pre-visit reading cannot stand in', () => {
  const trip = invitation(world(), now)
  for (const mutate of [
    (b) => (b.m.own = false),
    (b) => (b.m.state.bodyStatus[id] = 'lost'),
    (b) => (b.m.identities[0].playerId = '1-99'),
    (b) => b.m.identities.splice(1),
    (b) => (b.m.state.chainId = 'elsewhere'),
    (_, { i }) => (i.guildId = '0-5'),
    (_, { p }) => (p.guildId = '0-5'),
    (_, { p }) => (p.planetId = '2-99'),
    (_, { p }) => (p.mine.structId = p.structs[0].id = '5-200'),
    (_, { p }) => (p.mine.solvedToday = false),
    (_, { p }) => (p.mine.progress = 0),
    (_, { p }) => (p.inventoryVerified = false),
    (_, { p }) => (p.productionHeight = 250),
    (_, { p }) => (p.observedAt = now),
    (_, { p }) => (p.observedAt = now - 1),
    (_, { p }) => (p.observedAt = now + 10100),
  ]) {
    const b = world({ ...newer, credit: true })
    mutate(b, events(b))
    assert.equal(listenHome(trip, b, b.now).credit, undefined, String(mutate))
  }
  const next = world({ now: now + 86400000, height: 302, credit: true })
  assert.equal(listenHome(trip, next, next.now).state, 'ended')
  const lost = world({ ...newer, credit: true })
  lost.m.state.bodyStatus[id] = 'stale'
  const faded = listenHome(trip, lost, lost.now)
  assert.equal(faded.state, 'faint')
  lost.m.state.bodyStatus[id] = 'live'
  assert.equal(listenHome(faded, lost, lost.now).state, 'credited')
})
test('a paired turn can fall quiet or slip out of reach independently of the guild sample', () => {
  const trip = invitation(world(), now)
  const voice = trip.voice
  const jobs = ['1-1', '1-2', '1-5', '1-6', '1-6', '1-7'].map((player, i) => ({
    player,
    object: '5-' + (57 + i),
    kind: i === 5 ? 'REFINE' : 'MINE',
    start: '100',
  }))
  const { beyond } = modules['./undertone-model'].divide({ jobs }, new Set(['1-1', '1-2']), new Set(['1-5']))
  assert.equal(parallel(trip, voice, beyond).peers, 1)
  assert.equal(parallel(trip, voice, beyond).local.MINE, 1)
  assert.equal(parallel(trip, voice, []).peers, 0)
  assert.equal(parallel(trip, voice).peers, undefined)
  assert.equal(parallel(trip, { ...voice, guild: '0-5' }, beyond), undefined)
  assert.equal(parallel(trip, { ...voice, id: '1-1' }, beyond), undefined)
  assert.equal(parallel(trip, undefined, beyond), undefined)
  const wait = listenHome(trip, world({ ...newer, wait: true }), newer.now)
  assert.equal(parallel(wait, voice, beyond).local.MINE, 0)
  const faint = listenHome(trip, world(), now + 120000)
  assert.equal(parallel(faint, voice, beyond).local, undefined)
  const receipt = listenHome(trip, world({ ...newer, credit: true }), newer.now)
  assert.equal(parallel(receipt, voice, beyond).local.MINE, 0)
  assert.equal(parallel(receipt, voice, beyond).peers, 1)
})
test('mobile, landscape and wide invitations leave every fingertip clear', () => {
  for (const [w, h] of [
    [320, 480],
    [320, 568],
    [320, 650],
    [360, 640],
    [390, 844],
    [568, 320],
    [772, 370],
    [768, 1024],
    [1440, 900],
  ]) {
    for (let count = 1; count <= 6; count++) {
      const { hands } = world({ count })
      const scene = sceneFor(w, h, hands, 'whole', undefined, true)
      for (const carrying of [false, true]) {
        const pos = anchor(scene, carrying)
        if (carrying && !pos) continue
        assert.ok(pos, [w, h, count, carrying].join('/'))
        const { left: x, top: y, width } = pos
        assert.ok(x > 0 && x + width < w && y >= 50 && y + 44 < h)
        assert.ok(!carrying || h < 550 || y >= 110)
        assert.ok(
          Math.hypot(
            Math.max(x - scene.cx, scene.cx - x - width, 0),
            Math.max(y - scene.cy, scene.cy - y - 44, 0),
          ) >= Math.max(30, scene.radius * 0.21),
        )
        for (const mark of [...scene.hands, scene.next])
          assert.ok(
            Math.hypot(Math.max(x - mark.x, mark.x - x - width, 0), Math.max(y - mark.y, mark.y - y - 44, 0)) >=
              24,
          )
      }
    }
  }
})
