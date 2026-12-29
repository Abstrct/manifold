// A temporary vocabulary for an opt-in watch. The page is a sample, never
// the population. No job describes a person, a destination or an outcome.
import { divide, labels, recent, type Kind, type Power, type Queue } from './undertone-model'
import type { Round } from './undertone-watch'

export type Moment = Round & { guild?: Queue; power?: Power }
export type WorkPoint = Readonly<{ voice: number; unit: number; kind: Kind; start: number }>
type Page = { at: number; height: number; points: WorkPoint[] }
export type Impression = Round & { page?: Page; grid?: Power }
export type Memory = {
  voices: ReadonlyMap<string, number>
  units: ReadonlyMap<string, number>
  history: Impression[]
}
export const empty = (): Memory => ({ voices: new Map(), units: new Map(), history: [] })
const label = (set: Map<string, number>, key: string) => {
  let value = set.get(key)
  if (value === undefined) {
    value = set.size + 1
    set.set(key, value)
  }
  return value
}
const observed = (at: number, o: Moment, now: number) =>
  Number.isSafeInteger(at) && at >= o.started && at <= now && !!recent({ at }, now)
export function remember(
  before: Memory,
  o: Moment,
  family: ReadonlySet<string>,
  muted: ReadonlySet<string>,
  now: number,
): Memory {
  const last = before.history.at(-1)
  if (!Number.isSafeInteger(o.id) || o.id < 1 || o.id > 15 || (last && last.id >= o.id)) return before
  const current: Impression = { id: o.id, started: o.started, due: o.due }
  const voices = new Map(before.voices),
    units = new Map(before.units)
  const group = o.guild,
    power = o.power
  const high = Math.max(0, ...before.history.map((s) => s.page?.height ?? 0))
  if (group && observed(group.at, o, now) && group.height > high) {
    const { beyond } = divide(group, family, muted)
    const points = beyond.map((j) => ({
      voice: label(voices, j.player),
      unit: label(units, j.object),
      kind: j.kind,
      start: Number(j.start),
    }))
    current.page = { height: group.height, at: group.at, points }
  }
  if (power && observed(power.at, o, now)) current.grid = { ...power }
  return { voices, units, history: [...before.history, current] }
}

export type Wave = { mode: 'wave'; voices: number[]; kind: Kind; start: number }
export type Target =
  | { mode: 'all' }
  | { mode: 'voice'; voice: number }
  | { mode: 'task'; point: WorkPoint }
  | Wave
  | { mode: 'grid' }
export type Mode = Target['mode']
const number = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 3 })
export const watts = (x: number) => number(x) + ' W'
export const count = (n: number, word: string) => number(n) + ' ' + word + (n === 1 ? '' : 's')
const unique = (points: WorkPoint[]) => [...new Set(points.map((p) => p.voice))]
export const chorus: Target = { mode: 'all' }
export const grid: Target = { mode: 'grid' }
export const voice = (voice: number): Target => ({ mode: 'voice', voice })
export const task = (point: WorkPoint): Target => ({ mode: 'task', point })
const same = (a: WorkPoint, b: WorkPoint) =>
  a.voice === b.voice && a.unit === b.unit && a.kind === b.kind && a.start === b.start
