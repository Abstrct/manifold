import { append, type Encounter, type Report } from './battle'
import { useLayoutEffect, useRef, useState } from 'react'
import type { Task } from './activities'
import { canPatrol } from './campaign'
import { dutyFor, readPledges, reserveFor } from './collective'
import { place, useMind, type Mind } from './model'
import type { Player } from './network'
import { orderError } from './orders/errors'
import { sortie, SortieHold, type Sortie } from './sortie'
import './sortie.css'

type Source = Pick<
  Mind,
  'state' | 'tasks' | 'identities' | 'memories' | 'assembly' | 'preview' | 'save' | 'notify' | 'refresh'
> & { protection: () => Mind['memories'] | undefined }
type Flight = { task: Task; planet: string; address: string; controller: AbortController }
const artillery = (p: Player) =>
  p.structs.find((s) => s.locationId === p.fleetId && s.type === 8 && s.ambit === 'land')
function escortStatus(p: Player) {
  const gun = artillery(p)
  if (!gun) return 'No land artillery'
  if (!gun.built) return 'Mobile Artillery forming'
  if (!gun.online) return 'Mobile Artillery dormant'
  if (gun.hp !== 3) return 'Mobile Artillery damaged'
  return ''
}
function unavailable(m: Source | Mind, p: Player, planet: string) {
  const { id } = p,
    owner = m.identities.find((i) => i.playerId === id)
  if (m.preview || !owner || owner.guildId !== p.guildId || !canPatrol(owner))
    return 'I cannot command this fleet.'
  if (
    m.state.bodyStatus[id] !== 'live' ||
    !p.observedAt ||
    Date.now() - p.observedAt > 90000 ||
    p.observedAt > Date.now()
  )
    return 'Waiting for a fresh reading.'
  if (m.tasks[id]) return 'This body is already working.'
  const gun = escortStatus(p)
  if (gun) return gun + '.'
  if (m.assembly.frames.some((f) => f.owner.id === id)) return 'A frame is still forming.'
  if (!p.fleetId || !p.planetId || p.fleetStatus !== 'onStation' || p.fleetLocation !== p.planetId)
    return 'Bring this fleet home first.'
  const flag = p.structs.find((s) => s.locationId === p.fleetId && s.type === 1)
  if (!flag?.built || !flag.online || flag.hp !== 6) return 'I need an intact Command Ship.'
  if (p.ore !== 0 || p.visitor || p.mine.online || p.refine.online)
    return 'I need empty stores, idle rigs and a clear home orbit.'
  const held = readPledges()
  if (dutyFor(held, id)) return 'I promised my guild this watch.'
  if (!p.powerVerified || !(p.capacity - p.load >= 25 + reserveFor(held, id)))
    return 'I need 25 W free after pledges.'
  if (!/^2-[1-9]\d{0,18}$/.test(planet)) return 'Enter the rival planet’s designation.'
  const protectedHands = 'protection' in m ? m.protection?.() : m.memories
  if (!protectedHands) return 'I cannot read my protections.'
  if (
    m.identities.some((i) => i.planetId === planet) ||
    Object.values(m.state.bodies).some((b) => b.planetId === planet) ||
    protectedHands.some((e) => e.planetId === planet && (e.label === 'World · Ally' || e.id.startsWith('born.')))
  )
    return 'That world is protected.'
  return ''
}

