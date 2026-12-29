import { point, type Effect } from './sonify'
import type { Calling, Feeling } from './will'

export type Grouping = 'bearing' | 'supply' | 'work'
export type Drill = 'clear' | 'silence' | 'strain'
export type Condition = 'missing' | 'visitor' | 'overload' | 'damage' | 'unknown' | 'thin' | 'active' | 'calm'
export type Voice = {
  slot: number
  name: string
  subject?: string // Ownership of a place can outlive the last reading.
  id?: string // Only fresh, linked observations have an assignable ID.
  supply?: string
  task: string
  margin?: number
  condition: Condition
  component?: string
  sound: Effect
  pan: number
  depth: number
}
export type Cluster = {
  id: string
  name: string
  voices: Voice[]
  lead: Voice
}
export const labels: Record<Condition, string> = {
  missing: 'Out of reach',
  visitor: 'A visitor at home',
  overload: 'Short of power',
  damage: 'Damaged hull',
  unknown: 'Power uncertain',
  thin: 'Under 500 W free',
  active: 'In motion',
  calm: 'No task heard',
}

export const colors: Record<Condition, string> = {
  missing: '#a5b1d7',
  visitor: '#efa3ff',
  overload: '#ff7860',
  damage: '#ff8273',
  unknown: '#bfaddd',
  thin: '#ffad79',
  active: '#ffdc8b',
  calm: '#87f7eb',
}
const order: Condition[] = ['missing', 'visitor', 'overload', 'damage', 'unknown', 'thin', 'active', 'calm']
const effects: Record<Condition, Effect> = {
  missing: 'lost',
  visitor: 'visitor',
  overload: 'power',
  damage: 'damage',
  unknown: 'stalled',
  thin: 'power',
  active: 'work',
  calm: 'steady',
}
const byNeed = (a: Voice, b: Voice) =>
  order.indexOf(a.condition) - order.indexOf(b.condition) || (a.margin ?? 0) - (b.margin ?? 0) || a.slot - b.slot
export const needsCare = (v: Voice) => v.condition !== 'active' && v.condition !== 'calm'
const activity = (task?: string) =>
  !task
    ? 'Quiet'
    : /^refin/i.test(task)
      ? 'Refining'
      : /^(extract|mining)/i.test(task)
        ? 'Extracting'
        : /raid|patrol/i.test(task)
          ? 'Patrolling'
          : /assembl|construct|build|finish/i.test(task)
            ? 'Building'
            : 'Other work'
export const timbre = (state: Condition, task: string) =>
  state !== 'active'
    ? effects[state]
    : task === 'Refining'
      ? 'refine'
      : task === 'Extracting'
        ? 'mine'
        : task === 'Patrolling'
          ? 'raid'
          : 'work'

export function angle(slot: number) {
  const { x, y } = point(slot)
  return { pan: x / 291, depth: y / (slot < 2 ? 265 : 228) }
}

export function hearHand(h: Feeling, linked: boolean, lastSupply?: string): Voice {
  const { slot } = h
  const free = Number.isFinite(h.free) ? h.free : undefined
  const body = h.body?.id === h.id ? h.body : undefined
  let damaged
  if (body)
    for (const unit of body.structs) {
      if (
        unit.built &&
        unit.maxHp > 0 &&
        unit.hp < unit.maxHp &&
        (!damaged || unit.hp / unit.maxHp < damaged.hp / damaged.maxHp)
      )
        damaged = unit
    }
  const condition: Condition = !body
    ? 'missing'
    : body.visitor
      ? 'visitor'
      : free !== undefined && free < 0
        ? 'overload'
        : damaged
          ? 'damage'
          : free === undefined
            ? 'unknown'
            : free < 500
              ? 'thin'
              : h.task
                ? 'active'
                : 'calm'
  const task = body ? activity(h.task) : 'Unknown'
  return {
    slot,
    name: /^\d+-\d+$/.test(h.name) ? 'Hand ' + (slot + 1) : h.name,
    subject: linked ? h.id : undefined,
    id: body && linked ? h.id : undefined,
    supply: (body ? body.substationId : lastSupply) || undefined,
    task,
    margin: body ? free : undefined,
    condition,
    component: damaged ? damaged.name + ' · ' + damaged.hp + '/' + damaged.maxHp + ' hull' : undefined,
    sound: timbre(condition, task),
    ...angle(slot),
  }
}

// Every sensor tick rebuilds the outer hands array. Keep the option list
// and the reef intact when only unrelated clocks or charge have changed.
export function hearField(hands: Feeling[], linked: boolean, sources: Map<string, string>, last: Voice[]) {
  let same = hands.length === last.length
  const voices = hands.map((h, i) => {
    const next = hearHand(h, linked, sources.get(h.id))
    const prior = last[i]
    if (
      prior &&
      prior.slot === next.slot &&
      prior.id === next.id &&
      prior.subject === next.subject &&
      prior.name === next.name &&
      prior.supply === next.supply &&
      prior.margin === next.margin &&
      prior.task === next.task &&
      prior.condition === next.condition &&
      prior.component === next.component
    )
      return prior
    same = false
    return next
  })
  return same ? last : voices
}

