import { rig, type Rig } from './energy-path'
import { sampleOre } from './ore-memory'
import type { Player } from './network'
import type { Effect } from './sonify'

// One goal follows one real home. A memory never stores an order or a key.
// Keep the opening reading, changes and their immediate predecessors. This
// lets us recheck a closing credit from the original evidence after reload.
const required = { mine: 3, refine: 6 }
export const maxReadings = 192
type Slot = { unit: string; bound: string; ready: boolean; step: number; last: number }
export type Reading = {
  id: string
  world: string
  at: number
  height: number
  day: number
  seconds: number
  ore: number
  buried: number
  micro: number
  kept: boolean
  visitor: boolean
  mine: Slot
  refine: Slot
}
export type Goal = { v: 1; owner: string; kind: Rig; notes: Reading[]; alphaAt?: number }
const integer = (v: number) => Number.isSafeInteger(v) && v >= 0
const player = (v: string) => typeof v === 'string' && /^1-[1-9]\d{0,19}$/.test(v)
const unit = (v: string) => typeof v === 'string' && (!v || /^5-[1-9]\d{0,19}$/.test(v))
const rigs: Rig[] = ['mine', 'refine']

function valid(r: Reading) {
  return (
    !!r &&
    player(r.id) &&
    typeof r.world === 'string' &&
    /^2-[1-9]\d{0,19}$/.test(r.world) &&
    [r.at, r.height, r.day, r.seconds, r.ore, r.buried, r.micro].every(integer) &&
    r.height > 0 &&
    r.at > 0 &&
    r.seconds > 0 &&
    r.seconds <= 31536000 &&
    Math.floor(r.at / (1000 * r.seconds)) === r.day &&
    (r.day + 15) * r.seconds < 8640000000000 &&
    typeof r.kept === 'boolean' &&
    typeof r.visitor === 'boolean' &&
    rigs.every((k) => {
      const s = r[k]
      return (
        s &&
        unit(s.unit) &&
        unit(s.bound) &&
        typeof s.ready === 'boolean' &&
        (!s.ready || (!!s.unit && (!s.bound || s.bound === s.unit))) &&
        integer(s.step) &&
        s.step < required[k] &&
        (s.last === -1 || (integer(s.last) && s.last <= r.day)) &&
        (!s.step || (s.last >= 0 && s.last >= r.day - 1)) &&
        (s.last !== r.day || !!s.bound)
      )
    })
  )
}

// Read the owner's last credit as well as today's lock. A previous credit
// can date a step we didn't witness. Unknown history never means a miss.
export function imprint(p: Player, keep: boolean, now: number, time: string): Reading | undefined {
  const ore = sampleOre(p, true, now, time)
  if (
    !ore ||
    p.inventoryVerified !== true ||
    !p.productionHeight ||
    p.productionHeight > p.height ||
    p.mine.required !== 3 ||
    Math.floor(Date.parse(time) / (1000 * ore.seconds)) + 1 !== ore.deadline / ore.seconds
  )
    return
  const day = ore.deadline / ore.seconds - 1
  function slot(k: Rig): Slot | undefined {
    const s = p[k],
      u = rig(p, k)
    if (
      typeof s.hasSolved !== 'boolean' ||
      typeof s.solvedDay !== 'string' ||
      !/^(0|[1-9]\d{0,14})$/.test(s.solvedDay) ||
      (!s.hasSolved && s.solvedDay !== '0')
    )
      return
    const last = s.hasSolved ? Number(s.solvedDay) : -1
    if (s.solvedToday !== (last === day)) return
    return {
      unit: u?.id ?? '',
      bound: s.structId ?? '',
      ready: !!u && u.built && u.hp > 0 && (!s.structId || s.structId === u.id),
      step: s.progress,
      last,
    }
  }
  const mine = slot('mine'),
    refine = slot('refine')
  if (!mine || !refine) return
  const r = {
    id: p.id,
    world: p.planetId,
    at: ore.at,
    height: p.productionHeight,
    seconds: ore.seconds,
    day,
    ore: p.ore,
    buried: p.planetOre,
    micro: Math.round(1e6 * p.alpha),
    kept: keep,
    visitor: !!p.visitor,
    mine,
    refine,
  }
  return valid(r) && r.micro / 1e6 === p.alpha ? r : undefined
}
export function begin(owner: string, kind: Rig, r: Reading): Goal | undefined {
  if (player(owner) && rigs.includes(kind) && valid(r)) return { v: 1, owner, kind, notes: [r] }
}
const sameRig = (a: Slot, b: Slot) =>
  !!a.unit && a.unit === b.unit && (!a.bound || a.unit === a.bound) && (!b.bound || b.unit === b.bound)