export function useSortie(mind: Source) {
  const latest = useRef(mind)
  const running = useRef<Flight | null>(null)
  const [flight, display] = useState<Flight | null>(null)
  const [tape, record] = useState<Encounter>()
  const [status, show] = useState('')
  useLayoutEffect(() => {
    latest.current = mind
    const f = running.current
    if (!f) return
    const id = f.task.owner.id
    if (
      mind.preview ||
      !mind.identities.some((i) => i.playerId === id && i.address === f.address) ||
      mind.tasks[id]
    )
      f.controller.abort()
  })
  useLayoutEffect(
    () => () => {
      running.current?.controller.abort()
      running.current = null
    },
    [],
  )
  function stop() {
    running.current?.task.cancel?.()
  }
  function start(actor: Player, planet: string, sight?: Sortie['sight'], duel?: Sortie['duel']) {
    const m = latest.current,
      id = actor.id,
      p = m.state.bodies[id]
    if (running.current || !p || p.fleetId !== actor.fleetId || p.planetId !== actor.planetId) return false
    const reason = unavailable(m, p, planet)
    if (reason) {
      show(reason)
      return false
    }
    const controller = new AbortController()
    const task: Task = {
      owner: { id, name: p.name, planetId: p.planetId },
      name: 'Raiding ' + planet,
      attempts: 0,
      cancel: () => {
        if (running.current?.controller === controller) {
          controller.abort()
          show('Stopping. Check the fleet before giving another order.')
        }
      },
    }
    const f: Flight = { controller, planet, task, address: m.identities.find((i) => i.playerId === id)!.address }
    running.current = f
    display(f)
    const stamp = Date.now()
    let sequence = 0
    const session: Encounter = { started: stamp, id, world: planet, invited: !!duel, beats: [] }
    record(session)
    function observe(step: Report) {
      if (running.current !== f) return
      const at = Date.now()
      record((t) => (t && t.started === stamp ? append(t, step, at) : t))
    }
    show(place(p) + ' · Checking the approach to ' + planet + '.')
    function report(label: string, detail: string, height: number) {
      if (running.current !== f) return
      const current = latest.current
      show(place(p) + ' · ' + detail)
      if (label === 'Waiting') return
      current.save({
        id: label === 'Raid won' ? 'raid.' + id + '.' + height : 'sortie.' + id + '.' + stamp + '.' + ++sequence,
        playerId: id,
        planetId: planet,
        structId: '',
        label,
        detail,
        height,
        time: new Date().toISOString(),
      })
      current.refresh(id)
      if (label !== 'Sortie') current.notify(place(p) + ' · ' + detail)
    }
    // Read current affiliations on each safety check, including after a
    // player marks the destination friendly during the approach.
    void sortie({
      actor: p,
      planet,
      sight: sight && { ...sight },
      duel,
      signal: controller.signal,
      get linked() {
        return latest.current.identities
      },
      get memories() {
        const protections = latest.current.protection()
        if (!protections) throw Error('I cannot read my protections.')
        return protections
      },
      observe,
      notify: report,
    })
      .catch((error: unknown) => {
        observe({ phase: 'stall' })
        const message = controller.signal.aborted
          ? 'Sortie stopped. Check any fleet still away.'
          : error instanceof SortieHold
            ? error.message
            : orderError(error)
        if (latest.current.identities.some((i) => i.address === f.address && i.playerId === id))
          report('Sortie interrupted', message, latest.current.state.height)
      })
      .finally(() => {
        if (running.current === f) {
          running.current = null
          display(null)
        }
      })
    return true
  }
  const activeId = flight?.task.owner.id
  const tasks = flight ? { ...mind.tasks, [flight.task.owner.id]: flight.task } : mind.tasks
  const visible = !mind.preview && mind.identities.some((i) => i.playerId === tape?.id)
  return { tasks, activeId, tape: visible ? tape : undefined, planet: flight?.planet, status, start, stop }
}

export function SortieView() {
  const m = useMind()
  const { sortie: s } = m
  const [expanded, toggle] = useState(!!s.activeId)
  const [selection, pick] = useState(s.activeId ?? '')
  const [world, target] = useState('')
  const candidates = m.bodies.filter((p) => m.identities.some((i) => i.playerId === p.id))
  if (m.preview || !m.identities.length) return null
  const id = s.activeId || selection
  const p = m.state.bodies[id]
  const fleet = m.campaign.fleets[id]
  const planet = s.planet ?? world.trim()
  const reason = !p
    ? 'Choose a linked fleet.'
    : fleet?.enabled || fleet?.phase === 'scouting'
      ? 'End this patrol or sweep first.'
      : m.duties.plans[id]?.enabled
        ? 'End this production duty first.'
        : unavailable(m, p, planet)
  return (
    <details className="single-sortie" open={expanded} onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>
        Guarded sortie <span>{s.activeId ? 'In flight · ' + planet : 'One world · one visit'}</span>
      </summary>
      <p>
        Release one fleet from the chorus. I will challenge a lone land Command Ship at shield 25, fire up to
        three artillery volleys and try to seize ore. I avoid allies, escorts and cannons. I can lose the fleet.
      </p>
      <div className="sortie-line">
        <label>
          Sortie fleet
          <select
            disabled={!!s.activeId}
            value={id}
            onChange={(e) => {
              pick(e.target.value)
              target('')
            }}
          >
            <option value="">Choose a fleet</option>
            {candidates.map((body) => (
              <option key={body.id} value={body.id}>
                {place(body)} · {body.id} · {escortStatus(body) || 'Artillery ready'}
              </option>
            ))}
          </select>
        </label>
        <label>
          Rival planet
          <input
            disabled={!!s.activeId}
            value={s.planet ?? world}
            placeholder="2-…"
            autoComplete="off"
            onChange={(e) => target(e.target.value)}
          />
        </label>
        {s.activeId ? (
          <button className="secondary" onClick={s.stop}>
            Stop sortie
          </button>
        ) : (
          <button
            className="primary"
            disabled={!!reason}
            onClick={() => {
              if (!p || reason || unavailable(m, p, planet)) return
              m.conductor.release(p.id)
              target('')
              s.start(p, planet)
            }}
          >
            Raid once
          </button>
        )}
      </div>
      {!s.activeId && reason && <p>{reason}</p>}
      {s.status && (
        <p className="sortie-report" role="status">
          {s.status}
        </p>
      )}
      <p>Stopping ends unsent orders. A fleet still away needs a recall.</p>
    </details>
  )
}
