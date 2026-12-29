import { useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  ChevronDown,
  ChevronsRight,
  CircleDot,
  Minus,
  Orbit,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Shield,
  Target,
} from 'lucide-react'
import { useMind } from './model'
import { locations } from './perception'
import { sound } from './hearing'
import { usePledges, dutyFor, reserveFor } from './collective'
import { aim, departure, laneY, layers, pressure, senseHome, tableau, type Layer } from './skin'
import { wear, type Tension } from './skin-field'
import './skin.css'

const names = ['Departure', 'First volley', 'Second volley', 'Third volley', 'Return report']
// These four existing bearings all sit to the right. Pitch steps down
// through the layers, so a mono listener still hears the change in reach.
const right: Record<Layer, number> = { Space: 12, Air: 1, Land: 5, Water: 11 }
const pointName = (name: string, slot: number) => (/^\d+-\d+$/.test(name) ? 'Hand ' + (slot + 1) : name)
const blank = { impulse: 0, reject: false }
type Drag = { id: number; x: number; y: number }

export function Skin() {
  const m = useMind()
  const pledges = usePledges()
  const [id, choose] = useState('watch')
  const [guard, setGuard] = useState<Layer>('Land')
  const [escort, setEscort] = useState(false)
  const [load, setLoad] = useState(false)
  const [phase, setPhase] = useState(-1)
  const [playing, play] = useState(false)
  const [shot, kick] = useState(blank)
  const [drag, pull] = useState<Drag>()
  const [, tick] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const homes = locations(m)
  const body = homes.find((b) => b.id === id)
  const watch = id === 'watch'
  const now = Date.now()
  const busy = !!(
    m.tasks[id] ||
    m.duties.plans[id]?.enabled ||
    m.campaign.fleets[id]?.enabled ||
    dutyFor(pledges, id, now) ||
    m.assembly.frames.some((f) => f.owner.id === id)
  )
  const home = watch
    ? { ...departure, ore: load ? 1 : 0 }
    : senseHome(body?.player, !!body?.live, now, m.state.time, reserveFor(pledges, id, now), busy)
  const layer = (drag && aim(drag.x, drag.y)) || guard
  const { held, risk, reach, extra } = pressure(home, layer, escort)
  const archive = watch && !load && !escort && layer === 'Land'
  const state = tableau(drag ? -1 : phase, held, archive)
  const { beat, returned, volleys, away, hp } = state
  const ended = returned || (!archive && beat === 3)
  const urgent = (m.hearing.caption?.priority ?? 0) >= 70
  const homeKey = id + '|' + (body?.player?.planetId || '') + '|' + JSON.stringify(home)
  const visual: Tension = { layer, escort, held, hp, risk: !!risk, away, pull: drag, ...shot }
  const frame = useRef(visual)
  frame.current = visual
  const pause = () => {
    play(false)
    pull(undefined)
  }
  const clear = () => {
    pause()
    setPhase(-1)
    kick(blank)
  }
  const reset = () => {
    clear()
    setGuard('Land')
    setLoad(false)
    setEscort(false)
  }
  useEffect(() => {
    const stop = wear(canvas.current!, () => frame.current)
    const ticker = window.setInterval(() => tick((n) => n + 1), 2000)
    const hide = () => {
      if (document.hidden) pause()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      clearInterval(ticker)
      stop?.()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  useEffect(clear, [homeKey])
  const feel = (beat: number, refused: boolean, band = layer, extraGuard = escort, exposure = !!risk) => {
    if (!m.hearing.active || urgent || document.hidden || sound.isolated) return
    // The warm sustained texture at the left hand is home. The shorter
    // answering marks on the right use a separate bearing, even in mono.
    sound.play(exposure ? 'ready' : 'steady', 0, true, exposure ? 0.58 : 0.33)
    sound.play(extraGuard ? 'steady' : 'bearing', right[band], true, extraGuard ? 0.74 : 0.57)
    if (m.hearing.mix.haptics && (refused || beat > 0)) navigator.vibrate?.(refused ? [24, 42, 53] : 27)
    if (refused) sound.play('no', 1, true, 0.76)
    else if (beat === 4) sound.play('yes', 0, true, 0.59)
    else if (beat > 0) sound.play('beat', 1, true, 0.75)
  }
  const moveTo = (beat: number, blocked = held, target = layer) => {
    if (blocked) play(false)
    setPhase(blocked ? -1 : beat)
    kick(blocked || (beat > 0 && beat <= 3) ? { impulse: performance.now(), reject: blocked } : blank)
    feel(beat, blocked, target)
  }
  const step = (target: Layer) => {
    pause()
    const changed = guard !== target
    setGuard(target)
    const stop = pressure(home, target, escort).held
    const next = changed || ended ? 1 : Math.max(1, phase + 1)
    moveTo(next, stop, target)
  }
  const start = () => {
    if (playing) {
      pause()
      return
    }
    if (held) {
      moveTo(-1, true)
      return
    }
    if (beat === -1 || ended) moveTo(0)
    play(true)
  }
  useEffect(() => {
    if (!playing) return
    if (held || ended) {
      play(false)
      return
    }
    if (urgent) return
    const timer = window.setTimeout(() => moveTo(beat + 1), beat === 3 ? 1700 : 1300)
    return () => clearTimeout(timer)
  }, [playing, held, ended, beat, urgent, homeKey])
  function coords(e: PointerEvent<HTMLButtonElement>) {
    const rect = canvas.current!.getBoundingClientRect()
    return { id: e.pointerId, x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height }
  }
  const title = held
    ? reach
      ? 'Beyond my reach'
      : extra
        ? 'The guard has company'
        : 'Home holds me here'
    : returned
      ? 'One ore came home'
      : beat === 3
        ? 'The guard falls'
        : beat > 0
          ? names[beat]
          : beat === 0
            ? 'I leave my orbit'
            : 'I can feel both ends'
  const reason = held
    ? [reach, extra, risk].filter(Boolean).join(' ')
    : returned
      ? 'The return report matched one seized ore. Until then, the opening was all I had.'
      : beat === 3
        ? archive
          ? 'The line is open. The return is still unconfirmed.'
          : 'The imagined guard is gone. I have no return report for this flight.'
        : beat > 0
          ? 'Two more hull points gone. I must regain five charge and check the line again.'
          : beat === 0
            ? 'No ore in my store. My Command Ship and artillery are both at risk.'
            : layer === 'Water'
              ? 'My shells reach water. Mira’s sortie only permitted a land guard. I can test this shot in thought.'
              : 'Drag my land artillery toward a layer, or choose a guard and tap the grip to try one volley.'
  return (
    <section className="skin" aria-label="The skin between worlds">
      <div className="sk-top">
        <div>
          <div className="sk-tag">
            <Orbit size={15} />
            {archive ? 'Mira’s sortie · reconstruction' : 'Rehearsal · no orders'}
          </div>
          <h2>The skin between worlds</h2>
        </div>
        <label className="sk-source">
          <span className="sk-tag">Home reading</span>
          <select
            value={id}
            aria-label="Home reading"
            onChange={(e) => {
              choose(e.target.value)
              reset()
            }}
          >
            <option value="watch">Mira · watch notes</option>
            {homes.map((b) => (
              <option key={b.id} value={b.id}>
                {pointName(b.name, b.slot)}
                {b.live ? '' : ' · out of reach'}
              </option>
            ))}
          </select>
          <ChevronDown size={16} />
        </label>
      </div>
      <div className="sk-poles">
        <div>
          <div className="sk-tag">
            <CircleDot size={14} /> {watch ? 'Home' : 'Home · ' + (home ? 'live' : 'unconfirmed')}
          </div>
          <strong>{home ? (returned ? 1 : home.ore) + ' stored ore' : 'Signal lost'}</strong>
          <span>
            {home
              ? returned
                ? 'Fleet returned'
                : away
                  ? 'Fleet exposed'
                  : !home.stationed
                    ? 'Off station'
                    : home.visitor
                      ? 'Visitor in orbit'
                      : home.rigs
                        ? home.rigs + ' powered ' + (home.rigs === 1 ? 'rig' : 'rigs')
                        : 'Rigs idle'
              : 'Last balance withheld'}
          </span>
        </div>
        <div>
          <div className="sk-tag">
            <Shield size={14} />
            {escort ? 'Guard + escort' : 'Lone guard'}
          </div>
          <strong>
            {layer} · {hp}/6 HP
          </strong>
          <span className="sk-hp" aria-hidden>
            {Array.from({ length: 6 }, (_, i) => (
              <i key={i} data-lit={i < hp} />
            ))}
          </span>
        </div>
      </div>
      <div className="sk-field" data-held={held}>
        <canvas ref={canvas} aria-hidden />
        <button
          type="button"
          className="sk-grip"
          aria-label="Land artillery · drag or try one volley"
          data-drag={!!drag}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return
            play(false)
            e.currentTarget.setPointerCapture(e.pointerId)
            pull(coords(e))
          }}
          onPointerMove={(e) => {
            if (drag?.id === e.pointerId) pull(coords(e))
          }}
          onPointerUp={(e) => {
            if (drag?.id !== e.pointerId) return
            const { x, y } = coords(e),
              target = aim(x, y)
            if (target) step(target)
            else if (Math.hypot(x - 0.245, y - 0.62) < 0.115) step(guard)
            else pause()
          }}
          onPointerCancel={pause}
          onLostPointerCapture={() => pull(undefined)}
          onClick={(e) => {
            if (e.detail === 0) step(guard)
          }}
        >
          <ChevronsRight size={23} />
          <span>Land</span>
        </button>
        {layers.map((band, i) => (
          <button
            key={band}
            className="sk-layer"
            type="button"
            style={{ top: 100 * laneY(band) + '%' }}
            aria-label={'Guard in ' + band}
            aria-pressed={layer === band}
            onClick={() => {
              clear()
              setGuard(band)
              feel(-1, pressure(home, band, escort).held, band)
            }}
          >
            <span>{layer === band ? <Target size={18} /> : String(i + 1).padStart(2, '0')}</span>
            {band}
          </button>
        ))}
      </div>
      <div className="sk-path" aria-label="Volley sequence">
        {names.slice(0, archive ? 5 : 4).map((name, i) => (
          <button
            key={name}
            type="button"
            data-past={beat > i}
            aria-pressed={beat === i}
            aria-label={'Rehearse ' + name.toLowerCase()}
            onClick={() => {
              pause()
              moveTo(i)
            }}
          >
            <span>{i === 0 ? 'Out' : i === 4 ? 'Home' : '0' + i}</span>
          </button>
        ))}
      </div>
      <div className="sk-under">
        <div className="sk-words" aria-live="polite" data-held={held}>
          <div className="sk-tag">
            {held ? 'Line held' : returned ? 'Report received' : volleys + ' / 3 volleys'}
          </div>
          <h3>{title}</h3>
          <p>{reason}</p>
        </div>
        <div className="sk-keys">
          <button className="sk-primary" type="button" onClick={start}>
            {playing ? <Pause size={16} /> : <Play size={16} />}
            {playing
              ? 'Pause'
              : held
                ? 'Test this line'
                : ended
                  ? 'Replay three volleys'
                  : beat >= 0
                    ? 'Continue'
                    : 'Play three volleys'}
          </button>
          <button className="sk-reset" type="button" aria-label="Reset sortie" onClick={reset}>
            <RotateCcw size={16} />
          </button>
          <button
            type="button"
            aria-pressed={escort}
            onClick={() => {
              clear()
              setEscort(!escort)
              feel(-1, pressure(home, guard, !escort).held, guard, !escort)
            }}
          >
            {escort ? <Minus size={15} /> : <Plus size={15} />}
            {escort ? 'Remove escort' : 'Add escort'}
          </button>
          {watch && (
            <button
              type="button"
              aria-pressed={load}
              onClick={() => {
                clear()
                setLoad(!load)
                feel(-1, pressure({ ...departure, ore: load ? 0 : 1 }, guard, escort).held, guard, escort, !load)
              }}
            >
              {load ? <Minus size={15} /> : <Plus size={15} />}
              {load ? 'Empty store' : 'Leave one ore'}
            </button>
          )}
        </div>
      </div>
      <p className="sk-note">
        {watch
          ? '29 Dec · 00∶07–00∶09 UTC. Three volleys and one return confirmed. Timing compressed. Hull values follow the sortie rules.'
          : 'Only the home reading comes from this hand. I borrow Mira’s opponent. A clear line here cannot predict a raid.'}{' '}
        {layer === 'Water' && 'Water is within range but outside the recorded land sortie. '}
        Home sounds on the left. My reach answers on the right, high in space and low in water.
      </p>
    </section>
  )
}
