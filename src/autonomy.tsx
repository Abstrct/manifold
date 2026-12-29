import { Cadence } from './cadence-view'
import { closest } from './cadence'
import { firstDuty, forecast } from './watch-forecast'
import { predict } from './metabolism-model'
import { useInstinctRelay } from './listener'
import { KeepListening, useCarriedEar } from './carried-ear'
import { useRef, useState } from 'react'
import {
  Activity,
  ArrowRight,
  ChevronRight,
  Clock3,
  Ear,
  Fingerprint,
  Moon,
  Orbit,
  Play,
  Square,
} from 'lucide-react'
import type { Being } from './being'
import { num } from './model'
import { canInstinct, projectInstinct, productionLimit, type Chord } from './conductor'
import { sound } from './hearing'
import { marker } from './sonify'
import { maxHands, purposes, vocation, type Bounds, type Feeling } from './will'
import { clock } from './shifts'
import './autonomy.css'

type NumberKey = Exclude<keyof Bounds, 'rest' | 'learn'>
const minutes = (until: number, now: number) => {
  const sec = Math.max(0, Math.ceil((until - now) / 1000))
  return Math.floor(sec / 60) + 'm ' + String(sec % 60).padStart(2, '0') + 's'
}
function estimate(h: Feeling) {
  if (!h.body) return 'Waiting for a signal.'
  if (!h.body.planetId) return 'Between worlds.'
  if (h.body.visitor) return 'Someone else is here.'
  if (h.free == null) return 'I cannot feel the reserve.'
  if (h.free < 0) return 'Demand exceeds supply.'
  if (h.body.mine.online || h.body.refine.online) return 'Power is booked. Work in another mind is private.'
  return 'Only the mind that owns this hand can direct it.'
}
const phase = (row?: Chord) =>
  row?.phase === 'ready'
    ? row.care?.kind === 'frame'
      ? 'new frame'
      : row.care?.kind === 'rest'
        ? 'restore power'
        : row.eligible || (row.raid ? 'patrol' : 'ready')
    : row?.phase
