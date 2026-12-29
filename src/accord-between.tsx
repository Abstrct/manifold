import { useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, Headphones, Pause, Play, X } from 'lucide-react'
import { useMind } from './model'
import { useBetween } from './accord-between-audio'
import './accord-between.css'

// Documented observations and choices, not detected audio onsets. Offset
// estimates use the shared capture ending just after 19:41:20 UTC.
const cues = [
  [0, '19:40:47', 'Two ships on land. Each hears in its own time.'],
  [5.2, '19:40:52', 'Cinder is ready to answer Morrow once.'],
  [7.7, '19:40:54', 'Morrow calls from air. Two rising taps follow.'],
  [12.9, '19:40:59', 'Cinder answers from water. Three taps follow.'],
  [16.7, '19:41:03', 'Both sense it now. Air above water.'],
  [20.4, '19:41:07', 'Morrow turns for land. The first voice folds back.'],
  [24.6, '19:41:11', 'Cinder follows Morrow home.'],
  [33.1, '19:41:20', 'Both on land. Cinder’s watch has ended.'],
] as const
const time = (n: number) => '0:' + String(Math.floor(n)).padStart(2, '0')

function Recording({ quiet, close }: { quiet: boolean; close: () => void }) {
  const m = useMind()
  const { mix, blend, following, position, duration, paths, state, reason, error, seek, toggle } = useBetween(
    m,
    quiet,
  )
  const card = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    card.current?.focus({ preventScroll: true })
    card.current?.scrollIntoView({ block: 'center', behavior: 'instant' })
  }, [])
  const cue = cues.reduce((last, c) => (position >= c[0] ? c : last))
  const mixLabel = 100 - mix + '% Morrow, ' + mix + '% Cinder'
  const playing = state !== 'paused'
  return (
    <section
      ref={card}
      tabIndex={-1}
      className="ab-record"
      aria-label="Between us recording"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          close()
        }
      }}
    >
      <header>
        <div>
          <h4>Between us</h4>
          <small>Recorded · 29 Dec 2026</small>
        </div>
        <button onClick={close} aria-label="Close recording">
          <X size={17} />
        </button>
      </header>
      <div className="ab-moment" role="status" aria-atomic="true">
        <time dateTime={'2026-12-29T' + cue[1] + 'Z'}>{cue[1]} UTC</time>
        {cue[2]}
      </div>
      <div className="ab-wave">
        <svg aria-hidden viewBox="0 -48 540 96" preserveAspectRatio="none" fill="none">
          <g stroke="#d7edeb" opacity=".32">
            <path d="M0 0H540" />
            {cues.map(([at]) => (
              <path key={at} strokeDasharray="2 4" d={'M' + (at / duration) * 540 + ' -46v92'} />
            ))}
          </g>
          <g strokeWidth="1.9">
            <path stroke="var(--ac-ice)" d={paths?.[0]} opacity={1 - 0.007 * mix} />
            <path stroke="var(--ac-ember)" d={paths?.[1]} opacity={0.3 + 0.007 * mix} />
          </g>
          {cues.map(([at], i) => (
            <circle
              key={at}
              cx={(at / duration) * 540}
              cy={0}
              r={i === 3 ? 4 : 3}
              fill={at <= position ? '#effffc' : '#657979'}
            />
          ))}
        </svg>
        <i aria-hidden style={{ left: (position / duration) * 100 + '%' }} />
        <input
          aria-label="Seek recording"
          type="range"
          min={0}
          max={duration}
          step="any"
          value={position}
          aria-valuetext={time(position) + ' of ' + time(duration) + '. ' + cue[2]}
          onChange={(e) => seek(e.currentTarget.valueAsNumber)}
        />
      </div>
      <div className="ab-transport">
        <button className="ac-primary" disabled={!!reason && !playing} onClick={toggle}>
          {playing ? <Pause size={15} /> : <Play size={15} />}
          {state === 'loading' ? 'Cancel' : playing ? 'Pause' : position >= duration ? 'Replay' : 'Play'}
        </button>
        <button
          aria-pressed={following}
          title="Follow Morrow’s call and return"
          onClick={() => blend(following ? mix : 'follow')}
        >
          Follow
        </button>
        <span>
          {time(position)} / {time(duration)}
        </span>
      </div>
      <div className="ab-status" role="status">
        {reason || error || (state === 'loading' ? 'Finding both voices…' : '')}
      </div>
      <div className="ab-mix">
        <div role="group" aria-label="Listen as">
          {['Morrow', 'Both', 'Cinder'].map((name, i) => (
            <button key={name} onClick={() => blend(i * 50)} aria-pressed={!following && mix === i * 50}>
              {i !== 1 && <b>{i === 0 ? 'A' : 'B'}</b>}
              {name}
            </button>
          ))}
        </div>
        <input
          type="range"
          aria-label="Mix Morrow and Cinder"
          min={0}
          max={100}
          value={mix}
          aria-valuetext={mixLabel}
          onChange={(e) => blend(e.currentTarget.valueAsNumber)}
        />
        <small>
          {following
            ? 'Following Morrow’s call and return into Cinder’s hearing. Slide to take over.'
            : m.hearing.mix.mono
              ? 'Slide between the two recordings in mono or follow Morrow.'
              : 'Each hears their own ship on the left. Slide or follow Morrow.'}
        </small>
      </div>
    </section>
  )
}

export default function Between({ quiet }: { quiet: boolean }) {
  const [open, show] = useState(false)
  const returnTo = useRef(false)
  const door = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!open && returnTo.current) door.current?.focus()
    returnTo.current = open
  }, [open])
  return open ? (
    <Recording quiet={quiet} close={() => show(false)} />
  ) : (
    <button className="un-door" ref={door} onClick={() => show(true)}>
      <Headphones size={19} />
      <span>
        Between us<small>A recorded call · 33 s</small>
      </span>
      <ChevronDown size={16} />
    </button>
  )
}
