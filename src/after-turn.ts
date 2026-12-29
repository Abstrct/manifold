import { useLayoutEffect, useReducer, useState } from 'react'
import type { Mind } from './model'
import type { ProductionWatch } from './conductor'
import { choose, clearToTend, credited, reflectsCredit, openTurn, type Offer } from './after-turn-guard'

export type Source = Pick<
  Mind,
  | 'state'
  | 'identities'
  | 'own'
  | 'preview'
  | 'tasks'
  | 'campaign'
  | 'assembly'
  | 'duties'
  | 'chronicle'
  | 'memories'
  | 'conductor'
  | 'sortie'
  | 'refresh'
  | 'notify'
  | 'save'
>
export type Following = {
  phase: 'waiting' | 'reading' | 'starting' | 'working'
  until: number
  names: readonly string[]
  reserve: number
  workers: number
}
type Session = {
  fixed: Offer
  view: Following
  abort: AbortController
  sequence: number
  last: number
  readingSince?: number
  refresh?: number
  timer?: ReturnType<typeof setTimeout>
  pulse?: ReturnType<typeof setInterval>
}
const changed = 'A duty or a reading changed. I released the gentle watch.'
const finished = 'Credit verified. My chosen rigs are done. A new hand could take a turn.'

// One local intention, owned by the tab above room navigation. Nothing
// is recovered from history or storage. The initial duty has its own life.
export class AfterTurn {
  private live?: Session
  private note = ''
  constructor(
    private mind: Source,
    private render: () => void,
  ) {}
  view() {
    return {
      active: this.live?.view,
      note: this.note,
      nextLife: this.note === finished,
      arm: this.arm,
      stop: this.stop,
    }
  }
  sync(m: Source) {
    this.mind = m
    this.tick()
  }
  private arm = (offer: Offer, hands: readonly string[]) => {
    if (this.live) return false
    const now = Date.now()
    const fixed = choose(this.mind, offer, hands, now)
    if (!fixed) return false
    const { reserve, workers, minutes } = fixed.plan
    const names = Object.freeze(fixed.hands.map((h) => h.name))
    const until = now + minutes * 60_000
    const s: Session = {
      fixed,
      sequence: fixed.sequence,
      last: now,
      abort: new AbortController(),
      view: { phase: 'waiting', names, reserve, workers, until },
    }
    this.live = s
    this.note = ''
    s.pulse = setInterval(this.tick, 2000)
    s.timer = setTimeout(() => this.release(s, 'The time I set aside for tending is over.'), until - now)
    this.render()
    return true
  }
  private show(s: Session, phase: Following['phase']) {
    if (this.live !== s || s.view.phase === phase) return
    s.view = { ...s.view, phase }
    this.render()
  }
  private release(s: Session, note?: string) {
    if (this.live !== s) return
    this.live = undefined
    clearInterval(s.pulse)
    clearTimeout(s.timer)
    s.abort.abort()
    if (note) {
      this.note = note
      this.mind.notify(note)
      this.render()
    }
  }
  private stop = () => {
    const s = this.live
    if (!s) return
    const occupied = this.mind.duties.current().plans[s.fixed.first.id]
    this.release(
      s,
      occupied?.enabled && occupied.session === s.fixed.first.session
        ? 'I withdrew the watch. The original duty continues.'
        : 'Gentle watch withdrawn. Earlier orders may still arrive.',
    )
  }
  close() {
    if (this.live) this.release(this.live)
  }
  private valid(s: Session, now: number) {
    return (
      this.live === s && !s.abort.signal.aborted && now >= s.last && now - s.last <= 90_000 && now < s.view.until
    )
  }
  private begin(s: Session) {
    this.show(s, 'starting')
    const scope: ProductionWatch = Object.freeze({
      signal: s.abort.signal,
      until: s.view.until,
      hands: s.fixed.hands,
      permits: (source, now, starting) =>
        this.valid(s, now) &&
        (!starting || s.view.until - now > 30_000) &&
        clearToTend({ ...this.mind, ...source }, s.fixed, s.sequence, now, starting ? 'start' : 'watch'),
      admitted: (session) => {
        if (session === s.sequence + 1) s.sequence = session
      },
    })
    void this.mind.conductor
      .startProduction(s.fixed.plan, scope)
      .then((granted) => {
        if (this.live !== s) return
        if (!granted || this.mind.conductor.current().gentle !== scope.signal)
          return this.release(s, 'I couldn’t take the gentle watch. Check my other duties.')
        this.show(s, 'working')
        this.mind.notify('Credit verified. I’m watching the chosen rigs.')
      })
      .catch(() => this.release(s, changed))
  }
  tick = () => {
    const s = this.live
    if (!s) return
    const now = Date.now()
    if (!this.valid(s, now)) return this.release(s, 'My gentle watch ran out of time.')
    s.last = now
    const m = this.mind
    const { phase, until } = s.view
    const c = m.conductor.current()
    const more = () =>
      openTurn(
        m,
        s.fixed,
        s.fixed.hands.map((h) => h.id),
        until,
      )
    if (phase === 'working' || phase === 'starting') {
      if (c.gentle !== s.abort.signal || !clearToTend(m, s.fixed, s.sequence, now, c.granted ? 'watch' : 'start'))
        return this.release(s, changed)
      if (phase === 'working' && !m.duties.current().active && !m.conductor.rows.some((r) => r.owned) && !more())
        this.release(s, finished)
      return
    }
    if (until - now <= 30_000) return this.release(s, 'Too little time remains to begin another turn.')
    const first = s.fixed.first
    const current = m.duties.current().plans[first.id]
    if (current?.session === first.session && !current.enabled && !credited(current))
      return this.release(s, 'The duty ended without a verified turn. I released the gentle watch.')
    if (c.active || c.generation !== s.fixed.generation || !clearToTend(m, s.fixed, s.sequence, now, 'wait'))
      return this.release(s, changed)
    if (current.enabled) return
    // The engine verified the receipt with a separate read. Wait for
    // the ordinary sensor to agree before it can offer that rig again.
    if (!reflectsCredit(m, s.fixed)) {
      s.readingSince ??= now
      if (now - s.readingSince >= 45_000)
        return this.release(s, 'My readings still disagree. I released the gentle watch.')
      this.show(s, 'reading')
      if (!s.refresh || now - s.refresh >= 15_000) {
        s.refresh = now
        m.refresh(first.id)
      }
      return
    }
    if (!clearToTend(m, s.fixed, s.sequence, now, 'start')) return this.release(s, changed)
    if (!more()) return this.release(s, finished)
    this.begin(s)
  }
}

export function useAfterTurn(m: Source) {
  const [, render] = useReducer((n: number) => n + 1, 0)
  const [watch] = useState(() => new AfterTurn(m, render))
  useLayoutEffect(() => watch.sync(m))
  useLayoutEffect(() => {
    const stop = watch.view().stop
    window.addEventListener('manifold-rest', stop)
    window.addEventListener('pagehide', stop)
    document.addEventListener('freeze', stop)
    return () => {
      window.removeEventListener('manifold-rest', stop)
      window.removeEventListener('pagehide', stop)
      document.removeEventListener('freeze', stop)
      watch.close()
    }
  }, [watch])
  return watch.view()
}
