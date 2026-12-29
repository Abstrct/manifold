import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { ArrowUpRight, Orbit, ArrowRight, Aperture, RotateCcw, Trash2 } from 'lucide-react'
import { useMind, num, place, type Mind, type Overlay } from './model'
import type { Planet, Player } from './network'
import { slotFor } from './perception'
import { departure, reviewHome, leaveHome, type Crossing } from './migration'
import { forgetPlace, landscape, placeKey, type Passage } from './migration-places'
import { Scan, Horizon } from './migration-sky'
import './migration.css'

const holdMs = 1600
const day = (at: number) => new Date(at).toISOString().slice(0, 10)
const format = (n: number) => num(n, 3) + ' W'
const names = [
  'extractor',
  'refinery',
  'orbital shield',
  'jammer',
  'ore bunker',
  'defense cannon',
  'field generator',
  'power plant',
  'world engine',
]
function machines(v: Passage) {
  const count = new Map<string, number>()
  for (const u of v.from.machines) {
    const label = names[u.type - 14] ?? 'machine'
    count.set(label, (count.get(label) ?? 0) + 1)
  }
  return Array.from(
    count,
    ([name, n]) => n + ' ' + (n === 1 ? name : name === 'refinery' ? 'refineries' : name + 's'),
  ).join(' · ')
}
function readAgain(m: Mind, id: string, panel?: Overlay) {
  if (panel === 'energy' || panel === 'body') m.direct(id, panel)
  else if (panel) m.open(panel)
  else m.refresh(id)
}

