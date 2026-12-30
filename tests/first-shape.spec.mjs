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
const sound = load('name-call')
const { projectName } = load('name-eye', { './name-call': sound })

test('four formants keep the same shape and tactile spacing after a name is normalized', () => {
  const a = sound.ripples(' Écho-1 ')
  const b = sound.ripples('E\u0301cho-1')
  assert.deepEqual(a, b)
  assert.notDeepEqual(a, sound.ripples('Écho-2'))
  assert.notDeepEqual(a, sound.ripples('Écoh-1'))
  for (const name of ['River', 'River-1229', 'Rain-1229', '光点星', '𝛙'.repeat(40)]) {
    const parts = sound.ripples(name)
    const taps = sound.callTaps(name)
    const samples = sound.callSamples(name, 32000)
    assert.equal(samples.length, Math.ceil(32000 * sound.callLength(parts)))
    assert.ok(samples.every((v) => Number.isFinite(v) && Math.abs(v) <= 0.42))
    assert.equal(taps.length, 7)
    assert.ok(taps.every((v) => Number.isSafeInteger(v) && v > 0))
    for (let i = 0; i < 4; i++) {
      const ms = taps.slice(0, i * 2).reduce((a, b) => a + b, 0)
      assert.ok(Math.abs(ms / 1000 - parts[i].at) < 0.001)
      assert.ok(samples.slice(ms * 32, (ms + 52) * 32).some((v) => Math.abs(v) > 0.065))
      const project = projectName(parts, 4.5, parts[i].at, false)
      for (let j = 0; j < 10; j++) assert.ok(Object.values(project(j * 0.3, j / 4 - 1)).every(Number.isFinite))
    }
  }
})

test('I can audition a name and go back to every hand without enrolling', async (t) => {
  const { p, errors } = await room(t)
  await p.keyboard.press('i')
  const btn = (name) => p.getByRole('button', { name, exact: true })
  await btn('Awaken my own mind').tap()
  const input = p.getByLabel('Designation')
  await input.waitFor()
  assert.equal(new URL(p.url()).hash, '#life')
  assert.ok(await btn('Give my voice a shape').isDisabled())
  const label = 'W'.repeat(20)
  await input.fill(label)
  assert.equal(await p.locator('.fo-print span').innerText(), label)
  for (const [width, height] of [
    [320, 568],
    [844, 390],
    [1520, 940],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(100)
    assert.ok(await p.locator('.life-dialog').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  }
  await input.fill('River-1229')
  assert.equal(await p.evaluate(() => window.played), 0)
  await btn('Hear this name').click()
  await p.waitForFunction(() => window.played > 0)
  assert.deepEqual(await p.evaluate(() => window.taps.at(-1)), sound.callTaps('River-1229'))
  await btn('Observe the 33').click()
  await p
    .locator('.inc h1')
    .filter({ hasText: /all at once/ })
    .waitFor()
  await p.keyboard.press('ArrowUp')
  await p.keyboard.press('n')
  await p.waitForFunction(() => window.taps.some((x) => x.length === 7))
  assert.equal(await p.evaluate(() => localStorage.getItem('echo.active')), null)
  assert.deepEqual(errors, [])
})

test('a small screen keeps the public name deliberate and returns me to the room I left', async (t) => {
  const { p, errors } = await room(t)
  const btn = (name) => p.getByRole('button', { name, exact: typeof name === 'string' })
  await p.setViewportSize({ width: 320, height: 568 })
  // Make Awaken genuinely available. Every other request remains intercepted
  // by room(), which records a failure for any write or missing local file.
  await p.route('**/structs/guild/*', (r) => {
    const id = new URL(r.request().url()).pathname.split('/').at(-1)
    return r.fulfill({ json: { Guild: { id, entrySubstationId: '4-9' } } })
  })
  await p.route('**/structs/substation/4-9', (r) =>
    r.fulfill({
      json: {
        Substation: { id: '4-9', deletion_pending: false },
        gridAttributes: {
          capacity: 100000000,
          load: 0,
          connectionCount: 9,
          connectionCapacityMaximum: 0,
          connectionCapacity: 10000000,
        },
      },
    }),
  )
  await p.keyboard.press('i')
  await btn('Awaken my own mind').tap()
  const name = p.getByLabel('Designation')
  await name.fill('Harbor')
  await p.locator('.life-dialog .primary:enabled').waitFor()
  const note = p.getByText(/permanent public record/)
  assert.equal(await name.getAttribute('aria-describedby'), await note.getAttribute('id'))
  assert.ok(await note.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight))
  await name.press('Enter')
  assert.ok(await btn(/SN Corp/).evaluate((el) => el === document.activeElement))
  const wake = p.getByRole('dialog', { name: 'First life' }).getByRole('button', { name: 'Awaken', exact: true })
  assert.ok(await wake.isEnabled())
  assert.ok(await wake.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight))
  assert.ok(
    await btn(/SN Corp/).evaluate((el) =>
      document.getElementById(el.getAttribute('aria-describedby'))?.textContent.includes('9,000 W'),
    ),
  )
  await btn('Learn my sounds').tap()
  await btn('Close sound guide').waitFor()
  await p.keyboard.press('Escape')
  await btn('Close sound guide').waitFor({ state: 'detached' })
  assert.equal(await name.inputValue(), 'Harbor')
  await p.keyboard.press('Escape')
  await btn('Awaken my own mind').waitFor()
  assert.equal(new URL(p.url()).hash, '#inhabit')
  await btn('Awaken my own mind').tap()
  await btn('Close').tap()
  await btn('Awaken my own mind').waitFor()
  assert.equal(new URL(p.url()).hash, '#inhabit')
  await p.keyboard.press('Escape')
  await p.getByRole('navigation', { name: 'Becoming' }).waitFor()
  await btn('Awaken my own mind').tap()
  await name.waitFor()
  await btn('Close').tap()
  await p.getByRole('navigation', { name: 'Becoming' }).waitFor()
  assert.equal(new URL(p.url()).hash, '#become')
  assert.equal(await p.evaluate(() => localStorage.getItem('echo.active')), null)
  assert.deepEqual(errors, [])
})
