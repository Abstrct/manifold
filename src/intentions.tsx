import { useState, useEffect } from 'react'
import {
  Activity,
  Boxes,
  ScanEye,
  Hammer,
  Orbit,
  Zap,
  Cpu,
  Radio,
  Globe2,
  Ship,
  Waves,
  type LucideIcon,
} from 'lucide-react'
import { useMind, Row, place, bodyColor, num, status, Readout, Label, type Mind } from './model'
import { type Player, readPlayer } from './network'
import { directive, useDesigns, type Designs, type FormationOrder } from './formation'
import { condition } from './energy'
import { extractionHold } from './last-ore'
import type { Rig } from './energy-path'
import { readPledges, reserveFor, dutyFor } from './collective'

export type Item = [string, LucideIcon, () => void, string?, boolean?]
interface Action {
  title: string
  description: string
  icon: LucideIcon
  order: FormationOrder
  rig?: Rig
}

// A group intention fans out to eligible independent bodies only. Movement,
// fuel consumption, abandonment and combat always require one specific target.
function ready(p: Player): Action[] {
  const actions: Action[] = []
  if (!p.planetId)
    return [
      { title: 'Explore a world', description: 'Exploring a world', icon: Globe2, order: { kind: 'explore' } },
    ]
  for (const u of p.structs) {
    if (p.visitor || !u.built || u.hp <= 0 || u.locationId !== p.planetId || (u.type !== 14 && u.type !== 15))
      continue
    const mine = u.type === 14
    if (mine && extractionHold(p)) continue
    if ((mine ? p.mine : p.refine).solvedToday || !(mine ? p.planetOre : p.ore)) continue
    if (!u.online) {
      actions.push({
        title: 'Activate ' + u.name,
        rig: mine ? 'mine' : 'refine',
        description: 'Activating ' + u.name,
        icon: Zap,
        order: { kind: 'activate', structId: u.id },
      })
    } else if (p.capacity >= p.load) {
      actions.push({
        title: mine ? 'Mine ore' : 'Refine ore',
        rig: mine ? 'mine' : 'refine',
        description: mine ? 'Extracting ore' : 'Refining ore',
        icon: Cpu,
        order: { kind: mine ? 'mine' : 'refine', structId: u.id },
      })
    }
  }
  return actions
}

