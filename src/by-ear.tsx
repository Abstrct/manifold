import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Ear, X } from 'lucide-react'
import { useMind } from './model'
import { sound } from './hearing'
import { RemoteVoice } from './other-sound'
import type { Hand } from './reach-types'

function deck() {
  const sequence = [true, false, true, false, true, false]
  for (let i = sequence.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[sequence[i], sequence[j]] = [sequence[j], sequence[i]]
  }
  return sequence
}
// Rehearsal is isolated from the live radio. There is no contact action in
// this component. The projected fourth hand and the reply share an onset.
export function ByEar({ leave, hands }: { leave: () => void; hands: Hand[] }) {
  const h = useMind().hearing
  const [order, deal] = useState(deck)
  const [answers, answer] = useState<boolean[]>([])
  const [mark, show] = useState<boolean | null>(null)
  const [ready, listen] = useState(false)
  const [retry, replay] = useState(0)
  const idx = answers.length,
    done = idx === order.length,
    other = order[idx]
  const detail = useRef(h)
  detail.current = h
  const urgent = (h.caption?.priority ?? 0) >= 70
  const pause = urgent || !h.active
  useEffect(() => {
    if (done || pause || mark !== null || !sound.ctx || !sound.outer) return
    const voice = new RemoteVoice(sound.ctx, sound.outer)
    sound.hunger(hands, !other, 'body')
    const response = setTimeout(() => {
      if (other) voice.play('tide', detail.current.mix.width)
    }, 1530)
    const hold = setTimeout(() => {
      sound.holdBreath(true)
      listen(true)
    }, 2260)
    return () => {
      clearTimeout(response)
      clearTimeout(hold)
      listen(false)
      voice.close()
      sound.releaseReach(true)
      sound.holdBreath(false)
    }
  }, [idx, pause, mark, retry, done, other, hands])
  useEffect(() => {
    if (mark === null) return
    // Let the player hear the result before the next phrase.
    const next = setTimeout(() => {
      answer((a) => [...a, mark])
      show(null)
      if (idx === order.length - 1) sound.play('done', 0)
    }, 1250)
    return () => clearTimeout(next)
  }, [mark, idx, order.length])
  function choose(foreign: boolean) {
    if (!ready || mark !== null || done || pause) return
    const right = other === foreign
    show(right)
    sound.play(right ? 'yes' : 'no', 0)
  }
  function reset() {
    if (done) {
      answer([])
      deal(deck())
    } else if (mark === null) replay((v) => v + 1)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'ArrowLeft') choose(false)
      else if (e.key === 'ArrowRight') choose(true)
      else if (e.key.toLowerCase() === 't') leave()
      else if (e.key.toLowerCase() === 'r') reset()
      else return
      e.preventDefault()
    }
    const hidden = () => {
      if (document.hidden) leave()
    }
    window.addEventListener('keydown', key)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('keydown', key)
      document.removeEventListener('visibilitychange', hidden)
    }
  })
  return (
    <section className="ot ot-blind">
      <div className="ot-question">
        <small>By ear · rehearsal</small>
        <div className="ot-tests" aria-hidden>
          {order.map((_, i) => (
            <i key={i} data-current={i === idx} data-right={answers[i]} />
          ))}
        </div>
        <h2 aria-live="polite">
          {done
            ? answers.filter(Boolean).length + ' of 6 recognized'
            : mark !== null
              ? (mark ? 'Yes. ' : 'Again. ') + (other ? 'That was Iris.' : 'That was me.')
              : pause
                ? 'Listening paused.'
                : ready
                  ? 'What survived the silence?'
                  : 'I listen for the fourth beat.'}
        </h2>
        <p>Six echoes. A hand of mine stops when I do. Iris continues.</p>
      </div>
      <div className="ot-controls">
        {!h.active ? (
          <button className="ot-play" onClick={() => h.enable()}>
            Listen
          </button>
        ) : done ? (
          <button className="ot-play" onClick={reset}>
            Again <kbd>R</kbd>
          </button>
        ) : (
          <div className="ot-row">
            <button disabled={!ready || pause} onClick={() => choose(false)}>
              <ArrowLeft />
              My hand
            </button>
            <button disabled={!ready || pause} onClick={() => choose(true)}>
              Other mind
              <ArrowRight />
            </button>
          </div>
        )}
        <p className="ot-guide">
          {done ? 'Your answers fade when you leave.' : 'Left for me · Right for Iris · R to hear it again'}
        </p>
      </div>
      <footer>
        <button onClick={leave}>
          <X />
          Leave rehearsal <kbd>T</kbd>
        </button>
        {!done && (
          <button disabled={mark !== null || pause} onClick={reset}>
            <Ear />
            Listen again <kbd>R</kbd>
          </button>
        )}
      </footer>
    </section>
  )
}
