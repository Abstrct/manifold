import type { TypeData } from './network'
import type { Feeling } from './will'

export const engines = ['Field Generator', 'Continental Power Plant', 'World Engine'] as const
export type Fire = NonNullable<ReturnType<typeof firstFire>>
export type Current = {
  id: string
  slot: number
  draw: number
  running: number
  alone: number
  share: number
}
const number = (x: unknown): x is number => Number.isSafeInteger(x) && Number(x) >= 0
function watts(n?: number) {
  if (n == null || !Number.isFinite(n)) return NaN
  const raw = n * 1000
  return Math.abs(raw - Math.round(raw)) < 0.00001 ? Math.round(raw) : NaN
}
const units = (s: unknown) => (/^\d+$/.test(String(s)) ? Number(s) : NaN)

// Use milliwatts up to the display boundary. Capacity without a connection
// is a present reading, not necessarily the yield of this world's generators.
export function current(h: Feeling, now: number): Current | undefined {
  const p = h.body
  if (
    !p ||
    h.id !== p.id ||
    !p.powerVerified ||
    !p.observedAt ||
    !(now >= p.observedAt && now - p.observedAt <= 105000)
  )
    return
  const personal = watts(p.personalCapacity)
  const share = watts(p.supplyShare)
  const capacity = watts(p.capacity)
  const draw = watts(p.load)
  const owed = watts(h.reserved)
  if (![personal, share, capacity, draw, owed, draw + owed].every(number) || personal + share !== capacity) return
  const alone = personal - draw - owed
  return { id: h.id, slot: h.slot, draw, share, alone, running: alone + share }
}

// Freeze one group of readings when the player starts listening. Only the
// chosen hand gets the imagined fuel. No answer from here can issue an order.
export function firstFire(hands: Feeling[], id: string, design: TypeData, hundredths: number, now: number) {
  const type = Number(design.id)
  const rate = units(design.generatingRate)
  const cost = units(design.passiveDraw)
  const assembly = units(design.buildDraw)
  if (
    !number(type) ||
    !engines[type - 20] ||
    ![rate, cost, assembly, hundredths].every(number) ||
    !rate ||
    hundredths < 1 ||
    hundredths > 1200
  )
    return
  const heat = hundredths * 10000 * rate
  if (!number(heat)) return
  const voice = hands.find((h) => h.id === id)
  const p = voice?.body
  const pick = voice && current(voice, now)
  if (!p || !p.planetId || !pick) return
  const source = p.substationId
  const group: Current[] = []
  for (const h of hands) {
    if (h.id !== id && (!source || h.body?.substationId !== source)) continue
    const nowHere = current(h, now)
    if (nowHere) group.push(nowHere)
  }
  const same = p.structs.filter((s) => s.type === type)
  const unit = same[0]
  const state = unit ? (unit.built ? (unit.online ? 'online' : 'off') : 'forming') : 'missing'
  const already = state === 'online' ? cost : state === 'forming' ? assembly : 0
  if (
    same.length > 1 ||
    (unit &&
      (unit.locationId !== p.planetId ||
        watts(unit.draw) !== already ||
        pick.draw < already ||
        (unit.built && !(unit.hp > 0)) ||
        (!unit.built && unit.online)))
  )
    return
  const extra = cost - already
  const before = pick.running - (state === 'missing' ? Math.max(cost, assembly) : Math.max(0, extra))
  const cold = pick.alone - extra
  const warm = cold + heat
  if (![before, cold, warm, pick.running - extra + heat].every(Number.isSafeInteger)) return
  const threshold = Math.ceil(Math.max(0, -cold) / (10000 * rate))
  const owned = p.inventoryVerified && Number.isFinite(p.alpha) && p.alpha >= 0 ? p.alpha : undefined
  return {
    type,
    id,
    world: p.planetId,
    rate,
    cost,
    assembly,
    pick,
    group,
    source,
    owned,
    unit,
    state,
    extra,
    before,
    cold,
    warm,
    threshold,
    heat,
    hundredths,
  }
}

export function fireStages(f: Fire) {
  const next = f.group.filter((v) => v.id !== f.id && v.alone >= 0).map((v) => v.slot)
  return [
    f.group.filter((v) => v.running >= 0).map((v) => v.slot),
    f.group.filter((v) => v.alone >= 0).map((v) => v.slot),
    f.warm >= 0 ? [...next, f.pick.slot] : next,
  ]
}

// A different machine, new world, change of power, or newly observed
// neighbour makes the contrasting recording old. The clock alone does not.
export function fireKey(f: Fire) {
  return JSON.stringify([
    f.type,
    f.id,
    f.world,
    f.state,
    f.unit?.id,
    f.rate,
    f.cost,
    f.assembly,
    f.hundredths,
    f.owned,
    f.source,
    f.group,
  ])
}
