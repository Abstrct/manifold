import type { Sense } from './perception'

export type Reading = Omit<Sense, 'kind'> & {
  kind: Sense['kind'] | 'steady' | 'ready'
  branch?: string
  members?: string[]
}

const labels: Partial<Record<Reading['kind'], string>> = {
  visitor: 'Visiting fleets',
  damage: 'Hull damage',
  lost: 'Out of reach',
  linked: 'In reach',
  newborn: 'New hands',
  mine: 'Extractors',
  refine: 'Refineries',
  paired: 'Both rigs online',
  raid: 'Raids',
  mined: 'Extraction steps complete',
  refined: 'Refining steps complete',
  raidWon: 'Raids won',
  raidLost: 'Raids lost',
  generation: 'Power orders complete',
  stalled: 'Work interrupted',
  arrival: 'Arrivals',
  fleet: 'Fleets',
  ready: 'Rigs online',
  work: 'Work',
  done: 'Orders complete',
  steady: 'Steady',
  charge: 'Low charge',
}
function label(row: Reading) {
  if (row.kind === 'mine' && row.detail.startsWith('Extracting ore')) return 'Extracting ore'
  if (row.kind === 'refine' && row.detail.startsWith('Refining ore')) return 'Refining ore'
  if (row.kind === 'fleet' && row.detail.startsWith('Patrol holding')) return 'Patrols holding'
  if (row.kind === 'fleet' && row.detail.startsWith('On patrol')) return 'Patrolling'
  if (row.kind === 'power') return row.priority === 100 ? 'Overloads' : 'Low reserves'
  if (row.kind === 'steady' && row.detail.startsWith('Rigs dormant')) return 'Rigs dormant'
  if (row.kind === 'steady' && row.detail.startsWith('I leave the last ore')) return 'Last ore held'
  if (row.kind === 'recovery') return row.detail
  if (row.kind === 'stalled' && row.detail.startsWith('Power reading')) return 'Power readings incomplete'
  if (row.kind === 'lost' && row.detail.startsWith('Finding')) return 'Finding signal'
  return labels[row.kind] || row.detail
}

function issue(row: Reading) {
  if (row.kind !== 'recovery') return row.kind
  if (row.detail.startsWith('Power')) return 'power'
  if (row.detail.startsWith('Charge')) return 'charge'
  if (row.detail.includes('fleet')) return 'visitor'
  return 'lost'
}
function topic(row: Reading) {
  return row.kind === 'power' ? label(row) + '/' + (row.branch || 'unknown') : label(row)
}
function summarize(rows: Reading[], mixed = false): Reading {
  const first = rows[0]
  if (rows.length === 1) return first
  const members = [...new Set(rows.map((r) => r.id))]
  const counts = new Map<string, number>()
  for (const row of rows) counts.set(label(row), (counts.get(label(row)) || 0) + 1)
  const list = [...counts].map(([kind, n]) => n + ' ' + kind.toLowerCase()).join(', ')
  // The leading mark always identifies the first, highest-priority body.
  // Never project its watts, damage or cargo onto every member of a group.
  const detail = mixed ? list + '. First at ' + first.name + '.' : label(first) + '. First at ' + first.name + '.'
  return { ...first, members, name: members.length + ' bodies', detail: detail.replace('.. ', '. ') }
}

const urgentFirst = (a: Reading, b: Reading) => b.priority - a.priority || a.slot - b.slot

// Refresh each remaining reading when its turn comes. A manual roll call
// always follows the persistent seat order, even when many worlds are linked.
export function nextSweep(rows: Reading[], brief: boolean, spoken: number) {
  if (!brief || rows.length === 0) return rows[0]
  const sorted = rows.slice().sort(urgentFirst)
  const first = sorted[0]
  if (spoken >= 7 && first.priority < 85) return summarize(sorted, true)
  return summarize(sorted.filter((r) => label(r) === label(first)))
}

type Entry = { cue: Reading; at: number }
export class Foreground {
  private pending: Entry[] = []
  private recent = new Map<string, number>()
  clear() {
    this.pending = []
    this.recent.clear()
  }
  push(events: Reading[], large: boolean, still: boolean, now: number) {
    this.pending = this.pending.filter((item) => now - item.at < 15000)
    for (const [key, time] of this.recent) if (now - time > 9000) this.recent.delete(key)
    // Superseding a signal also removes a queued opposite, even when
    // "still" would suppress the replacement.
    for (const row of events) {
      const cue = { ...row, kind: row.tone || row.kind }
      this.pending = this.pending.filter(({ cue: prior }) => {
        if (prior.id !== cue.id) return true
        if (cue.kind === 'lost' || issue(cue) === issue(prior)) return false
        if (
          prior.kind === 'linked' ||
          (cue.kind === 'mined' && prior.kind === 'mine') ||
          (cue.kind === 'refined' && prior.kind === 'refine')
        )
          return false
        if ((cue.kind === 'raidWon' || cue.kind === 'raidLost') && prior.kind === 'raid') return false
        return true
      })
      if (row.kind === 'linked' && events.some((v) => v.id === row.id && v.priority > 24)) continue
      if (still && row.priority < 70 && !['recovery', 'charge'].includes(row.kind)) continue
      // At scale the sustained layers carry routine work. Keep the verified
      // completion and any failure. Do not narrate every new worker.
      if (large && row.priority < 50 && ['work', 'linked', 'raid'].includes(row.kind)) continue
      if (large && row.kind === 'recovery' && issue(row) === 'charge') continue
      const last = this.recent.get(topic(cue))
      if (large && row.priority < 85 && last != null && now - last < 4800) continue
      this.pending.push({ cue, at: now })
    }
    this.pending.sort((a, b) => urgentFirst(a.cue, b.cue))
    if (this.pending.length > 192) this.pending.length = 192
    return this.pending[0]?.cue.priority ?? 0
  }
  take(readings: Reading[], large: boolean, now: number) {
    const states = new Map(readings.map((row) => [row.id, row]))
    this.pending = this.pending.filter(({ cue, at }) => {
      const latest = states.get(cue.id)
      return latest && now - at < 15000 && (cue.kind === 'lost') === (latest.kind === 'lost')
    })
    const first = this.pending.shift()?.cue
    if (!first) return
    this.recent.set(topic(first), now)
    const sharedPower = first.kind === 'power' && first.branch
    const rows = [first]
    this.pending = this.pending.filter(({ cue }) => {
      if ((large || sharedPower) && topic(cue) === topic(first) && !rows.some((r) => r.id === cue.id)) {
        rows.push(cue)
        return false
      }
      return true
    })
    return summarize(rows)
  }
}
