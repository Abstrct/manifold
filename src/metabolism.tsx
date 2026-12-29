import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, AudioLines, ChevronDown, Flame, Pause, RotateCcw, Waypoints } from 'lucide-react'
import type { Being } from './being'
import { sound } from './hearing'
import { readVow } from './last-ore'
import { oreTrace } from './ore-track'
import { oreLandmarks } from './ore-memory'
import { marker } from './sonify'
import { byHunger, measureWindows, observeWorld, predict, type Forecast, type World } from './metabolism-model'
import { Crucible } from './metabolism-core'
import { Duty } from './metabolism-duty'
import { FirstGram, focus, GramElsewhere, oneStep } from './first-gram'
import { useGramMemory, type GramMemory } from './first-gram-track'
import { GramGuide } from './first-gram-guide'
import { FirstFire } from './first-fire-view'
import { guidedStep, type Proposal } from './first-gram-route'
import './metabolism.css'

const number = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 6 })
const date = (ms: number) =>
  new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' })
const at = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }) + ' UTC'
const pieces = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's')
const timeTo = (i: number, daily: boolean) => (!i ? 'This window' : pieces(i, daily ? 'day' : 'window'))
const keyFor = (v: string) => (Number(v) > 0 ? 'step' : v)
function title(path?: Forecast) {
  if (!path) return 'I’m listening.'
  if (!path.refinery) return 'I need a refinery.'
  if (path.first < 0) return 'Beyond 14 turns.'
  return timeTo(path.first, path.daily) + '.'
}
function outlook(path: Forecast) {
  if (!path.refinery) return 'Stored ore needs a working refinery to become Alpha.'
  if (path.first < 0) return 'I can’t see a gram in the next fourteen windows.'
  const first = path.turns[path.first]
  const when = path.first ? date(first.starts) + (path.daily ? ' UTC' : ' · ' + at(first.starts)) : 'this window'
  return 'I could refine one more gram ' + (path.first ? 'on ' : '') + when + '.'
}

type View = { origin: World; cursor: number; miss: number }
type Stats = ReturnType<typeof measureWindows>
function Shape({ path, turn }: { path: Forecast; turn: number }) {
  return (
    <div className="mt-shape" aria-hidden="true">
      {path.turns.map((row, i) => (
        <span key={i} data-active={turn === i} data-earliest={i === path.first}>
          <i data-mark={keyFor(row.marks.refine)} />
          <i data-mark={keyFor(row.marks.mine)} />
          <small>{String(i + 1).padStart(2, '0')}</small>
        </span>
      ))}
    </div>
  )
}

function Rig({
  title,
  progress,
  total,
  state,
}: {
  title: string
  progress: number
  total: number
  state: string
}) {
  return (
    <div className="mt-rig">
      <div>
        <strong>{title}</strong>
        <b>
          {progress}/{total}
        </b>
        <span>{state}</span>
      </div>
      <div aria-hidden="true">
        {Array.from({ length: Math.min(30, total) }, (_, i) => (
          <i key={i} data-lit={i < progress} />
        ))}
      </div>
    </div>
  )
}
function state(mark: string | undefined, live: boolean, online: boolean, built: boolean, held = false) {
  if (mark === 'paid') return 'Would pay out'
  if (mark === 'miss') return 'Turn missed'
  if (mark === 'kept' || (!mark && live)) return 'Credited'
  if (!built) return 'No rig ready'
  if (mark) return mark === 'idle' ? 'Waiting' : 'Projected step'
  if (held) return 'Last ore protected'
  return online ? 'Booked' : 'At rest'
}

