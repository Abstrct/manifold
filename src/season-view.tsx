import { useEffect, useRef, useState } from 'react'
import { Play, Pause, StepBack, StepForward, Volume2, RadioTower, CheckCircle2 } from 'lucide-react'
import { Nerve } from './nerve'
import { useMind, read, write } from './model'
import { sound, marker, localVoice } from './hearing'
import { scenes, clockAt, episode, alternatives, tests } from './season'
type Attempt = {
  at: number
  count: number
  cue: string
  care: boolean
  time: number
  correct: boolean
  muted: boolean
  missing: boolean
  spoken?: boolean
}
const durations = [1, 10, 60]
const indexAt = (t: number) => scenes.reduce((at, s, i) => (s.second <= t ? i : at), 0)
export function Season() {
  const { hearing: h } = useMind()
  const [count, size] = useState<2 | 6 | 32>(32)
  const [care, guard] = useState(true)
  const [missing, sever] = useState(false)
  const [muted, mute] = useState(false)
  const [voice, available] = useState(() => !!localVoice())
  const spoken = voice && !muted && h.mix.voice
  const [tempo, rate] = useState(60)
  const speed = spoken ? Math.min(10, tempo) : tempo
  const [phrase, narrate] = useState(0)
  const speechTimer = useRef(0)
  useEffect(() => {
    const update = () => available(!!localVoice())
    window.speechSynthesis?.addEventListener('voiceschanged', update)
    return () => {
      window.speechSynthesis?.removeEventListener('voiceschanged', update)
      window.clearTimeout(speechTimer.current)
    }
  }, [])
  const [time, seek] = useState(0)
  const [selected, feel] = useState(0)
  const [playing, start] = useState(false)
  const [exam, setExam] = useState(false)
  const [answer, respond] = useState<number | null>(null)
  const [scores, save] = useState(() => {
    const previous = read<Attempt[]>('seasonTrials', [])
    return Array.isArray(previous) ? previous : []
  })
  const since = useRef(0)
  const [shuffle, offset] = useState(0)
  const index = indexAt(time)
  const { scene, bodies, affected, exposed, silent, asks } = episode(count, index, care, missing)
  const current = bodies[selected] || bodies[0]
  const challenge = exam && tests.includes(index)
  const waiting = challenge && answer === null
  const options = [scene.action, ...alternatives[index]]
  const choices = options.slice(shuffle).concat(options.slice(0, shuffle))
  const matched = scores.filter(
    (s) =>
      s.count === count && s.care === care && s.muted === muted && s.missing === missing && !!s.spoken === spoken,
  )
  function stop() {
    window.clearTimeout(speechTimer.current)
    start(false)
    sound.stop(true)
  }
  function play(i = index) {
    if (muted) return
    h.enable()
    sound.stop(true)
    const s = scenes[i]
    const body = episode(count, i, care, missing).bodies[s.source]
    sound.play(!body.live && i !== 4 ? 'lost' : s.cue, s.source, true)
    narrate((n) => n + 1)
  }
  function go(i: number, hear = true) {
    stop()
    const to = Math.max(0, Math.min(scenes.length - 1, i))
    feel(scenes[to].source)
    seek(scenes[to].second)
    respond(null)
    offset(Math.floor(Math.random() * 3))
    since.current = performance.now()
    if (hear) play(to)
  }
  useEffect(() => {
    h.stop()
    sound.training(muted ? 'silent' : 'scene')
    return () => sound.training(null)
  }, [muted])
  useEffect(() => {
    if (muted) return
    sound.scene(
      bodies.flatMap((n) =>
        n.free === null
          ? []
          : [{ slot: n.slot, working: index === 1, rigs: n.load === 575 ? 1 : 2, reserve: n.free }],
      ),
    )
  }, [index, count, missing, care, muted, h.active])
  useEffect(() => {
    if (!playing) return
    const first = performance.now()
    let prev = index
    const timer = window.setInterval(() => {
      const next = Math.min(1800, time + Math.floor(((performance.now() - first) * speed) / 1000))
      const i = indexAt(next)
      if (i !== prev) {
        prev = i
        feel(scenes[i].source)
        if (!muted && sound.isolated) {
          sound.play(
            episode(count, i, care, missing).bodies[scenes[i].source].live ? scenes[i].cue : 'lost',
            scenes[i].source,
            true,
          )
          narrate((n) => n + 1)
        }
      }
      seek(next)
      if (next === 1800) start(false)
    }, 125)
    return () => window.clearInterval(timer)
  }, [playing, speed, missing, count, muted, care])
  function choose(i: number) {
    if (!waiting || removed) return
    const correct = choices[i] === scene.action
    const elapsed = Math.round(performance.now() - since.current)
    const results = [
      { at: Date.now(), count, care, cue: scene.kind, time: elapsed, correct, muted, missing, spoken },
      ...scores,
    ].slice(0, 300)
    write('seasonTrials', results)
    save(results)
    respond(i)
    if (!muted) {
      sound.stop(true)
      sound.play(correct ? 'yes' : 'no', 0, true)
      narrate((n) => n + 1)
    }
  }
  const disableTest = (action: () => void) => {
    stop()
    setExam(false)
    respond(null)
    action()
  }
  const linked = bodies[scene.source].live
  const removed = !linked && scene.kind !== 'lost'
  function next() {
    if (waiting && !removed) return
    if (index >= 10) {
      go(11)
      setExam(false)
    } else go(index + 1)
  }
  // Wait for the bearing and texture before speaking. Replays never reset the response clock.
  useEffect(() => {
    window.clearTimeout(speechTimer.current)
    if (!phrase || !spoken || !h.active) return
    const origin = [2, 3].includes(index) ? bodies[scene.source].branch : bodies[scene.source].name
    const prompt = origin + '. ' + scene.title + '. '
    const detail = [2, 3].includes(index)
      ? affected.length + ' affected. ' + (care ? 'Extractors resting.' : 'Overloaded.')
      : scene.action + '.'
    const line = removed
      ? 'Branch out of reach.' + (exam ? ' Press N.' : '')
      : waiting
        ? prompt + choices.map((t, i) => i + 1 + '. ' + t + '.').join(' ')
        : challenge
          ? (choices[answer!] === scene.action ? 'Matched. ' : 'Missed. ') + scene.action + '. Press N.'
          : prompt + detail
    speechTimer.current = window.setTimeout(() => sound.say(line), challenge && !waiting ? 480 : 1140)
    return () => window.clearTimeout(speechTimer.current)
  }, [phrase])
  useEffect(() => {
    if (!exam) return
    function key(e: KeyboardEvent) {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return
      if (/^[123]$/.test(e.key)) choose(Number(e.key) - 1)
      else if (e.key.toLowerCase() === 'n') next()
      else if (e.key.toLowerCase() === 'v') play()
      else return
      e.preventDefault()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  return (
    <div className="season">
      <div className="ct-row">
        <div>
          <div className="ct-kicker">Controlled rehearsal · 30 minutes</div>
          <h3>A season in parallel</h3>
        </div>
        <div className="ct-group" aria-label="Body count">
          {([2, 6, 32] as const).map((n) => (
            <button
              key={n}
              aria-pressed={n === count}
              onClick={() =>
                disableTest(() => {
                  size(n)
                  feel(0)
                })
              }
            >
              {n} bodies
            </button>
          ))}
        </div>
      </div>
      <div className="ct-options">
        <button aria-pressed={care} onClick={() => disableTest(() => guard(!care))}>
          {care ? 'Auto-rest on' : 'Manual care'}
        </button>
        <button aria-pressed={missing} onClick={() => disableTest(() => sever(!missing))}>
          {missing ? 'Last branch cut' : 'Cut last branch'}
        </button>
        <button aria-pressed={muted} onClick={() => disableTest(() => mute(!muted))}>
          {muted ? 'Muted' : 'With sound'}
        </button>
        <button
          disabled={muted || !voice}
          title={voice ? 'Read incidents and choices with a local voice' : 'No local English voice available'}
          aria-pressed={spoken}
          onClick={() =>
            disableTest(() => {
              if (!spoken) h.enable()
              h.patch({ voice: !spoken })
            })
          }
        >
          Inner voice
        </button>
        <button
          aria-pressed={exam}
          onClick={() => {
            setExam(!exam)
            go(exam ? 0 : 2, !exam)
          }}
        >
          {exam ? 'End exercise' : 'Test my response'}
        </button>
      </div>
      <div className="ct-split">
        <div>
          <Nerve
            nodes={bodies}
            active={current.id}
            branch={current.branch}
            heading={clockAt(time)}
            sub={silent ? silent + ' silent' : exposed ? exposed + ' strained' : 'in reach'}
            select={(n) => {
              feel(n.slot)
              if (!muted) {
                window.clearTimeout(speechTimer.current)
                h.enable()
                sound.stop(true)
                sound.play(n.cue, n.slot, true)
              }
            }}
          />
          <div className="nerve-focus">
            <b>{current.name}</b> · {current.branch} · {marker(current.slot)}
            <br />
            {current.detail}
            {current.free !== null ? ' · ' + current.free + ' W free' : ''}
          </div>
        </div>
        <div className="ct-inside">
          <div className="ct-kicker">
            Moment {index + 1} / {scenes.length} · {clockAt(time)}
          </div>
          <div className="ct-timeline">
            {!exam &&
              scenes.map((s, i) => (
                <button
                  key={s.kind}
                  aria-pressed={i === index}
                  className={i <= index ? 'passed' : ''}
                  aria-label={'Jump to ' + s.title}
                  onClick={() => go(i)}
                  title={s.title}
                />
              ))}
          </div>
          <div className="ct-reading" aria-live="polite">
            <h3>{removed ? 'No reading on this branch' : scene.title}</h3>
            <p>
              {removed
                ? 'The incident is outside my reach. I cannot act on the recording as if I had heard it.'
                : scene.cause}
            </p>
            {!removed && [2, 3].includes(index) && (
              <p className="ct-delta">
                {affected.length} bodies · {care ? '500 W rested on each' : '175 W short per body'}
              </p>
            )}
            {challenge && !removed ? (
              <div className="ct-answers">
                {choices.map((text, i) => (
                  <button key={text} aria-pressed={i === answer} disabled={!waiting} onClick={() => choose(i)}>
                    <span aria-hidden>{i + 1} · </span>
                    {text} {!waiting && text === scene.action && <CheckCircle2 size={14} />}
                  </button>
                ))}
              </div>
            ) : null}
            {!waiting && !removed && (
              <div className="ct-fact">
                <strong>
                  {challenge
                    ? (choices[answer!] === scene.action ? 'Matched' : 'Missed') +
                      ' · ' +
                      (scores[0].time / 1000).toFixed(1) +
                      ' s'
                    : scene.action}
                </strong>
                <p>{scene.why}</p>
              </div>
            )}
          </div>
          {exam && <p className="ct-small">1–3 choose · V repeat · N continue</p>}
          <div className="ct-controls">
            {!exam && (
              <button aria-label="Previous incident" disabled={!index} onClick={() => go(index - 1)}>
                <StepBack size={17} />
              </button>
            )}
            {!exam && (
              <button
                aria-label={playing ? 'Pause rehearsal' : 'Play rehearsal'}
                className="hot"
                onClick={() => {
                  if (playing) return stop()
                  if (time === 1800) go(0)
                  else play()
                  start(true)
                }}
              >
                {playing ? <Pause size={18} /> : <Play size={18} />}
              </button>
            )}
            {exam ? (
              <button className="hot" disabled={waiting && !removed} onClick={next}>
                {index >= 10 ? 'Finish' : 'Next incident'}
              </button>
            ) : (
              <button
                aria-label="Next incident"
                disabled={index === scenes.length - 1}
                onClick={() => go(index + 1)}
              >
                <StepForward size={17} />
              </button>
            )}
            <button disabled={muted} aria-label="Hear incident again" onClick={() => play()}>
              <Volume2 size={17} />
            </button>
            {!exam && (
              <select aria-label="Time scale" value={speed} onChange={(e) => rate(+e.target.value)}>
                {durations
                  .filter((d) => !spoken || d <= 10)
                  .map((d) => (
                    <option key={d} value={d}>
                      {d}×
                    </option>
                  ))}
              </select>
            )}
          </div>
          {!exam && (
            <input
              aria-label="Season playhead"
              type="range"
              min="0"
              max="1800"
              value={time}
              onChange={(e) => {
                stop()
                const t = +e.target.value
                seek(t)
                feel(scenes[indexAt(t)].source)
              }}
            />
          )}
          <div className="ct-stats">
            <span>
              <b>{asks}</b>Decisions
            </span>
            <span>
              <b>{exposed}</b>Overloads
            </span>
            <span>
              <b>{silent}</b>Silent
            </span>
          </div>
          <p className="ct-small">
            {matched.filter((a) => a.correct && a.time <= 10000).length} / {matched.length} responses matched
            within 10 s in this configuration.{' '}
            {matched.length > 0 && (
              <button
                onClick={() => {
                  disableTest(() => {
                    write('seasonTrials', [])
                    save([])
                  })
                }}
              >
                Clear scores
              </button>
            )}
          </p>
        </div>
      </div>
      <p className="ct-small">
        <RadioTower size={13} /> Live cues pause here. Existing orders can still run. Only the exercise changes.
        The decision count models requests through the playhead. It excludes silent routine work.
      </p>
    </div>
  )
}
