import { guildRead } from './orders'
import { raidResult } from './strategy'
import record from './contact-record.json'
import { useEffect, useId, useRef, useState } from 'react'
import { Download, Ear, FileUp, Pause, Play, SlidersHorizontal, Unlink, X } from 'lucide-react'
import { useMind } from './model'
import { sound } from './hearing'
import {
  align,
  blank,
  causes,
  cue,
  delays,
  describe,
  disagrees,
  fromWatch,
  keepPair,
  lesson,
  loadAccount,
  loadPair,
  maxSize,
  names,
  options,
  prepare,
  same,
  sides,
  type Account,
  type Cause,
  type Fragment,
  type Moment,
  type Pair,
  type Selection,
  type Side,
} from './accounts'
import './accounts.css'

const json = (data: object) => JSON.stringify(data, null, 2)
function save(text: string, name: string) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  a.href = url
  a.download = 'manifold-' + name + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
function clocks(m: Moment) {
  if (m.gap) return !m.left && !m.right ? 'Both silent' : m.left ? 'No home fragment' : 'No visitor fragment'
  if (m.skew === null) return 'Clock missing'
  if (!m.skew) return 'Same cycle'
  return (
    'Home clock ' + (m.skew > 0 ? '+' : '−') + Math.abs(m.skew) + (Math.abs(m.skew) === 1 ? ' cycle' : ' cycles')
  )
}

// Plot both recollections around fixed cause positions. Moving the slider
// separates them in space, never snapping clocks to an invented common time.
function Traces({ moments, spread, index }: { moments: Moment[]; spread: number; index: number }) {
  const id = useId()
  const x = (i: number) => 80 + i * 160
  return (
    <svg className="ac4-traces" aria-hidden viewBox="0 0 960 220">
      <defs>
        {sides.map((s, i) => (
          <radialGradient key={s} id={id + s}>
            <stop stopColor={i ? '#a1faff' : '#ffbc84'} stopOpacity=".64" />
            <stop offset="1" stopColor={i ? '#88fdeb' : '#ec8e4d'} stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>
      {moments.map((m, i) => {
        const active = i === index
        return (
          <g key={m.cause}>
            <line
              x1={x(i)}
              y1="12"
              x2={x(i)}
              y2="208"
              stroke={active ? '#fef4db88' : '#77979c5a'}
              strokeDasharray={active ? '2 3' : '1 6'}
            />
            {disagrees(m) && <path d={'M' + (x(i) - 5) + ' 9 l5 -5 5 5 -5 5z'} fill="#ff9d95" />}
            {sides.map((side, j) => {
              const dir = j ? 1 : -1
              const f = j ? m.right : m.left
              const dx = m.skew
                ? (dir * Math.sign(m.skew) * Math.min(31, Math.abs(m.skew) * 7) * spread) / 100
                : 0
              const y = 110 + dir * (12 + spread * 0.45)
              const ink = j ? '#98f9e3' : '#ffbb89'
              const amp = active ? 1.1 : 0.75
              // A gap is drawn as an empty socket, with no connecting thread across it.
              if (!f)
                return <circle key={side} cx={x(i)} cy={y} r="8" fill="none" stroke={ink} strokeDasharray="2 5" />
              return (
                <g key={side} transform={'translate(' + x(i) + ' ' + y + ')'}>
                  <circle
                    cx={dx}
                    r={active ? 65 : 37}
                    fill={'url(#' + id + side + ')'}
                    opacity={active ? 0.9 : 0.4}
                  />
                  {Array.from({ length: 22 }, (_, k) => {
                    const t = k / 21
                    const relief = ['taken', 'fallen'].includes(f.effect)
                    const h = dir * (relief !== !!j ? 1 : -0.58) * amp * (16 + 44 * Math.sin(t * Math.PI))
                    return (
                      <path
                        key={k}
                        fill="none"
                        stroke={ink}
                        strokeOpacity={(active ? 0.55 : 0.31) * (k % 4 ? 0.44 : 1)}
                        strokeWidth={k % 3 ? 0.85 : 1.5}
                        d={
                          'M-80 0 Q' +
                          (-46 + dx / 2) +
                          ' ' +
                          (8 * Math.sin(9 * t) + dir * 4) +
                          ' ' +
                          (dx - 12) +
                          ' ' +
                          h * 0.26 +
                          ' Q' +
                          dx +
                          ' ' +
                          h * 1.8 +
                          ' ' +
                          (dx + 13) +
                          ' ' +
                          h * 0.16 +
                          ' Q' +
                          (dx + 28) +
                          ' ' +
                          -h * (0.7 - t * 0.43) +
                          ' 80 0'
                        }
                      />
                    )
                  })}
                  <circle cx={dx} r={active ? 12 : 6} strokeWidth="1" stroke={ink} fill="#061319" />
                  <circle cx={dx} r={active ? 5 : 2.8} fill={active ? '#fff' : ink} />
                </g>
              )
            })}
          </g>
        )
      })}
    </svg>
  )
}
function Reader({ label, accept }: { label: string; accept: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button onClick={() => input.current?.click()}>
        <FileUp size={15} />
        {label}
      </button>
      <input
        hidden
        ref={input}
        aria-label={label + ' file'}
        type="file"
        accept=".json,application/json"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) accept(file)
        }}
      />
    </>
  )
}