function WorldView({
  being,
  world,
  quiet,
  pin,
  memory,
  proposal,
  release,
  imagine,
}: {
  being: Being
  world: World
  quiet: boolean
  pin: () => void
  memory: GramMemory
  proposal?: Proposal
  release: () => void
  imagine: () => void
}) {
  const { m } = being
  const h = m.hearing
  const [view, set] = useState<View>()
  const [playing, play] = useState(false)
  const origin = view?.origin ?? world
  const p = origin.player
  const path = useMemo(
    () =>
      view?.origin.player && view.miss >= 0
        ? predict(view.origin.player, !!view.origin.path?.kept, view.miss)
        : origin.path,
    [view, origin],
  )
  const index = view?.cursor ?? -1
  const aim = useMemo(
    () => (view ? undefined : focus(memory, world)),
    [memory.goal, memory.id, memory.pause, view, world.id],
  )
  const prepared = proposal && !view && being.linked ? guidedStep(being, world, memory, proposal) : undefined
  const step = prepared ?? oneStep(being, memory, aim)
  const spot = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!proposal) return
    spot.current?.focus({ preventScroll: true })
    spot.current?.scrollIntoView({ block: 'center' })
  }, [proposal])
  const row = path?.turns[index]
  const old = world.cells.at(-1)
  const live = origin.reading
  const changed =
    view &&
    (!world.player ||
      !p ||
      p.deadline !== world.player.deadline ||
      p.planetId !== world.player.planetId ||
      origin.path?.kept !== world.path?.kept ||
      origin.path?.extractor !== world.path?.extractor ||
      origin.path?.refinery !== world.path?.refinery ||
      p.mine.progress !== world.player.mine.progress ||
      p.refine.progress !== world.player.refine.progress ||
      p.mine.solvedToday !== world.player.mine.solvedToday ||
      p.refine.solvedToday !== world.player.refine.solvedToday ||
      p.ore !== world.player.ore ||
      p.alpha !== world.player.alpha ||
      p.planetOre !== world.player.planetOre)
  const delta = path && origin.path ? path.first - origin.path.first : 0
  const mine = row?.marks.mine === 'paid' ? p!.mine.required : (row?.mine ?? p?.mine.progress ?? 0)
  const refine = row?.marks.refine === 'paid' ? p!.refine.required : (row?.refine ?? p?.refine.progress ?? 0)
  const inactive = !p || !path || !live
  function seek(cursor: number) {
    if (!path) return
    pin()
    play(false)
    if (cursor === index) return
    set({ origin, cursor, miss: view?.miss ?? -1 })
    if (h.active) sound.play(path.turns[cursor].tone, origin.slot, true, 0.55)
  }
  function swap() {
    if (!view || !path) return
    play(false)
    const miss = view.miss === index ? -1 : index
    set({ ...view, miss })
    if (h.active) sound.play(miss >= 0 ? 'stalled' : 'recovery', origin.slot, true, 0.65)
  }
  function now() {
    sound.stop(true)
    play(false)
    set(undefined)
  }
  function replay() {
    if (!path) return
    if (playing) {
      play(false)
      sound.stop(true)
      return
    }
    if (h.scanning) h.stop()
    h.enable()
    pin()
    const cursor = index >= 0 && index < path.turns.length - 1 ? index : 0
    set({ origin, cursor, miss: view?.miss ?? -1 })
    play(true)
  }
  useEffect(() => {
    if (!playing || !view || !path) return
    if (!h.active || h.scanning) {
      play(false)
      return
    }
    const turn = path.turns[view.cursor]
    sound.play(turn.tone, origin.slot, true, 0.62)
    const t = window.setTimeout(
      () => {
        if (view.cursor + 1 >= path.turns.length) play(false)
        else set({ ...view, cursor: view.cursor + 1 })
      },
      Math.max(1050, Math.ceil(1030 / (h.mix.pitch || 1))),
    )
    return () => window.clearTimeout(t)
  }, [playing, view, h.active, h.scanning])
  useEffect(() => {
    function hide() {
      if (document.hidden) {
        play(false)
        sound.stop(true)
      }
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      sound.stop(true)
    }
  }, [])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return
      if (
        e.code === 'Space' &&
        !(
          e.target instanceof HTMLButtonElement ||
          (e.target instanceof HTMLElement && e.target.closest('summary'))
        )
      ) {
        e.preventDefault()
        replay()
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        const target = index + (e.key === 'ArrowLeft' ? -1 : 1)
        if (target < 0) now()
        else seek(Math.min(13, target))
      }
      if (e.key.toLowerCase() === 'n' && view) now()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  return (
    <div data-phase={view ? 'projection' : 'present'} className="mt-phase" data-goal={aim?.kind}>
      <div className="mt-heart">
        <div className="mt-story">
          <div className="be-brow">
            <i />
            {view && row
              ? 'What if · Turn ' + (index + 1) + ' · ' + date(row.starts)
              : aim
                ? origin.name + ' · First gram'
                : inactive
                  ? 'Waiting for a reading'
                  : origin.name + ' · If every turn lands'}
          </div>
          <h1>{aim?.title ?? title(path)}</h1>
          <p>
            {aim?.body ??
              (path ? outlook(path) : 'I can’t measure the next gram until I have a current production reading.')}
          </p>
          {!inactive ? (
            <div className="mt-steps">
              <div className="mt-stores">
                <span>
                  <b>{number(row?.buried ?? p.planetOre)}</b> buried
                </span>
                <span>
                  <b>{number(row?.stored ?? p.ore)}</b> stored
                </span>
                <span>
                  <b>{number(p.alpha + (row?.grams ?? 0))} g</b> Alpha
                </span>
              </div>
              <Rig
                title="Refine"
                progress={refine}
                total={p.refine.required}
                state={state(row?.marks.refine, p.refine.solvedToday, p.refine.online, path.refinery)}
              />
              <Rig
                title="Mine"
                progress={mine}
                total={p.mine.required}
                state={state(
                  row?.marks.mine,
                  p.mine.solvedToday,
                  p.mine.online,
                  path.extractor,
                  path.kept && p.planetOre === 1,
                )}
              />
              <p className="mt-stamp">
                {view ? (
                  <>
                    {pieces(index + 1, 'turn')} imagined · +{row?.grams ?? 0} g possible.
                    {changed && ' A different reading is waiting.'}
                  </>
                ) : (
                  <>
                    Read at {at(live.at)} · closes {date(live.deadline * 1000)} at {at(live.deadline * 1000)}
                    {p.visitor ? ' · Visitor present' : ''}
                    {path.kept ? ' · Last ore held' : ''}
                  </>
                )}
              </p>
              {!view && (
                <button className="be-link fr-open" onClick={imagine}>
                  <Flame size={16} /> Feel one gram
                </button>
              )}
            </div>
          ) : (
            old && (
              <p className="mt-stamp">
                Last heard {date(old.at)} · {old.ore} stored · {old.step}/6 refined. I won’t project from an old
                reading.
              </p>
            )
          )}
        </div>
        <div className="mt-furnace">
          <Crucible
            mine={mine}
            refine={refine}
            mineSteps={p?.mine.required ?? 0}
            refineSteps={p?.refine.required ?? 0}
            hot={!!row || !!p?.mine.online || !!p?.refine.online || !!m.tasks[world.id]}
            paid={!!row?.grams || !!(p && p.alpha >= 1)}
            quiet={quiet}
            idle={inactive}
          />
          <small>
            {marker(origin.slot)} · {view ? 'Rehearsal' : inactive ? 'Silent' : 'Present'}
          </small>
        </div>
      </div>
      {!view && <FirstGram memory={memory} aim={aim} w={world} being={being} pin={pin} />}
      {prepared && (
        <div className="mt-prepared" tabIndex={-1} ref={spot}>
          {world.name} · {prepared.key === 'mine' ? 'Mine' : 'Refine'} · One step this window
        </div>
      )}
      {(prepared || aim) && (
        <Duty
          key={prepared ? 'route' : 'goal'}
          being={being}
          world={world}
          pin={pin}
          step={step}
          prepared={prepared ? release : undefined}
        />
      )}
      {path && (
        <div className="mt-future">
          <div className="mt-line">
            <div>
              <strong>Fourteen turns</strong>
              <span>
                {view ? 'What if' : 'Forecast'} · every ready rig ·{' '}
                {path.kept ? 'leaving the last ore' : 'no theft'} · enough power
              </span>
            </div>
            <button className="be-link" onClick={replay} title="Play forecast [Space]">
              {playing ? <Pause size={16} /> : <AudioLines size={17} />}
              {playing ? 'Pause' : 'Hear 14 turns'}
            </button>
          </div>
          <div className="mt-track">
            <Shape path={path} turn={index} />
            <input
              type="range"
              aria-label="Projected turn"
              min={1}
              max={14}
              step={1}
              value={index + 1 || 1}
              aria-valuetext={
                row
                  ? 'Turn ' +
                    (index + 1) +
                    ', ' +
                    date(row.starts) +
                    ', ' +
                    row.stored +
                    ' stored, ' +
                    row.grams +
                    ' grams projected'
                  : 'Choose a turn'
              }
              onChange={(e) => seek(e.target.valueAsNumber - 1)}
              onPointerDown={(e) => {
                const bounds = e.currentTarget.getBoundingClientRect()
                seek(Math.max(0, Math.min(13, Math.floor(((e.clientX - bounds.left) * 14) / bounds.width))))
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.code === 'Space') {
                  e.preventDefault()
                  seek(Math.max(0, index))
                }
                if (e.key.toLowerCase() === 'n') now()
              }}
            />
          </div>
          <div className="mt-legend">
            <span>Refine</span>
            <span>Mine</span>
            <span>◇ Yield</span>
            <span>{view ? 'Slide to another turn.' : 'Slide into a possible future.'}</span>
          </div>
        </div>
      )}
      {view && path ? (
        <div className="mt-imagine">
          <div className="mt-one">
            <button onClick={now} className="be-button mt-go" title="Return to the present [N]">
              <ArrowLeft size={17} />
              Return to now
            </button>
            <button onClick={swap} className="be-button">
              {view.miss === index ? (
                <>
                  <RotateCcw size={15} />
                  Restore turn
                </>
              ) : (
                'Miss turn ' + (index + 1)
              )}
            </button>
          </div>
          <p role="status">
            {view.miss < 0
              ? 'This path can’t issue orders. Existing duties continue.'
              : 'Turn ' +
                (view.miss + 1) +
                ' missed. ' +
                (path.first < 0
                  ? 'No gram in sight in these fourteen turns.'
                  : delta > 0
                    ? pieces(delta, path.daily ? 'day' : 'window') + ' later than before.'
                    : 'No delay to the first gram. Any credits already earned stand.')}
          </p>
        </div>
      ) : (
        !aim && !prepared && <Duty being={being} world={world} pin={pin} />
      )}
    </div>
  )
}