// A collective instruction must never displace a narrower standing order.
// Re-read local pledges on activation in case another tab reserved a rig's power.
export function partition(
  m: Mind,
  group: { p: Player; action: Action }[],
  pledges = readPledges(),
  heldByPlan?: (id: string, a: Action) => string,
) {
  const first = group[0].action
  const ready: typeof group = []
  const held: { id: string; place: string; planetId: string; reason: string }[] = []
  for (const { playerId: id } of m.identities) {
    const p = m.bodies.find((b) => b.id === id)
    const candidate = group.find((item) => item.p.id === id)
    const occupied =
      !p || m.state.bodyStatus[id] !== 'live'
        ? 'Out of reach.'
        : m.tasks[id]
          ? 'Already working.'
          : m.campaign.fleets[id]?.enabled
            ? 'Patrol active.'
            : m.duties.plans[id]?.enabled
              ? 'On production duty.'
              : !first.rig
                ? p.planetId
                  ? 'Already settled.'
                  : dutyFor(pledges, id)
                    ? 'Fleet promised.'
                    : ''
                : !p.powerVerified
                  ? 'Waiting for a power reading.'
                  : heldByPlan && candidate
                    ? ''
                    : condition(p, first.rig, reserveFor(pledges, id))
    const reason = occupied || (candidate && heldByPlan?.(id, candidate.action))
    if (!reason && candidate) ready.push(candidate)
    else
      held.push({
        id,
        place: p ? place(p) : id,
        planetId: p?.planetId || '',
        reason:
          reason || (first.order.kind === 'activate' ? 'Already active or damaged.' : 'Rig dormant or damaged.'),
      })
  }
  return { ready, held }
}
export function intentions(m: Mind, types: Designs): Item[] {
  const entries: Item[] = []
  const groups = new Map<string, { p: Player; action: Action }[]>()
  for (const p of m.bodies) {
    const t = m.tasks[p.id]
    if (t?.cancel) {
      entries.push([
        'Stop ' + t.name,
        Activity,
        () => {
          t.cancel?.()
          m.open(null)
        },
        place(p) + ' · ' + p.name,
      ])
    }
    if (!m.identity || t || m.state.bodyStatus[p.id] !== 'live') continue
    for (const action of ready(p)) {
      const group = groups.get(action.title) || []
      if (!group.some((x) => x.p.id === p.id)) group.push({ p, action })
      groups.set(action.title, group)
    }
  }
  for (const [title, group] of groups) {
    const heldByPlan = (id: string, a: Action) =>
      directive(m, id, a.order, types, undefined, { preserve: true }).view.hold
    const subset = partition(m, group, undefined, heldByPlan)
    if (subset.ready.length > 1)
      entries.push([
        title + ' · All ' + subset.ready.length,
        Waves,
        () => {
          const { ready, held } = partition(m, subset.ready, undefined, heldByPlan)
          const now = new Date()
          for (const hold of held)
            m.save({
              id: 'own-hold-' + hold.id + '-' + now.getTime(),
              label: 'Order held · ' + title,
              detail: hold.reason,
              playerId: hold.id,
              planetId: hold.planetId,
              structId: '',
              time: now.toISOString(),
              height: m.state.height,
            })
          for (const { p, action: a } of ready)
            directive(m, p.id, a.order, types, undefined, { preserve: true }).issue(a.description)
          m.notify(ready.length + ' directed.' + (held.length ? ' ' + held.length + ' held · see Memory.' : ''))
        },
        [
          subset.ready.map(({ p }) => place(p)).join(' + '),
          ...subset.held.map((h) => h.place + ' held · ' + h.reason),
        ].join(' / '),
      ])
    for (const { p, action: a } of group) {
      const d = directive(m, p.id, a.order, types)
      entries.push([
        a.title,
        a.icon,
        () => d.issue(a.description),
        place(p) + ' · ' + p.name + ' · ' + d.detail,
        d.disabled,
      ])
    }
  }
  for (const p of m.bodies) {
    const detail = place(p) + ' · ' + p.name
    if (m.identity && p.planetOre && !p.structs.some((u) => u.type === 14))
      entries.push(['Build an extractor', Hammer, () => m.direct(p.id, { build: 14 }), detail])
    entries.push(['Sense ' + place(p), Orbit, () => m.direct(p.id, 'body'), p.name + ' · ' + num(p.load) + ' W'])
  }
  return entries
}

