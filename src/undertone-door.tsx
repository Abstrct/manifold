import { ArrowUpRight, AudioLines } from 'lucide-react'
import { useMind } from './model'
import './undertone.css'

// No session, request, sound or storage on the way in.
export function UndertoneDoor() {
  const m = useMind()
  const now = Date.now()
  const heard = m.preview
    ? 0
    : m.identities.filter(({ playerId: id }) => {
        const p = m.state.bodies[id]
        const at = p?.observedAt
        return m.state.bodyStatus[id] === 'live' && p?.id === id && at && at <= now + 5000 && now - at < 105_000
      }).length
  return (
    <button className="un-door" type="button" onClick={() => m.open('undertone')}>
      <AudioLines size={19} />
      <span>
        Undertone
        <small>
          {heard ? heard + (heard === 1 ? ' hand' : ' hands') + ' in reach · ' : ''}Hear a guild at work
        </small>
      </span>
      <ArrowUpRight size={16} />
    </button>
  )
}
