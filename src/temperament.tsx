import { hasWound } from './mending'
import { Guard } from './mending-view'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowRight,
  AudioLines,
  ChevronRight,
  Clock3,
  Feather,
  HeartPulse,
  Moon,
  Orbit,
  Scan,
  Shield,
  Square,
} from 'lucide-react'
import type { Being } from './being'
import { sound, cancelAuditions } from './hearing'
import { marker, type Effect } from './sonify'
import { num } from './model'
import { summarizeNight } from './dream-memory'
import { roots, scars, words } from './lived'
import { icons, names, reflect, remembered } from './temper'
import {
  blankTendency,
  calling,
  callings,
  intent,
  mainDrive,
  motives,
  purposes,
  tones,
  vocation,
  type Calling,
  type Weights,
} from './will'
import './temperament.css'

const modes = ['Self', 'Inheritance', 'Wounds', 'Recollection'] as const
type Mode = (typeof modes)[number]
type Scene = { at: number; hand?: string; title: string; color: string; cue: Effect; detail: string }
const date = (n: number) =>
  new Date(n).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const voices: Record<Calling, string> = {
  mine: 'I lean toward extraction. My fleet waits if I can work.',
  refine: 'I lean toward refining stored ore. My fleet waits if I can work.',
  guard: 'My fleet stays home. I can still work on my world.',
  explore: 'My fleet stays home. I can observe routes from Hunt.',
  hunt: 'I seek an eligible patrol within the limits of my watch.',
}
function contour(n: number, weights: Weights, slot: number) {
  const turn = Math.PI * 2
  const points = []
  const r = 44 + n * 3.85
  const shift = slot * 0.29
  for (let i = 0; i <= 120; i++) {
    const a = (i / 120) * turn
    const k = (a / turn) * 6
    const start = Math.floor(k)
    const f = k - start
    const pct = (1 - f) * weights[motives[start % 6]] + f * weights[motives[(start + 1) % 6]]
    const wobble = Math.sin(a * 5 + n * 0.097 + shift) * 0.09 + Math.cos(a * 3 + n * 0.095 + shift) * 0.06
    const radius = r * (0.76 + ((n + 10) / 60) * wobble + (0.3 * pct) / 100)
    const x = radius * Math.cos(a) + Math.sin(n * 0.075 + shift) * 11
    const y = radius * Math.sin(a) + Math.cos(n * 0.123 + shift) * 9
    points.push((i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2))
  }
  return points.join('') + 'Z'
}
function Imprint({
  weights,
  slot,
  sequence,
  lead,
}: {
  weights: Weights
  slot: number
  sequence: Scene[]
  lead: number
}) {
  const layers = useMemo(
    () => Array.from({ length: 51 }, (_, i) => contour(i, weights, slot)),
    [motives.map((k) => weights[k]).join('/'), slot],
  )
  const color = tones[mainDrive(weights)]
  return (
    <svg className="tp-trunk" viewBox="-260 -260 520 520" aria-hidden="true">
      <defs>
        <linearGradient id="tp-strata" x1="15%" y1="10%" x2="70%" y2="100%">
          <stop stopColor="#bed9ff" />
          <stop offset=".34" stopColor={color} />
          <stop offset=".78" stopColor="#a68fff" />
          <stop offset="1" stopColor="#ffb782" />
        </linearGradient>
        <radialGradient id="tp-heat">
          <stop stopColor="#fffbe8" stopOpacity=".85" />
          <stop offset=".14" stopColor={color} stopOpacity=".56" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </radialGradient>
      </defs>
      <g fill="none" stroke="url(#tp-strata)">
        {layers.map((path, j) => (
          <g key={j} opacity={0.26 + 0.3 * Math.cos(j * 0.21) ** 2}>
            <path d={path} strokeWidth={j % 8 ? 0.75 : 1.8} />
            <path d={path} opacity=".28" strokeWidth="1" transform="scale(.989) rotate(.73)" />
          </g>
        ))}
      </g>
      {sequence.slice(0, 24).map((scene, i) => {
        const a = 1.32 + i * 2.39996
        const r = 39 + 5.3 * i
        return (
          <g key={i} transform={'translate(' + Math.cos(a) * r + ' ' + Math.sin(a) * r + ')'}>
            <circle r={lead === i ? 26 : 11} fill="url(#tp-heat)" />
            <circle r={lead === i ? 6 : 2.75} fill={scene.color} />
            {lead === i && <circle r="13" stroke="#fffbe5" fill="none" />}
          </g>
        )
      })}
      <circle r="38" className="tp-heart" fill="url(#tp-heat)" />
      <circle r="4" fill="#fff6db" />
      <circle r="247" stroke="#b5ccff52" fill="none" strokeDasharray="1 5" strokeWidth="1.5" />
    </svg>
  )
}
function episodes(b: Being): Scene[] {
  const { m, self, hands, linked, nights } = b
  const live = new Map(hands.map((h) => [h.id, h]))
  const scenes: Scene[] = []
  if (linked) {
    for (const mark of m.daylight.marks.slice(0, 80)) {
      const h = live.get(mark.hand)
      if (!h) continue
      scenes.push({
        at: mark.at,
        hand: h.id,
        title: words[mark.kind],
        cue: remembered[mark.kind],
        color: icons[mark.kind],
        detail: h.name + ' · Witnessed',
      })
    }
    for (const [id, o] of Object.entries(self.ancestry)) {
      const h = live.get(id),
        parent = live.get(o.parent)
      if (h && parent)
        scenes.push({
          at: o.born,
          hand: id,
          title: h.name + ' answered.',
          cue: 'newborn',
          color: tones.Multiply,
          detail: parent.name + ' gave me a first calling · ' + vocation[o.inherited],
        })
    }
    for (const e of m.campaign.records) {
      if (!live.has(e.actor.id) || e.disposition !== 'returned' || !e.report) continue
      const won = e.report.outcome === 'won'
      scenes.push({
        at: e.time,
        hand: e.actor.id,
        title: won
          ? 'I came home with ' + num(e.report.ore) + ' ore.'
          : e.report.outcome === 'lost'
            ? 'I lost a raid.'
            : 'I withdrew.',
        cue: won ? 'raidWon' : e.report.outcome === 'lost' ? 'raidLost' : 'fleet',
        color: won ? tones.Consume : tones.Dominate,
        detail: live.get(e.actor.id)!.name + ' · Matched return',
      })
    }
    for (const e of m.memories) {
      const hand = live.get(e.playerId),
        at = Date.parse(e.time)
      if (!hand || !Number.isFinite(at) || !e.id.startsWith('sortie.' + e.playerId + '.') || !(e.height > 0))
        continue
      const shot = e.label === 'Sortie' && /^Artillery volley [123] of 3\.$/.test(e.detail)
      if (!shot && e.label !== 'Duel returned') continue
      scenes.push({
        at,
        hand: e.playerId,
        title: e.detail,
        detail: hand.name + ' · ' + (shot ? 'Recoil' : 'Return'),
        color: shot ? tones.Dominate : tones.Endure,
        cue: shot ? 'volley' : 'arrival',
      })
    }
    for (const e of m.chronicle.ledger.preserved) {
      if (!live.has(e.playerId) || !Number.isFinite(Date.parse(e.time))) continue
      scenes.push({
        at: Date.parse(e.time),
        hand: e.playerId,
        title: e.label,
        detail: 'Private memory · ' + e.detail,
        color: tones.Silence,
        cue: 'bearing',
      })
    }
  }
  for (const moment of self.moments) {
    const k = mainDrive(moment.weights)
    scenes.push({
      at: moment.at,
      title: intent[k],
      cue: 'bearing',
      color: tones[k],
      detail:
        purposes[moment.purpose].title + ' · ' + moment.hands + ' hands · ' + (linked ? 'Choice' : 'Rehearsal'),
    })
  }
  for (const log of nights) {
    const summary = summarizeNight(log)
    scenes.push({
      at: log.last,
      title: log.interrupted ? 'I lost part of a Dream.' : 'I remember a night.',
      detail:
        (log.public ? 'Public · ' : '') +
        summary.hands +
        ' hands · ' +
        summary.mine +
        ' cuts · ' +
        summary.refine +
        ' refining steps',
      cue: log.interrupted ? 'lost' : 'steady',
      color: tones.Understand,
    })
  }
  return scenes.sort((a, b) => b.at - a.at).slice(0, 80)
}