function follows(a: Reading, b: Reading) {
  return (
    b.id === a.id &&
    b.world === a.world &&
    b.seconds === a.seconds &&
    b.at > a.at &&
    b.height > a.height &&
    rigs.every((k) => {
      if (!sameRig(a[k], b[k])) return true
      if (b[k].last < a[k].last) return false
      if (a.day === b.day && a[k].last === b[k].last && a[k].step !== b[k].step) return false
      return true
    })
  )
}
export function restore(data: unknown, owner: string): Goal | undefined {
  const g = data as Goal
  if (
    !g ||
    g.v !== 1 ||
    !player(owner) ||
    g.owner !== owner ||
    !rigs.includes(g.kind) ||
    !Array.isArray(g.notes) ||
    !g.notes.length ||
    g.notes.length > maxReadings
  )
    return
  if (
    !g.notes.every(
      (r, i) =>
        valid(r) &&
        (!i || (follows(g.notes[i - 1], r) && (i === g.notes.length - 1 || !matched(g.notes[i - 1], r, g.kind)))),
    )
  )
    return
  if (g.alphaAt !== undefined) {
    const at = g.notes.findIndex((r) => r.at === g.alphaAt)
    if (
      g.kind !== 'refine' ||
      at < 0 ||
      (!g.notes[at].mine.step && !g.notes[at].ore) ||
      (at > 0 && matched(g.notes[at - 1], g.notes[at], 'refine'))
    )
      return
  }
  return g
}
function identical(a: Reading, b: Reading) {
  return (
    a.day === b.day &&
    a.ore === b.ore &&
    a.buried === b.buried &&
    a.micro === b.micro &&
    a.visitor === b.visitor &&
    a.kept === b.kept &&
    rigs.every(
      (k) =>
        a[k].step === b[k].step &&
        a[k].last === b[k].last &&
        a[k].unit === b[k].unit &&
        a[k].bound === b[k].bound &&
        a[k].ready === b[k].ready,
    )
  )
}

// Inventory alone cannot distinguish a reward or a returning raid from
// production. Locks alone don't tell us what reached storage.
export function matched(a: Reading, b: Reading, k: Rig) {
  return (
    follows(a, b) &&
    a.day === b.day &&
    b.at - a.at < 105_000 &&
    sameRig(a[k], b[k]) &&
    a[k].ready &&
    b[k].ready &&
    a[k].bound === a[k].unit &&
    b[k].bound === b[k].unit &&
    a[k].last !== a.day &&
    b[k].last === b.day &&
    a[k].step === required[k] - 1 &&
    b[k].step === 0 &&
    (k === 'mine'
      ? a.buried === b.buried + 1 && b.ore === a.ore + 1
      : a.ore === b.ore + 1 && b.micro === a.micro + 1_000_000)
  )
}
// Both restore and remember stop at the first receipt.
export const closed = (g: Goal) => g.notes.length >= 2 && matched(g.notes.at(-2)!, g.notes.at(-1)!, g.kind)
export const sameReading = (a: Reading, b: Reading) =>
  a.id === b.id &&
  a.world === b.world &&
  a.seconds === b.seconds &&
  a.height === b.height &&
  a.at === b.at &&
  identical(a, b)

