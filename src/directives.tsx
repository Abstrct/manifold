import { useEffect, useState } from 'react'
import { Box, Cpu, Hammer, Orbit, Power, Ship, Shield, Crosshair, Eye, Flag, Waypoints } from 'lucide-react'
import { generatorSource, readGeneratorSupply, type GeneratorSupply, type Player, type Struct } from './network'
import { checkPermission } from './orders/messages'
import { Label, Row, Readout, NeedIdentity, status, useMind, num } from './model'
import { usePledges } from './collective'
import {
  berth,
  commandEffects,
  designs,
  formation,
  generatorRate,
  issueFormation,
  useDesigns,
  type Forecast,
  type FormationOrder,
} from './formation'
import './formation.css'

type Ambit = 'land' | 'water' | 'air' | 'space'
const watts = (value: number) => num(value, 3) + ' W'

function useWorkshop() {
  const m = useMind()
  const p = m.state.player
  const pledges = usePledges()
  const { types, retry: reload } = useDesigns(m.own && !m.preview)
  function plan(order: FormationOrder, supply?: GeneratorSupply | null) {
    const forecast = formation(m, p.id, order, types, pledges, { supply })
    return {
      forecast,
      disabled: !forecast.consent,
      issue: (description: string) => issueFormation(m, order, description, types, pledges, undefined, supply),
    }
  }
  return {
    m,
    types,
    plan,
    retry() {
      reload()
      m.refresh(p.id)
    },
  }
}

// Only the open inspector needs these readings. A new hand, hull or load
// cannot briefly inherit the last forecast while waiting for its own.
function useGeneratorSupply(p: Player, u: Struct | undefined, rate?: number) {
  const [attempt, restart] = useState(0)
  const [last, setLast] = useState<{ key: string; value: GeneratorSupply | null }>()
  const key = u && rate ? JSON.stringify([generatorSource(p, u), rate, attempt]) : ''
  useEffect(() => {
    if (!key || !u || !rate) return
    let current = true,
      busy = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const read = async () => {
      clearTimeout(timer)
      if (busy || document.hidden) return
      busy = true
      const value = await readGeneratorSupply(p, u, rate).catch(() => null)
      busy = false
      if (!current) return
      setLast({ key, value })
      if (value) timer = setTimeout(read, 15_000)
    }
    document.addEventListener('visibilitychange', read)
    void read()
    return () => {
      current = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', read)
    }
  }, [key])
  return { supply: key === last?.key ? last.value : undefined, listen: () => restart((n) => n + 1) }
}

