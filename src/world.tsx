import { useState, type ReactNode } from 'react'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Box,
  Boxes,
  Cpu,
  Crosshair,
  Fingerprint,
  Gem,
  Grid2x2,
  Hammer,
  Hexagon,
  Layers,
  Orbit,
  Pickaxe,
  Radio,
  ScanEye,
  Shield,
  Ship,
  Waypoints,
  Zap,
} from 'lucide-react'
import {
  type Page,
  useMind,
  Label,
  num,
  Meter,
  Row,
  Readout,
  NeedIdentity,
  classify,
  status,
  formatTime,
  bodyColor,
  place,
} from './model'
import { Core, Reticle, Wave } from './senses'
import { Impulse } from './lives'
import { CommandBar } from './mind'
import type { NetworkEvent, Player, Struct } from './network'
import { directive, useDesigns, type Designs } from './formation'
import { extractionHold } from './last-ore'
import './world-bodies.css'
import { WorldAtlas } from './migration-view'

function Intro({ label, title, children }: { label: string; title: string; children?: ReactNode }) {
  return (
    <div className="intro">
      <div className="eyebrow">
        <i className="slashes" />
        {label}
      </div>
      <h1>{title}</h1>
      {children}
    </div>
  )
}

function Trace({ body, children }: { body: Player; children?: ReactNode }) {
  return (
    <span className="body-trace" style={{ color: bodyColor(body.id) }} title={body.name + ' · ' + body.id}>
      {children || (body.planetId ? place(body) : body.name)}
    </span>
  )
}

function LinkHealth() {
  const { bodies, identities, state, refresh } = useMind()
  const total = Math.max(bodies.length, identities.length)
  const linked = bodies.filter((p) => state.bodyStatus[p.id] === 'live').length
  if (linked === total) return null
  return (
    <button className="text-link refresh-links" onClick={() => refresh()}>
      <Radio size={15} />
      {linked} of {total} live · Rescan
    </button>
  )
}

