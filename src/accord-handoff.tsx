import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, X, Unlink } from 'lucide-react'
import { useMind, read } from './model'
import { control, guildId, playerId } from './accord-sensor'
import { meet, introduce, introductions, awaiting, closeIntro, type Hello } from './accord-intro'
import { latestParcel, type Parcel } from './accord-inbox'
import { OpenFile, GiveMark } from './accord-delivery'
import { words } from './accord-light-mark'
import { inspect, type Letter } from './accord-transfer'
import type { Identity } from './orders/protocol'

// Preserve the chosen actor across parcels without keeping a signer or
// granting the next available hand permission to speak in its place.
export type MeetVoice = Readonly<Pick<Identity, 'playerId' | 'address' | 'guildId'>>
export const meetVoice = ({ playerId, address, guildId }: Identity): MeetVoice => ({ playerId, address, guildId })

type Props = {
  own: string
  choice?: MeetVoice
  pick: (voice: MeetVoice) => void
  local: string[]
  now: number
  parcel: Parcel | null
  close: () => void
  signal: (id: string, peer: string) => void
  place: (letter: Letter) => void
}
type Prepared = Awaited<ReturnType<typeof introduce>>
const clock = (t: number, now: number) => {
  const s = Math.max(0, Math.ceil((t - now) / 1000))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' left'
}
function quiet(mine: string, guild: string, other: string) {
  const voices = read<unknown>('voices.' + mine + '.' + guild + '.muted', [])
  return !Array.isArray(voices) || voices.includes(other)
}
function Threshold({ across, met }: { across: boolean; met: boolean }) {
  return (
    <svg className="ac-threshold" viewBox="0 0 400 106" fill="none" aria-hidden>
      {[-1, 1].map((d) => {
        const cx = 200 + (across ? 92 : 111) * d
        return (
          <g key={d} stroke={d < 0 ? '#8ce8db' : '#ffb980'} strokeWidth=".9">
            {[11, 17, 22, 25, 27, 32, 47].map((r, i) => (
              <ellipse
                key={r}
                cx={cx}
                cy="53"
                rx={r * (i < 2 ? 1 : 1.9)}
                ry={r}
                opacity={0.77 - i * 0.096}
                strokeDasharray={i % 2 ? '1.5 3' : ''}
              />
            ))}
            {Array.from({ length: 11 }, (_, i) => (
              <path
                key={i}
                opacity={0.54 - Math.abs(5 - i) * 0.068}
                d={
                  'M' +
                  cx +
                  ',53 C' +
                  (cx - d * 48) +
                  ',' +
                  (-28 + i * 16) +
                  ' ' +
                  (200 + 40 * d) +
                  ',' +
                  (122 - i * 13) +
                  ' ' +
                  (200 + (met ? 0 : across ? 6 : 21) * d) +
                  ',' +
                  (met ? 53 : 38 + 3 * i)
                }
              />
            ))}
            <circle cx={cx} cy="53" r="3" fill="currentColor" />
          </g>
        )
      })}
      {met && <circle cx="200" cy="53" r="4" fill="#fff8dd" />}
    </svg>
  )
}

