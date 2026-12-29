import { useLayoutEffect, useRef, useState } from 'react'
import type { Being } from './being'
import type { Row } from './predation-field'
import { player } from './predation-history'
import { prepare } from './challenge'
import { canPatrol } from './campaign'
import { outstanding } from './conductor'
import { dutyFor, readPledges, reserveFor } from './collective'
import { sound } from './hearing'
import {
  bind,
  same,
  limits,
  fits,
  nextStep,
  options,
  explain,
  lesson,
  recall,
  note,
  remember,
  type Search,
  type Watch,
  type Terms,
  type Memory,
} from './ambush'
import type { Approach, Visit } from './sortie'
import type { RaidTarget } from './strategy'

type Room = { b: Being; row?: Row; watching: boolean }
type Session = {
  w: Watch
  search: Search
  phase: 'locking' | 'watching' | 'committing'
  release?: () => void
  renewed?: number
}
type Snapshot = { id: string; until: number; rounds: number; phase: Session['phase']; terms: Terms }

function bearings() {
  try {
    const known = JSON.parse(localStorage.getItem('echo.bodyBearings') ?? '[]')
    if (Array.isArray(known) && known.every(player)) return new Set<string>(known)
  } catch {
    /* No automatic movement when the local inventory is unreadable. */
  }
}
function boundHome(b: Being, id: string) {
  if (b.choice.observeOnly || b.choice.drive === 'Silence') return 'My desire for silence keeps my fleet here.'
  if (['kinship', 'wonder', 'sanctuary'].includes(b.self?.purpose)) return 'My purpose keeps every fleet home.'
  if (['guard', 'explore'].includes(b.self?.roles?.[id] || '')) return 'I promised this hand a quieter calling.'
  if (b.m.afterTurn?.active) return 'I’m keeping my next turn free for work.'
}
function homeHold({ b, row, watching }: Room, now: number, s?: Session) {
  const { m, choice } = b
  if (!b.linked || !m.own || m.preview || !row?.body || !choice || row.source !== 'mine')
    return 'I need a linked hand in reach.'
  const { body: p, id } = row
  const hold = boundHome(b, id)
  if (hold) return hold
  const owner = m.identities.find((i) => i.playerId === id)
  if (!owner?.address || !canPatrol(owner) || p.guildId !== owner.guildId || (s && !same(s.w, p, owner.address)))
    return 'My command has changed.'
  if (
    m.conductor.active ||
    watching ||
    m.campaign.war?.active ||
    m.campaign.catching ||
    m.sortie.activeId ||
    m.tasks[id] ||
    m.duties.plans[id]?.enabled ||
    m.campaign.fleets[id]?.enabled ||
    m.assembly.frames.some((f) => f.owner.id === id)
  )
    return 'End other orders or sweeps first.'
  if (!m.chronicle || outstanding(m, { id, address: owner.address })) return 'An earlier order needs review.'
  if (!bearings()) return 'I cannot place all my hands.'
  if (!navigator.locks) return 'I cannot reserve this fleet here.'
  const pledges = readPledges()
  if (dutyFor(pledges, id) || reserveFor(pledges, id) !== row.reserve) return 'A promise needs this hand.'
  const ceiling = limits(row, choice.plan)
  const terms = s?.w.terms ?? ceiling
  if (!fits(terms, ceiling)) return 'My limits tightened.'
  const f = m.campaign.fleets[id]
  // The campaign reserves this hand while our own read is in progress.
  const reading = !!s?.search.pending && f?.phase === 'scouting' && f.tag === s.search.pending.tag
  const state = prepare(reading ? { ...row, busy: false, hold: undefined } : row, terms.reserve, now)
  if (!state.ready) return state.status
  if (!reading && !row.sample) return 'I cannot sense from this fleet.'
  if (!Number.isSafeInteger(p.charge) || p.charge < 5) return 'I need five cycles of charge.'
  return ''
}

