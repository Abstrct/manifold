import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { DreamReach } from './conductor'
import { beginDream, endDream, observeDream, shortDreamChecks, DREAM_GAP_MS, type DreamLog } from './dream-log'
import { sound } from './hearing'
import { useMind } from './model'
import { dreamLock, emptyReturn, forgetHearing, heard, requestedMorning, returningNights } from './dream-return'
import {
  dreamScope,
  dreamRoots,
  forgetNights,
  isNightKey,
  nightLimit,
  readNights,
  saveNight,
  nightLibrary,
} from './dream-archive'

declare global {
  interface Window {
    manifoldAwake?: (until: number, ticket: number, check?: boolean) => Promise<boolean>
  }
}

let nextHold = 0

// Bind one optional hold to one Dream. A probe checks the original child
// without renewing it. It covers a dropped notification while the display sleeps.
function macHold(mac: NonNullable<Window['manifoldAwake']>, until: number, lost: () => void) {
  const ticket = ++nextHold
  let closed = false,
    pulse = 0
  const signal = (event: Event) => {
    const detail = (event as CustomEvent).detail
    if (!closed && detail?.ticket === ticket && detail?.until === until && Date.now() < until) lost()
  }
  window.addEventListener('manifold-awake-lost', signal)
  async function request(check: boolean) {
    let timer = 0
    try {
      const timeout = new Promise<boolean>((done) => {
        timer = window.setTimeout(() => done(false), 6000)
      })
      return (await Promise.race([mac(until, ticket, check), timeout])) === true
    } catch {
      return false
    } finally {
      window.clearTimeout(timer)
    }
  }
  return {
    async ready() {
      if (!(await request(false)) || closed) return false
      pulse = window.setInterval(async () => {
        if (closed || Date.now() >= until) return
        if (!(await request(true)) && !closed && Date.now() < until) lost()
      }, 15000)
      return true
    },
    async release() {
      if (closed) return
      closed = true
      window.removeEventListener('manifold-awake-lost', signal)
      window.clearInterval(pulse)
      try {
        await mac(0, ticket)
      } catch {
        // An exited launcher cannot prolong the Mac hold.
      }
    },
  }
}

// A normal browser can only request a screen wake lock, which may be
// released when visibility or power changes. Mac holds are checked at entry.
export function useDreamWake(until: number) {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    setHeld(false)
    if (!until || window.manifoldAwake) return
    let done = false,
      waiting = false,
      sentinel: WakeLockSentinel | undefined
    async function acquire() {
      if (done || waiting || sentinel || Date.now() >= until || document.hidden) return
      waiting = true
      try {
        const lock = await navigator.wakeLock.request('screen')
        if (done) return void lock.release().catch(() => {})
        sentinel = lock
        setHeld(!lock.released)
        lock.addEventListener(
          'release',
          () => {
            if (!done) {
              sentinel = undefined
              setHeld(false)
            }
          },
          { once: true },
        )
      } catch {
        if (!done) setHeld(false)
      } finally {
        waiting = false
      }
    }
    void acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      done = true
      document.removeEventListener('visibilitychange', acquire)
      void sentinel?.release().catch(() => {})
    }
  }, [until])
  return held
}

