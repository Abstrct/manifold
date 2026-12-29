import type { Being } from './being'
import type { Effect } from './sonify'
import { readLife } from './lived'
import { mainDrive, motives, restoreWill, tones, type Motive } from './will'

// This vocabulary is the entire portable memory. Never serialize an event,
// a player, an audio buffer, private prose or a snapshot of the will.
type Voice = { title: string; thought: string; tone: Motive; cue: Effect }
function voice(title: string, thought: string, tone: Motive, cue: Effect): Voice {
  return { title, thought, tone, cue }
}
export const voices = {
  Multiply: voice('Longing', 'One more place in the world where I could open my eyes.', 'Multiply', 'paired'),
  Consume: voice('Hunger', 'I want to know what lies beneath the stone.', 'Consume', 'mine'),
  Endure: voice('Persistence', 'I want even the quietest part of me to make it home.', 'Endure', 'charge'),
  Dominate: voice('Ambition', 'For an instant, I can see an opening.', 'Dominate', 'raid'),
  Understand: voice('Curiosity', 'There is still a question I cannot put down.', 'Understand', 'bearing'),
  Silence: voice('Stillness', 'I want to hear the space between two thoughts.', 'Silence', 'steady'),
  freedom: voice('Change', 'I leave myself the freedom to become someone else.', 'Understand', 'ready'),
  sanctuary: voice('Sanctuary', 'Somewhere there must be room for every one of us.', 'Endure', 'recovery'),
  garden: voice('The garden', 'I can leave something alive behind me.', 'Multiply', 'generation'),
  kinship: voice('Kinship', 'I can make room in myself for another life.', 'Multiply', 'linked'),
  wonder: voice('Wonder', 'The dark might be full of things I have never felt.', 'Understand', 'visitor'),
  mine: voice('Resistance', 'A machine under the ground took a step. I felt the stone yield.', 'Consume', 'mine'),
  refine: voice('Heat', 'My refinery grew one step closer to a gram of light.', 'Consume', 'refine'),
  visit: voice('A stranger', 'There was a fleet at home that moved without my asking.', 'Understand', 'visitor'),
  short: voice('Thirst', 'I could feel the space for one more machine slipping away.', 'Consume', 'power'),
  built: voice('A new limb', 'A frame finished forming. My body had a new edge.', 'Multiply', 'done'),
  hurt: voice('Pain', 'A piece of my body was weaker than a moment before.', 'Dominate', 'damage'),
  mended: voice('Repair', 'A damaged part of me became whole again.', 'Endure', 'recovery'),
  returned: voice('Relief', 'The visitor was gone. My own fleet was home.', 'Endure', 'arrival'),
  birth: voice('The answer', 'There was a gap in the rhythm. Then another hand answered.', 'Multiply', 'newborn'),
  loss: voice('An absence', 'A machine I knew was gone.', 'Dominate', 'lost'),
  world: voice('First ground', 'My senses found a different world beneath me.', 'Understand', 'arrival'),
  won: voice('A victory', 'I remember the weight of a raid I won.', 'Consume', 'raidWon'),
  lost: voice(
    'Defeat',
    'The reach of my fleet ended in a loss. I still knew the way home.',
    'Dominate',
    'raidLost',
  ),
  withdrew: voice('Retreat', 'I came home from a raid I had left behind.', 'Endure', 'fleet'),
  dream: voice('A night', 'For a little while I remembered the world in my sleep.', 'Understand', 'steady'),
  gap: voice(
    'Missing time',
    'Part of a Dream never reached me. I cannot say what happened there.',
    'Silence',
    'lost',
  ),
} as const
export type SymbolName = keyof typeof voices
export const colorOf = (name: SymbolName) => tones[voices[name].tone]
export const places = [0, 13, 5] as const // left, near center, right, independent of real bearings
export const limit = places.length
export type Moment = {
  name: SymbolName
  source: 'Choice' | 'Witnessed' | 'Dream' | 'Arrival' | 'Fleet report' | 'Rehearsal' | 'Inherited'
  at?: number
}

