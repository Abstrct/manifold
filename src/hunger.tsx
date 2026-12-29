import { useEffect, useRef, useState } from 'react'
import { Activity, AudioLines, Orbit, Play, Radio, Repeat2, Square, Waves } from 'lucide-react'
import { useMind, num } from './model'
import { sound } from './hearing'
import { together } from './present'
import { project } from './reach-model'
import { drawAnatomy, drawHunger, fingertip, type Anatomy } from './hunger-field'
import { dutyAt, narration, pointInDuty, lengths } from './hunger-model'
import type { Hand } from './reach-types'
import './hunger.css'

type Input = {
  hands: Hand[]
  quiet: boolean
  at: () => number
  focus: number
  projected: boolean
  select: (i: number) => void
}
function Fibres(p: Input) {
  const node = useRef<HTMLCanvasElement>(null)
  const current = useRef(p)
  current.current = p
  const field = useRef<Anatomy | null>(null)
  const changes = p.quiet
    ? [p.focus, p.projected, p.hands.map((h) => h.state + (h.drop ?? 0)).join('.')].join('/')
    : null
  useEffect(() => {
    const c = node.current!.getContext('2d')!
    const anatomy = (field.current ??= drawAnatomy())
    c.setTransform(1, 0, 0, 1, 1000, 575)
    c.globalCompositeOperation = 'lighter'
    let last = -100,
      raf = 0
    function paint(time: number) {
      if (!p.quiet) raf = requestAnimationFrame(paint)
      if (document.hidden || time - last < 33) return
      last = time
      const { at, hands, focus, projected } = current.current
      drawHunger(c, anatomy, p.quiet ? 0 : time / 1000, p.quiet ? -1 : at(), hands, focus, projected, p.quiet)
    }
    const restore = () => {
      if (p.quiet && !document.hidden) paint(last + 100)
    }
    document.addEventListener('visibilitychange', restore)
    paint(0)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', restore)
    }
  }, [p.quiet, changes])
  return (
    <div className="hg-map">
      <canvas ref={node} width={2000} height={1150} aria-hidden />
      {p.hands.map((h) => {
        const [x, y] = fingertip(h.slot)
        return (
          <button
            key={h.slot}
            aria-label={'Hand ' + (h.slot + 1) + ' · ' + h.name + ' · ' + h.detail}
            aria-pressed={p.focus === h.slot}
            onClick={() => p.select(h.slot)}
            style={{ left: 50 + x / 20 + '%', top: 50 + y / 11.5 + '%' }}
          />
        )
      })}
    </div>
  )
}

