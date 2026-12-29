import { useEffect, useRef, useState } from 'react'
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
    manifoldAwake?: (until: number) => Promise<boolean>
  }
}

// The launcher can let the display turn off. A normal browser can only request
// a screen wake lock, which may be released when visibility or power changes.
export function useDreamWake(until: number) {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    setHeld(false)
    if (!until) return
    let done = false,
      waiting = false,
      sentinel: WakeLockSentinel | undefined
    const mac = window.manifoldAwake
    async function acquire() {
      if (done || waiting || sentinel || Date.now() >= until || (!mac && document.hidden)) return
      waiting = true
      try {
        if (mac) {
          const accepted = await mac(until)
          if (!done) setHeld(accepted)
          return
        }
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
    if (!mac) document.addEventListener('visibilitychange', acquire)
    return () => {
      done = true
      document.removeEventListener('visibilitychange', acquire)
      void sentinel?.release().catch(() => {})
      if (mac) void mac(0).catch(() => {})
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

  function finish(broken = false) {
    generation.current++
    setPending(false)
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
      const ok = store(result)
      unsaved.current = ok ? null : result
      remember((prior) => combine(ok ? readNights(mind) : prior, result))
      setLog(result)
    }
    release.current?.()
    release.current = null
    writing.current = ''
  }

  useEffect(() => {
    void reload()
    function sync(e: StorageEvent) {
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
    if (next.moments !== prev.moments || now - checkpoint.current >= 15000) store(next)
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

  function begin(minutes: number, work: boolean) {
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
    writing.current = id
    report('')
    setPending(true)
    function fail(reason: string) {
      if (token !== generation.current) return
      finish()
      report(reason)
    }
    async function enter() {
      if (token !== generation.current) return
      const initial = beginDream(latest.current, now, until, work)
      if (!initial.hands.length || Date.now() >= until || Date.now() - now > DREAM_GAP_MS)
        return fail('I lost the signal. Wait for a hand to answer.')
      if (work) {
        requested.current = true
        const granted = await latest.current.conductor.startDream(minutes)
        if (token !== generation.current) return
        if (!granted || Date.now() >= until)
          return fail('I couldn’t gather my hands. Check the other watches and try again.')
      }
      latest.current.watchUntil(until)
      active.current = initial
      checkpoint.current = 0
      store(initial)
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