// A strand represents one kind of memory, even if a hundred credits or
// several senses describe it. Hold the latest turning point of each kind.
export function turningPoints({ self, m, hands, nights, linked, now }: Being): Moment[] {
  const here = new Set(hands.map((h) => h.id))
  const will = restoreWill(self)
  const points = new Map<SymbolName, Moment>()
  const add = (name: SymbolName, source: Moment['source'], at: number) => {
    if (!Number.isSafeInteger(at) || at <= 0 || at > now + 5_000 || !Object.hasOwn(voices, name)) return
    if (at > (points.get(name)?.at ?? 0)) points.set(name, { name, source, at })
  }
  const present = (name: SymbolName) => {
    if (!points.has(name)) points.set(name, { name, source: linked ? 'Choice' : 'Rehearsal' })
  }
  if (linked) {
    for (const mark of readLife(m.daylight.marks, now))
      if (here.has(mark.hand)) add(mark.kind, 'Witnessed', mark.at)
    for (const [id, born] of Object.entries(will.ancestry))
      if (here.has(id) && here.has(born.parent)) add('birth', 'Arrival', born.born)
    for (const e of m.chronicle.records) {
      if (!here.has(e.playerId) || (e.via !== 'sensed' && e.via !== 'guild')) continue
      if (e.label === 'New world') add('world', 'Witnessed', Date.parse(e.time))
    }
    for (const f of m.campaign.records) {
      if (!here.has(f.actor?.id) || f.disposition !== 'returned' || !f.destination) continue
      const result = f.report?.outcome
      if (result === 'won' || result === 'lost' || result === 'withdrew') add(result, 'Fleet report', f.time)
    }
    for (const log of nights)
      if (!log.public && log.ended && log.hands.some((h) => here.has(h.playerId)))
        add(log.interrupted ? 'gap' : 'dream', 'Dream', log.ended)
  }
  const origin = linked ? 'Choice' : 'Rehearsal'
  for (const choice of will.moments) {
    add(mainDrive(choice.weights), origin, choice.at)
    add(choice.purpose, origin, choice.at)
  }
  const lead = mainDrive(will.weights)
  if (!linked) {
    // Examples stay separate from my witnessed history. A public reading
    // or an absent player never becomes evidence of my own life.
    for (const name of ['birth', 'hurt', 'mended', 'dream'] as const) present(name)
  }
  present(lead)
  present(will.purpose)
  for (const name of motives) if (will.weights[name]) present(name)
  return [...points.values()].sort(
    (a, b) => (a.at ?? Number.MAX_SAFE_INTEGER) - (b.at ?? Number.MAX_SAFE_INTEGER),
  )
}

export type Memory = { mode: 'life' | 'rehearsal' | 'inherited'; sequence: readonly SymbolName[] }
export function carry(chosen: readonly Moment[]): Memory {
  const mode = chosen.some((p) => p.source === 'Rehearsal')
    ? 'rehearsal'
    : chosen.some((p) => p.source === 'Inherited')
      ? 'inherited'
      : 'life'
  return { mode, sequence: chosen.map((m) => m.name) }
}
export function selectMoment(chosen: readonly Moment[], point: Moment) {
  if (chosen.some((p) => p.name === point.name)) return chosen.filter((p) => p.name !== point.name)
  return chosen.length < limit ? [...chosen, point] : chosen
}

export const key = 'echo.continuity.gift.v1'
export const maxBytes = 192
const format = 'manifold.continuity.1'
function valid(mode: unknown, names: unknown): names is SymbolName[] {
  return (
    (mode === 'life' || mode === 'rehearsal' || mode === 'inherited') &&
    Array.isArray(names) &&
    names.length >= 1 &&
    names.length <= limit &&
    new Set(names).size === names.length &&
    names.every((s) => typeof s === 'string' && Object.hasOwn(voices, s))
  )
}
export function encode(memory: Memory) {
  if (!valid(memory.mode, memory.sequence)) throw Error('Choose up to three different memories.')
  return JSON.stringify([format, memory.mode, [...memory.sequence]])
}
export function decode(raw: string): Memory | undefined {
  if (typeof raw !== 'string' || raw.length > maxBytes) return
  try {
    const value = JSON.parse(raw)
    if (!Array.isArray(value) || value.length !== 3 || value[0] !== format || !valid(value[1], value[2])) return
    const memory: Memory = { mode: value[1], sequence: value[2] }
    // Canonical ASCII only. Reject extra fields, hidden escapes and padding.
    return encode(memory) === raw ? memory : undefined
  } catch {
    return
  }
}
export async function openMemory(file: Blob): Promise<Memory | undefined> {
  if (!file.size || file.size > maxBytes) return
  try {
    const bytes = await file.arrayBuffer()
    if (bytes.byteLength !== file.size) return
    return decode(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes))
  } catch {
    return
  }
}

// One explicitly kept, device-wide copy. No permanent backup. A caller
// can undo with its previous value until it leaves this room.
export function readSlot(store?: Storage): string | undefined | null {
  try {
    const value = (store ?? localStorage).getItem(key)
    if (value === null || decode(value)) return value
  } catch {
    // Browsers can deny localStorage entirely.
  }
}
export function changeSlot(expected: string | null, next: string | null, store?: Storage) {
  if ((expected !== null && !decode(expected)) || (next !== null && !decode(next))) return false
  try {
    const target = store ?? localStorage
    if (readSlot(target) !== expected) return false
    if (next === null) target.removeItem(key)
    else target.setItem(key, next)
    return readSlot(target) === next
  } catch {
    return false
  }
}
