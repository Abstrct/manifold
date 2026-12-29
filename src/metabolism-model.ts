import { producerPath, rig, type Rig } from './energy-path'
import { isMira, rememberOre, sampleOre, type Cell, type OrePrint } from './ore-memory'
import type { Player } from './network'
import type { Feeling } from './will'
import type { Effect } from './sonify'
import type { InstinctPlan } from './instinct-watch'
import type { Rule } from './energy'

export const fortnight = 14
const integer = (n: number) => Number.isSafeInteger(n) && n >= 0
function intact(p: Player, key: Rig) {
  const unit = rig(p, key)
  return !!unit && unit.built && unit.hp > 0
}

export type Turn = {
  i: number
  starts: number
  mine: number
  refine: number
  buried: number
  stored: number
  grams: number
  marks: { mine: string; refine: string }
  tone: Effect
}
export type Forecast = {
  turns: Turn[]
  first: number
  daily: boolean
  extractor: boolean
  refinery: boolean
  kept: boolean
  broken: number
}

// An uninterrupted path is an upper bound. It never supplies a missing
// rig, borrows someone else's ore or counts a kept credit a second time.
export function predict(p: Player, keep: boolean, breakAt = -1): Forecast | undefined {
  if (
    !p.deadline ||
    !p.windowSeconds ||
    !integer(p.planetOre) ||
    !integer(p.ore) ||
    !integer(p.mine.progress) ||
    !integer(p.mine.required) ||
    p.mine.progress > p.mine.required ||
    !integer(p.refine.progress) ||
    !integer(p.refine.required) ||
    p.refine.progress > p.refine.required
  )
    return
  const deadline = p.deadline,
    seconds = p.windowSeconds
  const extractor = intact(p, 'mine') && p.mine.required > 0,
    refinery = intact(p, 'refine') && p.refine.required > 0
  const kept = keep && p.planetOre > 0
  const normalize = (key: Rig, built: boolean) => {
    const step = p[key]
    return {
      ...step,
      progress: step.progress === step.required ? 0 : step.progress,
      required: built ? step.required : 0,
    }
  }
  const input: Player = {
    ...p,
    planetOre: p.planetOre - Number(kept),
    mine: normalize('mine', extractor),
    refine: normalize('refine', refinery),
  }
  const path = producerPath(input, breakAt)
  let buried = p.planetOre
  const depth = (mark: string, key: Rig) => (mark === 'kept' ? input[key].progress : Number(mark) || 0)
  const turns = path.map(({ marks, ore, earned }, i) => {
    if (marks.mine === 'paid') buried--
    const tone: Effect =
      marks.refine === 'paid'
        ? 'refined'
        : marks.mine === 'paid'
          ? 'mined'
          : marks.mine === 'miss' || marks.refine === 'miss'
            ? 'stalled'
            : Number(marks.refine)
              ? Number(marks.mine)
                ? 'paired'
                : 'refine'
              : Number(marks.mine)
                ? 'mine'
                : marks.mine === 'kept' || marks.refine === 'kept'
                  ? 'done'
                  : 'steady'
    return {
      i,
      starts: (deadline + (i - 1) * seconds) * 1000,
      mine: depth(marks.mine, 'mine'),
      refine: depth(marks.refine, 'refine'),
      buried,
      stored: ore,
      grams: earned,
      marks,
      tone,
    }
  })
  return {
    turns,
    first: turns.findIndex((row) => row.grams > 0),
    daily: seconds === 86400,
    extractor,
    refinery,
    kept,
    broken: breakAt,
  }
}

export type World = {
  id: string
  slot: number
  name: string
  mira: boolean
  player?: Player
  reading?: OrePrint
  cells: Cell[]
  path?: Forecast
}
export function observeWorld(hand: Feeling, cells: Cell[], now: number, clock: string, keep: boolean): World {
  const id = hand.id
  const body = hand.body?.id === id ? hand.body : undefined
  const reading = sampleOre(body, !!body, now, clock)
  const mira = !!body && isMira(id, body.planetId)
  const name = mira ? 'Mira' : /^\d+-\d+$/.test(hand.name) ? 'Hand ' + (hand.slot + 1) : hand.name
  const player = reading ? body : undefined
  const prior = cells.filter((c) => c.id === id && c.at <= now)
  const history = reading ? rememberOre(prior, reading) : prior
  const path = player ? predict(player, keep) : undefined
  return { id, slot: hand.slot, name, mira, player, reading, cells: history, path }
}

