import type { Forecast } from './raid-log'
import type { Effect } from './sonify'

// Never serialize a Forecast. A pair can be compared with three public references,
// a small vocabulary and each contributor's original cycle labels.
export const causes = ['departure', 'arrival', 'first', 'second', 'third', 'resolution'] as const
export type Cause = (typeof causes)[number]
export const names: Record<Cause, string> = {
  departure: 'Departure',
  arrival: 'Arrival',
  first: 'First volley',
  second: 'Second volley',
  third: 'Third volley',
  resolution: 'Outcome',
}
export const sides = ['visitor', 'home'] as const
export type Side = (typeof sides)[number]
const words = {
  left: ['I leave orbit.', 'A fleet sets out.'],
  entered: ['I reach their orbit.', 'A fleet enters my orbit.'],
  held: ['The guard holds me off.', 'My guard holds.'],
  fallen: ['The guard falls.', 'My guard falls.'],
  taken: ['I escape with ore.', 'Ore leaves my stores.'],
  repelled: ['My attack fails.', 'I turn them back.'],
  withdrew: ['I withdraw.', 'The fleet withdraws.'],
} as const
type EffectWord = keyof typeof words
export const options = (cause: Cause): EffectWord[] =>
  cause === 'departure'
    ? ['left']
    : cause === 'arrival'
      ? ['entered']
      : cause === 'resolution'
        ? ['taken', 'repelled', 'withdrew']
        : ['held', 'fallen']
