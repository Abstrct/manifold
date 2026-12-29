import { useEffect, useSyncExternalStore } from 'react'
import { read, type Mind, type Overlay } from './model'
import type { NetworkEvent, Player } from './network'

type Trial = {
  mode: 'sound' | 'silent'
  count: number
  correct: number
  ms: number
  time: number
  bodies: number
}
type Shadow = {
  source: 'live' | 'rehearsal'
  decision?: 'accept' | 'decline' | 'amend'
  decidedAt?: number
  at: number
}

export interface Ratings {
  corrections: number | null
  stillness: number | null
  uncertainty: number | null
  calm: number | null
}

export const unanswered: Ratings = { corrections: null, stillness: null, uncertainty: null, calm: null }
const mean = (sum: number, n: number) => (n ? Math.round(sum / n) : null)
const sample = (value: number) => Number.isSafeInteger(value) && value >= 0

// Fold immediately. A trial's ms is its average per cue. Do not average
// unequal trials as if each contained the same number of cues.
function listening(trials: Trial[], mode: Trial['mode']) {
  let cues = 0,
    correct = 0,
    duration = 0
  for (const trial of trials) {
    if (
      trial.mode !== mode ||
      !sample(trial.count) ||
      !trial.count ||
      !sample(trial.correct) ||
      trial.correct > trial.count ||
      !Number.isFinite(trial.ms) ||
      trial.ms < 0
    )
      continue
    cues += trial.count
    correct += trial.correct
    duration += trial.ms * trial.count
  }
  return { cues, correct, meanMs: mean(duration, cues) }
}

function choices(records: Shadow[], source: Shadow['source'], end: number) {
  const summary = { accept: 0, decline: 0, amend: 0, pending: 0 }
  for (const r of records) {
    if (r.source !== source) continue
    const choice = r.decision
    if ((choice === 'accept' || choice === 'decline' || choice === 'amend') && r.decidedAt && r.decidedAt <= end)
      summary[choice]++
    else summary.pending++
  }
  return summary
}

export function exercises(bodies: number, start = 0, end = Date.now()) {
  const results = read<Trial[]>('listeningTrials', [])
  const shadow = read<Shadow[]>('shadow', [])
  const trials = Array.isArray(results)
    ? results.filter((r) => r?.bodies === bodies && r.time >= start && r.time <= end)
    : []
  const records = Array.isArray(shadow) ? shadow.filter((r) => r?.at >= start && r.at <= end) : []
  return {
    sound: listening(trials, 'sound'),
    silent: listening(trials, 'silent'),
    shadow: { live: choices(records, 'live', end), rehearsal: choices(records, 'rehearsal', end) },
  }
}

type Scope = Pick<Mind, 'bodies' | 'state' | 'identity'>
function members(mind: Scope) {
  return mind.bodies.length ? mind.bodies : [mind.state.player]
}
function source(bodies: Player[], e: NetworkEvent) {
  return (
    bodies.find((p) => p.id === e.playerId) ??
    bodies.find((p) => e.planetId && (p.planetId === e.planetId || p.fleetLocation === e.planetId))
  )
}

// Only a running observation holds object references. No microphone, typed
// words, names, game IDs, cue timestamps or command payloads reach storage.
export class Observation {
  private readonly start = performance.now()
  private readonly epoch = Date.now()
  private hiddenAt: number | null = null
  private hiddenMs = 0
  private readonly checks = new Map<string, number>()
  private readonly pending = new Map<string, number>()
  private seen: Set<string>
  private readonly ids: string[]
  private readonly player: boolean
  private readonly sources: { inspections: number; repeats: number; orders: number }[]
  private firstMs: number | null = null
  private signals = 0
  private answers = 0
  private responseMs = 0

  constructor(mind: Scope) {
    this.player = !!mind.identity
    this.ids = members(mind).map((p) => p.id)
    this.sources = this.ids.map(() => ({ inspections: 0, repeats: 0, orders: 0 }))
    this.seen = new Set(mind.state.events.map((e) => e.id))
  }
  matches(mind: Scope) {
    const bodies = members(mind)
    return (
      !!mind.identity === this.player &&
      bodies.length === this.ids.length &&
      bodies.every((p, i) => p.id === this.ids[i])
    )
  }
  elapsed() {
    return Math.round((this.hiddenAt ?? performance.now()) - this.start - this.hiddenMs)
  }
  hide(hidden: boolean) {
    if (hidden && this.hiddenAt === null) {
      this.hiddenAt = performance.now()
      this.pending.clear()
      this.checks.clear()
    } else if (!hidden && this.hiddenAt !== null) {
      this.hiddenMs += performance.now() - this.hiddenAt
      this.hiddenAt = null
    }
  }
  hear(mind: Scope) {
    const events = mind.state.events
    const now = this.elapsed()
    if (this.hiddenAt === null)
      for (const e of events) {
        if (this.seen.has(e.id) || e.id.startsWith('scan.')) continue
        const owner = source(members(mind), e)
        if (!owner) continue
        // A burst is one opportunity. Match at most one response per body.
        const last = this.pending.get(owner.id)
        if (last === undefined || now - last > 30_000) {
          this.pending.set(owner.id, now)
          this.signals++
        }
      }
    this.seen = new Set(events.map((e) => e.id))
  }
  private action(id: string, key?: string) {
    const tally = this.sources[this.ids.indexOf(id)]
    if (!tally || this.hiddenAt !== null) return
    const now = this.elapsed()
    this.firstMs ??= now
    if (key) {
      tally.inspections++
      const target = id + '/' + key
      if (now - (this.checks.get(target) ?? -Infinity) <= 30_000) tally.repeats++
      this.checks.set(target, now)
    } else tally.orders++
    const last = this.pending.get(id)
    if (last !== undefined && now - last <= 30_000) {
      this.answers++
      this.responseMs += now - last
    }
    this.pending.delete(id)
  }
  order(id: string) {
    if (this.player) this.action(id)
  }
  inspect(mind: Scope, panel: Overlay, scoped?: string) {
    const bodies = members(mind)
    const id = scoped ?? (bodies.length === 1 ? bodies[0].id : '')
    if (panel === 'body' || panel === 'vitals') this.action(id, panel)
    if (!panel || typeof panel !== 'object') return
    if ('unit' in panel) {
      const owner = bodies.find((p) => p.structs.some((s) => s.id === panel.unit.id))
      if (owner) this.action(owner.id, 'unit/' + panel.unit.id)
    } else if ('signal' in panel) {
      const owner = source(bodies, panel.signal)
      if (owner) this.action(owner.id, 'signal/' + panel.signal.id)
    } else if ('planet' in panel) {
      const owner = bodies.find((p) => p.planetId === panel.planet)
      if (owner) this.action(owner.id, 'planet/' + panel.planet)
    }
  }
  summary() {
    return {
      bodies: this.ids.length,
      player: this.player,
      visibleMs: this.elapsed(),
      firstMs: this.firstMs,
      signals: this.signals,
      answers: this.answers,
      meanResponseMs: mean(this.responseMs, this.answers),
      sources: this.sources.map((s) => ({ ...s })),
      ...exercises(this.ids.length, this.epoch),
      ...unanswered,
    }
  }
}

