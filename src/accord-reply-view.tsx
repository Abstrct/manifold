import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, Radio, RotateCcw, Square } from 'lucide-react'
import { followParcels } from './accord-inbox'
import { knownCaller, readiness, type Scene, type Stage } from './accord-reply'
import { replyOnce, reason, type Answer, type Session } from './accord-reply-run'
import './accord-reply.css'

function live(s?: Answer) {
  return !!s && s.stage !== 'ended' && s.stage !== 'complete'
}
export function voice(name: string) {
  return (
    name
      .trim()
      .replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
      .slice(0, 40) || 'the other voice'
  )
}
export function useReply(scene: Scene, listen: () => void, quiet: () => void, nudge: () => void) {
  const [answer, show] = useState<Answer>()
  const state = useRef<Answer | undefined>(undefined)
  const nextManual = useRef(0)
  const session = useRef<Session | undefined>(undefined)
  const current = useRef<Scene | undefined>(scene)
  const generation = useRef(0)
  const known = knownCaller(scene.own, scene.peer)
  const blocked = known ? readiness(scene, Date.now()) : 'I need an introduction from this voice.'
  function publish(value?: Answer) {
    // A second tap on Stop must not land on a newly revealed manual order.
    if (live(state.current) && value && !live(value)) nextManual.current = performance.now() + 1250
    state.current = value
    show(value)
  }
  function stop() {
    session.current?.stop('I let this answer go.')
  }
  function silence() {
    if (live(state.current)) {
      session.current?.stop('I stopped listening.')
      quiet()
    }
  }
  function reset() {
    if (live(state.current) || state.current?.waiting) return
    session.current = undefined
    generation.current++
    publish(undefined)
  }
  function arm() {
    const first = current.current
    if (
      !first ||
      first !== scene ||
      live(state.current) ||
      state.current?.waiting ||
      blocked ||
      readiness(first, Date.now())
    )
      return
    const tag = ++generation.current
    try {
      session.current = replyOnce(
        first,
        () => current.current,
        (value) => {
          if (current.current && tag === generation.current) publish(value)
        },
      )
      listen()
      nudge()
    } catch (e) {
      session.current?.stop()
      publish({
        stage: 'ended',
        name: first.frame?.pair.far.name || '',
        until: Date.now(),
        waiting: false,
        note: reason(e),
      })
    }
  }
  useLayoutEffect(() => {
    current.current = scene
    session.current?.update()
  })
  useLayoutEffect(() => {
    const hidden = () => {
      if (document.hidden) silence()
    }
    const storage = (e: StorageEvent) => {
      if (
        !e.key ||
        e.key === 'echo.bodyBearings' ||
        e.key.startsWith('echo.voices.') ||
        e.key.startsWith('echo.will.') ||
        e.key.startsWith('echo.accord.hello.') ||
        e.key === 'echo.collective.pledges'
      )
        session.current?.update()
    }
    const off = followParcels(silence)
    document.addEventListener('visibilitychange', hidden)
    document.addEventListener('freeze', silence)
    window.addEventListener('pagehide', silence)
    window.addEventListener('manifold-rest', silence)
    window.addEventListener('storage', storage)
    return () => {
      current.current = undefined
      generation.current++
      session.current?.stop()
      off()
      document.removeEventListener('visibilitychange', hidden)
      document.removeEventListener('freeze', silence)
      window.removeEventListener('pagehide', silence)
      window.removeEventListener('manifold-rest', silence)
      window.removeEventListener('storage', storage)
    }
  }, [])
  const active = live(answer)
  return {
    answer,
    active,
    waiting: !!answer?.waiting,
    blocked,
    known,
    arm,
    stop,
    silence,
    reset,
    occupied: () => live(state.current) || !!state.current?.waiting,
    manual: () => performance.now() >= nextManual.current,
  }
}