export const describe = (effect: EffectWord, side: Side) => words[effect][side === 'visitor' ? 0 : 1]
export type Fragment = { cause: Cause; cycle: number | null; effect: EffectWord; keep: boolean }
export type Account = {
  format: 'echo.raid.1'
  side: Side
  exercise: boolean
  planet: number
  fleet: number
  departure: number
  fragments: Fragment[]
}
export type Pair = { visitor?: Account; home?: Account }
export type Selection = Partial<Record<Cause, 'compare' | 'keep'>>
export const maxSize = 8192
export function blank(side: Side, template?: Account): Account {
  return {
    format: 'echo.raid.1',
    side,
    exercise: template?.exercise ?? false,
    planet: template?.planet ?? 0,
    fleet: template?.fleet ?? 0,
    departure: template?.departure ?? 0,
    fragments: [],
  }
}
export function lesson(): Required<Pair> {
  const base = { ...blank('visitor'), exercise: true, planet: 7, fleet: 9, departure: 100 }
  const make = (side: Side, cycles: number[]): Account => ({
    ...base,
    side,
    fragments: causes.flatMap((cause, i) => {
      const effect: EffectWord =
        cause === 'second' && side === 'visitor' ? 'fallen' : cause === 'third' ? 'fallen' : options(cause)[0]
      return cycles[i] ? [{ cause, effect, cycle: cycles[i], keep: cause === 'resolution' }] : []
    }),
  })
  return {
    visitor: make('visitor', [100, 103, 106, 109, 112, 121]),
    home: make('home', [100, 103, 106, 111, 0, 122]),
  }
}
export function same(a: Account, b: Account) {
  return a.exercise === b.exercise && a.planet === b.planet && a.fleet === b.fleet && a.departure === b.departure
}
export function align(pair: Pair) {
  const { visitor: a, home: b } = pair
  if (!a || !b || !same(a, b)) return []
  return causes.map((cause) => {
    const left = a.fragments.find((f) => f.cause === cause),
      right = b.fragments.find((f) => f.cause === cause)
    const skew = left?.cycle != null && right?.cycle != null ? right.cycle - left.cycle : null
    return {
      cause,
      left,
      right,
      skew,
      gap: !left || !right,
      conflict: !!left && !!right && left.effect !== right.effect,
      canKeep: !!left?.keep && !!right?.keep,
    }
  })
}
export type Moment = ReturnType<typeof align>[number]
export const disagrees = (m: Moment) => m.conflict || !!m.skew
export function cue(f: Fragment, side: Side): Effect {
  const visitor = side === 'visitor'
  switch (f.effect) {
    case 'left':
      return visitor ? 'fleet' : 'bearing'
    case 'entered':
      return visitor ? 'arrival' : 'visitor'
    case 'held':
      return visitor ? 'damage' : 'steady'
    case 'fallen':
      return visitor ? 'done' : 'damage'
    case 'taken':
      return visitor ? 'raidWon' : 'raidLost'
    case 'repelled':
      return visitor ? 'raidLost' : 'raidWon'
    case 'withdrew':
      return visitor ? 'fleet' : 'recovery'
  }
}
// Separate two clocks for listening without changing either original reading.
// A missing side stays silent and a missing time never invents a delay.
export function delays(m: Moment, spread: number) {
  const slip = Math.min(480, Math.abs(m.skew ?? 0) * 170) * Math.min(1, Math.max(0, spread / 100))
  return [m.skew && m.skew < 0 ? slip : 0, m.skew && m.skew > 0 ? slip : 0]
}
const integer = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0
function object(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  )
}
function check(value: unknown): Account {
  if (
    !object(value, ['format', 'side', 'exercise', 'planet', 'fleet', 'departure', 'fragments']) ||
    value.format !== 'echo.raid.1' ||
    (value.side !== 'visitor' && value.side !== 'home') ||
    typeof value.exercise !== 'boolean' ||
    !integer(value.planet) ||
    !integer(value.fleet) ||
    !integer(value.departure) ||
    !Array.isArray(value.fragments) ||
    !value.fragments.length ||
    value.fragments.length > causes.length
  )
    throw Error('I need one edited Manifold raid account.')
  const fragments: Fragment[] = []
  for (const f of value.fragments) {
    if (
      !object(f, ['cause', 'cycle', 'effect', 'keep']) ||
      !causes.includes(f.cause as Cause) ||
      !options(f.cause as Cause).includes(f.effect as EffectWord) ||
      typeof f.keep !== 'boolean' ||
      (f.cycle !== null && !integer(f.cycle)) ||
      fragments.some((o) => o.cause === f.cause)
    )
      throw Error('I cannot place these fragments.')
    fragments.push({ cause: f.cause as Cause, cycle: f.cycle, effect: f.effect as EffectWord, keep: f.keep })
  }
  return {
    format: 'echo.raid.1',
    side: value.side,
    exercise: value.exercise,
    planet: value.planet,
    fleet: value.fleet,
    departure: value.departure,
    fragments,
  }
}
function parse(text: string): unknown {
  if (text.length > maxSize || new TextEncoder().encode(text).length > maxSize)
    throw Error('The file exceeds 8 KB.')
  try {
    return JSON.parse(text)
  } catch {
    throw Error('I cannot read this local file.')
  }
}
export const loadAccount = (text: string, side: Side) => {
  const account = check(parse(text))
  if (account.side !== side) throw Error('This file belongs on the ' + account.side + ' side.')
  return account
}
export function prepare(draft: Account, choices: Selection): Account | null {
  const parts = draft.fragments.filter((f) => choices[f.cause] === 'keep' || choices[f.cause] === 'compare')
  if (!parts.length) return null
  // Pick fields explicitly even when the draft came from an existing memory.
  try {
    return check({
      ...blank(draft.side, draft),
      fragments: parts.map(({ cause, cycle, effect }) => ({
        cause,
        cycle,
        effect,
        keep: choices[cause] === 'keep',
      })),
    })
  } catch {
    return null
  }
}
export function keepPair(pair: Pair, cause: Cause) {
  const frame = align(pair).find((m) => m.cause === cause)
  if (!frame?.canKeep) return null
  const visitor = prepare(pair.visitor!, { [cause]: 'keep' }),
    home = prepare(pair.home!, { [cause]: 'keep' })
  return visitor && home ? { format: 'echo.overlap.1', visitor, home } : null
}
export function loadPair(text: string) {
  const obj = parse(text)
  if (!object(obj, ['format', 'visitor', 'home']) || obj.format !== 'echo.overlap.1')
    throw Error('I need one shared fragment.')
  const visitor = check(obj.visitor),
    home = check(obj.home)
  if (
    visitor.side !== 'visitor' ||
    home.side !== 'home' ||
    visitor.fragments.length !== 1 ||
    home.fragments.length !== 1 ||
    !keepPair({ visitor, home }, visitor.fragments[0].cause)
  )
    throw Error('I need both permissions for the same event.')
  return { visitor, home }
}
export function fromWatch(record: Forecast): Account | null {
  if (
    record.disposition !== 'returned' ||
    !record.report ||
    !integer(record.departureHeight) ||
    !record.destination?.match(/^2-[1-9]\d*$/) ||
    !record.actor?.fleetId?.match(/^9-[1-9]\d*$/)
  )
    return null
  const { outcome, ore, height } = record.report
  if (!integer(height) || height < record.departureHeight) return null
  const effect =
    outcome === 'won' && integer(ore)
      ? 'taken'
      : outcome === 'lost'
        ? 'repelled'
        : outcome === 'withdrew'
          ? 'withdrew'
          : null
  if (!effect) return null
  const account: Account = {
    ...blank('visitor'),
    planet: Number(record.destination.slice(2)),
    fleet: Number(record.actor.fleetId.slice(2)),
    departure: record.departureHeight,
    fragments: [
      { cause: 'departure', cycle: record.departureHeight, effect: 'left', keep: false },
      { cause: 'resolution', cycle: height, effect, keep: false },
    ],
  }
  return prepare(account, { departure: 'compare', resolution: 'compare' })
}
