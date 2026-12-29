import type { DreamHand, DreamLog, DreamMoment, DreamReading } from './dream-log'
import type { DreamVoice, Emphasis } from './dream-sound'
import { distillNight, margin, signed, type Passage } from './dream-memory'
import { marker } from './sonify'
import { isMira } from './ore-memory'
import { vela } from './contact'

export const names: Record<DreamVoice['state'], string> = {
  mine: 'Extracting ore',
  refine: 'Refining ore',
  build: 'Frame in progress',
  blocked: 'Power uncertain or short',
  ready: 'Ready',
  rest: 'At rest',
  visitor: 'A visitor at home',
  lost: 'Out of reach',
  credit: 'Work credited',
  impact: 'Hull damage or loss',
  interruption: 'Work interrupted',
}

type State = DreamVoice['state']
export type MemoryCue = DreamMoment & { emphasis?: Emphasis; spoken?: string }
export type MorningCue = Passage & { emphasis?: Emphasis; first?: boolean }
export type Answer = {
  hand: DreamHand
  name: string
  state: State
  emphasis: Emphasis
  weight: number
  title: string
  changed: boolean
  detail: string
  at?: number
}
const number = (n: number, unit: string) => n + ' ' + unit + (n === 1 ? '' : 's')
export function byName(h: DreamHand) {
  if (h.name && !/^\d+-\d+$/.test(h.name)) return h.name
  const world = h.evidence?.closing?.world || h.name
  return isMira(h.playerId, world)
    ? 'Mira'
    : h.playerId === vela.id && world === vela.world
      ? vela.name
      : 'Hand ' + (h.slot + 1)
}
export function placeAtNight(log: DreamLog, hand: DreamHand) {
  if (!log.working || !log.rotation) return ''
  if (!log.rotation.slots.includes(hand.slot)) return 'Listening only · outside the work rotation'
  const n = hand.totals.starts
  const turn = log.rotation.extraFirst === hand.slot ? ' · first at equal priority' : ''
  return 'In rotation · ' + (n ? number(n, 'start') + ' heard' : 'no starts heard') + turn
}
export const pressure = ['short taps only', 'one return', 'two returns', 'three returns']
const speech = (name: string, slot: number) =>
  (name.length > 18 ? 'Hand ' + (slot + 1) : name) + '. ' + marker(slot).replace(' · ', ', ') + '. '

// The first and last profile reads may be farther apart than the time
// spent listening. Inventory changes between them do not prove a payout.
export function sameHome(a?: DreamReading, b?: DreamReading) {
  return !!a?.world && !!b && a.world === b.world
}
function readingChanged(a?: DreamReading, b?: DreamReading) {
  if (!a || !b || a.at === b.at) return false
  return (
    a.state !== b.state ||
    a.world !== b.world ||
    a.ore !== b.ore ||
    a.alpha !== b.alpha ||
    (a.watts !== undefined && b.watts !== undefined && a.watts !== b.watts) ||
    (sameHome(a, b) && a.buried !== undefined && b.buried !== undefined && a.buried !== b.buried) ||
    (['mine', 'refine'] as const).some((k) => a[k] && b[k] && a[k].join('/') !== b[k].join('/'))
  )
}
export function describe(r: DreamReading) {
  return [r.ore + ' stored', r.alpha + ' g Alpha', r.watts !== undefined && margin(r.watts)]
    .filter(Boolean)
    .join(' · ')
}
function describeShift(h: DreamHand) {
  const t = h.totals,
    e = h.evidence
  return [
    t.mine && number(t.mine, 'mining step'),
    t.refine && number(t.refine, 'refining step'),
    t.ore && signed(t.ore) + ' ore',
    t.alpha && signed(t.alpha) + ' g Alpha',
    t.builds && t.builds + ' assembled',
    t.damage && t.damage + ' hull damage',
    e?.losses && number(e.losses, 'Struct') + ' lost',
    t.visits && number(t.visits, 'arrival'),
    e?.won && number(e.won, 'raid') + ' won',
    e?.lost && number(e.lost, 'raid') + ' lost',
    t.interruptions && number(t.interruptions, 'interruption'),
    t.gaps && number(t.gaps, 'signal gap'),
    e?.low && e.low.watts < 0 && margin(e.low.watts),
  ]
    .filter(Boolean)
    .join(' · ')
}

