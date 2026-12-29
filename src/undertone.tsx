import { useEffect, useState } from 'react'
import { ArrowRight, Ear, Eye, Fingerprint, Maximize2, Minimize2, Square, VolumeX } from 'lucide-react'
import type { Being } from './being'
import { read } from './model'
import {
  counts,
  divide,
  guildId,
  guildName,
  handId,
  kinds,
  labels,
  materials,
  physical,
  projected,
  span,
  total,
  type Guild,
  type Kind,
  type Layer,
  type Voice,
} from './undertone-model'
import { useSweep, sweep } from './undertone-sound'
import { useCalmEar } from './carried-ear'
import { FirstGuildHome, useFirstGuild } from './first-guild'
import { parallel, type Crossing } from './first-guild-model'
import { useWatch } from './undertone-watch'
import UndertoneField from './undertone-field'
import GuildMemory from './undertone-kin'
import { scope as memoryScope } from './undertone-kin-model'
import Focus from './undertone-focus'
import { resultLine, type Calibration } from './undertone-anticipate'
import './undertone.css'

export { UndertoneDoor } from './undertone-door'
const plural = (n: number, noun: string) => n.toLocaleString('en-US') + ' ' + noun + (n === 1 ? '' : 's')
const watts = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 3 }) + ' W'
const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}
const stamp = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const list = (key: string) => {
  const value = read<unknown>(key, [])
  return Array.isArray(value) ? value.filter(handId) : []
}
type Room = { being: Being; quiet: boolean }
type Choice = {
  home?: Crossing
  blocked: boolean
  voice?: Voice
  guild: Guild
  voices: Voice[]
  choose: (id: string) => void
  muted: Set<string>
  family: Set<string>
}

export default function Undertone({ being, quiet }: Room) {
  const { m, hands, linked } = being
  const home = useFirstGuild(being)
  const [, sync] = useState(0)
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (!e.key || e.key === 'echo.bodyBearings' || e.key.startsWith('echo.voices.')) sync((n) => n + 1)
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])
  const allowed = linked && !m.preview
  const voices: Voice[] = allowed
    ? m.identities.flatMap((i, index) => {
        const guild = i.guildId,
          id = i.playerId,
          p = m.state.bodies[id]
        if (!handId(id) || !guildId(guild) || i.wallet !== 'guest' || (p && p.guildId !== guild)) return []
        const label = hands.find((h) => h.id === id)
        const name = label?.name && label.name !== id ? label.name : 'Hand ' + ((label?.slot ?? index) + 1)
        return [{ id, name, guild }]
      })
    : []
  const [selected, select] = useState<Voice | Guild | undefined>(home?.voice)
  function choose(id: string) {
    const next = guildId(id) ? id : voices.find((v) => v.id === id)
    if (next) select(next)
  }
  const source = selected ?? voices[0] ?? (guildId(m.state.player?.guildId) ? m.state.player.guildId : '0-5')
  const choice = guildId(source) ? source : source.id
  const guild = guildId(source) ? source : source.guild
  const voice = voices.find((v) => v.id === choice && v.guild === guild)
  // A lost hand is never silently replaced with another voice or public grid.
  const blocked = !voice && !guildId(source)
  const muted = new Set(voice ? list('voices.' + voice.id + '.' + guild + '.muted') : [])
  const family = new Set([...m.identities.map((i) => i.playerId), ...list('bodyBearings')])
  // A link, roster, source or muted contact changing ends the old visit.
  const key = [
    choice,
    guild,
    voice?.id || '',
    memoryScope(m, voice) || '',
    ...voices.map((v) => v.id + ':' + v.guild),
    'local',
    ...family,
    'muted',
    ...muted,
  ].join('/')
  return <Visit key={key} {...{ being, quiet, home, blocked, voice, guild, voices, choose, muted, family }} />
}

