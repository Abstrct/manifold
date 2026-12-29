import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Orbit, Square } from 'lucide-react'
import type { Following, useAfterTurn } from './after-turn'
import './after-turn.css'

export const title: Record<Following['phase'], string> = {
  waiting: 'After this turn',
  reading: 'Checking credit',
  starting: 'Gathering',
  working: 'Tending',
}

function TimeLeft({ until }: { until: number }) {
  const [now, update] = useState(Date.now)
  useEffect(() => {
    const clock = window.setInterval(() => update(Date.now()), 1000)
    return () => window.clearInterval(clock)
  }, [until])
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))
  return (
    <time role="timer">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </time>
  )
}

export function AfterTurnStatus({ watch }: { watch: ReturnType<typeof useAfterTurn> }) {
  const [high, move] = useState(false)
  const w = watch.active
  if (!w) return null
  return (
    <div className="after-turn" data-high={high} role="group" aria-label="Gentle watch">
      <button type="button" aria-label={'Move watch to ' + (high ? 'bottom' : 'top')} onClick={() => move(!high)}>
        {high ? <ArrowDown size={14} /> : <ArrowUp size={14} />}
      </button>
      <Orbit aria-hidden size={15} />
      <span role="status">{title[w.phase]}</span>
      <TimeLeft until={w.until} />
      <button type="button" onClick={watch.stop} aria-label="Withdraw gentle watch">
        <Square size={11} />
        {w.phase === 'working' ? 'End' : 'Withdraw'}
      </button>
    </div>
  )
}