function Recent({ totals, world, being }: { totals: Stats; world?: World; being: Being }) {
  const credits = totals.cumulative
  const marks = world?.reading ? oreLandmarks(being.m.chronicle.records, world.reading) : []
  return (
    <details className="mt-recent">
      <summary>
        Across all hands · last 14 windows <ChevronDown size={16} />
      </summary>
      <p>
        {pieces(credits.mining, 'mining step')} · {pieces(credits.refining, 'refining step')} ·{' '}
        {pieces(credits.paired, 'matching gram')}
      </p>
      <ol>
        {totals.series.map((s, i) => (
          <li
            key={i}
            aria-label={
              'Window ' +
              (i + 1) +
              ', ' +
              s.observed +
              ' hands heard, ' +
              s.mining +
              ' mining credits, ' +
              s.refining +
              ' refining credits, ' +
              s.paired +
              ' matching grams'
            }
          >
            {s.observed ? (
              <>
                <b>{s.refining}</b>
                <b>{s.mining}</b>
              </>
            ) : (
              <span>—</span>
            )}
          </li>
        ))}
      </ol>
      <p>
        Refining above, mining below. Newest on the right. A dash marks a missing window. Each credit counts once
        even when watches overlap. I need a final credit, one fewer ore and one more gram together to count a
        matching gram.
      </p>
      {marks.length > 0 && (
        <div className="mt-landmarks">
          <h3>{world?.name} · observed</h3>
          {marks.slice(0, 4).map((mark) => (
            <div key={mark.at + mark.line}>
              <time>
                {date(mark.at)} · {at(mark.at)}
              </time>
              {mark.line}
            </div>
          ))}
        </div>
      )}
      <button className="be-link" onClick={() => being.m.open('ore')}>
        Inside ore · Mira’s memory
      </button>
    </details>
  )
}

