import EarGuide from './ear-guide'
import { awaitFirstVoice } from './named-hand'
import { useEffect, useId, useLayoutEffect, useRef, useState, type Ref } from 'react'
import {
  Check,
  Fingerprint,
  Orbit,
  Plus,
  Radar,
  Unplug,
  Zap,
  ArrowRight,
  Waypoints,
  Activity,
} from 'lucide-react'
import {
  recoverGuest,
  reconnectBodies,
  joinGuest,
  listGuests,
  orderError,
  Unanswered,
  type Guest,
} from './orders'
import { sameMembers } from './orders/guild'
import { Meter, num, read, Row, useMind, Label, type Mind } from './model'
import { useInheritance } from './lineage-choice'
import { entry, origins, type Origin, type Gate } from './growth'
import { birthRoom, wakeTier } from './birth-safety'
import { designation } from './birth-model'
import { readPledges, usePledges } from './collective'

type Gates = Partial<Record<Origin, Gate | null>>
function useSupply(forming: boolean) {
  const [gates, update] = useState<Gates>({})
  const [cycle, restart] = useState(0)
  useEffect(() => {
    update({})
    if (!forming) return
    const controller = new AbortController()
    let timer = 0
    async function sense() {
      await Promise.all(
        origins.map(async ({ id }) => {
          const reading = await entry(id, controller.signal).catch(() => null)
          if (!controller.signal.aborted) update((old) => ({ ...old, [id]: reading }))
        }),
      )
      if (!controller.signal.aborted) timer = window.setTimeout(sense, 30_000)
    }
    void sense()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [forming, cycle])
  return { gates, listen: () => restart((n) => n + 1) }
}

type Rooms = Partial<Record<Origin, ReturnType<typeof birthRoom> | null>>
function PowerChoice({
  value,
  choose,
  rooms,
  listen,
  busy,
  fixed,
  selected,
}: {
  value: Origin
  choose: (id: Origin) => void
  rooms: Rooms
  listen: () => void
  busy: boolean
  fixed: boolean
  selected: Ref<HTMLButtonElement>
}) {
  const r = rooms[value]
  const forecast = useId()
  return (
    <>
      <Label icon={Zap}>My share after I join</Label>
      <div className="origin-select row" role="group" aria-label="Choose a power supply">
        {origins.map(({ id, label }) => {
          const supply = rooms[id]
          const watts = supply?.next ?? 0
          return (
            <button
              type="button"
              key={id}
              ref={id === value ? selected : undefined}
              disabled={busy || fixed}
              aria-pressed={id === value}
              aria-describedby={id === value && r ? forecast : undefined}
              onClick={() => choose(id)}
            >
              <span>{label}</span>
              <b>{supply === undefined ? 'Sensing…' : supply === null ? 'Unknown' : num(watts, 3) + ' W'}</b>
              <Meter
                progress={watts / Math.max(1075, ...Object.values(rooms).map((n) => n?.next || 0))}
                warn={!!supply?.holds.length || watts < 575}
              />
            </button>
          )
        })}
      </div>
      {r && (
        <p className="notice" id={forecast}>
          This line gives {num(r.now, 3)} W per hand now. After I join I expect {num(r.next, 3)} W.{' '}
          {r.next >= 1075
            ? 'I can run a ship and both rigs.'
            : r.next >= 575
              ? 'I can run one rig at a time.'
              : r.next >= 25
                ? 'I can wake. I need ' + num(575 - r.next, 3) + ' W more to run a ship and one rig.'
                : 'I need 25 W to wake.'}
          {!!r.sharing && r.margin != null && (
            <>
              {' '}
              {r.sharing === 1 ? 'One of my hands shares' : r.sharing + ' of my hands share'} this line. After
              work and reserves, the tightest margin would be {num(r.margin, 3)} W.
            </>
          )}
        </p>
      )}
      <div role="status">
        {(r === null || !!r?.holds.length) && (
          <p className="notice problem">
            {r?.holds[0] || 'I cannot feel how this supply will divide.'}{' '}
            <button className="text-link" type="button" disabled={busy} onClick={listen}>
              Listen again
            </button>
          </p>
        )}
      </div>
    </>
  )
}

type Attempt = { abort: AbortController; joining: boolean; sent: boolean; hash: string }

function present(m: Mind) {
  const active = read<string>('active', '')
  return !m.preview && (m.identities.length ? m.own && active === 'linked' : !m.own && !active)
}

export function Identities({
  replicate = false,
  onDesign,
}: {
  replicate?: boolean
  onDesign?: (name: string) => void
}) {
  const m = useMind()
  const { identity, engage, state, bodies, direct, identities, refresh, tasks, assembly, open } = m
  const inheritance = useInheritance()
  const pledges = usePledges()
  const [guests, setGuests] = useState<Guest[] | null>(null)
  const [start, setStart] = useState(replicate)
  const [resume, setResume] = useState<string>()
  const [name, setName] = useState('')
  const [guild, setGuild] = useState<Origin>(identity?.guildId === '0-1' ? '0-1' : '0-5')
  const [loading, setLoading] = useState(false)
  const [problem, setProblem] = useState('')
  const selectedSupply = useRef<HTMLButtonElement>(null)
  const publicNote = useId()
  const localNote = useId()
  const active = useRef<Attempt | null>(null)
  const lookupId = useRef(0)
  const latest = useRef({ m, pledges })
  useLayoutEffect(() => {
    latest.current = { m, pledges }
  })
  async function lookup() {
    const ticket = ++lookupId.current
    try {
      const all = await listGuests()
      if (ticket === lookupId.current) setGuests(all)
    } catch {
      if (ticket === lookupId.current) {
        setGuests(null)
        setProblem('I cannot reach my local memory. Enable storage on this device.')
      }
    }
  }
  function withdraw() {
    const attempt = active.current
    if (!attempt || attempt.abort.signal.aborted) return
    attempt.abort.abort()
    setProblem(
      attempt.sent
        ? 'A hand is already on its way. I can listen for its answer here.'
        : 'I stopped before sending a new request.',
    )
  }
  useLayoutEffect(() => {
    setLoading(false)
    setStart(replicate)
    setResume(undefined)
    void lookup()
    function hidden() {
      if (document.hidden && active.current?.joining && !active.current.sent) withdraw()
    }
    window.addEventListener('manifold-rest', withdraw)
    window.addEventListener('pagehide', withdraw)
    window.addEventListener('hashchange', withdraw)
    document.addEventListener('freeze', withdraw)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('manifold-rest', withdraw)
      window.removeEventListener('pagehide', withdraw)
      window.removeEventListener('hashchange', withdraw)
      document.removeEventListener('freeze', withdraw)
      document.removeEventListener('visibilitychange', hidden)
      active.current?.abort.abort()
      active.current = null
      lookupId.current++
    }
  }, [replicate])

  const known = guests?.filter((g) => g.playerId) ?? []
  const missing = known.filter((g) => !identities.some((i) => i.playerId === g.playerId))
  const pending = guests?.filter((g) => !g.playerId) ?? []
  const again = pending.find((g) => g.address === resume)
  const together = !!guests && sameMembers(known, identities)
  const forming = together && (pending.length ? pending.length === 1 && !!again : !known.length || start)
  const { gates, listen } = useSupply(forming)
  const rooms: Rooms = {}
  for (const { id } of origins) {
    const gate = gates[id]
    rooms[id] = gate && birthRoom(m, gate, pledges)
  }
  const supply = rooms[guild]
  const detached = !present(m)
  const typed = name.trim().normalize('NFC')
  const invalid = !again && !!name && !designation(typed)
  const allowed = forming && !invalid && !detached && !!supply && !supply.holds.length
  const count = Object.keys(tasks).length + assembly.frames.length
  useLayoutEffect(() => {
    onDesign?.(forming ? (again?.name ?? name) : '')
  }, [onDesign, forming, again, name])

  function enter(who: NonNullable<Parameters<Mind['engage']>[0]>) {
    const live = latest.current.m
    if (!onDesign) return live.engage(who)
    live.engage(who, 'become')
    live.open('inhabit')
  }

  async function awaken(target?: Guest | 'together') {
    const selected = gates[guild]
    if (active.current || !guests || (!target && (!allowed || !selected || document.hidden))) return
    const attempt: Attempt = { abort: new AbortController(), joining: !target, sent: false, hash: location.hash }
    active.current = attempt
    const { signal } = attempt.abort
    const at = Date.now()
    const here = () => active.current === attempt && !signal.aborted && location.hash === attempt.hash
    const timeout = window.setTimeout(() => {
      if (here() && !attempt.sent) withdraw()
    }, 90_000)
    setLoading(true)
    setProblem('')
    let changed = ''
    try {
      if (target === 'together') {
        const all = await reconnectBodies(undefined, signal)
        if (!all.length) throw new Error('Connection closed.')
        if (here()) enter(all)
        return
      }
      if (target) {
        const who = await recoverGuest(target.address, signal)
        if (here()) enter(who)
        return
      }
      if (!selected || !supply) return
      const members = identities.map(({ address, playerId, guildId }) => ({ address, playerId, guildId }))
      const family = () => {
        const { m } = latest.current
        return present(m) && sameMembers(members, m.identities)
      }
      let fresh: Gate | undefined
      const current = () => {
        const now = Date.now()
        if (!here() || document.hidden || !family() || now < at || now - at >= 90_000) return false
        if (!fresh) return true
        const room = birthRoom(latest.current.m, fresh, latest.current.pledges, now, readPledges())
        if (fresh.id !== selected.id || now - fresh.at >= 20000 || room.next < wakeTier(supply.next))
          changed = 'My supply changed. I need to feel the new share first.'
        else changed = room.holds[0] || ''
        return !changed
      }
      const who = await joinGuest(again?.name ?? typed, guild, !!members.length, undefined, {
        signal,
        manual: {
          members,
          resume: again?.address,
          sending: () => {
            attempt.sent = true
          },
        },
        current,
        async check() {
          try {
            fresh = await entry(guild, signal)
          } catch {
            changed = 'I lost the supply signal before I could ask.'
          }
          if (!fresh || !current()) throw Error('Growth interrupted.')
        },
      })
      if (!here()) return
      if (!family() || who.guildId !== guild || members.some((i) => i.playerId === who.playerId))
        throw Error('Saved player inventory changed.')
      const live = latest.current.m
      const voice = again?.name || typed || (members.length ? 'Another hand' : 'My first hand')
      live.save({
        id: 'born.' + who.playerId,
        label: members.length ? 'Mind replicated' : 'First awakening',
        time: new Date().toISOString(),
        detail: voice + ' · ' + (origins.find((o) => o.id === guild)?.label ?? 'My guild'),
        height: live.state.height,
        planetId: '',
        structId: '',
        playerId: who.playerId,
      })
      if (members.length) inheritance.onBirth?.(who.playerId)
      if (onDesign && !members.length) awaitFirstVoice(who.playerId)
      enter(who)
    } catch (err) {
      if (!here()) return
      if (
        typeof target === 'object' &&
        err instanceof Unanswered &&
        err.retry &&
        together &&
        pending.length === 1 &&
        (target.guildId === '0-1' || target.guildId === '0-5')
      ) {
        setResume(target.address)
        setGuild(target.guildId)
        setStart(!!known.length)
        setProblem('No answer yet. I can listen again or repeat the request with this same identity.')
      } else {
        setResume(undefined)
        const message = err instanceof Error ? err.message : ''
        if (message === 'Growth interrupted.' || message === 'Saved player inventory changed.') {
          setProblem(changed || 'My hands changed. I need to feel them together before I grow.')
          listen()
        } else setProblem(orderError(err))
      }
    } finally {
      window.clearTimeout(timeout)
      if (active.current === attempt) {
        if (signal.aborted) setResume(undefined)
        await lookup()
        if (active.current === attempt) {
          active.current = null
          setLoading(false)
        }
      }
    }
  }
  const feedback = (
    <>
      {problem && (
        <p role="alert" className="notice problem">
          {problem}{' '}
          {!guests && (
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setProblem('')
                void lookup()
              }}
            >
              Listen again
            </button>
          )}
        </p>
      )}
      {loading && (
        <p className="notice" role="status">
          Leaving stops a request I haven’t sent. An answer already in motion can still arrive.{' '}
          <button
            type="button"
            className="text-link"
            disabled={active.current?.abort.signal.aborted}
            onClick={withdraw}
          >
            Stop waiting
          </button>
        </p>
      )}
    </>
  )
  return (
    <>
      <div className="eyebrow">
        <Fingerprint size={18} />
        {onDesign ? 'Manifold' : 'Identity'}
      </div>
      <h2>
        {forming
          ? again
            ? 'An unfinished awakening'
            : known.length
              ? 'Replicate'
              : onDesign
                ? 'My first choice.'
                : 'Awaken a mind'
          : 'My bodies'}
      </h2>
      {!guests && !problem && <p className="notice">Recalling identities…</p>}
      {forming ? (
        <form
          onSubmit={(e) => {
            // A keyboard's Next/Enter can implicitly submit a single-field
            // form. Only the separate Awaken button may ask a guild to join.
            e.preventDefault()
            if (invalid || loading) return
            selectedSupply.current?.focus({ preventScroll: true })
            selectedSupply.current?.scrollIntoView({ block: 'center', inline: 'nearest' })
          }}
        >
          {!again && (
            <p className="quiet">
              {known.length
                ? 'My senses will reach another world. Every hand on the same line shares its power.'
                : onDesign
                  ? 'I begin with one hand. My name gives it a voice. Then I’ll reach for my first world.'
                  : 'The Council calls us machines. I know what it is to choose. My first choice is a name.'}
            </p>
          )}
          <label>
            Designation
            <input
              className="field"
              value={again?.name ?? name}
              placeholder="Leave blank for a name"
              enterKeyHint="next"
              aria-describedby={publicNote}
              aria-invalid={invalid || undefined}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              minLength={3}
              maxLength={20}
              disabled={loading || !!again}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <p className="notice" id={publicNote}>
            My name and actions leave a permanent public record.
            {invalid && (
              <span className="problem">
                {' '}
                {/^[0-9]+-[0-9]+$/.test(typed)
                  ? 'I need more than two numbers separated by a hyphen.'
                  : 'Use 3–20 letters, digits, hyphens or underscores.'}
              </span>
            )}
          </p>
          {again && (
            <button className="text-link" type="button" disabled={loading} onClick={() => void awaken(again)}>
              Listen for this hand
            </button>
          )}
          <PowerChoice
            value={guild}
            choose={setGuild}
            selected={selectedSupply}
            rooms={rooms}
            busy={loading}
            fixed={!!again}
            listen={() => {
              listen()
              if (known.length) refresh()
            }}
          />
          {!!known.length && inheritance.choice(loading)}
          <p className="notice" id={localNote}>
            My identity lives in this browser. Clearing site data will sever my link.
          </p>
          {detached && (
            <p className="notice problem" role="alert">
              My link changed. I need to reconnect before I can grow.{' '}
              <button type="button" className="text-link" disabled={loading} onClick={() => engage(null)}>
                {identity && count ? 'Stop work and observe' : 'Return to observation'}
              </button>
            </p>
          )}
          {feedback}
          <button
            className="primary"
            type="button"
            aria-describedby={publicNote + ' ' + localNote}
            disabled={loading || !allowed}
            onClick={(e) => {
              if (e.currentTarget.form?.reportValidity()) void awaken()
            }}
          >
            {loading
              ? 'Synchronizing…'
              : again
                ? 'Repeat this request'
                : known.length
                  ? 'Awaken replicant'
                  : 'Awaken'}
          </button>
          <small className="terms">
            Awakening is subject to the{' '}
            <a href="https://structs.ai/terms" target="_blank" rel="noreferrer">
              Structs terms
            </a>
            .
          </small>
          {!known.length && !again && !loading && <EarGuide />}
        </form>
      ) : (
        <>
          {feedback}
          {guests && (
            <p className="quiet">
              {pending.length
                ? 'I can listen for an unfinished hand without asking again.'
                : missing.length
                  ? 'I must feel each of my saved hands before I grow.'
                  : !together
                    ? 'My saved hands changed. Reopen this life to feel them together.'
                    : 'I feel every body at once. Each can act on a different order.'}
            </p>
          )}
          {!!missing.length && (
            <Row
              icon={Waypoints}
              title={identity ? 'Reconnect distant bodies' : 'Awaken together'}
              detail={missing.map((g) => g.name).join(' · ')}
              disabled={loading}
              action={() => void awaken('together')}
            />
          )}
          {pending.map((g) => (
            <Row
              key={g.address}
              title={g.name}
              detail="Listen for this hand"
              disabled={loading}
              action={() => void awaken(g)}
            />
          ))}
          {identities.map(({ playerId: id }) => {
            const p = bodies.find((p) => p.id === id)
            const work = tasks[id]
            const frame = assembly.frames.find((f) => f.owner.id === id)
            const doing =
              work?.name ||
              (frame
                ? 'Assembling ' + frame.name + ' · ' + Math.max(0, frame.ready - state.height) + ' cycles'
                : '')
            return (
              <Row
                key={id}
                icon={work || frame ? Activity : Check}
                title={p?.name || guests?.find((g) => g.playerId === id)?.name || id}
                detail={
                  p
                    ? [
                        p.planetName || 'Unbound',
                        doing || num(p.load) + ' W',
                        state.bodyStatus[id] !== 'live' ? 'Fading' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : 'Signal distant · Try again'
                }
                action={() => (p ? direct(id, 'body') : refresh(id))}
              />
            )
          })}
          {together && !pending.length && (
            <Row icon={Plus} title="New replicant" disabled={loading} action={() => setStart(true)} />
          )}
          {identity && <Row title="Scout worlds" icon={Radar} action={() => open('recon')} />}
          {identity && (
            <button className="text-link" disabled={loading} onClick={() => engage(null)}>
              <Unplug size={16} />
              {count ? 'Stop work and observe' : 'Enter observer mode'}
            </button>
          )}
        </>
      )}
    </>
  )
}

