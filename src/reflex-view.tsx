import { useEffect, useState, useRef } from 'react'
import {
  Waves,
  Zap,
  Split,
  RotateCcw,
  Square,
  Ear,
  ChevronDown,
  Check,
  Minus,
  Pencil,
  CopyCheck,
} from 'lucide-react'
import { num, useMind, Label } from './model'
import { audition, cancelAuditions, sound } from './hearing'
import { point } from './sonify'
import { branch, cues, worlds, type Stage, type Playback, type ShadowRecord } from './reflex'
import './reflex.css'

const watts = (n: number) => num(n, 3) + ' W'
const diff = (n: number) => (n < 0 ? '−' : '+') + watts(Math.abs(n))
const number = (n: number) => String(n + 1).padStart(2, '0')

// Match the bearings in the live field. The new connection takes a free
// position, leaving every existing body and its corresponding sound in place.
const bearings = worlds.map((name, i) => {
  const { x, y } = point(i)
  const theta = Math.atan2(y, x)
  return { name, x: 50 + 40 * Math.cos(theta), y: 50 + 40 * Math.sin(theta), angle: (theta * 180) / Math.PI }
})
function Branch({ stage, flash, playing }: { stage: Stage; flash: number; playing: boolean }) {
  const [slot, choose] = useState(0)
  const { capacity, connected, margin, newcomer, load } = branch(stage)
  const selected = slot < connected ? slot : 0
  const supply = selected === 10 ? newcomer! : margin
  return (
    <div className="replay-map">
      <div className="power-ring">
        <svg aria-hidden viewBox="-100 -100 200 200" fill="none">
          <circle r="92" strokeDasharray=".5 2" stroke="#658598" />
          <circle r="80" stroke="#54768655" />
          <circle r="48" stroke="currentColor" strokeOpacity=".4" />
          <circle r="43" stroke="currentColor" strokeDasharray="9 3" strokeOpacity=".24" />
          {bearings.map(({ name, angle }, i) => (
            <g
              key={name}
              transform={'rotate(' + angle + ')'}
              className={i >= connected ? 'future' : i === 10 ? 'newcomer' : ''}
            >
              <path
                d="M48 0 C58 0 62 -6 74 -1"
                stroke="currentColor"
                strokeDasharray={i >= connected || (margin < 0 && i < 10) ? '2 2' : undefined}
                strokeWidth={i === flash || flash === -2 || i === selected ? 1.5 : 0.65}
              />
              {i < 10 && <path d="M91 -4 V4" strokeWidth="2" stroke="currentColor" />}
              {i < 10 && (
                <path d="M95 -4 V4" strokeWidth="2" stroke={stage === 'stagger' ? '#31414d' : 'currentColor'} />
              )}
            </g>
          ))}
        </svg>
        <div className="branch-share">
          <small>{connected} linked</small>
          <b>
            {num(capacity, 1)} <span>W</span>
          </b>
          <small>Each</small>
        </div>
        {bearings.map(({ name, x, y }, i) => (
          <button
            key={name}
            style={{ left: x + '%', top: y + '%' }}
            className={
              'power-seat' +
              (i === 10 ? ' newcomer' : '') +
              (i === flash || (flash === -2 && i < 10) ? ' lit' : '')
            }
            title={name}
            aria-label={'Inspect ' + name}
            aria-pressed={selected === i}
            disabled={i >= connected}
            onClick={() => {
              choose(i)
              if (!playing) audition(i < 10 && margin < 0 ? 'power' : 'recovery', i)
            }}
          >
            {i >= connected ? '+' : number(i)}
          </button>
        ))}
      </div>
      <div className="branch-local">
        <strong>{worlds[selected]}</strong> · {watts(selected === 10 ? 25 : load)} load
        <b className={supply < 0 ? 'short' : ''}>{diff(supply)}</b>
      </div>
    </div>
  )
}

const explanation: Record<Stage, string> = {
  before:
    'I have 5 W left on each of ten worlds. Play the arrival of an eleventh body as ten warnings or a single cue.',
  arrival:
    'Dawn joins at 25 W. The branch now divides equally eleven ways. All ten working bodies fall 93.182 W short, even at full charge.',
  stagger:
    'I rest the ten extractors. Every ship and refinery stays powered. I can switch rigs later, one at a time.',
  supply: 'Another 1,200 W at the source restores the original share. Both rigs can run on every world.',
  elsewhere:
    'I keep Dawn off this branch. The original ten keep their margin. I still need to find a supply for Dawn.',
}

