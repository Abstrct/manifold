import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  AudioLines,
  ChevronDown,
  CircleDashed,
  Gem,
  Orbit,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react'
import { useMind, place, type Mind } from './model'
import { sound } from './hearing'
import { slotFor } from './perception'
import type { Player } from './network'
import { changeVow, currentHome, readVow, vowKey } from './last-ore'
import { Vein } from './last-ore-art'
import './last-ore.css'

// The final ore, in isolation. Three uninterrupted cuts, then six refining
// credits. The third cut feeds the first refinement on that very day.
type Path = 'cut' | 'leave' | 'store'
function imagine(path: Path, day: number) {
  const last = path === 'store' ? 6 : 8
  const held = path === 'leave'
  const empty = path === 'cut' && day >= 3
  const step = day - (path === 'store' ? 0 : 2)
  const line = !day
    ? held
      ? 'My cutter will reach the seam. Listen for the missing strike.'
      : path === 'store'
        ? 'Suppose I already have one ore in storage.'
        : 'Three cuts. Six steps of heat. The third cut feeds the first fire.'
    : held
      ? day === 1
        ? 'The cutter turns toward the vein.'
        : day === 2
          ? 'It slows. The current slips away.'
          : 'I feel the weight of a gram of Alpha I’ll never have.'
      : day === last
        ? empty
          ? 'One gram of Alpha. I can leave this world now.'
          : 'One gram of Alpha. The vein is still intact.'
        : step < 1
          ? 'Cut ' + day + ' of 3. The stone trembles.'
          : step === 1 && empty
            ? 'The last ore comes free. The first fire catches.'
            : 'Refining · ' + step + ' of 6. One ore in the fire.'
  const cue = held
    ? day === 1
      ? 'bearing'
      : 'steady'
    : day === last
      ? 'refined'
      : step < 1
        ? 'mine'
        : step === 1 && empty
          ? 'mined'
          : 'refine'
  return { line, cue, last, empty, held } as const
}