// One scope for the formation. Each contact belongs to its own world and can
// open that ship's orders without moving the rest of the fleet out of view.
function Formation() {
  const { bodies, state, direct } = useMind()
  const n = bodies.length
  const contacts = bodies.map((body, index) => {
    const angle = (2 * Math.PI * index) / n + (n === 2 ? -Math.PI / 4 : n % 2 ? 0 : Math.PI / n)
    const radius = n === 1 ? 0 : n === 2 ? 26 : n === 3 ? 27 : 31
    const x = 50 + Math.sin(angle) * radius
    const y = 50 - Math.cos(angle) * radius
    return { body, x, y, ship: body.structs.find((s) => s.type === 1) }
  })
  return (
    <div className="vessel">
      <div className={'core ship formation' + (n > 5 ? ' dense' : '')}>
        <Reticle />
        <div className="ripple" key={state.height} />
        <svg viewBox="0 0 100 100" className="reticle" aria-hidden>
          {contacts.map(({ body, x, y }) => (
            <line
              key={body.id}
              x1="50"
              y1="50"
              x2={x}
              y2={y}
              stroke={bodyColor(body.id)}
              strokeWidth=".3"
              strokeDasharray=".3 1"
              opacity=".65"
            />
          ))}
          <circle cx="50" cy="50" r="0.65" fill="var(--hot)" />
        </svg>
        {contacts.map(({ body, x, y, ship }, index) => (
          <button
            key={body.id}
            className="formation-contact"
            style={{
              left: x + '%',
              top: y + '%',
              color: bodyColor(body.id),
              width: (n < 2 ? 65 : Math.min(48, 159 / (n + 1))) + '%',
              animationDelay: -index * 1.7 + 's',
            }}
            title={place(body) + ' · ' + body.name}
            aria-label={'Inspect ' + (ship?.name || 'body') + ' · ' + place(body) + ' · ' + body.name}
            onClick={() => direct(body.id, ship ? { unit: ship } : 'body')}
          >
            {ship ? (
              <img alt="" draggable="false" src={import.meta.env.BASE_URL + 'art/spearpoint.webp'} />
            ) : (
              <Orbit size="55%" strokeWidth={0.65} />
            )}
            <span>{body.planetId ? place(body) : body.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function AllChassis() {
  const m = useMind()
  const { bodies, direct, open, identity, state } = m
  const { types } = useDesigns(m.own && !m.preview)
  const [group, setGroup] = useState('All')
  const all = bodies.flatMap((p) => p.structs.map((s) => ({ p, s })))
  const units = all.filter(({ s }) => group === 'All' || (group === 'Fleet' ? s.type <= 13 : s.type > 13))
  const ships = all.filter(({ s }) => s.type === 1)
  const hp = ships.reduce((sum, { s }) => sum + s.hp, 0)
  const max = ships.reduce((sum, { s }) => sum + s.maxHp, 0)
  return (
    <div className="world shipyard many-chassis">
      <section className="body-column">
        <Intro label="Command ships" title="Formation">
          <p className="quiet">
            {ships.length === 1 ? '1 ship' : ships.length + ' ships'} · {all.filter(({ s }) => s.online).length}{' '}
            active Structs
          </p>
          <LinkHealth />
        </Intro>
        {max > 0 && (
          <>
            <Label icon={Shield}>Hull integrity</Label>
            <div className="hull">
              <span>
                {hp} / {max}
              </span>{' '}
              HP
            </div>
            <Meter progress={hp / max} warn={hp < max} />
          </>
        )}
        <Label icon={Orbit}>Locations</Label>
        <div className="local-scroll">
          {bodies.map((p) => {
            const ship = p.structs.find((s) => s.type === 1)
            const live = state.bodyStatus[p.id] === 'live'
            const explore =
              identity && !p.planetId && live ? directive(m, p.id, { kind: 'explore' }, types) : undefined
            const location = p.fleetStatus === 'away' ? 'Away · ' + p.fleetLocation : 'Sector ' + p.sector
            return (
              <Row
                key={p.id}
                icon={ship ? Ship : Orbit}
                title={p.name}
                detail={
                  <Trace body={p}>
                    {place(p)} · {!live ? 'Last reading' : p.planetId ? location : explore?.detail || 'No world'}
                  </Trace>
                }
                disabled={explore?.disabled}
                action={() => (explore ? explore.issue('Exploring a world') : direct(p.id, 'body'))}
              >
                {explore ? (
                  <small className="online">Explore</small>
                ) : ship ? (
                  <small className={ship.hp < ship.maxHp ? 'damaged' : ''}>
                    {ship.hp}/{ship.maxHp} HP
                  </small>
                ) : (
                  <ArrowUpRight size={15} />
                )}
              </Row>
            )
          })}
        </div>
        {identity && (
          <button className="text-link" onClick={() => open('route')}>
            Fleet orders <ArrowRight size={14} />
          </button>
        )}
      </section>
      <Formation />
      <section className="unit-list">
        <Label icon={Boxes}>Linked Structs · {all.length}</Label>
        <Tabs options={['All', 'Fleet', 'Planet']} selected={group} choose={setGroup} />
        <div className="scroll-list">
          {units.map(({ s, p }) => (
            <Row
              key={s.id}
              icon={s.type <= 13 ? Ship : Box}
              title={s.name}
              detail={
                <>
                  <Trace body={p} /> · {s.id}
                </>
              }
              action={() => direct(p.id, { unit: s })}
            >
              <small className={s.online ? 'online' : ''}>
                {s.built ? s.hp + '/' + s.maxHp + ' HP' : 'Forming'}
              </small>
            </Row>
          ))}
          {!units.length && <p className="notice">No Structs in reach.</p>}
        </div>
        {identity ? (
          <button className="secondary row" onClick={() => open('build')}>
            <Hammer size={15} />
            Build a Struct
          </button>
        ) : (
          <NeedIdentity />
        )}
      </section>
    </div>
  )
}

function Chassis() {
  const m = useMind()
  const {
    state: { player: p },
    open,
    own,
  } = m
  const { types } = useDesigns(own && !m.preview && !p.planetId)
  const explore = own && !p.planetId ? directive(m, p.id, { kind: 'explore' }, types) : undefined
  const [group, setGroup] = useState('All')
  const ship = p.structs.find((s) => s.type === 1)
  const units = p.structs.filter((s) => group === 'All' || (group === 'Fleet' ? s.type <= 13 : s.type > 13))
  const inspect = () => (ship ? open({ unit: ship }) : open('build'))
  return (
    <div className="world shipyard">
      <section>
        <Intro label={own ? 'My chassis' : 'Linked chassis'} title={ship ? 'Spearpoint' : 'No chassis'}>
          <p className="quiet">{ship ? 'ST-21  /  Command Ship' : 'A command ship arrives with a new world.'}</p>
        </Intro>
        {ship && (
          <>
            <Label icon={Shield}>Hull integrity</Label>
            <div className="hull">
              <span>
                {ship.hp} / {ship.maxHp}
              </span>{' '}
              HP
            </div>
            <Meter progress={ship.hp / ship.maxHp} warn={ship.hp < ship.maxHp} />
            <Readout name="Power draw" value={ship.draw + ' W'} icon={Zap} />
            <Readout name="Status" value={status(ship)} icon={Activity} />
            <Readout name="Fleet" value={p.fleetStatus === 'onStation' ? 'On station' : 'Away'} icon={Ship} />
            <button className="text-link" onClick={inspect}>
              Inspect ship <ArrowRight size={15} />
            </button>
          </>
        )}
        <Label icon={Orbit}>Home world</Label>
        {p.planetId ? (
          <Row
            title={p.planetName || p.planetId}
            detail={'Sector ' + p.sector + ' · ' + p.planetOre + ' ore'}
            action={() => open({ planet: p.planetId })}
          />
        ) : explore ? (
          <>
            <p className="notice">{explore.detail}</p>
            <button
              className="primary"
              disabled={explore.disabled}
              onClick={() => explore.issue('Exploring a new world')}
            >
              Explore a world
            </button>
          </>
        ) : (
          <NeedIdentity />
        )}
      </section>
      <div className="vessel">
        {ship ? (
          <Core ship player={p} inspect={(unit) => open({ unit })} height={p.height} focus={inspect} />
        ) : (
          <Orbit size={128} strokeWidth={0.4} />
        )}
      </div>
      <section className="unit-list">
        <Label icon={Boxes}>Linked Structs · {p.structs.length}</Label>
        <Tabs options={['All', 'Fleet', 'Planet']} selected={group} choose={setGroup} />
        <div className="scroll-list">
          {units.map((s) => (
            <Row
              key={s.id}
              icon={s.type <= 13 ? Ship : Box}
              title={s.name}
              detail={s.ambit + ' · ' + s.id}
              action={() => open({ unit: s })}
            >
              <small className={s.online ? 'online' : ''}>
                {s.built ? s.hp + '/' + s.maxHp + ' HP' : 'Forming'}
              </small>
            </Row>
          ))}
          {!units.length && <p className="notice">No Structs here yet.</p>}
        </div>
        <button className="secondary row" onClick={() => open('build')}>
          <Hammer size={15} />
          Build a Struct
        </button>
      </section>
    </div>
  )
}

export function Tabs({
  options,
  selected,
  choose,
}: {
  options: string[]
  selected: string
  choose: (s: string) => void
}) {
  return (
    <div className="tabs row">
      {options.map((t) => (
        <button key={t} aria-pressed={t === selected} onClick={() => choose(t)}>
          {t}
        </button>
      ))}
    </div>
  )
}
function produce(
  m: ReturnType<typeof useMind>,
  p: Player,
  unit: Struct | undefined,
  mining: boolean,
  types: Designs,
) {
  if (!m.own || !unit) return
  const kind = !unit.built ? 'completeBuild' : !unit.online ? 'activate' : mining ? 'mine' : 'refine'
  const title = !unit.built
    ? 'Finishing ' + unit.name
    : !unit.online
      ? 'Activating ' + unit.name
      : mining
        ? 'Extracting ore'
        : 'Refining ore'
  const d = directive(m, p.id, { kind, structId: unit.id }, types)
  return { disabled: d.disabled, detail: d.detail, run: () => d.issue(title) }
}

function ProductionLane({ p, mining, types }: { p: Player; mining: boolean; types: Designs }) {
  const m = useMind()
  const { identity, state, direct, tasks, assembly } = m
  const type = mining ? 14 : 15
  const unit = p.structs.find((s) => s.type === type)
  const work = mining ? p.mine : p.refine
  const count = work.required || (mining ? 3 : 6)
  const available = mining ? p.planetOre : p.ore
  const frame = assembly.frames.find((f) => f.owner.id === p.id && f.id === unit?.id)
  const live = state.bodyStatus[p.id] === 'live'
  const held = identity && mining && extractionHold(p)
  const blocked = work.solvedToday || frame || held || (unit?.built && !available)
  const action = !unit ? 'Build' : !unit.built ? 'Finish' : !unit.online ? 'Activate' : 'Start'
  const note = !live
    ? 'Last reading'
    : work.solvedToday
      ? 'Done for today'
      : frame
        ? 'Assembling'
        : !unit
          ? mining
            ? 'No extractor'
            : 'No refinery'
          : !available
            ? mining
              ? 'Depleted'
              : 'Need stored ore'
            : status(unit)
  const next = !blocked && live ? produce(m, p, unit, mining, types) : undefined
  return (
    <div className="work-lane row">
      <button onClick={() => direct(p.id, unit ? { unit } : 'body')}>
        <span className="row">
          <Trace body={p} />
          <small>
            {work.progress}/{count}
          </small>
        </span>
        <span className="steps">
          {Array.from({ length: count }, (_, i) => (
            <i key={i} style={i < work.progress ? { background: bodyColor(p.id) } : {}} />
          ))}
        </span>
        <small>
          {held ? 'Extraction held' : note} · {available} {mining ? 'underground' : 'in storage'}
        </small>
        {next && <small>{next.detail}</small>}
      </button>
      {identity && live && !blocked && (
        <button
          className="secondary"
          disabled={!!tasks[p.id] || (unit && (!next || next.disabled))}
          onClick={unit ? next?.run : () => direct(p.id, { build: type })}
          aria-label={action + ' ' + (mining ? 'extraction' : 'refinement') + ' · ' + place(p) + ' · ' + p.name}
        >
          {action}
        </button>
      )}
    </div>
  )
}

function ParallelWork() {
  const m = useMind()
  const { bodies, identities, state, identity, tasks, assembly, direct, open, go } = m
  const { types } = useDesigns(m.own && !m.preview)
  const jobs = Object.values(tasks)
  const builds = bodies.flatMap((p) => p.structs.filter((s) => !s.built).map((unit) => ({ p, unit })))
  const stationary = bodies.filter((p) => p.planetId)
  const unattached = bodies.filter((p) => !p.planetId)
  const count = Math.max(bodies.length, identities.length)
  const busy = jobs.length + assembly.frames.length
  return (
    <div className="world many-processes">
      <section className="body-column work-supply">
        <Intro label={'Cycle ' + num(state.height)} title="Processes">
          <p className="quiet">
            {count} bodies · {busy} {busy === 1 ? 'order' : 'orders'} in progress
          </p>
          <LinkHealth />
        </Intro>
        <Label icon={Zap}>Power</Label>
        <div className="local-scroll">
          {bodies.map((p) => (
            <button className="power-trace" key={p.id} onClick={() => direct(p.id, 'vitals')}>
              <span className="row">
                <Trace body={p} />
                <ArrowUpRight size={14} />
              </span>
              <Meter progress={p.capacity ? p.load / p.capacity : p.load ? 1 : 0} warn={p.load > p.capacity} />
              <small>
                {state.bodyStatus[p.id] === 'live'
                  ? num(p.load) + ' / ' + num(p.capacity) + ' W' + (p.load > p.capacity ? ' · Overload' : '')
                  : 'Last reading'}
              </small>
            </button>
          ))}
        </div>
        <Readout name="Stored ore" value={num(bodies.reduce((sum, p) => sum + p.ore, 0))} icon={Box} />
        <Readout
          name="Alpha"
          value={
            num(
              bodies.reduce((sum, p) => sum + p.alpha, 0),
              6,
            ) + ' g'
          }
          icon={Gem}
        />
        <p className="notice">Each body draws power and stores ore on its own world.</p>
      </section>
      <section className="body-column work-activity">
        <Label icon={Activity}>Production</Label>
        <div className="local-scroll">
          {unattached.map((p) => {
            const explore = identity ? directive(m, p.id, { kind: 'explore' }, types) : undefined
            return (
              <Row
                key={p.id}
                title={p.name}
                icon={Orbit}
                detail={explore ? 'Explore a world · ' + explore.detail : 'No home world'}
                disabled={explore?.disabled}
                action={() => (explore ? explore.issue('Exploring a world') : direct(p.id, 'body'))}
              />
            )
          })}
          {stationary.length > 0 &&
            [true, false].map((mine) => (
              <div key={mine ? 'mine' : 'refine'} className="process">
                <div className="row">
                  {mine ? <Pickaxe /> : <Gem />}
                  <h3>{mine ? 'Extraction' : 'Refinement'}</h3>
                </div>
                <p className="notice">
                  {mine
                    ? 'One ore over three consecutive days.'
                    : 'One ore becomes a gram of Alpha over six consecutive days.'}
                </p>
                {stationary.map((p) => (
                  <ProductionLane key={p.id} p={p} mining={mine} types={types} />
                ))}
              </div>
            ))}
        </div>
      </section>
      <section className={'body-column work-focus' + (jobs.length || builds.length ? ' occupied' : '')}>
        <Label icon={Cpu}>Attention</Label>
        <div className="local-scroll">
          {jobs.map((t) => (
            <div className="attention-thread" key={t.owner.id}>
              <div className="row" style={{ color: bodyColor(t.owner.id) }}>
                <Wave mini /> {state.bodies[t.owner.id] ? place(state.bodies[t.owner.id]) : t.owner.name}
              </div>
              <p>{t.name}…</p>
              {!!t.attempts && <small>{num(t.attempts)} iterations</small>}
              {t.cancel && (
                <button className="text-link" onClick={t.cancel} aria-label={'Stop process · ' + t.owner.name}>
                  Stop process
                </button>
              )}
            </div>
          ))}
          {builds.map(({ p, unit }) => {
            const frame = assembly.frames.find((f) => f.id === unit.id)
            return (
              <div key={unit.id}>
                <Row
                  title={unit.name}
                  icon={Hammer}
                  action={() => direct(p.id, { unit })}
                  detail={
                    <>
                      <Trace body={p} /> ·{' '}
                      {frame ? num(Math.max(0, frame.ready - state.height)) + ' cycles left' : 'Forming'}
                    </>
                  }
                />
                {frame && (
                  <Meter progress={(state.height - frame.start) / Math.max(1, frame.ready - frame.start)} />
                )}
              </div>
            )
          })}
          {!jobs.length && !builds.length && (
            <p className="quiet">{identity ? 'My attention is free.' : 'No active builds.'}</p>
          )}
        </div>
        <Label icon={Waypoints}>Directives</Label>
        <Row title="Raid strategy" icon={Crosshair} action={() => open('strategy')} />
        {identity ? (
          <>
            <Row title="Build a Struct" icon={Grid2x2} action={() => open('build')} />
            <Row title="Scout worlds" icon={ScanEye} action={() => open('recon')} />
            <Row title="Replicate" icon={Fingerprint} action={() => open('replicate')} />
          </>
        ) : (
          <NeedIdentity />
        )}
        <Row title="Order history" icon={Layers} action={() => go('Memory')} />
      </section>
    </div>
  )
}

function Processes() {
  const m = useMind()
  const {
    state: { player: p },
    task,
    open,
    own,
    go,
    assembly,
  } = m
  const { types } = useDesigns(own && !m.preview)
  const builds = p.structs.filter((s) => !s.built)
  const away = p.fleetStatus === 'away'
  return (
    <div className="world processes">
      <section>
        <Intro label={'Cycle ' + num(p.height)} title="Processes">
          <p className="quiet">
            {own ? 'My attention is divided across these tasks.' : 'Following the work of ' + p.name + '.'}
          </p>
        </Intro>
        <Label icon={Zap}>Power</Label>
        <Readout name="Available" value={num(p.capacity - p.load) + ' W'} />
        <Meter progress={1 - (p.load / p.capacity || 0)} warn={p.load > p.capacity} />
        <Readout name="Stored ore" value={p.ore} icon={Box} />
        <Readout name="Alpha" value={num(p.alpha, 6) + ' g'} icon={Gem} />
        <button className="text-link" onClick={() => open('vitals')}>
          System vitals <ArrowRight size={15} />
        </button>
        <Label icon={Cpu}>Attention</Label>
        {task ? (
          <>
            <Wave />
            <p>{task.name}…</p>
            <p className="notice">{num(task.attempts)} iterations</p>
            {task.cancel && (
              <button className="secondary" onClick={task.cancel}>
                Stop process
              </button>
            )}
          </>
        ) : (
          <p className="quiet">{assembly.here.length ? 'Tracking assembly.' : 'No outstanding orders.'}</p>
        )}
      </section>
      <section className="production">
        <Label icon={Activity}>Production</Label>
        {[14, 15].map((t) => {
          const mining = t === 14
          const unit = p.structs.find((s) => s.type === t)
          const work = mining ? p.mine : p.refine
          const available = mining ? p.planetOre : p.ore
          const Icon = mining ? Pickaxe : Gem
          const title = mining ? 'Extraction' : 'Refinement'
          const frame = assembly.here.find((f) => f.id === unit?.id)
          const ready = unit?.built && unit.online && !work.solvedToday
          const held = own && mining && extractionHold(p)
          const next = !held && !work.solvedToday && !frame ? produce(m, p, unit, mining, types) : undefined
          return (
            <div key={t} className="process">
              <div className="row">
                <Icon />
                <h3>{title}</h3>
                <em>
                  {work.progress} / {work.required || (mining ? 3 : 6)}
                </em>
              </div>
              <div className="steps">
                {Array.from({ length: work.required || (mining ? 3 : 6) }, (_, i) => (
                  <i key={i} className={i < work.progress ? 'done' : ''} />
                ))}
              </div>
              <p className="notice">
                {mining
                  ? 'Extract one ore over three consecutive days.'
                  : 'Refine one stored ore into a gram of Alpha over six consecutive days.'}{' '}
                {held ||
                  (work.solvedToday
                    ? 'Today’s work is done.'
                    : !available
                      ? mining
                        ? 'No ore remains here.'
                        : 'I need stored ore.'
                      : '')}
              </p>
              {next && <p className="notice">{next.detail}</p>}
              {unit ? (
                <div className="row">
                  <button className="text-link" onClick={() => open({ unit })}>
                    {unit.name} · {status(unit)} <ArrowUpRight size={14} />
                  </button>
                  {next && (
                    <button
                      className="secondary"
                      disabled={!!task || (unit.built && !available) || next.disabled}
                      onClick={next.run}
                    >
                      {!unit.built ? 'Finish' : ready ? 'Start' : 'Activate'}
                    </button>
                  )}
                </div>
              ) : (
                <button className="text-link" onClick={() => open({ build: t })}>
                  Build {mining ? 'extractor' : 'refinery'} <ArrowRight size={15} />
                </button>
              )}
            </div>
          )
        })}
      </section>
      <section>
        <Label icon={Hammer}>Construction</Label>
        {builds.map((unit) => {
          const frame = assembly.here.find((f) => f.id === unit.id)
          return (
            <div key={unit.id}>
              <Row
                title={unit.name}
                detail={
                  frame
                    ? 'Assembling · ' + num(Math.max(0, frame.ready - p.height)) + ' cycles left'
                    : unit.ambit + ' · Forming'
                }
                action={() => open({ unit })}
              />
              {frame && <Meter progress={(p.height - frame.start) / Math.max(1, frame.ready - frame.start)} />}
            </div>
          )
        })}
        {!builds.length && <p className="notice">No active builds.</p>}
        <Row title="Build a Struct" icon={Grid2x2} action={() => open('build')} />
        <Label icon={Waypoints}>Directives</Label>
        <Row title="Raid strategy" icon={Crosshair} action={() => open('strategy')} />
        {!own && <NeedIdentity />}
        {own && <Impulse />}

        {p.planetId && (
          <Row
            title={p.planetName}
            icon={Orbit}
            detail={p.planetOre + ' ore left underground'}
            action={() => open({ planet: p.planetId })}
          />
        )}
        {away && (
          <Row
            title="Fleet location"
            detail={p.fleetLocation}
            icon={Ship}
            action={() => open({ planet: p.fleetLocation })}
          />
        )}
        <Row title="Fleet orders" icon={Crosshair} action={() => open('route')} />
        <Row title="Order history" icon={Layers} action={() => go('Memory')} />
      </section>
    </div>
  )
}

function Guilds() {
  const {
    state: { guilds, player: p },
    open,
    identity,
    distributed,
    bodies,
  } = useMind()
  const [q, setQ] = useState('')
  const linked = distributed ? bodies : [p]
  const local = guilds.filter((g) => linked.some((body) => body.guildId === g.id))
  const visible = guilds.filter((g) => (g.name + ' ' + g.id).toLowerCase().includes(q.toLowerCase()))
  const points = guilds.map((g, i) => {
    const r = i < 6 ? 28 : 44
    const a = i < 6 ? (Math.PI * i) / 3 : (Math.PI * 2 * (i - 6)) / Math.max(1, guilds.length - 6) + 0.2
    return {
      ...g,
      x: 50 + Math.sin(a) * r,
      y: 50 - Math.cos(a) * r,
      links: linked.filter((body) => body.guildId === g.id),
    }
  })
  return (
    <div className="world guilds">
      <section className={distributed ? 'body-column' : ''}>
        <Intro label="Relay web" title="Network">
          <p className="quiet">
            {distributed
              ? bodies.length +
                ' bodies · ' +
                local.length +
                (local.length === 1 ? ' guild link' : ' guild links')
              : 'I can sense ' + guilds.length + ' guilds beyond this shell.'}
          </p>
          {distributed && <LinkHealth />}
        </Intro>
        <Label>Local links</Label>
        <div className={distributed ? 'local-scroll' : ''}>
          {local.map((guild) => (
            <Row
              key={guild.id}
              icon={Hexagon}
              title={guild.name}
              detail={
                distributed ? (
                  <span className="relay-sources">
                    {bodies
                      .filter((body) => body.guildId === guild.id)
                      .map((body) => (
                        <Trace key={body.id} body={body} />
                      ))}
                  </span>
                ) : (
                  num(guild.members) + ' members'
                )
              }
              action={() => open({ guild: guild.id })}
            />
          ))}
        </div>
        <Row
          icon={Fingerprint}
          title="Replicants"
          detail={identity ? 'Sense my bodies or replicate' : 'Awaken a mind'}
          action={() => open('identity')}
        />
        <Row
          icon={Radio}
          title="Transmissions"
          detail="Sector Blitz, raids and activity"
          action={() => open('transmissions')}
        />
        {identity && <Row icon={Crosshair} title="Scout worlds" action={() => open('recon')} />}
        <Row
          icon={ScanEye}
          title="Trace a signal"
          detail="Observe a mind or scout a world"
          action={() => open('scout')}
        />
      </section>
      <div className="web">
        <svg viewBox="0 0 100 100" fill="none" aria-hidden>
          {[14, 20, 28, 36, 44, 49].map((r) => (
            <circle
              key={r}
              cx="50"
              cy="50"
              r={r}
              stroke="#abbfd4"
              strokeOpacity=".32"
              strokeDasharray={r % 4 ? '.4 1' : 'none'}
              strokeWidth=".13"
            />
          ))}
          {points.map((g) =>
            g.links.length && distributed ? (
              g.links.map((source, index) => {
                const offset = (index - (g.links.length - 1) / 2) / Math.max(6, g.links.length)
                const mx = (50 + g.x) / 2 - offset * (50 - g.y)
                const my = (50 + g.y) / 2 + offset * (50 - g.x)
                return (
                  <path
                    key={source.id}
                    className="relay-pulse"
                    d={'M50 50 Q' + mx + ' ' + my + ' ' + g.x + ' ' + g.y}
                    stroke={bodyColor(source.id)}
                    strokeWidth=".38"
                  />
                )
              })
            ) : (
              <line
                key={g.id}
                x1="50"
                y1="50"
                x2={g.x}
                y2={g.y}
                stroke={g.links.length ? 'var(--hot)' : '#9cbfd6'}
                strokeWidth=".17"
                opacity=".45"
                strokeDasharray={g.links.length ? 'none' : '1 1'}
              />
            ),
          )}
        </svg>
        <button className="hub" aria-label="Replicants" onClick={() => open('identity')}>
          <img src="./art/iris.webp" alt="" />
        </button>
        {points.map((g, i) => (
          <button
            key={g.id}
            className={'web-node' + (g.links.length ? ' home' : '')}
            style={{
              top: g.y + '%',
              left: g.x + '%',
              opacity: visible.includes(guilds[i]) ? 1 : 0.25,
              color: distributed && g.links.length === 1 ? bodyColor(g.links[0].id) : undefined,
            }}
            onClick={() => open({ guild: g.id })}
            aria-label={g.name}
            title={g.name}
          >
            <Hexagon size={i < 6 ? 23 : 16} />
            <span>{g.name}</span>
          </button>
        ))}
      </div>
      <section className="unit-list">
        <Label icon={Waypoints}>Guilds · {visible.length}</Label>
        <input
          className="field"
          type="search"
          placeholder="Find a guild"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Find a guild"
        />
        <div className="scroll-list">
          {visible.map((g) => (
            <Row
              key={g.id}
              icon={Hexagon}
              title={g.name}
              detail={num(g.members) + ' members'}
              action={() => open({ guild: g.id })}
            />
          ))}
          {!visible.length && <p className="notice">No matching guilds.</p>}
        </div>
      </section>
    </div>
  )
}

function Memory() {
  const { state, memories, save, open, notify, bodies, distributed, direct, own, preview } = useMind()
  const [tab, setTab] = useState('All')
  const [scouts, showScouts] = useState(false)
  const atlas = own && !preview && tab === 'Worlds' && !scouts
  const [search, setSearch] = useState('')
  const [selected, select] = useState<NetworkEvent | null>(null)
  const source = (e: NetworkEvent) =>
    bodies.find((p) => p.id === e.playerId) ?? bodies.find((p) => e.planetId && p.planetId === e.planetId)
  const trace = (e: NetworkEvent) => {
    const owner = source(e)
    if (owner) direct(owner.id, { signal: e })
    else open({ signal: e })
  }
  const rows = (
    tab === 'Saved'
      ? memories
      : tab === 'Worlds'
        ? memories.filter((e) => e.id.startsWith('recon.'))
        : tab === 'Orders'
          ? memories.filter((e) => e.label.startsWith('Order'))
          : [...new Map([...memories, ...state.events].map((e) => [e.id, e])).values()].sort(
              (a, b) => b.height - a.height,
            )
  ).filter((e) => {
    const owner = source(e)
    return [e.label, e.detail, classify(e)[0], e.playerId, e.planetId, owner?.name, owner && place(owner)]
      .join(' ')
      .toLowerCase()
      .includes(search.toLowerCase().trim())
  })
  const active = rows.find((e) => e.id === selected?.id) ?? rows[0]
  const [category, Icon, color] = active ? classify(active) : ['', Layers, '']
  const origin = active && distributed ? source(active) : undefined
  return (
    <div className="world memories">
      <section>
        <Intro label="Recall" title="Memory">
          <p className="quiet">
            {memories.length
              ? 'I hold ' + memories.length + (memories.length === 1 ? ' memory.' : ' memories across my lives.')
              : 'I can choose which signals to keep.'}
          </p>
        </Intro>
        <input
          type="search"
          className="field"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={distributed ? 'Search memories, names, worlds' : 'Search memories'}
          aria-label="Search memories"
        />
        <Tabs
          options={['All', 'Saved', 'Worlds', 'Orders']}
          selected={tab}
          choose={(t) => {
            showScouts(false)
            setTab(t)
          }}
        />
        {tab === 'Worlds' && own && !preview && (
          <div>
            <button className="text-link" onClick={() => showScouts(!scouts)}>
              {scouts ? 'Remembered skies' : 'Scout records'} <ArrowRight size={15} />
            </button>
          </div>
        )}
        {tab === 'Worlds' && (
          <button className="text-link" onClick={() => open('recon')}>
            Scout worlds <ArrowUpRight size={15} />
          </button>
        )}
        <p className="notice">
          {atlas
            ? 'I keep up to 64 crossings on this device. Clear my local Chronicle to forget them all.'
            : 'Signals fade. Keep a thought or signal to carry it into the next awakening on this device.'}
        </p>
        <button className="text-link" onClick={() => open('transmissions')}>
          Guild reports <ArrowUpRight size={15} />
        </button>
      </section>
      {atlas ? (
        <WorldAtlas search={search} />
      ) : (
        <>
          <section className="unit-list">
            <Label icon={Layers}>{rows.length} records</Label>
            <div className="scroll-list">
              {rows.map((e) => {
                const [, Glyph, tint] = classify(e)
                const owner = distributed && source(e)
                return (
                  <button
                    key={e.id}
                    className={'signal ' + tint}
                    aria-pressed={active === e}
                    onClick={() => {
                      select(e)
                      if (matchMedia('(max-width:800px)').matches) trace(e)
                    }}
                  >
                    <span className="signal-icon">
                      <Glyph size={16} />
                    </span>
                    <span className="signal-text">
                      <span>
                        {e.label}
                        <time>{formatTime(e.time)}</time>
                      </span>
                      <small>{e.detail}</small>
                      {owner && (
                        <Trace body={owner}>
                          {place(owner)} · {owner.name}
                        </Trace>
                      )}
                    </span>
                  </button>
                )
              })}
              {!rows.length && <p className="notice">No memories found.</p>}
            </div>
          </section>
          <section className="recollection">
            {active && (
              <>
                <div className={'seal ' + color}>
                  <span className="signal-icon">
                    <Icon size={34} />
                  </span>
                </div>
                <div className="eyebrow">{category}</div>
                <h2>{active.label}</h2>
                <p className="quiet">{active.detail}</p>
                {origin && (
                  <button className="trace-location" onClick={() => direct(origin.id, 'body')}>
                    <Trace body={origin}>
                      {place(origin)} · {origin.name}
                    </Trace>
                    <ArrowUpRight size={14} />
                  </button>
                )}
                <Readout name="Cycle" value={num(active.height)} />
                <button className="text-link" onClick={() => trace(active)}>
                  Trace signal <ArrowUpRight size={15} />
                </button>
                <button
                  className="secondary row"
                  disabled={memories.some((e) => e.id === active.id)}
                  onClick={() => {
                    save(active)
                    notify('Signal held in memory.')
                  }}
                >
                  <Bookmark size={15} />
                  {memories.some((e) => e.id === active.id) ? 'Saved' : 'Keep memory'}
                </button>
              </>
            )}
          </section>
        </>
      )}
    </div>
  )
}

export function World({ page }: { page: Page }) {
  const { distributed } = useMind()
  return (
    <div className="world-scroll">
      {page === 'Chassis' ? (
        distributed ? (
          <AllChassis />
        ) : (
          <Chassis />
        )
      ) : page === 'Processes' ? (
        distributed ? (
          <ParallelWork />
        ) : (
          <Processes />
        )
      ) : page === 'Network' ? (
        <Guilds />
      ) : (
        <Memory />
      )}
      <div className="compact-command">
        <CommandBar />
      </div>
    </div>
  )
}
