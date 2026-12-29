import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react'
import { comparison, taps, useAccent, type Comparison } from './undertone-accent'
import type { Mind } from './model'

export const roomToListen = (until: number, now: number, pitch: number) =>
  pitch > 0 && until - now > 4380 / pitch + 1000
type Props = {
  h: Mind['hearing']
  choice: Comparison
  callers: number[]
  now: number
  until: number
  back: () => void
}

function Signature({ id }: { id: number }) {
  return (
    <span className="un-taps" aria-hidden="true">
      {taps(id).map((t) => (
        <i key={t} style={{ left: t / 10 + '%' }} />
      ))}
    </span>
  )
}

export default function EarMatch({ h, choice, callers, now, until, back }: Props) {
  const [pair, deal] = useState(choice)
  const [answers, save] = useState<boolean[]>([])
  const [response, choose] = useState<1 | 2>()
  const match = response === undefined ? undefined : response === pair.echo
  const { complete, replay, message, sounding } = useAccent(
    h,
    { turn: 'same', grid: false, practice: pair, match },
    'ear/' + answers.length + '/' + (response ?? 0),
    until,
  )
  const ready = complete && match === undefined && now < until
  const time = roomToListen(until, now, h.mix.pitch)
  function hearAgain() {
    if (time && match === undefined) replay()
  }
  function answer(n: 1 | 2) {
    if (!ready || Date.now() >= until || document.hidden) return
    choose(n)
    save([...answers, n === pair.echo])
  }
  function next() {
    if (!time || match === undefined) return
    const fresh = comparison(callers, pair.second)
    if (!fresh) return
    deal(fresh)
    choose(undefined)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || document.hidden)
        return
      if (e.key === 'ArrowLeft') answer(1)
      else if (e.key === 'ArrowRight') answer(2)
      else if (e.key.toLowerCase() === 'r') hearAgain()
      else if (e.key.toLowerCase() === 'n') next()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <section className="un-probe un-match" aria-label="Compare two voice signatures">
      <div className="be-brow">
        Local replay <span>/</span> Two observed voices
      </div>
      <h1>Which one repeats?</h1>
      <p>Two patterns of five taps, then one again. Both voices are from this sample. I choose the echo here.</p>
      <div className="un-pairs">
        <button
          className="be-button"
          disabled={!ready}
          onClick={() => answer(1)}
          aria-label={'First · Voice ' + pair.first}
        >
          <ArrowLeft size={15} />
          <span>First · Voice {pair.first}</span>
          <Signature id={pair.first} />
        </button>
        <button
          className="be-button"
          disabled={!ready}
          onClick={() => answer(2)}
          aria-label={'Second · Voice ' + pair.second}
        >
          <ArrowRight size={15} />
          <span>Second · Voice {pair.second}</span>
          <Signature id={pair.second} />
        </button>
      </div>
      <div role="status" className={'un-reveal' + (match === false ? ' un-surprise' : '')}>
        {match === undefined
          ? message || (ready ? 'Choose first or second.' : sounding ? 'Listen for the repeat.' : 'Listening…')
          : (match ? 'I recognized it. ' : 'I heard the other one. ') +
            'Voice ' +
            (pair.echo === 1 ? pair.first : pair.second) +
            ' repeated. ' +
            answers.filter(Boolean).length +
            ' of ' +
            answers.length +
            ' recognized.'}
      </div>
      <small>
        Left or right arrow to answer. One tap for a match, two for a miss. R replays. N brings another pair. The
        next reading ends this practice.
      </small>
      <div className="un-bet">
        {match === undefined ? (
          <button disabled={!time || sounding} className="be-button" onClick={hearAgain}>
            <RotateCcw size={16} />
            Replay pair
          </button>
        ) : (
          <button className="be-button" disabled={!time} onClick={next}>
            Another pair
          </button>
        )}
        <button className="be-button" onClick={back}>
          End practice
        </button>
      </div>
    </section>
  )
}
