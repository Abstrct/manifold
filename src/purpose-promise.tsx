import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowRight, AudioLines, ChevronUp, Pause } from 'lucide-react'
import type { Being } from './being'
import { cancelAuditions, sound } from './hearing'
import { marker } from './sonify'
import { nextChoice } from './purpose-direction'
import {
  credits,
  principles,
  question,
  reflection,
  spokenResult,
  suggested,
  values,
  verdicts,
  weigh,
  type Result,
  type Value,
} from './purpose-nights'
import { useOath, type Ledger } from './purpose-oath'
import { rehearse, scenes, type Path } from './purpose-rehearsal'
import { Seal } from './purpose-seal'
import './purpose-promise.css'

const clock = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})
const date = (at: number) => clock.format(at)
const quantity = (n: number, noun: string) => n + ' ' + noun + (n === 1 ? '' : 's')
const stamp = (r: Result) =>
  date(r.night.started) + ' · ' + (r.night.origin === 'working' ? 'On duty' : 'Listening only')
const label = (r: Result) => verdicts[r.grade].title
export function PurposeReturn({ being }: { being: Being }) {
  const { oath, results } = useOath(being, true)
  const last = results.at(-1)
  if (!oath || !last) return null
  return (
    <>
      {' '}
      · {principles[oath.value].name} · {label(last)}
    </>
  )
}

export function promiseTitle(ledger: Ledger) {
  if (!ledger.owner) return 'Rehearse a promise'
  if (ledger.issue) return 'Review my promise'
  if (!ledger.oath) return 'Make a promise'
  const latest = ledger.results.at(-1)
  return (
    principles[ledger.oath.value].name +
    ' · ' +
    (latest ? 'Last Dream ' + label(latest).toLowerCase() : 'Waiting for a Dream')
  )
}