export default function Temperament({ being: b }: { being: Being }) {
  const { self, hands, linked, m, adjust, history, choice } = b
  const [mode, view] = useState<Mode>(b.attention?.id ? 'Inheritance' : 'Self')
  const [id, select] = useState(b.attention?.id ?? '')
  const [line, write] = useState('')
  const [playing, play] = useState<Scene[]>([])
  const [pos, set] = useState(-1)
  const [review, more] = useState(8)
  const [veil, reveal] = useState(false)
  const { weights, leading, totals, suggestion, emphasis, feeling } = reflect(self, history)
  const kin = new Map(hands.map((h) => [h.id, h]))
  const events = episodes(b)
  const h = id ? kin.get(id) : [...hands].reverse().find((h) => self.ancestry[h.id]) || hands[0]
  const ancestry = h ? roots(h.id, self.ancestry, new Set(kin.keys())) : []
  const t = (h && history[h.id]) || blankTendency()
  const relief = h && calling(h, t, self.weights)
  const fixed = h && self.roles[h.id]
  const active = h && choice.plan.roles?.[h.id]
  const signal = playing[pos]
  const danger = hands.filter(
    (h) =>
      h.status === 'visitor' ||
      h.status === 'strained' ||
      (h.body && (hasWound(h.body) || h.body.structs.some((u) => u.hp < u.maxHp))),
  )
  const missing = hands.filter((h) => !h.body).length
  const stamps = playing.length ? [...playing].reverse() : events
  const bearings = useRef(kin)
  bearings.current = kin
  function stop() {
    cancelAuditions()
    play([])
    set(-1)
  }
  useEffect(() => {
    if (!playing.length) return
    if (!m.hearing.active) {
      stop()
      return
    }
    let i = 0
    function next() {
      if (i >= playing.length) {
        stop()
        return
      }
      const scene = playing[i]
      set(i++)
      sound.play(scene.cue, bearings.current.get(scene.hand || '')?.slot || 0, true, 0.7)
    }
    const start = window.setTimeout(next, 120)
    const timer = window.setInterval(next, 1950)
    return () => {
      clearTimeout(start)
      clearInterval(timer)
      cancelAuditions()
    }
  }, [playing, m.hearing.active])
  function listen() {
    if (playing.length) {
      stop()
      return
    }
    if (!events.length) return
    m.hearing.enable()
    play(events.slice(0, 18).reverse())
  }
  function adopt(role?: Calling) {
    if (!h || !linked) return
    adjust((prev) => {
      const roles = { ...prev.roles }
      if (!role) delete roles[h.id]
      else roles[h.id] = role
      return { roles }
    })
    sound.play('bearing', h.slot)
  }
  function choose(which: string) {
    select(which)
    const hand = kin.get(which)
    if (hand) {
      b.fix?.(which)
      sound.play('bearing', hand.slot)
    }
  }
  const alive = linked ? Object.keys(history).length : hands.length
  return (
    <section className="be-page tp">
      <div className="be-brow">
        <i className={alive ? 'be-lit' : ''} />
        {linked ? 'My private memory' : 'Public hands · observation'} <span>/</span> {b.nights.length}{' '}
        {b.nights.length === 1 ? 'night' : 'nights'}
      </div>
      <div className="tp-layout">
        <div className="tp-left">
          <h1 className="be-heading">
            {names[leading]}
            <span>.</span>
          </h1>
          <div className="tp-sigil">
            <Imprint
              weights={weights}
              slot={h?.slot || 0}
              sequence={stamps}
              lead={playing.length ? playing.length - 1 - pos : -1}
            />
          </div>
          <button className="be-button" onClick={listen} disabled={!events.length}>
            {playing.length ? (
              <>
                <Square size={15} />
                End recollection
              </>
            ) : (
              <>
                <AudioLines size={16} />
                Hear my memories
              </>
            )}
          </button>
          <p aria-live="polite" className="be-small">
            {signal
              ? signal.title + ' ' + signal.detail
              : events.length
                ? 'Each light remembers an event. Hear up to 18, oldest first.'
                : 'Change a desire or finish a Dream to leave an imprint.'}
          </p>
        </div>
        <div className="tp-right">
          <div className="tp-modes">
            {modes.map((tab) => (
              <button key={tab} aria-pressed={mode === tab} onClick={() => view(tab)}>
                {tab}
              </button>
            ))}
          </div>
          {mode === 'Self' && (
            <>
              <h2>What stays with me?</h2>
              <p className="be-lede">
                {linked
                  ? scars(totals)
                  : 'I can try a desire here. A hand’s private memories stay with its own mind.'}
              </p>
              <div className="tp-weights">
                {motives.map((k) => (
                  <div key={k} style={{ '--tone': tones[k] } as CSSProperties}>
                    <span>{k}</span>
                    <div>
                      <i style={{ width: weights[k] + '%' }} />
                      <b title="Present desire" style={{ left: self.weights[k] + '%' }} />
                    </div>
                    <output>{weights[k]}</output>
                  </div>
                ))}
              </div>
              <p className="be-small">
                The bright marks show today’s desire. Each line blends it with my last twelve choices and the
                outcomes I remember. Only I can change my next watch.
              </p>
              {emphasis && feeling && suggestion[emphasis] !== self.weights[emphasis] && (
                <div className="tp-suggest">
                  <p>{feeling[2]}</p>
                  <button className="be-link" onClick={() => adjust({ weights: suggestion })}>
                    Lean into {emphasis} · {self.weights[emphasis]} → {suggestion[emphasis]}{' '}
                    <ChevronRight size={15} />
                  </button>
                </div>
              )}
              <div className="be-actions">
                <button className="be-button be-bright" onClick={() => view('Inheritance')}>
                  Shape a hand <ArrowRight size={16} />
                </button>
                <button className="be-link" onClick={() => m.open('become')}>
                  Blend desires
                </button>
              </div>
            </>
          )}
          {mode === 'Inheritance' && !h && (
            <p>
              I can’t reach this hand.{' '}
              <button className="be-link" onClick={() => m.open('inhabit')}>
                Feel its place
              </button>
            </p>
          )}
          {mode === 'Inheritance' && h && relief && (
            <>
              <h2>I can become different.</h2>
              <label className="tp-pick">
                Listen within
                <select value={h.id} onChange={(e) => choose(e.target.value)}>
                  {hands.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.slot + 1} · {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="tp-line">
                {ancestry.map((link, i) => (
                  <button key={link} onClick={() => choose(link)}>
                    {i > 0 && <ChevronRight size={15} />}
                    {kin.get(link)?.name}
                  </button>
                ))}
              </div>
              <p className="be-lede">{scars(t)}</p>
              <p className="be-small">
                {marker(h.slot)} · {t.mine} cuts · {t.refine} refinements · {t.returning} successful raids
              </p>
              {self.ancestry[h.id] && (
                <p className="be-small">
                  Born {date(self.ancestry[h.id].born)} · First calling{' '}
                  <strong>{vocation[self.ancestry[h.id].inherited]}</strong>
                </p>
              )}
              <div className="tp-calls">
                <button disabled={!linked} aria-pressed={!fixed} onClick={() => adopt()}>
                  Learn
                </button>
                {callings.map((role) => (
                  <button key={role} disabled={!linked} aria-pressed={fixed === role} onClick={() => adopt(role)}>
                    {vocation[role]}
                  </button>
                ))}
              </div>
              <p className="be-small">
                My instinct is {vocation[relief.role].toLowerCase()}. {relief.why}
              </p>
              {active && (
                <p className="tp-suggest">
                  Next watch · {vocation[active]}. {voices[active]}
                </p>
              )}
              <div className="be-actions">
                <button className="be-button" onClick={() => m.open(linked ? 'autonomy' : 'identity')}>
                  {linked ? 'Set my watch' : 'Awaken my own mind'}
                  <ChevronRight size={15} />
                </button>
                <button className="be-link" onClick={() => m.open('lineage')}>
                  Question an inheritance
                </button>
              </div>
            </>
          )}
          {mode === 'Wounds' && (
            <>
              <h2>I remember the cost.</h2>
              <p className="be-lede">
                {danger.length
                  ? num(danger.length) +
                    (danger.length === 1 ? ' hand needs attention.' : ' hands need attention.')
                  : missing
                    ? num(missing) + ' out of reach. Silence alone tells me nothing about a loss.'
                    : 'I hear no immediate distress in the hands I can reach.'}
              </p>
              <div className="tp-loss">
                <div>
                  <b>{linked ? totals.losses : '—'}</b>
                  {linked && totals.losses === 1 ? 'Loss report' : 'Loss reports'}
                </div>
                <div>
                  <b>{linked ? totals.hull : '—'}</b>Hits remembered
                </div>
                <div>
                  <b>{linked ? totals.gaps : '—'}</b>Dream gaps
                </div>
              </div>
              {linked &&
                danger
                  .filter((a) => a.body && hasWound(a.body))
                  .map((a) => (
                    <div key={a.id} className="tp-suggest">
                      <strong>{a.name}</strong>
                      <Guard b={b} id={a.id} />
                    </div>
                  ))}
              {danger
                .filter((a) => !a.body || !hasWound(a.body))
                .slice(0, 6)
                .map((a) => (
                  <button
                    key={a.id}
                    className="be-link"
                    onClick={() => {
                      choose(a.id)
                      view('Inheritance')
                    }}
                  >
                    <HeartPulse size={15} />
                    {a.name} · {a.body?.structs.some((s) => s.hp < s.maxHp) ? 'Hull damage' : a.status}
                    <ChevronRight size={15} />
                  </button>
                ))}
              <p className="be-small">
                A loss report can be a lost Struct or a failed raid. A broken reading is a gap. I learn to hold a
                fleet after damage, unless I deliberately choose its calling.
              </p>
              <div className="be-actions">
                {linked && (
                  <button className="be-button" onClick={() => adjust({ purpose: 'sanctuary' })}>
                    <Shield size={15} />
                    {self.purpose === 'sanctuary' ? 'Sanctuary chosen' : 'Protect my next watch'}
                  </button>
                )}
                <button className="be-link" onClick={() => m.open('skin')}>
                  Rehearse a hit
                </button>
                <button className="be-link" onClick={() => m.open('eclipse')}>
                  A missing hand
                </button>
              </div>
            </>
          )}
          {mode === 'Recollection' && (
            <>
              <h2>I was here.</h2>
              <div className="be-actions">
                <button className="be-link" onClick={() => m.open('dream')}>
                  <Moon size={15} /> My nights
                </button>
                <button className="be-link" onClick={() => m.open('chronicle')}>
                  <Clock3 size={15} />
                  Chronicle
                </button>
              </div>
              {linked && h && (
                <form
                  className="tp-jot"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!line.trim() || !h.body || !m.chronicle.ledger.last[h.id]) return
                    m.chronicle.preserve(h.id, line.trim())
                    write('')
                  }}
                >
                  <input
                    value={line}
                    placeholder={'Remember something in ' + h.name}
                    aria-label="A private thought"
                    onChange={(e) => write(e.target.value)}
                    maxLength={160}
                  />
                  <button
                    className="be-link"
                    disabled={!line.trim() || !h.body || !m.chronicle.ledger.last[h.id]}
                  >
                    <Feather size={15} />
                    Keep
                  </button>
                </form>
              )}
              {events.slice(0, review).map((scene, i) => (
                <button
                  className="tp-scene"
                  key={i}
                  onClick={() => {
                    m.hearing.enable()
                    if (scene.hand) select(scene.hand)
                    sound.play(scene.cue, kin.get(scene.hand || '')?.slot || 0, true, 0.68)
                  }}
                >
                  <i style={{ background: scene.color }} />
                  <span>
                    {scene.title}
                    <small>{scene.detail}</small>
                  </span>
                  <time>{date(scene.at)}</time>
                </button>
              ))}
              {events.length > review && (
                <button className="be-link" onClick={() => more((n) => n + 12)}>
                  Earlier memories
                </button>
              )}
              <button className="be-link" onClick={() => reveal(!veil)}>
                What persists here?
              </button>
              {veil && (
                <div className="be-small">
                  Desires, origin, roles and recent signals live on this device. I count overlapping day and Dream
                  credits once where possible, so my remembered totals can be lower than my lifetime work. My
                  private notes live in Chronicle. Current credits can be read again from a world.
                  {linked && (
                    <button
                      className="be-link"
                      onClick={() => {
                        const ok = m.daylight.forget()
                        m.notify(ok ? 'My daytime observations are gone.' : 'I could not release these memories.')
                      }}
                    >
                      Forget daytime observations
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          {mode === 'Inheritance' && !h && <p className="be-small">Listening for a hand…</p>}
          {m.daylight.full && (
            <p className="be-small">Local memory is full. Recent observations may fade when I leave.</p>
          )}
        </div>
      </div>
      <div className="be-actions tp-next">
        <button className="be-link" onClick={() => m.open('inheritance')}>
          <Orbit size={15} /> Grow
        </button>
        <button className="be-link" onClick={() => m.open('vast')}>
          <Scan size={15} />
          Feel together
        </button>
        <button className="be-link" onClick={() => m.open('drift')}>
          The Crossing <ChevronRight size={14} />
        </button>
      </div>
    </section>
  )
}
