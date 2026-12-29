import { useEffect, useState } from 'react'
import { changes, labels, recent, span, type Listen, type Work } from './undertone-model'
import { observe, type Sample } from './undertone-read'

type Listening = Listen & { cancel: AbortController }
type Note = { at: number; text: string }
export type Round = { id: number; started: number; due?: number }
export type Reading = {
  report?: Sample
  round?: Round
  log: Note[]
  frames: Map<string, number>
}
const empty = (): Reading => ({ log: [], frames: new Map() })

function changeLine(a: Work[], b: Work[]) {
  const heard = (group: Work[]) => (group.length === 1 ? labels[group[0].kind] : group.length + ' tasks')
  return [a.length ? heard(a) + ' came into view' : '', b.length ? heard(b) + ' faded' : '']
    .filter(Boolean)
    .join(' · ')
}
export function include(previous: Reading, sample: Sample, muted: ReadonlySet<string>): Reading {
  const next = { ...sample }
  const frames = new Map(previous.frames)
  const log: Note[] = []
  for (const scope of ['guild', 'hand'] as const) {
    const before = previous.report?.[scope],
      after = sample[scope]
    if (!after) continue
    if (before && after.height < before.height) {
      next[scope] = undefined
      continue
    }
    if (scope === 'hand') {
      for (const job of after.jobs) {
        if (job.kind === 'BUILD' && !frames.has(job.object) && frames.size < 32)
          frames.set(job.object, after.height)
      }
    }
    if (!before) continue
    const delta = changes(before, after)
    if (!delta) continue
    const visible = (w: Work) => !muted.has(w.player)
    const line = changeLine(delta.arrived.filter(visible), delta.left.filter(visible))
    if (line) log.push({ at: after.at, text: (scope === 'hand' ? 'Hand · ' : 'Guild · ') + line })
  }
  return { report: next, log: [...log, ...previous.log].slice(0, 4), frames }
}

export function useWatch(muted: ReadonlySet<string>) {
  const [rule, set] = useState<Listening>()
  const [now, tick] = useState(Date.now)
  const [last, keep] = useState<Reading>(empty)
  const [message, say] = useState('')
  function end(note: string) {
    rule?.cancel.abort()
    set(undefined)
    say(note)
    keep(empty())
  }
  function start(target: Omit<Listen, 'at'>) {
    if (rule || document.hidden) return
    const at = Date.now()
    tick(at)
    say('')
    set({ ...target, at, cancel: new AbortController() })
  }
  useEffect(() => {
    if (!rule) return
    const { at, cancel } = rule
    const started = performance.now()
    let timer = 0,
      lastClock = at,
      rounds = 0
    const stop = () => end('I let the guild fade. My hands keep their duties.')
    const hide = () => {
      if (document.hidden) stop()
    }
    function alive() {
      if (cancel.signal.aborted) return false
      const t = Date.now()
      if (
        t < lastClock - 1000 ||
        t < at ||
        t - at >= span ||
        performance.now() - started >= span ||
        document.hidden
      ) {
        end(document.hidden ? 'I rested my hearing.' : 'The five-minute watch has ended.')
        return false
      }
      lastClock = t
      return true
    }
    async function read() {
      if (!rule || !alive() || ++rounds > 15) return
      const started = Date.now()
      try {
        const sample = await observe(rule, cancel.signal)
        if (!alive()) return
        const wait = !!sample.guild || (!rule.hand && sample.power) ? 20_000 : 45_000
        const next = Date.now() + wait
        const round: Round = { id: rounds, started, due: rounds < 15 && next < at + span ? next : undefined }
        keep((prev) => ({ ...include(prev, sample, muted), round }))
        tick(Date.now())
        if (round.due) timer = window.setTimeout(read, wait)
      } catch {
        if (alive()) end('The watch slipped out of reach.')
      }
    }
    const clock = window.setInterval(() => {
      if (alive()) tick(Date.now())
    }, 1000)
    document.addEventListener('visibilitychange', hide)
    document.addEventListener('freeze', stop)
    window.addEventListener('manifold-rest', stop)
    window.addEventListener('pagehide', stop)
    void read()
    return () => {
      cancel.abort()
      window.clearTimeout(timer)
      window.clearInterval(clock)
      document.removeEventListener('visibilitychange', hide)
      document.removeEventListener('freeze', stop)
      window.removeEventListener('manifold-rest', stop)
      window.removeEventListener('pagehide', stop)
    }
  }, [rule])
  return {
    rule,
    start,
    message,
    stop: () => end('Watch ended.'),
    now,
    guild: recent(last.report?.guild, now),
    hand: recent(last.report?.hand, now),
    power: recent(last.report?.power, now),
    round: last.round,
    log: last.log,
    frames: last.frames,
    read: !!last.report,
  }
}
