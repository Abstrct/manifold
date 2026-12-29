import { activity, type GrassEvent, type NetworkEvent, type Player } from './network'
import type { Effect } from './sonify'

export type Trace = NetworkEvent & {
  via: 'sensed' | 'guild' | 'recorded' | 'personal' | 'action' | 'gap'
  slot: number
  cue: Effect
  world: string
}
export type Footprint = {
  id: string
  at: number
  height: number
  planet: string
  world: string
  slot: number
  mine: number
  refine: number
  ore: number
  planetOre: number
  alpha: number
  free: number
  rigs: number
  hulls: number
  fleet: string
  visitor: string
  task: string
  posture: string
  working: boolean
}
export type Story = { events: Trace[]; last: Record<string, Footprint>; preserved: Trace[] }
export const blank = (): Story => ({ events: [], last: {}, preserved: [] })
export function sortTraces(items: Trace[], cap = 720) {
  const seen = new Set<string>()
  return items
    .sort((a, b) => b.height - a.height || b.time.localeCompare(a.time) || b.id.localeCompare(a.id))
    .filter((item) => {
      const key = item.playerId + '/' + item.id
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, cap)
}
type Row = Omit<GrassEvent, 'player_id' | 'detail'> & {
  detail?: string | GrassEvent['detail']
  detail_json?: GrassEvent['detail']
}
// Keep all microseconds. A planet, sequence AND instant identify the record.
// Normalize equivalent UTC representations before merging with the stream.
export function instant(time: string) {
  const stamp = time.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')
  const full = /(Z|[+-]\d\d:\d\d)$/.test(stamp) ? stamp : stamp + 'Z'
  const d = new Date(full)
  if (!Number.isFinite(d.getTime())) return ''
  const micros = ((stamp.match(/\.(\d+)/)?.[1] || '') + '000000').slice(0, 6)
  return d.toISOString().slice(0, 19) + '.' + micros + 'Z'
}
export function eventCue(label: string): Effect {
  if (/lost|Hull|fire|fail|declin|interrupt|damage/i.test(label)) return 'damage'
  if (/raid|visitor|arrival/i.test(label)) return 'visitor'
  if (/refin|build|work|mining/i.test(label)) return 'work'
  if (/thin|pressure/i.test(label)) return 'power'
  if (/charge/i.test(label)) return 'charge'
  if (/complete|won/i.test(label)) return 'done'
  if (/gap|missing|await/i.test(label)) return 'lost'
  if (/restor|discover/i.test(label)) return 'recovery'
  if (/departure|patrol/i.test(label)) return 'fleet'
  return 'steady'
}
export function fromEvent(e: NetworkEvent, p: Footprint, via: Trace['via']): Trace {
  const time = instant(e.time)
  const fromWire = e.id.startsWith(e.planetId + '.') && !!e.planetId
  const id = fromWire ? e.planetId + '.' + e.id.split('.')[1] + '.' + time : e.id
  return { ...e, id, time, playerId: p.id, via, world: p.world, slot: p.slot, cue: eventCue(e.label) }
}
export function decodeRows(rows: Row[], p: Footprint) {
  const result: Trace[] = []
  for (const row of rows) {
    if (
      !row ||
      !/^2-\d+$/.test(row.planet_id) ||
      !/^\d+$/.test(String(row.seq)) ||
      typeof row.time !== 'string' ||
      !instant(row.time) ||
      !Number.isSafeInteger(Number(row.block_height))
    )
      continue
    let e: NetworkEvent | null = null
    try {
      const detail = row.detail_json ?? (typeof row.detail === 'string' ? JSON.parse(row.detail) : row.detail)
      if (detail) e = activity({ ...row, player_id: p.id, detail })
    } catch {
      /* record the observation even when the old payload is missing */
    }
    result.push(
      fromEvent(
        e || {
          id: row.planet_id + '.' + row.seq + '.' + row.time,
          playerId: p.id,
          planetId: row.planet_id,
          structId: '',
          time: row.time,
          height: Number(row.block_height),
          label: 'Planet signal',
          detail: row.planet_id,
        },
        p,
        'guild',
      ),
    )
  }
  return result
}
type ReadPage = (url: string, owner: string) => Promise<Row[]>
export async function recoverEvents(p: Footprint, since: number, get: ReadPage, cancelled: () => boolean) {
  const result: Trace[] = []
  for (let page = 1; page <= 5; page++) {
    if (cancelled()) break
    const more = since ? '&order=asc&since_height=' + Math.max(0, since - 1) : '&order=desc'
    const rows = await get('/planet-activity/player/' + p.id + '/page/' + page + '?limit=25' + more, p.id)
    if (cancelled() || !Array.isArray(rows)) return { events: result, partial: true }
    const events = decodeRows(rows, p)
    result.push(...events)
    if (events.length !== rows.length) return { events: result, partial: true }
    if (rows.length < 25 || !since) return { events: result, partial: rows.length >= 25 }
  }
  return { events: result, partial: true }
}
export function footprint(p: Player, slot: number, task: string, posture: string, at = Date.now()): Footprint {
  return {
    id: p.id,
    at,
    slot,
    planet: p.planetId,
    world: p.planetName || p.planetId || p.name,
    height: p.height,
    mine: p.mine.progress,
    refine: p.refine.progress,
    ore: p.ore,
    planetOre: p.planetOre,
    alpha: p.alpha,
    free: Math.round((p.capacity - p.load) * 1000) / 1000,
    rigs: Number(!!p.mine.online) + Number(!!p.refine.online),
    hulls: p.structs.filter((s) => s.built).length,
    fleet: p.fleetLocation || '',
    visitor: p.visitor,
    task,
    posture,
    working: !!task,
  }
}
export function trace(
  p: Footprint,
  label: string,
  detail: string,
  cue: Effect,
  via: Trace['via'] = 'sensed',
): Trace {
  return {
    id: p.id + '/' + p.height + '/' + label + '/' + p.at,
    planetId: p.planet,
    structId: '',
    playerId: p.id,
    world: p.world,
    height: p.height,
    slot: p.slot,
    time: new Date(p.at).toISOString(),
    label,
    detail,
    cue,
    via,
  }
}
export function imprint(p: Footprint) {
  return (
    p.hulls +
    ' machines · ' +
    p.planetOre +
    ' below · ' +
    p.ore +
    ' stored · ' +
    p.alpha +
    ' g Alpha · ' +
    p.free +
    ' W free'
  )
}
export function changes(before: Footprint | undefined, p: Footprint) {
  if (!before) return [trace(p, 'First contact', imprint(p), p.rigs ? 'ready' : 'steady')]
  if (before.height > p.height) return []
  const out: Trace[] = []
  if (before.planet !== p.planet) {
    if (before.planet)
      out.push(
        trace(
          { ...before, at: p.at, height: p.height },
          'Last imprint',
          imprint(before),
          before.rigs ? 'ready' : 'steady',
        ),
      )
    out.push(trace(p, 'New world', imprint(p), 'arrival'))
  } else {
    const changed = (key: keyof Footprint) => before[key] !== p[key]
    if (changed('ore') || changed('alpha') || changed('mine') || changed('refine') || changed('planetOre'))
      out.push(
        trace(
          p,
          'Stores and progress',
          p.ore + ' stored · ' + p.alpha + ' g Alpha · Extraction ' + p.mine + ' · Refining ' + p.refine,
          'done',
        ),
      )
    if (changed('visitor'))
      out.push(
        trace(
          p,
          p.visitor ? 'Visitor present' : 'Orbit clear',
          p.visitor || 'The visiting fleet has left.',
          p.visitor ? 'visitor' : 'recovery',
        ),
      )
    if (changed('hulls') || changed('rigs'))
      out.push(
        trace(
          p,
          'Chassis changed',
          p.hulls + ' machines · ' + p.rigs + ' rigs online',
          p.rigs ? 'ready' : 'steady',
        ),
      )
    if (changed('fleet'))
      out.push(
        trace(
          p,
          'Fleet position',
          p.fleet || 'No position in reach.',
          p.fleet === p.planet ? 'arrival' : 'fleet',
        ),
      )
    const grade = (v: number) => (v < 0 ? 0 : v < 50 ? 1 : v < 500 ? 2 : 3)
    if (grade(before.free) !== grade(p.free))
      out.push(
        trace(
          p,
          'Supply shifted',
          before.free + ' → ' + p.free + ' W free',
          p.free < before.free ? 'power' : 'recovery',
        ),
      )
  }
  if (p.task && p.task !== before.task) out.push(trace(p, 'Work started', p.task, 'work', 'action'))
  if (p.posture !== before.posture)
    out.push(
      trace(p, 'Standing instruction', p.posture || 'No continuing orders in this tab.', 'steady', 'action'),
    )
  return out
}

const sounds = new Set([
  'power',
  'charge',
  'lost',
  'visitor',
  'work',
  'recovery',
  'damage',
  'done',
  'fleet',
  'arrival',
  'linked',
  'ready',
  'steady',
  'bearing',
])
export function exportTraces(preserved: Trace[]) {
  return JSON.stringify({ format: 'echo-memories-1', preserved }, null, 2)
}
export function restoreTraces(data: string) {
  if (data.length > 1500000) throw Error()
  const set = JSON.parse(data)
  if (set?.format !== 'echo-memories-1' || !Array.isArray(set.preserved) || set.preserved.length > 300)
    throw Error()
  return set.preserved.map((item: Trace) => {
    if (
      !item ||
      typeof item !== 'object' ||
      !/^1-[1-9]\d*$/.test(item.playerId) ||
      !Number.isSafeInteger(item.height) ||
      item.height < 1 ||
      !Number.isInteger(item.slot) ||
      item.slot < 0 ||
      item.slot > 100000 ||
      !sounds.has(item.cue) ||
      !['id', 'playerId', 'planetId', 'time', 'label', 'world', 'detail'].every(
        (k) => typeof item[k as keyof Trace] === 'string' && String(item[k as keyof Trace]).length < 1024,
      ) ||
      !instant(item.time)
    )
      throw Error()
    // Imported memories are always personal, never an instruction or live evidence.
    const { id, playerId, planetId, height, time, label, detail, world, slot, cue } = item
    return {
      id,
      playerId,
      planetId,
      height,
      time,
      label,
      detail,
      world,
      slot,
      cue,
      structId: '',
      via: 'personal',
    } as Trace
  })
}
