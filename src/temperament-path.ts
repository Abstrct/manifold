import type { Being } from './being'
import type { Effect } from './sonify'
import { birth, familiar, voicesForRole, type MemoryCue, type Scene } from './temperament-memory'
import {
  blankTendency,
  calling,
  maxHands,
  tones,
  vocation,
  type Calling,
  type Feeling,
  type Tendency,
} from './will'

export type Point = { name: string; answer: string; notes: MemoryCue[] }
export type Path = {
  stages: Point[]
  difference: string
  evidence: string
  after: string
  born?: number
  changed: boolean
  rehearsal: boolean
}
type Identity = Pick<Feeling, 'name' | 'slot'>

function call(h: Identity, word: string): MemoryCue {
  return {
    title: word,
    detail: h.name,
    spoken: word + '. ' + h.name + '.',
    color: tones.Understand,
    call: h.name,
    slot: h.slot,
  }
}
function role(h: Identity, value: Calling, part: string): MemoryCue {
  const { effect, color } = voicesForRole[value]
  return {
    title: part,
    detail: vocation[value],
    spoken: part + '. ' + vocation[value] + '.',
    color,
    effect,
    slot: h.slot,
  }
}
function gap(title: string, detail: string, slot?: number): MemoryCue {
  return { title, detail, spoken: title + '. ' + detail, color: tones.Silence, slot }
}
function handle(h: Feeling): Identity {
  return { name: familiar(h), slot: h.slot }
}

const impulse: Record<Calling, string> = {
  mine: 'cutting',
  refine: 'refining',
  guard: 'guarding',
  explore: 'exploring',
  hunt: 'hunting',
}

function witness(h: Feeling, t: Tendency, latest?: Scene, changedTo?: Calling): MemoryCue {
  function count(n: number, title: string, unit: string, effect: Effect, color: string): MemoryCue {
    const detail = n + ' ' + unit + (n === 1 ? '' : 's') + ' remembered.'
    return { title, detail, spoken: detail, effect, color, slot: h.slot }
  }
  // These are retained counts. A single recorded loss can describe a
  // destroyed machine or a lost fleet encounter. Do not assign it a cause.
  if (t.losses) return count(t.losses, 'Loss', 'loss report', 'lost', tones.Dominate)
  // Dream records lost hull points, daylight records changes. The shared
  // tendency proves damage but cannot tell how many blows landed.
  if (t.hull)
    return {
      title: 'Impact',
      detail: 'I remember hull damage.',
      spoken: 'I remember hull damage.',
      color: tones.Dominate,
      effect: 'damage',
      slot: h.slot,
    }
  if (t.visits >= 2 && (!changedTo || changedTo === 'guard'))
    return count(t.visits, 'Visits', 'visit', 'visitor', tones.Understand)
  if (t.returning && (!changedTo || changedTo === 'hunt'))
    return count(t.returning, 'Return', 'successful raid', 'raidWon', tones.Consume)
  if (t.refine > t.mine) return count(t.refine, 'Heat', 'refining step', 'refined', tones.Multiply)
  if (t.mine) return count(t.mine, 'Stone', 'cut', 'mined', tones.Consume)
  if (t.visits) return count(t.visits, 'Visit', 'visit', 'visitor', tones.Understand)
  if (latest) return { ...latest, title: 'Witnessed', detail: latest.title }
  if (t.gaps) return count(t.gaps, 'Contact', 'gap', 'lost', tones.Silence)
  return gap('Listening', 'I have no witnessed step here yet.', h.slot)
}