export function Departure({ world, retry }: { world: Planet; retry: () => void }) {
  const m = useMind()
  const p = m.state.player
  const review = reviewHome(m, p.id, world)
  const from = landscape(p)
  const passage = from && { owner: p.id, guild: p.guildId, slot: slotFor(m, p.id), from }
  const [status, signal] = useState<Crossing>()
  const [holding, grip] = useState(false)
  const [notice, say] = useState('')
  const latest = useRef<Mind | null>(null)
  const epoch = useRef(0)
  const pointer = useRef<number | undefined>(undefined)
  const timer = useRef(0)
  const occupied = useRef(false)
  const caution = useId()
  const active = status && status.step !== 'held'
  const scope = review.scope

  function release() {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = 0
      say('I let go. I am still here.')
    }
    pointer.current = undefined
    grip(false)
  }
  function cancel() {
    epoch.current++
    release()
  }
  useLayoutEffect(() => {
    latest.current = m
  })
  useLayoutEffect(() => {
    const interrupt = () => {
      cancel()
    }
    const leave = () => {
      if (document.hidden) interrupt()
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') interrupt()
    }
    const blur = () => release()
    window.addEventListener('keydown', escape)
    window.addEventListener('blur', blur)
    window.addEventListener('pagehide', interrupt)
    window.addEventListener('hashchange', interrupt)
    document.addEventListener('visibilitychange', leave)
    document.addEventListener('freeze', interrupt)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('blur', blur)
      window.removeEventListener('pagehide', interrupt)
      window.removeEventListener('hashchange', interrupt)
      document.removeEventListener('visibilitychange', leave)
      document.removeEventListener('freeze', interrupt)
      latest.current = null
      epoch.current++
      clearTimeout(timer.current)
    }
  }, [])
  useEffect(() => {
    if (holding && !scope) release()
  }, [holding, !!scope])
  function send() {
    if (!scope || !latest.current || document.hidden || active || occupied.current) return
    occupied.current = true
    grip(false)
    const attempt = ++epoch.current
    const answer = (state: Crossing) => {
      if (!latest.current) return
      if (state.step === 'held') occupied.current = false
      signal(state)
    }
    void leaveHome(() => (epoch.current === attempt ? latest.current : null), world, scope, answer).catch(() =>
      answer({ step: 'uncertain', line: 'I lost contact. I will check my home before trying again.' }),
    )
  }
  function start(id?: number) {
    if (!scope || document.hidden || active || occupied.current || timer.current) return
    pointer.current = id
    signal(undefined)
    grip(true)
    say('I gather my fleet. Release to stay.')
    const start = performance.now()
    timer.current = window.setTimeout(() => {
      if (performance.now() - start > holdMs + 500) {
        release()
        return
      }
      timer.current = 0
      send()
    }, holdMs)
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    if (pointer.current !== e.pointerId) return
    const rect = e.currentTarget.getBoundingClientRect()
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
      release()
  }
  function refresh() {
    m.refresh(p.id)
    retry()
  }
  const lost = world.structs.length
  const link = review.link
  const generator = world.structs.some((u) => [20, 21, 22].includes(u.type))
  const job = m.tasks[p.id]
  const canStop =
    status?.step === 'leaving' &&
    job?.name === departure(world.id) &&
    job.owner.planetId === world.id &&
    !!job.cancel
  return (
    <section className="mg-last" aria-label="Last survey">
      <div className="eyebrow">
        <Aperture size={15} />
        Sector {world.sector} · {p.name}
      </div>
      <h2>The last survey</h2>
      {passage && <Scan passage={passage} />}
      <div className="mg-caution" id={caution}>
        <strong>I cannot return to {world.name}.</strong>
        <p>
          {lost === 1
            ? 'Leaving permanently dismantles my planetary Struct.'
            : lost
              ? 'Leaving permanently dismantles all ' + lost + ' planetary Structs.'
              : 'There are no machines to leave behind.'}{' '}
          My fleet and stored ore travel with me.
        </p>
        {passage && lost > 0 && <div className="mg-list">{machines(passage)}</div>}
        {generator && <p>Every generator here and its supply will be lost.</p>}
        {p.ore > 0 && <p>I carry {p.ore} ore. Refining it will take a new rig.</p>}
        {p.ore > 0 && !active && !review.hold && world.structs.some((u) => u.type === 15) && (
          <button className="text-link" onClick={() => readAgain(m, p.id, 'energy')}>
            Plan to refine here <ArrowUpRight size={14} />
          </button>
        )}
      </div>
      {active ? (
        <div className="mg-message">
          <p role="status">{status.line}</p>
          <button className="text-link" onClick={() => m.refresh(p.id)}>
            Listen for my fleet <RotateCcw size={14} />
          </button>
          {status.step === 'uncertain' && (
            <button className="text-link" onClick={() => m.open('chronicle')}>
              Review the outcome <ArrowUpRight size={14} />
            </button>
          )}
          {canStop && (
            <button
              className="text-link"
              onClick={() => {
                cancel()
                job.cancel?.()
              }}
            >
              Stop unsent work
            </button>
          )}
        </div>
      ) : review.hold ? (
        <div className="mg-message">
          <p role="status">{review.hold}</p>
          {link && (
            <button
              className="text-link"
              onClick={() => (link.panel ? readAgain(m, p.id, link.panel) : refresh())}
            >
              {link.text}
              <ArrowUpRight size={15} />
            </button>
          )}
        </div>
      ) : (
        <>
          <button
            className={'mg-leave' + (holding ? ' mg-pressed' : '')}
            aria-describedby={caution}
            aria-label={'Leave ' + world.name + ' permanently and explore a new world'}
            onPointerDown={(e) => {
              if (!e.isTrusted || !e.isPrimary || e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              start(e.pointerId)
            }}
            onPointerMove={move}
            onPointerUp={release}
            onPointerCancel={release}
            onLostPointerCapture={release}
            onBlur={release}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault()
                if (!e.repeat && e.isTrusted) start()
              }
            }}
            onKeyUp={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault()
                release()
              }
            }}
            onClick={(e) => {
              if (e.isTrusted && e.detail === 0 && !timer.current) send()
            }}
          >
            <span>Hold to leave {world.name}</span>
            <ArrowRight size={16} />
          </button>
          <div role="status" className="mg-hint">
            {status?.line || notice || 'Hold here or hold Space for 1.6 seconds. Release early to stay.'}
          </div>
        </>
      )}
      <div className="mg-hint">I will keep this sky on this device in Memory → Worlds.</div>
    </section>
  )
}

