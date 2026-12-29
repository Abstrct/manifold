import { useEffect, useRef, useState } from 'react'
import { AudioLines, ArrowLeft } from 'lucide-react'
import { useEntrance, growthReserve, type Nursery } from './invitation'
import { headroom, invite, signOf, origins } from './growth'
import { birthRoom } from './birth-safety'
import { readPledges } from './collective'
import { type Being } from './being'
import { type Opening } from './first-reach'
import { sound } from './hearing'
import { num } from './model'
import { designation } from './birth-model'
import { CHAIN } from './orders/protocol'
import { side } from './sonify'
import './second-name.css'

export default function SecondName({
  being: b,
  nursery,
  close,
  opening,
  slot,
}: {
  being: Being
  nursery: Nursery
  close: () => void
  opening: Opening
  slot: number
}) {
  const { m, hands } = b
  const { origin } = nursery
  const { gate, retry, absent } = useEntrance(origin, true)
  const [raw, shape] = useState('')
  const [issue, explain] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const soundOff = useRef<() => void>(undefined)
  const seen = useRef(false)
  const name = raw.trim().normalize('NFC')
  const me = hands.find((h) => h.id === opening.id)
  const p = me?.body
  const after = opening.when === 'mine'
  const intact =
    p &&
    hands.length === 1 &&
    m.identities.length === 1 &&
    me?.id === m.identities[0].playerId &&
    origin === p.guildId &&
    m.state.bodyStatus[p.id] === 'live' &&
    m.state.chainId === CHAIN &&
    m.own &&
    b.linked &&
    !b.choice.observeOnly &&
    !nursery.rule &&
    !nursery.answer &&
    signOf(me, 'mine') === opening.key &&
    p.mine.solvedToday === !after
  const reserve = Math.max(575, growthReserve(b))
  const now = Date.now()
  const shared = gate && headroom(gate, hands, 575, reserve, now)
  const hold =
    (!intact
      ? 'This turn changed. I can return and listen again.'
      : !gate
        ? absent
          ? 'I lost the supply.'
          : 'I am listening for a share of power.'
        : shared?.holds[0] || birthRoom(m, gate, readPledges(), now).holds[0]) || ''
  const compose = () =>
    !hold &&
    intact &&
    gate &&
    invite(
      {
        name,
        origin,
        station: gate.id,
        minimum: 575,
        when: opening.when,
        parent: opening.id,
        inherited: 'mine',
        reserve,
      },
      hands,
    )
  const draft = compose()
  const available = !!draft && !!navigator.locks?.request
  useEffect(() => {
    input.current?.focus({ preventScroll: true })
    const hush = () => {
      if (document.hidden) soundOff.current?.()
    }
    document.addEventListener('visibilitychange', hush)
    return () => {
      document.removeEventListener('visibilitychange', hush)
      soundOff.current?.()
    }
  }, [])
  function ask() {
    const exact = compose()
    if (!available || !exact || seen.current || document.hidden) return
    if (nursery.ask(exact, true, { firstCut: opening.key })) {
      seen.current = true
      close()
    } else explain('I cannot keep a place just now.')
  }
  return (
    <section className="sn-own" aria-label="Imagine a second hand">
      <div>
        <button className="sn-return" onClick={close}>
          <ArrowLeft size={16} />
          Return
        </button>
        <span>{side(slot)} · 02</span>
        <h1>{after ? 'When the cut comes.' : 'There is room for two.'}</h1>
        <p>
          {after
            ? 'If this extractor earns a step this turn, I can ask once for another hand.'
            : 'I can ask for one more hand now.'}{' '}
          It will inherit the work of extraction. I’ll choose when to set it to work.
        </p>
        <div className="sn-name">
          <input
            ref={input}
            type="text"
            aria-label="Second name"
            placeholder="A second name"
            value={raw}
            autoComplete="off"
            maxLength={20}
            onChange={(e) => {
              soundOff.current?.()
              shape(e.target.value)
              explain('')
            }}
          />
          <button
            aria-label="Hear the second name"
            disabled={!designation(name)}
            onClick={() => {
              soundOff.current?.()
              m.hearing.enable()
              soundOff.current = sound.call(name, slot)
            }}
          >
            <AudioLines size={19} />
          </button>
        </div>
        {raw && !designation(name) && <small>3 to 20 letters, digits, hyphens or underscores.</small>}
        {shared && (
          <p className="sn-power">
            {origins.find((g) => g.id === origin)?.label} · {num(shared.now, 3)} → {num(shared.next, 3)} W each.
            <br />
            Keep {num(reserve)} W free after a ship and a rig.
          </p>
        )}
        <p className="sn-public">
          My name and actions are public. This hand lives in this browser.{' '}
          <a href="https://structs.ai/terms" target="_blank" rel="noreferrer">
            Structs terms
          </a>{' '}
          apply.
        </p>
        <p className="sn-public">
          At most an hour in Becoming. Hiding this tab, leaving or dreaming ends the wait. A request already sent
          may still answer.
        </p>
        <div role="status">
          {issue || hold || (!navigator.locks?.request ? 'This browser cannot hold an invitation.' : '')}
        </div>
        {absent && <button onClick={retry}>Listen again</button>}
        <button className="sn-ask" onClick={ask} disabled={!available}>
          {after ? 'Invite after this cut' : 'Invite one hand now'}
        </button>
      </div>
    </section>
  )
}