// Turn only the outcome counts off for the second reading. The same hand,
// world, current constraints and weights go to the real calling rule twice.
export function traceHand(b: Being, h: Feeling, events: Scene[]): Path | undefined {
  if (!b.linked || b.m.preview || !b.hands.some((a) => a.id === h.id)) return
  const origin = birth(b, h)
  const parent = origin && b.hands.find((a) => a.id === origin.parent)
  const inherited = origin?.inherited
  const child = handle(h)
  const opening: MemoryCue[] = []
  if (parent?.body) opening.push(call(handle(parent), 'Parent'))
  else if (origin) opening.push(gap('Parent', 'I can’t reach my parent.', parent?.slot))
  if (h.body) opening.push(call(child, parent?.body ? 'I answer' : 'My hand'))
  else opening.push(gap('My hand', 'This hand is out of reach.', h.slot))
  if (inherited) opening.push(role(child, inherited, 'At birth'))
  else opening.push(gap('At birth', 'No first calling recorded.', h.slot))
  const t = b.history[h.id] ?? blankTendency()
  const actual = h.body && calling(h, t, b.self.weights)
  const free = h.body && calling(h, blankTendency(), b.self.weights)
  const changed = actual?.role !== free?.role
  const latest = events.find((e) => e.witness && e.hand === h.id && e.at >= (origin?.born ?? 0))
  const example = witness(h, t, latest, changed ? actual?.role : undefined)
  const difference =
    actual && free
      ? changed
        ? 'Memory turns my instinct from ' + impulse[free.role] + ' to ' + impulse[actual.role] + '.'
        : example.title === 'Listening'
          ? 'My first remembered outcome will have a place here.'
          : 'I would feel the same pull without those memories.'
      : 'I need a live reading to compare my instincts.'
  const counted = b.m.identities.slice(0, maxHands).some((i) => i.playerId === h.id)
  const active = h.body && !b.choice.observeOnly && counted ? b.choice.plan.roles?.[h.id] : undefined
  const fixed = b.self.roles[h.id]
  const silent = !h.body ? 'Out of reach' : !counted ? 'Beyond reach' : b.choice.observeOnly ? 'Still' : 'Open'
  const after = !h.body
    ? 'I cannot hear this hand now.'
    : !counted
      ? 'Outside the next watch.'
      : b.choice.observeOnly
        ? 'I chose to be still.'
        : active &&
            active === 'guard' &&
            ((fixed && fixed !== active) ||
              h.status === 'visitor' ||
              h.status === 'guarding' ||
              h.status === 'strained')
          ? 'The need for protection takes priority.'
          : fixed
            ? 'I chose a fixed calling.'
            : !b.bounds.learn
              ? 'Learning is off in Instinct.'
              : 'I follow the pull of this hand.'
  const stages: Point[] = [
    { name: 'At birth', answer: inherited ? vocation[inherited] : 'Unknown', notes: opening },
    { name: 'Memory', answer: example.title, notes: [example] },
    {
      name: 'If I forgot',
      answer: free ? vocation[free.role] : 'Unknown',
      notes: [free ? role(child, free.role, 'If I forgot') : gap('If I forgot', 'Unknown.', h.slot)],
    },
    {
      name: 'Instinct',
      answer: actual ? vocation[actual.role] : 'Unknown',
      notes: [actual ? role(child, actual.role, 'With memory') : gap('With memory', 'Unknown.', h.slot)],
    },
    {
      name: 'Next watch',
      answer: active ? vocation[active] : silent,
      notes: [active ? role(child, active, 'Next watch') : gap('Next watch', silent + '.', h.slot)],
    },
  ]
  return { stages, difference, evidence: example.detail, after, born: origin?.born, changed, rehearsal: false }
}

// A separate and explicitly imagined example. No account, readings or
// controls enter it. Its two possible endings never enter the local will.
export function examplePath(learn: boolean): Path {
  const parent = { name: 'Mica', slot: 0 },
    child = { name: 'Flint', slot: 1 }
  const voice = learn ? 'guard' : 'mine'
  return {
    rehearsal: true,
    changed: true,
    difference: 'Without the visits, Flint would reach for stone.',
    evidence: 'Two imagined visitors reached home.',
    after: learn ? 'Flint keeps the fleet close.' : 'Flint keeps the calling Mica gave it.',
    stages: [
      {
        name: 'At birth',
        answer: 'Extractor',
        notes: [call(parent, 'Rehearsal. Parent'), call(child, 'I answer'), role(child, 'mine', 'At birth')],
      },
      {
        name: 'Memory',
        answer: 'Visits',
        notes: [
          {
            title: 'Visits',
            detail: 'Two imagined visitors.',
            spoken: 'Two imagined visitors.',
            slot: 1,
            effect: 'visitor',
            color: tones.Understand,
          },
        ],
      },
      { name: 'If I forgot', answer: 'Extractor', notes: [role(child, 'mine', 'If I forgot')] },
      { name: 'Instinct', answer: 'Guardian', notes: [role(child, 'guard', 'With memory')] },
      { name: 'Next watch', answer: vocation[voice], notes: [role(child, voice, 'Imagined watch')] },
    ],
  }
}

export function revise(
  roles: Record<string, Calling>,
  id: string,
  expected: Calling | undefined,
  next: Calling | undefined,
) {
  if (roles[id] !== expected || !/^1-[1-9]\d{0,18}$/.test(id)) return
  const changed = { ...roles }
  if (next) changed[id] = next
  else delete changed[id]
  if (Object.keys(changed).length <= maxHands) return changed
}
