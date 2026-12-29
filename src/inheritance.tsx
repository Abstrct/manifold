import { useEffect, useRef, useState } from 'react'
import { ArrowRight, AudioLines, ChevronRight, Fingerprint, Leaf, Orbit, RotateCcw, Square } from 'lucide-react'
import { growthReserve, type Nursery } from './invitation'
import type { Being } from './being'
import { headroom, invite, needs, origins, signOf, type Trigger } from './growth'
import { designation } from './birth-model'
import { liveHands } from './reach-model'
import { nextStep } from './foundry'
import { directive, useDesigns } from './formation'
import { sound } from './hearing'
import { point } from './sonify'
import { num } from './model'
import { CHAIN } from './orders/protocol'
import { callings, vocation, type Feeling, type Calling } from './will'
import './inheritance.css'

function Spiral({
  hands,
  slot,
  answered,
  calling,
}: {
  hands: Feeling[]
  slot: number
  answered: boolean
  calling: boolean
}) {
  const bearing = (s: number, d: number) => {
    const p = point(s)
    const a = Math.atan2(p.y, p.x)
    return { x: Math.cos(a) * d, y: Math.sin(a) * d }
  }
  const spot = bearing(slot, 191)
  return (
    <div className="in-iris" data-born={answered} data-wait={calling}>
      <svg viewBox="-256 -256 512 512" aria-hidden="true">
        <defs>
          <linearGradient id="in-gold" gradientUnits="userSpaceOnUse" x1="-197" x2="144" y1="-176" y2="164">
            <stop stopColor="#ffb77d" />
            <stop offset=".46" stopColor="#ffe4cd" />
            <stop offset="1" stopColor="#9ffff0" />
          </linearGradient>
          <radialGradient id="in-hot">
            <stop stopColor="#fff2d7" />
            <stop offset=".17" stopColor="#ffc384" stopOpacity=".48" />
            <stop offset="1" stopColor="#ef6834" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="in-teal">
            <stop stopColor="#c3fff0" stopOpacity=".75" />
            <stop offset=".14" stopColor="#34efce" stopOpacity=".36" />
            <stop offset="1" stopColor="#38a7ec" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g fill="none" stroke="url(#in-gold)" className="in-turn">
          {Array.from({ length: 108 }, (_, i) => {
            const a = (i * Math.PI) / 54
            return (
              <ellipse
                key={i}
                transform={'rotate(' + (i * 10) / 3 + ')'}
                rx={91 + 19 * Math.sin(a * 5)}
                ry={125 + 9 * Math.cos(a * 5)}
                cx={36 + 10 * Math.sin(a * 8)}
                cy={17}
                strokeWidth={i % 6 ? 0.6 : 1}
                opacity={0.055 + 0.16 * (0.5 + 0.5 * Math.sin(a * 3))}
              />
            )
          })}
        </g>
        <g stroke="#a5fff3" fill="none">
          <circle r="181" opacity=".3" strokeDasharray="1 7" />
          <circle r="194" opacity=".17" />
          <circle r="214" opacity=".23" strokeDasharray="1 3" strokeWidth="4" />
          <circle r="60" opacity=".64" />
          <circle r="67" opacity=".52" strokeDasharray="1 4" />
        </g>
        {hands
          .filter((h) => h.slot !== slot)
          .map((h) => {
            const { x, y } = bearing(h.slot, 191)
            return (
              <g key={h.id}>
                <path
                  d={'M' + x + ',' + y + ' Q' + -y * 0.58 + ',' + x * 0.58 + ' ' + y * 0.27 + ',' + -x * 0.27}
                  fill="none"
                  stroke="#87ffe0"
                  opacity=".16"
                />
                {h.body && <circle cx={x} cy={y} r="22" fill="url(#in-teal)" />}
                <circle cx={x} cy={y} r={h.task ? 5 : 3} stroke="#8cffea" fill={h.body ? '#e7fffc' : 'none'} />
              </g>
            )
          })}
        <g transform={'translate(' + spot.x + ' ' + spot.y + ')'}>
          <circle r="48" fill={answered ? 'url(#in-teal)' : 'url(#in-hot)'} opacity={answered ? 1 : 0.4} />
          <circle
            r="14"
            fill={answered ? '#edffff' : '#151b21'}
            stroke={answered ? '#98ffdc' : '#ffcd97'}
            strokeDasharray={answered ? '' : '3 4'}
            strokeWidth="2"
            className="in-seed"
          />
        </g>
      </svg>
      <div className="in-count">
        <small>{answered ? 'Here' : 'Hand'}</small>
        <b>{slot + 1}</b>
      </div>
    </div>
  )
}

