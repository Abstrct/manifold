import { useEffect, useRef, useState } from 'react'
import { Ear, Square } from 'lucide-react'
import { readVisitorSpace, type Planet } from './network'
import { useMind, Row } from './model'
import { sound } from './hearing'

// Waiting only reads a public orbit. Any departure requires a fresh surface
// reading and a separate action on that surface.
export function ListenForRoom({ world, scan }: { world: Planet; scan: () => void }) {
  const { hearing, notify } = useMind()
  const [until, start] = useState(0)
  const [now, clock] = useState(0)
  const [status, say] = useState('')
  const refs = useRef({ scan, hearing, notify })
  refs.current = { scan, hearing, notify }
  useEffect(() => {
    if (!until) return
    let active = true,
      timer = 0,
      pulse = 0
    const stop = (reason: string) => {
      if (!active) return
      active = false
      window.clearTimeout(timer)
      window.clearInterval(pulse)
      start(0)
      say(reason)
    }
    const rest = () => stop('I left the orbit alone.')
    const hidden = () => {
      if (document.hidden) rest()
    }
    const current = () => {
      if (document.hidden) rest()
      if (Date.now() >= until || Date.now() < until - 120000) stop('My two minutes are over.')
      return active
    }
    const check = async () => {
      if (!current()) return
      const result = await readVisitorSpace(world.id, world.owner).catch(() => undefined)
      if (!current()) return
      if (!result) return stop('I lost the orbit. Scan again.')
      if (result.count < result.capacity) {
        const { hearing: h, notify, scan } = refs.current
        stop('')
        if (h.active && !h.scanning && !h.relayGate.speaking && (h.caption?.priority ?? 0) < 70)
          sound.play('recovery', 1, false, 0.67)
        notify('A place opened. I am sensing the world again.')
        scan()
        return
      }
      if (result.capacity !== world.orbit?.capacity || result.front !== world.orbit?.front) {
        const { notify, scan } = refs.current
        stop('')
        notify('The orbit changed. I am sensing it again.')
        scan()
        return
      }
      timer = window.setTimeout(check, 10000)
    }
    const tick = () => {
      if (current()) clock(Date.now())
    }
    pulse = window.setInterval(tick, 1000)
    window.addEventListener('manifold-rest', rest)
    document.addEventListener('visibilitychange', hidden)
    void check()
    return () => {
      active = false
      window.clearTimeout(timer)
      window.clearInterval(pulse)
      window.removeEventListener('manifold-rest', rest)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [until, world])
  return (
    <>
      <Row
        title={until ? 'Stop listening' : 'Listen for room · 2 min'}
        icon={until ? Square : Ear}
        detail={
          until
            ? Math.ceil((until - now) / 1000) + ' s left · No fleet will move.'
            : 'Listen for a place in orbit. No fleet will move.'
        }
        action={() => {
          say('')
          if (until) start(0)
          else if (!document.hidden) {
            const t = Date.now()
            clock(t)
            start(t + 120000)
          }
        }}
      />
      <div role="status">{status}</div>
    </>
  )
}
