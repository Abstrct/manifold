import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CHAIN } from './orders/protocol'
import { joinGuest, listGuests, orderError } from './orders'
import type { Being } from './being'
import { read, isBecoming, type BecomingRoom } from './model'
import { entrust } from './lineage'
import { entry, evaluateGrowth, sameFamily, signOf, type Gate, type Invitation, type Origin } from './growth'
import { reserveFor, readPledges } from './collective'
import { birthRoom } from './birth-safety'
import { vocation, type Calling } from './will'

export function growthReserve({ m, choice }: Being) {
  return Math.max(
    choice.plan.reserve,
    m.afterTurn?.active?.reserve ?? 0,
    m.conductor.active ? m.conductor.options.reserve : 0,
    ...Object.values(m.duties.plans)
      .filter((p) => p.enabled)
      .map((p) => p.reserve),
  )
}

type Waiting = {
  firstCut?: string
  rule: Invitation
  carry: boolean
  abort: AbortController
  last: number
  lock: boolean
  sending: boolean
}
type Answer = { name: string; child: string; parent: string; at: number; inherited: Calling }
export function useEntrance(origin: Origin, enabled: boolean) {
  const [entrance, update] = useState<Gate>()
  const [absent, failed] = useState(false)
  const [cycle, retry] = useState(0)
  useEffect(() => {
    const abort = new AbortController()
    let timer = 0
    failed(false)
    update(undefined)
    if (!enabled) return
    async function poll() {
      try {
        const next = await entry(origin, abort.signal)
        if (!abort.signal.aborted) {
          update(next)
          failed(false)
        }
      } catch {
        if (!abort.signal.aborted) {
          update(undefined)
          failed(true)
        }
      }
      if (!abort.signal.aborted) timer = window.setTimeout(poll, 30000)
    }
    void poll()
    return () => {
      abort.abort()
      clearTimeout(timer)
    }
  }, [origin, cycle, enabled])
  return { gate: entrance?.guild === origin ? entrance : undefined, absent, retry: () => retry((n) => n + 1) }
}