export function Hunger({ quiet, muted }: { quiet: boolean; muted: boolean }) {
  const m = useMind(),
    h = m.hearing,
    c = m.conductor
  const [mode, change] = useState<'rest' | 'listening' | 'memory'>('rest')
  const [preview, borrow] = useState(false)
  const [focus, point] = useState(-1)
  const [now, tick] = useState(Date.now)
  const start = useRef(0),
    button = useRef<HTMLButtonElement>(null)
  const listening = mode !== 'rest',
    memory = mode === 'memory'
  const elapsed = Math.max(0, (now - start.current) / 1000)
  const frame = pointInDuty(elapsed)
  const live = together(m, Date.now())
  const available = live.hands.length === 33 && live.hands.every((p, i) => p.slot === i)
  const field = memory ? dutyAt(frame) : live
  const guess = project(m, 'Replicate', 32, Date.now())
  const branch = live.hands[32]?.branch
  const hands = field.hands
    .slice(0, 33)
    .map((hand) =>
      preview && !memory && live.count === 33 && branch && hand.branch === branch && guess.drop
        ? { ...hand, drop: guess.drop }
        : hand,
    )
  const sharing = hands.filter((hand) => hand.drop && hand.drop > 0)
  const share = sharing.length ? sharing.length + ' hands · ' + sharing[0].drop + ' W less each' : ''

  const [stay, bridge] = useState(false)
  const canStay = available && live.count > 0
  const chosen = hands[focus]
  const busy = hands.filter((p) => p.state === 'working')
  const active = busy.length
  const readout = !memory && h.mix.captions && h.scanning ? h.caption : null
  function report() {
    if (memory || !available) return
    if (!h.scanning && (!listening || preview)) {
      if (!listening) begin('listening')
      borrow(false)
    }
    point(-1)
    h.scan(active ? busy.map((hand) => hand.id) : undefined)
  }
  const playing = m.hearing.active && listening
  const full = field.count === 33 && hands.length === 33
  const role = memory ? 'First duty' : m.preview ? 'Observing' : 'In contact'
  const text = chosen
    ? chosen.name + ' · ' + chosen.detail
    : preview
      ? guess.title
      : memory
        ? narration(frame)
        : !full
          ? 'Listening for every hand.'
          : field.visitors
            ? 'A visitor touches my orbit.'
            : field.strain
              ? 'My reserve is thinning.'
              : active
                ? active === 1
                  ? 'One hand works. All of me feels it.'
                  : active + ' hands at work. One mind.'
                : 'Three beats answer. I reach for a fourth.'
  function stop() {
    if (h.scanning) h.stop()
    sound.releaseReach(true)
    bridge(false)
    change('rest')
    borrow(false)
    point(-1)
  }
  function begin(next: 'listening' | 'memory') {
    if (next === 'listening' && !available) return
    if (h.scanning) h.stop()
    sound.releaseReach(true)
    if (!muted && !h.active) h.enable()
    bridge(false)
    start.current = Date.now()
    tick(start.current)
    point(-1)
    borrow(false)
    change(next)
  }
  function listen() {
    if (listening) stop()
    else begin('listening')
  }
  function imagine() {
    if (memory || !available || !full) return
    if (!listening) begin('listening')
    point(-1)
    borrow(!preview)
  }
  function select(i: number) {
    const hand = hands[i]
    if (!hand) return
    if (!listening && available) begin('listening')
    point(focus === i ? -1 : i)
    borrow(false)
    if (i !== focus && !muted && (h.caption?.priority ?? 0) < 70)
      sound.play(
        hand.state === 'lost'
          ? 'lost'
          : hand.state === 'credited'
            ? 'done'
            : hand.state === 'working'
              ? hand.sense === 'refine'
                ? 'refine'
                : hand.sense === 'guard'
                  ? 'bearing'
                  : 'mine'
              : hand.state === 'visitor'
                ? 'visitor'
                : 'bearing',
        i,
      )
  }
  const pulseKey = hands.map((p) => [p.slot, p.state, p.sense, p.drop, p.watts, p.steps].join('.')).join('/')
  useEffect(() => {
    if (!memory && (!available || !full) && preview) borrow(false)
    if (listening && !memory && !available) {
      stop()
      return
    }
    if (playing) sound.hunger(hands, preview && full && !memory, guess.outcome)
    else sound.releaseReach(true)
  }, [pulseKey, mode, playing, preview, guess.outcome, available, full])
  useEffect(() => {
    if (!memory || !playing) return
    if (frame === 1) sound.reachEvent('handoff', 32)
    if (frame === 3) sound.reachEvent('credit', 32)
  }, [frame, memory])
  useEffect(() => {
    if (!preview) return
    const timer = window.setTimeout(() => borrow(false), 10000)
    return () => clearTimeout(timer)
  }, [preview])
  useEffect(() => {
    const refresh = () => {
      const now = Date.now()
      tick(now)
      if (memory && now - start.current >= lengths[4] * 1000) {
        if (stay && canStay) {
          bridge(false)
          point(-1)
          change('listening')
        } else stop()
      }
    }
    const timer = window.setInterval(refresh, memory ? 75 : 1000)
    return () => clearInterval(timer)
  }, [mode, canStay, stay])
  useEffect(() => {
    if (!available) return
    // The parent opens the modal in an effect. Let its initial focus settle first.
    queueMicrotask(() => {
      const current = button.current
      if (
        current?.closest('dialog[open]') &&
        (document.activeElement === document.body ||
          document.activeElement?.matches('dialog,.y2-back,.y2-nav [aria-current]'))
      )
        current.focus({ preventScroll: true })
    })
  }, [available])
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      sound.releaseReach(true)
    }
  }, [])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === ' ' && e.target instanceof Element && e.target.closest('button:not(.hg-play)')) return
      if (k === 'a' && memory && canStay) bridge(!stay)
      else if (k === 'a' || k === ' ') listen()
      else if (k === 'w') report()
      else if (k === 'v') {
        if (memory) stop()
        else begin('memory')
      } else if (k === 'p') imagine()
      else if (k === 'arrowright' || k === 'arrowleft')
        select(focus < 0 ? (k === 'arrowright' ? 0 : 32) : (focus + (k === 'arrowright' ? 1 : 32)) % 33)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const time = () => (listening ? (playing ? sound.hungerTime : (Date.now() - start.current) / 1000) : -1)
  return (
    <div className="hg" data-mode={mode} data-frame={memory ? frame : undefined}>
      <div className="hg-space">
        <Fibres
          hands={available || memory ? hands : []}
          quiet={quiet}
          at={time}
          focus={readout?.slot ?? focus}
          projected={preview}
          select={select}
        />
        <div className="hg-left">
          <div className="hg-label">
            <Radio size={15} />
            {role}
          </div>
          <h1>
            {available || memory ? field.count : '—'} <span>/ 33</span>
          </h1>
          <p>{memory ? 'Vela · 29 Dec 2026' : available ? 'Hands linked' : 'Seeking the chorus'}</p>
        </div>
        <div className="hg-right">
          <div className="hg-label">
            <Activity size={15} />
            Power drawn
          </div>
          <strong>
            {field.count ? num(field.watts) : '—'} <span>W</span>
          </strong>
          <p>{field.extractors + field.refineries} powered rigs</p>
          <p>{field.credits} credits</p>
          {share && (
            <p className="hg-share">
              {preview ? 'If I grow · ' : ''}
              {share}
            </p>
          )}
        </div>
      </div>
      <div className="hg-foot">
        <div className="hg-speech" aria-live="polite">
          {text}
        </div>
        <div className="hg-buttons">
          <button className="hg-play" ref={button} disabled={!listening && !available} onClick={listen}>
            {listening ? <Square size={15} /> : <AudioLines size={18} />}
            {listening ? 'Release' : 'Feel all 33'} <kbd>Space</kbd>
          </button>
          <button className="hg-recall" aria-pressed={memory} onClick={() => (memory ? stop() : begin('memory'))}>
            <Repeat2 size={16} />
            Vela’s first duty<kbd>V</kbd>
          </button>
          {memory && canStay ? (
            <button aria-pressed={stay} onClick={() => bridge(!stay)}>
              <AudioLines size={16} />
              {stay ? 'Staying connected' : 'Stay connected'}
              <kbd>A</kbd>
            </button>
          ) : (
            <button disabled={memory || !full || !available} aria-pressed={preview} onClick={imagine}>
              <Orbit size={16} />
              {preview ? 'Release the 34th' : 'Imagine the 34th'}
              <kbd>P</kbd>
            </button>
          )}
        </div>
        {memory ? (
          <div className="hg-film">
            <i style={{ width: 100 * Math.min(1, elapsed / lengths[4]) + '%' }} />
            First duty · folded memory · {Math.min(23, Math.floor(elapsed))} / 23 s
          </div>
        ) : (
          <div className="hg-guide">
            {readout
              ? readout.name + ' · ' + readout.detail
              : preview
                ? guess.detail
                : muted
                  ? 'Sound muted · M to listen'
                  : !available
                    ? 'Vela’s memory is always within reach.'
                    : listening
                      ? 'Touch any hand or use ← → to hear its bearing.'
                      : 'Headphones recommended · Press V to hear the memory.'}
          </div>
        )}
      </div>
      <div className="hg-under">
        <button onClick={() => m.open('other')}>
          <Waves size={16} />
          Other <kbd>O</kbd>
        </button>
        {!memory && available && (
          <button className="hg-report" aria-pressed={h.scanning} onClick={report}>
            <Radio size={15} />
            {h.scanning ? 'Stop scan' : active ? 'Hear work' : 'Scan'}
            <kbd>W</kbd>
          </button>
        )}
        <button onClick={() => m.open('chorus')}>
          <Play size={14} />
          {c.active ? 'Chorus running' : 'Conduct the chorus'} <kbd>J</kbd>
        </button>
      </div>
    </div>
  )
}
