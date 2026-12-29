// A joint decision, never an atomic promise. Both senders rendezvous after
// their own preparations, re-read all five positions, then independently
// cross their ordinary guarded send boundary. No other destination exists.
import type { Being } from './being'
import { canPatrol } from './campaign'
import { identify } from './orders/protocol'
import { followUnresolved, submitOrderFor } from './orders'
import {
  approve,
  confirmHosts,
  expect,
  inTime,
  makeVisit,
  owns,
  parseInvitation,
  type Invitation,
  type Visit,
} from './predation-visit-mark'
import { available, matches, remember, save, type Memory, type Side } from './predation-visit-log'
import {
  participants,
  readFive,
  ready,
  returning,
  roster,
  verifyFive,
  watchLine,
  type Sight,
} from './predation-visit-sense'

export type Room = { current: () => Being; signal: AbortSignal; publish: (memory: Memory) => void }
export type Offer = { mark: Invitation; roster: string; checked: number; names: string[] }
export const pairLock = 'echo.paired.visits'
export function visible(signal: AbortSignal) {
  return !signal.aborted && !document.hidden && location.hash === '#predation'
}
export async function hold<T>(keys: string[], signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  expect(typeof navigator.locks?.request === 'function', 'My hands cannot hold these places here.')
  async function acquire(i: number): Promise<T> {
    expect(visible(signal), 'I lost the room.')
    if (i === keys.length) return work()
    return navigator.locks.request(keys[i], { ifAvailable: true }, (granted) => {
      expect(granted, 'Another view is already using this hand or room.')
      return acquire(i + 1)
    })
  }
  return acquire(0)
}
const seats = (v: Visit, side: Side) =>
  participants(v, side).flatMap((s) => ['echo.duty.' + s.id, 'echo.fleet.' + s.fleet])
export async function invite(r: Room, ids: string[], watch?: (prepared: Offer, memory: Memory) => Promise<void>) {
  available()
  const stamp = roster(r.current())
  const fresh = await readFive(ids, r.signal)
  const v = makeVisit(fresh.seats)
  return hold(seats(v, 'host'), r.signal, async () => {
    function present() {
      const b = r.current()
      expect(visible(r.signal) && roster(b) === stamp && Date.now() - fresh.at < 25000)
      ready(b, v, 'host', 'first', fresh.players)
      return true
    }
    present()
    const owners = v.seats.slice(0, 2).map((s) => r.current().m.identities.find((i) => i.playerId === s.id)!)
    const mark = await approve(v, owners, present)
    await confirmHosts(mark)
    present()
    const memory = remember(v, 'host', r.current().m.state.height)
    r.publish(memory)
    const prepared = {
      mark,
      roster: stamp,
      checked: Date.now(),
      names: fresh.players.map((p) => p.planetName || p.name || p.id),
    }
    // Keep the two home fleets out of other controlled watches for as long
    // as their owner remains here. The invitation itself has a fixed expiry.
    await watch?.(prepared, memory)
    return prepared
  })
}
export async function checkInvitation(r: Room, text: string): Promise<Offer> {
  const mark = parseInvitation(text)
  const { visit: v } = mark
  available(v.nonce)
  const stamp = roster(r.current())
  expect(visible(r.signal))
  ready(r.current(), v, 'guest')
  const [, fresh] = await Promise.all([confirmHosts(mark), verifyFive(v, r.signal)])
  expect(
    visible(r.signal) && roster(r.current()) === stamp && inTime(v, 45000),
    'I need a fresh invitation and these same hands.',
  )
  ready(r.current(), v, 'guest', 'first', fresh.players)
  return {
    mark,
    roster: stamp,
    checked: Date.now(),
    names: fresh.players.map((p) => p.planetName || p.name || p.id),
  }
}

