import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react'
import { ArrowLeft, Radio } from 'lucide-react'
import type { BecomingRoom } from './model'
import type { Being } from './being'
import type { InsideScene } from './inside'
import { anchor, invitation, listenHome, steps, type Crossing } from './first-guild-model'
import './first-guild.css'

const Bridge = createContext<{
  carrying: boolean
  trip?: Crossing
  take: (trip: Crossing) => void
} | null>(null)

// Kept in Becoming for one navigation. Direct visits and reloads never
// acquire the previous source. No saved preference or new observation.
export function FirstGuildBridge({
  room,
  carrying,
  children,
}: {
  room: BecomingRoom
  carrying: boolean
  children: ReactNode
}) {
  const [trip, take] = useState<Crossing>()
  useLayoutEffect(() => {
    if (room !== 'undertone') take(undefined)
  }, [room])
  return <Bridge.Provider value={{ carrying, trip, take }}>{children}</Bridge.Provider>
}

export function FirstGuild({ being, scene }: { being: Being; scene: InsideScene }) {
  const bridge = useContext(Bridge)
  if (!bridge) return null
  const trip = invitation(being, Date.now())
  if (!trip) return null
  const place = anchor(scene, bridge.carrying)
  if (!place) return null
  const mine = trip.kind === 'mine'
  const work = trip.voice.name + (mine ? ' · mining' : ' · refining')
  const depart = () => {
    const fresh = invitation(being, Date.now())
    if (
      document.hidden ||
      !fresh ||
      fresh.voice.id !== trip.voice.id ||
      fresh.voice.guild !== trip.voice.guild ||
      fresh.kind !== trip.kind ||
      fresh.before.world !== trip.before.world ||
      fresh.before[trip.kind].unit !== trip.before[trip.kind].unit ||
      fresh.before.day !== trip.before.day
    )
      return
    bridge.take(fresh)
    being.m.open('undertone')
  }
  return (
    <button
      className="fg-away"
      data-small={place.width < 142}
      type="button"
      key={trip.voice.id + trip.kind}
      style={{
        ...place,
        top:
          'max(' +
          place.top +
          'px, calc(env(safe-area-inset-top) + ' +
          (bridge.carrying && place.top > 100 ? 92 : 48) +
          'px))',
      }}
      aria-label={'Visit my guild through ' + work + '. Open Undertone without starting a watch.'}
      onClick={depart}
    >
      {place.width === 142 && <Radio size={19} aria-hidden="true" />}
      <span>
        {place.width < 90 ? 'My guild' : 'Visit my guild'}
        <small>{place.width === 142 ? work : trip.voice.name}</small>
      </span>
    </button>
  )
}

export function useFirstGuild(being: Being) {
  const bridge = useContext(Bridge)
  const [trip, set] = useState(bridge?.trip)
  const home = trip && listenHome(trip, being, Date.now())
  useLayoutEffect(() => {
    if (home !== trip) set(home)
  }, [home, trip])
  return home
}

function report({ state, credit, kind, before }: Crossing) {
  if (credit) {
    const stamp = new Date(credit.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    const gain = credit.gain
      ? kind === 'mine'
        ? ' · 1 ore into storage'
        : ' · 1 g of Alpha gained'
      : before[kind].step + 1 === steps[kind]
        ? ' · yield unverified'
        : ''
    return 'Credit seen at ' + stamp + gain
  }
  if (state === 'ended') return 'The trail ends here. No credit confirmed.'
  if (state === 'faint') return 'I’ve lost the reading. No credit confirmed.'
  if (state === 'waiting') return 'Waiting for a reading. No credit confirmed.'
  return 'Working at home. A new credit will show here.'
}

export function FirstGuildHome({
  home,
  back,
  children,
}: {
  home: Crossing
  back: () => void
  children?: ReactNode
}) {
  const { kind, before, voice, state } = home
  const step = before[kind].step + 1
  return (
    <aside className="fg-home" aria-label="Work at home" data-state={state}>
      <div role="status" aria-atomic="true">
        <div className="fg-line">
          <span className="fg-count" aria-hidden="true">
            {Array.from({ length: steps[kind] }, (_, i) => (
              <i
                key={i}
                data-filled={i + 1 < step || (i + 1 === step && !!home.credit)}
                data-now={i + 1 === step}
              />
            ))}
          </span>
          <span>
            {voice.name} · {kind === 'mine' ? 'Cut' : 'Heat'} {step} of {steps[kind]}
          </span>
        </div>
        <small>{report(home)}</small>
      </div>
      <button type="button" onClick={back} className="be-link">
        <ArrowLeft size={15} aria-hidden="true" /> Inhabit
      </button>
      {children}
    </aside>
  )
}
