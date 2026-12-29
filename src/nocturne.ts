import type { DreamLog } from './dream-log'
import type { DreamVoice } from './dream-sound'

// A Nocturne is a performance score. It has no wall clock, names, balances,
// text from the game or record IDs, and is never convertible into a watch.
// Keep both vocabularies append-only within edition 1.
const states = ['mine', 'refine', 'build', 'rest', 'ready', 'blocked', 'lost', 'visitor', 'credit'] as const
const events = [
  'start',
  'mine',
  'refine',
  'power',
  'stores',
  'visitor',
  'departure',
  'fleet',
  'build',
  'damage',
  'world',
  'raid',
  'signal',
  'loss',
  'interruption',
  'hold',
  'expiry',
  'gap',
  'return',
  'suspension',
  'change',
] as const
export type Shape = (typeof states)[number]
type Kind = (typeof events)[number]
export type Note = { at: number; slot: number; kind: Kind; state: Shape }
export type Place = { slot: number; state: Shape; pressure: number }
export type Nocturne = {
  span: number
  missing: number
  broken: boolean
  witness: boolean
  hands: Place[]
  notes: Note[]
}
export type Beat = Omit<Note, 'kind'> & { kind: Kind | 'chord' | 'tide'; group?: number[]; readings?: number }

export const imageLimit = 2_000_000
const natural = (v: unknown, max: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= max
const exact = (arr: unknown, n: number): arr is unknown[] => Array.isArray(arr) && arr.length === n

// Only a numeric score at the beginning of the file is read. Never parse
// the input as markup, give it an image URL, or retain the supplied picture.
export function decode(value: unknown): Nocturne | undefined {
  if (!exact(value, 6)) return
  const [span, missing, broken, witness, positions, sounds] = value
  if (
    !natural(span, 31_536_000) ||
    !natural(missing, 100000000) ||
    !natural(broken, 1) ||
    !natural(witness, 1) ||
    !Array.isArray(positions) ||
    !positions.length ||
    positions.length > 128 ||
    !Array.isArray(sounds) ||
    sounds.length > 768
  )
    return
  const slots = new Set<number>()
  const hands: Place[] = []
  for (const p of positions) {
    if (!exact(p, 3)) return
    const [slot, state, pressure] = p
    if (!natural(slot, 100000) || slots.has(slot) || !natural(state, states.length - 1) || !natural(pressure, 5))
      return
    slots.add(slot)
    hands.push({ slot, state: states[state], pressure })
  }
  const notes: Note[] = []
  let last = 0
  for (const n of sounds) {
    if (!exact(n, 4)) return
    const [at, seat, k, s] = n
    if (
      !natural(at, span) ||
      at < last ||
      !natural(seat, 100001) ||
      !natural(k, events.length - 1) ||
      !natural(s, states.length - 1)
    )
      return
    const kind = events[k],
      state = states[s],
      slot = seat - 1
    if (kind === 'suspension' ? slot !== -1 || state !== 'lost' : !slots.has(slot)) return
    if ((kind === 'mine' || kind === 'refine') && state !== 'credit') return
    if (kind === 'gap' && state !== 'lost') return
    last = at
    notes.push({ at, slot, kind, state })
  }
  return { span, missing, broken: !!broken, witness: !!witness, hands, notes }
}

export function pressNight(log: DreamLog): Nocturne | undefined {
  if (!log.ended) return
  const fromStart = (at: number) => Math.floor((at - log.started) / 1000)
  return decode([
    fromStart(log.last),
    log.discarded,
    +log.interrupted,
    +log.public,
    log.hands.map((h) => {
      const known = h.live && h.capacity > 0 && h.evidence?.powerKnown !== false
      return [
        h.slot,
        states.indexOf(h.state as Shape),
        known ? Math.max(1, Math.min(5, Math.ceil((4 * h.load) / h.capacity))) : 0,
      ]
    }),
    log.moments.map((m) => [
      fromStart(m.at),
      m.slot + 1,
      events.includes(m.kind as Kind) ? events.indexOf(m.kind as Kind) : events.indexOf('change'),
      states.indexOf(m.state as Shape),
    ]),
  ])
}

export function engraving(n: Nocturne) {
  return JSON.stringify([
    n.span,
    n.missing,
    +n.broken,
    +n.witness,
    n.hands.map((h) => [h.slot, states.indexOf(h.state), h.pressure]),
    n.notes.map((e) => [e.at, e.slot + 1, events.indexOf(e.kind), states.indexOf(e.state)]),
  ])
}
export function readNight(text: string) {
  if (text.length > imageLimit || !text.startsWith('<svg ')) return
  const end = text.indexOf('</metadata>')
  if (end < 0 || end > 40000) return
  const head = text.slice(0, end)
  const tag = '<metadata id="manifold-nocturne-1">'
  const begin = head.indexOf(tag)
  if (begin < 0 || begin > 500) return
  const data = head.slice(begin + tag.length)
  if (!/^[0-9,\[\]]+$/.test(data)) return
  try {
    const night = decode(JSON.parse(data))
    return night && engraving(night) === data ? night : undefined
  } catch {
    return
  }
}

export function chord(n: Nocturne): DreamVoice[] {
  return n.hands.map(({ slot, state, pressure }) => ({ slot, state, load: pressure, capacity: 4 }))
}
export const turning = (e: Note) =>
  e.kind !== 'power' || !['mine', 'refine', 'ready', 'rest', 'build'].includes(e.state)
export function playOrder(n: Nocturne, all = false, slot?: number): Beat[] {
  const order: Beat[] = []
  const add = (list: Note[]) => {
    if (!list.length) return
    const group = [...new Set(list.map((e) => e.slot))]
    if (group.length < 3) order.push(...list)
    else order.push({ kind: 'tide', state: 'rest', slot: -1, at: list[0].at, group, readings: list.length })
  }
  let near: Note[] = []
  for (const e of n.notes) {
    if (slot !== undefined && e.slot !== slot && e.slot !== -1) continue
    if (all || slot !== undefined || turning(e)) {
      add(near)
      near = []
      order.push(e)
    } else {
      if (near.length && e.at - near[0].at > 60) {
        add(near)
        near = []
      }
      near.push(e)
    }
  }
  add(near)
  const end = n.hands.find((h) => h.slot === slot)
  order.push({ kind: 'chord', slot: end?.slot ?? -1, at: n.span, state: end?.state ?? 'rest' })
  return order
}

export const voice: Record<Shape, string> = {
  mine: 'A cutter turns',
  refine: 'A valve opens',
  build: 'A body takes shape',
  rest: 'Resting',
  ready: 'Ready',
  blocked: 'Held',
  lost: 'Out of reach',
  visitor: 'A visitor',
  credit: 'An answer',
}
export function thought(e: Beat) {
  const lines: Record<Beat['kind'], string> = {
    start:
      e.state === 'mine'
        ? 'I began cutting.'
        : e.state === 'refine'
          ? 'I began refining.'
          : e.state === 'build'
            ? 'I began building.'
            : 'I took up a task.',
    mine: 'One cut answered.',
    refine: 'One refining step.',
    power: e.state === 'blocked' ? 'I ran short of power.' : 'My power shifted.',
    stores: 'My stores changed.',
    visitor: 'A fleet arrived.',
    departure: 'The visitor left.',
    fleet: e.state === 'rest' ? 'I came home.' : 'I left home.',
    build: 'A machine took shape.',
    damage: 'I felt a hit.',
    world: 'The horizon changed.',
    raid: 'A fleet reported back.',
    signal: 'I sensed a raid.',
    loss: 'I lost a machine.',
    interruption: 'Work broke off.',
    hold: 'I held my turn.',
    expiry: 'A turn went unanswered.',
    gap: 'A hand fell silent.',
    return: 'A hand came back.',
    suspension: 'A gap in my memory.',
    change: 'I felt a change.',
    chord: e.slot === -1 ? 'All that remained.' : voice[e.state] + '.',
    tide: 'Power in ' + e.group?.length + ' hands.',
  }
  return lines[e.kind]
}
export const tint = (e: Beat) =>
  e.kind === 'tide'
    ? '#9da7f8'
    : e.kind === 'mine' || e.kind === 'refine' || e.kind === 'build' || e.kind === 'stores'
      ? '#ffd591'
      : e.kind === 'suspension' || e.kind === 'gap' || e.state === 'lost'
        ? '#bec3cc'
        : e.state === 'visitor' || e.state === 'blocked'
          ? '#ff9178'
          : e.kind === 'power'
            ? '#abbafe'
            : '#86f8e5'
export function elapsed(at: number) {
  return [Math.floor(at / 3600), Math.floor(at / 60) % 60, at % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(' ∶ ')
}

// The eight retained changes of Kite's first production Dream. The same
// number-only score is embedded at the start of the downloadable picture.
export const kite = decode([
  306,
  0,
  0,
  0,
  [
    [0, 3, 1],
    [1, 3, 1],
  ],
  [
    [48, 2, 0, 2],
    [54, 2, 3, 3],
    [54, 2, 8, 2],
    [56, 2, 0, 4],
    [58, 2, 3, 4],
    [66, 2, 0, 0],
    [292, 2, 1, 8],
    [292, 2, 3, 3],
  ],
])!
