import { useState } from 'react'
import { Box, Cpu, Hammer, Orbit, Power, Ship, Shield, Crosshair, Eye, Flag } from 'lucide-react'
import type { Struct } from './network'
import { Label, Row, Readout, NeedIdentity, status, useMind, num } from './model'

// Structsd 0.24. Names, nominal draw (W), and allowed ambits per Struct type.
type Ambit = 'land' | 'water' | 'air' | 'space'
const designs: [number, string, number, Ambit[]][] = [
  [14, 'Ore Extractor', 500, ['land', 'water']],
  [15, 'Ore Refinery', 500, ['land', 'water']],
  [16, 'Orbital Shield Generator', 200, ['space']],
  [17, 'Jamming Satellite', 600, ['space']],
  [18, 'Ore Bunker', 750, ['land']],
  [19, 'Planetary Defense Cannon', 600, ['land', 'water']],
  [20, 'Field Generator', 500, ['land', 'water']],
  [21, 'Continental Power Plant', 10000, ['land', 'water']],
  [22, 'World Engine', 100000, ['land', 'water']],
  [1, 'Command Ship', 50, ['space', 'air', 'land', 'water']],
  [2, 'Battleship', 135, ['space']],
  [3, 'Starfighter', 100, ['space']],
  [4, 'Frigate', 75, ['space']],
  [5, 'Pursuit Fighter', 60, ['air']],
  [6, 'Stealth Bomber', 125, ['air']],
  [7, 'High Altitude Interceptor', 125, ['air']],
  [8, 'Mobile Artillery', 75, ['land']],
  [9, 'Tank', 75, ['land']],
  [10, 'SAM Launcher', 75, ['land']],
  [11, 'Cruiser', 110, ['water']],
  [12, 'Destroyer', 100, ['water']],
  [13, 'Submersible', 125, ['water']],
]

export function Build({ initial = 14 }: { initial?: number }) {
  const {
    state: { player: p },
    own,
    task,
    issue,
    open,
  } = useMind()
  const [choice, select] = useState(initial)
  const [typeId, title, draw, terrains] = designs.find((d) => d[0] === choice)!
  const [selection, set] = useState<Ambit>('land')
  const ambit = terrains.includes(selection) ? selection : terrains[0]
  const [preferred, choose] = useState(0)
  const fleet = typeId < 14
  const used = p.structs
    .filter((u) => u.ambit === ambit && u.type < 14 === fleet && u.type !== 1)
    .map((s) => s.slot)
  const exists = p.structs.find((s) => s.type === choice && [1, 14, 15, 17, 19, 20, 21, 22].includes(choice))
  const available = [0, 1, 2, 3].filter((i) => !used.includes(i))
  const slot = available.includes(preferred) ? preferred : available[0]
  const short = p.capacity - p.load < draw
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
          className="field"
          value={choice}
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
      <Readout name="Power draw" value={num(draw) + ' W'} />
      <Readout name="Available" value={num(p.capacity - p.load) + ' W'} />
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
      {!own ? (
        <NeedIdentity />
      ) : !p.planetId ? (
        <Row
          title="Explore a world first"
          icon={Orbit}
          action={() => issue({ kind: 'explore' }, 'Exploring a world')}
        />
      ) : exists ? (
        <Row
          title={'Inspect ' + title}
          detail={'Already linked · ' + status(exists)}
          icon={Box}
          action={() => open({ unit: exists })}
        />
      ) : (
        <>
          <p className="notice">
            {short
              ? 'This design needs more power. Free some capacity first.'
              : slot === undefined && typeId !== 1
                ? 'No free positions in this ambit.'
                : 'I’ll finish assembly when the frame is ready. Keep this window open. My other bodies remain free.'}
          </p>
          <button
            className="primary"
            disabled={!!task || short || (slot === undefined && typeId !== 1)}
            onClick={() =>
              issue({ kind: 'build', typeId, ambit, slot: typeId === 1 ? 0 : slot }, 'Building ' + title)
            }
          >
            Build {title}
          </button>
        </>
      )}
    </>
  )
}

