import { useState, useEffect, useRef } from 'react'
import { read, write, type Mind } from './model'
import { joinGuest, listGuests, orderError } from './orders'
import { CHAIN } from './orders/protocol'
import { liveHands } from './reach-model'
import { slotFor } from './perception'
import { sound } from './hearing'
import { contacts, firstReading, imprint, validSeed, type Seed, type Imprint } from './birth-model'
import archive from './first-light.json'

export const firstLight = imprint(archive as Imprint | null)
const pending = 'first.pending'
const stored = 'first.answer'
export function useFirstLight(m: Mind, inRoom: boolean) {
  const [seed, stage] = useState<Seed | null>(() => {
    const s = read<Seed | null>(pending, null)
    return validSeed(s) ? s : null
  })
  const [memory, record] = useState(() => imprint(read<Imprint | null>(stored, null)))
  const [joining, setBusy] = useState(false)
  const [error, problem] = useState('')
  const [heard, born] = useState(0)
  const engaged = useRef(false)
  const last = useRef(m)
  last.current = m
  const ids = m.identities.map((o) => o.playerId)
  if (ids.length === 32 && ids.some((id, i) => slotFor(m, id) !== i))
    ids.sort((a, b) => slotFor(m, a) - slotFor(m, b))
  const eligible =
    m.own &&
    !m.preview &&
    ids.length === 32 &&
    new Set(ids).size === 32 &&
    m.state.chainId === CHAIN &&
    ids.every((id, i) => slotFor(m, id) === i && m.state.bodyStatus[id] === 'live')
  const here = memory && ids.includes(memory.id) ? memory : null
  const answer = here ?? (seed || (ids.length === 32 && !m.preview) ? null : firstLight)
  function remember(next: Seed | null) {
    stage(next)
    write(pending, next)
  }
  async function awaken(name: string, guild: string, onBirth?: (id: string) => void) {
    if (!eligible || engaged.current || seed?.candidate || !navigator.locks) return
    const now = Date.now()
    const hands = liveHands(m, 'Extract', now)
    if (hands.some((h) => h.state === 'lost')) {
      problem('I need all my hands in contact.')
      return
    }
    const s = seed ?? { name: name.trim().normalize('NFC'), guild, started: now, ids, hands: contacts(hands) }
    if (!validSeed(s) || s.ids.some((id, i) => id !== ids[i])) {
      problem('Choose a name with 3 to 20 letters, digits, underscores or hyphens.')
      return
    }
    engaged.current = true
    setBusy(true)
    problem('')
    try {
      await navigator.locks.request('echo.first.light', { ifAvailable: true }, async (lock) => {
        if (!lock) throw Error('Another order is in progress.')
        const guests = await listGuests()
        const match = guests.find((g) => g.name === s.name && g.guildId === s.guild)
        if (
          guests.some((g) => g.playerId && !ids.includes(g.playerId)) ||
          guests.some((g) => !g.playerId && g !== match) ||
          match?.playerId
        ) {
          problem('A hand already holds this place. Reconnect my bodies first.')
          return
        }
        const present = () => {
          const current = last.current
          return (
            current.own &&
            !current.preview &&
            current.state.chainId === CHAIN &&
            current.identities.length === 32 &&
            current.identities.every((o) => ids.includes(o.playerId)) &&
            read<string>('active', '') === 'linked'
          )
        }
        if (!present() || ids.some((id) => last.current.state.bodyStatus[id] !== 'live'))
          throw Error('Connection closed.')
        const retained = read<Seed | null>(pending, null)
        const matches = (v: Seed | null) => JSON.stringify(v) === JSON.stringify(s)
        if (validSeed(retained) && !matches(retained)) throw Error('Another order is in progress.')
        remember(s)
        try {
          if (!matches(read<Seed | null>(pending, null))) throw Error('Storage unavailable')
          const who = await joinGuest(s.name, s.guild, true, ids)
          if (s.ids.includes(who.playerId) || who.guildId !== s.guild) throw Error('Identity mismatch')
          remember({ ...s, candidate: who.playerId })
          // Private recollection must never turn a successful birth into a failed enrollment.
          try {
            onBirth?.(who.playerId)
          } catch {
            /* local memory only */
          }
          if (present()) last.current.engage(who, 'birth')
        } catch (e) {
          // Only the lock owner can discard its own definitively rejected
          // request. An ambiguous send keeps its original name and guest.
          const all = await listGuests().catch(() => null)
          if (all && !all.some((g) => g.name === s.name && g.guildId === s.guild)) {
            stage(null)
            if (matches(read<Seed | null>(pending, null))) write(pending, null)
          }
          throw e
        }
      })
    } catch (e) {
      problem(orderError(e))
    } finally {
      engaged.current = false
      setBusy(false)
    }
  }
  // Recovery is observational. When the app closed between enrollment and
  // recording, an exact match in the completed inventory can recover the seat.
  useEffect(() => {
    if (!seed || seed.candidate || ids.length !== 33 || m.preview) return
    let dead = false
    void listGuests()
      .then((all) => {
        const match = all.find(
          (g) =>
            g.name === seed.name &&
            g.guildId === seed.guild &&
            slotFor(m, g.playerId) === 32 &&
            ids.includes(g.playerId),
        )
        if (!dead && match && !seed.ids.includes(match.playerId)) remember({ ...seed, candidate: match.playerId })
      })
      .catch(() => {})
    return () => {
      dead = true
    }
  }, [seed, ids.join('/')])
  const answered = useRef('')
  useEffect(() => {
    const id = seed?.candidate
    if (!id || m.preview || !m.own || m.state.chainId !== CHAIN || answered.current === id) return
    const hit = firstReading(
      seed,
      m.identities,
      m.state.bodies[id],
      m.state.bodyStatus[id] === 'live',
      Date.now(),
      slotFor(m, id),
    )
    if (!hit) return
    answered.current = id
    write(stored, hit)
    record(hit)
    remember(null)
    born(hit.first)
    m.save({
      id: 'born.' + id,
      playerId: id,
      label: 'My 33rd hand answered',
      height: hit.cycle,
      time: new Date(hit.first).toISOString(),
      detail: hit.name + ' · ' + hit.load + ' W at first contact',
      planetId: '',
      structId: '',
    })
    if (!inRoom) {
      sound.reachEvent('arrival', 32)
      m.notify(hit.name + ' answered. I have 33 hands.')
    }
  }, [seed, m.state, m.identities])
  return { eligible, answer, seed, joining, error, heard, awaken }
}
export type Light = ReturnType<typeof useFirstLight>
