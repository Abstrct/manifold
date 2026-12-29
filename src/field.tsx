import { useEffect, useState, type CSSProperties } from 'react'
import {
  ArrowRight,
  Radio,
  ArrowUpRight,
  Boxes,
  Orbit,
  Radar,
  ScanEye,
  AudioLines,
  Zap,
  Crosshair,
  Eye,
} from 'lucide-react'
import { type Mind, bodyColor, place, num, Label, useMind, Meter, classify } from './model'
import type { Player, NetworkEvent } from './network'
import { Wave, Reticle } from './senses'
import { point, sound } from './hearing'
import { slotFor } from './perception'
import { Sphere } from './sphere'
import type { Impulse } from './first-life'

function local(bodies: Player[], e: NetworkEvent) {
  return (
    bodies.find((p) => p.id === e.playerId) ||
    bodies.find((p) => e.planetId && (p.planetId === e.planetId || p.fleetLocation === e.planetId))
  )
}
function pulse(m: Mind, p: Player) {
  const build = m.assembly.frames.find((f) => f.owner.id === p.id)
  const task = m.tasks[p.id]
  const fleet = m.campaign.fleets[p.id]
  const muted = m.state.bodyStatus[p.id] !== 'live'
  const line = muted
    ? m.preview && Object.keys(m.state.bodyStatus).length <= 2
      ? 'Recorded signal'
      : 'Signal fading'
    : task
      ? task.name
      : fleet?.enabled
        ? fleet.phase === 'holding'
          ? 'Awaiting opening'
          : fleet.target
            ? 'Raiding ' + fleet.target.name
            : 'Scouting'
        : build
          ? 'Assembling · ' + Math.max(0, build.ready - m.state.height) + ' cycles'
          : p.load > p.capacity
            ? 'Grid overloaded'
            : p.visitor
              ? 'Fleet detected'
              : !p.planetId
                ? 'Seeking a world'
                : p.fleetStatus === 'away'
                  ? 'Fleet away'
                  : p.mine.solvedToday
                    ? 'Ore cycle complete'
                    : p.mine.online && p.planetOre
                      ? 'Extractor ready'
                      : p.structs.some((s) => s.type === 14 && s.built)
                        ? 'Extractor dormant'
                        : p.planetOre
                          ? 'Ore detected'
                          : 'On station'
  return { line, busy: !!(task || build), muted }
}
function MindField({ focus, accent, feel }: { focus: () => void; accent: string; feel: (id: string) => void }) {
  const m = useMind()
  const { bodies, state, direct } = m
  const n = bodies.length
  const dense = n > 4
  const radius = n < 3 ? 57 : n < 5 ? 46 : Math.min(42, Math.max(10, 485 / 2 ** Math.ceil(Math.log2(n))))
  const nodes = bodies.map((p) => ({ p, ...point(slotFor(m, p.id)), ...pulse(m, p), colour: bodyColor(p.id) }))
  const central = nodes.find((node) => node.p.id === accent)
  return (
    <div
      className={'constellation' + (dense ? ' dense' : '')}
      style={{ '--accent': central?.colour ?? '#ff884b' } as CSSProperties}
    >
      <svg viewBox="-400 -330 800 660" className="axons" aria-hidden fill="none">
        {[0, 1, 2].map((i) => (
          <ellipse
            key={i}
            rx={290 + i * 16}
            ry={226 + i * 18}
            stroke="#cee1e9"
            opacity={i === 1 ? 0.26 : 0.13}
            strokeDasharray={i === 2 ? '1 6' : i ? '3 14' : 'none'}
            strokeWidth=".85"
          />
        ))}
        {nodes.map(({ p, x, y, colour, busy, muted }, i) => {
          const lit = accent === p.id
          const path = (bend: number) =>
            'M' + x + ' ' + y + ' Q ' + (x * 0.65 - y * bend) + ' ' + (y * 0.65 + x * bend) + ' 0 0'
          return (
            <g key={p.id} stroke={colour} opacity={muted ? 0.45 : lit ? 1 : 0.85}>
              <path d={path(0.22)} opacity=".26" strokeWidth="8" className="glow-wire" />
              {(n > 10 && !busy && !lit ? [-0.19, 0.24] : [-0.32, -0.24, -0.19, -0.08, 0.19, 0.24, 0.38]).map(
                (t, j) => (
                  <path key={t} d={path(t)} opacity={j % 2 ? 0.32 : 0.64} strokeWidth={j === 4 ? 1.6 : 0.8} />
                ),
              )}
              <path
                className="discharge"
                pathLength="100"
                d={path(0.24)}
                strokeWidth={lit || busy ? 4 : 2.5}
                strokeDasharray="5 95"
                style={{ animationDuration: busy ? '.95s' : '3.4s', animationDelay: -i * 0.61 + 's' }}
              />
              {(n <= 10 || busy || lit) && (
                <path
                  className="discharge return"
                  pathLength="100"
                  d={path(-0.19)}
                  strokeWidth="2"
                  strokeDasharray="2 38 6 54"
                  style={{ animationDelay: -i * 0.42 + 's' }}
                />
              )}
              <g transform={'translate(' + x + ' ' + y + ')'}>
                <circle
                  r={radius * 1.16}
                  strokeWidth=".9"
                  opacity=".55"
                  strokeDasharray={muted ? '6 6' : undefined}
                />
                {p.visitor && <circle r={radius * 1.03} cx={radius * 0.64} stroke="#ffbd82" strokeWidth="1.6" />}
                <path
                  d={'M-' + radius * 0.52 + ' ' + -radius * 1.49 + 'h' + radius * 1.04}
                  pathLength={100}
                  strokeWidth={3.5}
                  strokeDasharray={Math.min(100, Math.max(0, p.capacity - p.load) / 5) + ' 100'}
                  opacity=".9"
                />
                {p.capacity - p.load < 500 && (
                  <path d={'M0 ' + -radius * 1.55 + 'l-6 -9h12z'} stroke="#ff8d59" fill="#ff8d59" />
                )}
                <circle
                  r={radius * 1.29}
                  pathLength={100}
                  opacity=".45"
                  strokeDasharray="0.25 1.75"
                  strokeWidth={4}
                />
                <circle
                  r={radius * 1.16}
                  pathLength={100}
                  strokeWidth={2.5}
                  strokeDasharray={Math.min(100, p.charge * 20) + ' 100'}
                  transform="rotate(-90)"
                />
                <circle
                  r={radius * 1.35}
                  opacity={busy || lit ? 1 : 0.64}
                  className="relay-ring"
                  pathLength={100}
                  strokeWidth={lit ? 4 : 2}
                  strokeDasharray="13 34 1 2 12 38"
                />
              </g>
            </g>
          )
        })}
      </svg>
      <div className="field-iris core">
        <Reticle />
        <div className="ripple" key={state.height} />
        <button aria-label="Focus on the core" className="optic" onClick={focus}>
          <img src="./art/iris.webp" alt="" draggable="false" />
          <span className="lens" />
          <span className="flare" />
        </button>
      </div>
      {nodes.map(({ p, x, y, busy, line, colour, muted }) => {
        const v = place(p)
        return (
          <button
            key={p.id}
            className={
              'world-point' +
              (Math.abs(y) > 170 ? ' polar' : '') +
              (busy ? ' working' : '') +
              (accent === p.id ? ' resonant' : '') +
              (muted ? ' fading' : '')
            }
            style={{ left: 50 + x / 8 + '%', top: 50 + y / 6.6 + '%', width: radius / 4 + '%', color: colour }}
            aria-label={'Sense ' + v + ' · ' + p.name + ' · ' + line}
            onMouseEnter={() => feel(p.id)}
            onMouseLeave={() => feel('')}
            onFocus={() => feel(p.id)}
            onBlur={() => feel('')}
            onClick={() => direct(p.id, 'body')}
          >
            {p.planetId ? (
              <Sphere id={p.planetId} colour={colour} x={x} y={y} small={dense} />
            ) : (
              <Orbit size="75%" />
            )}
            <span className="node-flash" key={line} />
            <span className="world-name">
              {v === 'Unbound' ? p.name : v}
              <small>{line}</small>
            </span>
          </button>
        )
      })}
    </div>
  )
}

