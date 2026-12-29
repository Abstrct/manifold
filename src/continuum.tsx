import { useState, useEffect } from 'react'
import {
  Hand,
  Orbit,
  RadioTower,
  Waypoints,
  BookOpen,
  Wind,
  Zap,
  OctagonX,
  Volume2,
  ArrowUpRight,
  Crosshair,
  ChevronRight,
  AudioLines,
} from 'lucide-react'
import { useMind, num, bodyColor, type Overlay } from './model'
import { Energy } from './energy-view'
import { Collective } from './collective-view'
import { Chronicle } from './chronicle'
import { Season } from './season-view'
import { Conductor } from './conductor-view'
import { SortieView } from './sortie-view'
import { Nerve, type Node } from './nerve'
import { locations } from './perception'
import { marker, sound } from './hearing'

const tabs = [
  ['continuum', 'Awareness', Orbit],
  ['reach', 'Reach', Hand],
  ['birth','First light',Orbit],
  ['chorus', 'Chorus', AudioLines],
  ['energy', 'Energy', Zap],
  ['collective', 'Guild', RadioTower],
  ['chronicle', 'Chronicle', BookOpen],
  ['season', 'Season', Waypoints],
] as const
function AtRest() {
  const m = useMind()
  const { hearing: h, chronicle: c } = m
  const { mix, patch } = h
  const [attention, set] = useState('')
  const [scale, focus] = useState<'Mind' | 'Branch' | 'Chassis'>('Mind')
  const [noted, note] = useState('')
  const senses = locations(m)
  const away = senses.filter((s) => s.live && s.player?.fleetStatus === 'away').length
  const nodes: Node[] = h.readings.map((r, i) => {
    const { player: p, live } = senses[i]
    return {
      id: r.id,
      slot: r.slot,
      name: r.name,
      branch: p?.substationId || 'unknown-' + r.id,
      live,
      cue: r.kind,
      detail: r.detail,
      free: live && p ? p.capacity - p.load : null,
      load: live && p ? p.load : null,
    }
  })
  const target = nodes.find((n) => n.id === attention) || nodes[0]
  const p = senses.find((n) => n.id === target?.id)?.player
  const branch = nodes.filter((n) => n.branch === target?.branch)
  const linked = nodes.filter((n) => n.live).length
  const scoped = scale === 'Mind' ? nodes : scale === 'Branch' ? branch : target ? [target] : []
  useEffect(() => {
    if (!target || scale === 'Mind') {
      sound.attend([])
      return
    }
    sound.attend(scoped.filter((b) => b.live).map((b) => b.slot))
    return () => sound.attend([])
  }, [scale, target?.id, scoped.map((b) => b.id + '-' + b.live).join('/')])
  if (!target) return <p className="notice">Reaching the first part of myself…</p>
  const passage = c.returns[0]
  const to = (where: Overlay) => m.open(where)
  function inspect(n: Node) {
    set(n.id)
    if (scale === 'Mind') focus('Branch')
    h.stop()
    h.enable()
    sound.play(n.cue, n.slot)
  }
  const changed = h.caption
  const scope = scale === 'Mind' ? 'All bodies' : scale === 'Branch' ? 'Shared supply' : 'One chassis'
  return (
    <>
      {passage && (
        <div className="ct-return">
          <button onClick={() => to('chronicle')}>
            <BookOpen size={17} />
            <span>
              Since I was last aware · {passage.world}
              <small>{passage.text}</small>
            </span>
            <ChevronRight size={18} />
          </button>
          <button onClick={c.dismiss}>Dismiss</button>
        </div>
      )}
      <div className="ct-row">
        <div>
          <div className="ct-kicker">
            {m.identity
              ? 'Linked'
              : m.preview
                ? nodes.length > 8
                  ? 'Live observation'
                  : 'Shared observation'
                : 'Observing'}{' '}
            · {num(m.state.height)}
          </div>
          <h3>{nodes.length === 1 ? 'I feel one body.' : 'One mind in ' + nodes.length + ' places.'}</h3>
        </div>
        <div className="ct-group">
          {(['Mind', 'Branch', 'Chassis'] as const).map((k) => (
            <button key={k} aria-pressed={scale === k} onClick={() => focus(k)}>
              {k}
            </button>
          ))}
        </div>
      </div>
      {nodes.length > 8 && (
        <div className="ct-options">
          <button onClick={() => to('chorus')}>
            <AudioLines size={15} />
            {m.conductor.active ? 'Conducting' : 'Chorus'}
          </button>
          <button onClick={h.scanAll}>{h.scanning ? 'Stop sweep' : 'Hear individually'}</button>
          <span className="ct-small">
            {m.preview ? (
              <>
                {h.chorus.mineOnline} {h.chorus.mineOnline === 1 ? 'extractor' : 'extractors'} online ·{' '}
                {h.chorus.refineOnline} {h.chorus.refineOnline === 1 ? 'refinery' : 'refineries'} online · {away}{' '}
                {away === 1 ? 'fleet' : 'fleets'} away
              </>
            ) : (
              <>
                {h.chorus.mine} extracting · {h.chorus.refine} refining · {h.chorus.raid} on raids
              </>
            )}{' '}
            · {h.chorus.lost} silent
          </span>
        </div>
      )}
      <div className="ct-split">
        <div>
          <Nerve
            nodes={nodes}
            branch={scale !== 'Mind' ? target.branch : undefined}
            active={target.id}
            select={inspect}
            heading={linked + '/' + nodes.length}
            sub="in reach"
          />
          <div className="nerve-focus" role="status">
            {mix.captions && changed ? (
              <>
                <b>{changed.name}</b> · {changed.detail}
              </>
            ) : (
              'Touch a body to feel its place. The others stay present.'
            )}
          </div>
        </div>
        <div className="ct-inside">
          <div className="ct-row">
            <span className="ct-kicker">{scope}</span>
            <button className="ct-text" onClick={() => h.scan(scoped.map((n) => n.id))}>
              <Volume2 size={16} />
              {h.scanning
                ? 'Stop sweep'
                : 'Hear ' + (scale === 'Mind' ? 'all' : scale === 'Branch' ? 'branch' : 'chassis')}
            </button>
          </div>
          <div className="ct-bodies">
            {nodes.map((n) => (
              <button
                key={n.id}
                aria-pressed={n.id === target.id}
                onClick={() => inspect(n)}
                style={{ color: bodyColor(n.id) }}
              >
                {n.name}
                {!n.live ? ' ×' : n.free !== null && n.free < 0 ? ' !' : ''}
              </button>
            ))}
          </div>
          <div className="ct-reading">
            <div className="ct-kicker">{marker(target.slot)}</div>
            <h3>{target.name}</h3>
            <p>{target.detail}</p>
            {scale === 'Branch' && (
              <p>
                {p?.substationId
                  ? 'Supply ' +
                    p.substationId +
                    ' · ' +
                    branch.length +
                    ' known here. ' +
                    branch.filter((n) => !n.live).length +
                    ' out of reach.'
                  : 'The source is unknown. I keep this body separate until I can verify the link.'}
              </p>
            )}
            {p && target.live ? (
              <div className="ct-stats">
                <span>
                  <b>{num(p.capacity - p.load, 2)} W</b>Free
                </span>
                <span>
                  <b>{num(p.charge)}</b>Charge
                </span>
                <span>
                  <b>{p.ore}</b>Stored ore
                </span>
              </div>
            ) : (
              <p>
                {p?.observedAt
                  ? 'Last observed ' + Math.max(0, Math.floor((Date.now() - p.observedAt) / 1000)) + ' s ago.'
                  : 'No fresh reading. I have suspended this source.'}
              </p>
            )}
            {scale === 'Chassis' && p && (
              <div className="ct-parts">
                {p.structs.map((s) => (
                  <button
                    key={s.id}
                    disabled={!target.live}
                    onClick={() => (m.distributed ? m.direct(target.id, { unit: s }) : m.open({ unit: s }))}
                  >
                    <span>
                      {s.name}
                      <small>{s.built ? (s.online ? 'Online' : 'Dormant') : 'Assembling'}</small>
                    </span>
                    <b>
                      {s.hp}/{s.maxHp} hull
                    </b>
                    <ArrowUpRight size={14} />
                  </button>
                ))}
                {!p.structs.length && <p>No machines in reach.</p>}
              </div>
            )}
            {scale === 'Mind' && (
              <div className="ct-fact">
                <strong>
                  {nodes.length - linked > 0
                    ? 'A bearing is quiet.'
                    : m.duties.active
                      ? m.duties.active + ' production duties running.'
                      : 'I can let the ordinary work fade.'}
                </strong>
                <p>
                  {nodes.length - linked > 0
                    ? 'I remember the position even while I wait for a reading.'
                    : 'In stillness, routine work passes into memory. Damage, low reserves, charge, visitors and lost contact still reach me.'}
                </p>
              </div>
            )}
            <div className="ct-options">
              <button
                aria-pressed={mix.still}
                onClick={() => {
                  if (!mix.still) {
                    h.stop()
                    h.enable()
                  }
                  patch({ still: !mix.still })
                }}
              >
                <Wind size={15} />
                {mix.still ? 'Leave stillness' : 'Enter stillness'}
              </button>
              <button onClick={() => to('energy')}>
                <Zap size={15} />
                Plan supply
              </button>
              <button
                disabled={!target.live}
                onClick={() => {
                  c.preserve(target.id)
                  note(target.name + ' held in Chronicle.')
                }}
              >
                <BookOpen size={15} />
                Keep imprint
              </button>
            </div>
            {noted && (
              <p className="ct-small" role="status">
                {noted}
              </p>
            )}
          </div>
          <details className="ct-fold">
            <summary>Arrange the sound field</summary>
            <p className="ct-small">Changes apply across all bodies. Hear the field to compare them.</p>
            {(
              [
                ['width', 'Stereo width', 0.25, 1],
                ['warmth', 'Rotor speed', 0.65, 1.4],
                ['pitch', 'Signal pitch', 0.92, 1.2],
                ['balance', 'Machines over harmonics', 0, 1],
              ] as const
            ).map(([k, label, min, max]) => (
              <label key={k}>
                {label}
                <span>{Math.round(mix[k] * 100)}%</span>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step=".01"
                  value={mix[k]}
                  onChange={(e) => {
                    h.enable()
                    patch({ [k]: Number(e.target.value) })
                  }}
                />
              </label>
            ))}
            <label>
              Automatic sweep
              <select
                aria-label="Automatic sweep"
                value={mix.periodic ? mix.interval : 0}
                onChange={(e) => {
                  const interval = +e.target.value
                  if (interval) h.enable()
                  patch({ periodic: !!interval, interval: interval || 30 })
                }}
              >
                <option value={0}>Off</option>
                {[15, 30, 60, 180].map((n) => (
                  <option value={n} key={n}>
                    {n} seconds
                  </option>
                ))}
              </select>
            </label>
            <button className="ct-text" onClick={() => to('listen')}>
              <AudioLines size={14} /> Listening room
            </button>
          </details>
        </div>
      </div>
      <div className="ct-links">
        <button onClick={() => to('season')}>
          <Waypoints size={19} /> Rehearse 32 bodies <ArrowUpRight size={15} />
        </button>
        <button onClick={() => to('strategy')}>
          <Crosshair size={18} /> Weigh fleet paths <ArrowUpRight size={15} />
        </button>
        <button onClick={() => to('collective')}>
          <RadioTower size={17} /> Hear the guild <ArrowUpRight size={15} />
        </button>
      </div>
    </>
  )
}

