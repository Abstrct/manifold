import { maxRotation, type DreamLog } from './dream-log'

// Credit belongs to a hand, even after it changes its name or bearing.
// Never count a start, a balance change or a job still waiting as a step.
export function quietOrder(ids: readonly string[], nights: readonly DreamLog[], now: number) {
  if (ids.length < 2 || ids.length > maxRotation || new Set(ids).size !== ids.length) return
  const counts = new Map(ids.map((id) => [id, 0]))
  const basis: number[] = []
  let before = now
  for (const n of [...nights].sort((a, b) => b.started - a.started)) {
    if (
      !n.ended ||
      n.ended > before ||
      n.started < now - 7 * 86400000 ||
      n.started >= n.last ||
      n.last > n.ended ||
      n.public ||
      !n.working ||
      n.interrupted ||
      n.suspensions ||
      n.hands.length !== ids.length ||
      new Set(n.hands.map((h) => h.playerId)).size !== ids.length ||
      (n.rotation &&
        (n.rotation.linked !== ids.length ||
          n.rotation.extraFirst !== undefined ||
          n.rotation.slots.length !== ids.length)) ||
      n.hands.some(
        (h) =>
          !counts.has(h.playerId) ||
          !h.live ||
          h.totals.gaps ||
          (n.rotation && !n.rotation.slots.includes(h.slot)) ||
          (h.evidence?.first !== undefined && h.evidence.first > n.started) ||
          !Number.isSafeInteger(h.totals.mine) ||
          h.totals.mine < 0 ||
          !Number.isSafeInteger(h.totals.refine) ||
          h.totals.refine < 0,
      )
    )
      continue
    for (const h of n.hands) {
      const sum = counts.get(h.playerId)! + h.totals.mine + h.totals.refine
      if (!Number.isSafeInteger(sum)) return
      counts.set(h.playerId, sum)
    }
    basis.push(n.started)
    before = n.started
    if (basis.length === 3) break
  }
  const steps = (id: string) => counts.get(id)!
  const order = [...ids].sort((a, b) => steps(a) - steps(b))
  const low = steps(order[0]),
    high = steps(order[order.length - 1])
  if (low === high) return
  const group = (value: number) => ({ value, ids: order.filter((id) => steps(id) === value) })
  return {
    order,
    low: group(low),
    high: group(high),
    nights: basis.length,
    // The choice expires if a recording changes or the hands are reordered.
    key: JSON.stringify([basis, [...counts]]),
  }
}