function nextStep(p: Player): [string, Overlay] {
  if (!p.structs.some((u) => u.type === 1 && u.built && u.online)) return ['Check my guard', 'body']
  const extractor = p.structs.find((u) => u.type === 14),
    refinery = p.structs.find((u) => u.type === 15)
  const frame = [extractor, refinery].find((u) => u && !u.built)
  if (frame) return ['Follow assembly', { unit: frame }]
  if (p.ore > 0 && !refinery) return ['Plan my refinery', { build: 15 }]
  if (!extractor && p.planetOre > 0) return ['Plan my extractor', { build: 14 }]
  return ['Choose my next duty', 'energy']
}

export function RememberSky({
  entry,
  arrival = false,
  latest = false,
  choose,
}: {
  entry: Passage
  arrival?: boolean
  latest?: boolean
  choose?: (v: Passage) => void
}) {
  const m = useMind()
  const { from, to } = entry
  const body = m.state.bodies[entry.owner]
  const me = m.identities.find((i) => i.playerId === entry.owner && i.guildId === entry.guild)
  const current =
    !m.preview &&
    me &&
    m.state.bodyStatus[entry.owner] === 'live' &&
    body?.guildId === entry.guild &&
    body?.planetId === (to?.id ?? from.id)
      ? body
      : undefined
  const next =
    current && (to ? nextStep(current) : (['Look at my home', { planet: from.id }] as [string, Overlay]))
  const history = m.chronicle.places.filter((v) => v.owner === entry.owner && v.guild === entry.guild)
  const prior = history.find((v) => v.to?.id === from.id)
  const later = to && history.find((v) => v.from.id === to.id)
  const [error, fail] = useState('')
  const scenes = m.chronicle.records.filter(
    (e) =>
      e.playerId === entry.owner && e.planetId === from.id && e.height <= from.height && e.via !== 'personal',
  )
  return (
    <div className="mg-memory">
      <div className="eyebrow">
        <Orbit size={15} />
        Hand {entry.slot + 1} · {body?.name ?? entry.owner}
      </div>
      <h2>{to ? (arrival ? 'I feel the ground again.' : 'Two skies, one hand') : 'A sky I kept'}</h2>
      <Scan
        key={placeKey(entry) + (to?.id ?? '') + latest}
        passage={entry}
        arrived={(arrival || latest) && !!to}
      />
      <div className="mg-ledger">
        <div>
          <span>Observed</span>
          <b>{from.name}</b>
          {to && <b>{to.name}</b>}
        </div>
        {[
          ['Sector', from.sector, to?.sector],
          ['Buried ore', from.buried, to?.buried],
          ['Stored ore', from.stored, to?.stored],
          ['On the ground', from.machines.length, to?.machines.length],
          ['In orbit', from.ships, to?.ships],
          ['Free power', format(from.spare), to && format(to.spare)],
          ['Cycle', num(from.height), to && num(to.height)],
        ].map(([title, a, b]) => (
          <div key={title}>
            <span>{title}</span>
            <span>{a}</span>
            {to && <span>{b}</span>}
          </div>
        ))}
      </div>
      {next && (
        <button className="mg-next" onClick={() => m.direct(entry.owner, next[1])}>
          {next[0]}
          <ArrowRight size={16} />
        </button>
      )}
      {!to && !current && (
        <button className="text-link" onClick={() => m.refresh(entry.owner)}>
          Listen for the next sky <RotateCcw size={14} />
        </button>
      )}
      <details className="mg-history">
        <summary>History of this hand · {day(from.at)}</summary>
        <p>
          {from.name} · {from.id} · {num(from.alpha, 6)} g Alpha · {from.shield} shield
        </p>
        {!!from.machines.length && <p>{machines(entry)}</p>}
        {to && (
          <p>
            {to.name} · {to.id} · {num(to.alpha, 6)} g Alpha · {to.shield} shield
          </p>
        )}
        <p>
          {scenes.length === 1
            ? 'One observation of ' + from.name + ' remains in my local timeline.'
            : scenes.length + ' observations of ' + from.name + ' remain in my local timeline.'}
        </p>
        <p>
          The contours follow sector and world identity. Each tower marks a machine. The clicks follow occupied
          positions. The wash grows with buried ore.
        </p>
        <button className="text-link" onClick={() => m.open('chronicle')}>
          Open Chronicle <ArrowUpRight size={14} />
        </button>
        {choose && (
          <button
            className="text-link"
            onClick={() => {
              if (!forgetPlace(entry)) fail('I could not forget this view.')
            }}
          >
            <Trash2 size={14} /> Forget this view
          </button>
        )}
        {error && <p role="status">{error}</p>}
      </details>
      {choose && (prior || later) && (
        <div className="mg-chain">
          {prior && <button onClick={() => choose(prior)}>← {prior.from.name}</button>}
          {later?.to && <button onClick={() => choose(later)}>{later.to.name} →</button>}
        </div>
      )}
    </div>
  )
}

