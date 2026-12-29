import type { NetworkEvent } from './network'

// Routine observations can turn over hundreds of times in one night. Give
// each protected contact a separate place so independent tabs cannot evict
// another tab's mark just by saving a different event.
export const allyPrefix = 'echo.ally.'
const allied = (e: NetworkEvent) => e.label === 'World · Ally'
const key = (e: NetworkEvent) => allyPrefix + e.id
const valid = (e: NetworkEvent) =>
  e &&
  typeof e.id === 'string' &&
  e.id.startsWith('recon.') &&
  /^1-[1-9]\d*$/.test(e.playerId) &&
  /^2-[1-9]\d*$/.test(e.planetId)

function pins(store: Storage) {
  const marks: NetworkEvent[] = []
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i)
    if (!k?.startsWith(allyPrefix)) continue
    const e = JSON.parse(store.getItem(k) || 'null')
    if (!valid(e) || !allied(e) || key(e) !== k) throw Error('Unreadable protection')
    marks.push(e)
  }
  return marks
}

export function withAllies(entries: NetworkEvent[], store: Storage) {
  const marks = pins(store)
  const ids = new Set(marks.map((e) => e.id))
  const rest = entries.filter((e) => !allied(e) && !ids.has(e.id)).slice(0, 300)
  if (!marks.length) return rest
  return marks.concat(rest).sort((a, b) => b.time.localeCompare(a.time))
}

// Existing World and Circle marks in the former rolling list migrate before
// the first rotation. A failed write leaves that original list intact.
export function migrateAllies(entries: NetworkEvent[], store: Storage) {
  const original = entries.filter(allied)
  for (const e of original) {
    if (!valid(e)) throw Error('Unreadable protection')
    if (store.getItem(key(e)) === null) store.setItem(key(e), JSON.stringify(e))
  }
  const merged = withAllies(entries, store)
  if (original.length) store.setItem('echo.memories', JSON.stringify(merged.filter((e) => !allied(e))))
  return merged
}

export function remember(entries: NetworkEvent[], event: NetworkEvent, store: Storage) {
  if (allied(event)) {
    if (!valid(event)) throw Error('Unknown hand')
    store.setItem(key(event), JSON.stringify(event))
  } else if (event.id.startsWith('recon.')) {
    // Replacing a label is intentional only if the same protection was
    // visible when this tab last inspected that hand.
    const previous = entries.find((e) => e.id === event.id && allied(e))
    if (previous && store.getItem(key(event)) === JSON.stringify(previous)) store.removeItem(key(event))
  }
  const next = withAllies([event, ...entries.filter((e) => e.id !== event.id)], store)
  store.setItem('echo.memories', JSON.stringify(next.filter((e) => !allied(e))))
  return next
}
