import DreamDoor from './dream-door'
import Inhabit from './inhabit'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Volume2,
  VolumeX,
  X,
  ScanLine,
  SlidersHorizontal,
  Fingerprint,
  Square,
  HeartPulse,
  RotateCcw,
  ChevronRight,
  AudioLines,
  Orbit,
} from 'lucide-react'
import { becomingRooms, num, type BecomingRoom } from './model'
import { sound } from './hearing'
import { liveHands } from './reach-model'
import { useBeing, type Being } from './being'
import { chooseDrive, initialWill, intent, motives, promise, purposes, tones, type Motive } from './will'
import { DesireOrgan } from './desire-organ'
import Accord from './accord'
import Undertone from './undertone'
import Vast from './vast'
import Inheritance from './inheritance'
import { useInvitation } from './invitation'
import { useCarriedBirth } from './carried-birth'
import { CarriedEar, useCalmEar } from './carried-ear'
import { FirstGuildBridge } from './first-guild'
import Predation from './predation'
import Temperament from './temperament'
import Autonomy from './autonomy'
import Metabolism from './metabolism'
import PurposeRoom, { PurposeReturn } from './purpose'
import Continuity from './continuity.tsx'
import './becoming.css'

const rooms: Record<BecomingRoom, string> = {
  inhabit: 'Inhabit',
  become: 'Desire',
  metabolism: 'Metabolism',
  autonomy: 'Instinct',
  inheritance: 'Grow',
  temperament: 'Memory',
  predation: 'Hunt',
  accord: 'Accord',
  undertone: 'Undertone',
  vast: 'Scale',
  continuity: 'Continuity',
  purpose: 'Purpose',
}

type Props = { room: BecomingRoom; quiet: boolean; message: string; toggleSound: () => void }