// Foreground loss and strain without guessing an enemy, intent or cause.
// A grade changes the shape of the air, never the volume of an alarm.
function answer(h: DreamHand, events: DreamMoment[]): Answer {
  const t = h.totals,
    e = h.evidence,
    a = e?.opening,
    b = e?.closing
  const changed = !!(
    events.length ||
    Object.values(t).some(Boolean) ||
    e?.unanswered ||
    e?.losses ||
    e?.holds ||
    readingChanged(a, b)
  )
  const detail = describeShift(h)
  function result(weight: number, state: State, title: string, kind?: string): Answer {
    const hit = kind
      ? events.find(
          (m) =>
            m.kind === kind &&
            (kind !== 'raid' || (e?.lost ? m.title === 'Raid lost' : e?.won ? m.title === 'Raid won' : true)) &&
            (kind !== 'power' || state !== 'blocked' || m.state === 'blocked'),
        )
      : undefined
    const emphasis: Emphasis = weight >= 90 ? 3 : weight >= 60 ? 2 : weight >= 10 ? 1 : 0
    return {
      hand: h,
      name: byName(h),
      state,
      title,
      weight,
      emphasis,
      changed,
      detail: detail || hit?.detail || '',
      at: hit?.at,
    }
  }
  if (e?.losses || events.some((m) => m.kind === 'loss')) return result(100, 'impact', 'I lost a Struct', 'loss')
  if (t.damage) return result(98, 'impact', 'I took hull damage', 'damage')
  if (h.live && e?.powerKnown && h.load > h.capacity)
    return result(96, 'blocked', 'I ended short of power', 'power')
  if (!h.live && (e?.first !== undefined || t.gaps)) return result(94, 'lost', 'I lost contact', 'gap')
  if (e?.lost) return result(92, 'blocked', 'A raid ended in defeat', 'raid')
  if (e?.low && e.low.watts < 0) return result(86, 'blocked', 'I ran short of power', 'power')
  if (e?.unanswered) return result(84, 'interruption', 'I couldn’t verify a turn', 'expiry')
  if (t.interruptions) return result(82, 'interruption', 'An order was interrupted', 'interruption')
  if (e?.holds) return result(80, 'interruption', 'I held a turn', 'hold')
  if (events.some((m) => m.kind === 'signal')) return result(78, 'visitor', 'I heard a raid signal', 'signal')
  if (t.visits) return result(76, 'visitor', 'A fleet reached home', 'visitor')
  if (t.gaps) return result(74, 'lost', 'I lost contact and came back', 'gap')
  if (e?.won) return result(55, 'credit', 'I won a raid', 'raid')
  if (t.raids) return result(52, 'ready', e?.withdrawn ? 'My fleet withdrew' : 'A raid report reached me', 'raid')
  if (t.refine) return result(50, 'refine', 'Refining advanced', 'refine')
  if (t.mine) return result(48, 'mine', 'Extraction advanced', 'mine')
  if (t.builds) return result(46, 'build', 'I finished assembly', 'build')
  if (t.alpha || t.ore)
    return result(44, t.ore < 0 || t.alpha < 0 ? 'rest' : 'credit', 'My stores shifted', 'stores')
  if (events.some((m) => m.kind === 'world')) return result(42, 'ready', 'My home changed', 'world')
  if (events.some((m) => m.kind === 'departure')) return result(40, 'rest', 'A visitor left', 'departure')
  if (a?.watts !== undefined && b?.watts !== undefined && b.watts !== a.watts)
    return result(
      36,
      b.watts < a.watts ? 'blocked' : 'ready',
      b.watts < a.watts ? 'My reserves narrowed' : 'More power came free',
      'power',
    )
  if (events.length) return result(34, events[0].state, events[0].title, events[0].kind)
  if (t.starts) return result(30, 'ready', 'I began work')
  if (changed) return result(26, h.state, 'My readings changed')
  if (!h.live) return result(8, 'lost', 'I couldn’t reach this hand')
  if (h.state === 'blocked') return result(7, 'blocked', names.blocked)
  if (h.state === 'visitor') return result(6, 'visitor', 'A visitor was present')
  if (!a || !b || a.at === b.at) return result(4, h.state, names[h.state])
  return result(0, h.state, 'The readings held steady')
}