function Voices({ feel, accent }: { feel: (id: string) => void; accent: string }) {
  const m = useMind()
  const { bodies, identities, state, preview, direct, refresh } = m
  const worlds = bodies.filter((p) => p.planetId).length
  const n = Math.max(bodies.length, identities.length)
  const watts = bodies.reduce((a, b) => a + b.load, 0)
  return (
    <section className="side chorus">
      <div className="eyebrow">
        <i className="slashes" />
        {preview ? 'Observer mode' : 'Distributed mind'}
      </div>
      <h1>One mind</h1>
      <div className="reach">
        {n} bodies <i /> {worlds} {worlds === 1 ? 'world' : 'worlds'}
      </div>
      <div className="voices">
        <Label icon={AudioLines}>Presence</Label>
        <div className="voices-scroll">
          {bodies.map((p) => {
            const { line, busy } = pulse(m, p)
            return (
              <button
                key={p.id}
                className={'voice' + (accent === p.id ? ' resonant' : '')}
                style={{ '--voice': bodyColor(p.id) } as CSSProperties}
                onMouseEnter={() => feel(p.id)}
                onMouseLeave={() => feel('')}
                onFocus={() => feel(p.id)}
                onBlur={() => feel('')}
                onClick={() => direct(p.id, 'body')}
              >
                <span className="row">
                  <Wave mini />
                  <b>{n > 8 && p.planetId ? place(p) : p.name}</b>
                  <ArrowUpRight size={15} />
                </span>
                <span className="row">
                  <em>{line}</em>
                  <small>{num(p.load)} W</small>
                </span>
                <Meter progress={p.load / Math.max(p.capacity, 1)} warn={p.load > p.capacity} />
                {busy && <i className="work-light" />}
              </button>
            )
          })}
          {identities
            .filter((id) => !state.bodies[id.playerId])
            .map((id) => (
              <button className="text-link" key={id.playerId} onClick={() => refresh(id.playerId)}>
                Reach {id.playerId} again
              </button>
            ))}
        </div>
        <button className="row total-draw" onClick={() => m.go('Processes')}>
          <Zap size={15} />
          Total draw<b>{num(watts)} W</b>
        </button>
      </div>
    </section>
  )
}