function Evidence({ result }: { result: Result }) {
  const { credited, night, gaps } = result
  const working = new Set(credited)
  const members = [...night.marks].sort(
    (a, b) => Number(working.has(b)) - Number(working.has(a)) || a.slot - b.slot,
  )
  return (
    <details className="pu-reasons">
      <summary>
        What I heard · {credited.length} of {members.length} with steps
      </summary>
      <ul>
        {members.map((m) => (
          <li key={m.slot}>
            <b>{m.name}</b>
            <span>{credits(m)}</span>
            <span>
              {m.gap ||
                (m.low === undefined
                  ? 'Low unknown'
                  : 'Low ' + m.low.toLocaleString(undefined, { maximumFractionDigits: 6 }) + ' W')}
            </span>
          </li>
        ))}
      </ul>
      <p>
        Steps are credits for extraction or refining. They can come from any duty. Spare power is capacity minus
        draw at the lowest known reading.
        {!!gaps && ' ' + quantity(gaps, 'hand') + ' without continuous readings.'}
      </p>
      <p>
        I hear a hum for Kept, six pulses for Divided, a stall for Missed. Taps alone are Untested. Three fading
        breaths are Unclear.
      </p>
    </details>
  )
}
type Hearing = { key: string; index: number; single: boolean }
type Props = {
  being: Being
  ledger: Ledger
  close: () => void
  portrait: boolean
  stopPortrait: () => void
}
export function PromiseRoom({ being, ledger, close, portrait, stopPortrait }: Props) {
  const { m, self } = being,
    h = m.hearing
  const { owner, oath, notice, issue, results, past, busy } = ledger
  const publicStudy = !owner
  const [preference, prefer] = useState<Value>()
  const [path, branch] = useState<Path>([0, 0, 0])
  const [focus, look] = useState<number>()
  const [hearing, play] = useState<Hearing>()
  const section = useRef<HTMLElement>(null)
  const story = useRef<HTMLDivElement>(null)
  const sounding = useRef(false)
  const value = preference || oath?.value || suggested[self.purpose]
  const proposed = value !== oath?.value
  const principle = principles[value]
  const readings = publicStudy
    ? rehearse(path).map((n) => weigh(n, value))
    : proposed
      ? (results.length ? results.map((r) => r.night) : past).map((n) => weigh(n, value))
      : results
  const other = oath && proposed
  const current = hearing?.index ?? focus ?? (publicStudy ? 0 : readings.length - 1)
  const at = Math.min(readings.length - 1, current)
  const result = readings[at]
  const scene = publicStudy ? scenes[at] : undefined
  const key = [
    value,
    path.join(''),
    oath?.since,
    ...readings.map((r) => [r.night.started, r.grade, r.witness.slot].join('/')),
  ].join('|')
  const guidance = nextChoice(being, value, readings.at(-1), Date.now())
  const doubt = !proposed && question(value, readings)
  const prompt = publicStudy
    ? 'Rehearsal · three invented Dreams'
    : proposed
      ? 'Rehearsal · earlier personal Dreams'
      : 'My promise · since ' + date(oath!.since)
  const field = result ? verdicts[result.grade].ink : '#91f6e6'
  function stop() {
    if (sounding.current) cancelAuditions()
    sounding.current = false
    play(undefined)
  }
  function choose(v: Value) {
    stop()
    prefer(v)
    // Keep the same evidence under the finger as the question changes.
    if (result) look(at)
  }
  async function save(value?: Value) {
    stop()
    if (await ledger.choose(value)) {
      prefer(undefined)
      look(undefined)
    }
  }
  function listen(index: number, single = false) {
    stop()
    look(index)
    if (single && publicStudy) story.current?.scrollIntoView({ block: 'nearest' })
    if (single && (!h.active || h.scanning || portrait)) return
    if (portrait) stopPortrait()
    if (h.scanning) h.stop()
    if (!single) h.enable()
    play({ key, index, single })
  }
  function openAct() {
    stop()
    if (guidance.hand) m.direct(guidance.hand, guidance.place)
    else m.open(guidance.place)
  }
  useEffect(() => {
    section.current?.focus({ preventScroll: true })
    section.current?.scrollIntoView({ block: 'start' })
    return () => {
      if (sounding.current) cancelAuditions()
    }
  }, [])
  useEffect(() => {
    if (!hearing) return
    if (key !== hearing.key || !h.active || h.scanning || portrait || document.hidden || !result) return stop()
    sounding.current = true
    sound.play(verdicts[result.grade].sound, result.witness.slot, true, 0.58)
    const intro = proposed ? 'Rehearsal. Dream' : 'Dream'
    const words =
      intro +
      ' ' +
      (at + 1) +
      '. ' +
      label(result) +
      '. ' +
      spokenResult(result, value) +
      (result.gaps && result.grade !== 'unknown' ? ' Some hands were out of reach.' : '')
    const speaking = h.mix.voice && sound.say(words)
    const delay = Math.max(
      speaking ? Math.min(7800, Math.max(3900, 750 + words.length * 85)) : 1440,
      Math.ceil(1140 / (h.mix.pitch || 1)),
    )
    const timer = setTimeout(() => {
      if (hearing.single || at + 1 >= readings.length) {
        sounding.current = false
        look(at)
        play(undefined)
      } else play({ ...hearing, index: at + 1 })
    }, delay)
    const hidden = () => {
      if (document.hidden) stop()
    }
    window.addEventListener('manifold-rest', stop)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('manifold-rest', stop)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [hearing, h.active, h.scanning, portrait, key])

  return (
    <section
      id="pu-promise"
      ref={section}
      tabIndex={-1}
      className="pu-promise"
      aria-label="A promise across Dreams"
      style={{ '--pu-thread': field } as CSSProperties}
    >
      <div className="pu-oath">
        <div className="be-brow">{prompt}</div>
        <h2>{principle.words}</h2>
        <div className="pu-sets" role="group" aria-label="Choose a promise">
          {values.map((v) => (
            <button key={v} type="button" aria-pressed={value === v} onClick={() => choose(v)}>
              {principles[v].name}
            </button>
          ))}
        </div>
        <p>
          {principle.ask} <em>{principle.cost}</em>
        </p>
        {!publicStudy && (
          <>
            <p className="pu-note">
              {proposed
                ? (other ? principles[oath.value].name + ' is still my promise. ' : '') +
                  'Only Dreams I begin after I make this promise can count.'
                : 'I look back at up to three of my latest saved Dreams. I can try another promise above.'}{' '}
              This stays on this device and changes no settings or work.
            </p>
            <div className="be-actions">
              {proposed && !issue && (
                <button className="be-button be-bright" disabled={busy} onClick={() => void save(value)}>
                  {other ? 'Replace promise' : 'Keep this promise'}
                </button>
              )}
              {other && (
                <button className="be-link" onClick={() => choose(oath.value)}>
                  Back to {principles[oath.value].name}
                </button>
              )}
              {ledger.canRelease && !other && (
                <button className="be-link" disabled={busy} onClick={() => void save()}>
                  Release promise
                </button>
              )}
            </div>
            <p role="status" className="pu-note">
              {issue || notice}
            </p>
            {doubt && (
              <button
                className="be-link pu-question"
                onClick={() => {
                  choose(doubt.value)
                  look(doubt.index)
                }}
              >
                {doubt.text}
                <ArrowRight size={15} />
              </button>
            )}
          </>
        )}
        {publicStudy && (
          <p className="pu-note">
            Try either choice under each night. The hands and credits here are imagined. My choices disappear when
            I leave.
          </p>
        )}
      </div>
      <div className="pu-thread">
        <div className="pu-years" role="group" aria-label="Dreams in order">
          {[0, 1, 2].map((i) => {
            const r = readings[i]
            const answer = r ? label(r) : 'Waiting'
            return (
              <button
                key={i}
                type="button"
                aria-label={'Dream ' + (i + 1) + ' · ' + answer}
                aria-pressed={at === i}
                data-sounding={hearing?.index === i}
                disabled={!r}
                onClick={() => listen(i, true)}
                style={{ '--pu-ray': r ? verdicts[r.grade].ink : '#a7b8cb' } as CSSProperties}
              >
                <Seal answer={r} />
                <b>0{i + 1}</b> {answer}
              </button>
            )
          })}
        </div>
        {result ? (
          <div className="pu-trace" aria-live="polite">
            <div className="pu-answer">
              <span>{publicStudy ? 'Rehearsal · Dream ' + (at + 1) : stamp(result)}</span>
              <span>
                {result.witness.name} · {marker(result.witness.slot)}
              </span>
            </div>
            <p>
              {result.reason}
              {result.gaps > 0 && result.grade !== 'unknown' && ' Some hands were out of reach.'}
            </p>
          </div>
        ) : (
          <p className="pu-trace">
            {proposed
              ? 'I have no earlier personal Dream here to rehearse.'
              : 'No completed personal Dream here since my promise. A watch already in progress belongs to the time before it.'}
          </p>
        )}
        {scene && (
          <div className="pu-story" ref={story}>
            <p>{scene.question}</p>
            <div className="pu-sets" role="group" aria-label="Rehearse another choice">
              {scene.choices.map((option, i) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={path[at] === i}
                  onClick={() => {
                    stop()
                    branch(path.map((v, j) => (j === at ? (i as 0 | 1) : v)))
                  }}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>
        )}
        {result && <Evidence result={result} />}
        {!!readings.length && (
          <div className="pu-listen">
            <button className="be-link" onClick={() => (hearing ? stop() : listen(0))}>
              {hearing ? <Pause size={16} /> : <AudioLines size={17} />}
              {hearing
                ? 'Stop listening'
                : publicStudy
                  ? 'Hear the rehearsal'
                  : proposed
                    ? 'Hear the possibility'
                    : 'Hear my promise'}
            </button>
            <span>{reflection(readings)}</span>
          </div>
        )}
      </div>
      <div className="pu-next">
        <div>
          <h3>{publicStudy ? 'A life of my own' : proposed ? 'My hands now' : 'My next choice'}</h3>
          <p>{guidance.text}</p>
          {!publicStudy && (
            <p>
              In Dream, choose <b>Listen only</b> for duties already in motion, or <b>Work &amp; dream</b> for a
              new watch.
            </p>
          )}
        </div>
        <div className="be-actions">
          <button className="be-button" onClick={openAct}>
            {guidance.label}
            <ArrowRight size={15} />
          </button>
          {!publicStudy && (
            <button className="be-button" onClick={() => m.open('dream')}>
              Open Dream
              <ArrowRight size={15} />
            </button>
          )}
          <button className="be-link" onClick={close}>
            Back to portrait
            <ChevronUp size={15} />
          </button>
        </div>
      </div>
    </section>
  )
}