export function answers(log: DreamLog) {
  const events = new Map<number, DreamMoment[]>()
  for (const event of log.moments) {
    const list = events.get(event.slot) ?? []
    list.push(event)
    events.set(event.slot, list)
  }
  return log.hands
    .map((h) => answer(h, events.get(h.slot) ?? []))
    .sort((a, b) => b.weight - a.weight || a.hand.slot - b.hand.slot)
}
export function heldSteady(log: DreamLog, rows: Answer[]) {
  return (
    !log.interrupted &&
    !log.suspensions &&
    !log.discarded &&
    !log.moments.length &&
    !!rows.length &&
    rows.every(({ hand: h, weight }) => {
      const e = h.evidence
      return (
        !weight &&
        h.live &&
        e?.opening &&
        e.closing &&
        e.opening.at < e.closing.at &&
        e.closing.at > log.last - 105000 &&
        e.covered === log.last - log.started
      )
    })
  )
}
export function morningPhrases(log: DreamLog, rows: Answer[]): MorningCue[] {
  const phrases = distillNight(log)
  const strongest = rows[0]
  if (!strongest) return phrases
  const { hand: h, name, title, detail, emphasis, state } = strongest
  // Only hands already in reach when the watch began can sound here.
  // Empty power fields carry neutral motor pressure, never a guessed draw.
  const opening: DreamVoice[] = rows.flatMap(({ hand: v }) => {
    const frame = v.evidence?.opening
    if (!frame || frame.at > log.started || v.evidence?.first !== log.started) return []
    return [
      {
        slot: v.slot,
        state: frame.state,
        load: frame.draw ?? 0,
        capacity: frame.draw === undefined ? 0 : frame.draw + (frame.watts ?? 0),
      },
    ]
  })
  if (!emphasis) {
    if (heldSteady(log, rows)) {
      const text = number(rows.length, 'hand') + ' stayed in reach. I heard no changes.'
      phrases[0] = {
        title: 'The quiet held',
        detail: text,
        spoken: text,
        voices: opening,
      }
    }
    return phrases
  }
  const lead = { slot: h.slot, state, capacity: h.capacity, load: h.load }
  return [
    {
      first: true,
      title: name + ' · ' + title,
      detail: [marker(h.slot), pressure[emphasis], detail].filter(Boolean).join(' · '),
      spoken: speech(name, h.slot) + title + '.',
      lead,
      emphasis,
      voices: opening.length ? opening : [lead],
    },
    ...phrases,
  ]
}

// Do not manufacture a starting point for an old watch. If a signal went
// missing, the last measured values remain explicitly separate from its end.
export function handMemory(log: DreamLog, row: Answer): MemoryCue[] {
  const { hand: h, name, title, detail, state, emphasis, changed } = row
  const { slot, playerId } = h
  const selected = { slot, playerId }
  const a = h.evidence?.opening,
    b = h.evidence?.closing
  const cues: MemoryCue[] = []
  function reading(frame: DreamReading, label: string) {
    const measurements = [
      frame.ore + ' ore stored',
      number(frame.alpha, 'gram') + ' of Alpha',
      frame.watts === undefined
        ? 'Power unknown'
        : number(Math.abs(frame.watts), 'watt') + (frame.watts < 0 ? ' short' : ' free'),
    ]
    for (const key of ['mine', 'refine'] as const) {
      const step = frame[key]
      if (step && a?.[key]?.join('/') !== b?.[key]?.join('/'))
        measurements.push((key === 'mine' ? 'Extraction, ' : 'Refining, ') + step[0] + ' of ' + step[1])
    }
    cues.push({
      ...selected,
      kind: 'reading',
      state: frame.state,
      at: frame.at,
      emphasis: 0,
      title: label + ' · ' + names[frame.state],
      detail: describe(frame),
      spoken:
        (cues.length ? '' : speech(name, slot)) +
        label +
        '. ' +
        names[frame.state] +
        '. ' +
        measurements.join('. ') +
        '.',
    })
  }
  const pair = !!(a && b && a.at < b.at)
  const endedLost = !h.live && state === 'lost' && !!emphasis
  if (a && pair) reading(a, 'First reading')
  // An absent hand cannot answer with an older reading after it fades.
  if (b && endedLost) reading(b, pair ? 'Last reading' : 'Only reading')
  if (changed || emphasis)
    cues.push({
      ...selected,
      kind: 'change',
      at: row.at ?? log.last,
      state,
      emphasis,
      title,
      detail: [marker(slot), pressure[emphasis], detail].filter(Boolean).join(' · '),
      spoken: speech(name, slot) + title + '. ' + detail.replaceAll(' · ', '. '),
    })
  if (b && !endedLost) reading(b, pair ? 'Last reading' : 'Only reading')
  if ((!h.live || !b) && !endedLost)
    cues.push({
      ...selected,
      kind: 'last',
      at: log.last,
      state: h.state,
      emphasis: 0,
      title: names[h.state],
      detail: h.live ? 'No earlier reading was saved.' : 'No final signal.',
      spoken: speech(name, slot) + names[h.state] + '.',
    })
  const role = placeAtNight(log, h)
  if (role && cues.length) cues[0].spoken += ' ' + role.replace(' · ', '. ') + '.'
  return cues
}
