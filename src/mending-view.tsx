import { useRef, useState } from 'react'
import type { Being } from './being'
import { occupied, ready } from './accord-sensor'
import { dutyFor, readPledges, reserveFor } from './collective'
import { outstanding } from './conductor'
import { mend, guard } from './mending'
import { directive, guardCost, useDesigns } from './formation'
export function Guard({ b, id }: { b: Being; id: string }) {
  const { m, choice } = b
  const [wait, hold] = useState(0)
  const lock = useRef(false)
  const { types, retry } = useDesigns(!!id && b.linked)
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
    const minimum = Math.max(choice.plan.reserve, 25)
    const step = mend(p, minimum, reserveFor(pledges, id), now, guardCost(types, ship))
    if (!step.order || !step.title) return { state: step.state }
    const action = directive(m, id, step.order, types, pledges, { minimum, preserve: true })
    if (action.disabled) return { state: action.detail }
    return { ...step, action, state: step.state + ' ' + action.detail }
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
    step.action.issue(step.title, (result) => {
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
      {types === null && (
        <button className="be-link" onClick={retry}>
          Listen again
        </button>
      )}
    </div>
  )
}
