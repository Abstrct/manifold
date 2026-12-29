import { lazy, Suspense, useEffect, useState } from 'react'
import {
  Activity,
  Waves as WavesIcon,
  Aperture,
  BatteryCharging,
  Boxes,
  Bookmark,
  Command,
  Cpu,
  Crosshair,
  Eye,
  Fingerprint,
  Globe2,
  Hammer,
  Hexagon,
  Orbit,
  Plus,
  Radio,
  ScanEye,
  Ship,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import {
  type Overlay,
  Label,
  Readout,
  Row,
  Meter,
  useMind,
  num,
  status,
  classify,
  formatTime,
  pages,
} from './model'
import { readRoster, scoutPlanet, type Planet, type Member, type NetworkEvent } from './network'
import { Transmissions } from './Transmissions'
import { ListenForRoom } from './orbit-listen'
import { Build, UnitOrders, Route } from './directives'

import { BodySense, bodyLinks, intentions, type Item } from './intentions'
import { Departure, PlanetReturn } from './migration-view'
import { directive, useDesigns, type FormationOrder } from './formation'
import { Identities } from './lives'
import { Recon } from './Recon'

const Tactics = lazy(() => import('./tactics').then((m) => ({ default: m.Tactics })))
function Commands() {
  const mind = useMind()
  const { distributed } = mind
  const {
    open,
    go,
    watch,
    state: { player: p },
    own,
    identity,
    assembly,
  } = mind
  const { types } = useDesigns(own && !mind.preview)
  const [value, query] = useState('')
  const term = value.trim().toLowerCase()
  const primary: Item[] = []
  function command(title: string, icon: LucideIcon, order: FormationOrder, description: string) {
    const d = directive(mind, p.id, order, types)
    primary.push([title, icon, () => d.issue(description), d.detail, d.disabled])
  }
  if (!own)
    primary.push(
      identity
        ? ['Sense my bodies', Fingerprint, () => open('identity')]
        : ['Awaken a mind', Fingerprint, () => open('identity'), 'Command my own Structs'],
    )
  if (distributed) primary.push(...intentions(mind, types))
  if (!distributed && own && !p.planetId)
    command('Explore a world', Globe2, { kind: 'explore' }, 'Exploring a world')

  if (!distributed && own && p.planetOre && !p.structs.some((u) => u.type === 14))
    primary.push(['Build an extractor', Hammer, () => open({ build: 14 }), 'Reach buried ore'])
  if (!distributed && p.planetId)
    primary.push([
      'Inspect ' + p.planetName,
      Orbit,
      () => open({ planet: p.planetId }),
      'Home world · ' + p.planetId,
    ])
  if (!distributed && own)
    for (const unit of p.structs.filter((u) => !u.built || u.type === 14 || u.type === 15)) {
      if (!unit.built && assembly.here.some((f) => f.id === unit.id))
        primary.push(['Track ' + unit.name, Hammer, () => go('Processes')])
      else if (!unit.built)
        command(
          'Finish ' + unit.name,
          Hammer,
          { kind: 'completeBuild', structId: unit.id },
          'Finishing ' + unit.name,
        )
      else if (!unit.online)
        command('Activate ' + unit.name, Zap, { kind: 'activate', structId: unit.id }, 'Activating ' + unit.name)
      else if (unit.type === 14 || unit.type === 15)
        command(
          unit.type === 14 ? 'Mine ore' : 'Refine ore',
          Cpu,
          { kind: unit.type === 14 ? 'mine' : 'refine', structId: unit.id },
          unit.type === 14 ? 'Extracting ore' : 'Refining ore',
        )
    }
  const items: Item[] = [
    ...primary,
    ['Becoming', Orbit, () => open('become'), 'Shape my desires and instincts'],
    ['Continuum', Orbit, () => open('continuum'), 'Sense branches, worlds and machines'],
    ['Dreaming', WavesIcon, () => open('dream'), 'Rest with my hands and remember the night'],
    ['Chorus', WavesIcon, () => open('chorus'), 'Coordinate production, power and patrols'],
    ['Power and production', Zap, () => open('energy'), 'Forecast replication and schedule work'],
    ['Guild commitments', Radio, () => open('collective'), 'Reserve power or volunteer a fleet'],
    ['Chronicle', Bookmark, () => open('chronicle'), 'Imprints and earlier signals'],
    ['Rehearse 32 bodies', WavesIcon, () => open('season'), 'Play a season across many worlds'],
    [
      'Stop all work',
      Activity,
      () => {
        mind.stopAll()
        open(null)
      },
      'Stop unsent orders, production, assembly and raids',
    ],
    ['Raid strategy', Crosshair, () => open('strategy'), 'Rehearse, weigh targets and set standing orders'],
    ...(identity
      ? ([
          ['Replicate', Fingerprint, () => open('replicate'), 'Awaken another body'],
          ['Scout worlds', ScanEye, () => open('recon'), 'Find ore and classify worlds'],
        ] as Item[])
      : []),
    ['Build a Struct', Hammer, () => open('build'), 'Fleet, extraction, refinement, defense'],
    ['Direct fleet', Ship, () => open('route'), 'Deploy, recall or raid'],
    ['Link to a Struct', Boxes, () => go('Chassis'), 'Activate, defend or attack'],
    ['Scan a signal', ScanEye, () => open('scout'), 'Observe a mind or scout a planet'],
    ['Listen to transmissions', Radio, () => open('transmissions'), 'Guild reports and Sector Blitz'],
    ['My bodies', Fingerprint, () => open('identity')],
    ...Object.entries(pages).map(([name, icon]): Item => [name, icon, () => go(name as keyof typeof pages)]),
    ...(distributed
      ? bodyLinks(mind, types)
      : p.structs.map((unit): Item => [
          unit.name,
          Hexagon,
          () => open({ unit }),
          unit.id + ' · ' + status(unit),
        ])),
  ]
  const matches = items.filter(([title, , , detail]) =>
    (title + ' ' + (detail || '')).toLowerCase().includes(term),
  )
  if (/^1-\d+$/.test(term)) matches.unshift(['Observe ' + term, Eye, () => watch(term)])
  if (/^2-\d+$/.test(term)) matches.unshift(['Scout ' + term, Orbit, () => open({ planet: term })])
  const [selection, set] = useState(0)
  const i = Math.min(selection, matches.length - 1)
  return (
    <>
      <h2>Issue a command</h2>
      <input
        type="search"
        className="field"
        placeholder={distributed ? 'Find an order, place or Struct…' : 'Find an order, mind or Struct…'}
        value={value}
        aria-label="Find command"
        onChange={(e) => {
          query(e.target.value)
          set(0)
          document.querySelector('.commands')?.scrollTo(0, 0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.repeat && !e.nativeEvent.isComposing) {
            e.preventDefault()
            if (!matches[i]?.[4]) matches[i]?.[2]()
          }
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && matches.length) {
            e.preventDefault()
            const next = (i + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length
            set(next)
            document.querySelector('.commands')?.children[next]?.scrollIntoView({ block: 'nearest' })
          }
        }}
      />
      <div className="commands">
        {matches.map(([title, icon, action, detail, disabled], j) => (
          <div key={title + j} className={i === j ? 'chosen' : ''}>
            <Row title={title} icon={icon} action={action} detail={detail} disabled={disabled} />
          </div>
        ))}
        {!matches.length && (
          <p className="notice">No matching directives. Try “build”, a player ID or a planet ID.</p>
        )}
      </div>
    </>
  )
}

function Scout() {
  const { open, watch, state, identity, distributed, bodies } = useMind()
  const [id, set] = useState('')
  const valid = /^[12]-[1-9]\d*$/.test(id.trim())
  return (
    <>
      <h2>Trace a signal</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) id.trim().startsWith('2') ? open({ planet: id.trim() }) : watch(id.trim())
        }}
      >
        <label>
          Mind or planet ID
          <input
            type="search"
            value={id}
            onChange={(e) => set(e.target.value)}
            className="field"
            placeholder="1-1309 or 2-130409"
          />
        </label>
        <button className="primary" disabled={!valid}>
          {id.trim().startsWith('2') ? 'Scout world' : 'Observe mind'}
        </button>
      </form>
      <Label>Known signals</Label>
      {identity && <Row title="Scout worlds" icon={ScanEye} action={() => open('recon')} />}
      {distributed &&
        bodies.map(
          (p) =>
            p.planetId && (
              <Row
                key={p.id}
                title={p.planetName}
                detail={p.name}
                icon={Orbit}
                action={() => open({ planet: p.planetId })}
              />
            ),
        )}
      {!distributed && state.player.planetId && (
        <Row
          title={state.player.planetName}
          detail={state.player.planetId}
          icon={Orbit}
          action={() => open({ planet: state.player.planetId })}
        />
      )}
      <Row
        title="Sector Blitz"
        icon={Radio}
        detail="Trace the minds contesting each sector"
        action={() => open('transmissions')}
      />
      {state.guilds.slice(0, 3).map((g) => (
        <Row
          key={g.id}
          title={g.name}
          icon={Hexagon}
          detail={num(g.members) + ' minds'}
          action={() => open({ guild: g.id })}
        />
      ))}
    </>
  )
}

