import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Check, Plus, Shield, Unlink, X, Zap } from 'lucide-react'
import { active, usePledges } from './collective'
import { useMind } from './model'
import { control, playerId, guildId } from './accord-sensor'
import { introductions } from './accord-intro'
import { latestParcel } from './accord-inbox'
import { GiveMark, Inserted, OpenFile } from './accord-delivery'
import type { Lens } from './accord-commons'
import {
  causeNames,
  CouncilError,
  check,
  deadline,
  duration,
  enough,
  host,
  minutes,
  previewCouncil,
  sessionLength,
  type Action,
  type Cause,
  type Seat,
} from './accord-council-mark'
import { bookKey, forgetHere, lock, memory, prune, response, type Hearing } from './accord-council-book'
import {
  admit,
  answer,
  chair,
  councilHold,
  findSeat,
  offer,
  overlap,
  propose,
  readiness,
  release,
  shareable,
  take,
  taken,
  type Access,
} from './accord-council-actions'
import Chamber, { left, localTime, type Desk } from './accord-council-field'
import Common, { type Face } from './accord-council-common'
import { erase, recall } from './accord-council-echo'
import './accord-council.css'

type Props = Lens & { quiet: boolean; foreground: boolean; chooseHand: (id: string) => void }
const names: Record<Action, string> = {
  call: 'Invitation and support',
  support: 'Support',
  oppose: 'Dissent',
  withdraw: 'Withdrawal',
  close: 'Closure',
  hold: 'Hold report',
  release: 'Release report',
}
const meaning: Record<Cause, string> = {
  home: 'A home watch keeps this hand out of new sorties and automated expeditions. My Command Ship must already be home.',
  spare: 'The reserve adds 100 W to this hand’s safety margin for automation. It sends no power to another hand.',
}
const uncertainty = 'Each seat hears only the marks it receives.'
const privacy =
  'Each copy reveals all seats and guilds. I keep marks on this device and clear expired ones when I return.'
const fallback = 'I could not verify this choice. Check the hand and try again.'
const why = (e: unknown) => (e instanceof CouncilError ? e.message : fallback)
function read(mine: string) {
  try {
    return { hearing: memory(mine).hearing, issue: '' }
  } catch {
    return { hearing: undefined, issue: 'My council memory is unreadable. Check the clock and reopen Council.' }
  }
}

function Rehearsal({ foreground, quiet }: Pick<Props, 'foreground' | 'quiet'>) {
  const m = useMind()
  const [choice, choose] = useState<Desk['stance']>('missing')
  const desks: Desk[] = ['Thorn', 'Self', 'Loam'].map((id, i) => ({
    id,
    guild: '',
    n: i + 1,
    holding: false,
    stance: i === 0 ? 'support' : i === 2 ? 'oppose' : choice,
  }))
  return (
    <div className="cc-grid">
      <Chamber desks={desks} mine="Self" active={foreground} quiet={quiet} closed={false} draft={false} />
      <div className="cc-panel">
        <span className="ac-tag">Rehearsal · Three imagined hands</span>
        <h3>One empty seat.</h3>
        <p>Thorn would keep every fleet home for five minutes. Loam dissents. I can tip the balance.</p>
        <div className="cc-row">
          <button aria-pressed={choice === 'support'} onClick={() => choose('support')}>
            Support
          </button>
          <button aria-pressed={choice === 'oppose'} onClick={() => choose('oppose')}>
            Dissent
          </button>
          <button aria-pressed={choice === 'withdraw'} onClick={() => choose('withdraw')}>
            Withdraw
          </button>
        </div>
        <p role="status">
          {choice === 'support'
            ? 'Two voices agree. Each could choose a duty now.'
            : 'Two of three must support the cause.'}{' '}
          This rehearsal creates no votes or duties.
        </p>
        <button className="ac-primary" onClick={() => m.open('identity')}>
          Bring a hand into reach <ArrowRight size={16} />
        </button>
        <OpenFile />
      </div>
    </div>
  )
}