// A deterministic sensory rehearsal. No player objects, assignable IDs,
// requests or updates to actual readings enter this model.
export function imagine(count: 128 | 512 | 1024, drill: Drill): Voice[] {
  const tasks = ['Extracting', 'Refining', 'Patrolling', 'Building', 'Quiet', 'Quiet', 'Quiet']
  return Array.from({ length: count }, (_, slot) => {
    const task = tasks[(slot * 23 + (slot >>> 3)) % tasks.length]
    const branch = (slot * 13 + Math.floor(slot / 11)) % 8
    const dark = drill === 'silence' && slot === Math.floor(count * 0.773)
    const strain = drill === 'strain' && branch === 3
    const margin = dark ? undefined : strain ? -50 - ((slot * 43) % 625) : 520 + ((slot * 29) % 1500)
    const condition: Condition = dark ? 'missing' : strain ? 'overload' : task === 'Quiet' ? 'calm' : 'active'
    return {
      slot,
      name: 'Echo ' + (slot + 1),
      supply: 'Current ' + (branch + 1),
      task: dark ? 'Unknown' : task,
      margin,
      condition,
      sound: timbre(condition, task),
      ...angle(slot),
    }
  })
}

const regions = [
  'Lower right',
  'South-east',
  'South-west',
  'Lower left',
  'Upper left',
  'North-west',
  'North-east',
  'Upper right',
]
function branch(v: Voice, group: Grouping) {
  if (group === 'supply') return v.supply || 'Source unknown'
  if (group === 'work') return v.task
  const index = Math.floor(((Math.atan2(v.depth, v.pan) / Math.PI + 2) % 2) * 4)
  return regions[index]
}
const byName = new Intl.Collator(undefined, { numeric: true })
export function cluster(voices: Voice[], group: Grouping): Cluster[] {
  const groups = new Map<string, Cluster>()
  for (const v of voices) {
    const name = branch(v, group)
    const id = group + '/' + name
    const current = groups.get(id)
    if (!current) groups.set(id, { id, name, voices: [v], lead: v })
    else {
      current.voices.push(v)
      if (byNeed(v, current.lead) < 0) current.lead = v
    }
  }
  return [...groups.values()].sort((a, b) => byName.compare(a.name, b.name))
}

export function inNeed(voices: Voice[]) {
  return voices.filter(needsCare).sort(byNeed)
}

// Bound the number of audible representatives. Even one unreachable world
// takes precedence over every quiet one in its part of the field.
export function sweep(groups: Cluster[], selected?: Cluster, solo?: Voice) {
  if (solo) return [solo]
  const candidates = selected ? [...selected.voices] : groups.map((g) => g.lead)
  candidates.sort(byBearing)
  if (candidates.length <= 8) return candidates
  // Bin by population, not absolute pan. A narrow branch can hold hundreds
  // of hands on the same side. Its eight witnesses still stay in place.
  const step = candidates.length / 8
  const bins: Voice[] = []
  for (let i = 0; i < 8; i++) {
    let lead = candidates[Math.floor(i * step)]
    for (let j = Math.floor(i * step) + 1; j < Math.floor((i + 1) * step); j++) {
      if (byNeed(candidates[j], lead) < 0) lead = candidates[j]
    }
    bins.push(lead)
  }
  return bins
}

export const byBearing = (a: Voice, b: Voice) => a.pan - b.pan || a.slot - b.slot
export function nearby(voices: Voice[], slot: number | undefined, direction: -1 | 1) {
  if (!voices.length) return
  const here = voices.find((v) => v.slot === slot)
  let closest: Voice | undefined
  let wrap = voices[0]
  for (const v of voices) {
    if (byBearing(v, wrap) * direction < 0) wrap = v
    if (here && byBearing(v, here) * direction > 0 && (!closest || byBearing(v, closest) * direction < 0))
      closest = v
  }
  return closest || wrap
}

type Roles = Record<string, Calling>
export type Change = { id: string; before?: Calling; after?: Calling }
// Instinct's roster follows the linked identity order, independent of
// where these hands are heard or which order the player kept them in.
export function callingScope(voices: Voice[], linked: string[], limit: number) {
  const roster = new Set(linked.slice(0, limit))
  const heard = voices.filter((v) => v.id && v.condition !== 'missing')
  const eligible = heard.filter((v) => roster.has(v.id!))
  return { eligible, silent: voices.length - heard.length, outside: heard.length - eligible.length }
}
export function prepareCalling(voices: Voice[], roles: Roles, calling: Calling | undefined): Change[] {
  const changes: Change[] = []
  const seen = new Set<string>()
  for (const { id, condition } of voices) {
    if (!id || condition === 'missing' || roles[id] === calling || seen.has(id)) continue
    seen.add(id)
    changes.push({ id, before: roles[id], after: calling })
  }
  return changes
}
// Preserve edits made elsewhere in the meantime, including on undo.
export function applyCalling(roles: Roles, changes: Change[], undo = false) {
  const next = { ...roles }
  for (const { id, before, after } of changes) {
    const current = undo ? after : before
    const target = undo ? before : after
    if (next[id] !== current) continue
    if (target) next[id] = target
    else delete next[id]
  }
  return next
}