function FormationPreview({
  forecast: f,
  retry,
  action,
}: {
  forecast: Forecast
  retry: () => void
  action: string
}) {
  const m = useMind()
  const p = m.state.player
  const elsewhere = Object.values(m.tasks).filter((task) => task.owner.id !== p.id)
  const others = elsewhere[0]
  return (
    <>
      {f.available != null && f.after != null && (
        <div className="formation-sense">
          <div className="formation-line">
            <span>Spare now</span>
            <b>{watts(f.available)}</b>
          </div>
          {(!!f.reserve || !!f.promised || !!f.pending) && (
            <small>
              {[
                f.reserve && watts(f.reserve) + ' reserve',
                f.promised && watts(f.promised) + ' promised',
                f.pending && watts(f.pending) + ' for other frames',
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
          )}
          {(!!f.charge || f.during != null) && (
            <small>
              {f.during != null && f.draw != null && watts(f.draw) + ' frame'}
              {!!f.charge &&
                (f.during != null ? ' · ' : '') +
                  f.charge +
                  (f.charge === 1 ? ' cycle' : ' cycles') +
                  ' of charge' +
                  (p.charge >= f.charge ? ' ready' : ' needed')}
            </small>
          )}
          {f.during != null && <Margin label="While forming" value={f.during} scale={f.available} />}
          {f.lostSupply != null && f.draw != null && (
            <small aria-live="polite">
              Resting frees {watts(-f.draw)} of load and removes {watts(f.lostSupply)} from my supply.
            </small>
          )}
          <Margin label={action} value={f.after} scale={f.available} />
          {!f.hold && f.lostSupply != null && f.draw != null && f.after < -f.draw && (
            <small>I would need another {watts(-f.draw - f.after)} to wake it again.</small>
          )}
          {f.awake != null && <Margin label="If I wake it" value={f.awake} scale={f.available} />}
        </div>
      )}
      <div role="status">
        {f.hold && (
          <p className="notice problem">
            {f.hold}{' '}
            {f.retry && (
              <button className="text-link" type="button" onClick={retry}>
                Listen again
              </button>
            )}
          </p>
        )}
        {!f.hold && f.effect && <p className="notice formation-effect">{f.effect}</p>}
        {others && (
          <p className="notice formation-other">
            Elsewhere · {others.owner.name || others.owner.id} · {others.name}
            {elsewhere.length > 1 && ' · +' + (elsewhere.length - 1)}
          </p>
        )}
      </div>
    </>
  )
}

function Margin({ label, value, scale }: { label: string; value: number; scale: number }) {
  const amount = Math.max(0, Math.min(1, value / Math.max(1, value, scale)))
  return (
    <div className={'formation-line' + (value < 0 ? ' formation-short' : '')}>
      <span>{label}</span>
      <i aria-hidden="true">
        <i style={{ width: amount * 100 + '%' }} />
      </i>
      <b>{watts(value)}</b>
    </div>
  )
}

function ReachWhileBusy() {
  const m = useMind()
  if (m.identities.length !== 1 || !(m.task || m.assembly.here.length)) return null
  return (
    <Row
      title="Grow a second hand"
      icon={Waypoints}
      detail="Feel how the supply would divide."
      action={() => m.open('replicate')}
    />
  )
}

export function Build({ initial = 14 }: { initial?: number }) {
  const { m, types, plan, retry } = useWorkshop()
  const {
    state: { player: p },
    own,
    open,
  } = m
  const [choice, select] = useState(initial)
  const [typeId, title, terrains] = designs.find((d) => d[0] === choice) ?? designs[0]
  const [selection, set] = useState<Ambit>('land')
  const ambit = terrains.includes(selection) ? selection : terrains[0]
  const [preferred, choose] = useState(0)
  const fleet = typeId < 14
  const { slots: available, existing } = berth(p, typeId, ambit, types)
  const slot = available.includes(preferred) ? preferred : available[0]
  const build = plan(
    !p.planetId ? { kind: 'explore' } : { kind: 'build', typeId, ambit, slot: typeId === 1 ? 0 : slot },
  )
  const guard = p.structs.find((u) => u.type === 1 && u.locationId === p.fleetId)
  const missing = typeId !== 1 && (!guard || !guard.built || !guard.online || guard.hp <= 0)
  return (
    <>
      <div className="eyebrow">
        <Hammer size={17} />
        {fleet ? 'Fleet' : 'Planet'}
      </div>
      <h2>Build a Struct</h2>
      <label>
        Design
        <select
          aria-label="Design"
          className="field"
          value={typeId}
          onChange={(e) => {
            select(+e.target.value)
            choose(0)
          }}
        >
          {designs.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {p.planetId && !existing && (
        <>
          <div className="row equal">
            <label>
              Ambit
              <select className="field" value={ambit} onChange={(e) => set(e.target.value as Ambit)}>
                {terrains.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            {typeId !== 1 && (
              <label>
                Position
                <select className="field" value={slot ?? ''} onChange={(e) => choose(+e.target.value)}>
                  {available.length ? (
                    available.map((i) => (
                      <option key={i} value={i}>
                        Slot {i + 1}
                      </option>
                    ))
                  ) : (
                    <option value="">Full</option>
                  )}
                </select>
              </label>
            )}
          </div>
        </>
      )}
      {!own ? (
        <NeedIdentity />
      ) : !p.planetId ? (
        <>
          <FormationPreview forecast={build.forecast} retry={retry} action="With a Command Ship" />
          <Row
            title="Explore a world first"
            icon={Orbit}
            disabled={build.disabled}
            action={() => build.issue('Exploring a world')}
          />
        </>
      ) : existing ? (
        <Row
          title={'Inspect ' + title}
          detail={'Already linked · ' + status(existing)}
          icon={Box}
          action={() => open({ unit: existing })}
        />
      ) : (
        <>
          <FormationPreview forecast={build.forecast} retry={retry} action="When finished" />
          {[20, 21, 22].includes(typeId) && (
            <p className="notice">
              Starting resets my charge. The generator wakes as it finishes and keeps drawing power. It makes none
              until I choose to burn Alpha.
            </p>
          )}
          {missing &&
            (guard ? (
              <Row title="Inspect Command Ship" icon={Ship} action={() => open({ unit: guard })} />
            ) : (
              <Row title="Build my Command Ship first" icon={Ship} action={() => select(1)} />
            ))}
          {!build.disabled && (
            <p className="notice formation-next">
              Keep this window open for assembly.{' '}
              {(typeId === 14 || typeId === 15) && 'The rig wakes separately.'}
            </p>
          )}
          <button className="primary" disabled={build.disabled} onClick={() => build.issue('Building ' + title)}>
            Build {title}
          </button>
        </>
      )}
      {own && <ReachWhileBusy />}
    </>
  )
}

export function UnitOrders({ unit }: { unit: Struct }) {
  const { m, types, plan, retry } = useWorkshop()
  const {
    state: { player: p },
    own,
    task,
    issue,
    open,
    go,
    assembly,
  } = m
  const current = p.structs.find((s) => s.id === unit.id)
  const s = current || unit
  const [intent, set] = useState('')
  const [target, setTarget] = useState('')
  const [weapon, arm] = useState<'primary' | 'secondary'>('primary')
  const structId = s.id
  const frame = assembly.here.find((f) => f.id === s.id)
  const remaining = frame ? Math.max(0, frame.ready - p.height) : 0
  const [layer, shift] = useState<Ambit>('space')
  const powered = s.online
  const producer = s.type === 14 || s.type === 15
  const generator = [20, 21, 22].includes(s.type)
  const rate = generatorRate(types, s.type)
  const { supply, listen } = useGeneratorSupply(
    p,
    own && !m.preview && generator && s.built && powered ? current : undefined,
    rate,
  )
  const power = plan({ kind: !s.built ? 'completeBuild' : powered ? 'deactivate' : 'activate', structId }, supply)
  const work =
    s.built && producer && powered ? plan({ kind: s.type === 14 ? 'mine' : 'refine', structId }) : undefined
  return (
    <>
      <div className="eyebrow">
        <Cpu size={16} />
        {s.id} · {s.ambit}
      </div>
      <h2>{s.name}</h2>
      <Readout name="State" value={status(s)} />
      <Readout name="Integrity" value={s.hp + ' / ' + s.maxHp + ' HP'} />
      <Readout name="Draw" value={num(s.draw) + ' W'} />
      {s.locationId && <Readout name={s.type <= 13 ? 'Fleet' : 'Planet'} value={s.locationId} />}
      {producer && <Row title="Production" icon={Cpu} action={() => go('Processes')} />}
      {!own ? (
        <NeedIdentity />
      ) : !current ? (
        <p className="notice">This Struct is outside my control.</p>
      ) : (
        <>
          <Label>Directives</Label>
          <FormationPreview
            forecast={power.forecast}
            retry={() => {
              listen()
              retry()
            }}
            action={
              !s.built
                ? 'When finished'
                : powered
                  ? 'If I rest it'
                  : generator
                    ? 'Before fuel returns'
                    : 'If I wake it'
            }
          />
          {frame ? (
            <Row
              icon={Cpu}
              title="Pause assembly"
              detail={
                remaining
                  ? num(remaining) + (remaining === 1 ? ' cycle' : ' cycles') + ' until ready'
                  : 'Ready now'
              }
              action={() => assembly.pause(s.id)}
            />
          ) : !s.built ? (
            <Row
              title="Finish assembly"
              disabled={power.disabled}
              icon={Hammer}
              action={() => power.issue('Finishing ' + s.name)}
            />
          ) : (
            <>
              <Row
                icon={Power}
                disabled={power.disabled}
                title={powered ? 'Deactivate' : 'Activate'}
                detail={
                  generator
                    ? powered
                      ? 'Stored fuel stays here. It makes no power while resting.'
                      : 'Waking resets my charge. I need room for its draw before fuel can help.'
                    : powered
                      ? producer
                        ? 'Release this booking. I’ll need a new one to work.'
                        : 'Release its power draw'
                      : power.forecast.draw != null
                        ? (producer ? 'Book ' : 'Draw ') + watts(power.forecast.draw)
                        : 'Draw power from my grid'
                }
                action={() => power.issue((powered ? 'Deactivating ' : 'Activating ') + s.name)}
              />
              {powered && generator && (
                <Fuel
                  key={s.id}
                  unit={s}
                  rate={rate}
                  supply={power.forecast.lostSupply != null ? supply : undefined}
                />
              )}
              {work && (
                <Row
                  icon={Cpu}
                  title={s.type === 14 ? 'Mine ore' : 'Refine ore'}
                  disabled={work.disabled}
                  detail={work.forecast.hold || 'Use this booking. The rig rests after credit.'}
                  action={() => work.issue(s.type === 14 ? 'Extracting ore' : 'Refining ore')}
                />
              )}
              {s.type === 1 && <Row icon={Ship} title="Direct fleet" action={() => open('route')} />}
              {s.type === 1 && powered && (
                <div className="row equal">
                  <select
                    aria-label="Command ship layer"
                    className="field"
                    value={layer}
                    onChange={(e) => shift(e.target.value as Ambit)}
                  >
                    {['space', 'air', 'land', 'water'].map((terrain) => (
                      <option value={terrain} key={terrain}>
                        {terrain}
                      </option>
                    ))}
                  </select>
                  <button
                    className="secondary"
                    disabled={!!task || layer === s.ambit}
                    onClick={() => issue({ kind: 'shift', ambit: layer, structId }, 'Shifting to ' + layer)}
                  >
                    Shift layer
                  </button>
                </div>
              )}
              {(s.type === 6 || s.type === 13) && powered && (
                <div className="row equal">
                  <button
                    className="secondary"
                    onClick={() => issue({ kind: 'cloak', structId }, 'Engaging stealth')}
                  >
                    Cloak
                  </button>
                  <button
                    className="secondary"
                    onClick={() => issue({ kind: 'uncloak', structId }, 'Disengaging stealth')}
                  >
                    Reveal
                  </button>
                </div>
              )}
              {powered && s.type <= 13 && (
                <>
                  <Row
                    icon={Shield}
                    title="Defend a Struct"
                    action={() => {
                      set('defend')
                      setTarget('')
                    }}
                  />
                  {intent === 'defend' && (
                    <>
                      <select
                        aria-label="Defend target"
                        className="field"
                        value={target}
                        onChange={(e) => setTarget(e.target.value)}
                      >
                        <option value="">Select a Struct</option>
                        {p.structs
                          .filter((x) => x.id !== s.id)
                          .map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.name} · {x.id}
                            </option>
                          ))}
                      </select>
                      <div className="row equal">
                        <button
                          className="secondary"
                          onClick={() => issue({ kind: 'clearDefense', structId }, 'Releasing guard')}
                        >
                          Clear guard
                        </button>
                        <button
                          className="primary"
                          disabled={!target}
                          onClick={() =>
                            issue({ kind: 'defend', structId, targetId: target }, 'Defending ' + target)
                          }
                        >
                          Defend
                        </button>
                      </div>
                    </>
                  )}
                  <Row
                    title="Target a Struct"
                    icon={Crosshair}
                    action={() => {
                      set('attack')
                      setTarget('')
                    }}
                  />
                  {intent === 'attack' && (
                    <>
                      <input
                        type="text"
                        className="field"
                        aria-label="Attack target"
                        placeholder="Target ID · 5-…"
                        value={target}
                        onChange={(e) => setTarget(e.target.value.trim())}
                      />
                      <select
                        className="field"
                        aria-label="Weapon"
                        value={weapon}
                        onChange={(e) => arm(e.target.value as typeof weapon)}
                      >
                        <option value="primary">Primary weapon</option>
                        {[2, 3, 11].includes(s.type) && <option value="secondary">Secondary weapon</option>}
                      </select>
                      <button
                        className="primary"
                        disabled={
                          !/^5-[1-9]\d*$/.test(target) || p.structs.some((x) => x.id === target) || !!task
                        }
                        onClick={() =>
                          issue({ kind: 'attack', structId, targetId: target, weapon }, 'Firing on ' + target)
                        }
                      >
                        Fire on target
                      </button>
                    </>
                  )}
                </>
              )}
            </>
          )}
          <ReachWhileBusy />
        </>
      )}
    </>
  )
}

export function Route() {
  const { m, plan, retry } = useWorkshop()
  const {
    state: { player: p },
    own,
    issue,
    open,
    task,
  } = m
  const [destination, set] = useState('')
  const explore = !p.planetId && plan({ kind: 'explore' })
  return (
    <>
      <div className="eyebrow">
        <Ship size={17} />
        {p.fleetId || 'Fleet'}
      </div>
      <h2>Fleet orders</h2>
      {p.fleetLocation && (
        <Row
          title={p.fleetStatus === 'onStation' ? 'On station' : 'Away'}
          detail={p.fleetLocation}
          icon={Flag}
          action={() => open({ planet: p.fleetLocation })}
        />
      )}
      {p.fleetStatus === 'away' && own && (
        <>
          <Row
            icon={Orbit}
            title="Recall fleet"
            disabled={!!task}
            action={() => issue({ kind: 'move', planetId: p.planetId }, 'Recalling fleet')}
          />
          <Row
            icon={Crosshair}
            title="Complete raid"
            disabled={!!task}
            action={() => issue({ kind: 'completeRaid', planetId: p.fleetLocation }, 'Completing raid')}
          />
        </>
      )}
      <label>
        Destination
        <input
          type="text"
          className="field"
          value={destination}
          placeholder="Planet ID · 2-…"
          onChange={(e) => set(e.target.value.trim())}
        />
      </label>
      <Row
        icon={Eye}
        title="Scout destination"
        disabled={!/^2-[1-9]\d*$/.test(destination)}
        action={() => open({ planet: destination })}
      />
      {!own ? (
        <NeedIdentity />
      ) : explore ? (
        <>
          <FormationPreview forecast={explore.forecast} retry={retry} action="With a Command Ship" />
          <Row
            title="Explore a world"
            icon={Orbit}
            disabled={explore.disabled}
            action={() => explore.issue('Exploring a world')}
          />
        </>
      ) : (
        <>
          <p className="notice">
            When my fleet leaves, my stored ore is exposed. Visiting another world starts a raid.
          </p>
          <button
            className="primary"
            disabled={!/^2-[1-9]\d*$/.test(destination) || !!task}
            onClick={() => issue({ kind: 'move', planetId: destination }, 'Moving fleet to ' + destination)}
          >
            Deploy fleet
          </button>
        </>
      )}
    </>
  )
}

export function Fuel({ unit, rate, supply }: { unit: Struct; rate?: number; supply?: GeneratorSupply | null }) {
  const m = useMind()
  const {
    task,
    issue,
    state: { player },
  } = m
  const [amount, set] = useState('')
  const valid = /^(0|[1-9]\d{0,12})(\.\d{1,6})?$/.test(amount)
  const [grams, remainder = ''] = valid ? amount.split('.') : ['0']
  const microAlpha = BigInt(grams) * 1000000n + BigInt(remainder.padEnd(6, '0'))
  const available = Math.round(player.alpha * 1e6)
  const enough = Number.isSafeInteger(available) && microAlpha > 0n && microAlpha <= BigInt(available)
  const order = { kind: 'infuse' as const, structId: unit.id, microAlpha: microAlpha.toString() }
  const owner = m.identities.find((i) => i.playerId === player.id)
  const effect = commandEffects(m, player.id, 'infuse')
  let hold = ''
  if (!rate) return null
  const adjustment = supply?.onBurn
  const added = adjustment == null ? undefined : rate * Number(microAlpha) + adjustment
  if (
    m.preview ||
    !m.own ||
    !owner?.address ||
    m.identity?.playerId !== player.id ||
    m.identity.address !== owner.address ||
    (m.distributed && m.scoped !== player.id) ||
    m.state.bodyStatus[player.id] !== 'live' ||
    !player.planetId ||
    unit.locationId !== player.planetId
  )
    hold = 'I need a clear reading of this hand at home.'
  else {
    try {
      checkPermission(owner, order)
    } catch {
      hold = 'I can’t use this hand’s Alpha.'
    }
  }
  if (!hold && added == null) hold = 'I need a clear reading of earlier fuel before I spend Alpha.'
  if (!hold && enough && (added == null || !Number.isSafeInteger(added) || added <= 0))
    hold = 'That burn would spend Alpha without a clear gain in power.'
  function burn() {
    if (hold || !owner || !supply || !enough || task || !rate) return
    const generation = m.conductor.current().generation
    let verified: GeneratorSupply | null = supply
    const verifySupply = async () => {
      verified = null
      const next = await readGeneratorSupply(player, unit, rate).catch(() => null)
      if (
        !next ||
        next.source !== supply.source ||
        next.output !== supply.output ||
        next.fuel !== supply.fuel ||
        next.onBurn !== supply.onBurn
      )
        return false
      verified = next
      return true
    }
    issue(
      { ...order, verifySupply },
      'Burning ' + amount + ' g of Alpha',
      player.id,
      (result) => {
        if (result !== 'rejected' || verified) return
        m.notify('My fuel reading changed. I held the burn.')
        m.refresh(player.id)
      },
      (latest) => {
        const hand = latest.state.bodies[player.id]
        const target = hand?.structs.find((u) => u.id === unit.id)
        const who = latest.identities.find((i) => i.playerId === player.id)
        const age = Date.now() - (verified?.observedAt ?? NaN)
        if (
          !verified ||
          !(age >= 0 && age <= 30_000) ||
          !latest.own ||
          latest.preview ||
          latest.state.bodyStatus[player.id] !== 'live' ||
          latest.conductor.current().generation !== generation ||
          !who ||
          who.address !== owner.address ||
          !hand?.powerVerified ||
          !target?.built ||
          !target.online ||
          !(target.hp > 0) ||
          generatorSource(hand, target) !== verified.source ||
          !(Math.round(hand.alpha * 1e6) >= Number(microAlpha))
        )
          return false
        try {
          checkPermission(who, order)
          return true
        } catch {
          return false
        }
      },
    )
  }
  return (
    <>
      <Label>Generate power</Label>
      {supply && <Readout name="Fuel inside" value={num(supply.fuel / 1e6, 6) + ' g'} />}
      <p className="notice">
        I have {num(player.alpha, 6)} g of Alpha. Each new gram makes {watts(rate * 1000)}. The draw is already
        paid. Burning takes no charge. The Alpha is spent forever. Losing the generator ends its supply.
      </p>
      {!!adjustment && (
        <p className="notice formation-effect">
          Burning here would also change the rate on earlier fuel. It would make{' '}
          {watts(Math.abs(adjustment) / 1000)}
          {adjustment < 0 ? ' less.' : ' more.'}
        </p>
      )}
      <label>
        Alpha to burn in grams
        <input
          className="field"
          inputMode="decimal"
          placeholder="0.000000"
          value={amount}
          onChange={(e) => set(e.target.value.trim())}
        />
      </label>
      {enough && added != null && Number.isSafeInteger(added) && (
        <Readout name={adjustment ? 'Net change' : 'Added generation'} value={watts(added / 1000)} />
      )}
      {hold ? (
        <p className="notice problem">{hold}</p>
      ) : (
        effect && <p className="notice formation-effect">{effect}</p>
      )}
      <button className="primary" disabled={!enough || !!task || !!hold} onClick={burn}>
        {enough ? 'Burn ' + amount + ' g of Alpha' : 'Enter available Alpha'}
      </button>
    </>
  )
}