export default function Becoming({ room, quiet, message, toggleSound }: Props) {
  const being = useBeing()
  const nursery = useInvitation(being, room)
  const thread = useCarriedBirth(being, nursery, room)
  const { m, choice } = being
  const { hearing, open } = m
  const view = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const back = () => open(room === 'become' ? null : 'become')
  useEffect(() => {
    if (view.current) view.current.scrollTop = 0
    const nav = menu.current
    const current = nav?.querySelector('button[aria-current]')
    const reveal = () => current?.scrollIntoView({ inline: 'center', block: 'nearest' })
    reveal()
    const resize = new ResizeObserver(reveal)
    if (nav) resize.observe(nav)
    if (current) resize.observe(current)
    view.current?.focus({ preventScroll: true })
    return () => resize.disconnect()
  }, [room])
  useEffect(() => {
    return () => {
      sound.releaseReach(true)
    }
  }, [])
  const field =
    room === 'inhabit' ? (
      <>
        <Inhabit being={being} nursery={nursery} quiet={quiet} message={message} toggleSound={toggleSound} />
        {thread}
      </>
    ) : (
      <div
        className={'becoming' + (quiet ? ' be-still' : '')}
        style={{ '--drive': tones[choice.drive] } as CSSProperties}
      >
        <div className="be-top">
          <button
            type="button"
            className="be-brand"
            onClick={back}
            title="Back [Esc]"
            aria-label={room === 'become' ? 'Return to my mind' : 'Back to Desire'}
          >
            {room === 'become' ? <img src="./mark.svg" width={31} height={31} alt="" /> : <ArrowLeft size={19} />}
            <span>MANIFOLD</span>
          </button>
          <div
            className="be-menu"
            role="navigation"
            aria-label="Becoming"
            ref={menu}
            onKeyDown={(e) => {
              const items = Array.from(e.currentTarget.querySelectorAll('button'))
              const index = items.indexOf(document.activeElement as HTMLButtonElement)
              if (index < 0 || e.altKey || e.metaKey || e.ctrlKey) return
              const move = (
                { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: items.length - 1 } as Record<
                  string,
                  number
                >
              )[e.key]
              if (typeof move !== 'number') return
              e.preventDefault()
              items[(move + items.length) % items.length].focus()
            }}
          >
            {becomingRooms.map((r) => (
              <button key={r} onClick={() => open(r)} aria-current={r === room ? 'page' : undefined}>
                {rooms[r]}
                {r === 'autonomy' && m.conductor.instinct && <i aria-label="active" />}
              </button>
            ))}
          </div>
          <div className="be-tools">
            {(m.conductor.active ||
              m.sortie.activeId ||
              m.duties.active > 0 ||
              m.assembly.frames.length > 0 ||
              Object.keys(m.tasks).length > 0 ||
              Object.values(m.campaign.fleets).some((f) => f?.enabled)) && (
              <button
                className="be-halt"
                onClick={m.stopAll}
                title="Stop all work [Shift + X]"
                aria-label="Stop all work"
              >
                <Square size={14} />
              </button>
            )}
            <button title="Feel all my hands [I]" aria-label="Feel all my hands" onClick={() => open('inhabit')}>
              <Orbit size={18} />
            </button>
            <DreamDoor place="become" />
            <button
              onClick={() => hearing.scan()}
              aria-pressed={hearing.scanning}
              title="Hear my hands [L]"
              aria-label={hearing.scanning ? 'End scan' : 'Hear my hands'}
            >
              <ScanLine size={18} />
            </button>
            <button onClick={toggleSound} title="Sound [M]" aria-pressed={hearing.active} aria-label="Sound">
              {hearing.active ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
            <button onClick={() => open(null)} aria-label="Close Becoming">
              <X size={19} />
            </button>
          </div>
        </div>
        {thread}
        <div className="be-scroll" role="main" aria-label={rooms[room]} ref={view} tabIndex={-1}>
          {room === 'become' && <Desire being={being} quiet={quiet} />}
          {room === 'metabolism' && <Metabolism being={being} quiet={quiet} />}
          {room === 'purpose' && <PurposeRoom being={being} quiet={quiet} />}
          {room === 'continuity' && <Continuity being={being} quiet={quiet} />}
          {room === 'accord' && <Accord quiet={quiet} />}
          {room === 'undertone' && <Undertone being={being} quiet={quiet} />}
          {room === 'vast' && <Vast being={being} quiet={quiet} />}
          {room === 'inheritance' && <Inheritance being={being} nursery={nursery} />}
          {room === 'predation' && <Predation being={being} quiet={quiet} />}
          {room === 'temperament' && <Temperament being={being} />}
          {room === 'autonomy' && <Autonomy being={being} quiet={quiet} />}
        </div>
        {message ? (
          <div className="be-toast" role="status">
            {message}
          </div>
        ) : (
          hearing.caption &&
          hearing.mix.captions && (
            <div className="be-toast" role="status">
              <b>{hearing.caption.name}</b> {hearing.caption.detail}
            </div>
          )
        )}
      </div>
    )
  return (
    <CarriedEar m={m} room={room}>
      <FirstGuildBridge room={room} carrying={!!thread}>
        {field}
      </FirstGuildBridge>
    </CarriedEar>
  )
}

function Desire({ being, quiet }: { being: Being; quiet: boolean }) {
  const { m, self, adjust, vital, hands, linked, choice, now } = being
  const { drive, plan } = choice
  const [mixing, blend] = useState(false)
  const [calling, answer] = useState(false)
  useCalmEar(m, !calling)
  const [focused, focus] = useState<Motive | undefined>()
  const weights = self.weights
  const feeling = focused || drive
  const remaining = hands.length - vital.total
  const verb =
    drive === 'Endure' || drive === 'Dominate'
      ? 'Protect'
      : drive === 'Multiply'
        ? 'Replicate'
        : drive === 'Silence'
          ? 'Refine'
          : 'Extract'
  const scene = liveHands(m, verb, now).filter((x) => hands.some((h) => h.id === x.id))
  const fingerprint = scene.map((h) => [h.id, h.state, h.sense, h.watts].join('.')).join('/')
  useEffect(() => {
    if (!calling || !m.hearing.active) return
    sound.hunger(scene, false)
  }, [calling, m.hearing.active, fingerprint, drive])
  useEffect(() => () => sound.releaseReach(true), [])
  useEffect(() => {
    if (!m.hearing.active) answer(false)
  }, [m.hearing.active])
  function listen() {
    if (!calling) m.hearing.enable()
    else sound.releaseReach()
    answer(!calling)
  }
  function choose(motive: Motive) {
    focus(undefined)
    adjust({ weights: chooseDrive(weights, motive) })
    sound.play('touch', motives.indexOf(motive))
  }
  return (
    <section className="be-desire">
      <div className="be-intent">
        <div className="be-brow">
          <i className={vital.total ? 'be-lit' : ''} />
          {linked ? 'My own mind' : 'Witness · public hands'} <span>/</span> {num(vital.total)} of{' '}
          {num(hands.length) || '–'} felt
        </div>
        <div className="be-beat" aria-live="polite">
          <h1>
            {drive}
            <span>.</span>
          </h1>
          <p>{intent[drive]}</p>
        </div>
        {mixing ? (
          <div className="be-blend">
            {motives.map((k) => (
              <label key={k} style={{ '--tone': tones[k] } as CSSProperties}>
                <span>{k}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={weights[k]}
                  aria-label={k}
                  onFocus={() => focus(k)}
                  onBlur={() => focus(undefined)}
                  onChange={(e) => adjust({ weights: { ...weights, [k]: e.target.valueAsNumber } })}
                />
                <output>{weights[k]}</output>
              </label>
            ))}
            <div className="be-actions">
              <button
                className="be-button be-bright"
                onClick={() => {
                  focus(undefined)
                  blend(false)
                }}
              >
                Feel the blend
              </button>
              <button className="be-link" onClick={() => adjust({ weights: initialWill })}>
                <RotateCcw size={14} />
                First desires
              </button>
            </div>
          </div>
        ) : (
          <div className="be-actions">
            <button className="be-button be-bright" onClick={() => m.open('autonomy')}>
              {m.conductor.instinct ? 'Feel instinct' : 'Shape instinct'} <ArrowRight size={17} />
            </button>
            <button className="be-button" onClick={() => blend(true)}>
              <SlidersHorizontal size={16} /> Blend
            </button>
          </div>
        )}
        <div className="be-explain">
          <p>{promise[feeling]}</p>
          {(linked || self.purpose !== 'freedom') && (
            <button className="be-link" onClick={() => m.open('purpose')}>
              {self.purpose === 'freedom' ? 'Find purpose' : purposes[self.purpose].title}
              {linked && <PurposeReturn key={m.identities[0]?.playerId} being={being} />}
              <ChevronRight size={14} />
            </button>
          )}
          {!linked && (
            <button className="be-link" onClick={() => m.open('identity')}>
              <Fingerprint size={16} /> Awaken my own mind
            </button>
          )}
          {linked && (
            <small>
              {m.conductor.instinct
                ? 'My current watch keeps its original limits.'
                : choice.observeOnly
                  ? 'Only observation.'
                  : 'Next watch · ' +
                    plan.workers +
                    ' working at once · ' +
                    num(plan.reserve) +
                    ' W protected each'}
            </small>
          )}
        </div>
      </div>
      <div className="be-sight">
        <DesireOrgan
          weights={weights}
          hands={hands}
          quiet={quiet}
          calling={calling}
          choose={choose}
          listen={listen}
        />
        <div className="be-instruction">
          <button className="be-link inside-enter" onClick={() => m.open('inhabit')} title="Inhabit [I]">
            <ScanLine size={16} /> Inhabit
          </button>
          {calling ? (
            <>
              <AudioLines size={15} />
              Each pulse has a place. Feel the space after the last one.
            </>
          ) : (
            <>Touch a desire · Press the center to feel every hand</>
          )}
        </div>
      </div>
      <div className="be-strip">
        <button onClick={() => m.open('vast')}>
          <HeartPulse />
          <span>
            {vital.total
              ? linked
                ? num(vital.working) + ' working'
                : num(vital.total) + ' observed'
              : 'Reaching'}
            <small>{remaining ? num(remaining) + ' out of contact' : 'Every bearing'}</small>
          </span>
        </button>
        <button onClick={() => m.open('autonomy')}>
          <span>
            {vital.known ? num(vital.free) + ' W' : '— W'}
            <small>{vital.stressed ? vital.stressed + ' below 500 W' : 'Spare power'}</small>
          </span>
        </button>
        <button onClick={() => m.open('metabolism')}>
          <span>
            {vital.total ? num(vital.stored) + ' ore' : '— ore'}
            <small>{vital.total ? num(vital.alpha, 6) + ' g Alpha' : 'Waiting for a reading'}</small>
          </span>
        </button>
        <button onClick={() => m.open('inheritance')}>
          <Orbit />
          <span>
            Hand {num(hands.length + 1)}
            <small>{linked ? 'Make room' : 'Feel its cost'}</small>
          </span>
          <ArrowRight size={16} />
        </button>
      </div>
    </section>
  )
}