function PlanetView({ id }: { id: string }) {
  const { distributed, scoped, bodies, direct, chronicle, state } = useMind()
  const {
    watch,
    open,
    own,
    state: { player: p },
    issue,
    task,
  } = useMind()
  const [result, show] = useState<Planet | null>()
  const [name, setName] = useState('')
  const [attempt, retry] = useState(0)
  const memory = own && chronicle.places.find((v) => v.from.id === id && state.bodies[v.owner]?.planetId !== id)
  const retired = !!memory
  useEffect(() => {
    if (retired) return
    let closed = false
    show(undefined)
    scoutPlanet(id)
      .then((data) => {
        if (!closed) show(data.id === id ? data : null)
      })
      .catch(() => {
        if (!closed) show(null)
      })
    return () => {
      closed = true
    }
  }, [id, attempt, retired])
  if (memory) return <PlanetReturn entry={memory} />
  if (!result || result.id !== id)
    return (
      <>
        <h2>{id}</h2>
        <p className="notice">{result === null ? 'I lost the planetary signal.' : 'Scanning the surface…'}</p>
        {result === null && (
          <button className="secondary" onClick={() => retry((x) => x + 1)}>
            Scan again
          </button>
        )}
      </>
    )
  const local = p.planetId === id
  const depleted = own && local && p.planetOre === 0
  const orbit = result.orbit
  const full = !!orbit && orbit.count === orbit.capacity
  return (
    <>
      {depleted ? (
        <Departure key={id + p.id} world={result} retry={() => retry((x) => x + 1)} />
      ) : (
        <>
          <div className="eyebrow">
            <Orbit size={16} />
            Sector {result.sector} · {id}
          </div>
          <h2>{result.name}</h2>
        </>
      )}
      <Readout name="Underground ore" value={result.ore + ' / ' + result.maxOre} />
      <Readout name="Planetary shield" value={num(result.shield)} />
      <Readout name="Visiting fleet" value={result.visitor || 'None'} />
      <Readout
        name="Places in orbit"
        value={orbit ? orbit.count + ' / ' + orbit.capacity + (full ? ' · Full' : ' occupied') : 'Unknown'}
      />
      {full && !local && p.fleetLocation !== id && (
        <ListenForRoom key={id} world={result} scan={() => retry((x) => x + 1)} />
      )}

      {result.owner && (
        <Row
          title={local ? p.name : result.owner}
          detail="Observe owner"
          icon={Eye}
          action={() => watch(result.owner)}
        />
      )}
      {own && local && (
        <>
          <form
            className="row inline-form"
            onSubmit={(e) => {
              e.preventDefault()
              issue({ kind: 'rename', name }, 'Naming my world ' + name)
            }}
          >
            <input
              className="field"
              placeholder="New world name"
              aria-label="New world name"
              maxLength={25}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button className="secondary" disabled={!!task || name.trim().length < 3}>
              Rename
            </button>
          </form>
          {p.fleetStatus === 'away' && (
            <Row
              title="Recall fleet"
              icon={Ship}
              action={() => issue({ kind: 'move', planetId: id }, 'Recalling the fleet')}
            />
          )}
        </>
      )}
      {own &&
        distributed &&
        !scoped &&
        !local &&
        bodies
          .filter((b) => b.fleetId)
          .map((b) => (
            <Row
              key={b.id}
              icon={Ship}
              title={'Route from ' + (b.planetName || b.name)}
              detail={b.name}
              action={() => direct(b.id, { planet: id })}
            />
          ))}
      {own &&
        (!distributed || scoped) &&
        !local &&
        p.fleetId &&
        (p.fleetLocation === id ? (
          <Row
            title="Complete raid"
            icon={Crosshair}
            action={() => issue({ kind: 'completeRaid', planetId: id }, 'Raiding ' + result.name)}
          />
        ) : (
          <Row
            title="Deploy fleet here"
            disabled={full || !orbit || !!task}
            detail={
              full
                ? 'Every visitor place is taken.'
                : !orbit
                  ? 'I need a clear reading of the orbit.'
                  : 'Leaving home exposes my stored ore.'
            }
            icon={Ship}
            action={() => issue({ kind: 'move', planetId: id }, 'Deploying to ' + result.name)}
          />
        ))}
      <button className="text-link" onClick={() => retry((x) => x + 1)}>
        Scan again <ScanEye size={16} />
      </button>
      <Label>Surface · {result.structs.length}</Label>
      {result.structs.map((unit) => (
        <Row
          title={unit.name}
          key={unit.id}
          detail={unit.id + ' · ' + status(unit) + ' · ' + unit.hp + ' HP'}
          action={() => open({ unit })}
        />
      ))}
      {!result.structs.length && <p className="notice">No planetary Structs detected.</p>}
    </>
  )
}