export function useInvitation(being: Being, room: BecomingRoom) {
  const pending = useRef<Waiting | undefined>(undefined)
  const [rule, stage] = useState<Invitation>()
  const [origin, pick] = useState<Origin>(being.m.identities[0]?.guildId === '0-1' ? '0-1' : '0-5')
  const entrance = useEntrance(origin, room === 'inheritance' || !!rule)
  const gate = entrance.gate
  const last = useRef({ being, gate, room })
  useLayoutEffect(() => {
    last.current = { being, gate, room }
  })
  const [carry, setCarry] = useState(false)
  const [note, explain] = useState('')
  const [answer, receive] = useState<Answer>()
  function release(text?: string) {
    const w = pending.current
    if (!w) return
    pending.current = undefined
    w.abort.abort()
    if (text) {
      stage(undefined)
      explain(text)
    }
  }
  const withdraw = () =>
    release(
      pending.current?.sending
        ? 'I withdrew my invitation. A hand already on its way may still arrive. Reconnect before asking again.'
        : 'I let the empty place stay empty.',
    )
  useLayoutEffect(() => {
    const hide = () => {
      if (document.hidden && pending.current?.carry) withdraw()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('manifold-rest', withdraw)
    window.addEventListener('pagehide', withdraw)
    document.addEventListener('freeze', withdraw)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('manifold-rest', withdraw)
      window.removeEventListener('pagehide', withdraw)
      document.removeEventListener('freeze', withdraw)
      release()
    }
  }, [])
  useLayoutEffect(() => {
    if (room !== 'inheritance' && pending.current && !pending.current.carry) withdraw()
  }, [room])
  function present(w: Waiting) {
    const { m, linked, hands, choice } = last.current.being
    const t = Date.now()
    return (
      pending.current === w &&
      !w.abort.signal.aborted &&
      (w.carry
        ? !document.hidden && isBecoming(location.hash.slice(1))
        : location.hash === '#inheritance' && last.current.room === 'inheritance') &&
      linked &&
      m.own &&
      !choice.observeOnly &&
      m.state.chainId === CHAIN &&
      t >= w.last &&
      t - w.last <= 90000 &&
      t < w.rule.until &&
      t >= w.rule.at &&
      (!w.firstCut ||
        (hands.length === 1 &&
          signOf(hands[0], 'mine') === w.firstCut &&
          (w.rule.when === 'mine' || hands[0].body?.mine.solvedToday === true))) &&
      read<string>('active', '') === 'linked' &&
      sameFamily(
        w.rule,
        hands.map((h) => h.id),
      ) &&
      sameFamily(
        w.rule,
        m.identities.map((i) => i.playerId),
      )
    )
  }
  function safe(w: Waiting, latest: Gate) {
    const { m, hands } = last.current.being,
      t = Date.now(),
      h = m.state
    const isFresh = Math.abs(Date.parse(h.time) - t) < 20000
    const pledges = readPledges()
    return (
      present(w) &&
      isFresh &&
      t - latest.at < 20000 &&
      !birthRoom(m, latest, pledges, t).holds.length &&
      hands.every(
        (a) => a.body && h.bodyStatus[a.id] === 'live' && a.reserved === reserveFor(pledges, a.id, t),
      ) &&
      evaluateGrowth(
        { ...w.rule, reserve: Math.max(w.rule.reserve, growthReserve(last.current.being)) },
        hands,
        latest,
        t,
      ).decision === 'open'
    )
  }
  // Only a user gesture creates this in-memory invitation. No background
  // enrollment on restore, no repeating a send when its response is unclear.
  async function arrive(w: Waiting) {
    if (w.sending || !present(w)) return
    w.sending = true
    explain('I can feel the opening. Listening for an answer…')
    const { rule: r } = w
    try {
      let supply: Gate | undefined
      const child = await joinGuest(r.name, r.origin, true, r.family, {
        signal: w.abort.signal,
        async check() {
          const now = await entry(r.origin, w.abort.signal)
          if (!safe(w, now)) throw Error('Growth interrupted.')
          supply = now
        },
        current: () => present(w) && (!supply || safe(w, supply)),
      })
      if (!present(w) || !supply || child.guildId !== r.origin || r.family.includes(child.playerId))
        return release('My family changed. Reconnect to find a hand that may have joined.')
      const { m, adjust } = last.current.being
      const id = child.playerId,
        at = Date.now()
      pending.current = undefined
      stage(undefined)
      w.abort.abort()
      receive({ name: r.name, child: id, parent: r.parent, at, inherited: r.inherited })
      explain('The guild answered. I am waiting to feel this hand for myself.')
      m.engage(child, 'become')
      m.save({
        id: 'born.' + id,
        label: 'Mind replicated',
        time: new Date(at).toISOString(),
        detail: r.name + ' · ' + vocation[r.inherited],
        playerId: id,
        planetId: '',
        structId: '',
        height: m.state.height,
      })
      if (r.inherited === 'mine' || r.inherited === 'refine')
        entrust({ parent: r.parent, inherited: r.inherited }, id, r.family)
      adjust((prev) => ({
        roles: { ...prev.roles, [id]: r.inherited },
        ancestry: { ...prev.ancestry, [id]: { parent: r.parent, inherited: r.inherited, born: at } },
      }))
    } catch (e) {
      if (pending.current !== w) return
      const text = e instanceof Error ? e.message : ''
      release(
        /growth interrupted/i.test(text)
          ? 'My reading changed. The invitation ended.'
          : /inventory changed/i.test(text)
            ? 'This name or place may already be held. Reconnect before asking again.'
            : orderError(e) + ' I will not repeat the invitation.',
      )
    }
  }
  useEffect(() => {
    if (!rule) return
    const w = pending.current
    if (!w || w.rule !== rule) return
    const step = () => {
      if (pending.current !== w) return
      const t = Date.now()
      if (!present(w)) return release('The opening closed. Reconnect if a hand was already on its way.')
      w.last = t
      if (!w.lock || w.sending) return
      const { gate: g, being: b } = last.current
      if (!g) return explain('I am waiting for the guild supply.')
      const status = evaluateGrowth(
        { ...w.rule, reserve: Math.max(w.rule.reserve, growthReserve(b)) },
        b.hands,
        g,
        t,
      )
      if (status.decision === 'stop') return release(status.why)
      if (status.decision === 'wait') return explain(status.why)
      const reason = birthRoom(b.m, g, readPledges(), t).holds[0]
      if (reason) return explain(reason)
      void arrive(w)
    }
    step()
    const interval = window.setInterval(step, 1200)
    return () => clearInterval(interval)
  }, [rule])
  function ask(r: Invitation, follow = false, from?: { firstCut: string }) {
    const parent = being.hands[0]
    const second =
      !!from?.firstCut &&
      from.firstCut === signOf(parent, 'mine') &&
      being.hands.length === 1 &&
      parent.id === r.parent &&
      r.reserve >= 575 &&
      room === 'inhabit' &&
      follow &&
      being.m.identities.length === 1 &&
      being.m.identities[0].playerId === r.parent &&
      being.m.identities[0].guildId === r.origin &&
      r.minimum === 575 &&
      r.family.length === 1 &&
      r.family[0] === r.parent &&
      r.inherited === 'mine' &&
      ((r.when === 'mine' && r.key === from.firstCut && parent.body?.mine.solvedToday === false) ||
        (r.when === 'power' && parent.body?.mine.solvedToday === true && parent.body.mine.progress > 0)) &&
      !answer
    if (
      pending.current ||
      !navigator.locks?.request ||
      !being.linked ||
      being.choice.observeOnly ||
      (room !== 'inheritance' && !second) ||
      location.hash !== '#' + room ||
      document.hidden ||
      r.origin !== origin
    )
      return
    const w: Waiting = {
      firstCut: second ? from?.firstCut : undefined,
      rule: r,
      carry: follow,
      abort: new AbortController(),
      last: r.at,
      sending: false,
      lock: false,
    }
    pending.current = w
    setCarry(follow)
    stage(r)
    receive(undefined)
    explain('Listening to every hand…')
    void navigator.locks
      .request('echo.growth', { ifAvailable: true }, async (lock) => {
        if (pending.current !== w) return
        if (!lock) return release('I am already growing elsewhere.')
        const guests = await listGuests()
        if (pending.current !== w) return
        if (
          !present(w) ||
          !sameFamily(
            r,
            guests.map((g) => g.playerId),
          ) ||
          guests.some((g) => g.name === r.name)
        )
          return release('A name or place is already held. Check my saved hands before asking again.')
        w.lock = true
        await new Promise<void>((done) => w.abort.signal.addEventListener('abort', () => done(), { once: true }))
      })
      .catch(() => {
        if (pending.current === w) release('I could not hold this place. No further invitation will follow.')
      })
    return true
  }
  function reset() {
    if (!pending.current) {
      receive(undefined)
      explain('')
      setCarry(false)
    }
  }
  return { ...entrance, origin, pick, rule, ask, withdraw, answer, note, reset, carry }
}
export type Nursery = ReturnType<typeof useInvitation>