// The old Watch and ordinary patrol paths never call arm(). A round can only
// read one completion carrying its own tag and the search's actual start time.
export function useAmbush(b: Being, row: Row | undefined, watching: boolean) {
  const here = useRef<Room>({ b, row, watching })
  const live = useRef<Session | undefined>(undefined)
  const [active, view] = useState<Snapshot>()
  const [last, setLast] = useState<{ id: string; text: string; memory?: Memory[] }>()
  const mounted = useRef(false)
  const shown = last?.id === row?.id && last ? last : undefined
  const snapshot = (s: Session) => {
    if (mounted.current && live.current === s)
      view({ id: s.w.id, until: s.w.until, rounds: s.search.rounds, phase: s.phase, terms: s.w.terms })
  }
  function tell(s: Session, text: string, cue?: 'bearing' | 'ready' | 'steady', memory?: Memory[]) {
    const { b, row } = here.current
    if (!mounted.current || !row || row.id !== s.w.id || !b.linked || b.m.preview) return
    setLast({ id: row.id, text, memory })
    const h = b.m.hearing
    if (
      !cue ||
      document.hidden ||
      location.hash !== '#predation' ||
      !h.active ||
      h.scanning ||
      (h.caption?.priority ?? 0) >= 70 ||
      sound.isolated
    )
      return
    try {
      sound.play(cue, row.slot, false, 0.65)
      if (h.mix?.voice) sound.say(row.name.slice(0, 30) + '. ' + text.slice(0, 140))
    } catch {
      /* A silent device still has the visible report. */
    }
  }
  function clear(s: Session) {
    if (live.current !== s) return
    live.current = undefined
    if (s.search.pending) here.current.b.m.campaign.stopTagged(s.w.id, s.search.pending.tag)
    if (mounted.current) view(undefined)
    if (s.phase !== 'committing') s.release?.()
  }
  function stop(message = 'I let the watch go.') {
    const s = live.current
    if (!s) return
    clear(s)
    tell(s, s.phase === 'committing' ? 'I stopped waiting. Check any movement already in flight.' : message)
  }
  function choose(s: Session, row: Row, target: RaidTarget, tag: string, since: number, passed: string) {
    if (live.current !== s || s.phase !== 'watching' || !target.guard || !row.body) return
    const { w } = s,
      { m } = here.current.b
    const slot = m.campaign.reserveApproach(row.body, target, tag, since, w.terms)
    if (!slot) {
      clear(s)
      return tell(s, 'Another duty closed the line. I spent my one chance.', 'steady')
    }
    s.phase = 'committing'
    snapshot(s)
    const height = row.body.height
    let settled = false
    const settle = (visit: Visit) => {
      if (settled) return
      settled = true
      slot.release(visit.uncertain, visit)
      clear(s)
      s.release?.()
      const record = note(w, target, height, visit)
      const kept = remember(w.id, record)
      tell(s, visit.hold || lesson(record, w.terms), visit.sent ? undefined : 'steady', kept)
    }
    const approach: Approach = {
      start: w.start,
      until: w.until,
      flagship: w.ship,
      gun: w.gun,
      guard: target.guard.ship,
      fleet: target.guard.fleet,
      risk: w.terms.risk,
      check(pos, away) {
        const { home, rival, world, observedAt } = pos
        const own = bearings()
        if (settled || !own || own.has(rival.id) || !same(w, home, w.address)) return
        if (!away) {
          const { b, row, watching } = here.current
          const owner = b.m.identities.find((i) => i.playerId === w.id)
          const at = Date.now()
          if (
            live.current !== s ||
            !mounted.current ||
            document.hidden ||
            location.hash !== '#predation' ||
            at < w.start ||
            at >= w.until ||
            !row?.body ||
            !b.choice ||
            boundHome(b, w.id) ||
            !owner ||
            !canPatrol(owner) ||
            !same(w, row.body, owner.address) ||
            !fits(w.terms, limits(row, b.choice.plan)) ||
            !b.linked ||
            !b.m.own ||
            b.m.preview ||
            watching ||
            b.m.conductor.active ||
            b.m.duties.plans[w.id]?.enabled ||
            b.m.assembly.frames.some((f) => f.owner.id === w.id) ||
            !b.m.chronicle ||
            outstanding(b.m, w) ||
            !Number.isSafeInteger(home.charge) ||
            home.charge < 5
          )
            return
        }
        // checkLine() has already established the exact parties, visitor,
        // landing layer, charge, defenses and home. Re-score this position.
        return slot.check(
          home,
          {
            ...target,
            ore: rival.ore,
            shield: world.shield,
            depleted: world.ore === 0,
            partialSurface: false,
            observedAt,
          },
          away,
        )
      },
      departed() {
        clear(s)
      },
      settle,
    }
    try {
      remember(w.id, note(w, target, height, { uncertain: true, shots: 0 }))
      const taken = m.sortie.start(row.body, target.planetId, {
        owner: target.ownerId,
        guild: target.guildId!,
        minimum: w.terms.minOre,
        reserve: w.terms.reserve,
        approach,
      })
      if (!taken) return settle({ uncertain: false, shots: 0 })
      tell(
        s,
        'Checking ' +
          target.name.slice(0, 35) +
          '. ' +
          target.ore +
          ' ore at exposure ' +
          target.risk +
          '.' +
          passed,
        'ready',
      )
    } catch {
      settle({ uncertain: true, shots: 0 })
    }
  }
  function step() {
    const s = live.current
    if (!s) return
    const { b, row, watching } = here.current
    const { w, search } = s
    const now = Date.now()
    if (
      document.hidden ||
      location.hash !== '#predation' ||
      !row?.body ||
      row.id !== w.id ||
      !b.linked ||
      !b.m.own ||
      b.m.preview ||
      watching ||
      now < w.start ||
      now >= w.until
    )
      return stop('My watch ended.')
    if (s.phase !== 'watching') return
    const c = b.m.campaign,
      f = c.fleets[w.id]
    const action = nextStep(w, search, f, now)
    if (action === 'changed' || action === 'expired') return stop('I lost this sweep. My watch ended.')
    const reason = homeHold(here.current, now, s)
    if (reason) return stop(reason)
    const seen = row.body.observedAt!
    if (now - seen >= 62000 && s.renewed !== seen) {
      s.renewed = seen
      b.m.refresh(w.id)
    }
    if (action === 'wait') return
    if (action === 'finished') return clear(s)
    if (action === 'ask') {
      const tag = 'ambush.' + crypto.randomUUID()
      search.pending = { at: now, tag }
      search.next = now + 75000
      search.rounds++
      snapshot(s)
      c.scoutTagged(w.id, w.small, tag)
      return
    }
    const pending = search.pending!
    search.pending = undefined
    const choices =
      action === 'cached'
        ? []
        : options(
            row,
            w.terms,
            now,
            f.searchedAt!,
            new Set(b.m.identities.map((i) => i.playerId)),
            new Set(b.m.identities.map((i) => i.guildId)),
            recall(w.id),
          )
    const best = choices.find((v) => !v.why)
    if (best) {
      const rejected = choices[0]
      const passed = rejected.why ? ' Passing ' + rejected.target.name.slice(0, 25) + '. ' + rejected.why : ''
      return choose(s, row, best.target, pending.tag, pending.at, passed)
    }
    const done = search.rounds >= 4
    if (done) clear(s)
    tell(
      s,
      (action === 'cached' ? 'This sweep began too early.' : explain(choices)) +
        (done ? ' Four sweeps ended. I stayed home.' : ''),
      'steady',
    )
  }
  function tick() {
    try {
      step()
    } catch {
      stop('I lost the reading. My watch ended.')
    }
  }
  function arm(terms: Terms, small: boolean) {
    const room = here.current,
      { row, b } = room
    const now = Date.now()
    if (
      live.current ||
      !mounted.current ||
      document.hidden ||
      location.hash !== '#predation' ||
      !row?.body ||
      !b.choice ||
      homeHold(room, now) ||
      !fits(terms, limits(row, b.choice.plan))
    )
      return
    const owner = b.m.identities.find((i) => i.playerId === row.id)!
    const w = bind(row.body, owner.address, terms, small, now)
    if (!w) return
    const s: Session = { w, search: { rounds: 0, next: now }, phase: 'locking' }
    live.current = s
    snapshot(s)
    setLast(undefined)
    void navigator.locks
      .request('echo.ambush.' + w.fleet, { ifAvailable: true }, async (lock) => {
        if (live.current !== s) return
        if (!lock) return stop('Another window is watching with this fleet.')
        const held = new Promise<void>((resolve) => {
          s.release = resolve
        })
        s.phase = 'watching'
        tell(s, 'One chance. At least ' + terms.minOre + ' ore, exposure up to ' + terms.risk + '.', 'bearing')
        tick()
        await held
      })
      .catch(() => {
        if (live.current === s) stop('I cannot reserve this watch.')
      })
  }
  useLayoutEffect(() => {
    here.current = { b, row, watching }
    if (live.current && (row?.id !== live.current.w.id || !b.linked || b.m.preview || watching)) stop()
  })
  useLayoutEffect(() => {
    mounted.current = true
    const timer = window.setInterval(tick, 1000)
    const end = () => stop()
    const hide = () => {
      if (document.hidden) stop()
    }
    const leave = () => {
      if (location.hash !== '#predation') stop()
    }
    window.addEventListener('manifold-rest', end)
    window.addEventListener('pagehide', end)
    window.addEventListener('hashchange', leave)
    document.addEventListener('visibilitychange', hide)
    return () => {
      mounted.current = false
      window.clearInterval(timer)
      window.removeEventListener('manifold-rest', end)
      window.removeEventListener('pagehide', end)
      window.removeEventListener('hashchange', leave)
      document.removeEventListener('visibilitychange', hide)
      end()
    }
  }, [])
  return {
    active,
    last: shown,
    arm,
    stop: () => stop(),
    hold: active ? '' : homeHold({ b, row, watching }, Date.now()),
  }
}
