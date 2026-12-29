import type { Chord } from './conductor'
import type { Feeling } from './will'
import type { Relay } from './relay-cue'
import type { Forecast } from './metabolism-model'
import type { Player } from './network'

type Window = { id: string; turn: number; progress: number; required: number; deadline: number; daily: boolean }
export function closest(
  rows: Chord[],
  forecast: (p: Player, keep: boolean) => Forecast | undefined,
  now: number,
) {
  const eligible: Window[] = []
  for (const row of rows) {
    const p = row.p
    if (
      !p ||
      p.id !== row.id ||
      row.owned ||
      !row.fresh ||
      row.phase !== 'ready' ||
      row.eligible !== 'refine' ||
      !p.powerVerified ||
      p.visitor ||
      p.ore < 1 ||
      p.refine.solvedToday !== false ||
      !p.observedAt ||
      now - p.observedAt < 0 ||
      now - p.observedAt > 75000 ||
      !p.deadline ||
      p.deadline * 1000 <= now
    )
      continue
    const f = forecast(p, false)
    if (!f?.refinery || f.first < 0 || !f.turns[f.first] || !f.turns[0]) continue
    const mark = f.turns[0].marks.refine
    if (mark !== 'paid' && !(Number(mark) > 0)) continue
    eligible.push({
      id: p.id,
      turn: f.first + 1,
      progress: p.refine.progress,
      required: p.refine.required,
      deadline: p.deadline,
      daily: f.daily,
    })
  }
  return eligible.sort((a, b) => a.turn - b.turn || a.deadline - b.deadline || a.id.localeCompare(b.id))[0]
}
export const colorOf = {
  missing: '#748398',
  strained: '#ff8578',
  patrol: '#ffac6c',
  mine: '#ffca8d',
  refine: '#c4a2ff',
  forming: '#b8e3ff',
  quiet: '#75b4bb',
  ready: '#83f9dd',
  working: '#9cffdb',
}
type Activity = keyof typeof colorOf
export function sense(h: Feeling, row?: Chord): Activity {
  if (!h.body) return 'missing'
  if (h.status === 'visitor' || h.status === 'strained') return 'strained'
  if (row?.phase === 'patrol') return 'patrol'
  if (row?.phase === 'mine' || row?.phase === 'refine') return row.phase
  if (row?.phase === 'build' || h.status === 'forming') return 'forming'
  if (h.task || row?.owned) return 'working'
  return row?.phase === 'ready' || h.status === 'awake' ? 'ready' : 'quiet'
}
const verb: Record<Relay['next'], string> = {
  mine: 'extract',
  refine: 'refine',
  assembly: 'finish assembly',
  frame: 'build',
  rest: 'rest a rig',
}
export function caption(beat: Relay | undefined, hands: Feeling[]) {
  if (!beat) return
  const from = hands.find((h) => h.id === beat.from),
    to = hands.find((h) => h.id === beat.to)
  if (!from || !to || from.id === to.id) return
  return (
    from.name +
    (beat.credit === 'mine' ? ' earned a cut. ' : ' earned a refining credit. ') +
    to.name +
    ' took a turn to ' +
    verb[beat.next] +
    '.'
  )
}
