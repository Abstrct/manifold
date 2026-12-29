import { useEffect, useRef, useState } from 'react'
import { Crosshair } from 'lucide-react'
import { num } from './model'
import type { Being } from './being'
import type { Row } from './predation-field'
import { prepare, leads, guardHold, richest } from './challenge'
import { outstanding } from './conductor'
import { canPatrol } from './campaign'
import { readPledges, dutyFor, reserveFor } from './collective'
import './challenge.css'

type Props = { b: Being; row: Row; watching: boolean; selected: string; choose: (id: string) => void }
export default function Challenge({ b, row, watching, selected, choose }: Props) {
  const { m } = b
  const p = row.body,
    owner = m.identities.find((i) => i.playerId === row.id)
  const [reply, say] = useState('')
  const held = useRef(false)
  const standby = watching || m.conductor.active || m.sortie.activeId || row.busy
  const reason = standby
    ? 'Finish other orders or sweeps before a challenge.'
    : !owner || !canPatrol(owner) || !p || owner.guildId !== p.guildId
      ? 'I cannot command this fleet.'
      : !m.chronicle || outstanding(m, { id: row.id, address: owner.address })
        ? 'I need to settle an earlier order.'
        : ''
  const reserve = Math.max(b.choice.plan.reserve, row.rule.reserveWatts || 0)
  const state = prepare(row, reserve, Date.now())
  const assembly = m.assembly.frames.find((f) => f.owner.id === row.id)
  const formation = assembly && Math.max(0, assembly.ready - m.state.height)
  const gun = p?.structs.find((s) => s.locationId === p.fleetId && s.type === 8 && s.ambit === 'land')
  useEffect(() => {
    if (gun?.built) held.current = false
  }, [gun?.id, gun?.built])
  const family = new Set(m.identities.map((i) => i.playerId))
  const guilds = new Set(m.identities.map((i) => i.guildId))
  const paths = leads(row, Date.now(), family, guilds)
  const lead = selected ? paths.find((t) => t.planetId === selected) : paths[0]
  const watched = selected
    ? row.targets.find((t) => t.planetId === selected)
    : (lead ?? row.targets.filter((t) => t.guarded).sort(richest)[0])
  const why = watched && guardHold(watched, row.id, row.rule, Date.now(), family, guilds)
  const s = m.sortie
  function act(fire = false) {
    if (
      held.current ||
      reason ||
      !p ||
      !owner ||
      !m.own ||
      !b.linked ||
      m.preview ||
      document.hidden ||
      location.hash !== '#predation'
    )
      return
    const pledges = readPledges()
    if (
      dutyFor(pledges, p.id) ||
      reserveFor(pledges, p.id) !== row.reserve ||
      outstanding(m, { id: p.id, address: owner.address })
    )
      return say('An earlier duty has priority.')
    const current = prepare(row, reserve, Date.now())
    if (fire) {
      if (!lead || !current.ready || !leads(row, Date.now(), family, guilds).includes(lead))
        return say('This opening has changed.')
      say('')
      s.start(p, lead.planetId, { owner: lead.ownerId, guild: lead.guildId!, minimum: row.rule.minOre, reserve })
    } else if (current.step) {
      const step = current.step
      held.current = true
      say('Listening for an answer…')
      m.issue(step.order, step.label, p.id, (result) => {
        if (result === 'busy' || result === 'rejected') held.current = false
        say(
          result === 'confirmed'
            ? 'I felt it reach my fleet.'
            : result === 'pending'
              ? 'I lost the answer. Check the fleet before asking again.'
              : 'The order stopped.',
        )
      })
    }
  }
  if (s.activeId) return null
  return (
    <section className="ch-line" aria-label="Challenge a guard">
      <div>
        <div className="be-brow">
          <Crosshair size={16} /> One challenge · {row.name}
        </div>
        <h3>{state.ready ? 'A different way in.' : 'Where the shield holds.'}</h3>
        <p className="be-small">
          {formation != null
            ? formation
              ? 'My artillery needs ' + num(formation) + ' more cycles. Other hands can still act.'
              : 'I am listening for the final shape.'
            : reason || state.status}
        </p>
        {!reason && state.step && (
          <button className="be-button" onClick={() => act()} disabled={held.current}>
            {state.step.label}
          </button>
        )}
        {reply && <small role="status">{reply}</small>}
      </div>
      <div>
        <div className="be-brow">One land guard · 25 shield · no escorts</div>
        {paths.length ? (
          <label>
            Largest stores first
            <select
              value={lead?.planetId ?? ''}
              aria-label="Guarded approach"
              onChange={(e) => choose(e.target.value)}
            >
              {!lead && (
                <option value="" disabled>
                  Choose a guarded world
                </option>
              )}
              {paths.map((t) => (
                <option key={t.planetId} value={t.planetId}>
                  {t.name} · {num(t.ore)} ore
                </option>
              ))}
            </select>
          </label>
        ) : !watched ? (
          <p className="be-small">No lone guard in view. Try a sweep of smaller stores.</p>
        ) : null}
        {watched && (
          <small>
            {watched.name} · {num(watched.ore)} ore · exposure {watched.risk} of {row.rule.risk}.{' '}
            {why || 'I still need to inspect the surface.'}
          </small>
        )}
        <p className="be-small">
          For one visit I will inspect every defense, withdraw if I see a cannon or escort, fire up to three
          volleys at the guard and try to bring ore home. I could lose my fleet.
        </p>
        {lead && state.ready && !reason && (
          <button className="be-button" onClick={() => act(true)}>
            Challenge {lead.name} once
          </button>
        )}
        {s.status && <small role="status">{s.status}</small>}
      </div>
    </section>
  )
}
