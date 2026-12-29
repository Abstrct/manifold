import { useState, useEffect, useId, useRef, memo } from 'react'
import { AudioLines, Download, Orbit, Plus, RotateCcw, Square, Upload, X } from 'lucide-react'
import { useMind } from './model'
import { locations } from './perception'
import { sound } from './hearing'
import {
  coverage,
  empty,
  join,
  leave,
  ownSight,
  parse,
  perimeter,
  rehearsal,
  span,
  track,
  visible,
  type Flight,
  type Loom,
  type Point,
  type Sketch,
  type Recall,
} from './weave'
import './weave.css'

const letters = ['A', 'B', 'C']
const colors = ['#81dcff', '#ffba79', '#d1a3ff']
const anchors = [
  [163, 213],
  [460, 142],
  [757, 213],
]
const lights = [0, 3, 1]
function position(seat: number, index: number) {
  const [x, y] = anchors[seat]
  const a = (((index * 3) % 10) * Math.PI) / 5 - 0.32
  const r = [119, 120, 110, 123, 114][index % 5]
  return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * 0.96 }
}
const size = [0, 1, 2]
const Stars = memo(function Stars() {
  return (
    <g>
      {Array.from({ length: 310 }, (_, i) => (
        <circle
          key={i}
          fill="#d5faff"
          opacity={0.09 + (i % 7) * 0.05}
          cx={(i * 187.37) % 920}
          cy={(i * i * 73.01) % 356}
          r={i % 7 ? 0.7 : 1.4}
        />
      ))}
    </g>
  )
})
type Grid = ReturnType<typeof coverage>
function Constellation({
  grid,
  pulse,
  choose,
  selected,
}: {
  grid: Grid
  pulse: number
  choose: (s: string) => void
  selected: string
}) {
  const base = useId()
  const points: Point[] = Array.from(grid.map, ([id, seats]) => {
    const home = grid.strands.find((s) => s.seat === seats[0])!
    return { id, seats, ...position(home.seat, home.planets.indexOf(id)) }
  })
  const border = grid.extra ? perimeter(points) : []
  return (
    <div className="wv4-map">
      <svg viewBox="0 0 920 356" aria-hidden>
        <defs>
          {[...colors, '#afffe5'].map((c, i) => (
            <radialGradient key={i} id={base + i}>
              <stop offset="0" stopColor={c} stopOpacity=".92" />
              <stop offset=".23" stopColor={c} stopOpacity=".29" />
              <stop offset="1" stopColor={c} stopOpacity="0" />
            </radialGradient>
          ))}
        </defs>
        <Stars />
        {border.length > 0 && (
          <polygon
            points={border.map((p) => p.x + ',' + p.y).join(' ')}
            fill="#7fffd413"
            stroke="#99ffdf"
            opacity=".77"
            strokeWidth="1.5"
            strokeDasharray="11 6"
            className="wv4-outline"
          />
        )}
        {grid.strands.map(({ seat }) => {
          const [x, y] = anchors[seat]
          return (
            <g key={seat}>
              <ellipse cx={x} cy={y} rx="184" ry="140" fill={'url(#' + base + seat + ')'} opacity=".45" />
              {size.map((i) => (
                <ellipse
                  key={i}
                  cx={x}
                  cy={y}
                  rx={110 + 20 * i}
                  ry={78 + 12 * i}
                  transform={'rotate(' + (seat * 14 - 14 + i * 5) + ' ' + x + ' ' + y + ')'}
                  stroke={colors[seat]}
                  fill="none"
                  opacity=".48"
                  strokeWidth=".8"
                  strokeDasharray={i === 1 ? '1 6' : undefined}
                />
              ))}
              {points
                .filter((p) => p.seats.includes(seat))
                .map((p) => (
                  <g key={p.id}>
                    {size.map((i) => (
                      <path
                        key={i}
                        d={
                          'M' +
                          x +
                          ' ' +
                          y +
                          ' Q' +
                          (p.x + x) / 2 +
                          ' ' +
                          ((p.y + y) / 2 + (i - 1) * Math.min(114, Math.abs(p.x - x) * 0.4 + 8)) +
                          ' ' +
                          p.x +
                          ' ' +
                          p.y
                        }
                        fill="none"
                        stroke={colors[seat]}
                        strokeWidth={i === 1 && p.seats.length > 1 ? 2 : 1}
                        opacity={pulse === seat ? 0.94 : i === 1 ? 0.68 : 0.31}
                      />
                    ))}
                  </g>
                ))}
            </g>
          )
        })}
        {grid.strands.map(({ seat }) => {
          const [x, y] = anchors[seat]
          return (
            <g key={seat}>
              <circle cx={x} cy={y} r={pulse === seat ? 70 : 48} fill={'url(#' + base + seat + ')'} />
              <circle cx={x} cy={y} r="23" stroke={colors[seat]} fill="#0a1721" />
              <text x={x} y={y + 8} fill={colors[seat]} textAnchor="middle" fontSize="22" fontFamily="Space">
                {letters[seat]}
              </text>
            </g>
          )
        })}
        {points.map((p) => {
          const seam = p.seats.length > 1
          const active = p.seats.includes(pulse) || (pulse === 3 && seam)
          return (
            <g key={p.id}>
              <circle
                cx={p.x}
                cy={p.y}
                r={active ? 56 : seam ? 40 : 27}
                fill={'url(#' + base + (seam ? 3 : p.seats[0]) + ')'}
              />
              {p.seats.map((s, k) => (
                <circle key={s} cx={p.x} cy={p.y} r={10 + k * 5} strokeWidth="2" stroke={colors[s]} fill="none" />
              ))}
              <circle cx={p.x} cy={p.y} r={active ? 7 : 4} fill="#fff" />
              {p.id === selected && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r="27"
                  fill="none"
                  stroke="#fff"
                  strokeDasharray="2 4"
                  strokeWidth="2"
                />
              )}
            </g>
          )
        })}
      </svg>
      {points.map((p) => (
        <button
          key={p.id}
          onClick={() => choose(p.id)}
          style={{ top: p.y / 3.56 + '%', left: p.x / 9.2 + '%' }}
          aria-label={'Planet ' + p.id + ' · ' + p.seats.map((s) => letters[s]).join(' and ')}
          aria-pressed={selected === p.id}
        />
      ))}
      {!points.length && <span>Waiting for a volunteered field.</span>}
    </div>
  )
}