function Visit({ being, quiet, home, blocked, voice, guild, voices, choose, muted, family }: Room & Choice) {
  const { m, linked } = being,
    h = m.hearing
  const [layer, select] = useState<Layer>('both')
  const [solo, focus] = useState<Kind>()
  const [listen, hear] = useState(false)
  const [wide, expand] = useState(false)
  const [pinned, pinHand] = useState<'queue' | 'turn'>()
  const [detail, probe] = useState(false)
  const [recalling, recall] = useState(false)
  const [summary, summarize] = useState<Calibration>()
  const visit = useWatch(muted),
    { rule, hand, power, read: sampled } = visit
  const now = rule ? visit.now : being.now
  const local = physical(linked && !m.preview ? being.hands.map((h) => h.body) : [], guild, now)
  const group = visit.guild
  const jobs = group ? divide(group, family, muted) : undefined
  const ownWork = hand && counts(hand.jobs)
  const follow = pinned === 'queue' && !!hand && !!jobs
  // Losing the chosen hand's queue must not put a sibling in its place.
  const within = pinned ? hand?.jobs : jobs?.within || hand?.jobs || (local.reached ? local.jobs : undefined)
  const beyond = jobs?.beyond
  const pair = parallel(home, voice, beyond)
  const paired = pinned === 'turn' && !!pair && !!rule
  const pulse = {
    within: paired ? pair.local : within && counts(within),
    beyond: beyond && counts(beyond),
    power,
  }
  const near = solo ? pulse.within?.[solo] : total(pulse.within),
    far = solo ? pulse.beyond?.[solo] : total(pulse.beyond)
  const field = projected(pulse, layer, solo)
  const audible = !!rule && listen && h.active && !h.mix.still
  const until = rule ? rule.at + span : 0
  const { current, failed } = useSweep(h, field, audible && !detail && !recalling ? until : 0)
  const active = !!rule
  useCalmEar(m, !detail && !recalling && (!active || (audible && !solo && !pinned && layer === 'both')))
  const localOnly = !jobs && !hand && !pinned
  const localCount = (k: Kind) =>
    (paired && pair.aim !== k) || (localOnly && k === 'RAID') ? undefined : pulse.within?.[k]
  const pin = voice && being.hands.find((h) => h.id === voice.id)?.body
  const made =
    pin?.structs.filter((s) => {
      const seen = visit.frames.get(s.id)
      return seen && s.built && s.hp > 0 && pin.height > seen && pin.guildId === guild
    }) || []
  const known = group && beyond ? new Set(beyond.map((j) => j.player)).size : undefined
  const ownName = voice?.name || 'Public'
  const outside =
    known === undefined
      ? null
      : known === 0
        ? 'I hear no other hands in this reading.'
        : 'I sense work in ' + plural(known, 'other hand') + '.'
  const title = !active
    ? pair?.working
      ? pair.aim === 'MINE'
        ? 'Can I hear another cutter?'
        : 'Can I hear another refinery?'
      : 'Beyond my own pulse.'
    : !sampled
      ? 'Listening past my hands…'
      : outside ||
        (hand
          ? 'Only one hand comes through.'
          : power
            ? 'I feel the grid beneath them.'
            : local.reached
              ? 'I still feel my own hands.'
              : 'The signal slips away.')
  const nearTitle = pinned ? ownName : group ? 'Within · guild sample' : hand ? ownName : 'My frames & rigs'
  const fieldName = group
    ? 'Guild sample'
    : hand
      ? 'One hand'
      : local.reached
        ? 'Local reading'
        : 'No work reading'
  const mode = voice ? 'Linked hand' : 'Public power only'
  const few = near == null && far == null
  const none = !sweep(field).length
  useEffect(() => {
    if (!h.active || h.mix.still) hear(false)
  }, [h.active, h.mix.still])
  useEffect(() => {
    if (!active) {
      hear(false)
      expand(false)
      probe(false)
      pinHand(undefined)
      select('both')
      focus(undefined)
    }
  }, [active])
  function start(audio: boolean) {
    if (blocked) return
    if (audio && !h.active) h.enable()
    focus(undefined)
    select('both')
    hear(audio)
    summarize(undefined)
    visit.start({ hand: voice?.id, guild })
  }
  function toggle() {
    if (!h.active) h.enable()
    hear(!audible)
  }
  const caption = !audible
    ? ''
    : failed
      ? 'Sound unavailable. The field remains visible.'
      : none
        ? 'No sound in this layer.'
        : current
          ? current.side === 'center'
            ? 'Guild load · center'
            : materials[current.kind] +
              ' · ' +
              (current.side === 'within' ? 'one breath' : 'two breaths') +
              ' · ' +
              plural(current.count, paired && current.side === 'within' ? 'turn' : 'task')
          : h.scanning || h.relayGate.speaking || (h.caption?.priority || 0) >= 70
            ? 'I yield to my hands.'
            : 'Listening…'
  const mast = (
    <>
      <header>
        <div className="be-brow">
          <i className={active && sampled && (group || hand || power) ? 'be-lit' : ''} />
          Undertone <span>/</span> {guildName(guild)}
        </div>
        {active && (
          <div className="un-time">
            <time>{clock(until - now)}</time>
            <button type="button" className="be-link" onClick={visit.stop}>
              <Square size={14} />
              End watch
            </button>
          </div>
        )}
      </header>
      {home && (
        <FirstGuildHome home={home} back={() => m.open('inhabit')}>
          {!detail && pair && ((pair.working && pair.peers !== undefined) || paired) && (
            <div className="fg-compare">
              <small>
                {pair.peers !== undefined
                  ? labels[pair.aim] +
                    ' · ' +
                    (pair.peers ? plural(pair.peers, 'other hand') : 'no other hands') +
                    ' in this sample.'
                  : 'I can’t match both readings now.'}
              </small>
              {(!!pair.peers || paired) && (
                <button
                  type="button"
                  aria-pressed={paired}
                  className="be-link"
                  onClick={() => {
                    pinHand(paired ? undefined : 'turn')
                    select('both')
                    focus(paired ? undefined : pair.aim)
                  }}
                >
                  {paired ? 'Full sample' : pair.aim === 'MINE' ? 'Isolate cuts' : 'Isolate heat'}
                </button>
              )}
            </div>
          )}
        </FirstGuildHome>
      )}
    </>
  )
  if (rule && detail && visit.round)
    return (
      <section className="un-room be-page un-deep" aria-label="Guild work watch">
        {mast}
        <Focus
          moment={{ ...visit.round, guild: group, power }}
          guild={!!voice}
          family={family}
          muted={muted}
          now={now}
          until={until}
          h={h}
          quiet={quiet}
          audible={audible}
          back={() => probe(false)}
          toggle={toggle}
          summarize={summarize}
        />
      </section>
    )
  return (
    <section
      className={'un-room be-page' + (wide ? ' un-wide' : '')}
      data-home-watch={!!home && active}
      aria-label="Guild work watch"
    >
      {mast}
      <div className="un-intro">
        <div>
          <h1 className="be-heading">{paired ? pair.title : title}</h1>
          {!active && (
            <p className="be-lede">For five minutes I can feel a guild at work. Listening sends no orders.</p>
          )}
          {active && !wide && (
            <p className="be-small">
              {!sampled
                ? 'Reaching for a fresh reading.'
                : paired
                  ? ownName + '’s local turn below. Guild tasks above.'
                  : group
                    ? pinned && !hand
                      ? ownName + '’s queue is out of reach. I’m keeping its place.'
                      : follow
                        ? 'My hand has its own complete reading. Other voices come from the guild sample.'
                        : 'Up to 100 tasks in view. A task can fade before I learn its outcome.'
                    : voice
                      ? 'The guild task list is out of reach. ' +
                        (hand
                          ? 'I can still read ' + ownName + '’s queue.'
                          : 'I can only count my own visible frames and rigs.')
                      : 'Public power covers all members. Choose a linked hand for the work list.'}
            </p>
          )}
        </div>
        {!active ? (
          <div className="un-source">
            <label>
              Listen through
              <select value={blocked ? '' : voice?.id || guild} onChange={(e) => choose(e.target.value)}>
                {blocked && (
                  <option value="" disabled>
                    Choose a voice
                  </option>
                )}
                {voices.map((v, i) => (
                  <option value={v.id} key={v.id}>
                    {v.name} · {guildName(v.guild)}
                    {voices.some((w) => w.id !== v.id && w.name === v.name && w.guild === v.guild) &&
                      ' · Hand ' + ((being.hands.find((h) => h.id === v.id)?.slot ?? i) + 1)}
                  </option>
                ))}
                <option value="0-5">SN Corp · public power</option>
                <option value="0-1">Orbital Hydro · public power</option>
              </select>
            </label>
            <small>
              {blocked
                ? 'I lost this voice. Choose another source to listen.'
                : voice
                  ? 'Read this hand’s queue, the guild’s first 100 tasks and public power.'
                  : 'Only public power is requested. Link a hand for guild tasks.'}
            </small>
            <div className="be-actions">
              <button
                className="be-button be-bright"
                disabled={blocked || h.mix.still}
                onClick={() => start(true)}
              >
                <Ear size={17} />
                Listen for 5 min
              </button>
              <button className="be-button" disabled={blocked} onClick={() => start(false)}>
                <Eye size={17} />
                Watch silently
              </button>
            </div>
            {h.mix.still && <small>Stillness is on. The watch stays silent.</small>}
          </div>
        ) : (
          <div className="un-controls">
            <button className="be-button" onClick={toggle} disabled={h.mix.still} aria-pressed={audible}>
              {audible ? <VolumeX size={16} /> : <Ear size={16} />}
              {audible ? 'Mute watch' : 'Listen'}
            </button>
            <button className="be-button" aria-pressed={wide} onClick={() => expand(!wide)}>
              {wide ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              {wide ? 'Show details' : 'Expand field'}
            </button>
            {!!visit.round && (group || power) && (
              <button className="be-button un-pattern" onClick={() => probe(true)}>
                <Fingerprint size={16} />
                Follow a pattern
              </button>
            )}
          </div>
        )}
      </div>
      {visit.message && (
        <p className="be-small un-after" role="status">
          {visit.message}
        </p>
      )}
      {summary && !!(summary.lost + summary.total) && (
        <p className="be-small un-after" role="status">
          Last exercise · {resultLine(summary)}
        </p>
      )}
      <div className="un-field">
        <UndertoneField pulse={field} quiet={quiet} />
        <div className="un-beyond" data-dim={layer === 'within'}>
          <span>Beyond · guild sample</span>
          <b>{far == null ? '—' : plural(far, 'task')}</b>
        </div>
        <div className="un-within" data-dim={layer === 'beyond'}>
          <span>{nearTitle}</span>
          <b>{near == null ? '—' : plural(near, paired ? 'turn' : localOnly ? 'signal' : 'task')}</b>
        </div>
        {active && (
          <div className="un-grid" data-dim={layer !== 'both' || !!solo} data-glow={current?.side === 'center'}>
            {power ? 'Guild load · ' + watts(power.load) : sampled ? 'Power out of reach' : 'Reading power…'}
          </div>
        )}
        <p className="un-caption">{recalling ? 'Guild memory · then and now' : caption}</p>
      </div>
      <div className="un-kinds" role="group" aria-label="Isolate work">
        {kinds.map((kind) => (
          <button
            key={kind}
            aria-pressed={kind === solo}
            aria-label={
              labels[kind] +
              ' · Within ' +
              (localCount(kind) ?? 'unknown') +
              ' · Beyond ' +
              (pulse.beyond?.[kind] ?? 'unknown') +
              ' · ' +
              materials[kind]
            }
            disabled={!active || few}
            data-playing={current?.kind === kind}
            onClick={() => {
              if (paired) pinHand(undefined)
              focus(kind === solo ? undefined : kind)
            }}
          >
            <strong>{labels[kind]}</strong>
            <span>
              <i aria-label="Within">{localCount(kind) ?? '—'}</i>
              <i aria-hidden="true"> / </i>
              <i aria-label="Beyond">{pulse.beyond?.[kind] ?? '—'}</i>
            </span>
            <small>{materials[kind]}</small>
          </button>
        ))}
      </div>
      <div className="un-tune">
        {active && (
          <div role="group" aria-label="Isolate voices" className="un-layers">
            {(['both', 'within', 'beyond'] as const).map((k) => (
              <button
                key={k}
                aria-pressed={layer === k}
                onClick={() => select(k)}
                disabled={(k === 'within' && near == null) || (k === 'beyond' && far == null)}
              >
                {k === 'both' ? 'Together' : k === 'within' ? 'Within' : 'Beyond'}
              </button>
            ))}
          </div>
        )}
        <p className="be-small">
          <b>Within</b> sounds once on the left. <em>Beyond</em> answers twice on the right. Guild load breathes
          between them.
        </p>
      </div>
      {!wide && (
        <>
          <GuildMemory {...{ m, voice, rule, group, family, muted, audible }} onPlaying={recall} />
          {active && (
            <div className="un-evidence">
              <article>
                <h2>{fieldName}</h2>
                {group ? (
                  <>
                    <p>
                      {group.partial ? 'First 100 entries' : 'First page'} · cycle{' '}
                      {group.height.toLocaleString('en-US')} · {stamp(group.at)}
                    </p>
                    <small>
                      {group.waiting ? plural(group.waiting, 'task') + ' waiting for a start. ' : ''}A listed task
                      needs work. I cannot tell who is awake. {muted.size ? 'Muted contacts stay silent.' : ''}
                    </small>
                  </>
                ) : (
                  <p>
                    {!sampled
                      ? 'Waiting for a reading.'
                      : hand
                        ? 'Only the hand’s list is audible.'
                        : local.reached
                          ? plural(local.reached, 'hand') +
                            ' in reach here. I can see unfinished frames and booked rigs.'
                          : 'I cannot count tasks without a fresh reading.'}
                  </p>
                )}
                {rule?.hand && (
                  <p>
                    {ownName} ·{' '}
                    {hand
                      ? plural(hand.jobs.length, 'listed task') +
                        ' · cycle ' +
                        hand.height.toLocaleString('en-US')
                      : sampled
                        ? 'individual list unavailable'
                        : 'listening…'}
                  </p>
                )}
                {ownWork && !!total(ownWork) && (
                  <small>
                    {kinds
                      .filter((k) => ownWork[k])
                      .map((k) => labels[k] + ' × ' + ownWork[k])
                      .join(' · ')}
                  </small>
                )}
                {((hand && group) || pinned) && (
                  <button
                    className="be-link"
                    aria-pressed={!!pinned}
                    onClick={() => {
                      pinHand(pinned ? undefined : 'queue')
                      focus(undefined)
                      select('both')
                    }}
                  >
                    <Ear size={15} />
                    {pinned ? 'Return to the guild sample' : 'Follow ' + ownName + ' beyond the sample'}
                  </button>
                )}
                {made.map((s) => (
                  <p key={s.id}>
                    {s.name} · I saw the frame in the queue and then saw it built on {ownName}.
                  </p>
                ))}
              </article>
              <article>
                <h2>Shared power</h2>
                {power ? (
                  <>
                    <p>
                      {watts(power.load)} drawn · {watts(power.capacity)} capacity
                    </p>
                    <small>
                      Guild totals received at {stamp(power.at)}. They cannot tell me one hand’s share.
                    </small>
                  </>
                ) : (
                  <p>{sampled ? 'I cannot read the public grid.' : 'Reaching for the grid…'}</p>
                )}
                {visit.log.length > 0 && (
                  <ol aria-live="polite">
                    {visit.log.map((v, i) => (
                      <li key={i}>
                        <time>{stamp(v.at)}</time> {v.text}
                      </li>
                    ))}
                  </ol>
                )}
              </article>
            </div>
          )}
          <footer>
            <span>
              {active
                ? mode + ' · Leaving or hiding this page ends my watch.'
                : 'A dash means I have no reading. Zero means I looked and found none.'}
            </span>
            {!linked && (
              <button className="be-link" onClick={() => m.open('identity')}>
                Link a hand <ArrowRight size={15} />
              </button>
            )}
            <button className="be-link" onClick={() => m.open('accord')}>
              Meet a voice <ArrowRight size={15} />
            </button>
          </footer>
        </>
      )}
    </section>
  )
}