export async function depart(r: Room, proof: Offer, watch?: (memory: Memory) => Promise<void>): Promise<Memory> {
  const { mark } = proof,
    v = mark.visit
  const now = Date.now()
  expect(
    visible(r.signal) &&
      roster(r.current()) === proof.roster &&
      inTime(v, 45000) &&
      proof.checked <= now &&
      now - proof.checked <= 90000,
    'Read the invitation again before I move.',
  )
  ready(r.current(), v, 'guest')
  const worlds = v.seats.slice(0, 2).map((s) => 'echo.world.' + s.world)
  const locks = seats(v, 'guest')
  return hold([...locks.slice(-2), ...worlds], r.signal, async () => {
    const completed = await hold(locks.slice(0, -2), r.signal, async () => {
      // A restored trace has no verified mark, so it cannot enter this path.
      await confirmHosts(mark)
      expect(visible(r.signal) && inTime(v, 40000) && roster(r.current()) === proof.roster)
      ready(r.current(), v, 'guest')
      const log = remember(v, 'guest', r.current().m.state.height)
      for (const t of log.tracks) t.motion = 'asking'
      save(log)
      r.publish(log)
      const revoked = new AbortController()
      const signal = AbortSignal.any([revoked.signal, r.signal, AbortSignal.timeout(35000)])
      const standing = (stage: 'final' | 'send') => {
        const b = r.current(),
          at = Date.now()
        expect(
          visible(signal) &&
            at >= log.start &&
            at - log.start < 35000 &&
            matches(log) &&
            inTime(v) &&
            roster(b) === proof.roster,
        )
        ready(b, v, 'guest', stage)
      }
      let witnessed = 0
      const allowed = () => {
        try {
          standing('send')
          return !witnessed || (Date.now() >= witnessed && Date.now() - witnessed < 23000)
        } catch {
          return false
        }
      }
      let release!: (value: boolean) => void
      const gathered = new Promise<boolean>((resolve) => {
        release = resolve
      })
      signal.addEventListener('abort', () => release(false), { once: true })
      const present = new Set<number>()
      async function confirmGuard() {
        const s = v.seats[4]
        const identity = r.current().m.identities.find((w) => w.playerId === s.id)
        expect(identity)
        const verified = await identify('guest', identity.address)
        expect(verified && verified.address === identity.address && owns(verified, s) && canPatrol(verified))
      }
      async function rendezvous(i: number) {
        if (!allowed() || present.has(i)) {
          revoked.abort()
          return false
        }
        present.add(i)
        if (present.size === 2) {
          try {
            standing('final')
            const [, fresh] = await Promise.all([confirmHosts(mark), verifyFive(v, signal), confirmGuard()])
            const seen = await Promise.all([0, 1].map((n) => watchLine(v, n, signal)))
            expect(seen.every((f) => f.safe && f.home && f.orbit.count === 0 && f.orbit.height >= log.height))
            standing('final')
            ready(r.current(), v, 'guest', 'final', fresh.players)
            witnessed = fresh.at
            release(allowed())
          } catch {
            revoked.abort()
          }
        }
        return (await gathered) && allowed()
      }
      async function launch(i: number) {
        const id = v.seats[2 + i].id
        const t = log.tracks[i]
        try {
          expect(allowed() && !(await followUnresolved(id)) && allowed())
          const result = await submitOrderFor(
            id,
            { kind: 'move', planetId: v.seats[i].world },
            {
              signal,
              stillAuthorized: allowed,
              recheckPosition: (stage) =>
                stage === 'afterSimulation' ? rendezvous(i) : Promise.resolve(allowed()),
            },
          )
          t.motion = result.status === 'confirmed' ? 'launched' : result.status === 'rejected' ? 'held' : 'unsure'
          if (result.status === 'confirmed' && result.height && Number.isSafeInteger(result.height))
            t.sent = result.height
        } catch {
          t.motion = witnessed ? 'unsure' : 'held'
        } finally {
          // A failure before the rendezvous must also release its waiting partner.
          if (t.motion !== 'launched') revoked.abort()
          if (visible(r.signal)) {
            r.current().m.refresh(id)
            save(log)
            r.publish(log)
          }
        }
      }
      await Promise.allSettled([launch(0), launch(1)])
      return log
    })
    // The witness remains reserved across both returns. A visitor takes
    // its own fleet lock again for an independent homeward command.
    await watch?.(completed)
    return completed
  })
}

export function observe(memory: Memory, readings: (Sight | undefined)[]) {
  const v = memory.visit
  const changed = readings.map((reading, i) => {
    if (!reading) return 'missing'
    const { orbit: o } = reading,
      t = memory.tracks[i]
    if (
      o.world !== v.seats[i].world ||
      o.host !== v.seats[i].id ||
      o.height < memory.height ||
      Date.now() < o.at ||
      Date.now() - o.at > 18000
    )
      return 'missing'
    if (reading.home) {
      if (t.arrival && o.height >= t.arrival) {
        t.home = t.home || o.height
        t.motion = 'returned'
      }
      return 'home'
    }
    if (
      !reading.here ||
      o.front !== v.seats[i + 2].fleet ||
      o.arrival < memory.height ||
      o.arrival > o.height ||
      t.home ||
      (memory.side === 'guest' && t.motion === 'held' && !t.sent) ||
      (t.arrival && o.arrival !== t.arrival) ||
      (memory.side === 'guest' && !t.arrival && o.arrival > memory.height + 100)
    )
      return 'changed'
    t.arrival = o.arrival
    return reading.safe ? 'held' : 'exposed'
  })
  if (changed.length === 2 && changed.every((c) => c === 'held')) {
    const [a, b] = readings.map((s) => s!.orbit)
    // Both arrivals precede the earlier reading. An old arrival seen again
    // cannot count as another visit, even after a reload.
    const from = Math.max(a.arrival, b.arrival),
      until = Math.min(a.height, b.height)
    if (Math.abs(a.height - b.height) <= 2 && from <= until) memory.together = memory.together || until
  }
  memory.checked = Date.now()
  return changed
}

export async function recall(r: Room, memory: Memory, i: number) {
  const v = memory.visit
  expect((i === 0 || i === 1) && memory.side === 'guest' && matches(memory))
  const s = v.seats[i + 2],
    host = v.seats[i],
    t = memory.tracks[i]
  expect(t.arrival && !t.home && t.motion !== 'returning', 'This return needs another reading.')
  return hold(['echo.duty.' + s.id, 'echo.fleet.' + s.fleet], r.signal, async () => {
    const signal = AbortSignal.any([r.signal, AbortSignal.timeout(19500)])
    const f = await watchLine(v, i, signal)
    const end = Date.now() + 16000
    const current = () =>
      visible(signal) && matches(memory) && Date.now() < end && !!returning(r.current(), memory, i, f)
    expect(current(), 'I need this fleet at the front of its exact visit.')
    const prior = await followUnresolved(s.id)
    expect(prior?.status !== 'pending' && current(), 'I am still waiting for a movement to settle.')
    t.motion = 'returning'
    save(memory)
    r.publish(memory)
    try {
      const result = await submitOrderFor(
        s.id,
        {
          kind: 'move',
          planetId: s.world,
          relief: {
            host: host.id,
            from: host.world,
            world: host.world,
            ship: s.ship,
            fleet: s.fleet,
            arrival: t.arrival,
            front: s.fleet,
            expires: end,
          },
        },
        { signal, stillAuthorized: current },
      )
      if (result.status === 'rejected') t.motion = 'held'
    } finally {
      // A lost response is ambiguous. Do not repeat a movement on silence.
      if (visible(r.signal)) {
        r.current().m.refresh(s.id)
        save(memory)
        r.publish(memory)
      }
    }
  })
}
