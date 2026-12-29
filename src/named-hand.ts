import { useEffect, useRef, useState } from 'react'
import type { Being } from './being'
import { sound } from './hearing'
import { listGuests } from './orders'
import { callLength, ripples } from './name-call'

// Carry a single expectation through the change of scene. Reloading a life
// must never make it sound like a new one. Only the live reading can answer.
let waiting: { id: string; at: number } | undefined
export function awaitFirstVoice(id: string) {
  waiting = { id, at: Date.now() }
}

export function useNameCall(b: Being, focus?: number, paused = false) {
  const { m, linked, hands } = b
  const h = m.hearing
  const [voice, nameVoice] = useState('')
  const release = useRef<() => void>(undefined)
  const end = useRef(0)
  const [known, know] = useState<{ key: string; names: Map<string, string> }>()
  const key = linked ? m.identities.map((i) => i.playerId).join('/') : ''
  useEffect(() => {
    if (!key) return
    const mine = new Set(key.split('/'))
    let left = false
    void listGuests()
      .then((all) => {
        if (!left)
          know({ key, names: new Map(all.filter((g) => mine.has(g.playerId)).map((g) => [g.playerId, g.name])) })
      })
      .catch(() => {})
    return () => {
      left = true
    }
  }, [key])
  const hand =
    hands.find((x) => x.slot === focus) ?? (focus === undefined && hands.length === 1 ? hands[0] : undefined)
  const p = hand?.body
  const label =
    p && p.id === hand?.id
      ? (known?.key === key && known.names.get(p.id)) || (p.name !== p.id && p.name) || hand.name
      : ''
  const muted =
    document.hidden ||
    h.scanning ||
    (h.caption?.priority ?? 0) >= 70 ||
    m.conductor.shift.active ||
    h.relayGate.speaking ||
    h.mix.still ||
    paused
  function quiet() {
    clearTimeout(end.current)
    release.current?.()
    release.current = undefined
    nameVoice('')
  }
  function hear() {
    if (!hand || !label || muted) return false
    quiet()
    if (!h.active || !h.mix.level) h.enable()
    release.current = sound.call(label, hand.slot)
    if (!release.current) return false
    nameVoice(label)
    end.current = window.setTimeout(() => nameVoice(''), callLength(ripples(label)) * 1000)
    return true
  }
  useEffect(() => {
    if (muted || !h.active || !h.mix.level) quiet()
  }, [muted, h.active, h.mix.level])
  useEffect(() => {
    const hide = () => {
      if (document.hidden) quiet()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      clearTimeout(end.current)
      release.current?.()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  const answered =
    !!waiting &&
    !!p?.observedAt &&
    p.id === waiting.id &&
    p.observedAt >= waiting.at &&
    m.state.bodyStatus[p.id] === 'live'
  useEffect(() => {
    const expected = waiting
    if (!expected || !linked) return
    const elapsed = Date.now() - expected.at
    if (
      elapsed < 0 ||
      elapsed > 30000 ||
      key !== expected.id ||
      !h.active ||
      !h.mix.level ||
      muted ||
      focus !== undefined
    ) {
      waiting = undefined
      return
    }
    if (!label || !answered) return
    const timer = window.setTimeout(() => {
      if (!document.hidden && waiting === expected && Date.now() - expected.at < 30000) {
        waiting = undefined
        hear()
      }
    }, 1580)
    return () => clearTimeout(timer)
  }, [label, linked, key, answered, h.active, h.mix.level, muted, focus])
  return { hear, label, voice, muted }
}
