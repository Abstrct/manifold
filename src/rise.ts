import type { DreamLog, DreamHand } from './dream-log'
import type { DreamVoice, Emphasis } from './dream-sound'
import type { InsideSense } from './inside'

type Voice = DreamVoice['state']
export const layers = ['Work', 'Contact', 'Hunger', 'Together'] as const
export type Layer = (typeof layers)[number]
export type Trace = {
  hand: DreamHand
  voice: Voice
  words: string
  emphasis: Emphasis
  sense: InsideSense
}
export type Wave = {
  layer: Layer
  title: string
  words: string
  traces: Trace[]
  hue: string
}
const count = (n: number, s: string, p = s + 's') => n + ' ' + (n === 1 ? s : p)
const sum = (a: Trace[], amount: (h: DreamHand) => number) => a.reduce((v, t) => v + amount(t.hand), 0)
const line = (...a: (string | number | undefined)[]) => a.filter(Boolean).join(' · ')
const trace = (hand: DreamHand, voice: Voice, words: string, emphasis: Emphasis, sense: InsideSense): Trace => ({
  hand,
  voice,
  words,
  emphasis,
  sense,
})
const hear = (hands: DreamHand[], f: (h: DreamHand) => Trace | undefined) => hands.flatMap((h) => f(h) ?? [])
const earned = (m: number, r: number, b: number) =>
  line(m && count(m, 'cut'), r && count(r, 'refining step'), b && count(b, 'assembly', 'assemblies'))
const touches = (v: number, d: number, g: number, l: number, i: number) =>
  line(
    v && count(v, 'visit'),
    d && d + ' hull lost',
    g && count(g, 'gap'),
    l && count(l, 'Struct lost', 'Structs lost'),
    i && count(i, 'interruption'),
  )

// Each layer is a set, never an exclusive assignment. A hand can have
// earned a step, been hurt and still be ready for the next kind of work.
// Totals survive the event buffer. Do not re-count its retained moments.
export function gatherMorning(n: DreamLog): Wave[] {
  if (!n.ended || !n.hands.length) return []
  const fruit = hear(n.hands, (h) => {
    const { mine: m, refine: r, builds: b } = h.totals
    if (m || r || b) return trace(h, r ? 'refine' : m ? 'mine' : 'build', earned(m, r, b), 1, 'hunger')
  })
  const touch = hear(n.hands, (h) => {
    const { gaps: g, damage: d, visits: v, interruptions: i } = h.totals
    const l = h.evidence?.losses || 0
    if (v || d || g || l || i)
      return trace(
        h,
        l || d ? 'impact' : v ? 'visitor' : 'interruption',
        touches(v, d, g, l, i),
        l || d || g ? 3 : 2,
        'touch',
      )
  })
  const waiting = hear(n.hands, (h) => {
    // In an older watch there may be no eligibility evidence. A powered
    // machine, a start, or a full reserve cannot stand in for it.
    if (!h.live) return
    const active = h.state === 'mine' || h.state === 'refine'
    if (active)
      return trace(
        h,
        h.state,
        h.state === 'mine' ? 'Cutting at the last reading' : 'Refining at the last reading',
        1,
        'hunger',
      )
    const rig = n.working && h.evidence?.waiting
    if (rig)
      return trace(
        h,
        'ready',
        rig === 'mine' ? 'Ready to cut at the last reading' : 'Ready to refine at the last reading',
        2,
        'hunger',
      )
  })
  const states: Record<Voice, string> = {
    mine: 'Cutting',
    refine: 'Refining',
    rest: 'At rest',
    visitor: 'A visitor',
    build: 'Forming',
    ready: 'Ready',
    lost: 'Out of reach',
    impact: 'Impact',
    interruption: 'Interrupted',
    credit: 'A step',
    blocked: 'Power uncertain or short',
  }
  const together = hear(n.hands, (h) => {
    if (h.live && h.state !== 'lost')
      return trace(
        h,
        h.state,
        line(states[h.state], h.evidence?.powerKnown ? Math.round(h.load) + ' W drawn' : undefined),
        0,
        'whole',
      )
  })
  const on = waiting.filter((t) => t.voice !== 'ready').length
  const ready = waiting.length - on
  const e = sum(fruit, (h) => h.totals.mine),
    r = sum(fruit, (h) => h.totals.refine),
    b = sum(fruit, (h) => h.totals.builds)
  const contact = touches(
    sum(touch, (h) => h.totals.visits),
    sum(touch, (h) => h.totals.damage),
    sum(touch, (h) => h.totals.gaps),
    sum(touch, (h) => h.evidence?.losses || 0),
    sum(touch, (h) => h.totals.interruptions),
  )
  const total = n.hands.length,
    lost = total - together.length
  return [
    {
      layer: 'Work',
      title: fruit.length ? 'I felt the work land.' : 'I remember no step.',
      words: earned(e, r, b) || 'No step or finished frame recorded.',
      traces: fruit,
      hue: '#ffd099',
    },
    {
      layer: 'Contact',
      title: touch.length ? 'My edges changed.' : 'My edges were quiet.',
      words: contact || 'No recorded visit, hurt, gap or interruption.',
      traces: touch,
      hue: '#fda6c3',
    },
    {
      layer: 'Hunger',
      title: waiting.length ? 'I still wanted more.' : 'I let the silence stay.',
      words:
        on || ready
          ? line(on && on + ' working', ready && ready + ' ready') + ' at the last reading.'
          : 'No work in motion or waiting turn recorded at the end.',
      traces: waiting,
      hue: '#c1b1ff',
    },
    {
      layer: 'Together',
      title:
        together.length === total
          ? 'I am one again.'
          : together.length
            ? 'I feel the missing places.'
            : 'I lost the whole field.',
      words:
        together.length + ' of ' + total + ' in reach at the end' + (lost ? ' · ' + lost + ' missing.' : '.'),
      traces: together,
      hue: '#98ffdf',
    },
  ]
}

// No durable navigation state. Only a bearing of attention can cross
// from a memory. Never forward a slot number, name, duty or old reading.
type Landing = { roots: string; id: string; sense: InsideSense; at: number }
let landing: Landing | undefined
export function bringToLight(roots: string[], t: Trace | undefined, at = Date.now()) {
  landing =
    roots.length && t
      ? { roots: roots.slice().sort().join('/'), id: t.hand.playerId, sense: t.sense, at }
      : undefined
}
export function inDaylight(roots: string[], hands: string[], now = Date.now()) {
  const v = landing
  landing = undefined
  if (
    !v ||
    now < v.at ||
    now - v.at > 15000 ||
    v.roots !== roots.slice().sort().join('/') ||
    !hands.includes(v.id)
  )
    return
  return { id: v.id, sense: v.sense }
}