// Keep the observed cut, even after the original ore goal has closed.
// A later reading may reopen that history only if the home, extractor,
// credits and balances still agree. A gram from before the choice cannot
// become the receipt for this new aim.
export function towardAlpha(g: Goal, live: Reading): Goal | undefined {
  const end = g.notes.at(-1)!
  if (g.kind !== 'mine' || g.notes.length >= maxReadings || (!end.mine.step && !closed(g))) return
  if (!end.mine.ready || !live.mine.ready || !sameRig(end.mine, live.mine)) return
  const notes = sameReading(end, live) ? g.notes : [...g.notes, live]
  if (
    notes !== g.notes &&
    (!closed(g) ||
      notes.length >= maxReadings ||
      live.mine.unit !== end.mine.unit ||
      live.mine.last !== end.mine.last ||
      live.refine.last !== end.refine.last ||
      live.ore !== end.ore ||
      live.micro !== end.micro ||
      live.buried !== end.buried)
  )
    return
  const next = restore({ ...g, kind: 'refine', notes, alphaAt: live.at }, g.owner)
  if (next && !closed(next)) return next
}
export function remember(g: Goal, r: Reading): Goal {
  const end = g.notes.at(-1)!
  if (!valid(r) || !follows(end, r) || g.notes.length >= maxReadings || closed(g)) return g
  // Do not lose the first read of a credit as time advances. Only replace
  // redundant samples *between* changes, never a before/after pair.
  const previous = g.notes.at(-2)
  const notes =
    previous && end.at !== g.alphaAt && identical(previous, end) && identical(end, r)
      ? g.notes.slice(0, -1)
      : g.notes
  return { ...g, notes: [...notes, r] }
}

export type Future = { day: number; rig: Rig; step: number }
export function road(r: Reading, kind: Rig) {
  const next: Rig = kind === 'mine' || !r.ore ? 'mine' : 'refine'
  const path: Future[] = []
  let day = r.day
  function take(k: Rig) {
    const s = r[k]
    if (!s.ready) return k === 'mine' ? 'I need a working extractor.' : 'I need a working refinery.'
    if (k === 'mine') {
      if (!r.buried) return 'The deposit is empty.'
      if (r.kept && r.buried === 1) return 'I promised to leave the last ore.'
    }
    // One lock per slot. Extraction can supply refining in the same window.
    day = Math.max(day, s.last + 1)
    let step = day > s.last + 1 ? 0 : s.step
    while (step < required[k]) {
      path.push({ day, rig: k, step: ++step })
      if (step < required[k]) day++
    }
    return ''
  }
  const need = take(next) || (kind === 'refine' && next === 'mine' ? take('refine') : '')
  return { path, next, need, earliest: need ? undefined : day }
}

type Mark = 'held' | 'credit' | 'dated' | 'miss' | 'unknown' | 'open'
export type Window = {
  day: number
  span: number
  read?: Reading
  mine: Mark
  refine: Mark
  visitor: boolean
  moved: boolean
  drop: number
  broken: { mine: number; refine: number }
  pair?: Rig
}
export function review(g: Goal) {
  const first = g.notes[0],
    last = g.notes.at(-1)!
  const origin = g.notes.find((r) => r.at === g.alphaAt) ?? first
  const rows: Window[] = []
  let previous: Reading | undefined
  const make = (day: number, span = 1): Window => ({
    day,
    span,
    mine: 'unknown',
    refine: 'unknown',
    visitor: false,
    moved: false,
    drop: 0,
    broken: { mine: 0, refine: 0 },
  })
  function finish(row: Window, a: Reading, b: Reading) {
    for (const k of rigs) {
      if (
        row[k] !== 'unknown' ||
        row.span !== 1 ||
        !sameRig(a[k], b[k]) ||
        row.moved ||
        !a[k].ready ||
        !b[k].ready
      )
        continue
      if (b[k].last === row.day) row[k] = 'dated'
      else if (b[k].last < row.day) {
        row[k] = 'miss'
        // The same rig still dates its latest credit before this closed
        // window. That proves a break. A quieter snapshot by itself can't.
        if (a[k].last === row.day - 1) row.broken[k] = a[k].step
      }
    }
  }
  for (const r of g.notes) {
    if (previous && previous.day !== r.day) {
      finish(rows.at(-1)!, previous, r)
      const gap = r.day - previous.day - 1
      // Bound work even if an old or damaged clock spans many years.
      if (gap > 14) rows.push(make(previous.day + 1, gap))
      else
        for (let day = previous.day + 1; day < r.day; day++) {
          const blank = make(day)
          finish(blank, previous, r)
          rows.push(blank)
        }
    }
    if (!previous || previous.day !== r.day) rows.push(make(r.day))
    const row = rows.at(-1)!
    row.read = r
    row.visitor ||= r.visitor
    for (const k of rigs) {
      const s = r[k]
      if (s.last === r.day) row[k] = first[k].last === r.day ? 'held' : 'credit'
      if (previous) {
        if (previous[k].unit !== s.unit || (previous[k].bound && previous[k].bound !== s.bound)) row.moved = true
        if (matched(previous, r, k)) row.pair = k
      }
    }
    if (previous && previous.ore > r.ore && !matched(previous, r, 'refine')) row.drop += previous.ore - r.ore
    previous = r
  }
  const recent = rows.at(-1)!
  for (const k of rigs) if (recent[k] === 'unknown') recent[k] = 'open'
  const tally = (k: Rig) => rows.filter((row) => row[k] === 'credit' || row[k] === 'dated').length
  const gap = rows.reduce((n, row) => n + (row.read ? 0 : row.span), 0)
  const misses = rows.filter((row) => row.day >= origin.day && row[g.kind] === 'miss').length
  const lost = rows.reduce((n, row) => n + row.broken.mine + (g.kind === 'refine' ? row.broken.refine : 0), 0)
  const gained = rows.find((row) => row.pair === g.kind)
  const before = gained ? g.notes.at(-2) : undefined
  const initial = road(origin, g.kind)
  const current = road(last, g.kind)
  return {
    first,
    origin,
    carried: g.alphaAt !== undefined,
    last,
    rows,
    initial,
    current,
    gained,
    before,
    gap,
    misses,
    lost,
    mine: tally('mine'),
    refine: tally('refine'),
  }
}

