import { useEffect, useRef, useState } from 'react'
import { Orbit, Square, ChevronRight } from 'lucide-react'
import type { Being } from './being'
import type { Nursery } from './invitation'
import type { BecomingRoom } from './model'
import { sound } from './hearing'

// The invitation itself belongs to this Becoming session. Only a fresh
// sighting in its original guild can answer from the new hand's position.
export function useCarriedBirth(being: Being, nursery: Nursery, room: BecomingRoom) {
  const { rule, answer, carry, withdraw, note } = nursery
  const { m, hands, now } = being
  const { hearing: h } = m
  const [visited, visit] = useState('')
  const sounded = useRef('')
  const hand = hands.find((v) => v.id === answer?.child)
  const awake = !!(
    answer &&
    hand?.body &&
    hand.body.guildId === nursery.origin &&
    hand.body.id === answer.child &&
    hand.body.observedAt &&
    hand.body.observedAt >= answer.at &&
    m.state.bodyStatus[hand.id] === 'live'
  )
  const away = room !== 'inheritance'
  const fresh = answer && answer.child !== visited
  useEffect(() => {
    if (!answer) {
      visit('')
      sounded.current = ''
      return
    }
    if (!away) {
      visit(answer.child)
      return
    }
    if (!fresh || !carry || !awake || !hand || sounded.current === answer.child) return
    if (h.scanning || h.relayGate.speaking || (h.caption?.priority ?? 0) >= 70) return
    sounded.current = answer.child
    if (
      !h.active ||
      h.mix.still ||
      m.conductor.shift.active ||
      document.hidden ||
      sound.isolated ||
      Date.now() - answer.at > 45000
    )
      return
    h.relayGate.interrupt()
    sound.reachEvent('arrival', hand.slot)
  }, [answer, awake, away, fresh, carry, h.active, h.scanning, h.caption, hand])
  const previous = useRef(rule)
  useEffect(() => {
    if (previous.current && !rule && !answer && away && carry && note) m.notify(note)
    previous.current = rule
  }, [rule, answer, away, carry, note])
  if (!carry || !away || (!rule && !fresh)) return null
  const wait = rule ? Math.max(0, Math.ceil((rule.until - Math.max(rule.at, now)) / 60000)) : 0
  return (
    <aside className="in-thread" aria-label="One birth" data-sight={room === 'inhabit'}>
      <button type="button" onClick={() => m.open('inheritance')}>
        <Orbit size={16} />
        <span>{rule?.name ?? answer?.name}</span>
        <b aria-live="polite">{rule ? '≤ ' + wait + ' min' : awake ? 'Answered' : 'Reaching'}</b>
        <ChevronRight size={14} />
      </button>
      {rule && (
        <button type="button" aria-label="Withdraw invitation" onClick={withdraw}>
          <Square size={12} />
          Withdraw
        </button>
      )}
    </aside>
  )
}