function save(item: Sketch | Recall) {
  if ('expires' in item && item.expires <= Date.now()) return
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(item)], { type: 'application/json' }))
  a.download = 'withdraw' in item ? 'manifold-withdrawal.json' : 'manifold-field.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1500)
}

function Exchange({
  grid,
  now,
  insert,
  cancelled,
}: {
  grid: Grid
  now: number
  insert: (p: Sketch | Recall, own: boolean) => void
  cancelled: string
}) {
  const m = useMind()
  const own = grid.strands.find((s) => s.mine)
  const [selected, select] = useState<string[]>([])
  const [draft, preview] = useState<Sketch>()
  const [incoming, offer] = useState<Sketch | Recall>()
  const [error, note] = useState('')
  const [region, pick] = useState<number>()
  const importId = useRef(0)
  const file = useRef<HTMLInputElement>(null)
  const homes = locations(m).flatMap((l) => {
    const confirmed =
      m.own && !m.preview && m.identities.some((i) => i.playerId === l.id) && l.player?.id === l.id
    const p = ownSight(l.player, confirmed, l.live, now, m.state.time, m.state.height)
    return p ? [{ ...p, name: l.name }] : []
  })
  const sectors = Array.from(new Set(homes.map((h) => h.sector)))
  const agreed = grid.strands[0]?.sector
  const sector = agreed ?? region ?? sectors[0]
  const options = homes.filter((p) => p.sector === sector)
  const verified = selected.length > 0 && selected.every((id) => options.some((p) => p.id === id))
  const valid = draft && draft.sector === sector && draft.expires > now && verified
  function toggle(id: string) {
    preview(undefined)
    select(selected.includes(id) ? selected.filter((n) => n !== id) : [...selected, id])
  }
  function submit(output: boolean) {
    if (!draft || !valid || draft.expires <= Date.now()) return
    const checkTime = Date.now()
    const verifiedNow = locations(m).flatMap((l) => {
      const confirmed =
        m.own && !m.preview && m.identities.some((i) => i.playerId === l.id) && l.player?.id === l.id
      const p = ownSight(l.player, confirmed, l.live, checkTime, m.state.time, m.state.height)
      return p && p.sector === draft.sector ? [p.id] : []
    })
    if (!draft.planets.every((id) => verifiedNow.includes(id))) {
      preview(undefined)
      note('Refresh your sight before sharing.')
      return
    }
    insert(draft, true)
    if (output) save(draft)
    preview(undefined)
    select([])
  }
  async function load(item: File) {
    const seq = ++importId.current
    note('')
    offer(undefined)
    const text = item.size <= 768 ? await item.text().catch(() => '') : ''
    if (seq !== importId.current) return
    const packet = parse(text, Date.now())
    if (packet) offer(packet)
    else note('Unreadable, expired or carrying more than a field. I learned nothing.')
  }
  return (
    <div className="wv4-files">
      <div>
        <h3>Invite a field</h3>
        <p>
          Ask each participant for a file from the same sector. Verify its source together. One file cannot prove
          who made it.
        </p>
        <input
          hidden
          type="file"
          accept=".json,application/json"
          aria-label="Coverage file"
          ref={file}
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void load(f)
          }}
        />
        <button onClick={() => file.current?.click()}>
          <Upload size={15} />
          Open snapshot or withdrawal
        </button>
        {error && <p role="status">{error}</p>}
        {incoming && (
          <>
            <code>{JSON.stringify(incoming)}</code>
            <div className="wv4-row">
              <button
                disabled={'expires' in incoming && incoming.expires <= now}
                onClick={() => {
                  insert(incoming, false)
                  offer(undefined)
                }}
              >
                {'withdraw' in incoming ? 'Apply withdrawal' : 'Accept field'}
              </button>
              <button onClick={() => offer(undefined)}>Discard</button>
            </div>
          </>
        )}
        {cancelled && (
          <button onClick={() => save({ withdraw: cancelled })}>
            <Download size={15} />
            Save my withdrawal
          </button>
        )}
      </div>
      <div>
        <h3>Offer my sight</h3>
        <p>
          Only a random reference, sector, selected planet numbers and five-minute expiry leave in a file. Planet
          numbers can identify you publicly.
        </p>
        {own ? (
          <button
            onClick={() =>
              save({ field: own.field, sector: own.sector, planets: own.planets, expires: own.expires })
            }
          >
            <Download size={15} />
            Save my snapshot
          </button>
        ) : !homes.length ? (
          <p>I need fresh linked home worlds to contribute a field.</p>
        ) : grid.strands.length >= 3 ? (
          <p>All three places are occupied.</p>
        ) : (
          <>
            {agreed == null && (
              <select
                aria-label="Sector objective"
                value={sector}
                onChange={(e) => {
                  pick(+e.target.value)
                  select([])
                  preview(undefined)
                }}
              >
                {sectors.map((n) => (
                  <option value={n} key={n}>
                    Sector {n}
                  </option>
                ))}
              </select>
            )}
            <div className="wv4-row">
              {options.map((o) => (
                <button
                  key={o.id}
                  aria-pressed={selected.includes(o.id)}
                  disabled={!selected.includes(o.id) && selected.length >= 10}
                  onClick={() => toggle(o.id)}
                >
                  {o.name}
                </button>
              ))}
              {!options.length && <p>No fresh linked home in this sector.</p>}
            </div>
            {valid ? (
              <>
                <code>{JSON.stringify(draft)}</code>
                <div className="wv4-row">
                  <button onClick={() => submit(false)}>Join locally</button>
                  <button onClick={() => submit(true)}>
                    <Download size={15} />
                    Join and save
                  </button>
                  <button onClick={() => preview(undefined)}>Cancel</button>
                </div>
              </>
            ) : (
              <div className="wv4-row">
                <button
                  disabled={!verified}
                  onClick={() =>
                    preview({ field: crypto.randomUUID(), planets: selected, sector, expires: Date.now() + span })
                  }
                >
                  <Plus size={15} />
                  Preview contribution
                </button>
                {selected.length > 0 && (
                  <button
                    onClick={() => {
                      select([])
                      preview(undefined)
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export function Weave() {
  const m = useMind(),
    h = m.hearing
  const [demo, mode] = useState(true)
  const [loom, set] = useState<Loom>(() => rehearsal(Date.now()))
  const [selected, select] = useState('')
  const [notice, say] = useState('')
  const [returned, report] = useState(false)
  const [cancelled, recall] = useState('')
  const denied = useRef<string[]>([])
  const [revision, discard] = useState(0)
  const [flights, watch] = useState<Flight[]>([])
  const [pulse, beat] = useState(-1)
  const now = Date.now()
  const grid = coverage(loom, now)
  const own = grid.strands.find((s) => s.mine)
  const heard = grid.map.get(selected)
  const signature = grid.strands.map((s) => s.field).join()
  const tracked = track(flights, m.campaign.records, own?.planets ?? [])
  const history = JSON.stringify(tracked)
  useEffect(() => {
    watch(tracked)
  }, [history])
  useEffect(() => {
    const next = Math.min(...loom.strands.map((s) => s.expires))
    if (!Number.isFinite(next)) return
    const expire = () => set((previous) => visible(previous, Date.now()))
    const t = setTimeout(expire, Math.max(0, next - Date.now() + 3))
    document.addEventListener('visibilitychange', expire)
    return () => {
      clearTimeout(t)
      document.removeEventListener('visibilitychange', expire)
    }
  }, [loom])
  useEffect(() => {
    beat(-1)
    select('')
  }, [signature])
  useEffect(() => {
    if (pulse < 0 || !grid.strands.length || (pulse !== 3 && !grid.strands.some((s) => s.seat === pulse))) return
    if (!document.hidden && h.active && !sound.isolated && !h.scanning && (h.caption?.priority ?? 0) < 70) {
      if (pulse === 3) sound.play(grid.overlap ? 'paired' : 'steady', 3, true, 0.68)
      else sound.play('bearing', lights[pulse], true, 0.61)
    }
    const order = grid.strands.map((s) => s.seat).concat(3)
    const step = order[order.indexOf(pulse) + 1] ?? -1
    const timer = setTimeout(() => beat(step), 850)
    return () => clearTimeout(timer)
  }, [pulse, signature, h.active])
  const opposite = (practice: boolean) => {
    if (!demo && own) recall(own.field)
    if (!demo) denied.current = loom.strands.reduce((a, s) => leave(a, s.field), loom).revoked
    set(practice ? rehearsal(Date.now()) : { ...empty(), revoked: denied.current })
    select('')
    beat(-1)
    say('')
    report(false)
    mode(practice)
  }
  function insert(item: Sketch | Recall, mine = false) {
    const next = join(loom, item, Date.now(), mine)
    if ('withdraw' in item) {
      if (own?.field === item.withdraw) recall(item.withdraw)
      say('Field closed here. Exchange a withdrawal file with every person who holds a copy.')
    } else
      say(
        next.strands.some((s) => s.field === item.field) && !grid.strands.some((s) => s.field === item.field)
          ? 'One more field in reach.'
          : 'I need a fresh, distinct field from this sector and an open seat.',
      )
    set(next)
  }
  const running = pulse >= 0
  return (
    <section className="wv4-room" aria-label="A temporary third mind">
      <div className="wv4-top">
        <div>
          <small>
            <Orbit size={16} />
            Sector {grid.strands[0]?.sector ?? '—'} · {demo ? 'Rehearsal' : 'Exchanged fields'}
          </small>
          <h2>A temporary third mind</h2>
        </div>
        <div className="wv4-row">
          <button onClick={() => opposite(true)} aria-pressed={demo}>
            <RotateCcw size={14} />
            Rehearsal
          </button>
          <button onClick={() => opposite(false)} disabled={!demo} aria-pressed={!demo}>
            Exchange files
          </button>
        </div>
      </div>
      <Constellation grid={grid} pulse={pulse} choose={select} selected={selected} />
      <div className="wv4-caption" role="status">
        {heard
          ? 'Planet ' + selected + ' · ' + heard.map((n) => letters[n]).join(' + ')
          : pulse === 3
            ? grid.overlap + ' shared bearings'
            : pulse >= 0
              ? 'Field ' + letters[pulse]
              : grid.extra
                ? 'Together I see ' + grid.extra + ' more than any one of us.'
                : 'Still within one field of view.'}
      </div>
      <div className="wv4-score">
        <div>
          <b>{grid.distinct}</b> distinct planets
        </div>
        <div>
          <b>{grid.overlap}</b> shared planets
        </div>
        <button
          disabled={!grid.strands.length}
          onClick={() => {
            select('')
            if (!h.active) h.enable()
            beat(running ? -1 : grid.strands[0].seat)
          }}
        >
          {running ? <Square size={14} /> : <AudioLines size={16} />}
          {running ? 'Stop' : 'Hear the seam'}
        </button>
      </div>
      <div className="wv4-seats">
        {grid.strands.map((s) => (
          <div key={s.field}>
            <small style={{ color: colors[s.seat] }}>
              Field {letters[s.seat]} · {s.mine ? 'My sight' : demo ? 'Rehearsed' : s.field.slice(0, 8)}
            </small>
            <p>
              {s.planets.length} seen · {s.planets.filter((id) => grid.map.get(id)?.length === 1).length} unique
            </p>
            {!demo && <p>Until {new Date(s.expires).toLocaleTimeString()}</p>}
            <button
              onClick={() => {
                if (demo) set(leave(loom, s.field))
                else insert({ withdraw: s.field })
              }}
            >
              <X size={14} />
              {s.mine ? 'Withdraw mine' : (demo ? 'Withdraw ' : 'Remove ') + letters[s.seat]}
            </button>
          </div>
        ))}
      </div>
      {demo ? (
        <div className="wv4-flight">
          <p>
            Field B ·{' '}
            {returned
              ? 'Return observed.'
              : 'One order already in flight. Withdrawing B leaves its return unresolved.'}
          </p>
          {!returned && <button onClick={() => report(true)}>Observe return</button>}
        </div>
      ) : (
        <>
          <div className="wv4-flight">
            <p>{notice || 'Give up to three people a single view of one sector. Each planet counts once.'}</p>
            <button
              onClick={() => {
                if (own) recall(own.field)
                set(loom.strands.reduce((a, s) => leave(a, s.field), loom))
                discard((n) => n + 1)
                say('Local coverage cleared. Send your withdrawal to other participants or wait for expiry.')
              }}
            >
              Clear fields
            </button>
          </div>
          <Exchange
            key={signature + '/' + revision}
            grid={grid}
            now={now}
            insert={insert}
            cancelled={cancelled}
          />
          <p>
            Leaving here removes local sight. Each recipient must apply your withdrawal or wait for expiry. Files
            outside Manifold remain with their recipients.
          </p>
        </>
      )}
      {tracked.map((f, i) => (
        <p key={f.id}>
          Private flight {i + 1} · {f.status}
        </p>
      ))}
      <p className="wv4-note">
        Positions show who can see each world. This is a coverage exercise. It awards no points. Orders stay with
        each pilot.
      </p>
    </section>
  )
}
