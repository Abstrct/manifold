import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileFunction } from 'node:vm'
import ts from 'typescript'

function load(file, deps = {}) {
  const text = readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8')
  const entry = ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const api = {}
  compileFunction(entry.outputText, ['exports', 'require'])(api, (name) => {
    assert.ok(Object.hasOwn(deps, name), 'Unexpected dependency ' + name)
    return deps[name]
  })
  return api
}

import { room } from './public-room.mjs'
const sonify = load('sonify')
const tend = load('tend', {
  './sonify': sonify,
  './shifts': load('shifts'),
  './will': {
    maxHands: 128,
    embody: (s, ring, h, bounds) => ({ plan: { frames: s.build ? bounds.frames : 0 } }),
  },
  './model': { read: () => 'linked' },
  './orders/protocol': { CHAIN: 'trial' },
  './conductor': {
    canInstinct: (m) => !m.delayed,
    productionLimit: () => 4,
    projectInstinct: (m, plan) =>
      m.rows.map((r) => ({
        ...r,
        assemblyReady: plan.frames === 1 && r.canBuild,
        ...(plan.frames === 1 && r.proposal ? { phase: 'ready', care: r.proposal } : {}),
      })),
  },
})
const { drawBreath } = load('tend-ear', { './sonify': sonify, './tend': tend, './hearing': {} })
const { palm, canRelease, sweep, expire } = tend
const now = 1000000
function field(n = 33) {
  const hands = Array.from({ length: n }, (_, slot) => {
    const id = '1-' + (slot + 1)
    const body = {
      id,
      planetId: '2-' + slot,
      fleetId: '9-' + slot,
      load: 75,
      capacity: 1750,
      observedAt: now,
      powerVerified: true,
      mine: { online: slot % 3 === 0 },
      refine: { online: slot % 3 === 1 },
      structs: [{ id: '5-' + slot, online: slot % 3 !== 2, built: true }],
    }
    return { id, body, slot, name: 'hand ' + slot }
  })
  const rows = hands.map((h, i) => ({
    id: h.id,
    fresh: true,
    phase: 'ready',
    eligible: ['mine', 'refine', undefined][i % 3],
    canBuild: i % 3 === 2,
  }))
  return {
    linked: true,
    hands,
    self: { build: true },
    choice: { plan: { workers: 4, frames: 9, minutes: 120, reserve: 0, patrols: 8, rest: true } },
    m: {
      own: true,
      identities: hands.map((h) => ({ playerId: h.id })),
      state: {
        chainId: 'trial',
        bodies: Object.fromEntries(hands.map((h) => [h.id, h.body])),
        bodyStatus: Object.fromEntries(hands.map((h) => [h.id, 'live'])),
      },
      rows,
      conductor: { options: { workers: 8, reserve: 100 }, current: () => ({ active: false }), rows },
      afterTurn: {},
      sortie: {},
    },
  }
}
test('One sweep keeps the reserve, at most two workers and every fleet at home', () => {
  const b = field(),
    view = palm(b, false, now)
  assert.equal(view.reason, '')
  assert.deepEqual(view.plan, { minutes: 30, workers: 2, reserve: 575, patrols: 0, frames: 0, rest: false })
  assert.equal(view.moving.length, 22)
  assert.equal(view.lines.length, 33)
  assert.deepEqual(
    view.lines.map((l) => l.phase),
    view.lines.map((l) => l.phase).sort((a, b) => a - b),
  )
  assert.equal(canRelease(view, view, true, sweep - 1), false)
  assert.equal(canRelease(view, view, true, sweep), true)
  assert.equal(canRelease(view, view, true, expire), false)
  assert.equal(canRelease(view, view, false, sweep), false)
  b.m.conductor.options.reserve = 1125
  b.choice.plan.workers = 1
  const next = palm(b, true, now)
  assert.equal(next.moving.length, 33)
  assert.deepEqual(next.plan, { minutes: 30, workers: 1, reserve: 1125, patrols: 0, frames: 1, rest: false })
  b.self.build = false
  assert.equal(palm(b, true, now).plan.frames, 0)
})
test('A single changed hand, budget or invitation to work cancels release across the whole field', () => {
  for (const change of [
    (b) => (b.hands[3].body.planetId = '2-100'),
    (b) => (b.hands[5].body.structs[0].online = true),
    (b) => (b.hands[1].body.observedAt = now - 75000),
    (b) => (b.hands[1].body.observedAt = now + 10),
    (b) => (b.hands[1].body.visitor = '9-700'),
    (b) => (b.hands[1].body.powerVerified = false),
    (b) => (b.hands[1].body.load = 1751),
    (b) => (b.m.rows[5].fresh = false),
    (b) => b.m.identities.pop(),
    (b) => b.m.identities.reverse(),
    (b) => (b.m.state.bodyStatus['1-2'] = 'lost'),
    (b) => (b.m.preview = true),
    (b) => (b.m.state.chainId = 'elsewhere'),
    (b) => (b.m.sortie.activeId = '1-2'),
    (b) => (b.m.afterTurn.active = true),
    (b) => (b.m.conductor.active = true),
    (b) => (b.m.conductor.current = () => ({ active: true })),
    (b) => (b.choice.observeOnly = true),
    (b) => (b.m.delayed = true),
    (b) => (b.m.own = false),
    (b) => (b.m.conductor.options.reserve = 900),
  ]) {
    const b = field(),
      v = palm(b, false, now)
    change(b)
    assert.equal(canRelease(v, palm(b, false, now), true, sweep), false, String(change))
  }
  const b = field(),
    v = palm(b, false, now)
  assert.equal(canRelease(v, palm(b, true, now), true, sweep), false)
  b.linked = false
  const publicField = palm(b, true, now)
  assert.equal(canRelease(publicField, publicField, true, sweep), false)
  assert.ok(palm(field(129), true, now).reason)
})
test('A rig under construction remains visible between placing the frame and the assembly turn', () => {
  const b = field(4)
  b.m.conductor.active = true
  b.m.rows[3] = { id: '1-4', fresh: true, phase: 'quiet', forming: ['Ore Extractor · 17 cycles'] }
  const v = palm(b, false, now)
  assert.equal(v.owned.length, 0)
  assert.deepEqual(v.forming, ['hand 3 · Ore Extractor · 17 cycles'])
  assert.equal(v.lines.find((l) => l.slot === 3).motion, 'frame')
  assert.ok(v.busy)
  assert.equal(canRelease(v, v, true, sweep), false)
  b.m.rows[3].fresh = false
  assert.deepEqual(palm(b, false, now).forming, [])
})
function landed() {
  const b = field(2)
  const child = b.hands[1]
  child.name = 'Moth'
  const p = child.body
  p.deadline = now / 1000 + 1200
  b.m.rows = b.hands.map((h) => ({ id: h.id, p: h.body, fresh: true, phase: 'quiet', margin: 700 }))
  b.m.rows[1].proposal = {
    kind: 'frame',
    key: 'mine',
    world: p.planetId,
    fleet: p.fleetId,
    deadline: p.deadline,
    slot: 0,
    buffer: 575,
    typeId: 14,
  }
  return b
}
test('A possible new frame stays out of the sweep and requires its own explicit grant', () => {
  const b = landed()
  const before = palm(b, false, now)
  assert.match(before.reason, /Moth could start an extractor/)
  assert.match(before.reason, /Allow one frame/i)
  assert.equal(before.frames[0].slot, 1)
  assert.equal(before.plan.frames, 0)
  assert.equal(before.moving.length, 0)
  assert.equal(before.lines.find((l) => l.slot === 1).motion, 'still')
  assert.equal(canRelease(before, before, true, sweep), false)
  const after = palm(b, true, now)
  assert.equal(after.plan.frames, 1)
  assert.equal(after.moving[0].motion, 'frame')
  assert.equal(after.reason, '')
  assert.equal(canRelease(before, after, true, sweep), false)
  assert.equal(canRelease(after, after, true, sweep), true)
  b.m.rows[1].proposal = { ...b.m.rows[1].proposal, slot: 1 }
  assert.equal(canRelease(after, palm(b, true, now), true, sweep), false)
})
test('Tend suggests no new frame from missing, blocked or already occupied hands', () => {
  for (const change of [
    (b) => (b.self.build = false),
    (b) => (b.m.delayed = true),
    (b) => (b.m.rows[0].eligible = 'mine'),
    (b) => (b.m.rows[1].margin = 499),
    (b) => (b.m.rows[1].fresh = false),
    (b) => b.m.rows[1].proposal.deadline++,
    (b) => (b.m.rows[1].proposal.kind = 'rest'),
    (b) => (b.m.rows[1].proposal.world = '2-42'),
    (b) => (b.m.rows[1].proposal.fleet = '9-42'),
    (b) => (b.m.rows[1].p = { ...b.hands[1].body }),
    (b) => (b.hands[0].body.visitor = '9-2'),
    (b) => (b.m.conductor.active = true),
    (b) => (b.m.afterTurn.active = true),
    (b) => (b.choice.observeOnly = true),
    (b) => (b.linked = false),
  ]) {
    const b = landed()
    change(b)
    assert.equal(palm(b, false, now).hint, '', String(change))
  }
  const b = landed()
  const d = new Date(now)
  const at = d.getHours() * 60 + d.getMinutes()
  b.m.conductor.shift = { plan: { from: at, to: (at + 10) % 1440, assembly: false } }
  assert.equal(palm(b, false, now).hint, '')
  b.m.conductor.shift.plan.assembly = true
  assert.ok(palm(b, false, now).hint)
})
test('The contact noise travels with the rim, folds to mono and stays under its peak limit even at 128', () => {
  for (const [n, width] of [
    [1, 1],
    [33, 0],
    [128, 1],
  ]) {
    const [l, r] = drawBreath(palm(field(n), true, now).lines, width)
    assert.equal(l.length, r.length)
    assert.equal(l.length, (sonify.sampleRate * sweep) / 1000)
    assert.equal(
      l.some((v, i) => v !== r[i]),
      width > 0,
    )
    for (const ear of [l, r]) {
      assert.ok(ear.some((v) => Math.abs(v) > 0.01))
      assert.ok(ear.every((v) => Number.isFinite(v) && Math.abs(v) < 0.43))
    }
  }
})
test('Tend lets a witness hold through the answer, interrupt it and leave again without giving a duty', async (t) => {
  const { p, errors } = await room(t)
  const button = (name) => p.getByRole('button', { name, exact: true })
  const key = (k) => p.keyboard.press(k)
  const status = p.locator('.td-cue')
  await key('i')
  await p.locator('.inc-present').waitFor()
  await key('t')
  await button('Hold to practice').waitFor()
  assert.equal(await p.locator('.td-ring > g').count(), 33)
  assert.equal(await button('Hold to tend').count(), 0)
  for (const [width, height] of [
    [320, 580],
    [390, 844],
    [844, 390],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(90)
    assert.ok(
      await p
        .locator('.td-scene')
        .evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth &&
            [...el.querySelectorAll('button')].every((k) => k.getBoundingClientRect().right <= innerWidth + 1),
        ),
    )
  }
  await key('Space')
  assert.match(await status.innerText(), /No new watch/)
  await p.keyboard.down('Space')
  await p.evaluate(() => window.dispatchEvent(new Event('blur')))
  await p.keyboard.up('Space')
  assert.match(await status.innerText(), /No new watch/)
  await p.keyboard.down('Space')
  await status.filter({ hasText: 'Release now.' }).waitFor({ timeout: 6500 })
  await p.keyboard.up('Space')
  await status.filter({ hasText: 'A rehearsal only.' }).waitFor()
  await button('Hear the sweep').click()
  await button('Let go').waitFor()
  await key('m')
  await button('Hear the sweep').waitFor()
  await key('Escape')
  await p.locator('.td').waitFor({ state: 'detached' })
  await key('3')
  await button('Tend').click()
  await button('Leave Tend').tap()
  await p.locator('.td').waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
})