export function useDreamWatch() {
  const m = useMind(),
    latest = useRef(m)
  latest.current = m
  const id = dreamScope(m)
  const lockName = dreamLock(id)
  const roster = dreamRoots(m).join('/')
  const [nights, remember] = useState<DreamLog[]>(() => readNights(m))
  const saved = nights[0]
  const [log, setLog] = useState<DreamLog | null>(null)
  const [pending, setPending] = useState(false)
  const [macHeld, setMacHeld] = useState(false)
  const hold = useRef<ReturnType<typeof macHold> | null>(null)
  const [error, report] = useState('')
  const [volatile, setVolatile] = useState(false)
  const [status, setStatus] = useState(emptyReturn)
  const active = useRef<DreamLog | null>(null)
  const unsaved = useRef<DreamLog | null>(null)
  const release = useRef<(() => void) | null>(null)
  const generation = useRef(0)
  const refresh = useRef(0)
  const requested = useRef(false)
  const writing = useRef('')
  const checkpoint = useRef(0)

  function store(value: DreamLog) {
    const unknownWriter =
      checkpoint.current === 0 && !navigator.locks?.request && nightLibrary(latest.current).active.length > 0
    const ok = !unknownWriter && saveNight(writing.current, value, checkpoint.current === 0)
    if (ok) checkpoint.current = value.last
    setVolatile(!ok)
    return ok
  }

  function combine(records: DreamLog[], newest: DreamLog) {
    return [newest, ...records.filter((r) => r.started !== newest.started)].slice(0, nightLimit)
  }

  // An old unclosed checkpoint may still have a writer in another tab.
  // Verify that it is abandoned before calling it an interrupted watch.
  async function reload() {
    if (!id || writing.current) return
    const token = generation.current
    const reading = ++refresh.current
    const returning = await returningNights(latest.current, navigator.locks)
    let records = returning.nights
    if (token === generation.current && reading === refresh.current) {
      if (unsaved.current) records = combine(records, unsaved.current)
      setStatus(returning.status)
      remember(records)
      const requestedNight = requestedMorning(latest.current, records)
      if (requestedNight) {
        heard(requestedNight)
        setLog(requestedNight)
      } else
        setLog((old) => {
          if (!old?.ended) return old
          const record = records.find((r) => r.started === old.started)
          if (!record) return null
          return old.last === record.last && old.interrupted === record.interrupted ? old : record
        })
    }
  }

  async function forget(started?: number) {
    if (!id || writing.current || pending) return false
    const token = ++generation.current
    report('')
    setPending(true)
    try {
      const library = nightLibrary(latest.current)
      const roots = library.roots.sort()
      const visible = new Set(nights.map((n) => n.started))
      const clear = () => {
        if (token !== generation.current || dreamScope(latest.current) !== id) return false
        if (!forgetNights(latest.current, started, roots, visible)) {
          report('I couldn’t clear that memory here.')
          return false
        }
        for (const night of nights) if (started === undefined || night.started === started) forgetHearing(night)
        if (started === undefined || log?.started === started) setLog(null)
        if (started === undefined || unsaved.current?.started === started) {
          unsaved.current = null
          setVolatile(false)
        }
        remember((list) => list.filter((row) => started !== undefined && row.started !== started))
        return true
      }
      if (!navigator.locks?.request) {
        if (!library.active.length) return clear()
        report('I can’t tell if another window is still dreaming.')
        return false
      }
      // A reconnected roster can span several former primary identities.
      // Hold every affected lock before changing the first record.
      async function acquire(i: number): Promise<boolean> {
        if (i === roots.length) return clear()
        return navigator.locks.request(dreamLock(roots[i]), { ifAvailable: true }, (lock) => {
          if (lock) return acquire(i + 1)
          report('A watch is open in another window. Wake there before forgetting.')
          return false
        })
      }
      return await acquire(0)
    } catch {
      report('I couldn’t clear that memory here.')
      return false
    } finally {
      if (token === generation.current) {
        setPending(false)
        // Do not classify our own deletion locks as an active writer.
        void reload()
      }
    }
  }

  function finish(broken = false, displaced = false) {
    generation.current++
    setPending(false)
    void hold.current?.release()
    hold.current = null
    setMacHeld(false)
    const before = active.current
    active.current = null
    const mind = latest.current
    if (requested.current) mind.conductor.stopDream()
    requested.current = false
    if (before) {
      mind.watchUntil(0)
      const now = Date.now()
      const missed = now < before.last || now - before.last > DREAM_GAP_MS
      const last =
        missed || now > before.until || dreamScope(mind) !== writing.current
          ? before
          : observeDream(before, mind, now)
      const result = endDream(last, Math.min(now, before.until), broken || missed)
      sound.dream([])
      const ok = !displaced && store(result)
      if (displaced) setVolatile(true)
      unsaved.current = ok ? null : result
      remember((prior) => combine(ok ? readNights(mind) : prior, result))
      setLog(result)
    }
    release.current?.()
    release.current = null
    writing.current = ''
  }

  useLayoutEffect(() => {
    void reload()
    function sync(e: StorageEvent) {
      // The recording lock excludes cooperative writers. An external
      // replacement or clear must never be repaired by writing over it.
      if (active.current?.rotation?.extraFirst !== undefined && isNightKey(writing.current, e.key)) {
        report('This memory changed elsewhere. I let go of unsent work. Only this page has the ending.')
        return finish(true, true)
      }
      if (!dreamRoots(latest.current).some((root) => isNightKey(root, e.key))) return
      void reload()
    }
    window.addEventListener('storage', sync)
    window.addEventListener('focus', reload)
    function exit() {
      finish(true)
    }
    window.addEventListener('pagehide', exit)
    document.addEventListener('freeze', exit)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener('focus', reload)
      window.removeEventListener('pagehide', exit)
      document.removeEventListener('freeze', exit)
      exit()
    }
  }, [id, roster])

  function readField() {
    const prev = active.current
    if (!prev) return
    const now = Date.now(),
      mind = latest.current
    if (now < prev.last || now - prev.last > DREAM_GAP_MS) return finish(true)
    if (now >= prev.until) return finish()
    if (prev.working && !mind.conductor.dreaming) return finish(true)
    const next = observeDream(prev, mind, now)
    active.current = next
    if (next.moments !== prev.moments || now - checkpoint.current >= 15000) {
      if (!store(next) && next.rotation?.extraFirst !== undefined) {
        report('I lost room for this memory. I withdrew unsent work.')
        return finish(true)
      }
    }
    setLog(next)
  }
  const running = !!log && !log.ended
  useEffect(() => {
    if (!running) return
    const checked = new Set<string>()
    const timer = window.setInterval(() => {
      readField()
      const live = active.current,
        mind = latest.current
      if (!live || writing.current !== dreamScope(mind)) return
      for (const hand of shortDreamChecks(live, checked, Date.now())) {
        if (mind.identities.some((i) => i.playerId === hand)) mind.refresh(hand)
      }
    }, 2000)
    const deadline = window.setTimeout(readField, Math.max(0, log.until - Date.now()))
    return () => {
      window.clearInterval(timer)
      window.clearTimeout(deadline)
    }
  }, [running])
  // Short tasks can begin and finish between clock ticks. Sample on receipts
  // and on task transitions too, without polling on every hash progress update.
  const tasks = Object.entries(m.tasks)
    .map(([key, v]) => key + v?.name)
    .join('/')
  useEffect(() => {
    if (running) readField()
  }, [running, tasks, m.memories, m.chronicle.records[0]?.id, m.state.height, m.conductor.dreaming])

  function begin(minutes: number, work: boolean, first?: string, keepMac = false, order?: readonly string[]) {
    if (
      !id ||
      pending ||
      writing.current ||
      active.current ||
      !Number.isInteger(minutes) ||
      minutes < 1 ||
      minutes > 720
    )
      return
    const token = ++generation.current
    const now = Date.now(),
      until = now + minutes * 60000
    // In a wider dream the hands shown at the gesture are the only hands
    // we may admit. Never resolve the selection from a later roster.
    const mind = latest.current
    const wide = work && first !== undefined ? beginDream(mind, now, until, true, first) : undefined
    const preference = order ? [...order] : undefined
    const bound =
      wide || preference
        ? mind.identities.map((i, slot) => {
            const p = wide && slot < wide.hands.length ? mind.state.bodies[i.playerId] : undefined
            return { id: i.playerId, address: i.address, world: p?.planetId, fleet: p?.fleetId }
          })
        : []
    const reserve = wide ? mind.conductor.options.reserve : 0
    const atGesture = wide || preference ? mind.conductor.current().generation : undefined
    writing.current = id
    report('')
    setPending(true)
    function fail(reason: string) {
      if (token !== generation.current) return
      finish(!!active.current)
      report(reason)
    }
    async function enter() {
      if (token !== generation.current) return
      if (keepMac) {
        const denied =
          'I couldn’t keep this Mac awake. No Dream began. Uncheck Keep Mac awake and start again to dream only while this Mac is awake.'
        if (!window.manifoldAwake) return fail(denied)
        const request = macHold(window.manifoldAwake, until, () => {
          fail(
            !active.current
              ? denied
              : work
                ? 'I lost the hold on this Mac. This Dream ended early. Orders already sent may still finish.'
                : 'I lost the hold on this Mac. Listening ended early. Existing duties are unchanged.',
          )
        })
        hold.current = request
        const awake = await request.ready()
        if (token !== generation.current) return
        if (!awake) return fail(denied)
        setMacHeld(true)
      }
      const initial = wide ?? beginDream(latest.current, now, until, work)
      if (!initial.hands.length || Date.now() >= until || Date.now() - now > DREAM_GAP_MS)
        return fail('I lost the signal. Wait for a hand to answer.')
      if (work) {
        let offer: DreamReach | undefined
        let failedSave = false
        if (preference) {
          // An optional Mac hold and the watch lock can both outlive the
          // original roster. A changed mind must choose again.
          const current = latest.current
          if (
            wide ||
            current.preview ||
            current.conductor.current().generation !== atGesture ||
            bound.length !== current.identities.length ||
            bound.some(
              (h, i) => current.identities[i].playerId !== h.id || current.identities[i].address !== h.address,
            )
          )
            return fail('The hands changed. Choose who goes first again.')
        }
        if (wide) {
          const plan = wide.rotation
          const watch = latest.current.conductor.current()
          if (!plan || plan.extraFirst === undefined || !first || watch.active || watch.generation !== atGesture)
            return fail('I lost the work rotation. Check the hands and try again.')
          const bySlot = new Map(wide.hands.map((h) => [h.slot, h.playerId]))
          let saved = false
          const present = () => {
            const current = latest.current
            const reading = active.current,
              at = Date.now()
            if (
              saved &&
              (reading?.started !== wide.started || at < reading.last || at - reading.last > DREAM_GAP_MS)
            )
              return false
            return (
              generation.current === token &&
              requested.current &&
              writing.current === id &&
              !current.preview &&
              current.identities.length === bound.length &&
              bound.every((h, i) => {
                if (current.identities[i]?.playerId !== h.id || current.identities[i].address !== h.address)
                  return false
                // Bind any known home across the two locks. After grant
                // the conductor enforces world and machine changes per seat.
                if (saved || !h.world) return true
                const p = current.state.bodies[h.id]
                return p?.planetId === h.world && p.fleetId === h.fleet
              })
            )
          }
          offer = {
            linked: plan.linked,
            recorded: plan.slots.map((slot) => bySlot.get(slot)!),
            first,
            workers: plan.workers,
            reserve,
            until,
            present,
            checkpoint: () => {
              if (saved || !present() || active.current) return false
              checkpoint.current = 0
              if (!store(wide)) {
                failedSave = true
                return false
              }
              active.current = wide
              saved = true
              return true
            },
          }
        }
        requested.current = true
        const controller = latest.current.conductor
        const granted = await controller.startDream(
          minutes,
          offer,
          keepMac && !offer ? until : undefined,
          preference,
        )
        if (token !== generation.current) return
        if (failedSave) {
          setVolatile(!!unsaved.current)
          return fail('I couldn’t save the full rotation. No work began.')
        }
        if (!granted || Date.now() >= until || (wide && active.current !== wide))
          return fail('I couldn’t gather my hands. Check the other watches and try again.')
      }
      latest.current.watchUntil(until)
      active.current = initial
      if (!wide) {
        checkpoint.current = 0
        store(initial)
      }
      setLog(initial)
      setPending(false)
      await new Promise<void>((done) => {
        release.current = done
      })
    }
    const failed = () => fail('I couldn’t hold this watch.')
    if (!navigator.locks?.request) void enter().catch(failed)
    else
      void navigator.locks
        .request(lockName, { ifAvailable: true }, (lock) =>
          lock ? enter() : fail('I’m already dreaming in another window.'),
        )
        .catch(failed)
  }
  return {
    log: id ? log : null,
    running: !!id && running,
    pending,
    macHeld,
    error,
    begin,
    finish,
    volatile,
    status,
    saved: id ? saved : undefined,
    nights: id ? nights : [],
    forget,
    review: (record: DreamLog = saved) => {
      const current = nights.find((n) => n.started === record?.started)
      if (current?.ended !== undefined && !writing.current) {
        report('')
        heard(current)
        setLog(current)
      }
    },
    reset: () => {
      if (log?.ended) heard(log)
      setLog(null)
    },
  }
}