export function visible(page: Page, target: Target) {
  switch (target.mode) {
    case 'all':
      return page.points
    case 'voice':
      return page.points.filter((p) => p.voice === target.voice)
    case 'task':
      return page.points.filter((p) => same(p, target.point))
    case 'wave':
      return page.points.filter(
        (p) => p.kind === target.kind && p.start === target.start && target.voices.includes(p.voice),
      )
    case 'grid':
      return []
  }
}
function waves(points: WorkPoint[]) {
  const starts = new Map<string, Wave>()
  for (const p of points) {
    const key = p.kind + '-' + p.start
    const item = starts.get(key) || { mode: 'wave', kind: p.kind, start: p.start, voices: [] }
    if (!item.voices.includes(p.voice)) item.voices.push(p.voice)
    starts.set(key, item)
  }
  const result: Wave[] = []
  for (const w of starts.values()) {
    if (w.voices.length < 3) continue
    w.voices.sort((a, b) => a - b)
    result.push(w)
  }
  return result.sort((a, b) => b.start - a.start || b.voices.length - a.voices.length)
}
export const keyFor = (t: Target) => {
  switch (t.mode) {
    case 'all':
    case 'grid':
      return t.mode
    case 'voice':
      return t.mode + t.voice
    case 'task':
      return [t.mode, t.point.voice, t.point.kind, t.point.start, t.point.unit].join('-')
    case 'wave':
      return [t.mode, t.kind, t.start, ...t.voices].join('-')
  }
}
export function name(t: Target) {
  switch (t.mode) {
    case 'all':
      return 'All voices'
    case 'voice':
      return 'Voice ' + t.voice
    case 'task':
      return 'Voice ' + t.point.voice + ' · ' + labels[t.point.kind] + ' · Machine ' + t.point.unit
    case 'wave':
      return labels[t.kind] + ' · cycle ' + number(t.start) + ' · ' + count(t.voices.length, 'voice')
    case 'grid':
      return 'Shared draw'
  }
}
export function source(s: Impression, target: Target) {
  return target.mode === 'grid' ? s.grid : s.page
}
export function comparable(before: Impression, next: Impression, t: Target) {
  const a = source(before, t),
    b = source(next, t)
  return !!(
    a &&
    b &&
    next.id === before.id + 1 &&
    before.started < next.started &&
    a.at < b.at &&
    recent(a, b.at) &&
    (t.mode === 'grid' || before.page!.height < next.page!.height)
  )
}
// Never stitch a return across a missing request, a stale page or a
// repeated cycle. An alias can persist even when its continuity does not.
function run(history: Impression[], t: Target) {
  let i = history.length - 1
  while (i > 0 && comparable(history[i - 1], history[i], t)) i--
  return history.slice(Math.max(0, i))
}
export function census(history: Impression[]) {
  const pages = run(history, chorus)
    .map((s) => s.page)
    .filter((v): v is Page => !!v)
  const page = pages.at(-1),
    prior = pages.at(-2)
  const points = page?.points || []
  const present = unique(points)
  const previous = new Set(unique(prior?.points || []))
  const seen = new Set(pages.slice(0, -2).flatMap((p) => unique(p.points)))
  const entered = prior ? present.filter((id) => !previous.has(id)) : []
  const returned = entered.filter((id) => seen.has(id))
  const fresh = entered.filter((id) => !seen.has(id))
  const absent = prior ? [...previous].filter((id) => !present.includes(id)) : []
  const starts = prior ? points.filter((j) => j.start > prior.height) : []
  const joined = waves(points)
  const currentWaves = prior ? joined.filter((w) => w.start > prior.height) : []
  const consecutive = pages.length
  return { present, points, entered, returned, fresh, absent, starts, joined, currentWaves, consecutive }
}
export function options(history: Impression[], target: Target) {
  const c = census(history)
  const all: Record<Mode, Target[]> = { all: [], voice: [], task: [], wave: [], grid: [] }
  const last = history.at(-1)
  if (last?.page) {
    all.all.push(chorus)
    all.voice = [...new Set([...c.returned, ...c.fresh, ...c.present])].map(voice)
    all.task = [...c.points].sort((a, b) => b.start - a.start).map(task)
    all.wave = c.joined
  }
  if (last?.grid) all.grid.push(grid)
  const choices = all[target.mode]
  if (!choices.some((t) => keyFor(t) === keyFor(target))) choices.unshift(target)
  return all
}
export function measure(s: Impression, t: Target) {
  if (t.mode === 'grid') return s.grid?.load
  if (!s.page) return
  const found = visible(s.page, t)
  return t.mode === 'voice' ? found.length : unique(found).length
}
export type Turn =
  'unknown' | 'begin' | 'enter' | 'return' | 'same' | 'wave' | 'away' | 'quiet' | 'higher' | 'lower' | 'shift'
export type Sight = { turn: Turn; summary: string; detail: string; quantity?: number }
// A changing chorus must play the voice or wave that actually changed.
// Row order on the guild page carries no temporal meaning.
export function accentSource(history: Impression[], turn: Turn): { voice?: number; kind?: Kind } {
  const c = census(history)
  if (turn === 'wave') return { kind: (c.currentWaves[0] ?? c.joined[0])?.kind }
  if (turn === 'away') return { voice: c.absent[0] }
  if (turn === 'enter' || turn === 'return') {
    const voice = turn === 'enter' ? c.fresh[0] : c.returned[0]
    return { voice, kind: c.points.find((p) => p.voice === voice)?.kind }
  }
  if (turn === 'shift') {
    const prior = history.at(-2)?.page?.points || []
    const added = c.starts[0] ?? c.points.find((p) => !prior.some((old) => same(p, old)))
    if (added) return { voice: added.voice, kind: added.kind }
  }
  return { kind: c.points[0]?.kind }
}
const unknown: Sight = {
  turn: 'unknown',
  summary: 'The trace breaks.',
  detail: 'No comparable reading. A gap can never tell me that a voice fell silent.',
}