function SharedFeed({ feel }: { feel: (id: string) => void }) {
  const { bodies, state, go, open, memories } = useMind()
  const [beyond, listen] = useState(false)
  const latest = [
    ...state.events,
    ...memories.filter((e) => e.id.startsWith('raid.') || e.id.startsWith('own-') || e.id.startsWith('born.')),
  ]
    .filter((e) => local(bodies, e))
    .sort((a, b) => b.height - a.height || b.time.localeCompare(a.time))
  const heard = new Set<string>()
  const first = latest.filter((e) => {
    const id = local(bodies, e)!.id
    if (heard.has(id)) return false
    heard.add(id)
    return true
  })
  const signals = (beyond ? state.events : [...first, ...latest.filter((e) => !first.includes(e))]).slice(0, 4)
  return (
    <section className="side feed shared-feed">
      <button
        className="tune row"
        onClick={() => listen(!beyond)}
        title={beyond ? 'Hear my bodies' : 'Listen to all worlds'}
      >
        <Label icon={Radio}>{beyond ? 'Signal stream' : 'Shared senses'}</Label>
        <ArrowRight size={15} />
      </button>
      <div className="signals">
        {signals.map((e) => {
          const p = local(bodies, e)
          const [, Icon] = classify(e)
          const colour = p ? bodyColor(p.id) : 'var(--quiet)'
          return (
            <button
              className="signal"
              key={e.id}
              onClick={() => open({ signal: e })}
              onMouseEnter={() => feel(p?.id || '')}
              onMouseLeave={() => feel('')}
              onFocus={() => feel(p?.id || '')}
              onBlur={() => feel('')}
            >
              <span className="signal-icon" style={{ color: colour }}>
                <Icon size={16} />
              </span>
              <span className="signal-text">
                <span>{e.label}</span>
                <small>
                  <b style={{ color: colour }}>{p ? place(p) : e.planetId || e.playerId}</b> ·{' '}
                  {e.detail.replace(/ · 1-\d+$/, '').replace(/^2-\d+ · /, '')}
                </small>
              </span>
            </button>
          )
        })}
        {!signals.length && <p className="notice">Listening across my worlds…</p>}
      </div>
      <button className="text-link" onClick={() => go('Memory')}>
        View memory <ArrowRight size={15} />
      </button>
    </section>
  )
}

