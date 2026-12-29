import { useEffect, useState } from 'react'
import {
  AudioLines,
  Bookmark,
  Boxes,
  Check,
  HandHeart,
  Orbit,
  Radio,
  Shield,
  TriangleAlert,
  VolumeX,
  Zap,
} from 'lucide-react'
import { useMind, place, read, write, num, bodyColor } from './model'
import { readRoster, type Member, type Player } from './network'
import { audition, marker } from './hearing'
import { point } from './sonify'
import {
  active,
  assess,
  causes,
  coverage,
  encodeReport,
  incidents,
  pledge,
  readReport,
  releasePledge,
  roles,
  ships,
  units,
  usePledges,
  type Report,
  type Pledge,
  type Win,
} from './collective'
import { available, contactGrid, depot, encounters, finances, openSlot, quote } from './collective-services'
import './collective.css'

const choices = [
  ['Voices', Radio],
  ['Pledges', HandHeart],
  ['Fleet Depot', Boxes],
  ['Sector Blitz', Orbit],
] as const
type Tab = (typeof choices)[number][0]
type Action = (target: string, role?: Pledge['role'], practice?: boolean) => void
type Plan = { target: string; role: Pledge['role']; practice: boolean }
const signed = (value: number) => (value > 0 ? '+' : '') + num(value, 2)
const stamp = (v: number) => new Date(v).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
const amount = (v: unknown) => units(v)?.toLocaleString('en-US') ?? '—'
const total = (ps: Pledge[]) => ps.reduce((w, p) => w + p.watts, 0)
const drill = ['Aster', 'Linn', 'Sable']

export function Collective() {
  const { bodies, state } = useMind()
  const [source, pick] = useState('')
  const all = bodies.length ? bodies : [state.player]
  const p = all.find((b) => b.id === source) ?? all[0]
  return (
    <div className="collective">
      <Circle key={p.id + '/' + p.guildId} p={p} all={all} pick={pick} />
    </div>
  )
}

