import { useEffect, useRef, useState } from 'react'
import { beginDream, endDream, observeDream, restoreDream, DREAM_GAP_MS, type DreamLog } from './dream-log'
import { sound } from './hearing'
import { useMind, read, type Mind } from './model'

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

function scope(m: Mind) {
  return m.identities[0]?.playerId || (m.preview ? 'public' : '')
}
function previous(id: string, m: Mind) {
  const log = restoreDream(read('dream.v1.' + id, null))
  if (!log || log.public !== (id === 'public') || (!log.public && !log.hands.some((h) => h.playerId === id)))
    return null
  if (!log.public && !log.hands.every((h) => m.identities.some((i) => i.playerId === h.playerId))) return null
  // A crash may leave an open record. End at the last checkpoint, never
  // count the intervening time, never restart a job, and never overwrite a
  // different tab's active record while viewing the checkpoint.
  return log.ended === undefined ? endDream(log, log.last, true) : log
}

export function useDreamWatch() {
  const m = useMind(),
    latest = useRef(m)
  latest.current = m
  const id = scope(m)
  const [saved, remember] = useState<DreamLog | null>(() => previous(id, m))
  const [log, setLog] = useState<DreamLog | null>(null)
  const [pending, setPending] = useState(false)
  const [error, report] = useState('')
  const [volatile, setVolatile] = useState(false)
  const active = useRef<DreamLog | null>(null)
  const release = useRef<(() => void) | null>(null)
  const generation = useRef(0)
  const requested = useRef(false)
  const writing = useRef('')
  const checkpoint = useRef(0)

  function store(value: DreamLog) {
    try {
      localStorage.setItem('echo.dream.v1.' + writing.current, JSON.stringify(value))
      checkpoint.current = value.last
      setVolatile(false)
    } catch {
      setVolatile(true)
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
        missed || now > before.until || scope(mind) !== writing.current ? before : observeDream(before, mind, now)
      const result = endDream(last, Math.min(now, before.until), broken || missed)
      sound.dream([])
      store(result)
      remember(result)
      setLog(result)
    }
    release.current?.()
    release.current = null
    writing.current = ''
  }

  useEffect(() => {
    function exit() {
      finish(true)
    }
    window.addEventListener('pagehide', exit)
    document.addEventListener('freeze', exit)
    return () => {
      window.removeEventListener('pagehide', exit)
      document.removeEventListener('freeze', exit)
      exit()
    }
  }, [id])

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
    const timer = window.setInterval(readField, 2000)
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
    if (!id || writing.current || active.current || !Number.isInteger(minutes) || minutes < 1 || minutes > 720)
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
        .request('manifold.dream.' + id, { ifAvailable: true }, (lock) =>
          lock ? enter() : fail('I’m already dreaming in another window.'),
        )
        .catch(failed)
  }
  return {
    log,
    running,
    pending,
    error,
    begin,
    finish,
    volatile,
    saved,
    review: () => setLog(saved),
    reset: () => setLog(null),
  }
}
