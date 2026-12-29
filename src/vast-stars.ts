import { angle, byBearing, inNeed, labels, timbre, type Cluster, type Condition, type Voice } from './vast-field'

export const limit = 8
export const held = 'constellation'
export type Star = {
  id: string
  slot: number
  at: number
  condition: Condition
  task: string
  supply?: string
}
export type Member = { saved: Star; then: Voice; now: Voice; located: boolean; changed: boolean }
const id = (s: string) => typeof s === 'string' && /^1-[1-9]\d{0,18}$/.test(s)
const source = (s: string | undefined) => typeof s === 'string' && /^4-[1-9]\d{0,19}$/.test(s)
const tasks = ['Quiet', 'Extracting', 'Refining', 'Patrolling', 'Building', 'Other work', 'Unknown']
const place = (n: number) => Number.isSafeInteger(n) && n >= 0 && n < 1_000_000

// A remembered mark holds the old sound, never an authority, another
// hand's name or a pointer to a worker. Rebuild the cue from the vocabulary.
export function decodeStars(raw: unknown, owner: string, now: number): Star[] | undefined {
  const packet = raw as { v: number; owner: string; stars: Star[] }
  if (
    !packet ||
    packet.v !== 1 ||
    !id(owner) ||
    packet.owner !== owner ||
    !Array.isArray(packet.stars) ||
    packet.stars.length > limit
  )
    return
  const names = new Set<string>(),
    slots = new Set<number>(),
    stars: Star[] = []
  for (const mark of packet.stars) {
    if (
      !mark ||
      !id(mark.id) ||
      !place(mark.slot) ||
      !Number.isSafeInteger(mark.at) ||
      mark.at <= 0 ||
      mark.at > now ||
      mark.at > 8.64e15 ||
      typeof mark.condition !== 'string' ||
      !Object.hasOwn(labels, mark.condition) ||
      !tasks.includes(mark.task) ||
      (mark.condition === 'missing') !== (mark.task === 'Unknown') ||
      (mark.condition === 'calm' && mark.task !== 'Quiet') ||
      (mark.condition === 'active' && mark.task === 'Quiet') ||
      (mark.supply !== undefined && !source(mark.supply)) ||
      names.has(mark.id) ||
      slots.has(mark.slot)
    )
      return
    const { id: name, slot, at, condition, task, supply } = mark
    names.add(name)
    slots.add(slot)
    stars.push({ id: name, slot, at, condition, task, supply })
  }
  return stars
}
function capture(v: Voice, at: number): Star | undefined {
  if (!v.subject || !id(v.subject) || !place(v.slot) || (v.id !== v.subject && v.condition !== 'missing')) return
  return {
    id: v.subject,
    slot: v.slot,
    at,
    condition: v.condition,
    task: v.task,
    supply: source(v.supply) ? v.supply : undefined,
  }
}

// A group is kept in its entirety or not at all. Never silently take the
// first eight, or admit a new occupant of a remembered place.
export function additions(stars: Star[], voices: Voice[], now: number) {
  const extra: Star[] = []
  let conflict = false
  for (const voice of voices) {
    const star = capture(voice, now)
    if (!star) {
      conflict = true
      break
    }
    const duplicate = (s: Star) => s.id === star.id || s.slot === star.slot
    const match = stars.find(duplicate) ?? extra.find(duplicate)
    if (match) {
      if (match.id !== star.id || match.slot !== star.slot) conflict = true
    } else extra.push(star)
    if (conflict || extra.length + stars.length > limit) break
  }
  const reason = conflict
    ? 'A hand or place changed. Choose again.'
    : !voices.length
      ? 'Choose a hand.'
      : !extra.length
        ? 'Already in my constellation.'
        : extra.length + stars.length > limit
          ? stars.length === limit
            ? 'All eight places are held.'
            : 'Choose a smaller group or one hand at a time.'
          : ''
  return { extra: reason ? [] : extra, reason }
}

export function members(stars: Star[], voices: Voice[]): Member[] {
  const field = new Map(voices.map((v) => [v.slot, v]))
  return stars
    .map((saved) => {
      const { slot, condition, task, supply } = saved
      const match = field.get(slot)
      const found = match?.subject === saved.id ? match : undefined
      const base = { slot, name: found?.name || 'Hand ' + (slot + 1), ...angle(slot) }
      const then: Voice = { ...base, condition, task, supply, sound: timbre(condition, task) }
      // If the identity has gone, hold its old bearing in the comparison.
      // Never light a new occupant there or use its work, power or calling.
      const now: Voice = found ?? { ...base, condition: 'missing', task: 'Unknown', sound: 'lost', supply }
      return {
        saved,
        then,
        now,
        located: !!found,
        changed:
          condition !== now.condition ||
          task !== now.task ||
          (now.condition !== 'missing' && now.supply !== supply),
      }
    })
    .sort((a, b) => byBearing(a.now, b.now))
}

export function groupOf(list: Member[]): Cluster | undefined {
  if (!list.length) return
  const voices = list.map((m) => m.now)
  return { id: held, name: 'My constellation', voices, lead: inNeed(voices)[0] ?? voices[0] }
}
export type Passage = { label: string; voices: Voice[]; memory?: boolean }
export function compare(list: Member[], other?: Passage): Passage[] {
  if (!list.length) return []
  if (other && other.voices.length) return [{ label: 'Constellation', voices: list.map((m) => m.now) }, other]
  return [
    { label: 'As remembered', voices: list.map((m) => m.then), memory: true },
    { label: 'Now', voices: list.map((m) => m.now) },
  ]
}
