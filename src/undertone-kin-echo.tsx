import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Ear, Eye, Square } from 'lucide-react'
import type { Mind } from './model'
import { kinds, labels } from './undertone-model'
import { alias, totals, type Band, type Page, type Pair } from './undertone-kin-model'
import { beginEcho, type Echo, type what } from './undertone-kin-sound'
import { taps } from './undertone-accent'

export const date = (at: number) =>
  new Date(at).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  })
const bands = ['again', 'unheard', 'only'] as const
const words = { again: 'Again', unheard: 'Unheard', only: 'Now only' }
const line = (work?: number[]) =>
  work
    ? work
        .map((n, i) => (n ? labels[kinds[i]] + ' × ' + n : ''))
        .filter(Boolean)
        .join(' · ') || 'No tasks in view'
    : 'Unheard on this page'

type Props = {
  m: Mind
  then: Page
  now: Page
  pairs: Pair[]
  audible: boolean
  until: number
  onPlaying: (playing: boolean) => void
}

function positions(page: Page) {
  const voice = new Map<number, number>()
  page.voices.forEach((v, i) => voice.set(v.tone, 18 + (148 * (i + 0.5)) / page.voices.length))
  return voice
}

// Each thread belongs to one caller. The page order controls only its
// position. A loose end is a missing observation, never evidence of loss.
const Weave = memo(function Weave({
  then,
  now,
  pairs,
  tone,
  choose,
}: {
  then: Page
  now: Page
  pairs: Pair[]
  tone?: number
  choose: (p: Pair) => void
}) {
  const a = positions(then),
    b = positions(now)
  return (
    <svg className="uk-weave" aria-hidden="true" viewBox="0 0 620 184" fill="none">
      {[45, 575].map((x) => (
        <g key={x} stroke="currentColor" opacity=".32">
          <path d={'M' + x + ' 3v178'} strokeDasharray="2 5" />
          <circle cx={x} cy={92} r="33" strokeDasharray="2 8" />
        </g>
      ))}
      {pairs.map((v) => {
        const l = a.get(v.tone),
          r = b.get(v.tone),
          selected = tone === v.tone
        const arc = ((v.tone % 13) - 6) * 4
        const d =
          l !== undefined && r !== undefined
            ? 'M45 ' + l + ' C260 ' + (l + arc) + ' 360 ' + (r - arc) + ' 575 ' + r
            : l !== undefined
              ? 'M45 ' + l + ' Q170 ' + (l + arc) + ' 278 92'
              : 'M575 ' + r + ' Q450 ' + (r! + arc) + ' 342 92'
        const stroke = v.band === 'again' ? '#aeedf5' : v.band === 'unheard' ? '#ffa771' : '#91efc5'
        return (
          <g
            key={v.tone}
            onClick={() => choose(v)}
            stroke={stroke}
            className={selected ? 'uk-focus' : ''}
            opacity={selected ? 1 : tone ? 0.12 : Math.max(0.23, 1 - pairs.length / 90)}
          >
            <path d={d} stroke="transparent" strokeWidth={Math.max(2, Math.min(18, 152 / pairs.length))} />
            <path
              d={d}
              strokeWidth={selected ? 3 : 1.25}
              strokeDasharray={v.band === 'again' ? undefined : '8 4'}
            />
            {[l, r].map(
              (y, i) =>
                y !== undefined && (
                  <circle key={i} cx={i ? 575 : 45} cy={y} r={selected ? 4.8 : 2.2} fill={stroke} />
                ),
            )}
          </g>
        )
      })}
      <circle cx={310} cy={92} r={7} stroke="currentColor" opacity=".65" />
      <circle cx={310} cy={92} r={2} fill="currentColor" />
    </svg>
  )
})

const tagOf = (p: Pair) => (p.then ?? p.now)!.tag