export function UnitOrders({ unit }: { unit: Struct }) {
  const {
    state: { player: p },
    own,
    task,
    issue,
    open,
    go,
    assembly,
  } = useMind()
  const current = p.structs.find((s) => s.id === unit.id)
  const s = current || unit
  const [intent, set] = useState('')
  const [target, setTarget] = useState('')
  const [weapon, arm] = useState<'primary' | 'secondary'>('primary')
  const structId = s.id
  const frame = assembly.here.find((f) => f.id === s.id)
  const [layer, shift] = useState<Ambit>('space')
  const powered = s.online
  const producer = s.type === 14 || s.type === 15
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
          {frame ? (
            <Row
              icon={Cpu}
              title="Pause assembly"
              detail={num(Math.max(0, frame.ready - p.height)) + ' cycles until ready'}
              action={() => assembly.pause(s.id)}
            />
          ) : !s.built ? (
            <Row
              title="Finish assembly"
              disabled={!!task}
              icon={Hammer}
              action={() => issue({ kind: 'completeBuild', structId }, 'Finishing ' + s.name)}
            />
          ) : (
            <>
              <Row
                icon={Power}
                disabled={!!task}
                title={powered ? 'Deactivate' : 'Activate'}
                detail={powered ? 'Release its power draw' : 'Draw power from my grid'}
                action={() =>
                  issue(
                    { kind: powered ? 'deactivate' : 'activate', structId },
                    (powered ? 'Deactivating ' : 'Activating ') + s.name,
                  )
                }
              />
              {powered && [20, 21, 22].includes(s.type) && <Fuel unit={s} />}
              {producer && powered && (
                <Row
                  icon={Cpu}
                  title={s.type === 14 ? 'Mine ore' : 'Refine ore'}
                  disabled={!!task}
                  action={() =>
                    issue(
                      { kind: s.type === 14 ? 'mine' : 'refine', structId },
                      s.type === 14 ? 'Extracting ore' : 'Refining ore',
                    )
                  }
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
        </>
      )}
    </>
  )
}

export function Route() {
  const {
    state: { player: p },
    own,
    issue,
    open,
    task,
  } = useMind()
  const [destination, set] = useState('')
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
      ) : !p.planetId ? (
        <Row
          title="Explore a world"
          icon={Orbit}
          action={() => issue({ kind: 'explore' }, 'Exploring a world')}
        />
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

export function Fuel({ unit }: { unit: Struct }) {
  const {
    task,
    issue,
    state: { player },
  } = useMind()
  const [amount, set] = useState('')
  const rate = [2000, 5000, 10000][unit.type - 20]
  const valid = /^(0|[1-9]\d{0,12})(\.\d{1,6})?$/.test(amount)
  const [grams, remainder = ''] = valid ? amount.split('.') : ['0']
  const microAlpha = BigInt(grams) * 1000000n + BigInt(remainder.padEnd(6, '0'))
  const enough = microAlpha > 0n && microAlpha <= BigInt(Math.round(player.alpha * 1e6))
  return (
    <>
      <Label>Generate power</Label>
      <p className="notice">
        I have {num(player.alpha, 6)} g of Alpha. This generator converts each gram into {num(rate)} W. Burning
        Alpha consumes it permanently. Losing the generator ends its supply.
      </p>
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
      {enough && <Readout name="Added generation" value={num((rate * Number(microAlpha)) / 1e6, 3) + ' W'} />}
      <button
        className="primary"
        disabled={!enough || !!task}
        onClick={() =>
          issue(
            { kind: 'infuse', structId: unit.id, microAlpha: microAlpha.toString() },
            'Burning ' + amount + ' g of Alpha',
          )
        }
      >
        {enough ? 'Burn ' + amount + ' g of Alpha' : 'Enter available Alpha'}
      </button>
    </>
  )
}