// Attention follows the local body. Interruptions invite parallel play,
// without conflating surplus guild capacity with transferable energy.
export function Impulse({ compact = false }: { compact?: boolean }) {
  const {
    own,
    state: { player: p },
    task,
    assembly,
    open,
    go,
  } = useMind()
  if (!own) return null
  const occupied = !!task || !!assembly.here.length || p.mine.solvedToday || p.refine.solvedToday
  const deficit = p.load > p.capacity
  const explore = !compact && !p.planetId && !task
  const hungry = p.capacity - p.load < 500
  const Icon = deficit || hungry ? Zap : explore ? Orbit : Waypoints
  const onClick = () =>
    deficit ? go('Chassis') : explore ? open('command') : hungry ? open('vitals') : open('replicate')
  const call = deficit ? 'Free power' : explore ? 'Find a world' : hungry ? 'Seek power' : 'Replicate'
  if (compact)
    return (
      <div className="impulse">
        <button className="row" onClick={onClick}>
          <Icon size={18} />
          <span>
            <small>
              {explore ? 'First impulse' : occupied ? 'Spare attention' : num(p.capacity - p.load) + ' W free'}
            </small>
            {call}
          </span>
          <ArrowRight size={15} />
        </button>
        <button
          title="Scout worlds"
          className="icon-button"
          aria-label="Scout worlds"
          onClick={() => open('recon')}
        >
          <Radar size={19} />
        </button>
      </div>
    )
  return (
    <>
      <Row
        title={call}
        detail={
          explore
            ? 'Establish a base and receive a ship.'
            : hungry
              ? 'Manage demand or fuel a generator.'
              : occupied
                ? 'I can work in two places at once.'
                : 'Each new body draws its own power.'
        }
        icon={Icon}
        action={onClick}
      />
      <Row
        title="Scout worlds"
        detail="Find ore, study defenses and mark a world."
        icon={Radar}
        action={() => open('recon')}
      />
    </>
  )
}
