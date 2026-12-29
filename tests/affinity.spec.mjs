import assert from 'node:assert/strict'
import { test } from 'node:test'
import { migrateAllies, remember, withAllies } from '../src/affinity.ts'

function storage() {
  const map = new Map()
  return {
    get length() {
      return map.size
    },
    key: (i) => [...map.keys()][i],
    setItem: (k, v) => map.set(k, v),
    getItem: (k) => map.get(k) ?? null,
    removeItem: (k) => map.delete(k),
  }
}
const mark = {
  id: 'recon.accord.1-8',
  playerId: '1-8',
  planetId: '2-18',
  label: 'World · Ally',
  time: new Date(1).toISOString(),
}
const other = { ...mark, id: 'recon.2-19', playerId: '1-9', planetId: '2-19' }
const note = (i) => ({ id: 'note-' + i, label: 'Order · Complete', time: new Date(1000 + i).toISOString() })

test('World and Circle protections survive 500 new observations, a stale tab and a fresh load', () => {
  const store = storage()
  let own = migrateAllies([mark], store)
  let stale = remember([], other, store)
  for (let i = 0; i < 500; i++) own = remember(own, note(i), store)
  assert.equal(own.length, 302)
  assert.equal(JSON.parse(store.getItem('echo.memories')).length, 300)
  stale = remember(stale, note(501), store)
  assert.deepEqual(
    stale.filter((e) => e.label === mark.label),
    [mark, other],
  )
  const released = remember(own, { ...mark, label: 'World · Observed' }, store)
  assert.deepEqual(
    released.filter((e) => e.label === mark.label),
    [other],
  )
  remember(stale, note(502), store)
  const loaded = migrateAllies(JSON.parse(store.getItem('echo.memories')), store)
  assert.deepEqual(
    loaded.filter((e) => e.label === mark.label),
    [other],
  )
})
test('A newer mark survives a stale release and a broken pin blocks an outbound check', () => {
  const store = storage()
  const stale = remember([], mark, store)
  const latest = { ...mark, time: new Date(1000).toISOString() }
  remember(stale, latest, store)
  const result = remember(stale, { ...mark, label: 'World · Observed' }, store)
  assert.deepEqual(result, [latest])
  store.setItem('echo.ally.' + mark.id, '{}')
  assert.throws(() => withAllies(result, store), /Unreadable/)
})