export function replyWords(stage: Stage, name: string, demo = false) {
  const friend = voice(name)
  const messages: Record<Stage, [string, string]> = {
    settling: [
      'Two voices. One still point.',
      'Wait for both ships to settle on land before ' + friend + ' calls.',
    ],
    armed: [
      'Ready for ' + friend + ' to rise.',
      'If their ship lifts from land to air, I answer once from water. When they land, I follow.',
    ],
    calling: [friend + ' rose into air.', 'I check both ships before my answer leaves.'],
    seeking: ['My answer reached water.', 'I listen for the two beats together.'],
    together: ['For a moment, our rhythms touch.', 'I am in water. ' + friend + ' can return to land now.'],
    leaving: [friend + ' folded back to land.', 'I need both senses to agree before I follow.'],
    folding: ['I follow ' + friend + ' home.', 'I check our positions one last time.'],
    returning: ['My return reached land.', 'I listen for both ships at rest.'],
    complete: ['Two rhythms, back at rest.', 'I answered ' + friend + ' once. This listening window has closed.'],
  }
  if (demo) {
    messages.calling = [friend + ' rises into air.', 'Two taps from their side. I answer once from water.']
    messages.folding = [friend + ' returns to land.', 'I follow because I heard both halves of the same call.']
    messages.complete = ['Two rhythms, back at rest.', 'One imagined reply. I need a new choice for another.']
  }
  return messages[stage]
}
export function replyTime(until: number) {
  const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

export function ReplyTrace({ stage, quiet }: { stage: Stage; quiet: boolean }) {
  const mark = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = mark.current?.closest('.ac-scene')
    if (root) root.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [])
  const waiting = ['settling', 'armed'].includes(stage)
  const heard = ['calling', 'seeking', 'together'].includes(stage)
  const water = ['together', 'leaving', 'folding'].includes(stage)
  return (
    <div ref={mark} className="ar-trace" data-motion={!quiet} aria-hidden>
      <svg viewBox="0 0 100 100" fill="none">
        {[19, 25, 30, 34, 42].map((r, i) => (
          <ellipse
            key={r}
            cx="50"
            cy="50"
            rx={r}
            ry={r * (waiting ? 0.92 : water ? 0.57 : 0.75)}
            stroke={i % 2 ? '#fbba83' : '#9de7dc'}
            opacity={0.62 - i * 0.105}
            strokeWidth={i === 0 ? 1.5 : 1}
            strokeDasharray={i === 3 ? '1 3' : ''}
          />
        ))}
        {[-1, 0, 1].map((i) => (
          <circle key={i} cx="44" cy={50 + i * 9} r={water ? 3.4 : 1.4} fill={water ? '#bbfff5' : '#639b9c'} />
        ))}
        {[-1, 1].map((i) => (
          <circle key={i} cx="56" cy={50 + i * 5} r={heard ? 3.7 : 1.4} fill={heard ? '#ffc78c' : '#a26a46'} />
        ))}
      </svg>
    </div>
  )
}

export function ReplyChoice({
  reply,
  name,
  meet,
  demo,
}: {
  reply: ReturnType<typeof useReply>
  name: string
  meet: () => void
  demo: () => void
}) {
  const { answer, active, waiting, known, blocked } = reply
  const friend = voice(name)
  if (active) return null
  if (answer)
    return (
      <div className="ar-choice ar-outcome">
        <p role="status">
          {answer.stage === 'complete' ? replyWords('complete', answer.name)[1] : answer.note}
          {waiting ? ' I am still waiting for the last movement.' : ''}
        </p>
        {!waiting && (
          <button type="button" className="ac-soft" onClick={reply.reset}>
            Dismiss reply
          </button>
        )}
      </div>
    )
  return (
    <div className="ar-choice">
      <div className="ac-tag">
        <Radio size={14} />
        One answer
      </div>
      <p>
        {known
          ? 'If ' +
            friend +
            ' rises from land, I can answer once in water and follow their return to land. Both moves are public. Stay here with sound on.'
          : 'When ' +
            friend +
            ' rises from land to air, I can answer once in water and follow them back to land. First, meet and remember their voice.'}
      </p>
      <div className="ar-actions">
        {known ? (
          <button type="button" className="ar-arm" disabled={!!blocked} onClick={reply.arm}>
            Answer {friend} once · 5 min
          </button>
        ) : (
          <button type="button" onClick={meet}>
            Meet first <ArrowRight size={14} />
          </button>
        )}
        <button type="button" className="ac-soft" onClick={demo}>
          <RotateCcw size={14} />
          Try one reply
        </button>
      </div>
      {known && (
        <small>
          {blocked ||
            'Up to five minutes. We have three minutes from the call, within that window. Silence stops me.'}
        </small>
      )}
    </div>
  )
}
export function StopAnswer({ stop }: { stop: () => void }) {
  return (
    <button type="button" className="ac-primary" onClick={stop}>
      <Square size={15} />
      Stop reply
    </button>
  )
}