export default function Autonomy({ being, quiet }: { being: Being; quiet: boolean }) {
  const { m, self, hands, linked, bounds, limit, choice, vital, now } = being
  const c = m.conductor
  const [starting, setStarting] = useState(false)
  // A held bearing is for inspection only. The hollow seat and a hand
  // out of reach must never resolve to a different hand's controls.
  const [inspect, select] = useState<string | null>(
    being.attention.hollow ? null : being.attention.id || being.newcomer || '',
  )
  const heldName = useRef<HTMLHeadingElement>(null)
  const [message, say] = useState('')
  const [detail, expand] = useState(false)
  const running = !!c.instinct
  const [handover, echo] = useState(false)
  const [toward, seek] = useState('')
  const listening = useCarriedEar()
  const paired = handover || !!listening?.ear
  useInstinctRelay(m, paired && running)

  const [first, prioritize] = useState(being.newcomer)
  const visible = first && m.identities.slice(0, maxHands).some((i) => i.playerId === first)
  // A changing offer must never shift my explicit first turn to another
  // hand. Reloading, a new watch or letting go clears this preference.
  const wants = !!toward && visible && first === toward
  const plan = c.instinct || {
    ...choice.plan,
    first: wants ? ('refine' as const) : choice.plan.first,
    firstTurn: visible ? first : undefined,
  }
  const favorite = hands.find((h) => h.id === plan.firstTurn)
  const available = linked && !m.afterTurn?.active && canInstinct(m)
  const rows = c.active ? c.rows : linked ? projectInstinct(m, plan) : []
  const assignments = new Map(rows.map((row) => [row.id, row]))
  const current =
    inspect !== ''
      ? hands.find((h) => h.id === inspect)
      : hands.find((h) => assignments.get(h.id)?.owned) ||
        hands.find((h) => assignments.get(h.id)?.phase === 'ready') ||
        hands.find((h) => h.body) ||
        hands[0]
  const missing = inspect !== '' && (!current?.body || current.body.id !== inspect)
  const missingName = (being.attention.id === inspect && being.attention.name) || current?.name || 'that hand'
  const lostTurn = !c.active && !!first && (!visible || favorite?.body?.id !== first)
  const line = current && assignments.get(current.id)
  const role = current && plan.roles?.[current.id]
  const active = rows.filter((r) => r.owned)
  const ready = rows.filter((r) => r.phase === 'ready')
  const selected = rows.filter((r) => r.raid)
  const observe = choice.observeOnly && !c.active
  const glance = available && !c.active && !observe ? forecast(rows, plan, Date.now()) : undefined
  const beginner =
    glance &&
    rows.length === 1 &&
    self.purpose !== 'garden' &&
    choice.drive !== 'Silence' &&
    self.weights.Multiply + self.weights.Consume > 0
      ? firstDuty(
          projectInstinct(m, { ...plan, frames: 1, minutes: 90, workers: 1, patrols: 0, rest: false }),
          bounds,
          Date.now(),
        )
      : undefined
  const lead =
    linked && !c.active && !observe
      ? closest(
          plan.first === 'refine' ? rows : projectInstinct(m, { ...plan, first: 'refine' }),
          predict,
          Date.now(),
        )
      : undefined
  const gram = lead && hands.find((h) => h.id === lead.id)
  function range(name: NumberKey, title: string, min: number, max: number, step: number, unit = '') {
    return (
      <label className="au-range">
        <span>{title}</span>
        <output>
          {num(bounds[name])}
          {unit}
        </output>
        <input
          type="range"
          aria-label={title}
          min={min}
          max={max}
          step={step}
          value={bounds[name]}
          onChange={(e) => {
            say('')
            limit({ ...bounds, [name]: e.target.valueAsNumber })
          }}
        />
      </label>
    )
  }
  async function begin() {
    if (starting || c.active || observe || missing || lostTurn || !available || !canInstinct(m)) return
    setStarting(true)
    say('')
    const began = await c.startInstinct(plan)
    if (began) {
      sound.play('ready', current?.slot || 0)
      being.attend('')
      prioritize('')
      seek('')
    } else say('I could not start. Let every hand come to rest and wait for a clear signal.')
    setStarting(false)
  }
  function pick(h: Feeling) {
    select(h.id)
    being.fix(h.id)
    sound.play('bearing', h.slot)
  }
  const boundary = !linked
    ? 'I can shape a watch here. To work, I need hands of my own.'
    : c.active
      ? 'Closing this page or a long interruption ends my watch. Check any fleet still away.'
      : observe
        ? 'I will listen. No new work will begin.'
        : missing || lostTurn
          ? 'Choose another hand or let go before starting the watch.'
          : m.afterTurn?.active
            ? 'I’m keeping a place for my next turn. Withdraw that watch to start another.'
            : !available
              ? !m.identities.length || !vital.total
                ? 'I need a clear signal from one world.'
                : 'Let my other work settle. I need one fresh, inhabited world and a free moment.'
              : !ready.length
                ? 'I can wait for an opening. I will check again before each action.'
                : 'I will recheck each opening. Keep this page running for the watch.'
  const press = () => m.open('become')
  return (
    <section className="be-page au">
      <div className="be-brow">
        <i className={vital.total ? 'be-lit' : ''} />
        {linked ? 'My instincts' : 'Witness · plan only'}
        <span>/</span>
        {running ? 'On watch' : choice.drive}
      </div>
      <div className="au-split">
        <div>
          <h1 className="be-heading">
            {running
              ? 'I am working.'
              : c.active
                ? 'Already on watch.'
                : observe
                  ? 'I listen.'
                  : 'Let instinct take over.'}
          </h1>
          <p className="be-lede">
            {running
              ? (active.length
                  ? num(active.length) + (active.length === 1 ? ' hand has a turn. ' : ' hands have a turn. ')
                  : 'I am watching for an opening. ') + (c.until ? minutes(c.until, now) + ' left.' : '')
              : c.active
                ? 'Another watch is running. It keeps its own limits.'
                : observe
                  ? 'Full silence keeps every fleet home and every new order still.'
                  : plan.first === 'refine'
                    ? 'I will favor stored ore. A refinery can turn what I already hold into Alpha.'
                    : plan.first === 'mine'
                      ? 'I will reach for buried ore. My busiest machines and urgent work come first.'
                      : 'I will favor the next answer within reach. A booking or a streak near its end can take priority.'}
          </p>
          {inspect && current && !missing && (
            <button
              type="button"
              className="be-link"
              onClick={() => {
                heldName.current?.focus({ preventScroll: true })
                heldName.current?.scrollIntoView({ block: 'center' })
              }}
            >
              <span style={{ overflowWrap: 'anywhere' }}>Find {current.name}</span>
              <ChevronRight size={14} />
            </button>
          )}
          {(missing || lostTurn) && (
            <div className="au-first">
              {missing && (
                <>
                  <p role="status">
                    {inspect === null ? 'This place has no hand yet.' : 'I cannot feel ' + missingName + '.'}
                  </p>
                  <button
                    type="button"
                    className="be-link"
                    onClick={() => {
                      select('')
                      being.fix()
                    }}
                  >
                    Release attention <ChevronRight size={14} />
                  </button>
                </>
              )}
              {lostTurn && (
                <>
                  <p role="status">The hand I chose for the first turn is out of reach.</p>
                  <button
                    type="button"
                    className="be-link"
                    onClick={() => {
                      seek('')
                      prioritize('')
                      being.attend('')
                    }}
                  >
                    Release first turn <ChevronRight size={14} />
                  </button>
                </>
              )}
            </div>
          )}
          {beginner && (
            <div className="au-first">
              <div className="be-brow">First duty</div>
              <p>{beginner.detail} Give it 90 minutes, one worker and no patrols. A credit can take longer.</p>
              <button
                type="button"
                className="be-link"
                onClick={() => {
                  limit(beginner.bounds)
                  say('')
                }}
              >
                Plan my first duty <ChevronRight size={15} />
              </button>
            </div>
          )}
          {!c.active && !observe && (
            <div className="au-bounds">
              {range('minutes', 'Watch', 1, 90, 1, ' min')}
              {range('workers', 'Workers', 1, productionLimit(), 1)}
              {range('reserve', 'Keep per hand', 0, 2500, 25, ' W')}
              {range('frames', 'New frames', 0, 8, 1)}
              <label className="au-check">
                <input
                  type="checkbox"
                  checked={bounds.rest}
                  onChange={(e) => limit({ ...bounds, rest: e.target.checked })}
                />
                <span>Rest idle rigs to recover spare power</span>
              </label>
              <label className="au-check">
                <input
                  type="checkbox"
                  checked={bounds.learn}
                  onChange={(e) => limit({ ...bounds, learn: e.target.checked })}
                />
                <span>Let each hand learn a specialty</span>
              </label>
              <details className="au-more" open={detail} onToggle={(e) => expand(e.currentTarget.open)}>
                <summary>
                  Fleet limits{' '}
                  <span>
                    {plan.patrols ? plan.patrols + (plan.patrols === 1 ? ' patrol' : ' patrols') : 'Stay home'}
                  </span>
                </summary>
                <div>
                  {range('patrols', 'Patrols at once', 0, 4, 1)}
                  {range('risk', 'Risk ceiling', 0, 100, 1)}
                  {range('minOre', 'Minimum ore', 1, 100, 1)}
                  <p className="be-small">
                    Patrols can launch, complete and recall raids on their own. The stricter limit on each fleet
                    always wins. Leave at least four minutes.
                  </p>
                </div>
                {bounds.patrols > 0 && !plan.patrols && (
                  <button className="be-link" onClick={press}>
                    My desires or purpose keep fleets home <ChevronRight size={15} />
                  </button>
                )}
              </details>
            </div>
          )}
          {gram && lead && !favorite && (
            <div className="au-gram">
              <div className="be-brow">One gram closer · {gram.name}</div>
              <p className="be-small">
                {lead.progress} of {lead.required} refining credits. If every window opens, I could reach a gram{' '}
                {lead.turn === 1 ? 'in this window' : 'in ' + lead.turn + ' windows including this one'}.
              </p>
              <button
                className="be-link"
                onClick={() => {
                  prioritize(gram.id)
                  seek(gram.id)
                  pick(gram)
                  being.attend('')
                }}
              >
                Give {gram.name} first turn · Favor refining <ChevronRight size={14} />
              </button>
            </div>
          )}
          {wants && favorite && !c.active && (
            <button
              className="be-link"
              onClick={() => {
                prioritize('')
                seek('')
              }}
            >
              Release refining preference · {favorite.name}
            </button>
          )}
          {linked && !observe && (!c.active || running) && (
            <label className="au-check au-echo">
              <input
                type="checkbox"
                checked={paired}
                onChange={(e) => {
                  echo(e.target.checked)
                  if (!e.target.checked && listening?.ear) listening.choose(false)
                }}
              />
              <span>
                Hear work pass between hands
                {handover && !listening?.ear && (m.hearing.active ? ' · In Instinct' : ' · Turn sound on with M')}
              </span>
            </label>
          )}
          {linked && <KeepListening m={m} />}
          {being.newcomer && c.active && (
            <p className="be-small">My newest hand needs a fresh watch. The one in motion keeps its own hands.</p>
          )}
          {favorite && !c.active && !plan.frames && favorite.id === being.newcomer && (
            <button
              className="be-link"
              disabled={self.purpose === 'garden' || choice.drive === 'Silence'}
              onClick={() => limit({ ...bounds, frames: 1 })}
            >
              Allow one new frame for this watch <ChevronRight size={15} />
            </button>
          )}
          {!observe && (!c.active || running) && (
            <>
              <div className="au-plan">
                <div className="be-brow">{running ? 'Limits in force' : 'What I will allow'}</div>
                <p>
                  {plan.workers} {plan.workers === 1 ? 'worker' : 'workers'} · {num(plan.reserve)} W held per hand
                  · {plan.frames || 'No'} new {plan.frames === 1 ? 'frame' : 'frames'} ·{' '}
                  {plan.patrols ? plan.patrols + (plan.patrols === 1 ? ' patrol' : ' patrols') : 'Fleets home'}
                </p>
                {plan.patrols > 0 && (
                  <small>
                    Risk up to {plan.risk} · at least {plan.minOre} ore · {selected.length}{' '}
                    {selected.length === 1 ? 'fleet' : 'fleets'} in reach
                  </small>
                )}
                {plan.rest && <small>I may rest an unused rig to recover 500 W.</small>}
                {glance && (
                  <small className="au-forecast">
                    <Clock3 aria-hidden size={13} /> Until about {glance.end} · {glance.opening} {glance.timing}
                  </small>
                )}
                {favorite && !lostTurn && (
                  <small>
                    {favorite.name} has first turn after urgent work. I can save two minutes for assembly. Its
                    fleet stays home.
                  </small>
                )}
                <small>
                  Existing frames can finish. Rigs can draw 500 W each.{' '}
                  {plan.frames > 0 ? 'Only new extractors and refineries. ' : ''}
                  {!running && self.purpose !== 'freedom' ? purposes[self.purpose].effect : ''}
                </small>
              </div>
            </>
          )}
          <div className="be-actions">
            {running ? (
              <button className="be-button be-bright" onClick={c.stop}>
                <Square size={15} />
                End watch
              </button>
            ) : c.active ? (
              <button className="be-button" onClick={() => m.open(c.dreaming ? 'dream' : 'chorus')}>
                Feel my watch <ArrowRight size={15} />
              </button>
            ) : observe ? (
              <button className="be-button be-bright" onClick={() => m.hearing.scanAll()}>
                <Ear size={17} />
                {m.hearing.scanning ? 'Release' : 'Listen to every hand'}
              </button>
            ) : linked ? (
              <button
                className="be-button be-bright"
                disabled={starting || missing || lostTurn || !available}
                onClick={begin}
              >
                <Play size={16} />
                {starting ? 'Reaching…' : 'Follow instinct'}
              </button>
            ) : (
              <button className="be-button be-bright" onClick={() => m.open('identity')}>
                <Fingerprint size={16} />
                Awaken my own mind
              </button>
            )}
            <button className="be-link" onClick={press}>
              Shape desire <ChevronRight size={14} />
            </button>
          </div>
          <p className="be-small" role="status">
            {message || boundary}
          </p>
          {linked && !c.active && !m.afterTurn?.active && m.duties.active === 1 && (
            <button className="be-link" onClick={() => m.open('metabolism')}>
              Follow my current duty <ChevronRight size={15} />
            </button>
          )}
          {linked && hands.length > maxHands && (
            <p className="be-small">This watch reaches my first {maxHands} hands.</p>
          )}
          {c.note && linked && <p className="be-small">{c.note}</p>}
        </div>
        <div className="au-inner">
          <div className="be-brow">
            <Activity size={16} />
            {linked ? (running ? 'Inside the watch' : 'At this instant') : 'Public rhythm'}
          </div>
          <h2>
            {linked
              ? num(ready.length) + ' ready · ' + num(active.length) + ' in motion'
              : num(vital.total) + ' within reach'}
          </h2>
          {current && (
            <Cadence
              hands={hands}
              rows={assignments}
              current={current}
              relays={c.relays}
              quiet={quiet}
              pick={pick}
            />
          )}
          <div className="au-key">
            <span>
              <i />
              Ready
            </span>
            <span>
              <i />
              Extraction
            </span>
            <span>
              <i />
              Refining
            </span>
            <button className="be-link" onClick={() => m.hearing.scanAll()}>
              <Ear size={14} />
              {m.hearing.scanning ? 'End scan' : 'Hear all hands'}
            </button>
          </div>
          <div className="au-hands" role="group" aria-label="Hear a hand">
            {hands.map((h) => {
              const a = assignments.get(h.id)
              const tone = !h.body
                ? 'lost'
                : h.status === 'visitor' || h.status === 'strained'
                  ? 'urgent'
                  : a?.owned || h.task
                    ? 'work'
                    : a?.phase === 'ready' || (!linked && h.status === 'awake')
                      ? 'live'
                      : 'quiet'
              return (
                <button
                  key={h.id}
                  type="button"
                  aria-pressed={h.id === current?.id}
                  data-tone={tone}
                  title={h.name}
                  aria-label={'Hear ' + h.name + ' · ' + (phase(a) || h.status)}
                  onClick={() => pick(h)}
                >
                  <i />
                  {String(h.slot + 1).padStart(2, '0')}
                </button>
              )
            })}
          </div>
          {current && !missing && (
            <div className="au-detail">
              <div className="be-brow">
                {marker(current.slot)}
                <span>/</span>
                {phase(line) || current.status}
              </div>
              <h3 tabIndex={-1} ref={heldName}>
                {current.name}
              </h3>
              <p>{line?.reason || estimate(current)}</p>
              <p className="be-small">
                {role ? vocation[role] + ' · ' : ''}
                {current.free == null ? 'Spare power unknown' : num(current.free) + ' W before reserve'}{' '}
                {current.reserved > 0 ? ' · ' + num(current.reserved) + ' W promised' : ''}
              </p>
              {current.body && (
                <p className="be-small">
                  {num(current.body.planetOre)} buried · {num(current.body.ore)} in storage ·{' '}
                  {num(current.body.alpha, 6)} g Alpha
                </p>
              )}
              <div className="be-actions">
                <button className="be-link" onClick={() => m.hearing.scan([current.id])}>
                  <Ear size={15} />
                  {m.hearing.scanning ? 'Release' : 'Hear it'}
                </button>
                {linked && current.body && (
                  <button className="be-link" onClick={() => m.direct(current.id, 'vitals')}>
                    Power <ChevronRight size={15} />
                  </button>
                )}
                {running && line && !['held', 'external'].includes(line.phase) && (
                  <button className="be-link" onClick={() => c.release(current.id)}>
                    Rest this hand
                  </button>
                )}
                {linked && !c.active && !observe && line && (
                  <button
                    className="be-link"
                    aria-pressed={first === current.id}
                    onClick={() => {
                      seek('')
                      prioritize(first === current.id ? '' : current.id)
                      being.attend('')
                    }}
                  >
                    {first === current.id ? 'Release first turn' : 'Give first turn'}
                  </button>
                )}
              </div>
            </div>
          )}
          {linked && c.shift.records.length > 0 && (
            <div className="au-traces">
              <div className="be-brow">What just happened</div>
              {c.shift.records.slice(0, 3).map((s, i) => (
                <p key={i}>
                  <time>{new Date(s.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                  {s.before} {s.after}
                </p>
              ))}
            </div>
          )}
          <div className="be-actions">
            <button className="be-link" onClick={() => m.open('inhabit')} title="Inhabit [I]">
              <Activity size={15} /> Inhabit
            </button>
            <button className="be-link" onClick={() => m.open('metabolism')}>
              Metabolism
            </button>
            <button className="be-link" onClick={() => m.open('shifts')}>
              <Clock3 size={15} />
              {c.shift.plan ? clock(c.shift.plan.from) + '–' + clock(c.shift.plan.to) : 'Quiet hours'}
            </button>
            <button className="be-link" onClick={() => m.open('dream')}>
              <Moon size={15} />
              Dream
            </button>
            <button className="be-link" onClick={() => m.open('predation')}>
              <Orbit size={15} />
              Hunt
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