export default function Metabolism({ being, quiet = false }: { being: Being; quiet?: boolean }) {
  const { m, hands, linked } = being
  const [chosen, choose] = useState(being.attention?.id ?? '')
  const [planning, guide] = useState(false)
  const [fire, imagine] = useState(false)
  const [proposal, prepare] = useState<Proposal>()
  function follow(id: string, step?: Proposal) {
    choose(id)
    being.fix?.(id)
    prepare(step)
    guide(false)
  }
  useEffect(() => {
    if (!linked) {
      guide(false)
      prepare(undefined)
    }
  }, [linked])
  const memory = useGramMemory(m)
  const { bodies, bodyStatus, chainId, time } = m.state
  const data = useMemo(() => {
    const now = Date.now()
    const worlds = hands
      .map((h) =>
        observeWorld(
          h,
          chainId ? oreTrace(chainId, h.id) : [],
          now,
          time,
          !!(linked && h.body && readVow(h.body) !== null),
        ),
      )
      .sort(byHunger)
    return { worlds, totals: measureWindows(worlds, now) }
  }, [bodies, bodyStatus, chainId, time, linked, being.now, m.identities])
  const { worlds, totals } = data
  const saved = worlds.find((w) => w.id === memory.id)
  const world = chosen ? worlds.find((w) => w.id === chosen) : (saved ?? worlds[0])
  const { latest } = totals
  return (
    <section className="mt-room" aria-label="Metabolism">
      <div className="mt-head" data-route={linked && planning} data-fire={fire}>
        <div className="mt-head-state">
          <div className="be-brow">
            {linked ? 'My hands' : 'Public chorus'} · {totals.live}/{totals.total} heard
          </div>
          <p>
            {number(totals.stored)} ore in store · {number(totals.alpha)} g Alpha
          </p>
        </div>
        <div className="mt-head-state">
          <div className="be-brow">This window · {latest.observed} observed</div>
          <p>
            {pieces(latest.mining, 'mining step')} · {pieces(latest.refining, 'refining step')} ·{' '}
            {pieces(latest.paired, 'matching gram')}
          </p>
        </div>
        {linked && planning ? (
          <button className="be-link" onClick={() => guide(false)}>
            <ArrowLeft size={16} /> Back to furnace
          </button>
        ) : (
          <div className="mt-pick">
            <label className="mt-choice">
              <select aria-label="Feel a world" value={world?.id ?? ''} onChange={(e) => follow(e.target.value)}>
                {!world && <option value="">Choose a world</option>}
                {worlds.map((w) => (
                  <option value={w.id} key={w.id}>
                    {w.name} · {w.reading ? w.reading.ore + ' stored · ' + w.reading.step + '/6' : 'out of reach'}
                    {linked && m.duties.plans[w.id]?.enabled ? ' · on duty' : ''}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} />
            </label>
            {fire ? (
              <button className="be-link" onClick={() => imagine(false)}>
                <ArrowLeft size={15} /> Back to furnace
              </button>
            ) : (
              linked &&
              worlds.length > 0 && (
                <button
                  className="be-link"
                  onClick={() => {
                    if (world) choose(world.id)
                    guide(true)
                  }}
                >
                  <Waypoints size={17} /> Find a gram
                </button>
              )
            )}
          </div>
        )}
      </div>
      {fire && world ? (
        <FirstFire key={world.id} being={being} w={world} quiet={quiet} />
      ) : linked && planning ? (
        <GramGuide being={being} worlds={worlds} quiet={quiet} memory={memory} follow={follow} />
      ) : (
        <>
          {memory.id && world?.id !== memory.id && (
            <GramElsewhere being={being} memory={memory} other={saved} choose={follow} />
          )}
          {world ? (
            <WorldView
              key={world.id}
              world={world}
              being={being}
              quiet={quiet}
              memory={memory}
              proposal={proposal}
              imagine={() => {
                choose(world.id)
                imagine(true)
              }}
              release={() => prepare(undefined)}
              pin={() => choose(world.id)}
            />
          ) : (
            <p className="mt-wait">Waiting for a hand to reach me.</p>
          )}
          <Recent totals={totals} world={world} being={being} />
        </>
      )}
    </section>
  )
}