export function byHunger(a: World, b: World) {
  const priority = (w: World) =>
    !w.reading
      ? 5
      : w.mira
        ? 0
        : w.reading.ore > 0 && w.reading.step
          ? 1
          : w.reading.ore > 0
            ? 2
            : w.path?.extractor
              ? 3
              : 4
  return priority(a) - priority(b) || a.slot - b.slot
}

type Credit = { mine: boolean; refine: boolean; gram: boolean }
// One owned rig gets one turn per production window. Overlapping watches,
// foreground sensing and independently checked duties can all describe
// the same turn. Count only the profile evidence indexed by hand and time.
export function measureWindows(rows: World[], now: number) {
  const work = Array.from({ length: fortnight }, () => new Map<string, Credit>())
  const unique = new Set<string>()
  const freshest = new Map<string, Player>()
  for (const world of rows) {
    const { id, player, reading } = world
    unique.add(id)
    if (
      player &&
      reading &&
      reading.at <= now &&
      now - reading.at < 105000 &&
      now < 1000 * reading.deadline &&
      reading.at > (freshest.get(id)?.observedAt ?? 0)
    )
      freshest.set(id, player)
    for (const c of world.cells) {
      if (world.id !== c.id || c.at > now || !integer(c.seconds) || !c.seconds || c.deadline % c.seconds !== 0)
        continue
      const n = Math.floor(now / (c.seconds * 1000)) + 1 - c.deadline / c.seconds
      if (n < 0 || n >= fortnight) continue
      const slot = work[fortnight - 1 - n]
      const key = c.id + '/' + c.seconds + '/' + c.deadline
      const prior = slot.get(key)
      slot.set(key, {
        mine: !!prior?.mine || c.extracted === true,
        refine: !!prior?.refine || c.creditedToday,
        gram: !!prior?.gram || !!(c.matchedGram && c.creditedToday && c.rig && (c.step === 0 || c.step === 6)),
      })
    }
  }
  const count = (list: Credit[]) => ({
    observed: list.length,
    mining: list.filter((c) => c.mine).length,
    refining: list.filter((c) => c.refine).length,
    paired: list.filter((c) => c.gram).length,
  })
  const series = work.map((map) => count([...map.values()]))
  const current = [...freshest.values()]
  return {
    total: unique.size,
    live: current.length,
    stored: current.reduce((n, p) => n + p.ore, 0),
    buried: current.reduce((n, p) => n + p.planetOre, 0),
    alpha: current.reduce((n, p) => n + p.alpha, 0),
    series,
    cumulative: count(work.flatMap((map) => [...map.values()])),
    latest: series[series.length - 1],
  }
}

// Focus a single production chain. A stocked refinery can finish its gram
// without drawing a second 500 W, even if both machines are available.
export function tendRule(w: World, reserve: number, windows?: number): Rule | undefined {
  if (!w.player || !w.path || !integer(reserve)) return
  const { player: p, path } = w
  const canDig = path.extractor && p.planetOre > Number(path.kept)
  const stocked = path.refinery && p.ore > 0
  if (!canDig && !stocked) return
  const mode = stocked ? 'refine' : path.refinery ? 'both' : 'mine'
  const span = windows ?? (path.first >= 0 ? path.first + 1 : 1)
  if (!integer(span) || span < 1 || span > fortnight) return
  return { mode, first: 'refine', windows: span, reserve }
}

// Existing frames may finish. No automatic frame orders, power shedding,
// patrols or fuel spending can be introduced by this narrower watch.
export function gentleWatch(plan: InstinctPlan, reserve: number): InstinctPlan {
  return {
    ...plan,
    reserve: Math.max(plan.reserve, reserve),
    workers: Math.min(plan.workers, 2),
    minutes: Math.min(plan.minutes, 30),
    patrols: 0,
    frames: 0,
    rest: false,
    first: 'refine',
  }
}