export function bodyLinks(m: Mind, types: Designs): Item[] {
  return m.bodies.flatMap((p) => {
    const detail = place(p) + ' · ' + p.name
    const list: Item[] = []
    if (m.identity)
      list.push(
        ['Build a Struct', Hammer, () => m.direct(p.id, 'build'), detail],
        ['Direct fleet', Ship, () => m.direct(p.id, 'route'), detail],
        ['Scout worlds', ScanEye, () => m.direct(p.id, 'recon'), detail],
        ['Listen to transmissions', Radio, () => m.direct(p.id, 'transmissions'), detail],
      )
    if (p.planetId)
      list.push([
        'Inspect ' + place(p),
        Orbit,
        () => m.direct(p.id, { planet: p.planetId }),
        p.name + ' · ' + p.planetId,
      ])
    for (const unit of p.structs) {
      list.push([
        unit.name,
        Boxes,
        () => m.direct(p.id, { unit }),
        detail + ' · ' + unit.id + ' · ' + status(unit),
      ])
      if (m.identity && !unit.built && !m.assembly.frames.some((f) => f.id === unit.id)) {
        const d = directive(m, p.id, { kind: 'completeBuild', structId: unit.id }, types)
        list.push([
          'Finish ' + unit.name,
          Hammer,
          () => d.issue('Finishing ' + unit.name),
          detail + ' · ' + d.detail,
          d.disabled,
        ])
      }
    }
    return list
  })
}
export function BodySense({ trace }: { trace?: string }) {
  const m = useMind()
  const { state, open, task, own, preview, assembly, distributed, refresh } = m
  const { types } = useDesigns(own && !preview && !trace)
  const [foreign, receive] = useState<Player | null>()
  useEffect(() => {
    if (!trace) return
    let live = true
    readPlayer(trace)
      .then((p) => {
        if (live) receive(p)
      })
      .catch(() => {
        if (live) receive(null)
      })
    return () => {
      live = false
    }
  }, [trace])
  const p = trace ? foreign : state.player
  if (!p) return <p className="notice">{p === null ? 'I lost that signal.' : 'Listening…'}</p>
  const inReach = own && !trace
  const current = state.bodyStatus[p.id] === 'live'
  const here = assembly.frames.filter((f) => f.owner.id === p.id)
  return (
    <>
      <div className="eyebrow" style={{ color: bodyColor(p.id) }}>
        <Orbit size={16} />
        {trace
          ? 'Distant signal'
          : preview
            ? 'Observed signal'
            : p.planetId
              ? 'Sector ' + p.sector
              : 'In transit'}
      </div>
      <h2>{place(p)}</h2>
      <div className="quiet">
        {p.name} · {p.id}
      </div>
      <Readout name="Charge" value={num(Math.min(100, p.charge * 20)) + '%'} />
      <Readout name="Demand" value={num(p.load) + ' / ' + num(p.capacity) + ' W'} icon={Zap} />
      <Readout name="Stored ore" value={num(p.ore)} />
      {p.planetId && (
        <Row
          title="Sense the surface"
          icon={Globe2}
          detail={p.planetOre + ' ore · ' + p.shield + ' shield'}
          action={() => open({ planet: p.planetId })}
        />
      )}
      {inReach &&
        (!current ? (
          <Row title="Reach again" action={() => refresh(p.id)} />
        ) : (
          <>
            <Label>Directives</Label>
            {task ? (
              <Row
                icon={Activity}
                title={task.name}
                detail={task.attempts ? num(task.attempts) + ' iterations' : 'In progress'}
                disabled={!task.cancel}
                action={() => task.cancel?.()}
              >
                {task.cancel && <span>Stop</span>}
              </Row>
            ) : (
              ready(p).map((a) => {
                const d = directive(m, p.id, a.order, types)
                return (
                  <Row
                    title={a.title}
                    key={a.title}
                    icon={a.icon}
                    disabled={d.disabled}
                    detail={d.detail}
                    action={() => d.issue(a.description)}
                  />
                )
              })
            )}
            {here.map((f) => (
              <Row
                key={f.id}
                title={'Assembling ' + f.name}
                detail={Math.max(0, f.ready - state.height) + ' cycles left'}
                action={() => assembly.pause(f.id)}
              >
                <span>Pause</span>
              </Row>
            ))}
            {p.planetId && <Row title="Build a Struct" icon={Hammer} action={() => open('build')} />}
            {p.fleetId && <Row title="Direct fleet" icon={Ship} action={() => open('route')} />}
            <Row title="System vitals" icon={Activity} action={() => open('vitals')} />
            {distributed && (
              <Row title="Listen through this guild" icon={Radio} action={() => open('transmissions')} />
            )}
          </>
        ))}
      {!!p.structs.length && <Label>Linked Structs</Label>}
      {p.structs.map((unit) => (
        <Row
          key={unit.id}
          icon={Boxes}
          title={unit.name}
          detail={status(unit) + ' · ' + unit.hp + '/' + unit.maxHp + ' HP'}
          action={() => open({ unit })}
        />
      ))}
      {preview && <Row icon={Waves} title="Awaken a mind" action={() => open('identity')} />}
    </>
  )
}
