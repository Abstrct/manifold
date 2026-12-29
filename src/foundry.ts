import { readPlayer, type Player } from './network'
import { followUnresolved, submitOrderFor, type Order, orderError } from './orders'
import { lcd } from './orders/protocol'
import { readPledges, reserveFor, dutyFor } from './collective'

// Commission a new colony without moving a fleet, replacing an existing planet,
// starting a production window, transferring goods or burning fuel.
type Job = Extract<Order, { kind: 'explore' | 'build' | 'rename' }> | { kind: 'completeBuild'; structId: string }
type Step = { order: Job; label: string } | { hold: string } | { ready: true }
export function nextStep(p: Player, world: string, alias: string, minimum = 25): Step {
  if (
    !Number.isFinite(minimum) ||
    minimum < 0 ||
    !p.powerVerified ||
    !Number.isFinite(p.capacity - p.load) ||
    p.capacity - p.load < minimum
  )
    return { hold: 'Waiting for supply.' }
  if (world && world !== p.planetId) return { hold: 'World changed.' }
  if (p.visitor) return { hold: 'Visitor at home.' }
  if (!p.planetId) {
    if (p.fleetId || p.structs.length || p.capacity - p.load < minimum + 550) return { hold: 'No safe opening.' }
    return { order: { kind: 'explore' }, label: 'Discovered a world' }
  }
  if (!p.fleetId || p.fleetLocation !== p.planetId || p.fleetStatus !== 'onStation')
    return { hold: 'Fleet away.' }
  if (alias && p.planetName === p.planetId)
    return { order: { kind: 'rename', name: alias }, label: 'Remembered ' + alias }
  for (const [typeId, title] of [
    [14, 'extractor'],
    [15, 'refinery'],
  ] as const) {
    const unit = p.structs.find((u) => u.type === typeId && u.locationId === p.planetId)
    if (unit?.built) continue
    if (unit) return { order: { kind: 'completeBuild', structId: unit.id }, label: 'Completed ' + title }
    if (p.capacity - p.load < minimum + 500) return { hold: 'Protecting reserve.' }
    const slot = [0, 1, 2, 3].find(
      (i) => !p.structs.some((u) => u.locationId === p.planetId && u.ambit === 'land' && u.slot === i),
    )
    if (slot === undefined) return { hold: 'No surface berth.' }
    return { order: { kind: 'build', typeId, ambit: 'land', slot }, label: 'Laid down ' + title }
  }
  return { ready: true }
}

export type Update = (
  id: string,
  description: string,
  world: string,
  height: number,
  stage: 'confirmed' | 'ready' | 'hold' | 'waiting' | 'deferred',
) => void
export type Subject = { id: string; alias: string; home: string }
export async function prepare(
  bodies: Subject[],
  signal: AbortSignal,
  note: Update,
  parallel = 3,
  deferLong = false,
) {
  if (
    !Number.isInteger(parallel) ||
    parallel < 1 ||
    parallel > 4 ||
    bodies.length > 32 ||
    new Set(bodies.map((b) => b.id)).size !== bodies.length
  )
    throw Error('Choose distinct bodies.')
  const queue = bodies.map((b) => ({
    ...b,
    after: 0,
    last: 0,
    attempted: new Set<string>(),
    started: Date.now(),
  }))
  let paused = false
  async function worker() {
    while (!paused && !signal.aborted && queue.length) {
      queue.sort((a, b) => a.after - b.after)
      if (queue[0].after > Date.now()) {
        await new Promise((r) => setTimeout(r, 650))
        continue
      }
      const item = queue.shift()!
      const { id, alias } = item
      const later = (ms: number) => queue.push({ ...item, after: Date.now() + ms })
      const hold = (reason: string) => note(id, reason, item.home, item.last, 'hold')
      try {
        const pledges = readPledges()
        if (dutyFor(pledges, id)) {
          hold('A promise has priority.')
          continue
        }
        if (Date.now() - item.started > 25 * 60000) {
          hold('Commissioning expired.')
          continue
        }
        if (!item.attempted.size && (await followUnresolved(id))) {
          hold('Check previous order.')
          continue
        }
        const p = await readPlayer(id)
        if (p.id !== id || !p.height || p.height < item.last) {
          hold('Waiting for a current reading.')
          continue
        }
        const step = nextStep(p, item.home, alias, 25 + reserveFor(pledges, id))
        if ('hold' in step) {
          hold(step.hold)
          continue
        }
        if (!item.home && p.planetId) item.home = p.planetId
        if ('ready' in step) {
          note(id, 'Both rigs ready.', item.home, p.height, 'ready')
          continue
        }
        const command = step.order
        if (command.kind === 'completeBuild') {
          const w = await lcd<{
            objectId: string
            category: string
            status: string
            firstLegalHeight: string
            height: string
          }>('/structs/work/build/' + command.structId)
          if (w.objectId !== command.structId || w.category !== 'build') {
            hold('Frame changed.')
            continue
          }
          if (w.status === 'waiting' && deferLong && Number(w.firstLegalHeight) - Number(w.height) > 12) {
            note(id, 'Assembly reserved until ' + w.firstLegalHeight, item.home, p.height, 'deferred')
            continue
          }
          if (w.status === 'waiting') {
            later(Math.max(2500, Math.min(24000, 1600 * (Number(w.firstLegalHeight) - Number(w.height)))))
            continue
          }
          if (w.status !== 'eligible') {
            hold('Frame not ready.')
            continue
          }
        }
        if (p.charge < 4 && command.kind !== 'rename' && command.kind !== 'completeBuild') {
          later(4500)
          continue
        }
        const key = JSON.stringify(command)
        if (item.attempted.has(key)) {
          hold('Prior result needs verification.')
          continue
        }
        if (paused) {
          hold('Commissioning paused.')
          continue
        }
        const latest = readPledges()
        if (dutyFor(latest, id) || reserveFor(latest, id) > reserveFor(pledges, id)) {
          hold('My commitments changed.')
          continue
        }
        item.attempted.add(key)
        signal.throwIfAborted()
        note(id, command.kind, item.home, p.height, 'waiting')
        const receipt = await submitOrderFor(id, command, { signal })
        if (receipt.status !== 'confirmed' || !receipt.height) {
          hold(receipt.message || 'Missing response.')
          continue
        }
        item.last = receipt.height
        note(id, step.label, item.home, item.last, 'confirmed')
        later(command.kind === 'build' ? 13000 : command.kind === 'explore' ? 1300 : 2000)
      } catch (error) {
        hold(orderError(error))
        if ((error as { status?: number }).status === 429 || /busy|rate limit/i.test(String(error))) paused = true
      }
      await new Promise((r) => setTimeout(r, 480))
    }
  }
  await Promise.all(Array.from({ length: parallel }, worker))
}