function Feedback({ record }: { record: ShadowRecord }) {
  const { shadow } = useMind()
  const [amending, edit] = useState(false)
  const [note, change] = useState('')
  const { name, load, draw, capacity, decision, source, mode } = record
  const live = source === 'live'
  const current = shadow.pending.some((r) => r.id === record.id)
  return (
    <div className="shadow-case">
      <small>
        {live
          ? (current ? 'Observed now' : 'Past observation') + ' · Cycle ' + num(record.height)
          : 'Rehearsal · ' + mode}
      </small>
      <h3>Rest one extractor on {name}?</h3>
      <p className="notice">
        {watts(capacity)} available. Resting it would move demand from {watts(load)} to {watts(load - draw)},
        leaving {watts(capacity - load + draw)} free.
      </p>
      {decision ? (
        <div className="verdict-line">
          <CopyCheck size={16} />
          {decision === 'accept'
            ? 'Accepted'
            : decision === 'decline'
              ? 'Declined'
              : 'Amended · ' + record.amendment}
        </div>
      ) : amending ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            shadow.respond(record.id, 'amend', note)
          }}
        >
          <input
            className="field"
            aria-label="Change to this proposal"
            value={note}
            autoFocus
            required
            placeholder="Wait two cycles before resting it"
            maxLength={160}
            onChange={(e) => change(e.target.value)}
          />
          <div className="row">
            <button type="submit" className="secondary" disabled={!note.trim()}>
              Save amendment
            </button>
            <button type="button" className="text-link" onClick={() => edit(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="reflex-choice row">
          <button onClick={() => shadow.respond(record.id, 'accept')}>
            <Check /> Accept
          </button>
          <button onClick={() => shadow.respond(record.id, 'decline')}>
            <Minus /> Decline
          </button>
          <button onClick={() => edit(true)}>
            <Pencil /> Amend
          </button>
        </div>
      )}
    </div>
  )
}