export default function Continuum({ panel }: { panel: Overlay }) {
  const m = useMind()
  const [halted, show] = useState(false)
  const busy = new Set([
    ...Object.keys(m.duties.plans).filter((id) => m.duties.plans[id].enabled),
    ...Object.keys(m.campaign.fleets).filter((id) => m.campaign.fleets[id].enabled),
    ...Object.keys(m.tasks),
    ...m.assembly.frames.map((f) => f.owner.id),
  ]).size
  return (
    <>
      <div className="ct-title">
        <Orbit size={24} />
        <h2>Continuum</h2>
        <button
          className="ct-text"
          aria-label="Toggle sound in Continuum"
          aria-pressed={m.hearing.active}
          onClick={() => (m.hearing.active ? m.hearing.patch({ active: false }) : m.hearing.enable())}
        >
          <AudioLines size={17} />
          <span>Sound {m.hearing.active ? 'on' : 'off'}</span>
        </button>
        <button
          className="ct-stop"
          aria-label="Stop all work"
          title="Stop unsent orders [Shift + X]"
          onClick={() => {
            m.stopAll()
            show(true)
          }}
        >
          <OctagonX size={16} />
          <span>Stop all{busy ? ' · ' + busy : ''}</span>
        </button>
      </div>
      <div className="ct-tabs">
        {tabs.map(([k, label, Icon]) => (
          <button
            key={k}
            onClick={() => {
              if (panel !== k) m.open(k)
            }}
            aria-pressed={panel === k}
          >
            <Icon size={15} />
            {label}
            {k === 'chronicle' && m.chronicle.returns.length > 0 && <i />}
          </button>
        ))}
        <button onClick={() => m.open('strategy')}>
          <Crosshair size={15} />
          Strategy
        </button>
      </div>
      {halted && (
        <p className="ct-small" role="status">
          Unsent work stopped. Orders already sent can still arrive.
        </p>
      )}
      {panel === 'chorus' ? (
        <>
          <Conductor />
          <SortieView />
        </>
      ) : panel === 'chronicle' ? (
        <Chronicle />
      ) : panel === 'season' ? (
        <Season />
      ) : panel === 'collective' ? (
        <Collective />
      ) : panel === 'energy' ? (
        <Energy />
      ) : (
        <AtRest />
      )}
    </>
  )
}
