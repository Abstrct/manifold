import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  AudioLines,
  Copy,
  Download,
  Eye,
  FileUp,
  LockKeyhole,
  RotateCcw,
  Shield,
  Square,
} from 'lucide-react'
import type { Being } from './being'
import { tell, hearable, type Breath, type Pulse } from './predation-echo'
import type { Memory } from './predation-visit-log'
import { lifetime } from './predation-visit-mark'
import { returning, visitName } from './predation-visit-sense'
import { VisitWatch, safeToClose, type State } from './predation-visit-watch'
import './predation-visit.css'

const canonical = (s: string) => (/^[1-9]\d{0,18}$/.test(s) ? '1-' + s : s)
const valid = (s: string) => /^1-[1-9]\d{0,18}$/.test(canonical(s))
const minute = (ms: number) => {
  const t = Math.ceil(Math.max(0, ms) / 1000)
  return Math.floor(t / 60) + '∶' + String(t % 60).padStart(2, '0')
}
export default function PairedVisit({ b, quiet }: { b: Being; quiet: boolean }) {
  return <Waves key={b.m.identities.map((i) => i.playerId).join('/')} b={b} quiet={quiet} />
}
function line(view: State, i: number, now: number) {
  const t = view.memory?.tracks[i],
    o = view.sights?.[i]?.orbit
  const live = !!(view.observing && o && now >= o.at && now - o.at < 18000)
  const at = live && view.positions?.[i]
  const home = !!t?.home
  const there = at === 'held' || at === 'exposed'
  const lost = at === 'missing' || at === 'changed' || at === 'exposed'
  const pending = t?.motion === 'returning' || !!view.returning?.[i]
  const text = home
    ? 'Home again'
    : pending
      ? 'Checking the return'
      : at === 'held'
        ? 'Guard holds'
        : at === 'exposed'
          ? 'Cover changed'
          : at === 'changed'
            ? 'A different arrival'
            : lost
              ? 'Out of reach'
              : at === 'home'
                ? 'Seen at home'
                : t?.arrival
                  ? 'Arrival remembered'
                  : t?.motion === 'held'
                    ? 'Movement held'
                    : t?.motion === 'unsure'
                      ? 'Checking movement'
                      : t?.motion === 'asking'
                        ? view.task
                          ? 'Approaching'
                          : 'Awaiting evidence'
                        : t?.motion === 'launched'
                          ? 'Seeking an arrival'
                          : view.proof
                            ? 'Invited'
                            : view.memory
                              ? 'Waiting for contact'
                              : 'No visit'
  return { text, there, home, pending, lost, at }
}
type Tone = ReturnType<typeof line>
function useEars(b: Being, view: State, tones: Tone[], names: string[]) {
  const [on, set] = useState(false)
  const [spoken, say] = useState('')
  const [again, repeat] = useState(0)
  const v = view.memory?.visit ?? view.proof?.mark.visit
  const recent = tones.every((t) => t.at === 'held')
  const both = recent && !!view.memory?.together
  const cue = v
    ? tones.map((t, i) => {
        const local = v.seats[view.memory?.side === 'host' ? i : i + 2]
        const slot = b.hands.find((h) => h.id === local.id)?.slot ?? i
        const kind: Pulse['kind'] = t.home
          ? 'yes'
          : t.pending
            ? 'bearing'
            : t.lost
              ? 'no'
              : t.there
                ? 'ready'
                : 'steady'
        return { slot, kind }
      })
    : []
  const spokenNow = tones.map((t, i) => (names[2 + i] || 'Hand ' + (i + 1)) + '. ' + t.text + '.').join(' ')
  const breath: Breath = { text: both ? 'Both guards hold. Two visits overlap.' : spokenNow, pulses: cue }
  const tag = JSON.stringify([v?.nonce, breath, again])
  const current = useRef(b.m)
  useLayoutEffect(() => {
    current.current = b.m
  })
  useLayoutEffect(() => {
    if (!on || !v) return
    say(breath.text)
    const performance = tell(current.current, breath)
    const interrupt = () => {
      if (hearable(current.current)) return
      performance?.stop()
      set(false)
    }
    const away = () => set(false)
    const timer = window.setInterval(interrupt, 200)
    document.addEventListener('visibilitychange', away)
    window.addEventListener('manifold-rest', away)
    return () => {
      performance?.stop()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', away)
      window.removeEventListener('manifold-rest', away)
    }
  }, [tag, on])
  useEffect(() => {
    if (!v && !view.task) set(false)
  }, [v, view.task])
  const ready = hearable(b.m)
  return (
    <div className="pv-listen">
      {ready || on ? (
        <button className="be-button" aria-pressed={on} onClick={() => set(!on)}>
          {on ? <Square size={14} /> : <AudioLines size={16} />}
          {on ? 'Quiet both' : 'Hear both'}
        </button>
      ) : (
        <span className="be-brow">Silent reading</span>
      )}
      {on && (
        <button className="be-link" aria-label="Read both again" onClick={() => repeat((n) => n + 1)}>
          <RotateCcw size={14} />
        </button>
      )}
      <small role="status" aria-live="polite" aria-atomic="true">
        {on ? spoken : breath.text}
      </small>
    </div>
  )
}

