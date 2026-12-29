import type { Being } from './being'
import { clear, matches, save, trace, type Memory } from './predation-visit-log'
import { Closed, expect, lifetime, owns, type Visit } from './predation-visit-mark'
import { linked, participants, returning, roster, watchLine, type Sight } from './predation-visit-sense'
import {
  checkInvitation,
  depart,
  hold,
  invite,
  observe,
  pairLock,
  recall,
  visible,
  type Room,
  type Offer,
} from './predation-visit-transport'

type Position = ReturnType<typeof observe>[number]
export type State = {
  task?: string
  problem?: string
  proof?: Offer
  prepared?: Offer
  memory?: Memory
  names?: string[]
  observing?: boolean
  reading?: boolean
  positions?: Position[]
  sights?: (Sight | undefined)[]
  returning?: boolean[]
  until?: number
  closed?: boolean
}
const issue = (err: unknown) =>
  err instanceof Closed ? err.message : 'I lost a reading. Check the five hands before continuing.'
const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done, { once: true })
    if (signal.aborted) done()
  })
export function localTrace(b: Being) {
  try {
    const memory = trace()
    if (!memory) return {}
    const local = participants(memory.visit, memory.side)
    if (
      linked(b) &&
      local.some((s) =>
        owns(
          b.m.identities.find((i) => i.playerId === s.id),
          s,
        ),
      )
    )
      return { memory }
    return { closed: true, problem: 'Another mind left a visit here. Link those hands to listen again.' }
  } catch {
    return {
      closed: true,
      problem: 'I cannot read my previous visit on this device. Check away fleets in Command.',
    }
  }
}
const sightAge = (s: Sight, now: number) => now >= s.orbit.at && now - s.orbit.at < 18000
export function safeToClose(b: Being, view: State, now = Date.now()) {
  const memory = view.memory
  if (!memory || view.task || view.observing || !matches(memory)) return false
  if (memory.side === 'host') return now >= memory.visit.at + lifetime
  return memory.visit.seats.slice(2, 4).every((s, i) => {
    const p = b.m.state.bodies[s.id]
    const who = b.m.identities.find((w) => w.playerId === s.id)
    const observed = view.sights?.[i]
    return !!(
      owns(who, s) &&
      p &&
      p.fleetId === s.fleet &&
      p.fleetStatus === 'onStation' &&
      p.fleetLocation === s.world &&
      b.m.state.bodyStatus[p.id] === 'live' &&
      p.observedAt &&
      now >= p.observedAt &&
      now - p.observedAt < 90000 &&
      !b.m.tasks[s.id] &&
      !b.m.conductor.outstanding({ id: s.id, address: who!.address }) &&
      (memory.tracks[i].home || (observed?.home && sightAge(observed, now)) || now > memory.start + 300000)
    )
  })
}

