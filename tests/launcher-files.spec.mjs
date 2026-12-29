import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { entrance, sessionAssets } from '../scripts/launcher-files.mjs'

test('the linked launcher accepts Inhabit, preserves local shortcuts and never follows an outside link', () => {
  for (const room of ['awaken', 'dream', 'other', 'reach', 'birth', 'hunger', 'inhabit', 'metabolism', 'become'])
    assert.equal(entrance(room), room)
  for (const other of [null, 'https://localhost', 'inhabit?x', '../dist']) assert.equal(entrance(other), 'reach')
})

test('the launcher identifies the actual entry in the completed site', async () => {
  const { build, assets } = await sessionAssets()
  assert.match(build, /^[a-zA-Z0-9_-]+$/)
  assert.ok(assets.has('/assets/index-' + build + '.js'))
  assert.ok(assets.has('/sound/awaken.mp3'))
})
test('a complete build stays frozen across a rebuild and a new session sees the next one', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'manifold-launch-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const game = join(root, 'game')
  await assert.rejects(sessionAssets(game), /npm run build/)
  const assets = join(game, 'assets')
  await mkdir(assets, { recursive: true })
  const page = (id) =>
    writeFile(
      join(game, 'index.html'),
      '<script src="./assets/index-' + id + '.js"></script><link href="./assets/index-style.css">',
    )
  await page('one')
  await writeFile(join(assets, 'index-one.js'), 'first')
  await writeFile(join(assets, 'quiet.js'), 'sleep')
  await writeFile(join(root, 'private.txt'), 'outside')
  await symlink(join(root, 'private.txt'), join(assets, 'link.txt'))
  await assert.rejects(sessionAssets(game), /npm run build/)
  await writeFile(join(assets, 'index-style.css'), 'ok')
  const first = await sessionAssets(game)
  await page('two')
  await writeFile(join(assets, 'index-two.js'), 'second')
  await writeFile(join(assets, 'quiet.js'), 'awake')
  const second = await sessionAssets(game)
  assert.equal(first.build, 'one')
  assert.equal(second.build, 'two')
  assert.equal(first.assets.get('/assets/quiet.js').toString(), 'sleep')
  assert.equal(second.assets.get('/assets/quiet.js').toString(), 'awake')
  assert.equal(first.assets.has('/assets/link.txt'), false)
  assert.equal(first.assets.has('/assets/index-two.js'), false)
})
