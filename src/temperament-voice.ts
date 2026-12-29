import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { sound, cancelAuditions, localVoice } from './hearing'
import { callLength, ripples } from './name-call'
import { listGuests } from './orders'
import type { Being } from './being'
import type { MemoryCue } from './temperament-memory'

type Kind = 'past' | 'path' | 'point' | 'single'
type Run = { kind: Kind; notes: MemoryCue[]; index: number }
export type MemoryVoice = ReturnType<typeof useMemoryVoice>

// Use Touch's name for a linked hand even when the world has a different
// name. Never use a local name for a public, missing or previous hand.
export function useMemoryNames(b: Being) {
  const key = b.linked && !b.m.preview ? b.m.identities.map((i) => i.playerId).join('/') : ''
  const [known, set] = useState<{ key: string; names: Map<string, string> }>()
  useEffect(() => {
    if (!key) return
    let left = false
    const mine = new Set(key.split('/'))
    void listGuests()
      .then((guests) => {
        if (left) return
        const names = new Map<string, string>()
        for (const g of guests)
          if (mine.has(g.playerId) && typeof g.name === 'string') names.set(g.playerId, g.name)
        set({ key, names })
      })
      .catch(() => {})
    return () => {
      left = true
    }
  }, [key])
  if (!key) return b
  const hands = b.hands.map((h) => {
    if (!h.body || h.body.id !== h.id) return h
    const name = (known?.key === key && known.names.get(h.id)) || (h.body.name !== h.id && h.body.name) || h.name
    return name !== h.name ? { ...h, name } : h
  })
  return { ...b, hands }
}

function held(b: Being) {
  const h = b.m.hearing
  return !!(
    h.scanning ||
    h.mix.still ||
    h.relayGate.speaking ||
    h.relayGate.blocked > Date.now() ||
    (h.caption?.priority ?? 0) >= 70 ||
    b.m.conductor.shift.active ||
    sound.isolated
  )
}

// Only explicit listening controls can turn sound on. An ordinary selection
// may demonstrate one sound, never unmute or displace a live signal.
export function useMemoryVoice(b: Being) {
  const h = b.m.hearing
  const enabled = h.active && h.mix.level > 0
  const [local, available] = useState(() => !!localVoice())
  const [words, request] = useState<boolean>()
  const narrates = local && (words ?? h.mix.voice)
  useEffect(() => {
    const changed = () => available(!!localVoice())
    window.speechSynthesis?.addEventListener?.('voiceschanged', changed)
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', changed)
  }, [])
  const latest = useRef(b)
  latest.current = b
  const roster = b.hands.map((a) => a.id + '@' + a.slot).join('/') + '/' + b.linked
  const [run, show] = useState<Run>()
  const halt = useRef<() => void>(undefined)
  const blocked = held(b) || (!!h.relayGate.cut && !halt.current)
  function stop() {
    halt.current?.()
    show(undefined)
  }
  function toggle() {
    stop()
    request(!narrates)
  }
  function play(kind: Kind, notes: MemoryCue[], unlock = false) {
    stop()
    if (!notes.length || document.hidden || blocked || (!enabled && !unlock)) return
    const gate = h.relayGate
    if (gate.cut) return
    if (!enabled) h.enable()
    let timer = 0,
      index = 0
    let release: (() => void) | undefined
    let quiet: (() => void) | undefined
    let audible = false
    function cancel() {
      if (halt.current !== cancel) return
      halt.current = undefined
      if (gate.cut === stop) gate.cut = undefined
      window.clearTimeout(timer)
      release?.()
      quiet?.()
      if (audible) cancelAuditions()
    }
    function waiting() {
      const current = latest.current
      return (
        !current.m.hearing.active ||
        !current.m.hearing.mix.level ||
        current.m.hearing.relayGate !== gate ||
        gate.cut !== stop ||
        document.hidden ||
        held(current)
      )
    }
    function next() {
      if (halt.current !== cancel) return
      if (waiting() || index >= notes.length) return stop()
      const mix = latest.current.m.hearing.mix
      const wait = gate.defer - Date.now()
      if (wait > 0) {
        timer = window.setTimeout(next, Math.min(wait, 1600))
        return
      }
      release?.()
      release = undefined
      quiet?.()
      quiet = undefined
      const note = notes[index]
      show({ kind, notes, index: index++ })
      let ms = 1150
      if (note.call) {
        release = sound.call(note.call, note.slot)
        ms = Math.ceil(callLength(ripples(note.call)) * 1000) + 180
      } else if (note.effect && note.slot !== undefined) {
        audible = true
        sound.play(note.effect, note.slot, true, 0.58)
        ms = Math.max(1460, Math.ceil(1210 / (mix.pitch || 1)))
      }
      // Leave the opening of each sound clear. The optional local words
      // may fall away if a foreground reading needs that space.
      if (!narrates || !note.spoken) timer = window.setTimeout(next, ms)
      else {
        const lead = note.call
          ? ms - 300
          : note.effect
            ? Math.min(ms - 140, Math.ceil(830 / (mix.pitch || 1)))
            : 0
        timer = window.setTimeout(() => {
          if (halt.current !== cancel) return
          if (waiting()) return stop()
          if (!(gate.defer > Date.now())) quiet = sound.readThought(note.spoken)
          const speech = quiet ? Math.max(1720, 800 + Math.ceil(note.spoken.length * 72)) : 0
          // Local voices vary in speed. Give a long phrase time to finish
          // within the same upper bound as Hearing's speech timeout.
          const until = Date.now() + Math.max(5300, note.spoken.length * 110)
          function finish() {
            if (halt.current !== cancel) return
            if (quiet && window.speechSynthesis?.speaking && Date.now() < until && !waiting())
              timer = window.setTimeout(finish, 120)
            else next()
          }
          timer = window.setTimeout(finish, Math.max(ms - lead, speech))
        }, lead)
      }
    }
    gate.cut = stop
    halt.current = cancel
    show({ kind, notes, index: 0 })
    timer = window.setTimeout(next, 125)
  }
  useLayoutEffect(() => {
    if (!enabled || blocked) stop()
  }, [enabled, blocked])
  useLayoutEffect(() => {
    function hidden() {
      if (document.hidden) stop()
    }
    stop()
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', stop)
    window.addEventListener('manifold-rest', stop)
    return () => {
      halt.current?.()
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', stop)
      window.removeEventListener('manifold-rest', stop)
    }
  }, [roster, h.relayGate, h.mix.voice])
  return { run, signal: run?.notes[run.index], enabled, blocked, play, stop, local, narrates, toggle }
}