export type Review = ReturnType<typeof review>
export type Beat = { tone: Effect; caption: string; day: number; future: boolean }
export function expected(view: Review, opening: boolean) {
  const r = opening ? view.origin : view.last
  const { need, path } = opening ? view.initial : view.current
  const beats: Beat[] = []
  if (path.length) {
    beats.push({
      tone: 'ready',
      day: r.day,
      caption: opening ? 'My first hope' : 'If every turn lands',
      future: true,
    })
    for (const f of path)
      beats.push({
        tone: f.rig,
        day: f.day,
        caption: (f.rig === 'mine' ? 'Mine ' : 'Refine ') + f.step + ' / ' + required[f.rig],
        future: true,
      })
  }
  if (need) beats.push({ tone: 'stalled', day: path.at(-1)?.day ?? r.day, caption: need, future: true })
  return beats
}
export function listen(view: Review, kind: Rig, fresh: boolean) {
  const beats: Beat[] = []
  for (const row of view.rows.slice(-8)) {
    const add = (tone: Effect, caption: string) => beats.push({ tone, caption, day: row.day, future: false })
    const n = beats.length
    if (!row.read) add('lost', row.span === 1 ? 'No reading' : 'A gap of ' + row.span + ' windows')
    if (row.visitor) add('visitor', 'A visitor in orbit')
    if (row.moved) add('lost', 'My rigs changed')
    for (const k of rigs) {
      if (kind === 'mine' && k === 'refine') continue
      const label = k === 'mine' ? 'Mining' : 'Refining'
      if (row[k] === 'credit' || row[k] === 'dated' || row[k] === 'held')
        add(
          k === 'mine' ? 'mined' : 'refined',
          label +
            (row[k] === 'held' ? ' already credited' : row[k] === 'dated' ? ' credit dated later' : ' credited'),
        )
      if (row.broken[k]) add('stalled', label + ' streak broken · ' + row.broken[k] + ' lost')
      else if (row[k] === 'miss' && k === kind && row.day >= view.origin.day && (row.read || kind === 'mine'))
        add('stalled', label + ' · no credit')
    }
    if (row.pair === kind) add('done', kind === 'mine' ? 'One more ore in store' : 'One more gram in the vault')
    if (row.drop) add('stalled', 'Store fell · cause unknown')
    if (n === beats.length) add('steady', 'No credit in my reading')
  }
  if (!view.gained && fresh) beats.push(...expected(view, false))
  return beats
}