export default function Handoff({ own, choice, pick, local, now, parcel, close, signal, place }: Props) {
  const m = useMind()
  const preview = useMemo(() => {
    if (parcel)
      try {
        return inspect(parcel.raw)
      } catch {
        return
      }
  }, [parcel])
  const [status, say] = useState('')
  const [busy, wait] = useState(false)
  const [known, remember] = useState<Hello>()
  const [prepared, give] = useState<Prepared>()
  const hands =
    m.preview || !m.identity
      ? []
      : m.identities.filter((i) => control(i) && !!i.address && playerId(i.playerId) && guildId(i.guildId))
  const seats = preview?.council?.seats
  const hereSeats = seats?.filter((s) => local.includes(s.id))
  const directed = hereSeats ? hereSeats[0]?.id || '' : preview && preview.to !== '-' ? preview.to : ''
  const selectable = !directed && !seats
  const target = directed || (selectable ? choice?.playerId || own : '')
  const matches = hands.filter((i) => i.playerId === target)
  const candidate = matches.length === 1 ? matches[0] : undefined
  const changed =
    choice?.playerId === target &&
    candidate &&
    (candidate.address !== choice.address || candidate.guildId !== choice.guildId)
  const actor = changed ? undefined : candidate
  const mine = actor?.playerId || ''
  const turn = useMemo(() => Symbol(), [mine, actor?.address, actor?.guildId])
  const localName = (id: string) => {
    const name = m.state.bodies[id]?.name?.trim()
    return name && name !== id ? name : ''
  }
  const voiceName = (id: string) => {
    const name = localName(id)
    if (!name) return 'Hand · ' + id
    return hands.some((i) => i.playerId !== id && localName(i.playerId) === name) ? name + ' · ' + id : name
  }
  const other = preview?.from || ''
  const hidden = !!other && (other === mine || local.includes(other))
  const misplaced = !!hereSeats && (hereSeats.length !== 1 || actor?.guildId !== hereSeats[0].guild)
  const silenced =
    !!actor &&
    !!other &&
    (quiet(mine, actor.guildId, other) || seats?.some((s) => s.id !== mine && quiet(mine, actor.guildId, s.id)))
  const open = actor && introductions(mine).open
  const eligible = actor && preview && preview.until > now && !hidden && !silenced && !misplaced
  const localReply = preview?.hello && directed && awaiting(mine, preview.hello)
  const available = (out: Prepared) =>
    !!actor &&
    mine === out.c.from &&
    actor.guildId === out.c.guild &&
    out.c.until > Date.now() &&
    (out.c.to === '-'
      ? awaiting(mine, out.c)
      : !quiet(mine, actor.guildId, out.c.to) && !local.includes(out.c.to))
  const ready = prepared && available(prepared) ? prepared : null
  const mounted = useRef(true)
  const heading = useRef<HTMLHeadingElement>(null)
  const current = useRef({ actor, local, turn })
  useLayoutEffect(() => {
    current.current = { actor, local, turn }
    if (selectable && actor && !choice) pick(meetVoice(actor))
  })
  useLayoutEffect(() => {
    remember(undefined)
    give(undefined)
    say('')
  }, [turn])
  useLayoutEffect(() => {
    mounted.current = true
    heading.current?.focus()
    return () => {
      mounted.current = false
    }
  }, [])
  function here() {
    const fresh = current.current.actor
    if (
      !actor ||
      !mounted.current ||
      document.hidden ||
      latestParcel() !== parcel ||
      current.current.turn !== turn ||
      fresh?.address !== actor.address ||
      fresh.playerId !== mine ||
      fresh.guildId !== actor.guildId
    )
      return false
    const prior = read<unknown>('bodyBearings', [])
    return (
      !other ||
      (!current.current.local.includes(other) &&
        Array.isArray(prior) &&
        !prior.includes(other) &&
        other !== mine &&
        !quiet(mine, actor.guildId, other))
    )
  }
  async function act(action: 'read' | 'offer' | 'answer') {
    if (!actor || busy || !here()) return
    wait(true)
    say('')
    try {
      if (action === 'read') {
        if (!parcel || !preview?.hello || !eligible) return
        const who = await meet(parcel.raw, actor, here)
        if (here()) remember(who)
      } else {
        if (action === 'answer' && (!known || known.to !== '-')) return
        const out = await introduce(actor, here, action === 'answer' ? known : undefined)
        if (here()) give(out)
      }
    } catch {
      if (mounted.current && current.current.turn === turn)
        say(
          action === 'read'
            ? 'I could not verify this voice. Check the time and which hand the answer was meant for.'
            : 'I could not prepare this introduction. Check this hand and its memory.',
        )
    } finally {
      if (mounted.current) wait(false)
    }
  }
  function route() {
    if (!parcel || !preview || preview.until <= Date.now() || !here() || !eligible) return
    if (preview.room === 'Hunt') m.open('predation')
    else if (preview.room !== 'Meet') {
      place({
        room: preview.room,
        serial: parcel.serial,
        text: parcel.raw,
        peer: other,
        mine,
        until: preview.until,
        light: parcel.light,
      })
    }
  }
  const talk = () => {
    if (known && here()) signal(mine, known.from)
  }
  const blocked =
    !preview || preview.until <= now
      ? 'This mark is unreadable or its time has passed.'
      : directed && changed
        ? 'This hand has changed. Discard this mark and choose the hand again in Meet.'
        : misplaced
          ? 'This council needs exactly one of its named hands in reach, in the same guild as on the invitation.'
          : hidden
            ? 'That voice belongs to one of my own hands.'
            : silenced
              ? seats
                ? 'I have silenced a voice in this council.'
                : 'I have silenced this voice.'
              : directed && !actor
                ? 'Only ' + directed + ' can use this mark.'
                : preview.hello && directed && !known && !localReply
                  ? 'This answer has no open invitation on this device.'
                  : ''
  return (
    <section className="ac-handoff" aria-label="Meet another mind">
      <div className="ac-line">
        <span className="ac-tag">{parcel ? 'Beyond · incoming' : 'Within · introductions'}</span>
        <button onClick={close}>
          <X size={15} />
          {parcel && !known ? 'Discard mark' : 'Close'}
        </button>
      </div>
      <Threshold across={!!preview} met={!!known} />
      <h3 ref={heading} tabIndex={-1}>
        {parcel
          ? known
            ? 'I know how to find you.'
            : (preview?.title ?? 'The signal faded.')
          : 'Meet another mind.'}
      </h3>
      {preview && (
        <div className="ac-address">
          {parcel?.light ? (
            <details>
              <summary>
                {words(parcel.raw).call} · {clock(preview.until, now)}
              </summary>
              {preview.from} → {seats ? 'Council of ' + seats.length : directed || 'one friend'}
            </details>
          ) : (
            <>
              {preview.from} → {seats ? 'Council of ' + seats.length : directed || 'one friend'} ·{' '}
              {clock(preview.until, now)}
            </>
          )}
        </div>
      )}
      {selectable &&
        !known &&
        hands.length > 0 &&
        (hands.length > 1 || !actor ? (
          <>
            <label>
              My voice
              <select
                value={mine}
                disabled={busy}
                onChange={(e) => {
                  const selected = hands.find((i) => i.playerId === e.target.value)
                  if (selected && !busy) pick(meetVoice(selected))
                }}
              >
                {!actor && (
                  <option value="" disabled>
                    Choose a hand
                  </option>
                )}
                {hands.map((i) => (
                  <option key={i.playerId} value={i.playerId}>
                    {voiceName(i.playerId)}
                  </option>
                ))}
              </select>
            </label>
            {actor ? (
              <details className="ac-address">
                <summary>Public hand</summary>
                {mine}
              </details>
            ) : (
              <p role="status">My chosen voice changed or left reach. Choose a hand to continue.</p>
            )}
          </>
        ) : (
          <details className="ac-address">
            <summary>My voice · {localName(mine) || 'One hand'}</summary>
            {mine}
          </details>
        ))}
      {actor && (known || directed) && hands.length > 1 && (
        <div className="ac-tag">My voice · {voiceName(mine)}</div>
      )}
      {parcel ? (
        known ? (
          <>
            <p>
              I remember {parcel.light ? 'this voice' : known.from} in Circle. Familiarity comes from what we do
              together. We can hear each other in Signal.
            </p>
            {known.to === '-' && known.until > now && !ready && (
              <>
                <p>Give them my answer so they can find me too. It reveals my public identity and guild.</p>
                <button className="ac-primary" disabled={busy || !eligible} onClick={() => void act('answer')}>
                  Prepare my answer
                </button>
              </>
            )}
            {ready && (
              <GiveMark text={ready.text} until={ready.c.until} available={() => here() && available(ready)} />
            )}
            <button onClick={talk} disabled={!actor || hidden || silenced || busy}>
              Open Signal together <ArrowRight size={15} />
            </button>
          </>
        ) : blocked ? (
          <p>{blocked}</p>
        ) : (
          preview &&
          actor && (
            <>
              <p>
                {preview.room === 'Meet'
                  ? 'I can check their public identity and keep this voice in Circle. We each choose what happens next.'
                  : preview.room === 'Council'
                    ? (parcel.light ? 'I have a seat here. ' : 'My seat is ' + mine + '. ') +
                      'Place this mark, then choose Read to check the sender. I still choose how to answer.'
                    : preview.room === 'Hunt'
                      ? 'The challenge is unverified. In Hunt, choose this hand and insert the invitation. Fighting takes a separate choice.'
                      : 'I can put this mark beside the right pair. Choose Read there to check their public identity.'}
              </p>
              <button
                className="ac-primary"
                disabled={busy || !eligible}
                onClick={preview.room === 'Meet' ? () => void act('read') : route}
              >
                {preview.room === 'Meet'
                  ? 'Check and remember'
                  : preview.room === 'Hunt'
                    ? 'Open Hunt'
                    : 'Place in ' + preview.room}
                <ArrowRight size={15} />
              </button>
              <small>No ship moves. No answer leaves this device.</small>
            </>
          )
        )
      ) : (
        <>
          <p>
            A friend can find this hand even across guilds. A ten-minute introduction carries only my public
            identity, guild, timing and proof of origin.
          </p>
          {actor &&
            (open ? (
              <>
                <div className="ac-address">Waiting for one answer · {clock(open.until, now)}</div>
                {ready && (
                  <GiveMark
                    text={ready.text}
                    until={ready.c.until}
                    available={() => here() && available(ready)}
                  />
                )}
                <button
                  disabled={busy}
                  onClick={() => {
                    if (!here()) return
                    try {
                      closeIntro(mine, open.id)
                      give(undefined)
                      say('I closed this invitation here. Copies can still be read.')
                    } catch {
                      say('I could not close that invitation here.')
                    }
                  }}
                >
                  <Unlink size={15} /> Stop accepting answers
                </button>
                <small>Closing here cannot erase copies already shared.</small>
              </>
            ) : (
              <button className="ac-primary" disabled={busy} onClick={() => void act('offer')}>
                Prepare introduction
              </button>
            ))}
          <div className="ac-open">
            <OpenFile busy={busy} />
            <small>
              Receive a friend’s light or open their file. I will show where it belongs before using it.
            </small>
          </div>
        </>
      )}
      {!actor && !changed && (!selectable || !hands.length) && (!parcel || !!preview) && (
        <>
          <p>Link {directed || 'a hand'} and return to Accord in this tab.</p>
          <button onClick={() => m.open('identity')}>
            Link a hand <ArrowRight size={15} />
          </button>
        </>
      )}
      {(status || busy) && <small role="status">{busy ? 'Listening…' : status}</small>}
    </section>
  )
}