export type Summary = ReturnType<Observation['summary']>
export type Pair = { before: Summary; after?: Summary }

// Read only the aggregate fields that can enter an export. In particular,
// never include arbitrary extra keys from localStorage in a download.
function aggregate(s: Summary): Summary {
  const n = (value: number) => (sample(value) ? value : 0)
  const optional = (value: number | null) => (value !== null && sample(value) ? value : null)
  const result = (v: Summary['sound']) => ({ cues: n(v.cues), correct: n(v.correct), meanMs: optional(v.meanMs) })
  const votes = (v: Summary['shadow']['live']) => ({
    accept: n(v.accept),
    decline: n(v.decline),
    amend: n(v.amend),
    pending: n(v.pending),
  })
  return {
    bodies: n(s.bodies),
    player: s.player === true,
    visibleMs: n(s.visibleMs),
    firstMs: optional(s.firstMs),
    signals: n(s.signals),
    answers: n(s.answers),
    meanResponseMs: optional(s.meanResponseMs),
    sources: s.sources
      .slice(0, s.bodies)
      .map((t) => ({ inspections: n(t.inspections), repeats: n(t.repeats), orders: n(t.orders) })),
    corrections: optional(s.corrections),
    stillness: optional(s.stillness),
    uncertainty: optional(s.uncertainty),
    calm: optional(s.calm),
    sound: result(s.sound),
    silent: result(s.silent),
    shadow: { live: votes(s.shadow.live), rehearsal: votes(s.shadow.rehearsal) },
  }
}
function clean(pair: Pair): Pair {
  return {
    before: aggregate(pair.before),
    after: pair.after && typeof pair.after === 'object' ? aggregate(pair.after) : undefined,
  }
}
export function report(pairs: Pair[]) {
  return JSON.stringify({ format: 'echo.study.v1', pairs: pairs.map(clean) }, null, 2)
}
export function pairRun(pairs: Pair[], run: Summary) {
  const index = pairs.findIndex(
    ({ before, after }) => !after && before.bodies === run.bodies && before.player === run.player,
  )
  const prior = pairs[index]
  const pair: Pair = prior ? { ...prior, after: run } : { before: run }
  return [pair, ...pairs.filter((_, i) => i !== index)].slice(0, 12)
}
export function savedPairs(): Pair[] {
  try {
    return read<Pair[]>('studyPairs', []).slice(0, 12).map(clean)
  } catch {
    return []
  }
}

type Session =
  { phase: 'idle' } | { phase: 'running'; run: Observation } | { phase: 'review'; run: Summary; changed: boolean }
let state: Session = { phase: 'idle' }
const listeners = new Set<() => void>()
function publish(next: Session) {
  state = next
  for (const update of listeners) update()
}
function subscribe(update: () => void) {
  listeners.add(update)
  return () => {
    listeners.delete(update)
  }
}
export const useSession = () => useSyncExternalStore(subscribe, () => state)
export const useStudyActive = () => useSession().phase === 'running'
export function startStudy(mind: Scope) {
  if (state.phase === 'idle') publish({ phase: 'running', run: new Observation(mind) })
}
export function stopStudy(changed = false) {
  if (state.phase === 'running') publish({ phase: 'review', run: state.run.summary(), changed })
}
export function discardStudy() {
  publish({ phase: 'idle' })
}

export function useStudy(mind: Mind): Mind {
  const session = useSession()
  const run = session.phase === 'running' ? session.run : null
  useEffect(() => {
    if (!run) return
    const visibility = () => run.hide(document.hidden)
    visibility()
    document.addEventListener('visibilitychange', visibility)
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [run])
  useEffect(() => {
    if (!run) return
    if (!run.matches(mind)) {
      stopStudy(true)
      mind.notify('Body count or source changed. Review the finished run in Study.')
    } else run.hear(mind)
  }, [run, mind.state.events, mind.bodies, mind.identity])
  if (!run) return mind
  return {
    ...mind,
    direct: (id, panel) => {
      run.inspect(mind, panel, id)
      mind.direct(id, panel)
    },
    open: (panel) => {
      run.inspect(mind, panel)
      mind.open(panel)
    },
    issue: (order, description, id) => {
      run.order(id ?? (mind.distributed ? '' : mind.state.player.id))
      mind.issue(order, description, id)
    },
  }
}
