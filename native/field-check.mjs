// Cross the actual companion/renderer boundary with synthetic state only.
// This script never launches the interactive app or reads a user directory.
import { execFileSync, spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquire } from '../scripts/night-state.mjs'

const binary = process.argv[2]
assert.ok(binary, 'Pass a freshly compiled Field executable.')
const folder = await mkdtemp(join(tmpdir(), 'field-check-'))
const session = await acquire(folder)
try {
  const run = (args, input) => execFileSync(binary, args, { input, encoding: 'utf8', timeout: 15000 })
  console.log(run(['--exercise']).trim())
  const field = Array.from({ length: 128 }, (_, i) => ({
    name: 'hidden',
    playerId: '1-' + i,
    state: ['mine', 'refine', 'lost', 'visitor', 'blocked', 'build', 'credit', 'rest'][i % 8],
    watts: 50,
    mine: 1,
    refine: 1,
    visits: 0,
    gaps: 1,
  }))
  await session.report('dreaming', { started: 1000, last: 5000, until: 3601000, hands: 128, field })
  const data = await readFile(join(folder, 'field.json'), 'utf8')
  assert.doesNotMatch(data, /hidden|playerId|ticket|name/)
  assert.equal(
    run(['--inspect'], data).trim(),
    '112 of 128 hands in reach. 48 working. 256 credits. 48 need attention.',
  )
  const stored = JSON.parse(data)
  for (const [state, label] of [
    ['stopped', 'Stopped'],
    ['interrupted', 'Interrupted'],
    ['dawn', 'Morning'],
  ]) {
    const reading = { ...stored, state, ended: state === 'dawn' ? stored.until : stored.last }
    const recap = run(['--inspect-tally'], JSON.stringify(reading))
    assert.ok(recap.includes('Linked · ' + label))
    assert.match(recap, /128 extraction and 128 refining credits across 128 hands/)
    assert.match(recap, /128 hand gaps/)
    assert.doesNotMatch(recap, /hidden|playerId|ticket|name/)
    if (state === 'interrupted') assert.match(recap, /unknown/)
    else assert.match(recap, /full memory/)
  }
  for (const edit of [
    (x) => (x.field = []),
    (x) => x.field.push(x.field[0]),
    (x) => (x.field[1].state = 'unknown'),
    (x) => (x.field[2].watts = 500),
    (x) => (x.field[0].mine = -1),
    (x) => (x.last = x.until + 1),
    (x) => (x.until = x.started + 13 * 3600000),
    (x) => (x.ended = x.last),
  ]) {
    const sample = structuredClone(stored)
    edit(sample)
    assert.equal(spawnSync(binary, ['--inspect'], { input: JSON.stringify(sample), timeout: 5000 }).status, 2)
  }
  for (const [mode, n] of [
    ['--render', 33],
    ['--render', 128],
    ['--render-tally', 33],
  ]) {
    const png = join(folder, mode + n + '.png')
    run([mode, png, String(n)])
    const buf = await readFile(png)
    assert.deepEqual([buf.readUInt32BE(16), buf.readUInt32BE(20)], [1704, 1140])
    assert.ok(buf.length > 100000)
  }
  console.log(
    'Checked one anonymous projection, three wake states, eight malformed inputs and three offscreen renders.',
  )
} finally {
  await session.release()
  await rm(folder, { recursive: true, force: true })
}
