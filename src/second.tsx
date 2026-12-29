import { useLayoutEffect, useRef, useState } from 'react'
import { Waypoints, Fingerprint, Volume2, VolumeX, X, Orbit, Hand, ChevronLeft } from 'lucide-react'
import { contactRooms, furtherRooms, legacyRooms, useMind, type InnerRoom } from './model'
import type { Light } from './first-light'
import { Birth } from './birth'
import { Instinct, Doubt } from './instinct-view'
import { OreShell } from './ore-shell'
import { Shifts } from './shift-view'
import { Hunger } from './hunger'
import { Skin } from './skin-view'
import { War } from './war-view'
import { Rival, Hunt } from './rival-view'
import { Other } from './other'
import { Accounts } from './accounts-view'
import { Gesture } from './gesture-view'
import { Weather } from './weather-view'
import { Weave } from './weave-view'
import { Eclipse } from './eclipse-view'
import { Lineage } from './lineage-view'
import { LastOre } from './last-ore-view'
import { Chair } from './chair-view'
import { Crossing } from './crossing-view'
import './second.css'

type Props = {
  waking?: () => void
  room: InnerRoom
  light: Light
  quiet: boolean
  setQuiet: (v: boolean) => void
  muted: boolean
  message: string
}
const rooms: Record<InnerRoom, string> = {
  drift: 'Crossing',
  lineage: 'Lineage',
  'last-ore': 'Last ore',
  eclipse: 'Eclipse',
  chair: 'Chair',
  other: 'Other',
  accounts: 'Accounts',
  gesture: 'Signs',
  weather: 'Weather',
  weave: 'Weave',
  hunger: 'Hunger',
  skin: 'Skin',
  rival: 'Rival',
  hunt: 'Hunt',
  war: 'War',
  birth: 'First light',
  instinct: 'Instinct',
  ore: 'Inside ore',
  doubt: 'Doubt',
  shifts: 'Shifts',
}
export default function Second({ room, waking, light, quiet, setQuiet, muted, message }: Props) {
  const { open, hearing: h, identity } = useMind()
  const atlas = useRef<HTMLDialogElement>(null)
  const [map, setMap] = useState(false)
  useLayoutEffect(() => {
    if (map) atlas.current?.showModal()
  }, [map])
  const bands: readonly (readonly InnerRoom[])[] = [
    legacyRooms,
    contactRooms,
    furtherRooms,
    ['birth', 'instinct', 'ore', 'doubt', 'shifts'],
  ]
  const current = bands.find((band) => band.includes(room))!
  const ref = useRef<HTMLDivElement>(null)
  const urgent = h.mix.captions && h.caption && h.caption.priority >= 70 ? h.caption : null
  useLayoutEffect(() => {
    ref.current?.closest('dialog')?.scrollTo(0, 0)
    ref.current
      ?.querySelector<HTMLElement>('[aria-current]')
      ?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [room])
  return (
    <div className="y2" ref={ref}>
      <header className="y2-top">
        <button onClick={() => open('reach')} className="y2-back" title="Back to Reach [G]">
          <ChevronLeft size={15} />
          <Fingerprint size={22} />
          Reach
        </button>
        <div className="y2-nav" role="navigation" aria-label="Inner senses">
          {current.map((k) => (
            <button key={k} aria-current={room === k ? 'page' : undefined} onClick={() => open(k)}>
              {rooms[k]}
            </button>
          ))}
        </div>
        <div className="y2-tools">
          <button
            className="y2-rooms"
            title="All senses"
            aria-label="All senses"
            aria-haspopup="dialog"
            onClick={() => setMap(true)}
          >
            <Waypoints size={17} />
            <span>All senses</span>
          </button>
          <button title="Chorus [J]" aria-label="Chorus" onClick={() => open('chorus')}>
            <Hand size={17} />
          </button>
          <button
            aria-label="Reduce motion"
            aria-pressed={quiet}
            title={quiet ? 'Restore motion' : 'Reduce motion'}
            onClick={() => setQuiet(!quiet)}
          >
            <Orbit size={17} />
          </button>
          <button
            aria-label={h.active ? 'Mute' : 'Listen'}
            title="Sound [M]"
            onClick={() => (h.active ? h.patch({ active: false }) : h.enable())}
          >
            {h.active ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <button onClick={() => open(null)} aria-label="Leave inner senses" title="Leave [Esc]">
            <X size={20} />
          </button>
        </div>
      </header>
      {map && (
        <dialog
          onClose={() => setMap(false)}
          className="y2-atlas"
          aria-label="All senses"
          ref={atlas}
          onKeyDown={(e) => {
            if (!(e.shiftKey && e.key.toLowerCase() === 'x')) e.stopPropagation()
          }}
          onCancel={(e) => e.stopPropagation()}
          onClick={(e) => {
            if (e.target === atlas.current) atlas.current?.close()
          }}
        >
          <div>
            <div className="y2-atlas-label">
              All senses{' '}
              <button aria-label="Close map" onClick={() => atlas.current?.close()}>
                <X size={20} />
              </button>
            </div>
            <div className="y2-bands">
              {bands.map((band, i) => (
                <div key={i}>
                  <h2>{['What will remain?', 'Who else is here?', 'What do I want?', 'How do I grow?'][i]}</h2>
                  {band.map((k) => (
                    <button
                      key={k}
                      aria-current={room === k ? 'page' : undefined}
                      onClick={() => {
                        atlas.current?.close()
                        if (k !== room) open(k)
                      }}
                    >
                      {rooms[k]}
                      <span>{senses[k]}</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <button className="y2-mine" onClick={() => open('identity')}>
              <Fingerprint size={19} /> {identity ? 'My bodies' : 'Awaken my own mind'}
            </button>
          </div>
        </dialog>
      )}
      {room === 'drift' ? (
        <Crossing map={map} quiet={quiet} muted={muted} />
      ) : room === 'lineage' ? (
        <Lineage quiet={quiet} muted={muted} />
      ) : room === 'last-ore' ? (
        <LastOre quiet={quiet} />
      ) : room === 'eclipse' ? (
        <Eclipse quiet={quiet} />
      ) : room === 'chair' ? (
        <Chair quiet={quiet} />
      ) : room === 'other' ? (
        <Other waking={waking} quiet={quiet} muted={muted} />
      ) : room === 'accounts' ? (
        <Accounts />
      ) : room === 'gesture' ? (
        <Gesture />
      ) : room === 'weather' ? (
        <Weather />
      ) : room === 'weave' ? (
        <Weave />
      ) : room === 'hunger' ? (
        <Hunger muted={muted} quiet={quiet} />
      ) : room === 'skin' ? (
        <Skin />
      ) : room === 'war' ? (
        <War />
      ) : room === 'rival' ? (
        <Rival />
      ) : room === 'hunt' ? (
        <Hunt />
      ) : room === 'birth' ? (
        <Birth light={light} quiet={quiet} muted={muted} />
      ) : room === 'ore' ? (
        <OreShell />
      ) : room === 'instinct' ? (
        <Instinct />
      ) : room === 'doubt' ? (
        <Doubt />
      ) : (
        <Shifts />
      )}
      {(message || urgent) && (
        <div className="y2-note" role="status">
          {urgent ? urgent.name + ' · ' + urgent.detail : message}
        </div>
      )}
    </div>
  )
}

const senses: Record<InnerRoom, string> = {
  drift: 'Play a dream by ear',
  lineage: 'Pass down a doubt',
  'last-ore': 'Spare a world',
  eclipse: 'Find a shared silence',
  chair: 'Defend three memories',
  other: 'Hear a stranger',
  accounts: 'Compare two memories',
  gesture: 'Speak in movements',
  weather: 'Read the distance',
  weave: 'Trace what connects us',
  hunger: 'Reach beyond my skin',
  skin: 'Feel where I end',
  rival: 'Read a rival',
  hunt: 'Follow a trail',
  war: 'Coordinate my fleets',
  birth: 'Hear a new hand',
  instinct: 'Teach a reflex',
  ore: 'Follow a single ore',
  doubt: 'Question an instinct',
  shifts: 'Set a watch',
}
