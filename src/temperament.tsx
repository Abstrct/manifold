import { hasWound } from './mending'
import { Guard } from './mending-view'
import { useMemo, useState, type CSSProperties } from 'react'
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
  Speech,
  Square,
} from 'lucide-react'
import type { Being } from './being'
import { num } from './model'
import { scars } from './lived'
import { names, reflect } from './temper'
import { mainDrive, motives, tones, type Weights } from './will'
import { type MemoryCue, episodes, type Scene } from './temperament-memory'
import { useMemoryNames, useMemoryVoice } from './temperament-voice'
import Inheritance from './temperament-answer'
import './temperament.css'

const modes = ['Self', 'Inheritance', 'Wounds', 'Recollection'] as const
type Mode = (typeof modes)[number]
const date = (n: number) =>
  new Date(n).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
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
  sequence: MemoryCue[]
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
export default function Temperament({ being }: { being: Being }) {
  const key = being.linked ? being.m.identities[0]?.playerId : 'public'
  return <Memories key={key} b={being} />
}
function Memories({ b: origin }: { b: Being }) {
  const b = useMemoryNames(origin)
  const { self, hands, linked, m, adjust, history } = b
  const [mode, view] = useState<Mode>(b.attention?.id ? 'Inheritance' : 'Self')
  const [id, select] = useState(b.attention?.id ?? '')
  const [one, follow] = useState(!!b.attention?.id)
  const [drafts, draft] = useState<Record<string, string>>({})
  const [review, more] = useState(8)
  const [veil, reveal] = useState(false)
  const { weights, leading, totals, suggestion, emphasis, feeling } = reflect(self, history)
  const kin = new Map(hands.map((h) => [h.id, h]))
  const h = id ? kin.get(id) : [...hands].reverse().find((h) => self.ancestry[h.id]) || hands[0]
  const selected =
    linked && (mode === 'Inheritance' || (mode === 'Recollection' && one)) ? (h?.id ?? id) : undefined
  const events = episodes(b, selected)
  const voice = useMemoryVoice(b)
  const { signal, run } = voice
  const line = h ? (drafts[h.id] ?? '') : ''
  function write(value: string) {
    if (h) draft((prev) => ({ ...prev, [h.id]: value }))
  }
  const danger = hands.filter(
    (h) =>
      h.status === 'visitor' ||
      h.status === 'strained' ||
      (h.body && (hasWound(h.body) || h.body.structs.some((u) => u.hp < u.maxHp))),
  )
  const missing = hands.filter((h) => !h.body).length
  const scarred = Object.values(history).filter((record) => record.hull > 0).length
  const stamps = run ? [...run.notes].reverse() : events
  function listen() {
    if (run) voice.stop()
    else voice.play('past', events.slice(0, 18).reverse(), true)
  }
  function choose(which: string) {
    voice.stop()
    select(which)
    follow(!!which)
    more(8)
    b.fix?.(which || undefined)
    const hand = kin.get(which)
    if (hand && hand.body)
      voice.play('single', [
        {
          title: linked ? hand.name : 'Hand ' + (hand.slot + 1),
          detail: 'My bearing',
          slot: hand.slot,
          color: tones.Understand,
          effect: 'bearing',
          spoken: '',
        },
      ])
  }
  function heard(scene: Scene) {
    const note = signal as Scene | undefined
    return !!note && note.at === scene.at && note.hand === scene.hand && note.title === scene.title
  }
  function tabTo(tab: Mode) {
    voice.stop()
    if (tab === 'Inheritance' && linked) follow(true)
    more(8)
    view(tab)
  }
  const alive = linked ? Object.keys(history).length : hands.length
  return (
    <section className="be-page tp" data-view={mode}>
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
              lead={run ? stamps.length - 1 - run.index : -1}
            />
          </div>
          <div className="ta-play">
            <button className="be-button" onClick={listen} disabled={!run && (!events.length || voice.blocked)}>
              {run ? (
                <>
                  <Square size={15} />
                  {run.kind === 'past' ? 'End recollection' : 'Stop sound'}
                </>
              ) : (
                <>
                  <AudioLines size={16} />
                  {voice.enabled
                    ? selected && h
                      ? 'Hear this hand'
                      : 'Hear my memories'
                    : 'Enable sound & hear memories'}
                </>
              )}
            </button>
            {voice.local && (
              <button
                className="be-link"
                aria-pressed={voice.narrates}
                onClick={voice.toggle}
                title="Speak the meaning after each sound during this visit to Memory"
              >
                <Speech size={16} /> Local voice
              </button>
            )}
          </div>
          <p
            aria-live={
              (voice.narrates && run) || run?.kind === 'path' || run?.kind === 'point' ? 'off' : 'polite'
            }
            className="be-small"
          >
            {signal
              ? signal.title + ' ' + signal.detail
              : voice.blocked
                ? m.hearing.mix.still || m.conductor.shift.active
                  ? 'I am keeping quiet. I can still follow each light.'
                  : 'Another signal needs my attention.'
                : events.length
                  ? (selected && h ? h.name + ' · ' : '') +
                    (events.length === 1
                      ? 'One memory.'
                      : 'Hear the latest ' + Math.min(18, events.length) + ', oldest first.')
                  : selected
                    ? 'I have no memories of this hand yet.'
                    : 'Change a desire or finish a Dream to leave an imprint.'}
          </p>
        </div>
        <div className="tp-right">
          <div className="tp-modes">
            {modes.map((tab) => (
              <button key={tab} aria-pressed={mode === tab} onClick={() => tabTo(tab)}>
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
                <button className="be-button be-bright" onClick={() => tabTo('Inheritance')}>
                  {linked ? 'Shape a hand' : 'Rehearse a child’s choice'} <ArrowRight size={16} />
                </button>
                <button className="be-link" onClick={() => m.open('become')}>
                  Blend desires
                </button>
              </div>
            </>
          )}
          {mode === 'Inheritance' && (
            <Inheritance key={h?.id ?? 'missing'} b={b} h={h} events={events} choose={choose} voice={voice} />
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
                  <b>{linked ? scarred : '—'}</b>
                  {scarred === 1 ? 'Hand recalls damage' : 'Hands recall damage'}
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
              {linked && (
                <label className="tp-pick">
                  Remember
                  <select
                    aria-label="Whose memories"
                    value={selected ?? ''}
                    onChange={(e) => choose(e.target.value)}
                  >
                    <option value="">All hands</option>
                    {hands.map((hand) => (
                      <option key={hand.id} value={hand.id}>
                        {hand.slot + 1} · {hand.name}
                      </option>
                    ))}
                    {selected && !h && (
                      <option value={selected} disabled>
                        Out of reach
                      </option>
                    )}
                  </select>
                </label>
              )}
              <p className="tp-ear">
                My choices and whole Dreams call from the center. A hand keeps its own bearing. Dream summaries
                can include work I remember from daylight. My voice skips the words of private notes.
              </p>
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
                  data-sounding={heard(scene)}
                  onClick={() => {
                    if (scene.hand) {
                      select(scene.hand)
                      b.fix?.(scene.hand)
                    }
                    voice.play('single', [scene])
                  }}
                >
                  <i style={{ background: scene.color }} />
                  <span>
                    {scene.title}
                    <small>{scene.detail}</small>
                    {scene.note && <small>{scene.note}</small>}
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
                        voice.stop()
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