function Circle({ p, all, pick }: { p: Player; all: Player[]; pick: (id: string) => void }) {
  const { state, identities } = useMind()
  const [tab, show] = useState<Tab>('Voices')
  const [plan, setPlan] = useState<Plan>()
  const [now, tick] = useState(Date.now)
  const identity = identities.find((i) => i.playerId === p.id)
  const own = !!identity && !!p.guildId && identity.guildId === p.guildId
  const live = own && state.bodyStatus[p.id] === 'live' && !!p.observedAt && now - p.observedAt < 90000
  const group = state.guilds.find((g) => g.id === p.guildId)?.name || p.guildId || 'Unaligned'
  const [reports, receive] = useState<Report[]>([])
  // Keep an earlier guild commitment visible to its owner until it ends.
  const pledges = usePledges().filter((q) => q.playerId === p.id && (q.rehearsal || identity) && active(q, now))
  const [exercise, simulate] = useState(false)
  const offer: Action = (target, role = roles[0], practice = exercise) => {
    setPlan({ target, role, practice: practice || !own })
    show('Pledges')
  }
  useEffect(() => {
    const timer = window.setInterval(() => tick(Date.now()), 3000)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <>
      <div className="co-heading">
        <div>
          <small>
            {group} · {own ? (live ? 'Linked' : 'Contact uncertain') : 'Observation'}
          </small>
          <h3>Other minds</h3>
        </div>
        <label>
          Through
          <select
            aria-label="Source for guild observations and pledges"
            value={p.id}
            onChange={(e) => pick(e.target.value)}
          >
            {all.map((b) => (
              <option key={b.id} value={b.id}>
                {place(b)} · {b.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="co-tabs" role="group" aria-label="Collective">
        {choices.map(([name, Icon]) => (
          <button
            key={name}
            aria-pressed={name === tab}
            onClick={() => {
              setPlan(undefined)
              show(name)
            }}
          >
            <Icon size={15} />
            {name}
            {name === 'Pledges' && pledges.length > 0 ? ' · ' + pledges.length : ''}
          </button>
        ))}
      </div>
      {tab === 'Voices' && <Voices {...{ p, live, offer, exercise, simulate, reports, receive, now, pledges }} />}
      {tab === 'Pledges' && <Promises {...{ p, live, own, pledges, plan }} back={() => show('Voices')} />}
      {tab === 'Fleet Depot' && (
        <Depot
          p={p}
          access={live}
          spare={p.capacity - p.load - total(pledges.filter((q) => q.rehearsal === !own))}
        />
      )}
      {tab === 'Sector Blitz' && <Blitz offer={offer} pledges={pledges} />}
    </>
  )
}

function Mark({ id }: { id: string }) {
  const slot = mark(id)
  const { x, y } = point(slot)
  return (
    <svg
      className="co-mark"
      aria-hidden="true"
      stroke="currentColor"
      fill="none"
      viewBox="-19 -19 38 38"
      style={{ color: bodyColor(id) }}
    >
      <circle r="16" opacity=".35" />
      <circle r="9" opacity=".5" strokeDasharray="2 3" />
      <path d={'M0 0L' + x / 19 + ' ' + y / 17} />
      <circle r="3" cx={x / 19} cy={y / 17} fill="currentColor" />
    </svg>
  )
}
const mark = (id: string) => Array.from(id).reduce((v, c) => (31 * v + c.charCodeAt(0)) % 112, 0) + 8
type VoicesProps = {
  p: Player
  live: boolean
  offer: Action
  exercise: boolean
  simulate: (v: boolean) => void
  reports: Report[]
  receive: (r: Report[]) => void
  now: number
  pledges: Pledge[]
}
function Voices({ p, live, offer, exercise, simulate, reports, receive, now, pledges }: VoicesProps) {
  const { state, hearing, identities } = useMind()
  const [nonce, rescan] = useState(0)
  const [roster, members] = useState<Member[] | null>()
  const [who, focus] = useState('')
  const [term, find] = useState('')
  const [limit, expand] = useState(12)
  const key = 'voices.' + p.id + '.' + p.guildId
  const list = (name: string) => {
    const v = read<unknown>(key + name, [])
    return Array.isArray(v) ? v.filter((id) => typeof id === 'string') : []
  }
  const [muted, mute] = useState<string[]>(() => list('.muted'))
  const [known, remember] = useState<string[]>(() => list('.known'))
  useEffect(() => {
    let cancelled = false
    members(undefined)
    if (!exercise)
      readRoster(p.guildId)
        .then((list) => {
          if (!cancelled) members(list)
        })
        .catch(() => {
          if (!cancelled) members(null)
        })
    return () => {
      cancelled = true
    }
  }, [nonce, p.guildId, exercise])
  function toggle(id: string, m: boolean) {
    const prev = m ? muted : known
    const next = prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id]
    ;(m ? mute : remember)(next)
    write(key + (m ? '.muted' : '.known'), next)
    if (m) receive(reports.filter((r) => r.from !== id))
  }
  const ownIds = [p.id, ...identities.map((i) => i.playerId)]
  const peers = exercise
    ? drill.map((name, i) => ({ id: 'cast-' + (i + 1), name }))
    : (roster ?? []).filter((r) => !ownIds.includes(r.id))
  const eligible = peers.filter((m) => !muted.includes(m.id))
  const allowed = eligible.map((m) => m.id)
  const visible = eligible
    .filter((m) => (m.id + ' ' + m.name).toLowerCase().includes(term.toLowerCase()))
    .sort((a, b) => Number(known.includes(b.id)) - Number(known.includes(a.id)))
  const contact = visible.find((m) => m.id === who) ?? visible[0]
  const activity = state.events.filter((e) => !e.id.startsWith('scan.') && e.playerId === contact?.id)
  const calls: Report[] = exercise
    ? peers.map(({ id }, i) => ({
        guildId: p.guildId,
        from: id,
        cause: causes[i === 2 ? 1 : 0],
        site: i === 2 ? 'Vale' : 'North relay',
        at: now,
      }))
    : live
      ? reports
      : []
  const alerts = incidents(calls, p.guildId, allowed, now)
  function switchMode() {
    focus('')
    find('')
    simulate(!exercise)
  }
  return (
    <div className="co-layout">
      <section>
        <div className="co-bar">
          <h4>{exercise ? 'Three voices' : 'Guild contacts'}</h4>
          <button aria-pressed={exercise} className="co-button" onClick={switchMode}>
            {exercise ? 'Leave rehearsal' : 'Rehearse distress'}
          </button>
        </div>
        {exercise ? (
          <p className="co-info">Training · Three minds report two dangers. See what I can spare.</p>
        ) : (
          <p>
            Membership is public. Activity around a world can come from visitors. I cannot tell who is listening.
          </p>
        )}
        {!exercise && (
          <input
            type="search"
            aria-label="Find a guild contact"
            placeholder="Find a familiar voice"
            value={term}
            onChange={(e) => find(e.target.value)}
          />
        )}
        <div className="co-list">
          {visible.slice(0, limit).map((m) => (
            <button key={m.id} aria-pressed={contact?.id === m.id} onClick={() => focus(m.id)}>
              <Mark id={m.id} />
              <span>
                {m.name}
                <small>
                  {exercise ? 'Exercise' : m.id} · {marker(mark(m.id))}
                </small>
              </span>
              {known.includes(m.id) && <Bookmark size={15} aria-label="Familiar" />}
            </button>
          ))}
          {limit < visible.length && <button onClick={() => expand(limit + 12)}>Hear more</button>}
          {!visible.length && (
            <p>
              {!exercise && roster === undefined ? (
                'Listening for my guild…'
              ) : !exercise && roster === null ? (
                <>
                  Roster out of reach. <button onClick={() => rescan((n) => n + 1)}>Listen again</button>
                </>
              ) : (
                'No other contacts in reach.'
              )}
            </p>
          )}
        </div>
        {!!muted.length && (
          <details>
            <summary>Muted here · {muted.length}</summary>
            {muted.map((id) => (
              <button key={id} className="co-button" onClick={() => toggle(id, true)}>
                Restore {peers.find((m) => m.id === id)?.name || id}
              </button>
            ))}
          </details>
        )}
        {contact && (
          <>
            <div className="co-actions">
              <button
                onClick={() => {
                  hearing.enable()
                  audition('bearing', mark(contact.id))
                }}
              >
                <AudioLines />
                Hear mark
              </button>
              <button aria-pressed={known.includes(contact.id)} onClick={() => toggle(contact.id, false)}>
                <Bookmark />
                {known.includes(contact.id) ? 'Forget' : 'Remember'}
              </button>
              <button onClick={() => toggle(contact.id, true)}>
                <VolumeX />
                Mute
              </button>
            </div>
            {!exercise && <History key={contact.id} p={p} contact={contact} live={live} />}
            {!exercise &&
              activity.slice(0, 2).map((e) => (
                <p key={e.id}>
                  Around their world · {e.label} · Cycle {e.height}
                </p>
              ))}
          </>
        )}
      </section>
      <section>
        <div className="co-bar">
          <h4>Calls for relief</h4>
          <small>{exercise ? 'Simulation' : 'Private'}</small>
        </div>
        {alerts.map(([target, group]) => {
          const supply = group[0].cause === causes[0]
          const help = pledges.find((q) => q.target === target && q.rehearsal === exercise)
          return (
            <div key={target} className="co-call">
              <h5>
                {supply ? <Zap /> : <TriangleAlert />}
                {target}
              </h5>
              <p>
                {group.map((r) => peers.find((m) => m.id === r.from)?.name).join(' + ')} ·{' '}
                {exercise ? 'Rehearsal' : 'Unverified report'}
              </p>
              <p>
                {supply
                  ? 'I can hold power for the affected branch.'
                  : 'A friendly arrival could also block their mining or refining submission.'}
              </p>
              {help ? (
                <small>
                  <Check size={14} /> {help.role} until {stamp(help.expiresAt)}
                </small>
              ) : (
                <button className="co-button" onClick={() => offer(target, supply ? roles[0] : roles[3])}>
                  {supply ? 'Plan a reserve' : 'Plan relief'}
                </button>
              )}
            </div>
          )
        })}
        {exercise &&
          alerts.length === 2 &&
          alerts.every(([target]) => pledges.some((q) => q.rehearsal && q.target === target)) && (
            <p className="co-info">Two calls covered in rehearsal. The senders still need to confirm relief.</p>
          )}
        {!alerts.length && <p>No shared reports in reach.</p>}
        {!exercise && (
          <>
            {p.load > p.capacity || p.visitor ? (
              <p className="co-info">
                My inference ·{' '}
                {p.load > p.capacity ? 'Demand exceeds supply.' : 'A visitor may delay work. Intent unknown.'}
              </p>
            ) : null}
            {live && roster?.some((m) => m.id === p.id) ? (
              <Exchange {...{ p, allowed, reports, receive }} />
            ) : (
              <p>
                Shared reports need a linked body, a fresh reading and its guild roster. The rehearsal is always
                available.
              </p>
            )}
            {contact && <GridReading key={contact.id} guildId={p.guildId} {...{ contact, offer, now }} />}
          </>
        )}
        <p>
          Remember and mute apply here on this device. Calls cannot move my fleet or grant control. Nothing posts
          to Comms.
        </p>
      </section>
    </div>
  )
}
type Voice = { id: string; name: string }
function GridReading({
  guildId,
  contact,
  offer,
  now,
}: {
  guildId: string
  contact: Voice
  offer: Action
  now: number
}) {
  const [grid, show] = useState<Awaited<ReturnType<typeof contactGrid>> | null>()
  const [request, retry] = useState(0)
  const [busy, wait] = useState(false)
  useEffect(() => {
    if (!request) return
    const ctrl = new AbortController()
    wait(true)
    contactGrid(contact.id, guildId, ctrl.signal)
      .then((result) => {
        if (!ctrl.signal.aborted) show(result)
      })
      .catch(() => {
        if (!ctrl.signal.aborted) show(null)
      })
      .finally(() => {
        if (!ctrl.signal.aborted) wait(false)
      })
    return () => ctrl.abort()
  }, [request, contact.id, guildId])
  const short = grid && grid.margin < 0 && now - grid.at < 90000
  return (
    <div className="co-call">
      <h5>
        <Zap />
        {contact.name}
      </h5>
      {grid === null ? (
        <p>I cannot verify this contact’s supply.</p>
      ) : (
        grid && (
          <p className="co-info">
            My reading at {stamp(grid.at)} · {signed(grid.margin)} W ·{' '}
            {grid.margin < 0 ? 'Overloaded' : 'Powered'}
            {now - grid.at >= 90000 ? ' · Stale' : ''}
          </p>
        )
      )}
      <div className="co-actions">
        <button onClick={() => retry((r) => r + 1)} disabled={busy}>
          {busy ? 'Listening…' : 'Sense their grid'}
        </button>
        <button onClick={() => offer('Contact ' + contact.id, short ? roles[0] : roles[1], false)}>
          {short ? 'Plan a reserve' : 'Plan a watch'}
        </button>
      </div>
    </div>
  )
}
function History({ p, contact, live }: { p: Player; contact: Voice; live: boolean }) {
  const [rows, show] = useState<Awaited<ReturnType<typeof encounters>> | null>()
  const [busy, wait] = useState(false)
  async function listen() {
    wait(true)
    try {
      show(await encounters(p.id, contact.id))
    } catch {
      show(null)
    } finally {
      wait(false)
    }
  }
  if (!live) return <p>Recorded activity needs a live link through this guild.</p>
  return (
    <details>
      <summary>Past encounters · {contact.name}</summary>
      <button className="co-button" onClick={listen} disabled={busy}>
        {busy ? 'Listening…' : 'Read guild history'}
      </button>
      {rows === null ? (
        <p>History unavailable.</p>
      ) : rows?.length === 0 ? (
        <p>No records here.</p>
      ) : (
        rows?.map((r, i) => (
          <p key={i}>
            {r.label} · {r.detail} · Cycle {r.height}
          </p>
        ))
      )}
    </details>
  )
}

function Exchange({
  p,
  allowed,
  reports,
  receive,
}: {
  p: Player
  allowed: string[]
  reports: Report[]
  receive: (r: Report[]) => void
}) {
  const [out, prepare] = useState('')
  const [input, change] = useState('')
  const [notice, inform] = useState('')
  function accept() {
    const r = readReport(input, p.guildId, allowed)
    if (!r) return inform('Report expired, muted or outside my visible guild.')
    receive([r, ...reports.filter((item) => item.from !== r.from || item.site !== r.site)].slice(0, 40))
    change('')
    inform('Kept for this visit only. The sender is unverified.')
  }
  return (
    <details className="co-exchange">
      <summary>Exchange a distress signal</summary>
      <p>
        Prepare a short code for manual sharing. It reveals this body, guild, site, reason and time. It lasts 15
        minutes.
      </p>
      {causes.map((cause, i) => {
        const site = i ? p.planetId : p.substationId
        return (
          <button
            key={cause}
            className="co-button"
            disabled={!site}
            onClick={() =>
              prepare(encodeReport({ guildId: p.guildId, from: p.id, cause, site: site!, at: Date.now() }))
            }
          >
            {cause}
          </button>
        )
      })}
      {out && (
        <label>
          My outgoing code
          <input readOnly value={out} onFocus={(e) => e.target.select()} />
        </label>
      )}
      <label>
        Code received from a guildmate
        <input value={input} maxLength={160} onChange={(e) => change(e.target.value)} />
      </label>
      <button className="co-button" disabled={!input} onClick={accept}>
        Read report
      </button>
      <p role="status">{notice}</p>
    </details>
  )
}

function Promises({
  p,
  live,
  own,
  pledges,
  plan,
  back,
}: {
  p: Player
  live: boolean
  own: boolean
  pledges: Pledge[]
  plan?: Plan
  back: () => void
}) {
  const { open, notify } = useMind()
  const [role, choose] = useState<Pledge['role']>(plan?.role || roles[0])
  const [amount, size] = useState('100')
  const [minutes, hold] = useState(15)
  const [count, change] = useState(10)
  const [notice, report] = useState('')
  const rehearsal = plan?.practice || !own
  const target = plan?.target || 'Guild ' + p.guildId
  const scope = pledges.filter((q) => q.rehearsal === rehearsal)
  const held = total(scope),
    spare = p.capacity - p.load
  const watts = role === roles[0] ? Number(amount) : 0
  const ready = !!p.guildId && (rehearsal || live)
  const issue = !ready
    ? 'This reading is too old to promise help.'
    : role === roles[0] && (!Number.isSafeInteger(watts) || watts < 1)
      ? 'Enter a whole watt above zero.'
      : watts > 0 && watts + held > spare
        ? 'Insufficient headroom.'
        : !watts && scope.some((q) => !q.watts)
          ? 'I already have a fleet duty.'
          : scope.some((q) => q.target === target && q.role === role)
            ? 'Already promised.'
            : ''
  const share = p.supplyShare ?? p.capacity
  const next = (share * count) / (count + 1)
  const carried = scope.some((q) => q.target === target && q.role === role) ? 0 : watts
  const balance = spare - held - carried
  const margin = balance - (share - next)
  function commit() {
    if (issue) return
    const now = Date.now()
    if (!rehearsal && (!p.observedAt || now - p.observedAt >= 90000)) return report('Refresh this body first.')
    const result = pledge(
      {
        id: crypto.randomUUID(),
        guildId: p.guildId,
        playerId: p.id,
        target,
        role,
        watts,
        createdAt: now,
        expiresAt: now + 60000 * minutes,
        rehearsal,
      },
      spare,
    )
    report(result || 'Pledge kept here. Nothing was sent.')
  }
  return (
    <>
      <div className="co-layout">
        <section>
          <div className="co-bar">
            <h4>What I can give</h4>
            <small>{rehearsal ? 'Rehearsal' : 'Local only'}</small>
          </div>
          <p>
            {place(p)} → {target}
          </p>
          <label>
            My role
            <select
              value={role}
              onChange={(e) => {
                choose(e.target.value as Pledge['role'])
                report('')
              }}
            >
              {roles.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <div className="co-pair">
            {role === roles[0] && (
              <label>
                Power in W
                <input
                  type="number"
                  min={1}
                  value={amount}
                  onChange={(e) => {
                    size(e.target.value)
                    report('')
                  }}
                />
              </label>
            )}
            <label>
              From now
              <select value={minutes} onChange={(e) => hold(Number(e.target.value))}>
                {[5, 15, 30, 60].map((n) => (
                  <option key={n} value={n}>
                    {n} min
                  </option>
                ))}
              </select>
            </label>
          </div>
          {role === roles[0] ? (
            <p>Set aside room in my plans. Delivery would need an actual power link.</p>
          ) : (
            <p>
              Keep this fleet available. A friendly visit could interrupt the host’s mining and refining. No
              movement is ordered.
            </p>
          )}
          <button className="primary" disabled={!!issue} onClick={commit}>
            {rehearsal ? 'Rehearse pledge' : 'Make local pledge'}
          </button>
          <p role="status">{notice || issue || 'I can withdraw at any time. No one else gains authority.'}</p>
          {plan && !target.startsWith('Sector ') && (
            <button className="co-button" onClick={back}>
              Return to voices
            </button>
          )}
        </section>
        <section>
          <h4>What stays with me</h4>
          <div className="co-balance">
            <strong>{signed(balance)} W</strong>
            <small>After this plan</small>
          </div>
          <p>
            {num(spare, 2)} W spare · {num(held)} W pledged · {num(carried)} W proposed
          </p>
          <label>
            Model a shared supply · {count} → {count + 1} connections
            <input type="range" min={1} max={32} value={count} onChange={(e) => change(+e.target.value)} />
          </label>
          <p>
            Assume equal shares and fixed supply.{' '}
            {p.supplyShare === undefined ? 'I model all capacity as shared.' : 'Personal capacity stays here.'} My
            pledge stays with this body.
          </p>
          <div className="co-pair">
            <div>
              <small>Here after splitting</small>
              <b>{signed(margin)} W</b>
            </div>
            <div>
              <small>New body</small>
              <b>{num(next, 2)} W</b>
            </div>
          </div>
          <p className="co-info">
            {margin < 0 ? 'I would fall short here. ' : ''}
            {next >= 1075
              ? 'Both rigs can run.'
              : next >= 575
                ? 'Only one rig can run with the ship.'
                : next >= 75
                  ? 'The ship fits. The first rig must wait.'
                  : next >= 25
                    ? 'Only a bare body fits.'
                    : 'Even the new body would fall short.'}
          </p>
          <button className="co-button" onClick={() => open('energy')}>
            Trace my supply
          </button>
        </section>
      </div>
      {!!pledges.length && (
        <div className="co-promises">
          <h4>In my keeping · {place(p)}</h4>
          {pledges.map((q) => (
            <div className="co-bar" key={q.id}>
              <div>
                <b>
                  {q.role} {q.watts > 0 ? ' · ' + num(q.watts) + ' W' : ''}
                </b>
                <small>
                  {q.target} · {q.rehearsal ? 'Rehearsal' : 'Local'} · {q.guildId} · Until {stamp(q.expiresAt)}
                </small>
              </div>
              <button
                className="co-button"
                onClick={() => {
                  if (!releasePledge(q.id)) notify('I could not release that pledge.')
                  report('')
                }}
              >
                Withdraw
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

const worlds = ['Arc', 'Io', 'Vale', 'Mica', 'Rush', 'Sea']
const makeWin = (member: string, world: string): Win => ({ member, world, success: true, eligible: true })
function Blitz({ offer, pledges }: { offer: Action; pledges: Pledge[] }) {
  const { open } = useMind()
  const [sector, set] = useState(44)
  const [formations, position] = useState<Record<number, string[]>>({})
  const moves = formations[sector] ?? ['Vale', 'Vale', '']
  function assign(v: string[]) {
    position({ ...formations, [sector]: v })
  }
  const [member, choose] = useState(1)
  const [failures, resolve] = useState<Record<string, boolean>>({})
  const failure = sector + '/' + member
  const [duty, select] = useState<Pledge['role']>(roles[1])
  const key = 'Sector ' + num(sector)
  const [first, second] = worlds
  const history = [
    makeWin(drill[0], first),
    makeWin(drill[2], first),
    makeWin(drill[1], second),
    makeWin('Rival', second),
  ]
  function score(plan: string[]) {
    return coverage(
      [
        ...history,
        ...plan.map((w, i) => ({ ...makeWin(drill[i], w), success: !!w && !failures[sector + '/' + i] })),
      ],
      drill,
    )
  }
  function move(w: string) {
    return moves.map((old, i) => (i === member ? w : old))
  }
  const result = score(moves)
  const old = score(move(''))
  const start = coverage(history, drill)
  const existing = pledges.find((q) => q.rehearsal && q.target === key)
  return (
    <div className="co-layout">
      <section>
        <div className="co-bar">
          <h4>Sector Blitz</h4>
          <small>Rule 1 · Rehearsal</small>
        </div>
        <p>
          Three minds. Arc was won twice. A rival took Io last. Point a fleet at a world and see what a win would
          add.
        </p>
        <div className="co-actions">
          {[44, 127, 999].map((n) => (
            <button key={n} aria-pressed={sector === n} onClick={() => set(n)}>
              Sector {n}
            </button>
          ))}
        </div>
        <div className="co-map">
          {worlds.map((w, i) => (
            <button key={w} aria-pressed={moves[member] === w} onClick={() => assign(move(w))}>
              <svg viewBox="-28 -28 56 56" aria-hidden="true" fill="none" stroke="currentColor">
                <circle r="22" strokeDasharray={result.covered.has(w) ? '' : '2 4'} opacity=".65" />
                <circle r={9 + (i % 4)} fill={result.held.has(w) ? 'currentColor' : '#121a21'} />
                {moves.map(
                  (v, j) =>
                    v === w && (
                      <path
                        key={j}
                        d="M-14 -13 A19 19 0 0 1 0 -19"
                        strokeWidth="4"
                        transform={'rotate(' + 120 * j + ')'}
                      />
                    ),
                )}
              </svg>
              <b>{w}</b>
              <small>{result.held.get(w) || (result.covered.has(w) ? 'Contested' : 'Open')}</small>
              <span>{signed(score(move(w)).points - result.points)} pts</span>
            </button>
          ))}
        </div>
        <p>
          Each number shows the change if {drill[member]} redirects here. Arcs show converging fleets. Filled
          centers are held claims.
        </p>
        <button className="co-button" onClick={() => open('transmissions')}>
          See reported standings
        </button>
      </section>
      <section>
        <div className="co-balance">
          <strong>{num(result.points)} pts</strong>
          <small>{signed(result.points - start.points)} planned</small>
        </div>
        <p>
          {result.covered.size} distinct worlds × 100 + {result.held.size} maintained claims × 200. Each world
          counts once. The latest successful raid decides the claim.
        </p>
        <div className="co-actions">
          {drill.map((m, i) => (
            <button key={m} aria-pressed={member === i} onClick={() => choose(i)}>
              {m} · {moves[i] || 'Home'}
              {moves[i] && failures[sector + '/' + i] ? ' ×' : ''}
            </button>
          ))}
        </div>
        <p className="co-info">
          {drill[member]} adds {signed(result.points - old.points)} points over staying home.
        </p>
        <div className="co-actions">
          <button onClick={() => assign(move(''))} aria-pressed={!moves[member]}>
            <Shield />
            Stay home
          </button>
          <button
            disabled={!moves[member]}
            aria-pressed={!!failures[failure]}
            onClick={() => resolve({ ...failures, [failure]: !failures[failure] })}
          >
            Simulate a miss
          </button>
        </div>
        <p>
          Flights without a miss win against another guild during scoring, in the order above. These places are
          imagined.
        </p>
        <label>
          My part in {key}
          <select value={duty} onChange={(e) => select(e.target.value as Pledge['role'])}>
            {roles.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <button className="co-button" onClick={() => offer(key, duty, true)}>
          {existing ? 'Review ' + existing.role : 'Volunteer in rehearsal'}
        </button>
      </section>
    </div>
  )
}

type Price = Awaited<ReturnType<typeof quote>>
type Store = Awaited<ReturnType<typeof depot>>
type Finance = Awaited<ReturnType<typeof finances>>
function Depot({ p, access, spare }: { p: Player; access: boolean; spare: number }) {
  const [type, inspect] = useState(9)
  const [limit, cap] = useState('0')
  const [view, stock] = useState<Store | null>()
  const [wallet, balance] = useState<string>()
  const [records, record] = useState<Finance>()
  const [sample, model] = useState(false)
  const [price, priceOf] = useState<Price | null>()
  const [revision, refresh] = useState(0)
  const [title, ambit, draw, range] = ships[type - 2]
  const slot = openSlot(p, ambit)
  useEffect(() => {
    const c = new AbortController()
    const { signal } = c
    stock(undefined)
    balance(undefined)
    record(undefined)
    if (sample) return
    depot(p, signal)
      .then((v) => {
        if (signal.aborted) return
        stock(v)
        if (access)
          available(p, v, signal)
            .then((value) => {
              if (!signal.aborted) balance(value)
            })
            .catch(() => {})
      })
      .catch(() => {
        if (!signal.aborted) stock(null)
      })
    if (access)
      finances(p)
        .then((rows) => {
          if (!signal.aborted) record(rows)
        })
        .catch(() => {})
    return () => c.abort()
  }, [p.id, access, revision, sample])
  useEffect(() => {
    priceOf(undefined)
    if (!view || !access || sample || slot === undefined) return
    const c = new AbortController()
    const timer = window.setTimeout(() => {
      quote(p, view, type, c.signal)
        .then((v) => {
          if (!c.signal.aborted) priceOf(v)
        })
        .catch(() => {
          if (!c.signal.aborted) priceOf(null)
        })
    }, 250)
    return () => {
      clearTimeout(timer)
      c.abort()
    }
  }, [view, type, slot, access, sample, revision])
  const listing = view?.depot.listings.find((l) => +l.typeId === type)
  const fills = view?.fills.find((f) => +f.typeId === type)
  const cost = sample ? String(draw * 20) : price?.total
  const denom = sample ? 'Practice units' : view?.denom
  const funds = sample ? '2500' : access ? wallet : undefined
  const commander = p.structs.some((s) => s.type === 1 && s.online && s.built && s.hp > 0)
  const away = p.fleetStatus !== 'onStation' || p.fleetLocation !== p.planetId
  const held =
    slot === undefined
      ? 'No open ' + ambit + ' slot'
      : spare < draw
        ? 'Insufficient reserve'
        : p.visitor
          ? 'Visitor at home'
          : away
            ? 'Fleet away from home'
            : ''
  const decision =
    held ||
    (!commander
      ? 'Command Ship needed'
      : (!sample &&
          (!access
            ? 'Linked body needed'
            : !view
              ? 'No depot reading'
              : view.closing
                ? 'Depot closing'
                : !units(fills?.askQuantity)
                  ? 'No confirmed stock'
                  : price === undefined
                    ? 'Reading offer…'
                    : price === null
                      ? 'Quote unavailable'
                      : '')) ||
        assess(cost, funds, limit, price?.blockedReason))
  const bank = records?.bank
  const sampleCost = amount(cost)
  return (
    <div className="co-layout">
      <section>
        <div className="co-bar">
          <h4>What I could replace</h4>
          <button
            className="co-button"
            aria-pressed={sample}
            onClick={() => {
              model(!sample)
              cap('0')
            }}
          >
            {sample ? 'Leave rehearsal' : 'Try a sample'}
          </button>
        </div>
        <label>
          Combat hull
          <select value={type} onChange={(e) => inspect(+e.target.value)}>
            {ships.map(([name], i) => (
              <option key={name} value={i + 2}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <p>
          {title} · {ambit} · {slot === undefined ? 'Full' : 'Position ' + (slot + 1)} · {draw} W online
        </p>
        <div className="co-call">
          <h5>
            <Shield />
            Hold the refinery
          </h5>
          <p>
            {num(p.ore)} ore exposed ·{' '}
            {commander && !away ? 'Command Ship guarding home' : 'No confirmed command guard'} · {signed(spare)} W
            free.
          </p>
          <h5>
            <Boxes />
            Build here · 0 Alpha
          </h5>
          <p>
            {draw} W during construction · {range} cycle work range.{' '}
            {held || signed(spare - draw) + ' W left after pledges.'}
          </p>
          <h5>
            <Orbit />
            Acquire from the depot
          </h5>
          <p>
            {sample ? 'Practice price' : price ? 'Quoted at cycle ' + price.height : 'Listed ask'} ·{' '}
            {sample || price ? sampleCost : amount(listing?.ask)} {denom} ·{' '}
            {sample ? '1' : amount(fills?.askQuantity)} offered
          </p>
          <label>
            My spending limit · base units
            <input
              inputMode="numeric"
              value={limit}
              onChange={(e) => {
                if (/^\d{0,32}$/.test(e.target.value)) cap(e.target.value)
              }}
            />
          </label>
          <p role="status" className="co-info">
            {decision}
          </p>
        </div>
        <p>
          Only a comparison. No purchase, build or permission changes. Buying would still require play and
          transfer rights.
        </p>
      </section>
      <section>
        <div className="co-bar">
          <h4>{sample ? 'Rehearsal' : 'Fleet Depot'}</h4>
          {!sample && (
            <button className="co-button" onClick={() => refresh((n) => n + 1)}>
              Read again
            </button>
          )}
        </div>
        {sample ? (
          <p>Invented prices and funds. The fleet and reserve are from {place(p)}. No inventory changes.</p>
        ) : view ? (
          <p>
            Cycle {view.height} · {amount(listing?.stock)} held · {amount(listing?.ask)} ask · {view.denom}.
            Supply {amount(view.supply)} mW · Draw {amount(view.draw)} mW.
          </p>
        ) : (
          <p>
            {view === null
              ? 'I could not verify this depot. Prices and stock remain unknown.'
              : 'Reading the depot…'}
          </p>
        )}
        <div className="co-balance">
          <strong>{amount(funds)}</strong>
          <small>{denom || 'Unknown unit'}</small>
        </div>
        <p>
          {sample
            ? 'Practice balance'
            : access
              ? 'Spendable by this body. A dash means unknown.'
              : 'Private inventory needs a live link through this body.'}
        </p>
        {access && !sample && (
          <>
            <h5>Personal inventory</h5>
            <p>These holdings may overlap spendable funds. Never add them together.</p>
            {records?.holdings?.length ? (
              records.holdings.map((r) => (
                <p key={r.denom}>
                  {r.denom} · {amount(r.balance)}
                </p>
              ))
            ) : (
              <p>{records?.holdings ? 'No holdings reported.' : 'Inventory unavailable.'}</p>
            )}
            <h5>Guild bank</h5>
            {bank ? (
              <p>
                {bank.denom} · {amount(bank.supply)} issued · {amount(bank.collateral)} backing ·{' '}
                {bank.ratio || 'Unknown'} ratio. Guild collateral stays separate.
              </p>
            ) : (
              <p>Backing unknown.</p>
            )}
            <h5>Power agreements</h5>
            {records?.deals?.length ? (
              records.deals.map((a) => (
                <p key={a.id}>
                  Provider {a.provider_id} · {amount(a.blocks_remaining)} cycles left ·{' '}
                  {amount(a.escrow_remaining)} in escrow. Check supply before cycle {a.end_block}.
                </p>
              ))
            ) : (
              <p>{records?.deals ? 'No open terms reported.' : 'Terms unavailable.'}</p>
            )}
          </>
        )}
        <p>
          Reserve now · {signed(spare)} W. A hull takes the same {draw} W after delivery or construction.
        </p>
      </section>
    </div>
  )
}
