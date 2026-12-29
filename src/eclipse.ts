// One cell is one quarter-hour of rehearsal. The three banks represent
// distinct groups of eleven hands. A zero reading alone cannot mean rest.
export type Motors = [number, number, number]
export type Aperture = 'work' | 'rest' | 'lost' | 'danger'
export type Cell = { motors: Motors; state: Aperture }
export type Dayprint = (Motors | null)[]
export const quarters = 96
export const hour = 3_600_000
export const week = 7 * 24 * hour

function state(motors: Motors): Aperture {
  return motors.some(Boolean) ? 'work' : 'rest'
}

export function exercise(time: number, sealed = false): Cell {
  const day = Math.floor(time / quarters)
  const q = time - day * quarters
  const morning = q < 48
  const centre = (morning ? 15 : 63) + ((day * 7 + (morning ? 3 : 10)) % 16)
  const delta = q - centre
  // Two convincing false openings. Lost sight and danger each override silence.
  const lost = day === 1 && morning
  const danger = day === 3 && !morning
  const meet = lost || danger || (!sealed && day === 4 && !morning)
  const span = [-13, -6, meet ? -2 : 3]
  const motors = [0, 0, 0] as Motors
  for (let i = 0; i < 3; i++) {
    const group = (i + day + Number(morning)) % 3
    if (delta >= span[i] && delta < span[i] + 14) continue
    const distance = Math.max(span[i] - delta, delta - span[i] - 13)
    const wave = 8 + 2 * Math.cos(q * 0.45 + day + group * 2) + 1.4 * Math.sin(q * 0.8 + group * 5)
    motors[group] = Math.max(1, Math.min(11, distance * 2, Math.round(wave)))
  }
  if (delta >= -3 && delta <= 1) {
    if (lost) return { motors, state: 'lost' }
    if (danger) return { motors, state: 'danger' }
  }
  return { motors, state: state(motors) }
}

export const dials = Array.from({ length: quarters }, (_, i) => i)
export function dial(time: number) {
  return [Math.floor((time % quarters) / 4), (time % 4) * 15].map((n) => String(n).padStart(2, '0')).join(':')
}

// One step per near alignment, including false openings. Anyone can hunt
// by sound alone by stepping through these, without fine pointer control.
export function nearer(time: number, sealed = false) {
  const half = quarters / 2
  for (let i = 0; i <= 14; i++) {
    const start = ((Math.floor(time / half) + i) % 14) * half
    let best = Infinity,
      candidate = start
    for (let q = start; q < start + half; q++) {
      const weight = exercise(q, sealed).motors.reduce((a, b) => a + b)
      if (weight < best) {
        best = weight
        candidate = q
      }
    }
    if (candidate > time || i > 0) return candidate
  }
  return time
}

export function imprint(time: number, sealed = false): Dayprint {
  return Array.from({ length: 24 }, (_, i) => {
    const cells = Array.from({ length: 4 }, (_, j) => exercise(time - quarters + 4 * i + j, sealed))
    if (cells.some((c) => c.state === 'lost')) return null
    return [0, 1, 2].map((k) => Math.max(...cells.map((c) => c.motors[k]))) as Motors
  })
}

export interface Observation extends Cell {
  at: number
  cycle: number
  roster: string
  hands: number
  oldest: number // start time of the oldest underlying profile read
}

export interface EclipseRecord {
  at: number
  confirmed: number
  hands: number
  print: Dayprint
}

export function validRecord(raw: unknown, now: number): raw is EclipseRecord {
  if (!raw || typeof raw !== 'object') return false
  const r = raw as EclipseRecord
  return (
    Object.keys(r).length === 4 &&
    Number.isSafeInteger(r.at) &&
    r.at > 0 &&
    Number.isSafeInteger(r.confirmed) &&
    r.confirmed >= r.at + 10_000 &&
    r.confirmed <= now &&
    Number.isSafeInteger(r.hands) &&
    r.hands > 1 &&
    Array.isArray(r.print) &&
    r.print.length === 24 &&
    r.print.every(
      (v) =>
        v === null ||
        (Array.isArray(v) && v.length === 3 && v.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= r.hands)),
    ) &&
    r.print.some((v) => v?.some(Boolean))
  )
}

// This detector never requests a read or pauses a duty. It only compares
// observations already made by this tab. Keep the roster in memory only.
export class EclipseWatch {
  private prev?: Observation
  private start?: Observation
  private work = new Map<number, Motors>()
  private workedAt = 0

  interrupt() {
    this.start = undefined
    this.workedAt = 0
  }

  take(o: Observation): EclipseRecord | undefined {
    const prev = this.prev
    this.prev = o
    if (!prev || prev.roster !== o.roster || prev.hands !== o.hands || o.at < prev.at || o.cycle < prev.cycle) {
      this.work.clear()
      this.interrupt()
    } else if (o.at - prev.at > 4500) this.interrupt()

    if (
      o.state === 'danger' ||
      o.state === 'lost' ||
      !Number.isSafeInteger(o.at) ||
      o.at < 1 ||
      !Number.isSafeInteger(o.hands) ||
      o.motors.length !== 3 ||
      o.motors.some((n) => !Number.isSafeInteger(n) || n < 0 || n > o.hands) ||
      o.hands < 2 ||
      !o.roster ||
      !Number.isSafeInteger(o.oldest) ||
      o.oldest > o.at ||
      o.at - o.oldest >= 105_000 ||
      !Number.isSafeInteger(o.cycle) ||
      o.cycle < 1 ||
      state(o.motors) !== o.state
    ) {
      this.interrupt()
      return
    }

    // Group observations into UTC hours, keeping the peak counts. A missing
    // bin stays blank. Include the partial hour leading up to totality.
    const bin = Math.floor(o.at / hour)
    for (const key of this.work.keys()) if (key <= bin - 24) this.work.delete(key)
    const peak = this.work.get(bin) || ([0, 0, 0] as Motors)
    o.motors.forEach((n, i) => (peak[i] = Math.max(peak[i], n)))
    this.work.set(bin, peak)
    if (o.state === 'work') {
      this.start = undefined
      this.workedAt = o.at
      return
    }
    if (!this.workedAt || Math.floor(this.workedAt / hour) <= bin - 24) return
    const start = (this.start ??= o)
    // Need two independently read profiles of *each* hand, an advancing
    // clock and an uninterrupted local series. Repainting a frozen view
    // or seeing the same cached idle fleet repeatedly does not qualify.
    if (o.at < start.at + 10_000 || o.cycle <= start.cycle || o.oldest <= start.at) return
    this.interrupt()
    return {
      at: start.at,
      confirmed: o.at,
      hands: o.hands,
      print: Array.from({ length: 24 }, (_, i) => (this.work.get(bin - 23 + i)?.slice() as Motors) || null),
    }
  }
}