const reportNote = (voice: Hearing['voices'][number], now: number) => {
  const v = voice.report?.voice
  if (!v) return ''
  if (v.action === 'release') return 'Reports release · ' + localTime(v.at)
  const end = v.held + duration(v.proposal)
  return (end > now ? 'Reports hold until ' : 'Reported term ended ') + localTime(end)
}

export default function Council(a: Props) {
  const m = useMind()
  const { own, peer, local, linked, delivery, quiet, foreground } = a
  const now = Date.now()
  const hands = m.identities.filter((i) => control(i) && playerId(i.playerId) && guildId(i.guildId))
  const self = hands.find((i) => i.playerId === own)
  const real = !!self && linked
  const [stored, show] = useState(() => (real ? read(own) : undefined))
  const [others, set] = useState<Seat[]>([])
  const [newId, input] = useState('')
  const [cause, select] = useState<Cause>('home')
  const [term, limit] = useState<number>(5)
  const [status, say] = useState('')
  const [working, busy] = useState('')
  const [face, conduct] = useState<Face>()
  const [preferReport, prefer] = useState(false)
  const [forget, ask] = useState(false)
  const list = usePledges()
  const session = useRef<AbortController | undefined>(undefined)
  const ref = useRef({ m, delivery, foreground, own })
  ref.current = { m, delivery, foreground, own }
  const stop = () => {
    session.current?.abort()
    session.current = undefined
    busy('')
  }
  useLayoutEffect(() => {
    if (!foreground) stop()
    const hide = () => {
      if (document.hidden) stop()
    }
    window.addEventListener('pagehide', stop)
    window.addEventListener('manifold-rest', stop)
    document.addEventListener('visibilitychange', hide)
    return () => {
      stop()
      window.removeEventListener('pagehide', stop)
      window.removeEventListener('manifold-rest', stop)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [foreground, delivery])
  const refresh = () => show(read(own))
  const until = stored?.hearing && deadline(stored.hearing.proposal)
  useEffect(() => {
    if (!real) return
    function reload() {
      refresh()
      void prune(own).catch(() => {})
    }
    const notice = (e: StorageEvent) => {
      if (e.key === null || e.key === bookKey(own)) {
        ask(false)
        say('The council changed in another window.')
        reload()
      }
    }
    window.addEventListener('storage', notice)
    void prune(own).catch(() => {})
    const end = until
      ? window.setTimeout(
          () => {
            stop()
            reload()
            ask(false)
            prefer(false)
            say('The vote ended. Any duty I took keeps its own time.')
          },
          Math.max(1, until - Date.now() + 5),
        )
      : 0
    return () => {
      window.clearTimeout(end)
      window.removeEventListener('storage', notice)
    }
  }, [own, real, until])
  const incoming = useMemo(() => {
    if (delivery?.room === 'Council')
      try {
        return previewCouncil(delivery.text).voice
      } catch {
        return
      }
  }, [delivery])
  const current = () => {
    const live = ref.current
    if (live.foreground && live.delivery === delivery && live.own === own && !document.hidden && !latestParcel())
      return live.m
  }
  const here: Access = { mine: own, current }
  async function act(what: string, fn: (access: Access, signal: AbortSignal) => Promise<string>) {
    if (!real || session.current || !current()) return
    const run = new AbortController()
    session.current = run
    const access = { mine: own, current: () => (run.signal.aborted ? undefined : current()) }
    busy(what)
    say('')
    ask(false)
    try {
      const message = await fn(access, run.signal)
      if (access.current()) say(message)
    } catch (e) {
      if (access.current()) say(why(e))
    } finally {
      if (session.current === run) {
        session.current = undefined
        busy('')
        refresh()
      }
    }
  }
  if (!real) return <Rehearsal foreground={foreground} quiet={quiet} />
  const h = stored?.hearing && until && until > now ? stored.hearing : undefined
  const c = h?.proposal
  const me = h && response(h, own)
  const myHold = c && taken(list, c, own)
  const controls = list.filter((p) => councilHold(p, own) && active(p, now))
  const blocked = !!working || !foreground
  const known = [
    ...new Set([
      ...introductions(own).voices,
      ...a.book.met.filter((v) => v.own === own).map((v) => v.peer),
      ...a.book.heard.filter((v) => v.claim.to === own).map((v) => v.claim.from),
      peer,
    ]),
  ]
  const eligible = (id: string) =>
    playerId(id) && !local.includes(id) && !a.muted.includes(id) && !others.some((v) => v.id === id)
  const suggestions = known.filter(eligible).slice(0, 6)
  const reason =
    !newId || eligible(newId)
      ? ''
      : local.includes(newId)
        ? 'That hand is one of mine.'
        : a.muted.includes(newId)
          ? 'I have silenced this voice.'
          : others.some((v) => v.id === newId)
            ? 'This hand already has a seat.'
            : 'Enter a public hand number.'
  const desks: Desk[] = h
    ? h.voices.map((v, i) => {
        const mine = v.seat.id === own
        const report = v.report?.voice
        const holding = mine
          ? !!myHold && active(myHold, now)
          : !!(report?.action === 'hold' && report.at <= now && report.held + duration(h.proposal) > now)
        const released = mine ? myHold?.endedAt : report?.action === 'release' ? report.at : undefined
        const end = mine ? myHold?.expiresAt : report && report.held + duration(h.proposal)
        const ended = released && released <= now ? 'released' : end && end <= now ? 'elapsed' : undefined
        return {
          ...v.seat,
          n: i + 1,
          stance: v.stance,
          at: v.conflict?.voice.at || v.vote?.voice.at,
          holding: holding && v.stance === 'support',
          ended: v.stance === 'support' ? ended : undefined,
          note: mine
            ? holding
              ? 'I hold until ' + localTime(myHold!.expiresAt)
              : ended === 'released'
                ? 'I released at ' + localTime(released!)
                : ended === 'elapsed'
                  ? 'My term ended ' + localTime(end!)
                  : ''
            : reportNote(v, now),
        }
      })
    : Array.from({ length: Math.max(3, others.length + 1) }, (_, i) => ({
        ...(i === 0 ? { id: own, guild: self.guildId } : others[i - 1] || { id: '', guild: '' }),
        n: i + 1,
        stance: 'missing',
        holding: false,
      }))
  function add(id: string) {
    if (others.length >= 5 || !eligible(id)) return
    void act('Finding this voice…', async (a, signal) => {
      const seat = await findSeat(a, id, signal)
      check(a.current())
      set([...others, seat])
      input('')
      return id + ' · Guild ' + seat.guild
    })
  }
  function call() {
    void act('Preparing my invitation…', async (a) => {
      await propose(a, others, cause, term)
      if (a.current()) {
        set([])
        prefer(false)
      }
      return 'My invitation carries my support. Give each seat its own copy.'
    })
  }
  function respond(action: Exclude<Action, 'call'>) {
    if (!h) return
    void act('Preparing my mark…', async (a) => {
      await answer(a, h, action)
      if (a.current()) prefer(action === 'hold' || action === 'release')
      return names[action] + ' ready. Nothing leaves this device until I share it.'
    })
  }
  const isHost = c && host(c) === own
  let invalid = ''
  if (c)
    try {
      chair({ mine: own, current: () => m }, c)
    } catch (e) {
      invalid = why(e)
    }
  const voteOpen = h && !h.closed && !invalid
  const shared = voteOpen && h.passed && overlap(h, own, list, now)
  const canTake = voteOpen && h.passed && me?.stance === 'support' && !myHold
  const drafting = !h && !delivery && foreground
  let issue = '',
    remain = 0
  if (canTake || drafting)
    try {
      remain = (canTake ? offer(here, h, list, now) : readiness(here, cause, list, now)).remain
    } catch (e) {
      issue = why(e)
    }
  const reportAction: Action | undefined =
    voteOpen && me?.stance === 'support' && myHold && myHold.expiresAt > now
      ? active(myHold, now)
        ? 'hold'
        : myHold.endedAt
          ? 'release'
          : undefined
      : undefined
  const report = reportAction && me?.report?.voice.action === reportAction ? me.report : undefined
  const outgoing = preferReport && report ? report : me?.vote
  const panelTitle = c ? causeNames[c.cause] : 'Call a council.'
  return (
    <div className="cc-grid">
      <Chamber
        desks={desks}
        face={face}
        mine={own}
        active={foreground && !delivery && !invalid}
        quiet={quiet}
        closed={!!h?.closed}
        draft={!h}
        time={c && !h?.closed ? (deadline(c) - now) / sessionLength : undefined}
        shared={
          <>
            <Common
              key={own + '/' + (c?.id || '')}
              a={here}
              book={h}
              enabled={!blocked && !delivery && !invalid && !forget}
              pledges={list}
              conduct={conduct}
            />
            {shared && shared.reports ? (
              <div className="cc-together">
                <strong>
                  {shared.until ? 'Possible overlap until ' + localTime(shared.until) : 'Listening for holds'}
                </strong>
                <small>
                  {shared.local ? 'I hold here. ' : ''}
                  {shared.reports === 1
                    ? 'One other seat reports a hold.'
                    : shared.reports + ' other seats report holds.'}{' '}
                  A release may still be on its way.
                </small>
              </div>
            ) : undefined}
          </>
        }
      />
      <div className="cc-panel">
        <div className="cc-row cc-voice">
          {hands.length === 1 ? (
            <span className="ac-tag">My voice · {own}</span>
          ) : (
            <select
              aria-label="My council hand"
              disabled={blocked || !!delivery}
              value={own}
              onChange={(e) => a.chooseHand(e.target.value)}
            >
              {hands.map((i) => (
                <option key={i.playerId} value={i.playerId}>
                  {m.state.bodies[i.playerId]?.name || 'Hand'} · {i.playerId}
                </option>
              ))}
            </select>
          )}
          {!delivery && <OpenFile busy={!!working} />}
        </div>
        {(working || status || stored?.issue) && (
          <p className="cc-status" role="status">
            {working || stored?.issue || status}
          </p>
        )}
        {controls.map((p) => (
          <div className="cc-lock" key={p.id}>
            <div>
              <strong>
                {p.watts ? '100 W held here' : 'Local home watch'} · {left(p.expiresAt - now)}
              </strong>
              <small>
                Until {localTime(p.expiresAt)} · {p.id.split('.')[1].slice(0, 8)}
              </small>
            </div>
            <button
              disabled={blocked}
              onClick={() =>
                void act('Releasing…', async (a) => {
                  await release(a, p.id)
                  return 'I released my local hold. My vote is unchanged.'
                })
              }
            >
              <Unlink size={14} /> Release my hold
            </button>
          </div>
        ))}
        {delivery ? (
          <>
            <Inserted letter={delivery} discard={a.discard} />
            {incoming ? (
              <>
                <h3>{names[incoming.action]}</h3>
                <p>
                  {causeNames[incoming.proposal.cause]} · {incoming.proposal.minutes} min. Vote closes at{' '}
                  {localTime(delivery.until)}.
                </p>
                <small>
                  Named hands ·{' '}
                  {incoming.proposal.seats.map((s) => s.id + ' (guild ' + s.guild + ')').join(' · ')}
                </small>
                <button
                  className="ac-primary"
                  disabled={blocked || !!stored?.issue}
                  onClick={() =>
                    void act('Checking this voice…', async (who) => {
                      await admit(who, delivery.text)
                      if (who.current()) a.discard()
                      return names[incoming.action] + ' received from ' + delivery.peer + '.'
                    })
                  }
                >
                  Read council mark
                </button>
                <small>I check the sender’s public identity. I decide how to vote later. {privacy}</small>
              </>
            ) : (
              <p>This mark has faded.</p>
            )}
          </>
        ) : !c || !h || !me ? (
          <>
            <h3>{panelTitle}</h3>
            <p>
              Invite two to five other hands. Any guild. The invitation counts as my support. Voting stays open
              for 15 minutes.
            </p>
            <div className="cc-row" role="group" aria-label="Common cause">
              <button disabled={blocked} aria-pressed={cause === 'home'} onClick={() => select('home')}>
                <Shield size={15} /> Home watch
              </button>
              <button disabled={blocked} aria-pressed={cause === 'spare'} onClick={() => select('spare')}>
                <Zap size={15} /> 100 W reserve
              </button>
            </div>
            <div className="cc-row cc-terms" role="group" aria-label="Optional individual term">
              {minutes.map((n) => (
                <button key={n} aria-pressed={term === n} onClick={() => limit(n)} disabled={blocked}>
                  {n} min
                </button>
              ))}
            </div>
            <small>{meaning[cause]} Each duty is optional.</small>
            <small className="cc-cost">
              {issue || 'Ready now · ' + remain + ' W would remain above my reserve.'}
            </small>
            {others.length > 0 && (
              <div className="cc-row">
                {others.map((v) => (
                  <button
                    key={v.id}
                    disabled={blocked}
                    aria-label={'Remove ' + v.id}
                    onClick={() => set(others.filter((s) => s.id !== v.id))}
                  >
                    {v.id} <X size={13} />
                  </button>
                ))}
              </div>
            )}
            {others.length < 5 && (
              <>
                <div>
                  <label htmlFor="cc-public">Other hands · {others.length} of 5 seats named</label>
                  <div className="cc-row cc-input">
                    <span>1-</span>
                    <input
                      id="cc-public"
                      value={newId.slice(2)}
                      autoComplete="off"
                      maxLength={21}
                      placeholder="Hand number"
                      inputMode="numeric"
                      onChange={(e) => {
                        const id = e.target.value
                        if (/^\d{0,19}$/.test(id)) input(id ? '1-' + id : '')
                        else if (/^1-\d{0,19}$/.test(id)) input(id)
                        else input('')
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && eligible(newId)) add(newId)
                      }}
                      disabled={blocked}
                      aria-label="Public council hand"
                    />
                    <button disabled={blocked || !eligible(newId)} onClick={() => add(newId)}>
                      <Plus size={15} /> Add seat
                    </button>
                  </div>
                  {reason && <small role="status">{reason}</small>}
                </div>
                {suggestions.length > 0 && (
                  <div className="cc-row cc-suggestions">
                    <small>From Accord</small>
                    {suggestions.map((id) => (
                      <button key={id} disabled={blocked} onClick={() => add(id)}>
                        {id}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
            <button
              className="ac-primary"
              disabled={
                blocked ||
                !!stored?.issue ||
                others.length < 2 ||
                !others.every((v) => !local.includes(v.id) && !a.muted.includes(v.id))
              }
              onClick={call}
            >
              Propose and support <ArrowRight size={16} />
            </button>
            <small>
              {enough(desks.length)} of {desks.length} must agree. {privacy}
            </small>
          </>
        ) : (
          <>
            <div className="cc-date">
              Council {c.id.slice(0, 8)} · {h.closed ? 'Closed' : left(deadline(c) - now) + ' left'}
            </div>
            <h3>
              {panelTitle} · {c.minutes} min
            </h3>
            <p>
              {h.closed
                ? 'The chair closed this council.'
                : h.passed
                  ? 'A majority here. Each supporter can choose a duty.'
                  : 'We need ' + h.quorum + ' of ' + desks.length + ' to support this cause.'}{' '}
              {uncertainty}
            </p>
            <small>
              {localTime(c.created)} – {localTime(deadline(c))} · local time. {meaning[c.cause]}
            </small>
            {invalid && <p role="alert">{invalid}</p>}
            {voteOpen && me.stance === 'missing' && (
              <>
                <div className="cc-row">
                  <button className="ac-primary" disabled={blocked} onClick={() => respond('support')}>
                    <Check size={15} /> Support
                  </button>
                  <button disabled={blocked} onClick={() => respond('oppose')}>
                    Dissent
                  </button>
                </div>
                <small>One vote. I can withdraw it later. No duty starts when I vote.</small>
              </>
            )}
            {canTake && (
              <div className="cc-choice">
                <button
                  className="ac-primary"
                  disabled={blocked || !!issue}
                  onClick={() =>
                    void act('Checking the supporting voices…', async (a) => {
                      const p = await take(a, h)
                      return 'Duty taken on this device until ' + localTime(p.expiresAt) + '.'
                    })
                  }
                >
                  {c.cause === 'home' ? 'Hold my fleet home' : 'Reserve 100 W'} · {c.minutes} min
                </button>
                {issue ? (
                  <div className="cc-row">
                    <small>{issue}</small>
                    <button disabled={blocked} onClick={() => m.refresh(own)}>
                      Refresh hand
                    </button>
                  </div>
                ) : (
                  <small>
                    {remain} W free above my reserve after this. One local hold, independent of later votes. I can
                    release it early.
                  </small>
                )}
              </div>
            )}
            {myHold && !active(myHold, now) && (
              <small>
                My duty ended at {localTime(myHold.endedAt || myHold.expiresAt)}. I can take this duty once.
              </small>
            )}
            {reportAction && !report && (
              <button disabled={blocked} onClick={() => respond(reportAction)}>
                {reportAction === 'hold' ? 'Prepare hold report' : 'Prepare release report'}
              </button>
            )}
            {outgoing && !invalid && (!h.closed || isHost) && (
              <div className="cc-share">
                {report ? (
                  <div className="cc-row">
                    <button disabled={blocked} aria-pressed={!preferReport} onClick={() => prefer(false)}>
                      {names[me.vote!.voice.action]}
                    </button>
                    <button disabled={blocked} aria-pressed={preferReport} onClick={() => prefer(true)}>
                      {names[report.voice.action]}
                    </button>
                  </div>
                ) : (
                  <span className="ac-tag">My mark · {names[outgoing.voice.action]}</span>
                )}
                <GiveMark
                  key={outgoing.raw}
                  text={outgoing.raw}
                  until={deadline(c)}
                  available={() => !session.current && shareable(here, outgoing)}
                />
                <small>
                  Share my mark with each named hand privately. Read the invitation first, then votes, then
                  reports. Reports are that hand’s word.
                </small>
              </div>
            )}
            <div className="cc-row">
              {voteOpen && me.stance !== 'withdraw' && (
                <button disabled={blocked} onClick={() => respond(isHost ? 'close' : 'withdraw')}>
                  {isHost ? 'Close council' : me.stance === 'missing' ? 'Withdraw my seat' : 'Withdraw my vote'}
                </button>
              )}
              {!forget ? (
                <button disabled={blocked} className="ac-soft" onClick={() => ask(true)}>
                  Forget here
                </button>
              ) : (
                <>
                  <small>
                    Erase this council and decline its marks here. Copies already given out remain readable. My
                    local duties keep their own time. A memory kept from this meeting will fade here.
                  </small>
                  <button
                    disabled={blocked}
                    onClick={() =>
                      void act('Forgetting…', async (a) => {
                        const cleared = await lock(own, () => {
                          check(a.current())
                          forgetHere(own, c.id)
                          return recall(own)?.made !== c.created || erase(own, c.created)
                        })
                        return cleared
                          ? 'I forgot this council here.'
                          : 'The council is gone. I could not erase its memory. Try Erase memory.'
                      })
                    }
                  >
                    Forget this council
                  </button>
                  <button disabled={blocked} className="ac-soft" onClick={() => ask(false)}>
                    Keep
                  </button>
                </>
              )}
            </div>
            <small>
              Closing or withdrawing is final here. Share the new mark so others know. Duties continue until
              released or expired.
            </small>
          </>
        )}
      </div>
    </div>
  )
}
