import type { Being } from './being'
import type { Rig } from './energy-path'
import type { InsideScene } from './inside'
import { imprint, matched, type Reading } from './first-gram-model'
import { currentHome } from './last-ore'
import { counts, guildId, handId, type Voice, type Work } from './undertone-model'

// One short trip from Inhabit. Nothing here grants a watch or directs work.
// Only the most recent uncredited reading is needed to check a balance pair.
export type Crossing = {
  voice: Voice
  root: string
  kind: Rig
  left: number
  before: Reading
  state: 'working' | 'waiting' | 'faint' | 'ended' | 'credited'
  credit?: { at: number; gain: boolean }
}
const taskNames = { mine: 'Extracting ore', refine: 'Refining ore' }
export const steps = { mine: 3, refine: 6 }

function working({ m }: Being, r: Reading, k: Rig) {
  const job = m.tasks[r.id]
  const p = m.state.bodies[r.id]
  return (
    job?.owner?.id === r.id &&
    job.owner.planetId === r.world &&
    job.name === taskNames[k] &&
    p[k].online === true &&
    p.structs.some((s) => s.id === r[k].unit && s.online === true)
  )
}

export function invitation(b: Being, now: number): Crossing | undefined {
  const { m, attention, hands } = b
  const root = m.identities[0]?.playerId
  if (
    !b.linked ||
    !handId(root) ||
    m.identities.length > 6 ||
    m.conductor.shift.active ||
    attention.hollow ||
    (attention.sense !== 'whole' && attention.sense !== 'hunger') ||
    hands.some((h) => h.status === 'visitor' || h.status === 'strained')
  )
    return
  for (const { id, name } of hands) {
    if ((attention.id && id !== attention.id) || !m.tasks[id] || !handId(id)) continue
    const identity = m.identities.find((i) => i.playerId === id)
    const p = m.state.bodies[id]
    if (
      !p ||
      p.id !== id ||
      !p.powerVerified ||
      p.visitor ||
      identity?.wallet !== 'guest' ||
      !guildId(identity.guildId) ||
      p.guildId !== identity.guildId ||
      !currentHome(m, p, now)
    )
      continue
    const before = imprint(p, false, now, m.state.time)
    if (!before) continue
    for (const kind of ['mine', 'refine'] as const) {
      const rig = before[kind]
      if (!rig.ready || rig.unit !== rig.bound || rig.last === before.day || !working(b, before, kind)) continue
      return { voice: { id, name, guild: identity.guildId }, root, kind, left: now, before, state: 'working' }
    }
  }
}

// Never infer a credit from a worker going quiet or a guild task fading.
// The day's lock and the step must advance together on that same home rig.
export function listenHome(trip: Crossing, b: Being, now: number): Crossing {
  const { m } = b
  const { root, before: a, kind: k, voice, left, state } = trip
  const as = (next: Crossing['state']) => (next === state ? trip : { ...trip, state: next })
  if (state === 'credited' || state === 'ended') return trip
  if (
    now < left ||
    now >= (a.day + 1) * a.seconds * 1000 ||
    !b.linked ||
    m.preview ||
    !m.own ||
    m.identities[0]?.playerId !== root ||
    !m.identities.some((i) => i.playerId === voice.id && i.wallet === 'guest' && i.guildId === voice.guild)
  )
    return as('ended')
  const p = m.state.bodies[voice.id]
  if (!p || p.id !== voice.id || !p.powerVerified || !currentHome(m, p, now)) return as('faint')
  if (p.guildId !== voice.guild || p.planetId !== a.world) return as('ended')
  const r = imprint(p, false, now, m.state.time)
  if (!r || r.at < a.at || r.height < a.height) return as('faint')
  const rig = r[k]
  if (
    r.day !== a.day ||
    r.seconds !== a.seconds ||
    !rig.ready ||
    rig.unit !== a[k].unit ||
    rig.bound !== rig.unit
  )
    return as('ended')
  const newer = r.at > a.at && r.height > a.height
  if (rig.last === r.day) {
    // A read begun before departure could have caught a prior credit.
    if (!newer || r.at <= left || rig.step !== (a[k].step + 1) % steps[k]) return as('ended')
    return { ...trip, state: 'credited', credit: { at: r.at, gain: matched(a, r, k) } }
  }
  if (rig.step !== a[k].step || rig.last !== a[k].last) return as('ended')
  const next = as(working(b, r, k) ? 'working' : 'waiting')
  return newer ? { ...next, before: r } : next
}

// The hand queue can be empty during local work, or linger afterward. For
// this comparison only the actual process can move the lower field. Others
// always come from the already divided, unmuted page of listed tasks.
export function parallel(home?: Crossing, voice?: Voice, beyond?: Work[]) {
  if (!home || !voice || voice.id !== home.voice.id || voice.guild !== home.voice.guild) return
  const mine = home.kind === 'mine'
  const aim = mine ? ('MINE' as const) : ('REFINE' as const)
  const working = home.state === 'working'
  const local =
    home.state === 'ended' || home.state === 'faint' ? undefined : { ...counts([]), [aim]: working ? 1 : 0 }
  const peers = beyond && new Set(beyond.filter((j) => j.kind === aim).map((j) => j.player)).size
  const title = home.credit
    ? mine
      ? 'My cut landed.'
      : 'My refining step landed.'
    : !local
      ? 'I’ve lost my reading.'
      : !working
        ? 'My side falls quiet.'
        : !peers
          ? 'Only my turn comes through.'
          : mine
            ? 'Stone answers stone.'
            : 'Steam answers steam.'
  return { working, aim, local, peers, title }
}

// Choose a quiet edge without intercepting the core or fingertips. A birth
// already in motion has a dedicated line just below the top controls.
export function anchor(s: InsideScene, carrying: boolean) {
  const short = s.h <= 600 && s.w > s.h
  const side = short && s.h <= 550 && carrying
  const top = side || (short && !carrying) ? 51 : carrying ? 113 : s.w <= 830 ? 62 : 76
  const height = 44
  const hit = Math.max(24, Math.min(32, s.radius * 0.12))
  const marks = [...s.hands, s.next, { x: s.cx, y: s.cy }]
  for (const width of [142, 90, 71]) {
    const inset = width < 142 ? 6 : s.w < 440 ? 10 : Math.round(s.w * 0.035)
    const right = s.w - inset - width
    for (const y of [top, top + 50]) {
      if (y + height > s.cy + (short ? 0 : 18)) continue
      for (const x of side ? [right] : [inset, right, Math.round((s.w - width) / 2)]) {
        if (x < 0 || x + width > s.w) continue
        if (
          marks.every(
            (m) =>
              Math.hypot(Math.max(x - m.x, m.x - x - width, 0), Math.max(y - m.y, m.y - y - height, 0)) >=
              ('slot' in m ? hit : Math.max(30, s.radius * 0.21)),
          )
        )
          return { left: x, top: y, width }
      }
    }
  }
}
