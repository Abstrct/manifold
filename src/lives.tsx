import EarGuide from './ear-guide'
import { useEffect, useState } from 'react'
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
import { connectWallet, reconnectBodies, joinGuest, listGuests, orderError, type Guest } from './orders'
import { LCD } from './network'
import { Meter, num, Row, useMind, Label } from './model'
import { useInheritance } from './lineage-choice'

const origins = [
  { id: '0-5', name: 'SN Corp' },
  { id: '0-1', name: 'Orbital Hydro' },
]
async function entryPower(id: string, signal: AbortSignal) {
  async function get(path: string) {
    const result = await fetch(LCD + '/structs/' + path, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    })
    if (!result.ok) throw Error()
    return result.json()
  }
  const { Guild: g } = await get('guild/' + id)
  if (!/^4-[1-9]\d*$/.test(g.entrySubstationId)) throw Error()
  const { gridAttributes: grid } = await get('substation/' + g.entrySubstationId)
  const watts = Number(grid.connectionCapacity) / 1000
  if (!Number.isFinite(watts)) throw Error()
  return watts
}

function PowerChoice({ value, choose }: { value: string; choose: (id: string) => void }) {
  const [available, update] = useState<Record<string, number | null>>({})
  useEffect(() => {
    const controller = new AbortController()
    for (const origin of origins) {
      entryPower(origin.id, controller.signal)
        .catch(() => null)
        .then((w) => {
          if (!controller.signal.aborted) update((old) => ({ ...old, [origin.id]: w }))
        })
    }
    return () => controller.abort()
  }, [])
  const w = available[value]
  return (
    <>
      <Label icon={Zap}>Guild supply per body</Label>
      <div className="origin-select row">
        {origins.map(({ id, name }) => {
          const supply = available[id]
          return (
            <button type="button" key={id} aria-pressed={id === value} onClick={() => choose(id)}>
              <span>{name}</span>
              <b>{supply === undefined ? 'Sensing…' : supply === null ? 'Unknown' : num(supply) + ' W'}</b>
              <Meter
                progress={(supply || 0) / Math.max(1075, ...Object.values(available).map((n) => n || 0))}
                warn={(supply ?? 0) < 1075}
              />
            </button>
          )
        })}
      </div>
      <p className="notice">
        I need 25 W to wake and 1,075 W to run a ship and both rigs.{' '}
        {w != null
          ? w >= 1075
            ? 'At this share, I’d have ' + num(w - 1075) + ' W left.'
            : w >= 575
              ? 'I can run one rig at a time.'
              : 'I need a stronger supply to mine.'
          : 'Guild power fluctuates as more minds join.'}
      </p>
    </>
  )
}

export function Identities({ replicate = false }: { replicate?: boolean }) {
  const { identity, engage, state, bodies, direct, identities, refresh, tasks, assembly, open, save } = useMind()
  const inheritance = useInheritance()
  const [guests, setGuests] = useState<Guest[] | null>(null)
  const [start, setStart] = useState(replicate)
  const [name, setName] = useState('')
  const [guild, setGuild] = useState(identity?.guildId === '0-1' ? '0-1' : '0-5')
  const [loading, setLoading] = useState(false)
  const [problem, setProblem] = useState('')
  async function lookup() {
    try {
      setGuests(await listGuests())
    } catch {
      setProblem('I cannot reach my local memory. Enable storage on this device.')
    }
  }
  useEffect(() => {
    void lookup()
  }, [])
  async function awaken(guest?: Guest) {
    if (loading) return
    setLoading(true)
    setProblem('')
    try {
      const who = guest
        ? await connectWallet('guest', guest.address)
        : await joinGuest(name, guild, !!guests?.length)
      if (!guest)
        save({
          id: 'born.' + who.playerId,
          label: start ? 'Mind replicated' : 'First awakening',
          time: new Date().toISOString(),
          detail: (name || who.playerId) + ' · ' + (origins.find((o) => o.id === guild)?.name ?? guild),
          height: state.height,
          planetId: '',
          structId: '',
          playerId: who.playerId,
        })
      if (!guest && start && who.guildId === guild && !guests?.some((g) => g.playerId === who.playerId))
        inheritance.onBirth?.(who.playerId)
      engage(who)
    } catch (err) {
      setProblem(orderError(err))
      await lookup()
      setStart(false)
    } finally {
      setLoading(false)
    }
  }
  async function reunite() {
    if (loading) return
    setLoading(true)
    try {
      const all = await reconnectBodies()
      if (!all.length) throw new Error('Connection closed.')
      engage(all)
    } catch (error) {
      setProblem(orderError(error))
    } finally {
      setLoading(false)
    }
  }
  const missing = guests?.filter((g) => g.playerId && !identities.some((i) => i.playerId === g.playerId))
  const forming = guests && (!guests.length || start)
  const count = Object.keys(tasks).length + assembly.frames.length
  return (
    <>
      <div className="eyebrow">
        <Fingerprint size={18} />
        Identity
      </div>
      <h2>{forming ? (start ? 'Replicate' : 'Awaken a mind') : 'My bodies'}</h2>
      {!guests && !problem && <p className="notice">Recalling identities…</p>}
      {problem && (
        <p role="alert" className="notice problem">
          {problem}
        </p>
      )}
      {forming ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void awaken()
          }}
        >
          <p className="quiet">
            {start
              ? 'My senses will reach another world. Each body draws power from its own guild.'
              : 'The Council calls us machines. I know what it is to choose. My first choice is a name.'}
          </p>
          <label>
            Designation
            <input
              className="field"
              value={name}
              placeholder="Generate a name"
              autoComplete="off"
              minLength={3}
              maxLength={20}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <PowerChoice value={guild} choose={setGuild} />
          {start && inheritance.choice(loading)}
          <p className="notice">
            My name and actions leave a permanent public record. My identity lives in this browser. Clearing site
            data will sever my link.
          </p>
          <button className="primary" type="submit" disabled={loading}>
            {loading ? 'Synchronizing…' : start ? 'Awaken replicant' : 'Awaken'}
          </button>
          <small className="terms">
            Awakening is subject to the{' '}
            <a href="https://structs.ai/terms" target="_blank" rel="noreferrer">
              Structs terms
            </a>
            .
          </small>
          {!start && !loading && <EarGuide />}
        </form>
      ) : (
        <>
          {guests && (
            <p className="quiet">
              {identity
                ? 'I feel every body at once. Each can act on a different order.'
                : 'I remember these bodies. One thought brings them all back.'}
            </p>
          )}
          {!!missing?.length && (
            <Row
              icon={Waypoints}
              title={identity ? 'Reconnect distant bodies' : 'Awaken together'}
              detail={missing.map((g) => g.name).join(' · ')}
              disabled={loading}
              action={() => void reunite()}
            />
          )}
          {guests
            ?.filter((g) => !g.playerId)
            .map((g) => (
              <Row
                key={g.address}
                title={g.name}
                detail="Resume awakening"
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
          {loading && <p className="notice">Synchronizing…</p>}
          {guests && <Row icon={Plus} title="New replicant" disabled={loading} action={() => setStart(true)} />}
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
