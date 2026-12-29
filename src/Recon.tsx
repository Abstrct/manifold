import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Boxes,
  Check,
  Eye,
  Orbit,
  Radar,
  ScanEye,
  Shield,
  Ship,
} from 'lucide-react'
import { Label, NeedIdentity, num, Readout, Row, useMind } from './model'
import { guildRead } from './orders'
import { scoutPlanet, type Planet } from './network'

// Search reports the player's stores. The planet scan measures the ore still underground.
type Contact = {
  id: string
  planet_id: string
  username: string
  tag: string
  guild_name: string
  fleet_status: string
  ore: string | number
  under_attack: number | string | boolean
}
const modes = ['Stockpiles', 'Fleet away', 'My guild'] as const
type Mode = (typeof modes)[number]
const group = 4
const batch = 100
const attacking = (c: Contact) => Number(c.under_attack) === 1
const fleet = (c: Contact) =>
  c.fleet_status === 'away' ? 'Fleet away' : c.fleet_status === 'onStation' ? 'Fleet home' : 'Fleet unknown'
const markId = (id: string) => 'recon.' + id
const name = (c: Contact) => c.username || c.id
const count = (n: number, unit: string) => n + ' ' + unit + (n === 1 ? '' : 's')

function Survey({ contact, back, next }: { contact: Contact; back: () => void; next?: () => void }) {
  const { state, watch, open, save, memories, notify } = useMind()
  const [result, setResult] = useState<Planet | null>()
  const [attempt, retry] = useState(0)
  const previous = memories.find((e) => e.id === markId(contact.planet_id))
  const [tag, setTag] = useState(previous?.label.split(' · ')[1] || (attacking(contact) ? 'Conflict' : 'Watch'))
  useEffect(() => {
    let current = true
    setResult(undefined)
    scoutPlanet(contact.planet_id)
      .then((world) => {
        if (current) setResult(world)
      })
      .catch(() => {
        if (current) setResult(null)
      })
    return () => {
      current = false
    }
  }, [contact.planet_id, attempt])

  const heading = (
    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 18, marginRight: 24 }}>
      <button className="text-link" onClick={back}>
        <ArrowLeft size={14} />
        Contacts
      </button>
      {next && (
        <button className="text-link" onClick={next}>
          Next scan
          <ArrowRight size={14} />
        </button>
      )}
    </div>
  )
  if (!result)
    return (
      <>
        {heading}
        <h2>{name(contact)}</h2>
        {result === null ? (
          <Row
            title="Try again"
            icon={Radar}
            detail="The surface signal faded."
            action={() => retry((a) => a + 1)}
          />
        ) : (
          <p role="status" className="quiet">
            Tracing the surface of {contact.planet_id}…
          </p>
        )}
      </>
    )

  const world = result
  if (world.owner !== contact.id)
    return (
      <>
        {heading}
        <h2>{world.name}</h2>
        <p className="notice">The owner has changed since my last sweep.</p>
        <Row title="Inspect world" detail={world.id} icon={Orbit} action={() => open({ planet: world.id })} />
      </>
    )
  const active = world.structs.filter((s) => s.built && s.online)
  const cannons = active.filter((s) => s.type === 19).length
  const bunkers = active.filter((s) => s.type === 18).length
  const detail = [
    world.name,
    'Sector ' + world.sector,
    name(contact),
    num(+contact.ore) + ' stored ore',
    fleet(contact),
    attacking(contact) && 'Raid reported',
    num(world.shield) + ' shield',
    count(active.length, 'active Struct'),
    count(cannons, 'cannon'),
    count(bunkers, 'bunker'),
    num(world.ore) + ' underground',
  ]
    .filter(Boolean)
    .join(' · ')
  const label = 'World · ' + tag
  const held = previous?.label === label && previous.detail === detail
  function mark() {
    save({
      id: markId(world.id),
      planetId: world.id,
      playerId: contact.id,
      structId: '',
      height: state.height,
      time: new Date().toISOString(),
      label,
      detail,
    })
    notify('I’ll remember ' + world.name + '.')
  }
  return (
    <>
      {heading}
      <div className="eyebrow">
        <Orbit size={16} />
        Sector {world.sector} · {world.id}
      </div>
      <h2>{world.name}</h2>
      <p className="quiet">
        {attacking(contact) ? 'My guild reports a raid here.' : fleet(contact) + '.'}{' '}
        {cannons
          ? 'I detect ' + count(cannons, 'active defense cannon') + '.'
          : 'No active defense cannons detected.'}
        {bunkers > 0 && ' Ore bunkers reinforce the shield.'}
      </p>
      <Readout name="Stored ore" icon={Boxes} value={num(+contact.ore)} />
      <Readout name="Underground ore" icon={Orbit} value={num(world.ore)} />
      <Readout name="Shield" icon={Shield} value={num(world.shield)} />
      <Readout name="Active Structs" value={active.length + ' / ' + world.structs.length} />
      {previous && previous.detail !== detail && (
        <details className="notice">
          <summary style={{ cursor: 'pointer', color: 'var(--hot)' }}>
            Signal changed · Compare cycle {num(previous.height)}
          </summary>
          {previous.detail}
        </details>
      )}
      <label>
        Classification
        <select className="field" value={tag} onChange={(e) => setTag(e.target.value)}>
          {['Watch', 'Stockpile', 'Stronghold', 'Conflict', 'Ally'].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <button className="primary row" onClick={mark} disabled={held}>
        {held ? <Check size={16} /> : <Bookmark size={16} />}
        {held ? 'Held in memory' : previous ? 'Update memory' : 'Mark in memory'}
      </button>
      <Row
        title={name(contact)}
        icon={Eye}
        detail={[contact.guild_name, 'Observe mind'].filter(Boolean).join(' · ')}
        action={() => watch(contact.id)}
      />
      <Row title="Inspect surface" icon={ScanEye} detail={world.id} action={() => open({ planet: world.id })} />
    </>
  )
}