export function sight(history: Impression[], target: Target): Sight {
  const series = run(history, target)
  const last = series.at(-1),
    previous = series.at(-2)
  if (!last) return unknown
  const n = measure(last, target)
  if (n === undefined) return unknown
  const past = previous && measure(previous, target)
  const result = (turn: Turn, summary: string, detail: string): Sight => ({ turn, summary, detail, quantity: n })
  if (target.mode === 'grid') {
    if (past === undefined)
      return result(
        'begin',
        'Below every hand.',
        watts(n) + ' drawn across the guild. This is the first reading in reach.',
      )
    if (n === past)
      return result(
        'same',
        'The draw holds.',
        watts(n) + ' again. Equal replies cannot tell me whether anything moved between them.',
      )
    return result(
      n > past ? 'higher' : 'lower',
      n > past ? 'More pull.' : 'Less pull.',
      watts(n) + ' now · ' + watts(Math.abs(n - past)) + (n > past ? ' more' : ' less') + ' than the last reply.',
    )
  }
  const points = visible(last.page!, target)
  const wasHere = series.slice(0, -2).some((s) => !!measure(s, target))
  const back = !!n && past === 0 && wasHere
  const fresh = !!n && past === 0 && !back
  if (!n) {
    const silence =
      target.mode === 'all'
        ? 'No other voices in view.'
        : target.mode === 'task'
          ? 'The task faded.'
          : target.mode === 'voice'
            ? 'Voice ' + target.voice + ' is out of view.'
            : 'The wave faded.'
    const moved =
      target.mode === 'task' &&
      last.page!.points.find((p) => p.voice === target.point.voice && p.unit === target.point.unit)
    const detail = moved
      ? 'The same machine now shows ' +
        labels[moved.kind].toLowerCase() +
        ' from cycle ' +
        number(moved.start) +
        '. I cannot verify what happened before.'
      : 'This sample can miss a hand or a task. I cannot tell what happened outside it.'
    return result(past ? 'away' : 'quiet', silence, detail)
  }
  if (target.mode === 'all') {
    const c = census(series)
    const detail =
      count(n, 'voice') +
      ' · ' +
      count(points.length, 'task') +
      (past === undefined
        ? ' in this sample.'
        : ' · ' + c.entered.length + ' appeared, ' + c.absent.length + ' faded.')
    if (c.currentWaves.length) return result('wave', 'One cycle. Many hands.', detail)
    if (c.returned.length)
      return result('return', c.returned.length === 1 ? 'A voice returns.' : 'Voices return.', detail)
    if (c.entered.length)
      return result('enter', c.entered.length === 1 ? 'Another voice.' : 'More voices arrive.', detail)
    if (c.absent.length) return result('away', 'Fewer voices in view.', detail)
    if (past === undefined) return result(c.joined.length ? 'wave' : 'begin', 'A field of strangers.', detail)
    if (
      points.some((p) => !previous!.page!.points.some((old) => same(old, p))) ||
      previous!.page!.points.length !== points.length
    )
      return result('shift', 'Same voices, changed work.', detail)
    return result('same', 'The pattern holds.', detail)
  }
  if (target.mode === 'wave') {
    const prior = previous && new Set(unique(visible(previous.page!, target)))
    const held = prior && past === n && points.every((p) => prior.has(p.voice))
    const detail =
      n +
      ' of ' +
      target.voices.length +
      ' voices show ' +
      labels[target.kind].toLowerCase() +
      ' from cycle ' +
      number(target.start) +
      '. I can hear a shared start. Their intent is unknown.'
    return result(
      back ? 'return' : past === undefined || fresh ? 'wave' : held ? 'same' : 'shift',
      back
        ? 'The wave returns.'
        : held
          ? 'The wave holds.'
          : past === undefined || fresh
            ? 'A shared start.'
            : 'The wave changes.',
      detail,
    )
  }
  if (target.mode === 'task') {
    const job = target.point
    return result(
      back ? 'return' : fresh ? 'enter' : past === undefined ? 'begin' : 'same',
      back ? 'The same task returns.' : past ? 'Still in the queue.' : 'One task in focus.',
      labels[job.kind] +
        ' · Voice ' +
        job.voice +
        ' · started on cycle ' +
        number(job.start) +
        '. A listing means work is waiting.',
    )
  }
  const title = 'Voice ' + target.voice
  const kinds = [...new Set(points.map((p) => labels[p.kind].toLowerCase()))]
  const prior = previous && visible(previous.page!, target)
  const changed =
    !!prior && (prior.length !== points.length || points.some((p) => !prior.some((old) => same(old, p))))
  const sightings = series.filter((s) => measure(s, target)).length
  return result(
    back ? 'return' : fresh ? 'enter' : !prior ? 'begin' : changed ? 'shift' : 'same',
    title +
      (back
        ? ' returns.'
        : fresh
          ? ' enters.'
          : !prior
            ? ' comes through.'
            : changed
              ? ' changes.'
              : ' remains.'),
    count(n, 'task') +
      ' · ' +
      kinds.join(' and ') +
      ' · heard in ' +
      sightings +
      ' of ' +
      series.length +
      ' successive readings.',
  )
}

export type Notice = { target: Target; message: string }
export function notable(history: Impression[]): Notice[] {
  const c = census(history),
    choices: Notice[] = []
  const joined = c.currentWaves[0] || c.joined[0]
  if (joined)
    choices.push({
      target: joined,
      message: count(joined.voices.length, 'voice') + ' · ' + labels[joined.kind] + ' · one cycle',
    })
  if (c.returned.length)
    choices.push({ target: voice(c.returned[0]), message: 'Voice ' + c.returned[0] + ' returned' })
  if (c.starts.length)
    choices.push({ target: task(c.starts[0]), message: 'New start · ' + name(task(c.starts[0])) })
  if (c.fresh.length)
    choices.push({ target: voice(c.fresh[0]), message: 'Voice ' + c.fresh[0] + ' came into view' })
  if (c.absent.length) choices.push({ target: voice(c.absent[0]), message: 'Voice ' + c.absent[0] + ' faded' })
  return choices.slice(0, 4)
}
