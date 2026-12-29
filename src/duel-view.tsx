import { GiveMark, TakeDuel } from './accord-delivery'
import { Guard } from './mending-view'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Copy, Swords } from 'lucide-react'
import type { Being } from './being'
import type { Row } from './predation-field'
import { canPatrol } from './campaign'
import { outstanding } from './conductor'
import { dutyFor, readPledges, reserveFor } from './collective'
import { read } from './model'
import { readPlayer } from './network'
import { playerId, control, ready, occupied } from './accord-sensor'
import { accept, inTime, invited, offer, spend, type Duel } from './duel'
import { prepare } from './challenge'
import { sound } from './hearing'

type Invite = { claim: Duel; mark: string }
type Game = { b: Being; row: Row; watching: boolean }
const capacity = (game: Game) => {
  const { m, choice } = game.b,
    { row } = game
  const p = ready(m, row.id, Date.now())
  const owner = m.identities.find((i) => i.playerId === row.id)
  if (
    !p ||
    !owner ||
    !control(owner) ||
    game.watching ||
    row.busy ||
    occupied(m, p.id) ||
    !canPatrol(owner) ||
    outstanding(m, { id: p.id, address: owner.address }) ||
    m.sortie.activeId
  )
    return
  const buffer = Math.ceil(Math.max(25, choice.plan.reserve, row.rule.reserveWatts ?? 0))
  if (!Number.isSafeInteger(buffer)) return
  const pledges = readPledges()
  if (dutyFor(pledges, p.id) || p.capacity - p.load < buffer + reserveFor(pledges, p.id)) return
  const known = read<unknown>('bodyBearings', [])
  if (!Array.isArray(known) || !known.every(playerId)) return
  const excluded = Array.from(new Set([...m.identities.map((i) => i.playerId), ...known]))
  const other = (host: string, world?: string) =>
    playerId(host) &&
    !excluded.includes(host) &&
    !m.memories.some(
      (e) =>
        (e.label === 'World · Ally' || e.id.startsWith('born.')) &&
        (e.playerId === host || (world && e.planetId === world)),
    )
  const available = !!prepare(row, buffer, Date.now()).ready
  return { p, owner, excluded, other, available, buffer }
}
export function DuelView(props: Game) {
  const { b, row } = props
  const { m, now } = b
  const [challenger, to] = useState('')
  const [their, enter] = useState('')
  const [ours, show] = useState<Invite>()
  const [checked, see] = useState<Duel>()
  const [notice, say] = useState('')
  const [active, busy] = useState(false)
  const [open, expand] = useState(false)
  const here = useRef(props)
  here.current = props
  const pending = useRef<AbortController | null>(null)
  const current = capacity(props)
  const p = row.body
  const own = ours?.claim
  const guard = p?.structs.find((s) => s.type === 1 && s.locationId === p.fleetId)
  const armed = !!(current && current.other(challenger) && invited(current.p, challenger))
  const live = !!(own && inTime(own, now))
  const lit = live && open
  useEffect(() => {
    if (!lit) return
    const pulse = setInterval(() => {
      if (!document.hidden) here.current.b.m.refresh(row.id)
    }, 12500)
    return () => clearInterval(pulse)
  }, [lit, row.id])
  useEffect(() => {
    const stop = () => {
      pending.current?.abort()
      pending.current = null
      busy(false)
    }
    const hide = () => {
      if (document.hidden) stop()
    }
    window.addEventListener('manifold-rest', stop)
    document.addEventListener('visibilitychange', hide)
    return () => {
      pending.current?.abort()
      pending.current = null
      window.removeEventListener('manifold-rest', stop)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  async function act(kind: 'host' | 'peer' | 'join') {
    const grant = capacity(here.current)
    if (!grant || pending.current || document.hidden) return
    const turn = new AbortController()
    pending.current = turn
    busy(true)
    say('')
    function fresh() {
      const next = capacity(here.current)
      if (
        turn.signal.aborted ||
        document.hidden ||
        location.hash !== '#predation' ||
        !next ||
        next.owner.address !== grant!.owner.address ||
        next.p.planetId !== grant!.p.planetId ||
        next.p.fleetId !== grant!.p.fleetId ||
        next.p.guildId !== grant!.p.guildId
      )
        throw Error()
      return next
    }
    try {
      if (kind === 'host') {
        if (!armed || !grant.other(challenger)) throw Error()
        const peer = await readPlayer(challenger)
        const next = fresh()
        if (
          !invited(next.p, challenger) ||
          peer.id !== challenger ||
          !next.other(peer.id, peer.planetId) ||
          m.identities.some((i) => i.guildId === peer.guildId)
        )
          throw Error()
        const note = await offer(next.owner, next.p, challenger)
        if (!invited(fresh().p, challenger)) throw Error()
        show(note)
        sound.play('ready', row.slot)
      } else if (kind === 'peer') {
        see(undefined)
        const d = await accept(their, grant.owner, grant.excluded)
        const rival = await readPlayer(d.host, { requireKnownOre: true })
        const freshHand = fresh()
        if (
          !freshHand.other(d.host, d.world) ||
          !invited(rival, d.guest) ||
          rival.planetId !== d.world ||
          rival.guildId !== d.guild ||
          rival.structs[0].id !== d.ship ||
          m.identities.some((i) => i.guildId === d.guild)
        )
          throw Error()
        see(d)
        enter('')
        sound.play('bearing', row.slot)
      } else if (checked) {
        if (!grant.available || !grant.other(checked.host, checked.world) || !inTime(checked, Date.now()))
          throw Error()
        const bound = await spend(checked, grant.p.id, turn.signal)
        const h = fresh()
        if (!h.available || !h.other(bound.host, bound.world) || !bound.current()) throw Error()
        see(undefined)
        here.current.b.m.sortie.start(
          h.p,
          bound.world,
          undefined,
          Object.freeze({
            ...bound,
            reserve: Math.max(grant.buffer, h.buffer),
          }),
        )
      }
    } catch {
      if (pending.current === turn)
        say(
          kind === 'host'
            ? 'I need a free rival hand in another guild and a lone guard here.'
            : 'I cannot accept this duel. A changed, expired or used mark cannot open the way.',
        )
    } finally {
      if (pending.current === turn) {
        pending.current = null
        busy(false)
      }
    }
  }
  const hit = own && p?.planetId === own.world && guard?.id === own.ship
  const broken = own && p?.planetId === own.world && p.observedAt && p.observedAt > own.since && !guard
  return (
    <details className="du-battle" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>
        <Swords size={17} />
        Duel over an empty world <span>One real battle</span>
      </summary>
      {open && (
        <>
          <p className="be-small">
            Only an invitation opens this line. It lasts ten minutes. One rival may bring land artillery and fire
            up to three volleys. Each ship can be lost. I will turn back if I see stored ore or other defenses.
          </p>
          <div className="du-sides">
            <div>
              <h4>I will defend.</h4>
              {ours && own ? (
                <>
                  <p className="be-small">
                    {live
                      ? 'Invitation for ' +
                        own.guest +
                        ' · ' +
                        Math.ceil((own.until - now) / 60000) +
                        ' min left.'
                      : 'Invitation ended.'}
                  </p>
                  {live && (
                    <>
                      <label>
                        My duel mark
                        <input readOnly value={ours.mark} onFocus={(e) => e.target.select()} />
                      </label>
                      <button
                        className="be-link"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(ours.mark)
                            say('Mark copied.')
                          } catch {
                            say('Select the mark to copy it.')
                          }
                        }}
                      >
                        <Copy size={14} /> Copy mark
                      </button>
                      <GiveMark text={ours.mark} until={own.until} />
                    </>
                  )}
                  <p className="du-report" role="status">
                    {p
                      ? (p.visitor ? 'A fleet is here. ' : 'My sky is clear. ') +
                        (hit
                          ? 'Guard · ' + guard!.hp + ' / 6'
                          : broken
                            ? 'I cannot feel my guard.'
                            : guard
                              ? 'A different ship is here.'
                              : 'I need a fresh reading.')
                      : 'Out of reach.'}
                  </p>
                  {own && p?.planetId === own.world && (!hit || !guard?.online) && <Guard b={b} id={row.id} />}
                  {!live && (
                    <button className="be-link" onClick={() => show(undefined)}>
                      Let go
                    </button>
                  )}
                </>
              ) : (
                <>
                  <p className="be-small">
                    I need one intact land Command Ship alone on a world with 25 shield. My invitation cannot be
                    taken back. Moving my ship out of reach can close the line.
                  </p>
                  <label>
                    Rival hand
                    <input
                      placeholder="1-…"
                      disabled={active}
                      value={challenger}
                      maxLength={21}
                      onChange={(e) => to(e.target.value.trim())}
                    />
                  </label>
                  <button className="be-button" disabled={!armed || active} onClick={() => act('host')}>
                    Risk my guard <ArrowRight size={14} />
                  </button>
                </>
              )}
            </div>
            <div>
              <h4>I will approach.</h4>
              {checked ? (
                <>
                  <p className="du-report">
                    A challenge from {checked.host} · {checked.world}.{' '}
                    {inTime(checked, now) ? 'One attempt.' : 'This mark has faded.'}
                  </p>
                  <button
                    className="be-button"
                    disabled={active || !current?.available || !inTime(checked, now)}
                    onClick={() => act('join')}
                  >
                    Fight one duel
                  </button>
                  <button className="be-link" disabled={active} onClick={() => see(undefined)}>
                    Decline
                  </button>
                </>
              ) : (
                <>
                  <p className="be-small">
                    With full-strength land artillery I can answer once. I leave my home exposed. I can lose my
                    fleet. A duel teaches me nothing about the value of ore.
                  </p>
                  <TakeDuel
                    id={row.id}
                    fill={(v) => {
                      see(undefined)
                      enter(v)
                    }}
                    disabled={active}
                  />
                  <label>
                    Their duel mark
                    <input
                      placeholder="Duel·…"
                      autoComplete="off"
                      spellCheck="false"
                      maxLength={680}
                      value={their}
                      disabled={active}
                      onChange={(e) => enter(e.target.value)}
                    />
                  </label>
                  <button
                    className="be-button"
                    disabled={active || !current || !their.trim()}
                    onClick={() => act('peer')}
                  >
                    Read invitation
                  </button>
                </>
              )}
              {!current?.available && (
                <p className="be-small">
                  I need a free hand, clear sky, an empty store and a ready gun to fight.
                </p>
              )}
            </div>
          </div>
          {notice && (
            <p className="du-report" role="status">
              {notice}
            </p>
          )}
        </>
      )}
    </details>
  )
}