export function Recon() {
  const { identity, memories, go } = useMind()
  const [mode, setMode] = useState<Mode>('Stockpiles')
  const [offset, setOffset] = useState(0)
  const [attempt, retry] = useState(0)
  const [contacts, setContacts] = useState<Contact[] | null>()
  const [focus, setFocus] = useState<number>()
  const page = Math.floor(offset / batch) + 1
  const start = offset % batch
  const marks = new Set(memories.filter((m) => m.id.startsWith('recon.')).map((m) => m.planetId))
  useEffect(() => {
    if (!identity) return
    let current = true
    setContacts(undefined)
    setFocus(undefined)
    const params = new URLSearchParams({ page: String(page) })
    if (mode === 'My guild') params.set('guild_id', identity.guildId)
    else {
      params.set('rival_guilds_only', '1')
      params.set('not_under_attack', '1')
      if (mode === 'Fleet away') params.set('fleet_away_only', '1')
      else params.set('min_ore', '1')
    }
    guildRead<Contact[]>('/player/raid/search?' + params, identity.playerId)
      .then((rows) => {
        if (current) setContacts(Array.isArray(rows) ? rows : null)
      })
      .catch(() => {
        if (current) setContacts(null)
      })
    return () => {
      current = false
    }
  }, [mode, page, attempt, identity])

  if (!identity)
    return (
      <>
        <h2>Recon</h2>
        <NeedIdentity />
      </>
    )
  if (focus !== undefined && contacts?.[focus]) {
    const contact = contacts[focus]
    const advance = () => {
      setFocus(focus + 1)
      if (focus + 1 >= start + group) setOffset(offset + group)
    }
    return (
      <Survey
        key={contact.planet_id}
        contact={contact}
        back={() => setFocus(undefined)}
        next={contacts[focus + 1] ? advance : undefined}
      />
    )
  }

  const more = contacts && (start + group < contacts.length || contacts.length === batch)
  return (
    <>
      <div className="eyebrow">
        <Radar size={17} />
        Guild intelligence
      </div>
      <h2>Recon</h2>
      <div className="tabs row" style={{ flexWrap: 'wrap', gap: '0 14px' }}>
        {modes.map((m) => (
          <button
            key={m}
            aria-pressed={m === mode}
            onClick={() => {
              setMode(m)
              setOffset(0)
            }}
          >
            {m}
          </button>
        ))}
      </div>
      <p className="notice">
        {mode === 'My guild'
          ? 'I can check on my allies and mark worlds in danger.'
          : mode === 'Fleet away'
            ? 'These rivals are away. Their surface defenses may still be active.'
            : 'I can trace rival ore stores, scan defenses and mark worlds to revisit.'}
      </p>
      <Label icon={ScanEye}>World signals</Label>
      {contacts === undefined ? (
        <p className="quiet" role="status">
          Sweeping nearby signals…
        </p>
      ) : contacts === null ? (
        <p className="notice">I lost the guild signal.</p>
      ) : !contacts.length ? (
        <p className="notice">No more worlds in this sweep.</p>
      ) : (
        contacts.slice(start, start + group).map((contact, index) => (
          <Row
            key={contact.planet_id}
            title={name(contact)}
            icon={marks.has(contact.planet_id) ? Bookmark : contact.fleet_status === 'away' ? Ship : Orbit}
            detail={[contact.tag, contact.planet_id, attacking(contact) ? 'Raid reported' : fleet(contact)]
              .filter(Boolean)
              .join(' · ')}
            action={() => setFocus(start + index)}
          >
            <small className={marks.has(contact.planet_id) ? 'online' : ''}>{num(+contact.ore)} ore</small>
          </Row>
        ))
      )}
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
        <button
          className="icon-button"
          aria-label="Previous worlds"
          disabled={!offset}
          onClick={() => setOffset(offset - group)}
        >
          <ArrowLeft size={17} />
        </button>
        <button
          className="text-link"
          style={{ marginTop: 0 }}
          disabled={contacts === undefined}
          onClick={() => {
            setOffset(0)
            retry((x) => x + 1)
          }}
        >
          <Radar size={16} />
          Sweep again
        </button>
        <button
          className="icon-button"
          aria-label="Next worlds"
          disabled={!more}
          onClick={() => setOffset(offset + group)}
        >
          <ArrowRight size={17} />
        </button>
      </div>
      {marks.size > 0 && (
        <button className="text-link" onClick={() => go('Memory')}>
          <Bookmark size={15} />
          {marks.size} marked · Memory
        </button>
      )}
    </>
  )
}