export function PlanetReturn({ entry }: { entry: Passage }) {
  const m = useMind()
  const arrived =
    !!entry.to && m.state.bodies[entry.owner]?.planetId === entry.to.id && Date.now() - entry.to.at < 120000
  return <RememberSky entry={entry} arrival={arrived} />
}

export function WorldAtlas({ search }: { search: string }) {
  const m = useMind()
  const [selected, choose] = useState('')
  const [show, recall] = useState({ id: '', turn: 0 })
  const matches = (...values: string[]) => values.join(' ').toLowerCase().includes(search.trim().toLowerCase())
  const list = m.chronicle.places.filter((v) =>
    matches(
      v.owner,
      v.from.id,
      v.from.name,
      v.to?.id ?? '',
      v.to?.name ?? '',
      m.state.bodies[v.owner]?.name ?? '',
    ),
  )
  const item = list.find((v) => placeKey(v) === selected) ?? list[0]
  const homes = m.bodies.filter(
    (p) =>
      p.planetId && p.inventoryVerified && p.planetOre === 0 && matches(p.id, p.name, p.planetId, p.planetName),
  )
  return (
    <section className="mg-atlas">
      <div className="mg-index">
        {list.length > 1 && (
          <label>
            Remembered skies
            <select
              aria-label="Choose a crossing"
              className="field"
              value={item ? placeKey(item) : ''}
              onChange={(e) => choose(e.target.value)}
            >
              {list.map((v) => (
                <option key={placeKey(v)} value={placeKey(v)}>
                  {v.from.name} {v.to ? '→ ' + v.to.name : '· Last look'}
                </option>
              ))}
            </select>
          </label>
        )}
        {item?.to && (
          <div className="mg-thread" aria-label="Two readings">
            <h3>One thread</h3>
            {[item.from, item.to].map((site, index) => (
              <button
                key={site.id}
                className={index ? 'mg-new' : ''}
                onClick={() => recall({ id: site.id, turn: show.turn + 1 })}
                aria-label={(index ? 'First sight of ' : 'Last look at ') + site.name}
              >
                <span>{site.name}</span>
                <Horizon site={site} fresh={!!index} />
                <small>
                  {day(site.at)} · {index ? 'First sight' : 'Last look'}
                </small>
              </button>
            ))}
            <p>
              {item.to.buried > item.from.buried
                ? num(item.to.buried - item.from.buried) + ' new ore below. '
                : ''}
              {item.to.stored === item.from.stored && item.from.stored > 0
                ? 'I felt ' + item.to.stored + ' ore in my hold under both skies.'
                : ''}
            </p>
          </div>
        )}
        {homes.length > 0 && (
          <div>
            <h3>The last wells</h3>
            <p>There is no ore left beneath these homes. I can visit without leaving.</p>
            {homes.map((p) => (
              <button key={p.id} className="mg-home" onClick={() => m.direct(p.id, { planet: p.planetId })}>
                <span>
                  {place(p)}
                  <small>
                    {p.name} · {p.ore} stored
                  </small>
                </span>
                <ArrowUpRight size={15} />
              </button>
            ))}
          </div>
        )}
      </div>
      {item ? (
        <RememberSky
          key={placeKey(item) + ':' + show.turn}
          entry={item}
          latest={show.id === item.to?.id}
          choose={(v) => choose(placeKey(v))}
        />
      ) : (
        <div className="mg-none">
          <Orbit size={32} />
          <h2>{search ? 'No skies found' : 'Every sky I leave'}</h2>
          <p>
            {search
              ? 'Try a hand or a world name.'
              : 'When I leave a depleted home, I keep one last survey and the first sight of the next world here.'}
          </p>
        </div>
      )}
    </section>
  )
}