function Shadow({ trial, example }: { trial: string; example: () => void }) {
  const { shadow } = useMind()
  const { records, pending } = shadow
  const [selected, choose] = useState('')
  const record = records.find((r) => r.id === (selected || trial)) || pending[0] || records[0]
  return (
    <>
      <Label icon={Split}>Shadow reflex · Read only</Label>
      <div className="shadow-grid">
        <div>
          <h3>What would I rest?</h3>
          <p className="notice">
            I watch for an overloaded body with one idle extractor and no mining streak. I consider resting it
            only if that restores power. A real stop would end the booking. Restarting needs 500 W and two cycles
            of charge.
          </p>
          <p className="notice">I can see work in this tab only. Your responses stay here. No orders are sent.</p>
          <div className="reflex-counts">
            {(['live', 'rehearsal'] as const).map((source) => {
              const entries = records.filter((r) => r.source === source)
              const count = (key: string) => entries.filter((r) => r.decision === key).length
              return (
                <div key={source}>
                  <span>{source === 'live' ? 'Live' : 'Practice'}</span>
                  {count('accept')} accepted · {count('decline')} declined · {count('amend')} amended
                </div>
              )
            })}
          </div>
        </div>
        <div>
          {!!records.length && (
            <label className="shadow-selector">
              <select
                aria-label="Review a shadow proposal"
                value={record.id}
                onChange={(e) => choose(e.target.value)}
              >
                {records.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} · {r.source === 'live' ? 'Cycle ' + num(r.height) : 'Practice ' + (r.mode || '')} ·{' '}
                    {new Date(r.at).toLocaleTimeString()} {r.decision ? '✓' : ''}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} />
            </label>
          )}
          {record ? (
            <Feedback key={record.id} record={record} />
          ) : (
            <p className="notice">
              No live proposals yet. Rehearse the decision on Vesper, one of the ten working worlds.
            </p>
          )}
          <div className="row shadow-links">
            {pending.length > 0 && (
              <button className="text-link" onClick={() => choose(pending[0].id)}>
                {pending.length} live to review
              </button>
            )}
            <button
              className="text-link"
              onClick={() => {
                choose('')
                example()
              }}
            >
              Try a rehearsal
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

export function ReflexView() {
  const { shadow, hearing } = useMind()
  const [stage, setStage] = useState<Stage>('before')
  const [mode, setMode] = useState<Playback>('grouped')
  const [playing, setPlaying] = useState(false)
  const [flash, setFlash] = useState(-1)
  const [trial, setTrial] = useState('')
  const timers = useRef<number[]>([])
  function cancel() {
    for (const timer of timers.current) window.clearTimeout(timer)
    timers.current = []
    cancelAuditions()
    if (sound.isolated) sound.training(null)
  }
  useEffect(() => cancel, [])
  function reset() {
    cancel()
    setStage('before')
    setPlaying(false)
    setFlash(-1)
  }
  function play(next: Playback) {
    reset()
    hearing.stop()
    if (hearing.active) sound.training('sound')
    setMode(next)
    setPlaying(true)
    const pulses = cues(next)
    for (const { slot, delay } of pulses) {
      timers.current.push(
        window.setTimeout(() => {
          setStage('arrival')
          setFlash(next === 'raw' ? slot : -2)
          audition('power', slot)
        }, delay + 460),
      )
    }
    timers.current.push(
      window.setTimeout(
        () => {
          setFlash(-1)
          setPlaying(false)
          if (sound.isolated) sound.training(null)
          setTrial(shadow.rehearse(next))
          sound.say('One new connection. Ten worlds each need a little over ninety-three more watts.')
        },
        pulses[pulses.length - 1].delay + 1600,
      ),
    )
  }
  function adapt(stage: Stage) {
    cancel()
    setStage(stage)
    setPlaying(false)
    setFlash(-1)
    audition('recovery', 0)
    timers.current.push(
      window.setTimeout(() => {
        sound.say(
          explanation[stage].replaceAll(' W', ' watts') +
            ' ' +
            Math.round(branch(stage).margin) +
            ' watts free per world.',
        )
      }, 1150),
    )
  }
  const { incoming, shared, connected, margin } = branch(stage)
  return (
    <div className={'reflex-view' + (margin < 0 ? ' strained' : '')}>
      <div className="reflex-title row">
        <h3>The eleventh body</h3>
        {!hearing.active && (
          <button className="text-link" onClick={hearing.enable}>
            <Ear size={16} /> Enable sound
          </button>
        )}
      </div>
      <div className="reflex-scene">
        <Branch stage={stage} flash={flash} playing={playing} />
        <div className="branch-replay">
          <div className="reflex-meta">
            <Zap size={13} /> Rehearsal · One branch
          </div>
          <p className="replay-math">
            {watts(incoming)} in · <b>{watts(shared)}</b> for {connected}
          </p>
          <p className="notice">
            I share 90% equally, with no cap or other loads. Each original body draws 75 W with its ship and 500 W
            for each of two rigs.
          </p>
          <div className="reflex-choice row">
            <button onClick={() => play('raw')} aria-pressed={mode === 'raw' && stage !== 'before'}>
              <Waves /> Raw · 10 cues
            </button>
            <button onClick={() => play('grouped')} aria-pressed={mode === 'grouped' && stage !== 'before'}>
              <Split /> Grouped · 1 cue
            </button>
            <button aria-label={playing ? 'Stop replay' : 'Reset replay'} onClick={reset}>
              {playing ? <Square /> : <RotateCcw />}
            </button>
          </div>
          <div className="replay-sense" role="status">
            {mode === 'raw' && stage === 'arrival' && flash >= 0
              ? number(flash) + ' · ' + worlds[flash] + ' is short by 93.182 W.'
              : explanation[stage]}
          </div>
          {stage === 'arrival' && mode === 'raw' && (
            <details className="raw-record">
              <summary>Individual signals · {flash >= 0 ? flash + 1 : 10}</summary>
              {worlds.slice(0, flash >= 0 ? flash + 1 : 10).map((name, i) => (
                <div key={name}>
                  {number(i)} · {name}
                  <span>1,080 → 981.818 W</span>
                </div>
              ))}
            </details>
          )}
          <div className="branch-routes">
            {(
              [
                ['stagger', 'Stagger rigs'],
                ['supply', 'Add 1,200 W'],
                ['elsewhere', 'Other branch'],
              ] as const
            ).map(([key, text]) => (
              <button
                key={key}
                onClick={() => adapt(key)}
                disabled={playing || stage === 'before'}
                aria-pressed={stage === key}
              >
                {text}
              </button>
            ))}
          </div>
        </div>
      </div>
      <Shadow key={trial} trial={trial} example={() => setTrial(shadow.rehearse(mode))} />
    </div>
  )
}