// An interrupted room can see again. Only a deliberate launch in this
// very lifetime allocates the two automatic return attempts.
export class VisitWatch {
  private active?: AbortController
  private flight?: Room
  private attempt = [false, false]
  private wanted = false
  private timer?: AbortController
  private running = new Set<Promise<void>>()
  private stamp = ''
  private stopping = false
  view: State
  constructor(
    private readonly current: () => Being,
    private readonly show: (state: State) => void,
  ) {
    this.view = localTrace(current())
  }
  private update(values: Partial<State>) {
    this.view = { ...this.view, ...values }
    this.show(this.view)
  }
  pause(report = true) {
    this.active?.abort()
    this.timer?.abort()
    this.flight = undefined
    this.active = undefined
    this.wanted = false
    this.stopping = false
    if (report) {
      const next = localTrace(this.current())
      this.update({
        task: undefined,
        proof: undefined,
        observing: false,
        reading: false,
        sights: [],
        positions: [],
        until: undefined,
        returning: [],
        problem:
          next.memory?.side === 'guest' && !next.memory.tracks.every((t) => t.home)
            ? 'I paused. A fleet may still be away. Listen again to bring it home.'
            : undefined,
        ...next,
      })
    }
  }
  private async perform(task: string, work: (room: Room) => Promise<void>) {
    if (this.active || this.view.closed) return
    this.stamp = roster(this.current())
    const job = new AbortController()
    this.active = job
    const r: Room = {
      current: this.current,
      signal: job.signal,
      publish: (memory) => {
        if (this.active === job) this.update({ memory })
      },
    }
    this.update({ problem: undefined, task })
    try {
      await hold([pairLock], job.signal, async () => {
        expect(this.active === job && linked(this.current()) && this.stamp === roster(this.current()))
        await work(r)
      })
    } catch (e) {
      if (this.active === job) this.update({ ...localTrace(this.current()), problem: issue(e) })
    } finally {
      if (this.active === job) {
        this.active = undefined
        this.flight = undefined
        this.update({ task: undefined, observing: false, reading: false, until: undefined, returning: [] })
      }
    }
  }
  offer(ids: string[]) {
    return this.perform('Reading five ships', async (r) => {
      await invite(r, ids, async (prepared, memory) => {
        if (!visible(r.signal)) return
        this.update({ prepared, task: undefined })
        await this.watch(r, memory, false)
      })
    })
  }
  inspect(text: string) {
    if (this.view.memory) return
    return this.perform('Checking both hosts', async (r) => {
      this.update({ proof: undefined })
      const proof = await checkInvitation(r, text)
      if (visible(r.signal)) this.update({ proof })
    })
  }
  releasePreview() {
    if (!this.active) this.update({ proof: undefined, problem: undefined })
  }
  send(proof: Offer) {
    if (this.view.proof !== proof || this.view.memory) return
    return this.perform('Holding both approaches', async (r) => {
      this.update({ proof: undefined, names: proof.names })
      await depart(r, proof, async (memory) => {
        if (!visible(r.signal)) return
        this.update({ task: undefined })
        await this.watch(r, memory, true)
      })
    })
  }
  resume() {
    return this.perform('Finding the last visit', async (r) => {
      const { memory } = localTrace(this.current())
      expect(memory && memory.visit.nonce === this.view.memory?.visit.nonce)
      this.update({ memory, task: undefined })
      this.wanted = true
      await this.watch(r, memory, false)
    })
  }
  forget() {
    if (!safeToClose(this.current(), this.view)) return
    return this.perform('Letting go', async () => {
      const { memory } = this.view
      expect(memory && safeToClose(this.current(), { ...this.view, task: undefined }))
      clear(memory)
      this.view = {}
      this.update({})
    })
  }
  faster() {
    if (!this.view.observing || this.view.reading) return
    this.wanted = true
    this.timer?.abort()
  }
  call(i: number) {
    const r = this.flight
    if (!r || !visible(r.signal) || !this.view.observing || (i !== 0 && i !== 1)) return
    this.returnOne(r, i)
  }
  private returnOne(r: Room, i: number) {
    const memory = this.view.memory
    if (!memory || this.view.returning?.[i] || this.flight !== r || !visible(r.signal)) return
    const t = memory.tracks[i]
    if (!t.arrival || t.home || t.motion === 'returning') return
    const flags = [...(this.view.returning ?? [])]
    flags[i] = true
    this.attempt[i] = true
    this.update({ returning: flags, problem: undefined })
    const run = recall(r, memory, i)
      .catch((e) => {
        if (this.flight === r) this.update({ problem: issue(e) })
      })
      .finally(() => {
        this.running.delete(run)
        if (this.flight !== r) return
        const next = [...(this.view.returning ?? [])]
        next[i] = false
        this.update({ returning: next })
        this.faster()
      })
    this.running.add(run)
  }
  private currentRoom(r: Room, m: Memory) {
    return this.flight === r && visible(r.signal) && linked(this.current()) && matches(m)
  }
  private async watch(r: Room, memory: Memory, automatic: boolean) {
    this.flight = r
    this.running = new Set()
    this.attempt = [false, false]
    this.stopping = false
    const start = Date.now(),
      host = memory.side === 'host'
    const v = memory.visit
    const until = automatic ? Math.min(start + 60000, memory.start + 90000) : 0
    const end = host
      ? Math.max(v.at + lifetime + 90000, start + 120000)
      : automatic
        ? until + 45000
        : start + 120000
    this.update({ observing: true, until: until || undefined, positions: [], sights: [], returning: [] })
    let last = 0
    while (this.currentRoom(r, memory) && Date.now() >= start && Date.now() < end) {
      const now = Date.now()
      const occupied =
        !host ||
        memory.tracks.some((t) => t.arrival && !t.home) ||
        v.seats.slice(0, 2).some((s) => this.current().m.state.bodies[s.id]?.visitor)
      // An idle host waits on its normal observations instead of continuously
      // querying two public queues. New visitors wake both ears together.
      if ((occupied && now - last >= 6500) || (this.wanted && now - last >= 2500)) {
        this.wanted = false
        this.update({ reading: true })
        const sightings = await Promise.all([0, 1].map((i) => watchLine(v, i, r.signal).catch(() => undefined)))
        if (!this.currentRoom(r, memory)) break
        const positions = observe(memory, sightings)
        last = Date.now()
        save(memory)
        this.update({ reading: false, sights: sightings, positions })
        if (memory.tracks.every((t) => !!t.home)) break
        if (!host) {
          for (const [i, position] of positions.entries()) {
            const t = memory.tracks[i]
            const s = v.seats[i + 2],
              p = this.current().m.state.bodies[s.id]
            if (
              (position === 'held' && p?.fleetLocation !== v.seats[i].world) ||
              (position === 'home' && p?.fleetLocation !== s.world)
            )
              this.current().m.refresh(s.id)
            if (
              position === 'exposed' ||
              position === 'changed' ||
              !sightings[i] ||
              ['held', 'unsure'].includes(t.motion)
            )
              this.stopping = true
          }
          if (!memory.tracks.some((t) => t.arrival) && memory.tracks.every((t) => t.motion === 'held')) break
          if (memory.tracks.every((t, i) => t.home || (t.motion === 'held' && positions[i] === 'home'))) break
        }
      }
      if (automatic && Date.now() <= until + 25000 && roster(this.current()) === this.stamp) {
        const b = this.current()
        if (!memory.together && Date.now() - start >= 18000) this.stopping = true
        if (!standingGuard(b, v)) this.stopping = true
        if (Date.now() >= until || this.stopping) {
          for (const i of [0, 1]) {
            const sight = this.view.sights?.[i]
            // A fresh, confirmed outbound and its own arrival cycle are the
            // only basis for an automatic return. A recovery is always manual.
            const t = memory.tracks[i]
            if (t.sent && t.sent === t.arrival && !this.attempt[i] && sight && returning(b, memory, i, sight))
              this.returnOne(r, i)
          }
        }
      }
      this.timer = new AbortController()
      await sleep(700, AbortSignal.any([r.signal, this.timer.signal]))
    }
    if (this.active && this.flight === r && this.running.size) await Promise.allSettled([...this.running])
    if (this.flight === r) {
      if (!matches(memory)) this.update({ problem: 'I lost my local trace. Check away fleets in Command.' })
      else if (!memory.tracks.every((t) => t.home) && !host)
        this.update({ problem: 'The watch ended. Check each fleet before letting go.' })
      for (const s of participants(v, memory.side)) this.current().m.refresh(s.id)
    }
  }
}
function standingGuard(b: Being, v: Visit) {
  const s = v.seats[4],
    p = b.m.state.bodies[s.id]
  return (
    p &&
    p.fleetId === s.fleet &&
    p.planetId === s.world &&
    p.fleetStatus === 'onStation' &&
    p.fleetLocation === s.world &&
    p.visitor === '' &&
    p.structs.some((u) => u.id === s.ship && u.online && u.hp === 6)
  )
}