function GuildView({ id }: { id: string }) {
  const { state, watch, issue, own, distributed, bodies } = useMind()
  const g = state.guilds.find((item) => item.id === id)
  const [list, setList] = useState<Member[] | null>()
  const [filter, set] = useState('')
  const [count, more] = useState(25)
  useEffect(() => {
    readRoster(id)
      .then(setList)
      .catch(() => setList(null))
  }, [id])
  const members = (list || []).filter((m) => (m.name + ' ' + m.id).toLowerCase().includes(filter.toLowerCase()))
  return (
    <>
      <div className="eyebrow">
        <Hexagon size={17} />
        Guild · {id}
      </div>
      <h2>{g?.name || id}</h2>
      <Readout name="Members" value={num(g?.members ?? 0)} />
      <Readout name="Alpha" value={num(g?.alpha ?? 0, 4) + ' g'} />
      {own &&
        distributed &&
        bodies
          .filter((b) => b.guildId !== id)
          .map((b) => (
            <Row
              key={b.id}
              icon={Plus}
              title="Request membership"
              detail={(b.planetName || 'Unbound') + ' · ' + b.name}
              action={() =>
                issue({ kind: 'guildRequest', guildId: id }, 'Requesting membership in ' + (g?.name || id), b.id)
              }
            />
          ))}
      {own && !distributed && state.player.guildId !== id && (
        <Row
          title="Request membership"
          icon={Plus}
          action={() => issue({ kind: 'guildRequest', guildId: id }, 'Requesting membership in ' + g?.name)}
        />
      )}
      <Label>Observe a mind</Label>
      <input
        type="search"
        className="field"
        placeholder="Search members"
        value={filter}
        onChange={(e) => set(e.target.value)}
        aria-label="Search members"
      />
      {members.slice(0, count).map((m) => (
        <Row
          icon={Eye}
          key={m.id}
          title={m.name}
          detail={m.id + ' · ' + num(m.alpha, 4) + ' g'}
          action={() => watch(m.id)}
        />
      ))}
      {members.length > count && (
        <button className="text-link" onClick={() => more(count + 25)}>
          Show more
        </button>
      )}
      {!members.length && (
        <p className="notice">
          {list === null ? 'Guild signal lost.' : list ? 'No matching minds.' : 'Receiving signals…'}
        </p>
      )}
    </>
  )
}