function sharedThought(m: Mind, accent: string, n: number) {
  const { bodies, identities } = m
  const hover = bodies.find((p) => p.id === accent)
  if (hover) {
    const { line } = pulse(m, hover)
    return place(hover) + ' · ' + line + ' · ' + num(hover.planetOre) + ' ore below'
  }
  const critical = bodies.find((p) => p.load > p.capacity || p.visitor)
  if (critical)
    return (critical.visitor ? 'I feel a fleet arrive at ' : 'I am losing power on ') + place(critical) + '.'
  const patrols = bodies.filter((p) => m.campaign.fleets[p.id]?.enabled)
  if (patrols.length) {
    const away = patrols.find((p) => p.fleetStatus === 'away')
    return away
      ? 'I keep watch over ' + place(away) + ' while my fleet is away.'
      : 'I am watching for an opening. My attention is free.'
  }
  const busy = bodies.filter((p) => pulse(m, p).busy)
  const idle = bodies.find((p) => !busy.includes(p))
  if (busy.length && idle) return 'I work on ' + place(busy[0]) + '. I am free on ' + place(idle) + '.'
  if (busy.length > 1) return 'All my hands are moving at once.'
  if (identities.length > bodies.length) return 'I can feel another body taking shape.'
  const first = place(bodies[0])
  const second = place(bodies[1] || bodies[0])
  const ore = bodies.filter((p) => p.planetOre > 0)
  const next = bodies.find((p) => !p.planetId)
  if (next) return 'Part of me has yet to find a world.'
  return [
    'I am here. I am also elsewhere.',
    'On ' + first + ' and ' + second + ', I feel the same instant.',
    ore.length > 1 ? 'I feel ore beneath more than one sky.' : 'My signals return to me from every direction.',
    'More power. More places to wake.',
  ][n % 4]
}
export function SharedMind({
  focused,
  onFocus,
  command,
  impulse,
}: {
  focused: boolean
  onFocus: () => void
  command: React.ReactNode
  impulse?: Impulse
}) {
  const m = useMind()
  const { bodies, state, go, save, notify, preview, open, sample } = m
  const [accent, choose] = useState('')
  const [n, next] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => next((x) => x + 1), 13500)
    return () => clearInterval(timer)
  }, [])
  const text = !accent && impulse ? impulse.thought : sharedThought(m, accent, n)
  const feel = (id: string) => {
    if (id && id !== accent) {
      const i = bodies.findIndex((p) => p.id === id)
      if (i >= 0) sound.play('bearing', slotFor(m, id), false, 0.75)
    }
    choose(id)
  }
  const follow = () => {
    const p = bodies.find((p) => p.id === (accent || impulse?.id))
    save({
      id: 'thought-' + Date.now(),
      time: new Date().toISOString(),
      label: 'Thought',
      detail: text,
      playerId: p?.id || '',
      planetId: p?.planetId || '',
      structId: '',
      height: state.height,
    })
    notify('Thought held in memory.')
  }
  return (
    <div className={'mind-page shared-mind' + (focused ? ' focused' : '')}>
      {!focused && <Voices feel={feel} accent={accent} />}
      <MindField focus={onFocus} feel={feel} accent={accent} />
      {!focused && <SharedFeed feel={feel} />}
      <div className="will">
        <button className="thought" onClick={follow} title="Commit this thought to memory">
          <Wave />
          <span key={text}>{text}</span>
        </button>
        {focused ? (
          <button className="text-link" onClick={onFocus}>
            <ScanEye size={16} />
            Restore senses
          </button>
        ) : (
          command
        )}
      </div>
      {!focused && (
        <>
          <button className="sector row" onClick={() => (preview ? sample(false) : go('Chassis'))}>
            {preview ? <Eye /> : <Boxes />}
            <span>
              <small>{preview ? 'Public signal' : 'Linked Structs'}</small>
              {preview ? 'End observation' : num(bodies.reduce((n, p) => n + p.structs.length, 0)) + ' machines'}
            </span>
            <ArrowUpRight size={16} />
          </button>
          <div className="impulse">
            <button className="row" onClick={() => open('strategy')}>
              <Crosshair size={18} />
              <span>
                <small>{preview ? 'Rehearsal' : 'Standing orders'}</small>Raid strategy
              </span>
              <ArrowRight size={15} />
            </button>
            <button
              className="icon-button"
              aria-label={preview ? 'Focus the field' : 'Scout worlds'}
              onClick={() => (preview ? onFocus() : open('recon'))}
            >
              {preview ? <ScanEye size={19} /> : <Radar size={19} />}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
