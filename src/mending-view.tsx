import { useRef, useState } from 'react'
import type { Being } from './being'
import { occupied, ready } from './accord-sensor'
import { dutyFor, readPledges, reserveFor } from './collective'
import { outstanding } from './conductor'
import { mend, guard } from './mending'
export function Guard({ b, id }: { b: Being; id: string }) {
  const { m, choice } = b
  const [wait, hold] = useState(0)
  const lock = useRef(false)
  function plan() {
    const now = Date.now(),
      p = ready(m, id, now)
    const owner = m.identities.find((i) => i.playerId === id)
    if (!b.linked || !p || !owner) return { state: 'I need a fresh reading.' }
    const ship = guard(p)
    const frame = ship && m.assembly.frames.find((f) => f.owner.id === id && f.id === ship.id)
    if (frame)
      return { state: 'Forming · ' + Math.max(0, frame.ready - m.state.height) + ' cycles to the next opening.' }
    const pledges = readPledges()
    if (occupied(m, id) || dutyFor(pledges, id) || outstanding(m, { id, address: owner.address }))
      return { state: 'This hand is occupied.' }
    if (wait && (!p.observedAt || p.observedAt <= wait)) return { state: 'Listening for a change.' }
    return mend(p, choice.plan.reserve, reserveFor(pledges, id), now)
  }
  const next = plan()
  function restore() {
    if (lock.current || document.hidden || !('order' in next) || !next.order) return
    const step = plan()
    if (
      !('order' in step) ||
      !step.order ||
      !step.title ||
      JSON.stringify(step.order) !== JSON.stringify(next.order)
    )
      return
    lock.current = true
    const start = Date.now()
    hold(start)
    m.issue(step.order, step.title, id, (result) => {
      lock.current = false
      if (result === 'busy' || result === 'rejected') hold(0)
      else hold(Date.now())
      m.refresh(id)
    })
  }
  return (
    <div className="be-actions">
      <span className="be-small" role="status">
        {next.state}
      </span>
      {'order' in next && next.order && (
        <button className="be-button" onClick={restore}>
          {next.title}
        </button>
      )}
    </div>
  )
}