export default function KinEcho({ m, then, now, pairs, audible, until, onPlaying }: Props) {
  const [tag, pick] = useState<string>()
  const [request, play] = useState<{ echo: Echo; audio: boolean; at: number }>()
  const [phase, light] = useState<ReturnType<typeof what>>()
  const [message, say] = useState('')
  const live = useRef(m.hearing)
  live.current = m.hearing
  // Keep a chosen caller through changing pages, even when its band
  // changes. Neither a reused alias nor a neighboring thread can replace it.
  const choice = tag ? pairs.find((p) => tagOf(p) === tag) : undefined
  const roster = useMemo(
    () =>
      choice
        ? pairs.filter((p) => p.band === choice.band).sort((a, b) => alias(a.tone).localeCompare(alias(b.tone)))
        : [],
    [choice, pairs],
  )
  const echo = choice
    ? { tone: choice.tone, then: choice.then?.work, now: choice.now?.work }
    : { then: totals(then), now: totals(now) }
  const playing = !!request
  const choose = useCallback((next?: Pair) => {
    play(undefined)
    say('')
    pick(next && tagOf(next))
  }, [])
  const advance = (step: number) => {
    const i = roster.findIndex((p) => p.tone === choice?.tone)
    choose(roster[(i + step + roster.length) % roster.length])
  }
  useEffect(() => {
    if (!request) return
    if (audible !== request.audio || request.at !== now.at) {
      play(undefined)
      onPlaying(false)
      return
    }
    const cancel = beginEcho(
      request.echo,
      request.audio,
      until,
      () => live.current,
      light,
      (msg) => {
        play(undefined)
        say(msg)
      },
    )
    return () => {
      cancel()
      light(undefined)
      onPlaying(false)
    }
  }, [request, audible, until, now.at, onPlaying])
  useEffect(() => {
    if (tag && !choice) {
      pick(undefined)
      say('That voice is outside these two pages.')
    }
  }, [tag, choice])
  const perform = () => {
    if (playing) {
      play(undefined)
      return
    }
    if (document.hidden || Date.now() >= until) return
    say('')
    onPlaying(true)
    play({ echo, audio: audible, at: now.at })
  }
  const label = choice ? alias(choice.tone) : 'All voices'
  return (
    <div className="uk-echo" data-phase={phase?.side}>
      <div className="uk-bands" role="group" aria-label="Compare returning and unheard voices">
        <button type="button" aria-pressed={!choice} onClick={() => choose()}>
          All
        </button>
        {bands.map((band: Band) => {
          const list = pairs.filter((p) => p.band === band)
          return (
            <button
              type="button"
              key={band}
              disabled={!list.length}
              aria-pressed={choice?.band === band}
              onClick={() => choose(list[0])}
            >
              {words[band]} <b>{list.length}</b>
            </button>
          )
        })}
      </div>
      <div className="uk-person">
        {choice && (
          <button
            type="button"
            aria-label="Previous voice"
            onClick={() => advance(-1)}
            disabled={roster.length < 2}
          >
            <ChevronLeft size={17} />
          </button>
        )}
        <div className="uk-name">
          <span role="status">
            {label}
            {roster.length > 1 && <ChevronDown size={14} aria-hidden="true" />}
          </span>
          {choice && roster.length > 1 && (
            <select
              aria-label="Follow a local voice"
              value={choice.tone}
              onChange={(e) => choose(roster.find((p) => p.tone === Number(e.target.value)))}
            >
              {roster.map((v) => (
                <option key={v.tone} value={v.tone}>
                  {alias(v.tone)}
                </option>
              ))}
            </select>
          )}
          {choice && (
            <small className="uk-taps" aria-hidden="true">
              {taps(choice.tone).map((t) => (
                <i key={t} style={{ left: t / 9.2 + '%' }} />
              ))}
            </small>
          )}
        </div>
        {choice && (
          <button type="button" aria-label="Next voice" onClick={() => advance(1)} disabled={roster.length < 2}>
            <ChevronRight size={17} />
          </button>
        )}
      </div>
      <div className="uk-join">
        <div className="uk-half" data-half="then">
          <b>Then</b> {line(echo.then)}
        </div>
        <Weave then={then} now={now} pairs={pairs} tone={choice?.tone} choose={choose} />
        <div className="uk-half" data-half="now">
          <b>Now</b> {line(echo.now)}
        </div>
      </div>
      <div className="uk-play">
        <button className="be-button" type="button" onClick={perform}>
          {playing ? <Square size={14} /> : audible ? <Ear size={17} /> : <Eye size={17} />}
          {playing ? 'Stop echo' : audible ? 'Hear then and now' : 'Trace then and now'}
        </button>
        <small>
          {message ||
            phase?.label ||
            (choice ? 'Five taps are my name for this voice.' : 'Touch a thread or choose a group.')}
        </small>
      </div>
      <p className="uk-limit">
        One tap for then on the left. Two for now on the right. A missing thread means I didn’t hear that hand on
        one page. It may still be working.
      </p>
    </div>
  )
}