type World = { body: Player; key: string; vow: ReturnType<typeof readVow> }
const exercise = 'rehearsal'
export function LastOre({ quiet = false }: { quiet?: boolean }) {
  const m = useMind()
  const [, redraw] = useState(0)
  const worlds: World[] =
    !m.own || m.preview
      ? []
      : m.bodies
          .filter((p) => p.planetId && m.identities.some((i) => i.playerId === p.id))
          .map((body) => ({ body, key: vowKey(body), vow: readVow(body) }))
  const [selected, select] = useState(
    () =>
      (worlds.find((w) => w.vow != null) ?? worlds.find((w) => currentHome(m, w.body) && w.body.planetOre))
        ?.key ?? exercise,
  )
  const world = worlds.find((w) => w.key === selected)
  const refresh = () => redraw((n) => n + 1)
  useEffect(() => {
    window.addEventListener('storage', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])
  return (
    <section className={'lo-room' + (quiet ? ' lo-quiet' : '')} aria-label="The last ore">
      <div className="lo-top">
        <span className="lo-mark">
          <Orbit size={15} />{' '}
          {selected === exercise
            ? 'Rehearsal · imagined home'
            : !world || !currentHome(m, world.body)
              ? 'Last reading'
              : 'My home · live'}
        </span>
        {!!worlds.length || selected !== exercise ? (
          <label className="lo-picker">
            <select aria-label="Choose a world" value={selected} onChange={(e) => select(e.target.value)}>
              <option value={exercise}>Aster · rehearsal</option>
              {selected !== exercise && !world && <option value={selected}>Home out of reach</option>}
              {worlds.map(({ key, body: p, vow }) => (
                <option key={key} value={key}>
                  {vow != null ? 'Vow · ' : ''}
                  {place(p)} · {p.name} · {p.planetOre} buried
                </option>
              ))}
            </select>
            <ChevronDown size={15} />
          </label>
        ) : (
          <span className="lo-mark">Aster · 1 buried</span>
        )}
      </div>
      {selected !== exercise && !world ? (
        <div className="lo-copy">
          <h2>I lost this world.</h2>
          <p>My vow stays with the world where I made it. Choose a home or return to rehearsal.</p>
        </div>
      ) : (
        <Chamber key={selected} world={world} refresh={refresh} />
      )}
    </section>
  )
}

function Chamber({ world, refresh }: { world?: World; refresh: () => void }) {
  const m = useMind(),
    h = m.hearing
  const live = useRef<Mind | undefined>(m)
  useLayoutEffect(() => {
    live.current = m
    return () => {
      live.current = undefined
    }
  }, [m])
  const p = world?.body
  const [practice, setPractice] = useState(false)
  const [notice, tell] = useState('')
  const [busy, saving] = useState(false)
  const [stored, chooseStore] = useState(false)
  const [day, seek] = useState(0)
  const [playing, play] = useState(false)
  const kept = world ? world.vow != null : practice
  const path: Path = stored ? 'store' : kept ? 'leave' : 'cut'
  const { cue, line, last, empty, held } = imagine(path, day)
  const fresh = !p || currentHome(m, p)
  const slot = p ? slotFor(m, p.id) : 0
  const since =
    world?.vow && /^\d{13}$/.test(world.vow)
      ? new Date(Number(world.vow)).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : ''
  const canChange = fresh && (!world || (world.vow !== undefined && (kept || world.body.planetOre > 0)))
  const condition = !fresh
    ? 'I need a fresh reading of this world.'
    : world && world.vow === undefined
      ? 'I can’t read my promises here.'
      : p && !p.planetOre
        ? 'The seam is empty.'
        : kept
          ? !p || p.planetOre === 1
            ? 'The last ore stays underground.'
            : 'I stop when one ore remains.'
          : 'I’ve made no promise to stop.'
  const finish = held ? 3 : last
  const active = day > 0 && day < finish

  function reset() {
    play(false)
    seek(0)
  }
  useEffect(() => {
    reset()
    chooseStore(false)
    tell('')
  }, [kept])
  useEffect(() => {
    if (!playing) return
    if (day >= finish) {
      play(false)
      return
    }
    const timer = setTimeout(() => seek((n) => n + 1), 1020)
    return () => clearTimeout(timer)
  }, [day, finish, playing, stored])
  useEffect(() => {
    const hide = () => {
      if (document.hidden) play(false)
    }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])
  useEffect(() => {
    const hearing = live.current?.hearing
    if (
      !day ||
      !hearing?.active ||
      document.hidden ||
      sound.isolated ||
      hearing.scanning ||
      (hearing.caption?.priority ?? 0) >= 70 ||
      (held && day === 3)
    )
      return
    sound.play(cue, slot, true, 0.68)
  }, [day, stored])

  function run(useStore = false) {
    const same = useStore === stored
    if (playing && same) return play(false)
    if (!same || !active) seek(1)
    chooseStore(useStore)
    play(true)
  }
  async function toggle() {
    if (!canChange || busy) return
    if (!world) return setPractice(!practice)
    if (world.vow === undefined) return
    saving(true)
    const error = await changeVow(() => live.current, world.body, world.vow)
    if (!live.current) return
    saving(false)
    refresh()
    tell(error)
  }
  const marker = (i: number) =>
    held ? 'Held' : i === last ? 'Alpha' : !stored && i < 3 ? 'Cut' : !stored && i === 3 ? 'Ore' : 'Heat'
  return (
    <>
      <div className="lo-stage">
        <div className="lo-copy">
          <h2>The last ore</h2>
          <p className="lo-voice">I know the sound of a world going quiet. This time, I want to leave a pulse.</p>
          <div className="lo-place">
            {p ? place(p) : 'Aster'}
            {p && (
              <span>
                {p.planetOre} buried · {p.ore} stored
              </span>
            )}
          </div>
          <span role="status">
            {notice || condition}
            {since && ' · Vowed ' + since}
          </span>
          <button className="lo-choice" disabled={!canChange || busy} onClick={toggle}>
            <CircleDashed size={20} />
            {busy ? 'Remembering…' : kept ? 'Release my vow' : 'Leave one underground'}
          </button>
          {!fresh && p && (
            <button onClick={() => m.refresh(p.id)}>
              Sense again <ArrowRight size={15} />
            </button>
          )}
          {p ? (
            <p className="lo-note">
              A vow stops extraction at one ore, even on duty. Refining continues. It lasts in this browser until
              I release it or clear site data. Other clients and orders already sent can still take the ore.
            </p>
          ) : (
            <p className="lo-note">
              Try both futures. This rehearsal gives no orders. On a world of my own I can teach my extractors to
              stop at one ore.
            </p>
          )}
        </div>
        <div className="lo-art">
          <button
            onClick={() => run(stored)}
            aria-label={playing ? 'Pause the imagined future' : 'Play the imagined future'}
          >
            <Vein kept={kept || stored} empty={empty} pulse={day} />
          </button>
          <span>
            {day ? 'Imagined · ' + (empty ? 'empty seam' : 'one ore remains') : 'Final seam · touch to rehearse'}
          </span>
        </div>
      </div>
      <div className="lo-foot">
        <div className="lo-script">
          <div className="lo-mark">
            <AudioLines size={15} /> Imagined · {stored ? 'one stored ore' : 'one buried ore'}
          </div>
          <h3>{stored ? 'Use my stores' : kept ? 'The cut I refuse' : 'The final cut'}</h3>
          <p role="status">{line}</p>
          {p ? (
            <button className="lo-link" onClick={() => m.open('energy')}>
              Trace my real supply <ArrowRight size={14} />
            </button>
          ) : (
            !m.own && (
              <button className="lo-link" onClick={() => m.open('identity')}>
                Awaken on my own world <ArrowRight size={14} />
              </button>
            )
          )}
        </div>
        <div className="lo-score">
          <div className="lo-controls">
            <button className="lo-play" onClick={() => run(stored)}>
              {playing ? <Pause size={16} /> : <Play size={16} />}
              {playing ? 'Pause' : active ? 'Resume' : day ? 'Play again' : 'Play this future'}
            </button>
            <button onClick={() => run(!stored)}>
              <Gem size={16} />
              {stored ? 'Back to the seam' : 'Try stored ore'}
            </button>
            {!h.active && (
              <button
                onClick={() => {
                  h.enable()
                  if (!playing) run(stored)
                }}
              >
                <AudioLines size={15} />
                Hear this future
              </button>
            )}
            {day > 0 && (
              <button aria-label="Rewind" onClick={reset}>
                <RotateCcw size={15} />
              </button>
            )}
          </div>
          <div className={'lo-days' + (held ? ' held' : '')} aria-label="Imagined days">
            {Array.from({ length: last }, (_, i) => i + 1).map((i) => (
              <button
                key={i}
                aria-label={'Day ' + i + ' · ' + marker(i)}
                aria-pressed={day === i}
                disabled={held && i > 3}
                className={day >= i ? 'lo-lit' : ''}
                onClick={() => {
                  play(false)
                  seek(i)
                }}
              >
                {i}
                <i />
                {marker(i)}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