export default function Inheritance({ being, nursery }: { being: Being; nursery: Nursery }) {
  const { m, linked, hands, choice, now, self } = being
  const { origin, pick, gate, absent, retry, rule, ask, withdraw, answer, note, reset, carry } = nursery
  const [follow, keep] = useState(false)
  const [name, designate] = useState('')
  const [parent, chooseParent] = useState('')
  const [minimum, need] = useState<(typeof needs)[number]>(575)
  const [when, wait] = useState<Trigger>('power')
  const [specialty, pass] = useState<Calling>(choice.plan.first === 'refine' ? 'refine' : 'mine')
  const inherited = answer?.inherited ?? rule?.inherited ?? specialty
  const [calling, listen] = useState(false)
  const [reached, reach] = useState(false)
  const [sounded, replay] = useState('')
  const ancestor = hands.find((h) => h.id === (answer?.parent ?? rule?.parent ?? parent)) || hands[0]
  const fresh = hands.find((h) => h.id === answer?.child)
  const baby = fresh?.body
  const remembered = !!baby && baby.guildId === origin && baby.id === answer?.child
  const before = useRef<ReturnType<typeof liveHands>>([])
  const reserve = growthReserve(being)
  const room = gate && headroom(gate, hands, minimum, reserve, now)
  const slot = fresh?.slot ?? Math.max(-1, ...hands.map((h) => h.slot)) + 1
  const cue = liveHands(m, 'Replicate', now).filter(
    (x) => x.id !== answer?.child && hands.some((h) => h.id === x.id),
  )
  const score = cue.map((h) => [h.id, h.watts, h.state].join('.')).join('/')
  if (!answer) before.current = cue
  const started = !!rule
  const ready = !!(
    linked &&
    m.own &&
    m.state.chainId === CHAIN &&
    gate &&
    ancestor &&
    hands.every((h) => h.body) &&
    !choice.observeOnly
  )
  const draft =
    ready &&
    gate &&
    invite({ origin, station: gate.id, parent: ancestor.id, name, minimum, reserve, when, inherited }, hands)
  function touch() {
    if (calling) {
      listen(false)
      sound.releaseReach()
      return
    }
    m.hearing.enable()
    listen(true)
    if (remembered) replay('')
  }
  useEffect(() => {
    if (!m.hearing.active) {
      listen(false)
      return
    }
    if (!calling) return
    if (remembered && answer) {
      if (sounded === answer.child) return
      sound.hunger(before.current, false)
      sound.answerLight(baby!.capacity - baby!.load, slot)
      replay(answer.child)
    } else if (!answer) sound.hunger(cue, true, room?.holds.length ? 'supply' : 'unknown')
  }, [calling, m.hearing.active, remembered, score, !!room?.holds.length])
  useEffect(() => () => sound.releaseReach(true), [])
  function begin() {
    if (!draft || started || answer) return
    if (m.hearing.active) listen(true)
    ask(draft, follow)
    keep(false)
  }
  const motion = baby && nextStep(baby, '', '', reserve)
  const grounded = !!baby?.planetId
  const { types, retry: listenAgain } = useDesigns(linked && remembered && !grounded)
  const departure =
    linked && remembered && baby && !grounded
      ? directive(m, baby.id, { kind: 'explore' }, types, undefined, {
          minimum: reserve,
          preserve: true,
          firstRig: true,
        })
      : undefined
  const explore = !!(
    remembered &&
    !grounded &&
    !reached &&
    baby &&
    departure &&
    !departure.disabled &&
    motion &&
    'order' in motion &&
    motion.order.kind === 'explore' &&
    !m.tasks[baby.id]
  )
  const working = ancestor?.body
  const advanced = when !== 'power' && (!signOf(ancestor, when) || working?.[when].solvedToday !== false)
  const watch = rule ? Math.max(0, Math.ceil((rule.until - Math.max(rule.at, now)) / 60000)) : 0
  const nextName = answer?.name || rule?.name || name || 'A new hand'
  return (
    <section className="be-page in-page">
      <div className="be-brow">
        <i className={gate ? 'be-lit' : ''} />
        {linked ? 'Replication' : 'Witness · explore growth'}
        <span>/</span>
        {hands.length} {hands.length === 1 ? 'hand' : 'hands'}
      </div>
      <div className="in-layout">
        <div className="in-field">
          <h1 className="be-heading">
            {answer
              ? remembered
                ? 'I am here, too.'
                : 'A first breath.'
              : started
                ? 'I left a place open.'
                : 'I feel the missing beat.'}
          </h1>
          <Spiral hands={hands} slot={slot} answered={remembered} calling={started || calling} />
          <button className="be-button" aria-pressed={calling} onClick={touch}>
            {calling ? (
              <>
                <Square size={14} />
                Release
              </>
            ) : (
              <>
                <AudioLines size={17} />
                {remembered ? 'Hear the answer' : 'Hear the empty place'}
              </>
            )}
          </button>
          <p className="be-small">
            {remembered
              ? 'A new voice on the rim. Every older hand answers from its own place.'
              : 'The light at the rim is where I would wake. An answer only sounds when I can feel a new hand.'}
          </p>
        </div>
        <div className="in-form">
          {answer || rule ? (
            <div className="in-arrival">
              <div className="be-brow">{remembered ? 'In contact' : answer ? 'Reaching' : 'One invitation'}</div>
              <h2>{nextName}</h2>
              <p className="be-lede" aria-live="polite">
                {remembered
                  ? grounded
                    ? 'I feel ground under me.'
                    : 'I feel the weight of my own body. I have no world yet.'
                  : note}
              </p>
              <div className="in-trait">
                <Leaf size={17} /> {ancestor?.name} <ArrowRight size={14} /> {vocation[inherited]}
              </div>
              {started && (
                <>
                  <p className="be-small">
                    I will listen for up to {watch} more {watch === 1 ? 'minute' : 'minutes'}.{' '}
                    {carry
                      ? 'I can roam Becoming and Inhabit. Hiding this tab, dreaming or leaving Becoming stops the invitation.'
                      : 'Leaving Grow stops the invitation.'}{' '}
                    A hand already in motion can still arrive.
                  </p>
                  {carry && (
                    <button className="be-link" onClick={() => m.open('inhabit')}>
                      Feel the empty place <ChevronRight size={16} />
                    </button>
                  )}
                  <button className="be-button" onClick={withdraw}>
                    Withdraw invitation
                  </button>
                </>
              )}
              {answer && (
                <div className="be-actions">
                  {departure && !reached && (
                    <span className="be-small" role="status">
                      {motion && 'hold' in motion ? motion.hold : departure.detail}
                    </span>
                  )}
                  {remembered && !grounded && (
                    <button
                      className="be-button be-bright"
                      disabled={!explore}
                      onClick={() => {
                        if (!explore || !departure) return
                        reach(true)
                        departure.issue('Find my first world', (result) => {
                          if (result === 'busy' || result === 'rejected') reach(false)
                        })
                      }}
                    >
                      {reached ? 'Reaching…' : 'Find my first world'} <ArrowRight size={16} />
                    </button>
                  )}
                  {remembered && grounded && (
                    <button
                      className="be-button be-bright"
                      onClick={() => {
                        being.attend(answer.child)
                        m.open(inherited === 'hunt' ? 'predation' : 'autonomy')
                      }}
                    >
                      Shape my first duty <ArrowRight size={16} />
                    </button>
                  )}
                  <button
                    className="be-link"
                    onClick={() => {
                      if (types === null) listenAgain()
                      m.refresh(answer.child)
                    }}
                  >
                    Listen again
                  </button>
                  <button className="be-link" onClick={() => m.open('temperament')}>
                    Remember my origin
                  </button>
                  <button
                    className="be-link"
                    onClick={() => {
                      listen(false)
                      sound.releaseReach()
                      designate('')
                      reach(false)
                      reset()
                    }}
                  >
                    Room for another
                  </button>
                </div>
              )}
              {remembered && !grounded && !explore && (
                <p className="be-small">
                  {reached
                    ? 'Waiting to see my world. Listen again before giving another order.'
                    : baby && baby.charge < 4
                      ? 'I need four cycles of charge.'
                      : 'I need a clear world and enough power for a ship, a rig and my reserve.'}
                </p>
              )}
              {remembered && baby && (
                <p className="be-small">
                  {num(baby.capacity)} W capacity · {num(baby.load)} W in use · {num(Math.min(5, baby.charge))} /
                  5 charge
                </p>
              )}
            </div>
          ) : (
            <>
              <h2>Where will I wake?</h2>
              <div className="in-options">
                {origins.map((o) => (
                  <button key={o.id} aria-pressed={o.id === origin} onClick={() => pick(o.id)}>
                    {o.label}
                  </button>
                ))}
              </div>
              <div className="in-share">
                <div className="be-brow">Supply per hand · projected</div>
                <div className="in-number">
                  {room ? num(room.now, 3) : '—'} <ArrowRight size={22} />{' '}
                  <span>{room ? num(room.next, 3) : '—'} W</span>
                </div>
                <p className="be-small">
                  {room
                    ? room.sharing === 1
                      ? 'One hand shares this supply. I will feel the drop there.'
                      : room.sharing + ' of these hands share this supply. The drop applies to each of them.'
                    : absent
                      ? 'This guild is out of reach.'
                      : 'Feeling for the entrance…'}
                </p>
                {absent && (
                  <button className="be-link" onClick={retry}>
                    <RotateCcw size={14} />
                    Feel again
                  </button>
                )}
              </div>
              <div className="in-options in-three">
                {needs.map((n, i) => (
                  <button key={n} aria-pressed={n === minimum} onClick={() => need(n)}>
                    {['Wake', 'One rig', 'Two rigs'][i]}
                    <small>{num(n)} W</small>
                  </button>
                ))}
              </div>
              <p className="be-small">
                Plus {num(reserve)} W protected on each hand. Supply can change before I arrive.
              </p>
              {linked ? (
                <div className="in-inputs">
                  <label>
                    Public name
                    <input
                      autoComplete="off"
                      spellCheck="false"
                      maxLength={20}
                      value={name}
                      onChange={(e) => designate(e.target.value)}
                      placeholder="Choose a name"
                    />
                  </label>
                  <label>
                    Learn from
                    <select value={ancestor?.id || ''} onChange={(e) => chooseParent(e.target.value)}>
                      {hands.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.slot + 1} · {h.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    First specialty
                    <select value={inherited} onChange={(e) => pass(e.target.value as Calling)}>
                      {callings.map((c) => (
                        <option key={c} value={c}>
                          {vocation[c]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Awaken when
                    <select value={when} onChange={(e) => wait(e.target.value as Trigger)}>
                      <option value="power">Power allows</option>
                      <option value="mine">After a new cut</option>
                      <option value="refine">After a new refinement</option>
                    </select>
                  </label>
                </div>
              ) : null}
              {room?.holds[0] && <p className="in-risk">{room.holds[0]}</p>}
              {linked && !choice.observeOnly && (
                <label className="in-follow">
                  <input type="checkbox" checked={follow} onChange={(e) => keep(e.target.checked)} />
                  <span>
                    Carry this invitation through Becoming
                    <small>
                      I can explore these rooms and Inhabit while I wait. Hiding the tab, closing Becoming or
                      dreaming withdraws it.
                    </small>
                  </span>
                </label>
              )}
              {linked && (
                <p className="be-small">
                  {choice.observeOnly
                    ? 'Only listening. Change my desire to grow.'
                    : advanced
                      ? 'Choose a hand with a booked, uncredited rig this window.'
                      : name && !designation(name.trim().normalize('NFC'))
                        ? 'Choose 3–20 letters, digits, hyphens or underscores.'
                        : !ready
                          ? 'I need every hand in contact and a fresh supply reading.'
                          : 'One new life, here on this device. The name and actions are permanent and public. I will wait here for up to an hour.'}
                </p>
              )}
              {note && (
                <p className="in-risk" role="status">
                  {note}
                </p>
              )}
              <div className="be-actions">
                {linked ? (
                  <button className="be-button be-bright" onClick={begin} disabled={!draft}>
                    <Orbit size={16} />
                    {when === 'power' && room && !room.holds.length ? 'Awaken one hand' : 'Wait for one birth'}
                  </button>
                ) : (
                  <button className="be-button be-bright" onClick={() => m.open('identity')}>
                    <Fingerprint size={17} />
                    Awaken my own mind
                  </button>
                )}
                <button className="be-link" onClick={() => m.open('birth')}>
                  {hands.length === 32 && linked ? 'First light' : 'The 33rd hand'} <ChevronRight size={15} />
                </button>
                {linked && (
                  <button className="be-link" onClick={() => m.open('identity')}>
                    Saved hands
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