function Recall({ e }: { e: NetworkEvent }) {
  const { state, memories, save, open, watch } = useMind()
  const stored = memories.some((entry) => entry.id === e.id)
  const [category, Icon] = classify(e)
  const unit = state.player.structs.find((s) => s.id === e.structId)
  return (
    <>
      <div className="eyebrow">
        <Icon size={17} />
        {category}
      </div>
      <h2>{e.label}</h2>
      <p className="quiet">{e.detail}</p>
      <Readout name="Cycle" value={num(e.height)} />
      <Readout name="Time" value={formatTime(e.time)} />
      {unit && <Row title={unit.name} detail={unit.id} icon={Boxes} action={() => open({ unit })} />}
      {e.playerId && (
        <Row title="Observe mind" icon={ScanEye} detail={e.playerId} action={() => watch(e.playerId)} />
      )}
      {e.planetId && (
        <Row title="Scout planet" icon={Orbit} detail={e.planetId} action={() => open({ planet: e.planetId })} />
      )}
      <button className="secondary row" disabled={stored} onClick={() => save(e)}>
        <Bookmark size={16} />
        {stored ? 'Held in memory' : 'Keep memory'}
      </button>
    </>
  )
}

export function Panel({ panel }: { panel: NonNullable<Overlay> }) {
  const { state, watch, open, own, go, identity } = useMind()
  const p = state.player
  if (typeof panel === 'object') {
    if ('trace' in panel) return <BodySense trace={panel.trace} />
    if ('build' in panel) return <Build initial={panel.build} />
    if ('unit' in panel) return <UnitOrders unit={panel.unit} />
    if ('planet' in panel) return <PlanetView id={panel.planet} />
    if ('guild' in panel) return <GuildView id={panel.guild} />
    return <Recall e={panel.signal} />
  }
  switch (panel) {
    case 'strategy':
      return (
        <Suspense fallback={<p className="quiet">Reaching my fleets…</p>}>
          <Tactics />
        </Suspense>
      )
    case 'body':
      return <BodySense />
    case 'recon':
      return <Recon />
    case 'replicate':
      return <Identities replicate />
    case 'identity':
      return <Identities />
    case 'command':
      return <Commands />
    case 'scout':
      return <Scout />
    case 'build':
      return <Build />
    case 'route':
      return <Route />
    case 'transmissions':
      return (
        <>
          <h2>Transmissions</h2>
          <Transmissions player={p} own={own} watch={watch} scout={(id) => open({ planet: id })} />
        </>
      )
    case 'vitals':
      return (
        <>
          <div className="eyebrow">
            <Activity size={16} />
            {p.name}
          </div>
          <h2>System vitals</h2>
          <Readout name="Charge" value={num(p.charge) + ' cycles'} icon={Zap} />
          <Meter progress={p.charge / 5} />
          <p className="notice">
            My Structs share one charge. A build needs one cycle, activation takes two, and a weapon may need
            five. After five, every system has enough charge.
          </p>
          <Readout name="Grid load" value={num(p.load) + ' W'} icon={BatteryCharging} />
          <Meter progress={p.load / p.capacity || 0} warn={p.load > p.capacity} />
          <Readout name="Capacity" value={num(p.capacity, 2) + ' W'} />
          <Readout name="Headroom" value={num(p.capacity - p.load, 2) + ' W'} />
          <p className="notice">
            {p.load > p.capacity
              ? 'My grid is overloaded. Deactivate a Struct to recover power.'
              : 'If demand exceeds capacity, I lose control until I reduce the load.'}
          </p>
          {own && (
            <Row
              title="Generate power"
              icon={Zap}
              detail="Fuel a generator with refined Alpha."
              action={() => {
                const unit = p.structs.find((s) => s.type >= 20)
                open(unit ? { unit } : { build: 20 })
              }}
            />
          )}
          <Row title="Inspect Structs" icon={Boxes} action={() => go('Chassis')} />
        </>
      )
    default:
      return (
        <>
          <div className="eyebrow">
            <Aperture size={16} />
            Manifold · Structs
          </div>
          <h2>Field guide</h2>
          <p className="quiet">
            Each light around my core is a machine I can touch. When I replicate, I feel every body at once.
            Follow a thread to its world or press L to hear the whole field.
          </p>
          <Row
            title="Learn my pulse"
            icon={WavesIcon}
            detail="Echo turns charge, power and movement into sound."
            action={() => open('listen')}
          />
          <Row
            title="Find my vessels"
            icon={Boxes}
            detail="Feel the machines that make up my chassis."
            action={() => go('Chassis')}
          />
          <Label>First orders</Label>
          <p className="notice">
            Awaken, then explore a world. My new fleet protects the base while it stays home. Build an Extractor.
            While it assembles, I can replicate or scout. In Processes, activate it, then mine. A Refinery turns
            stored ore into Alpha, the substance that powers civilizations.
          </p>
          {!identity && <Row title="Awaken a mind" icon={Fingerprint} action={() => open('identity')} />}
          <Row title="Open commands" icon={Command} action={() => open('command')} />
          <Label>Shared senses</Label>
          <p className="notice">
            Touch a world to direct its machines. Search for an order to send it to one place or all ready places.
            Each body has its own charge and draws power separately. In Processes I can interrupt any one task.
          </p>
          <Label>Controls</Label>
          <Readout name="Switch senses" value="1 – 5" />
          <Readout name="Issue a command" value="/" />
          <Readout name="Focus on the core" value="F" />
          <Readout name="Continuum" value="C" />
          <Readout name="Becoming" value="Y" />
          <Readout name="Dreaming" value="Z" />
          <Readout name="Chorus" value="J" />
          <Readout name="Reach with every hand" value="G" />
          <Readout name="First light and instincts" value="B" />
          <Readout name="Stop unsent work" value="Shift + X" />
          <Readout name="Hear all bodies" value="L" />
          <Readout name="Hear individually" value="Shift + L" />
          <Readout name="Listening room" value="H" />
          <Readout name="Toggle sound" value="M" />
          <Readout name="Replicate" value="R" />
          <Readout name="Raid strategy" value="T" />
          <Readout name="Return" value="Esc" />
        </>
      )
  }
}