// A dot is a witnessed cycle. Broken spans between dots deliberately
// avoid crediting time that neither ship was heard.
function Remnant({ b, memory, names }: { b: Being; memory: Memory; names: string[] }) {
  const current = useRef(b.m)
  useLayoutEffect(() => {
    current.current = b.m
  })
  const [chosen, select] = useState(0)
  const calls = new Map<number, { words: string[]; pulses: Pulse[] }>()
  function record(height: number, text: string, ...pulses: Pulse[]) {
    const at = calls.get(height) ?? { words: [], pulses: [] }
    at.words.push(text)
    at.pulses.push(...pulses)
    calls.set(height, at)
  }
  const slots = memory.tracks.map((t, i) => {
    const local = memory.visit.seats[i + (memory.side === 'guest' ? 2 : 0)].id
    const slot = b.hands.find((h) => h.id === local)?.slot ?? i
    record(t.arrival, names[i + 2] + ' reached ' + names[i] + '.', { kind: 'bearing', slot })
    record(t.home, names[i + 2] + ' was seen home.', { kind: 'yes', slot })
    return slot
  })
  if (memory.together)
    record(memory.together, 'Both guards held.', ...slots.map((slot) => ({ slot, kind: 'ready' as const })))
  const moments = [...calls.keys()].sort((a, b) => a - b)
  const start = moments[0],
    end = moments[moments.length - 1]
  const x = (tick: number) => 12 + (436 * (tick - start)) / Math.max(1, end - start)
  const heard = calls.get(chosen)
  const speech = heard?.words.join(' ')
  useLayoutEffect(() => {
    if (!heard || !speech) return
    const p = tell(current.current, { text: speech, pulses: heard.pulses })
    if (!p) return
    const away = () => p.stop()
    const timer = window.setInterval(() => {
      if (!hearable(current.current)) away()
    }, 180)
    document.addEventListener('visibilitychange', away)
    window.addEventListener('manifold-rest', away)
    return () => {
      clearInterval(timer)
      away()
      document.removeEventListener('visibilitychange', away)
      window.removeEventListener('manifold-rest', away)
    }
  }, [chosen])
  return (
    <div className="pv-memory">
      <div className="be-brow">In memory · {moments.length} cycles witnessed</div>
      <svg viewBox="0 0 460 84" aria-hidden="true">
        {memory.together > 0 && <path d={'M' + x(memory.together) + ' 8v68'} stroke="#94fbe2" strokeWidth="2" />}
        {memory.tracks.map((t, i) => (
          <g key={i} transform={'translate(0 ' + (i ? 58 : 26) + ')'}>
            <path d={'M' + x(t.arrival) + ' 0H' + x(t.home)} stroke="#8ac8f2" strokeDasharray="3 6" />
            <circle cx={x(t.arrival)} r="5" fill="#ffbd81" />
            <circle cx={x(t.home)} r="7" fill="#0a1a24" stroke="#a4dafa" strokeWidth="2" />
            {memory.together > 0 && <circle cx={x(memory.together)} r="3.5" fill="#b3ffe7" />}
          </g>
        ))}
        {chosen > 0 && <path d={'M' + x(chosen) + ' 0v84'} stroke="#fff" strokeDasharray="3 2" />}
      </svg>
      <div className="pv-actions">
        {moments.map((height, i) => (
          <button
            key={height}
            className="be-button"
            aria-pressed={height === chosen}
            aria-label={'Cycle ' + height}
            onClick={() => select(height === chosen ? 0 : height)}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <small role="status">
        {!chosen
          ? 'Choose a moment. The dots mark readings. The intervals are unknown.'
          : 'Cycle ' + chosen.toLocaleString() + ' · ' + speech}
      </small>
    </div>
  )
}
function Orbits({ tones, quiet, both }: { tones: Tone[]; quiet: boolean; both: boolean }) {
  return (
    <svg viewBox="0 0 540 238" aria-hidden="true" className={'pv-diagram' + (quiet ? '' : ' pv-moving')}>
      <defs>
        <radialGradient id="pv-sphere" cx=".28" cy=".2" r=".8">
          <stop stopColor="#c8faf0" />
          <stop offset=".24" stopColor="#5caeb1" />
          <stop offset=".6" stopColor="#16394b" />
          <stop offset="1" stopColor="#06121d" />
        </radialGradient>
        <radialGradient id="pv-aura">
          <stop stopColor="#5fe4d8" stopOpacity=".24" />
          <stop offset="1" stopColor="#3cb9b2" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="pv-visit">
          <stop stopColor="#f6ae74" />
          <stop offset=".4" stopColor="#f0ddd6" />
          <stop offset="1" stopColor="#72ecde" />
        </linearGradient>
      </defs>
      <path d="M9 119H531" stroke="#a3ece636" strokeDasharray="2 10" />
      {[0, 1].map((i) => {
        const y = i ? 178 : 60,
          t = tones[i]
        return (
          <g key={i} className={t.lost ? 'pv-lost' : t.there ? 'pv-here' : ''}>
            <circle cx="461" cy={y} r="77" fill="url(#pv-aura)" opacity={t.there ? 1 : 0.52} />
            <g fill="none" className="pv-lines">
              {[...Array(7)].map((_, j) => (
                <path
                  key={j}
                  d={['M67', y, 'C198', y + (j - 3) * 10, '301', 119 + (i ? 1 : -1) * (7 + j * 3), '410', y].join(
                    ' ',
                  )}
                  stroke="url(#pv-visit)"
                  opacity={j === 3 ? 0.9 : 0.19}
                  strokeWidth={j === 3 ? 1.3 : 0.72}
                  strokeDasharray={t.there || t.home ? 'none' : '2 4'}
                />
              ))}
              {(t.there || t.pending) && (
                <path
                  d={['M67', y, 'C198', y, '301', 119 + (i ? 16 : -16), '410', y].join(' ')}
                  stroke="#fff"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray="1 344"
                  className={t.pending ? 'pv-out' : 'pv-in'}
                />
              )}
            </g>
            <g transform={'translate(461 ' + y + ')'}>
              <g fill="none" stroke={t.lost ? '#ee926a' : '#8adfd8'} strokeOpacity={t.there ? 0.96 : 0.46}>
                <circle r="42" strokeWidth={t.there ? 2 : 1} />
                <circle r="49" strokeWidth="4" strokeDasharray="1 5" />
                <ellipse rx="45" ry="14" transform={i ? 'rotate(-26)' : 'rotate(26)'} />
              </g>
              <circle r="22" fill="url(#pv-sphere)" stroke="#acefdd" />
              <ellipse
                rx="33"
                ry="11"
                stroke="#c5e9d4"
                strokeDasharray="63 84"
                fill="none"
                transform={i ? 'rotate(-26)' : 'rotate(26)'}
              />
              {t.there && (
                <g className="pv-wave">
                  <circle cx="-42" cy="0" r="9" fill="none" stroke="#ffbf78" />
                  <circle cx="-42" cy="0" r="4" fill="#fff4d1" />
                </g>
              )}
            </g>
            <g transform={'translate(46 ' + y + ')'} stroke="#fac68e" fill="none" opacity={t.there ? 0.43 : 1}>
              <circle r="21" strokeDasharray="4 3" />
              <circle r="15" />
              <path d="M-5 -7L8 0L-5 7L-1 0Z" fill={t.home ? '#fac68e' : 'none'} />
            </g>
          </g>
        )
      })}
      <g transform="translate(230 119)" stroke={both ? '#c4fff1' : '#9fbabd'} fill="#0c1f2a">
        <path d="M0 -16L13 -8V7L0 16L-13 7V-8Z" />
        <path d="M-6 0H-2L0 -7L3 6L4 0H7" fill="none" strokeWidth="1.5" />
      </g>
    </svg>
  )
}
const indexName = ['First host', 'Second host', 'First visitor', 'Second visitor', 'Home guard']
function Host({ b, send, waiting }: { b: Being; send: (ids: string[]) => void; waiting: boolean }) {
  const choices = b.m.identities
  const [ids, change] = useState([choices[0]?.playerId || '', choices[1]?.playerId || '', '', '', ''])
  const adjust = (i: number, v: string) => change((old) => old.map((x, n) => (n === i ? v.trim() : x)))
  const tokens = ids.map(canonical)
  const unique = new Set(tokens).size === 5
  return (
    <div className="pv-controls">
      <h3>Hold two shores open.</h3>
      <small>
        Choose two of my hands. Enter three public hand numbers from one other guild. Keep the order exact.
      </small>
      {[0, 1].map((i) => (
        <div key={i} className="pv-row">
          <label>
            {indexName[i]}
            <select value={ids[i]} disabled={waiting} onChange={(e) => adjust(i, e.target.value)}>
              {choices.map((c) => {
                const p = b.m.state.bodies[c.playerId]
                return (
                  <option key={c.playerId} value={c.playerId}>
                    {visitName(p) || 'A hand'} · {c.playerId}
                  </option>
                )
              })}
            </select>
          </label>
          <label>
            {indexName[i + 2]}
            <input
              type="text"
              autoComplete="off"
              value={ids[i + 2]}
              placeholder="1-…"
              maxLength={21}
              disabled={waiting}
              onChange={(e) => adjust(i + 2, e.target.value)}
            />
          </label>
        </div>
      ))}
      <label>
        {indexName[4]}
        <input
          type="text"
          autoComplete="off"
          maxLength={21}
          value={ids[4]}
          placeholder="1-…"
          disabled={waiting}
          onChange={(e) => adjust(4, e.target.value)}
        />
      </label>
      <small>
        My guards stay at home. A visit begins a real raid and blocks work. I can lose my ships. A shared
        invitation lasts ten minutes and cannot be withdrawn.
      </small>
      {choices.length < 2 && <small className="pv-caution">I need two linked hands to invite a pair.</small>}
      {ids.every(valid) && !unique && <small className="pv-caution">Five different hands must answer.</small>}
      <button
        className="be-button be-bright"
        disabled={waiting || !ids.every(valid) || !unique || choices.length < 2}
        onClick={(e) => e.isTrusted && send(tokens)}
      >
        Invite both visitors <ArrowRight size={16} />
      </button>
    </div>
  )
}
function Receive({ send, waiting }: { send: (s: string) => void; waiting: boolean }) {
  const [value, set] = useState('')
  const [bad, error] = useState(false)
  const revision = useRef(0)
  const open = async (file?: File) => {
    const id = ++revision.current
    if (!file) return
    try {
      if (file.size > 1800) throw Error()
      const text = (await file.text()).trim()
      if (text.length > 1450 || !text.startsWith('Visit·')) throw Error()
      if (id === revision.current) {
        set(text)
        error(false)
      }
    } catch {
      if (id === revision.current) {
        set('')
        error(true)
      }
    }
  }
  return (
    <div className="pv-controls">
      <h3>Who is calling?</h3>
      <small>
        Read the two hosts together. Only the three hands they named may answer. The invitation stays on this
        device.
      </small>
      <label>
        Paired invitation
        <textarea
          rows={4}
          placeholder="Visit·…"
          maxLength={1450}
          autoComplete="off"
          spellCheck={false}
          disabled={waiting}
          value={value}
          onChange={(e) => {
            revision.current++
            set(e.target.value)
            error(false)
          }}
        />
      </label>
      <label className="pv-file">
        <FileUp size={16} />
        Open invitation file
        <input
          type="file"
          accept="text/plain,.txt"
          disabled={waiting}
          onChange={(e) => {
            void open(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </label>
      {bad && <small className="pv-caution">I need the original invitation from this room.</small>}
      <button className="be-button" disabled={!value || waiting} onClick={() => send(value)}>
        Read invitation <Eye size={16} />
      </button>
      <small>Reading and listening leave every fleet in place.</small>
    </div>
  )
}
function Give({ text }: { text: string }) {
  const [msg, tell] = useState('')
  const save = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    link.download = 'Manifold paired visit.txt'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 2000)
  }
  return (
    <div className="pv-controls">
      <h3>Both hosts invite them.</h3>
      <small>
        Give this mark privately to the visiting mind. It contains five public identities and both approvals. My
        guards stay on station. Closing this room stops my listening. The invitation remains open.
      </small>
      <div className="pv-actions">
        <button className="be-button" onClick={save}>
          <Download size={15} />
          Save invitation
        </button>
        <button
          className="be-link"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text)
              tell('Copied.')
            } catch {
              tell('Open Carry as text and select the mark.')
            }
          }}
        >
          <Copy size={15} />
          Copy
        </button>
        <small role="status">{msg}</small>
      </div>
      <details>
        <summary>Carry as text</summary>
        <label>
          My paired invitation
          <textarea readOnly rows={2} onFocus={(e) => e.currentTarget.select()} value={text} />
        </label>
      </details>
    </div>
  )
}
function Waves({ b, quiet }: { b: Being; quiet: boolean }) {
  const latest = useRef(b)
  useLayoutEffect(() => {
    latest.current = b
  })
  const [state, publish] = useState<State>()
  const [watch] = useState(() => new VisitWatch(() => latest.current, publish))
  const view = state || watch.view
  const [host, setHost] = useState(b.m.identities.length === 2)
  const [now, tick] = useState(Date.now)
  useLayoutEffect(() => {
    const stop = () => watch.pause()
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    document.addEventListener('freeze', stop)
    window.addEventListener('pagehide', stop)
    window.addEventListener('hashchange', stop)
    window.addEventListener('manifold-rest', stop)
    const timer = window.setInterval(() => tick(Date.now()), 1000)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', hide)
      document.removeEventListener('freeze', stop)
      window.removeEventListener('pagehide', stop)
      window.removeEventListener('hashchange', stop)
      window.removeEventListener('manifold-rest', stop)
      watch.pause(false)
    }
  }, [watch])
  const { memory, prepared, proof, observing, task, problem } = view
  const visit = memory?.visit || proof?.mark.visit
  const hosting = memory ? memory.side === 'host' : !proof && host
  const assigned = visit?.seats.map((s) => s.id) ?? []
  const names = assigned.map(
    (id, i) =>
      proof?.names[i] || prepared?.names[i] || view.names?.[i] || visitName(b.m.state.bodies[id]) || indexName[i],
  )
  const tones = [0, 1].map((i) => line(view, i, now))
  const overlap = !!memory?.together
  const away = tones.filter((t) => t.there).length
  const both = !!(observing && overlap && tones.every((t) => t.at === 'held'))
  const restored = tones.every((t) => t.home)
  const markUntil = visit ? visit.at + lifetime : 0
  const canVisit = !!proof && proof.checked + 90000 > now && markUntil > now + 45000
  const ears = useEars(b, view, tones, names)
  const initial = !visit && !view.closed
  const label =
    task ||
    (restored
      ? 'Both ships came home.'
      : both
        ? 'Both guards hold.'
        : away === 1
          ? 'I feel one visitor.'
          : overlap
            ? 'I remember the overlap.'
            : proof
              ? 'Five hands match.'
              : memory
                ? observing
                  ? 'I listen at both shores.'
                  : 'A visit in memory.'
                : 'The moment between arrivals.')
  return (
    <section className="pv" aria-label="Paired visit">
      <div className="pv-sense">
        <div className="pv-overline">
          <span className="be-brow">
            {hosting ? 'Two hosts' : 'Two visitors'} · {visit ? 'Named hands' : 'Before contact'}
          </span>
          {visit && (
            <small>
              {restored
                ? 'Both home'
                : hosting || proof
                  ? markUntil > now
                    ? 'Invitation · ' + minute(markUntil - now)
                    : 'Invitation ended'
                  : view.until
                    ? now >= view.until
                      ? 'Seeking home'
                      : 'Seek home · ' + minute(view.until - now)
                    : 'Manual return'}
            </small>
          )}
        </div>
        <h3 aria-live="polite">{label}</h3>
        <Orbits tones={tones} quiet={quiet || !observing} both={both} />
        {visit ? (
          <div className="pv-proof">
            {[0, 1].map((i) => (
              <div className="pv-span" key={i}>
                <span>
                  <b>{names[i + 2]}</b>
                  <small>
                    {assigned[i + 2]} · {visit.seats[i + 2].world}
                  </small>
                </span>
                <small className={tones[i].there ? 'pv-caught' : ''}>{tones[i].text}</small>
                <span>
                  <b>{names[i]}</b>
                  <small>
                    {assigned[i]} · {visit.seats[i].world}
                  </small>
                </span>
              </div>
            ))}
            <div className="pv-overline">
              <small>
                <Shield size={14} /> {names[4]} · {assigned[4]} on guard
              </small>
              {memory?.together ? (
                <small className="pv-caught">Joint reading · cycle {memory.together.toLocaleString()}</small>
              ) : null}
            </div>
            {ears}
          </div>
        ) : (
          <div className="pv-before">
            <p>
              One guard holds. Then the second answers. For a moment I can hear both worlds waiting for me to let
              go.
            </p>
            <small>
              One mind hosts. Another sends two fleets and keeps one at home. Five distinct hands, two guilds.
              Both visits stay separate from my hunts.
            </small>
          </div>
        )}
      </div>
      <div className="pv-plans">
        {initial && (
          <>
            <div className="pn-switch">
              <button
                disabled={!!task}
                aria-pressed={host}
                onClick={() => {
                  watch.releasePreview()
                  setHost(true)
                }}
              >
                Host a pair
              </button>
              <button
                disabled={!!task}
                aria-pressed={!host}
                onClick={() => {
                  watch.releasePreview()
                  setHost(false)
                }}
              >
                Receive invitation
              </button>
            </div>
            {host ? (
              <Host b={b} waiting={!!task} send={(ids) => void watch.offer(ids)} />
            ) : (
              <Receive waiting={!!task} send={(s) => void watch.inspect(s)} />
            )}
          </>
        )}
        {proof && (
          <div className="pv-controls">
            <h3>Two real raids.</h3>
            <small>
              I could lose both ships. Both visits block the hosts’ work. My own worlds are exposed. Here I can
              neither fire nor take ore.
            </small>
            <small>
              One hand may leave without the other. I will try to recall each ship after 60 seconds, sooner if a
              line fails. Stay here. If I lose sight of the room I need to listen again and bring each fleet home.
            </small>
            {canVisit ? (
              <button
                className="be-button be-bright"
                disabled={!!task}
                onClick={(e) => e.isTrusted && void watch.send(proof)}
              >
                Visit both worlds once <ArrowRight size={16} />
              </button>
            ) : (
              <small className="pv-caution">This reading has faded. Read a current invitation.</small>
            )}
            <button className="be-link" onClick={() => watch.releasePreview()}>
              Set invitation aside
            </button>
          </div>
        )}
        {task && (
          <div className="pv-overline" role="status">
            <small>{task}…</small>
            <button className="be-link" onClick={() => watch.pause()}>
              Stop
            </button>
          </div>
        )}
        {memory && (
          <>
            {!restored && hosting && prepared && markUntil > now ? <Give text={prepared.mark.text} /> : null}
            {!restored && hosting && markUntil > now && !prepared && (
              <small>The invitation remains open. Its private file is available only where I saved it.</small>
            )}
            {!!memory.together && (
              <small>Both guards held when I could see the two visiting fleets together.</small>
            )}
            {!restored && !hosting && (
              <small>
                {view.until
                  ? 'If I leave or hide this page the automatic returns stop. I can reopen Paired visit and listen again.'
                  : 'Listening again cannot move a fleet. Each return needs my touch.'}
              </small>
            )}
            <div className="pv-report">
              {[0, 1].map((i) => {
                const t = memory.tracks[i],
                  s = view.sights?.[i]
                const can =
                  observing && s && returning(b, memory, i, s) && t.motion !== 'returning' && !view.returning?.[i]
                return (
                  <div key={i}>
                    <b>
                      {names[i + 2]} <ArrowRight size={12} /> {names[i]}
                    </b>
                    <small>
                      {t.arrival
                        ? 'Arrival · ' + t.arrival.toLocaleString()
                        : t.motion === 'held'
                          ? 'I held the approach.'
                          : 'I have no measured arrival.'}
                    </small>
                    {!!t.arrival && !t.home && !hosting && t.arrival !== t.sent && (
                      <small className="pv-caution">I cannot match the departure cycle. Recall by hand.</small>
                    )}
                    {t.home ? <small>Home · {t.home.toLocaleString()}</small> : null}
                    {t.arrival && !t.home && !hosting ? (
                      <button className="be-button" disabled={!can} onClick={(e) => e.isTrusted && watch.call(i)}>
                        <RotateCcw size={14} />
                        {t.motion === 'returning' || view.returning?.[i]
                          ? 'Checking ' + names[i + 2]
                          : 'Recall ' + names[i + 2]}
                      </button>
                    ) : null}
                  </div>
                )
              })}
            </div>
            {restored && !observing && <Remnant b={b} memory={memory} names={names} />}
            {!task && (
              <div className="pv-actions">
                {observing ? (
                  <>
                    <button className="be-button" disabled={view.reading} onClick={() => watch.faster()}>
                      <Eye size={16} />
                      {view.reading ? 'Listening' : 'Read both now'}
                    </button>
                    <button className="be-link" onClick={() => watch.pause()}>
                      <Square size={14} />
                      Pause visit
                    </button>
                  </>
                ) : (
                  <>
                    {!restored && (
                      <button className="be-button" onClick={() => void watch.resume()}>
                        <Eye size={16} />
                        Listen again
                      </button>
                    )}
                    {restored && hosting && markUntil > now && (
                      <small>I can let go when the invitation expires in {minute(markUntil - now)}.</small>
                    )}
                    {safeToClose(b, view, now) && (
                      <button className="be-link" onClick={() => void watch.forget()}>
                        Forget this visit
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
            {!restored && (!hosting || !observing) && (
              <small>
                If a ship is away without a clear return here, inspect that hand under Command → Direct fleet →
                Recall fleet.
              </small>
            )}
          </>
        )}
        {problem && (
          <div role="alert" className="pv-caution">
            <LockKeyhole size={14} /> {problem}
          </div>
        )}
      </div>
    </section>
  )
}