function Editor({ pair, apply, cancel }: { pair: Pair; apply: (a: Account) => void; cancel: () => void }) {
  const m = useMind()
  const [draft, set] = useState(() =>
    blank(
      pair.visitor && !pair.home ? 'home' : 'visitor',
      pair.home?.exercise || pair.visitor?.exercise ? undefined : pair.home || pair.visitor,
    ),
  )
  const [picks, choose] = useState<Selection>({})
  const [source, select] = useState('notes')
  const [ok, review] = useState(false)
  // Keep these reports frozen even if the active watch changes during editing.
  const [records] = useState(() =>
    m.own && !m.preview
      ? m.campaign.records
          .filter((r) => m.identities.some((i) => i.playerId === r.actor.id))
          .flatMap((r) => fromWatch(r) ?? [])
      : [],
  )
  const side = draft.side
  const edit = (next: Account, selection = picks) => {
    review(false)
    set(next)
    choose(selection)
  }
  function load(next: string, who = side) {
    select(next)
    const other = who === 'visitor' ? pair.home : pair.visitor
    edit(
      next === 'notes'
        ? blank(who, other?.exercise ? undefined : other)
        : next === 'example'
          ? lesson()[who]
          : records[+next],
      {},
    )
  }
  function change(cause: Cause, value: Partial<Fragment>, selection = picks) {
    const f = draft.fragments.find((f) => f.cause === cause) ?? {
      cause,
      effect: options(cause)[0],
      cycle: null,
      keep: false,
    }
    edit(
      { ...draft, fragments: [...draft.fragments.filter((f) => f.cause !== cause), { ...f, ...value }] },
      selection,
    )
  }
  const account = prepare(draft, picks)
  const text = account ? json(account) : ''
  return (
    <section className="ac4-edit" aria-label="Prepare my account">
      <div className="ac4-row">
        <h3>What may leave me?</h3>
        <button onClick={cancel}>
          <X size={15} />
          Close editor
        </button>
      </div>
      <p>
        Choose your side. Every fragment starts private. Select only what your counterpart may compare. Mark a
        fragment to let them keep it with theirs.
      </p>
      <div className="ac4-inputs">
        <label>
          My side
          <select value={side} onChange={(e) => load('notes', e.target.value as Side)}>
            <option value="visitor">Visitor</option>
            <option value="home">Home</option>
          </select>
        </label>
        <label>
          Source
          <select value={source} onChange={(e) => load(e.target.value)}>
            <option value="notes">My recollection</option>
            <option value="example">Simulated exercise</option>
            {side === 'visitor' &&
              records.map((r, i) => (
                <option key={i} value={i}>
                  My return · {r.departure}
                </option>
              ))}
          </select>
        </label>
        {(['planet', 'fleet', 'departure'] as const).map((key, i) => (
          <label key={key}>
            {['Planet number', 'Visiting fleet', 'Departure cycle'][i]}
            <input
              disabled={source !== 'notes'}
              type="number"
              inputMode="numeric"
              min={1}
              value={draft[key] || ''}
              onChange={(e) => edit({ ...draft, [key]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      <p>
        Use the same three public references on both sides. Enter the number after each dash. Leave an uncertain
        clock empty.
      </p>
      {causes.map((cause) => {
        const f = draft.fragments.find((f) => f.cause === cause)
        if (source !== 'notes' && !f) return null
        const included = !!picks[cause]
        return (
          <div className="ac4-pick" key={cause}>
            <label>
              <input
                type="checkbox"
                checked={included}
                onChange={(e) =>
                  change(cause, {}, { ...picks, [cause]: e.target.checked ? 'compare' : undefined })
                }
              />
              {names[cause]}
            </label>
            <select
              aria-label={names[cause] + ' observation'}
              disabled={!included || source !== 'notes'}
              value={f?.effect ?? options(cause)[0]}
              onChange={(e) => change(cause, { effect: e.target.value as Fragment['effect'] })}
            >
              {options(cause).map((v) => (
                <option key={v} value={v}>
                  {describe(v, side)}
                </option>
              ))}
            </select>
            <input
              aria-label={names[cause] + ' cycle'}
              disabled={!included || source !== 'notes'}
              type="number"
              inputMode="numeric"
              min={1}
              value={f?.cycle ?? ''}
              placeholder="Cycle"
              onChange={(e) => change(cause, { cycle: e.target.value ? Number(e.target.value) : null })}
            />
            <label>
              <input
                type="checkbox"
                checked={picks[cause] === 'keep'}
                disabled={!included}
                onChange={(e) => edit(draft, { ...picks, [cause]: e.target.checked ? 'keep' : 'compare' })}
              />
              Allow keeping
            </label>
          </div>
        )
      })}
      <div className="ac4-review">
        <div>
          <small>Exact file preview</small>
          <pre>
            {text ||
              'Choose at least one fragment and check the public references and clocks. Use whole, positive numbers.'}
          </pre>
        </div>
        <div>
          <p>
            Files travel by hand. This room sends nothing. Your references may identify the raid. Anyone with a
            file can copy it. Erasing a pairing only clears this room.
          </p>
          <label>
            <input type="checkbox" disabled={!account} checked={ok} onChange={(e) => review(e.target.checked)} />I
            allow this selection
          </label>
          <div className="ac4-buttons">
            <button disabled={!account || !ok} onClick={() => save(text, side)}>
              <Download size={15} />
              Download my account
            </button>
            <button disabled={!account || !ok} onClick={() => account && apply(account)}>
              Use my selection
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}

export function Accounts() {
  const m = useMind()
  const [pair, set] = useState<Pair>(lesson)
  const [spread, move] = useState(68)
  const [index, mark] = useState(5)
  const [playing, play] = useState(false)
  const [editing, edit] = useState(false)
  const [keeping, keep] = useState(false)
  const [note, say] = useState('')
  const pending = useRef(0)
  // Loading one file over a built-in example must never supply the other side.
  const fresh = useRef(true)
  const timers = useRef<number[]>([])
  const hearing = useRef(m.hearing)
  hearing.current = m.hearing
  const moments = align(pair)
  const frame = moments[index]
  const first = moments.findIndex(disagrees)
  const joint = frame && keepPair(pair, frame.cause)
  const rehearsal = !!(pair.visitor?.exercise || pair.home?.exercise)
  const participant = m.preview
    ? undefined
    : m.identities.find(({ playerId }) => {
        const body = m.state.bodies[playerId]
        return (
          pair.visitor &&
          !rehearsal &&
          body &&
          (body.fleetId === '9-' + pair.visitor.fleet || body.planetId === '2-' + pair.visitor.planet)
        )
      })
  const [reading, checking] = useState(false)
  async function checkVisit() {
    if (!participant || !pair.visitor || reading) return
    const n = ++pending.current,
      source = participant.playerId,
      a = pair.visitor
    checking(true)
    stop()
    say('Listening to the last raids.')
    try {
      const rows = await guildRead<Parameters<typeof raidResult>[0]>(
        '/planet-activity/player/' +
          source +
          '/page/1?category=raid_status&order=desc&limit=25&since_height=' +
          a.departure,
        source,
      )
      if (pending.current !== n) return
      // A later raid by this same fleet must never corroborate this one.
      const limits = [a, pair.home]
        .map((x) => x?.fragments.find((f) => f.cause === 'resolution')?.cycle)
        .filter((n): n is number => !!n)
      if (!limits.length) {
        say('I need an outcome cycle to bound the search.')
        return
      }
      const result = raidResult(
        rows.filter((row) => Number(row.block_height) <= Math.max(...limits)),
        '9-' + a.fleet,
        '2-' + a.planet,
        a.departure - 1,
      )
      if (!result?.height) {
        say('I cannot match an outcome in my recent memories.')
        return
      }
      const outcome =
        result.action === 'won' ? 'Raid succeeded' : result.action === 'lost' ? 'Defeat' : 'Withdrawal'
      say('My recent memory · ' + outcome + ' · cycle ' + result.height + '. Both contributions stay as written.')
    } catch {
      if (n === pending.current) say('My recent memories are out of reach.')
    } finally {
      checking(false)
    }
  }
  function clear() {
    if (!timers.current.length) return
    for (const id of timers.current) window.clearTimeout(id)
    timers.current = []
    if (!sound.isolated) sound.stop(true)
  }
  function stop() {
    clear()
    play(false)
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      pending.current++
      clear()
    }
  }, [])
  function emit(frame: Moment, value: number) {
    const offset = delays(frame, value)
    sides.forEach((side, i) => {
      const part = i ? frame.right : frame.left
      if (!part) return
      timers.current.push(
        window.setTimeout(() => {
          const h = hearing.current
          if (!h.active || document.hidden || sound.isolated || h.scanning || (h.caption?.priority ?? 0) >= 70)
            return
          sound.play(cue(part, side), i, true, 0.78)
        }, offset[i]),
      )
    })
  }
  function choose(i: number, value = spread) {
    stop()
    mark(i)
    keep(false)
    say('')
    emit(moments[i], value)
  }
  function start() {
    if (playing) {
      stop()
      return
    }
    stop()
    play(true)
    keep(false)
    say('')
    // The six positions come from observable causes, not wall time. An absent
    // contribution consumes its place without synthesizing another voice.
    const step = (i: number) => {
      if (i >= moments.length) {
        play(false)
        return
      }
      mark(i)
      emit(moments[i], spread)
      timers.current.push(window.setTimeout(() => step(i + 1), 1820))
    }
    step(0)
  }
  function replace(next: Pair, fromAccount = false) {
    fresh.current = !fromAccount
    pending.current++
    stop()
    edit(false)
    keep(false)
    say('')
    set(next)
    mark(
      Math.max(
        0,
        align(next).findIndex((f) => f.left && f.right),
      ),
    )
  }
  function accept(a: Account) {
    const other = fresh.current ? undefined : a.side === 'visitor' ? pair.home : pair.visitor
    if (other && !same(a, other)) {
      say('The planet, fleet or departure differs. Erase this pairing to start another.')
      return
    }
    replace({ ...(other ? pair : {}), [a.side]: a }, true)
  }
  async function read(file: File, target: Side | 'pair') {
    const n = ++pending.current
    stop()
    keep(false)
    edit(false)
    say('')
    try {
      if (file.size > maxSize) throw Error('Choose a Manifold file up to 8 KB.')
      const text = await file.text()
      if (pending.current !== n) return
      if (target === 'pair') replace(loadPair(text))
      else accept(loadAccount(text, target))
    } catch (err) {
      if (n === pending.current) say(err instanceof Error ? err.message : 'I lost the file.')
    }
  }
  return (
    <section className="ac4-room" aria-label="Both sides of first contact">
      <div className="ac4-row">
        <div>
          <small>
            {rehearsal ? 'Simulated exercise' : frame ? 'Two local accounts · unverified' : 'Local files'} · Raid
            memory
          </small>
          <h2>Both sides of first contact</h2>
        </div>
        <button onClick={() => replace({})}>
          <Unlink size={16} />
          Erase pairing
        </button>
      </div>
      {frame ? (
        <div className="ac4-field">
          <div className="ac4-read" aria-live="polite">
            {sides.map((s, i) => {
              const part = i ? frame.right : frame.left
              return (
                <div key={s}>
                  <small>{i ? 'Right · Home' : 'Left · Visitor'}</small>
                  <h3>{part ? describe(part.effect, s) : 'A gap.'}</h3>
                  <span>{!part ? 'No contribution' : part.cycle ? 'Cycle ' + part.cycle : 'Clock withheld'}</span>
                </div>
              )
            })}
            <div className="ac4-seam" data-conflict={disagrees(frame)}>
              <small>{names[frame.cause]}</small>
              <strong>
                {frame.gap
                  ? 'Gap'
                  : frame.conflict
                    ? 'We disagree'
                    : frame.skew
                      ? 'Clocks differ'
                      : 'Same observation'}
              </strong>
              <span>{clocks(frame)}</span>
            </div>
          </div>
          <Traces index={index} spread={spread} moments={moments} />
          <div className="ac4-events">
            {moments.map((o, i) => (
              <button key={o.cause} aria-pressed={i === index} onClick={() => choose(i)}>
                <strong>0{i + 1}</strong>
                {names[o.cause]}
                <span>{o.gap ? 'Gap' : o.conflict ? 'Disagree' : o.skew ? 'Clock drift' : '·'}</span>
              </button>
            ))}
          </div>
          <div className="ac4-console">
            <button className="ac4-play" onClick={start}>
              {playing ? <Pause size={15} /> : <Play size={15} />}
              {playing ? 'Stop replay' : 'Play both sides'}
            </button>
            <label>
              Pull apart <span>{spread}%</span>
              <input
                type="range"
                min={0}
                max={100}
                value={spread}
                onChange={(e) => {
                  stop()
                  move(+e.target.value)
                }}
                onPointerUp={() => choose(index)}
                onKeyUp={(e) => {
                  if (
                    [
                      'ArrowLeft',
                      'ArrowRight',
                      'ArrowUp',
                      'ArrowDown',
                      'PageUp',
                      'PageDown',
                      'Home',
                      'End',
                    ].includes(e.key)
                  )
                    choose(index)
                }}
              />
            </label>
            <button
              disabled={first < 0}
              onClick={() => {
                move(100)
                choose(first, 100)
              }}
            >
              <SlidersHorizontal size={15} />
              Find first difference
            </button>
            <button
              disabled={!joint}
              onClick={() => {
                stop()
                keep(!keeping)
              }}
              aria-pressed={keeping}
            >
              <Download size={15} />
              Keep this fragment
            </button>
          </div>
          <p>
            {!m.hearing.active ? 'Sound is off. Choose Listen or press M to hear the two sides. ' : ''}Match by
            cause. Pull apart to hear a clock difference as two impacts. An empty ring stays silent.{' '}
            {!joint ? 'Keeping needs permission from both sides.' : ''}
          </p>
          {keeping && joint && (
            <div className="ac4-review">
              <div>
                <small>Exact file preview · {names[frame.cause]}</small>
                <pre>{json(joint)}</pre>
              </div>
              <div>
                <p>
                  Both files allow this moment to be kept. The download includes the public references and the two
                  readings. External copies remain after erasure.
                </p>
                <button onClick={() => save(json(joint), 'overlap')}>
                  <Download size={15} />
                  Download shared fragment
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="ac4-absent">
          <Ear size={39} />
          <h3>
            {pair.visitor
              ? 'Waiting for the home account.'
              : pair.home
                ? 'Waiting for the visitor account.'
                : 'No memory shared.'}
          </h3>
          <p>
            {pair.visitor || pair.home
              ? 'A file can tell me what one side saw. The other side is still silent.'
              : 'Load two accounts of the same raid, or play the simulated exercise.'}
          </p>
        </div>
      )}
      <div className="ac4-files">
        <div className="ac4-buttons">
          <Reader label="Load visitor" accept={(f) => read(f, 'visitor')} />
          <Reader label="Load home" accept={(f) => read(f, 'home')} />
          <Reader label="Load kept fragment" accept={(f) => read(f, 'pair')} />
          <button
            onClick={() => {
              replace({
                visitor: loadAccount(JSON.stringify(record.accounts.visitor), 'visitor'),
                home: loadAccount(JSON.stringify(record.accounts.home), 'home'),
              })
              say('Two public views of the same visit. We saw arrival and withdrawal. The gaps stay silent.')
            }}
          >
            Vela &amp; Iris
          </button>
          {participant && (
            <button disabled={reading} onClick={checkVisit}>
              Check my memory
            </button>
          )}
          <button onClick={() => replace(lesson())}>Simulated exercise</button>
        </div>
        <p>
          Each person edits their own side and chooses what to share. Exchange files privately. Leaving clears
          this pairing. Files cannot prove identity.
        </p>
        <div role="status">{note}</div>
        {editing ? (
          <Editor pair={pair} apply={accept} cancel={() => edit(false)} />
        ) : (
          <button
            onClick={() => {
              stop()
              keep(false)
              say('')
              pending.current++
              edit(true)
            }}
          >
            Prepare my side
          </button>
        )}
      </div>
    </section>
  )
}
