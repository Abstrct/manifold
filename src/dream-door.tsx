import { useEffect, useState } from 'react'
import { Moon, Sunrise } from 'lucide-react'
import { useMind } from './model'
import { dreamRoots } from './dream-archive'
import type { DreamLog } from './dream-log'
import { ageOf, askForMorning, morningGains, returningNights, unread } from './dream-return'

// Use the existing destination in each room. An unread night never opens
// itself, changes the sound mix or competes with an active watch.
export default function DreamDoor({ place }: { place: 'mind' | 'other' | 'become' }) {
  const m = useMind()
  const roster = dreamRoots(m).join('/')
  const [latest, set] = useState<{ roster: string; night?: DreamLog }>()
  useEffect(() => {
    if (!roster) return
    let generation = 0
    async function inspect() {
      const ticket = ++generation
      const { nights, status } = await returningNights(m, navigator.locks)
      if (ticket !== generation) return
      const latest = nights.find((n) => ageOf(n) === 'recent')
      set({ roster, night: status.watching || status.unconfirmed || !unread(latest) ? undefined : latest })
    }
    function storage(e: StorageEvent) {
      if (e.key && !e.key.startsWith('echo.dream.')) return
      void inspect()
    }
    void inspect()
    window.addEventListener('storage', storage)
    window.addEventListener('focus', inspect)
    return () => {
      generation++
      window.removeEventListener('storage', storage)
      window.removeEventListener('focus', inspect)
    }
  }, [roster])
  const night =
    latest?.roster === roster && latest.night && ageOf(latest.night) === 'recent' ? latest.night : undefined
  if (place === 'mind' && !night) return null
  const title = night ? (night.interrupted ? 'Broken dream' : 'First light') : 'Dreaming'
  const label = night ? title + ' · ' + morningGains(night) : 'Dreaming'
  return (
    <button
      aria-label={label}
      title={label + ' [Z]'}
      className={place === 'mind' ? 'process-indicator row' : undefined}
      onClick={() => {
        if (night) askForMorning(m, night)
        m.open('dream')
      }}
    >
      {night ? (
        <Sunrise color="#ffd5a0" size={place === 'other' ? 19 : 17} />
      ) : (
        <Moon size={place === 'other' ? 19 : 17} />
      )}
      {place !== 'become' && title}
      {place === 'other' && <kbd>Z</kbd>}
    </button>
  )
}
