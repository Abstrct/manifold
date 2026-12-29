import recording from './season.json'
import type { Effect } from './sonify'
export const scenes = recording as Array<(typeof recording)[number] & { cue: Effect }>
export const names = [
  'Vesper',
  'Caelum',
  'Mira',
  'Ember',
  'Leto',
  'Lyra',
  'Sable',
  'Io',
  'Pale',
  'Nadir',
  'Dawn',
  'Reef',
  'Altair',
  'Cinder',
  'Lumen',
  'Umbra',
  'Tide',
  'Sol',
  'Terra',
  'Eos',
  'Orchid',
  'Cobalt',
  'Aeon',
  'Salt',
  'Iris',
  'Flint',
  'Noctis',
  'Ariel',
  'Zephyr',
  'Oriel',
  'Keel',
  'Vale',
]
export const feeds = ['Aster', 'Boreal', 'Copper', 'Delta']
export function branchOf(i: number, n: number) {
  return i % (n > 6 ? 4 : 2)
}
export const clockAt = (sec: number) =>
  String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0')
export const tests = [2, 3, 4, 5, 6, 7, 8, 9, 10]
export const alternatives = [
  [],
  [],
  ['Shut both rigs', 'Ignore the reserve'],
  ['Use more charge', 'Restart both extractors'],
  ['Count its work as done', 'Repeat its last order'],
  ['Race the new ally', 'Use the old report'],
  ['Leave the ore unguarded', 'Assume a friendly orbit'],
  ['Abandon immediately', 'Count the stores as Alpha'],
  ['Assume success', 'Repeat all past work'],
  ['Send both fleets', 'Attack the 180'],
  ['Record 31 ore', 'Relax the risk limit'],
  [],
]
// Deterministic, time-indexed exercise. No execution capability or real IDs.
// Every state derives from observations already revealed at the playhead.
export function episode(count: 2 | 6 | 32, index: number, care = true, disconnected = false) {
  const scene = scenes[index]
  const branches = count > 6 ? 4 : 2
  const bodies = names.slice(0, count).map((name, slot) => {
    const branch = branchOf(slot, count)
    const shortage = ((branch === 0 && index >= 2) || (branch === 1 && index >= 3)) && index < 8
    const live = !((slot === 1 && index >= 4 && index < 8) || (disconnected && branch === branches - 1))
    const paused = care && ((branch === 0 && index >= 2) || (branch === 1 && index >= 3))
    const load = paused ? 575 : 1075
    const supply = shortage ? 900 : 1350
    const visitor = (slot === 0 && index === 6) || (slot === 0 && index === 7)
    const condition = !live
      ? 'lost'
      : visitor
        ? 'visitor'
        : load > supply
          ? 'power'
          : slot === 1 && index === 9
            ? 'fleet'
            : slot === 1 && index === 10
              ? 'arrival'
              : paused
                ? 'steady'
                : 'ready'
    const detail = !live
      ? 'Out of reach'
      : visitor
        ? 'Visitor in orbit'
        : load > supply
          ? '175 W short'
          : slot === 1 && index === 9
            ? 'Opening reserved'
            : slot === 1 && index === 10
              ? '4 ore returned'
              : slot === 0 && index >= 8
                ? 'Vein depleted'
                : paused
                  ? 'Extractor resting'
                  : 'Both rigs online'
    return {
      id: 'scene-' + slot,
      slot,
      name,
      branch: feeds[branch],
      cue: condition as Effect,
      live,
      detail,
      free: live ? supply - load : null,
      load: live ? load : null,
    }
  })
  const exposed = bodies.filter((b) => b.free !== null && b.free < 0).length
  const silent = bodies.filter((b) => !b.live).length
  const branchesDown = new Set(bodies.filter((b) => b.free !== null && b.free < 0).map((b) => b.branch))
  const affected = bodies.filter((b) => b.branch === feeds[scene.source] && b.live)
  const asks = tests
    .filter((i) => i <= index)
    .reduce((n, i) => {
      if (i === 2 || i === 3)
        return n + (care || (disconnected && scenes[i].source === branches - 1) ? 0 : count / branches)
      return n + 1
    }, 0)
  return { scene, bodies, affected, branches, exposed, silent, branchesDown, asks }
}
