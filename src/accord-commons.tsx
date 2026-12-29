import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, ArrowRight, Check, Copy, Shield, Radio, Unlink, Zap } from 'lucide-react'
import { num, useMind, type Mind } from './model'
import {
  active,
  dutyFor,
  pledge,
  readPledges,
  releasePledge,
  reserveFor,
  roles,
  usePledges,
  type Pledge,
} from './collective'
import { control, current, playerId, ready, type Pair } from './accord-sensor'
import {
  alive,
  forPeer,
  promise,
  recipient,
  sealPromise,
  sealWarning,
  terms,
  verify,
  warning,
  type Claim,
} from './accord-seal'
import {
  accept,
  forget,
  readLedger,
  relation,
  matched,
  jointWindow,
  type Ledger,
  type Note,
} from './accord-memory'
import { market, estimate, decimal, label } from './accord-market'
import { forecast } from './energy-path'
import { visibleMark, signedMark } from './accord-envelope'
import { GiveMark, Inserted } from './accord-delivery'
import { ReceiveLight } from './accord-light'
import { introductions, forgetIntro } from './accord-intro'
import type { Letter } from './accord-transfer'

export type Lens = {
  own: string
  peer: string
  now: number
  pair: Pair | null
  linked: boolean
  local: string[]
  muted: string[]
  book: Ledger
  save: (b: Ledger) => boolean
  select: (id: string) => void
  delivery?: Letter
  discard: () => void
}
const minutes = (expires: number, now: number) => Math.max(0, Math.ceil((expires - now) / 60000)) + ' min'
export const familiarity = (word: string) => (word === 'Unknown' ? 'Unfamiliar' : word)
const count = (n: number, noun: string) => n + ' ' + noun + (n === 1 ? '' : 's')
const title = (c: Claim) =>
  c.kind === 'reserve'
    ? num(c.watts) + ' W held'
    : c.kind === 'guard'
      ? 'Fleet at home'
      : c.kind === 'visitor'
        ? 'Visitor at ' + c.site
        : 'Power short at ' + c.site

function Report({ n, now }: { n: Note; now: number }) {
  const c = n.claim
  return (
    <div className="ac-line">
      <div>
        <b>
          {c.ended ? 'Released · ' : ''}
          {title(c)}
        </b>
        <small>
          {promise(c) ? 'Promise' : 'Warning'} ·{' '}
          {c.ended ? 'ended early' : alive(c, now) ? minutes(c.expires, now) + ' left' : 'expired'}
        </small>
      </div>
      <div>
        {n.first ? (
          <>
            <b>
              {n.matches} matching · {n.misses} different
            </b>
            <small>
              {matched(n) ? 'Repeated matches' : 'Separate readings'} · {Math.round((n.last - n.first) / 1000)} s
              apart
            </small>
          </>
        ) : (
          <small>Unobserved</small>
        )}
      </div>
    </div>
  )
}

function capacity(m: Mind, a: Lens, now: number) {
  const p = ready(m, a.own, now),
    pair = a.pair
  if (
    !a.linked ||
    !p ||
    !pair ||
    !current(pair, now) ||
    pair.near.id !== p.id ||
    pair.near.guild !== p.guildId ||
    pair.far.id !== a.peer ||
    a.local.includes(a.peer) ||
    a.muted.includes(a.peer) ||
    m.tasks[a.own] ||
    m.sortie.activeId === a.own ||
    m.assembly.frames.some((f) => f.owner.id === a.own)
  )
    return
  const base = Math.max(
    25,
    m.conductor.options.reserve,
    m.duties.plans[a.own]?.enabled ? m.duties.plans[a.own].reserve : 0,
  )
  const supply = pair.near.margin
  if (supply === null || !Number.isFinite(base)) return
  const spare = Math.floor(Math.min(supply, p.capacity - p.load) - base)
  const home =
    p.fleetStatus === 'onStation' &&
    p.fleetLocation === p.planetId &&
    pair.near.fleetHome === true &&
    pair.near.fleet === p.fleetId &&
    pair.near.world === p.planetId &&
    !!pair.near.contact
  return { p, spare, base, home }
}
type Prepared = Awaited<ReturnType<typeof sealPromise>>

export function Promises(a: Lens) {
  const m = useMind(),
    { own, peer, pair, now } = a
  const owner = a.linked ? m.identities.find((i) => i.playerId === own) : undefined
  const allowed =
    !!owner && control(owner) && !a.muted.includes(peer) && !a.local.includes(peer) && playerId(peer)
  const list = usePledges()
  const [power, choose] = useState(true),
    [watts, amount] = useState('100'),
    [duration, term] = useState(5)
  const [code, draft] = useState<Prepared>(),
    [received, entry] = useState('')
  const [busy, wait] = useState(false),
    [feedback, say] = useState('')
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const source = capacity(m, a, now)
  const free = source ? source.spare - reserveFor(list, own, now) : 0
  const commitment = power ? Number(watts) : 0
  const ownList = list.filter((p) => allowed && p.playerId === own && recipient(p) === peer && p.expiresAt > now)
  const openCode =
    code &&
    allowed &&
    code.c.expires > now &&
    (!promise(code.c) || ownList.some((p) => p.id === code.c.id && (p.endedAt ?? 0) === code.c.ended))
      ? code
      : null
  const reports = allowed ? relation(a.book, own, peer).heard : []
  const fromFriend = a.delivery?.text ?? received
  function canCopy(c: Claim) {
    return (
      c.expires > Date.now() &&
      (!promise(c) ||
        readPledges().some(
          (p) => p.playerId === own && recipient(p) === peer && p.id === c.id && (p.endedAt ?? 0) === c.ended,
        ))
    )
  }
  useEffect(() => {
    if (a.delivery) {
      entry('')
      say('')
    }
  }, [a.delivery])
  const possible =
    !!source &&
    (power
      ? /^[1-9]\d{0,6}$/.test(watts) && commitment <= Math.min(free, 1000000)
      : source.home && !dutyFor(list, own, now))
  const after = free - commitment
  function keep() {
    const t = Date.now(),
      fresh = capacity(m, a, t)
    if (!possible || !allowed || !fresh || (!power && !fresh.home) || !terms.includes(duration))
      return say('I need a fresh reading.')
    const p: Pledge = {
      id: crypto.randomUUID(),
      target: forPeer(peer),
      playerId: own,
      guildId: fresh.p.guildId,
      role: roles[power ? 0 : 1],
      watts: commitment,
      createdAt: t,
      expiresAt: t + duration * 60000,
      rehearsal: false,
    }
    const result = pledge(p, fresh.spare)
    draft(undefined)
    say(result || 'I am keeping this here. Prepare a mark to tell them.')
  }
  async function prepare(task: () => Promise<Prepared>) {
    if (!allowed || busy) return
    wait(true)
    say('')
    draft(undefined)
    try {
      const result = await task()
      if (mounted.current) draft(result)
    } catch {
      if (mounted.current) say('I lost the reading. No mark was made.')
    } finally {
      if (mounted.current) wait(false)
    }
  }
  async function receive() {
    if (!allowed || busy) return
    wait(true)
    say('')
    try {
      const c = await verify(signedMark(fromFriend), own, peer, [...a.local, ...a.muted])
      if (!mounted.current) return
      const next = accept(readLedger(), c, Date.now())
      if (!next) return say('I already hold this mark, or my memory of live promises is full.')
      if (!a.save(next)) return say('This device could not keep the mark.')
      entry('')
      a.discard()
      say(
        c.ended
          ? 'They released a promise.'
          : 'Their mark is genuine. I will compare it with what I can sense here.',
      )
    } catch {
      if (mounted.current) say('I cannot place this mark. Check the pair, its age and their identity.')
    } finally {
      if (mounted.current) wait(false)
    }
  }
  const alerts =
    pair && ready(m, own, now) ? (['strain', 'visitor'] as const).filter((k) => warning(k, pair, now)) : []
  return (
    <>
      <div className="ac-split">
        <section>
          <div className="ac-tag">Within · {own}</div>
          <h3>What I can hold</h3>
          <div className="ac-actions">
            <button aria-pressed={power} onClick={() => choose(true)}>
              <Zap size={15} />
              Power
            </button>
            <button aria-pressed={!power} onClick={() => choose(false)}>
              <Shield size={15} />
              Fleet at home
            </button>
          </div>
          <div className="ac-inputs">
            {power && (
              <label>
                Watts to reserve
                <input
                  value={watts}
                  onChange={(e) => amount(e.target.value)}
                  type="text"
                  inputMode="numeric"
                  maxLength={7}
                />
              </label>
            )}
            <label>
              From now
              <select value={duration} onChange={(e) => term(Number(e.target.value))}>
                {terms.map((t) => (
                  <option key={t} value={t}>
                    {t} min
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p>
            {!allowed
              ? 'I need a linked hand and an unmuted player beyond it.'
              : !source
                ? 'I need a fresh power reading and a free hand.'
                : power
                  ? num(free) +
                    ' W free after my ' +
                    num(source.base) +
                    ' W buffer and existing promises. ' +
                    (possible ? num(after) + ' W would remain for growth.' : 'Choose a whole amount I can hold.')
                  : !source.home
                    ? 'I need a live Command Ship at home.'
                    : 'My next automatic departure will wait. No ship is sent.'}
          </p>
          <button
            className="ac-primary"
            disabled={!allowed || busy || !possible || ownList.some((p) => active(p, now) && !!p.watts === power)}
            onClick={keep}
          >
            Keep this promise
          </button>
          <small>My automation respects this hold on this device. No power changes hands.</small>
          {ownList.map((p) => (
            <div className="ac-vow" key={p.id}>
              <b>
                {p.endedAt ? 'Released' : p.watts ? num(p.watts) + ' W held' : 'Home watch'} ·{' '}
                {minutes(p.expiresAt, now)} {p.endedAt ? 'to share' : 'left'}
              </b>
              <div className="ac-actions">
                {owner && (
                  <button
                    disabled={busy || !allowed}
                    onClick={() => prepare(() => sealPromise(owner, p.id, peer))}
                  >
                    Prepare {p.endedAt ? 'release' : 'mark'}
                  </button>
                )}
                {active(p, now) && (
                  <button
                    onClick={() => {
                      draft(undefined)
                      say(
                        releasePledge(p.id)
                          ? 'Released here. Give them a release mark or their copy lasts until expiry.'
                          : 'The hold remains.',
                      )
                    }}
                  >
                    Release
                  </button>
                )}
              </div>
            </div>
          ))}
          {alerts.map((k) => (
            <button
              key={k}
              disabled={!allowed || busy}
              onClick={() => prepare(() => sealWarning(owner!, pair!, k))}
            >
              Prepare {k === 'strain' ? 'a power warning' : 'a visitor warning'}
            </button>
          ))}
          {openCode && (
            <div className="ac-vow">
              <b>
                {openCode.c.ended ? 'Released · ' : ''}
                {title(openCode.c)} · {minutes(openCode.c.expires, now)}
              </b>
              <p>
                The mark carries our public IDs, my guild, proof of origin, timing and this{' '}
                {promise(openCode.c) ? 'promise' : 'warning'}. Anyone who sees it can read it.
              </p>
              <GiveMark text={openCode.text} until={openCode.c.expires} available={() => canCopy(openCode.c)} />
              <details className="ac-raw">
                <summary>Show mark for manual copying</summary>
                <textarea
                  aria-label="My mark"
                  value={visibleMark(openCode.text)}
                  readOnly
                  onFocus={(e) => e.target.select()}
                  spellCheck={false}
                />
              </details>
              <button
                onClick={async () => {
                  try {
                    const c = openCode.c
                    if (!canCopy(c)) return say('That mark has ended.')
                    await navigator.clipboard.writeText(visibleMark(openCode.text))
                    say('Copied. Give this mark privately to ' + peer + '.')
                  } catch {
                    say('Open the mark above to copy it by hand.')
                  }
                }}
              >
                <Copy size={14} />
                Copy for {peer}
              </button>
            </div>
          )}
        </section>
        <section>
          <div className="ac-tag">Beyond · {peer}</div>
          <h3>What they tell me</h3>
          {a.delivery ? (
            <Inserted letter={a.delivery} discard={a.discard} />
          ) : (
            <>
              <p>
                Ask them to prepare a mark for this hand. Receive their light, open a file in Meet or paste here.
              </p>
              <ReceiveLight disabled={busy} />
              <textarea
                value={received}
                aria-label="Their mark"
                spellCheck={false}
                autoComplete="off"
                maxLength={520}
                placeholder="Paste their mark"
                disabled={!allowed || busy}
                onChange={(e) => entry(visibleMark(e.target.value))}
              />
            </>
          )}
          <button disabled={!fromFriend.trim() || !allowed || busy} onClick={receive}>
            <Check size={15} />
            Read their mark
          </button>
          <small>
            Only the sender’s public identity is checked outside this device. Reading grants no control.
          </small>
          {reports.slice(0, 6).map((n) => (
            <Report key={n.claim.id} n={n} now={now} />
          ))}
          {!reports.length && (
            <p>
              Their voice is still unfamiliar. I can compare a promise with repeated glimpses of their grid or
              fleet while we are here.
            </p>
          )}
        </section>
      </div>
      <div className="ac-message" role="status">
        {busy ? 'Listening for the mark…' : feedback}
      </div>
    </>
  )
}

export function Circle(a: Lens) {
  const m = useMind(),
    { own, peer, book, now, pair } = a
  const list = usePledges()
  const thread = relation(book, own, a.muted.includes(peer) || a.local.includes(peer) ? '' : peer)
  const activeHere = list.filter((p) => a.linked && p.playerId === own && active(p, now) && !!recipient(p))
  const friends = a.linked ? introductions(own).voices : []
  const voices = [
    ...new Set([
      ...friends,
      ...book.heard.filter((n) => n.claim.to === own).map((n) => n.claim.from),
      ...book.met.filter((v) => v.own === own).map((v) => v.peer),
      ...activeHere.map(recipient),
    ]),
  ].filter((id) => !a.local.includes(id) && !a.muted.includes(id))
  const live = book.heard.filter(
    (n) => voices.includes(n.claim.from) && n.claim.to === own && alive(n.claim, now),
  )
  const stations = [...new Set(live.filter((n) => n.claim.kind === 'strain').map((n) => n.claim.site))]
  const alerts = stations.map((site) => ({
    site,
    count: new Set(live.filter((n) => n.claim.site === site).map((n) => n.claim.from)).size,
  }))
  const hands = new Set(live.filter((n) => promise(n.claim)).map((n) => n.claim.from)).size
  const joint = jointWindow(live, now)
  const marker = 'recon.accord.' + peer
  const ally = m.memories.find(
    (v) =>
      v.label === 'World · Ally' && (v.playerId === peer || (!!pair?.far.world && v.planetId === pair.far.world)),
  )
  function protect() {
    if (!a.linked || a.local.includes(peer) || !playerId(peer)) return
    if (ally?.id === marker) {
      m.save({
        ...ally,
        label: 'World · Observed',
        detail: 'I released this protection.',
        time: new Date().toISOString(),
      })
    } else if (!ally && pair?.far.world && current(pair, Date.now()) && pair.far.id === peer) {
      m.save({
        id: marker,
        label: 'World · Ally',
        detail: 'I will spare ' + peer + ' and ' + pair.far.world + ' in automatic raids.',
        height: pair.height,
        time: new Date().toISOString(),
        planetId: pair.far.world,
        playerId: peer,
        structId: '',
      })
    }
  }
  return (
    <div className="ac-split">
      <section>
        <div className="ac-tag">Within · {own}</div>
        <h3>
          {hands === 0
            ? 'An open circle'
            : hands === 1
              ? 'One voice has pledged'
              : hands + ' voices have pledged'}
        </h3>
        <p>
          {count(activeHere.length, 'commitment')} here · {num(reserveFor(activeHere, own, now))} W reserved by
          this hand
        </p>
        {joint && (
          <div className="ac-vow">
            <b>
              {joint.count} voices overlap · {Math.ceil((joint.until - now) / 1000)} s to check again
            </b>
            <p>
              {count(joint.guards, 'home fleet pledge')} · {num(joint.watts)} W pledged across their grids
            </p>
            <small>Each was sampled in the last 90 seconds. Only my own reserve can feed my growth.</small>
          </div>
        )}
        {alerts.map((v) => (
          <div key={v.site} className="ac-vow">
            <b>
              {v.count} {v.count === 1 ? 'warning' : 'separate warnings'} near {v.site}
            </b>
            <small>
              Reported by {v.count} player {v.count === 1 ? 'identity' : 'identities'}. I can inspect the shared
              branch.
            </small>
            <button onClick={() => m.open('weather')}>
              Feel the branch <ArrowUpRight size={14} />
            </button>
          </div>
        ))}
        {!voices.length && (
          <p>
            A circle begins with two hands that hear each other. Complete the rhythm together or read a mark to
            remember a voice.
          </p>
        )}
        {voices.map((id) => {
          const r = relation(book, own, id)
          return (
            <button key={id} className="ac-option" onClick={() => a.select(id)}>
              <span>
                {id} · {familiarity(r.word)}
                <small>
                  {count(r.meetings.length, 'exchange')} · {count(r.kept, 'matched promise')}
                </small>
              </span>
              <ArrowRight size={16} />
            </button>
          )
        })}
        {!!activeHere.length && <div className="ac-tag">Holds I can release</div>}
        {activeHere.map((p) => (
          <div key={p.id} className="ac-line">
            <div>
              <b>
                {recipient(p)} · {p.watts ? num(p.watts) + ' W' : 'Home watch'}
              </b>
              <small>{minutes(p.expiresAt, now)} remaining</small>
            </div>
            <button
              onClick={() =>
                m.notify(
                  releasePledge(p.id)
                    ? 'Released here. Their copy needs a release mark or time to expire.'
                    : 'The hold remains.',
                )
              }
            >
              Release
            </button>
          </div>
        ))}
        <button onClick={() => m.open('collective')}>
          <Radio size={15} />
          Hear my guild
        </button>
      </section>
      <section>
        <div className="ac-tag">Beyond · {peer}</div>
        <h3>{a.linked ? familiarity(thread.word) : 'Observing'}</h3>
        <p>
          {count(thread.meetings.length, 'complete exchange')} · {count(thread.kept, 'matched promise')}
        </p>
        {friends.includes(peer) && (
          <button
            onClick={() => {
              try {
                forgetIntro(own, peer)
                m.notify('I let the introduction go. Exchanges and protection remain.')
              } catch {
                m.notify('I could not forget this introduction.')
              }
            }}
          >
            <Unlink size={14} /> Forget introduction
          </button>
        )}
        <p>
          A promise earns familiarity after three matching readings over at least thirty seconds. Overlapping
          promises count once. I cannot sense the time between samples.
        </p>
        <button onClick={protect} disabled={!a.linked || (ally ? ally.id !== marker : !pair?.far.world)}>
          <Shield size={15} />
          {ally ? (ally.id === marker ? 'Release my protection' : 'Already protected') : 'Protect from my raids'}
        </button>
        <small>
          {ally
            ? 'Other protections still apply.'
            : 'An ally mark spares this player and world in automatic raids while I remember it.'}
        </small>
        {thread.heard.slice(0, 4).map((n) => (
          <Report key={n.claim.id} n={n} now={now} />
        ))}
        {!!(thread.heard.length || thread.meetings.length) && (
          <div className="ac-actions">
            <button onClick={() => a.save(forget(readLedger(), own, peer, Date.now()))}>
              <Unlink size={14} />
              Forget exchanges
            </button>
            <small>Holds, protection and unexpired releases remain.</small>
          </div>
        )}
      </section>
    </div>
  )
}

export function Exchange(a: Lens) {
  const m = useMind()
  const [page, load] = useState<Awaited<ReturnType<typeof market>> | null>(),
    [nonce, retry] = useState(0)
  const [watts, ask] = useState('1000'),
    [cycles, span] = useState('50000'),
    [limit, more] = useState(5)
  useEffect(() => {
    const stop = new AbortController()
    load(undefined)
    void market(a.linked ? a.own : null, stop.signal)
      .then((r) => {
        if (!stop.signal.aborted) load(r)
      })
      .catch(() => {
        if (!stop.signal.aborted) load(null)
      })
    return () => stop.abort()
  }, [a.own, a.linked, nonce])
  const offers = page?.offers.filter((o) => !a.local.includes(o.owner) && !a.muted.includes(o.owner))
  const estimates = (offers ?? [])
    .map((o) => estimate(o, watts, cycles))
    .filter((o) => !!o)
    .sort(
      (x, y) =>
        x.currency.localeCompare(y.currency) ||
        Number(x.restricted) - Number(y.restricted) ||
        (x.cost < y.cost ? -1 : x.cost === y.cost ? 0 : 1),
    )
  const stale = !!page && a.now - page.at > 60000
  const p = ready(m, a.own, a.now)
  const station = p?.supplyLimits && p.supplyCount ? { ...p.supplyLimits, count: p.supplyCount } : undefined
  const share =
    station &&
    Number.isSafeInteger(station.count) &&
    station.count > 0 &&
    [station.capacity, station.load, station.cap].every(
      (v) => v >= 0 && Number.isSafeInteger(Math.round(v * 1000)),
    ) &&
    forecast(station, 0) === p?.supplyShare
      ? station
      : undefined
  const add = (power: bigint) => {
    if (!share || !p || !Number.isSafeInteger(Number(power) + Math.round(share.capacity * 1000))) return
    return forecast({ ...share, capacity: share.capacity + Number(power) / 1000 }, 0) - p.supplyShare!
  }
  return (
    <div className="ac-split">
      <section>
        <div className="ac-tag">Supply · {a.own}</div>
        <h3>What would growth cost?</h3>
        <div className="ac-inputs">
          <label>
            Watts before sharing
            <input inputMode="numeric" maxLength={8} value={watts} onChange={(e) => ask(e.target.value)} />
          </label>
          <label>
            Cycles
            <input inputMode="numeric" maxLength={9} value={cycles} onChange={(e) => span(e.target.value)} />
          </label>
        </div>
        <p>
          Each relay keeps a tenth. The rest divides among connected hands after local demand. These estimates
          leave my stores untouched.
        </p>
        {share && (
          <small>
            {share.count} on my branch · {num(p!.supplyShare!, 3)} W each now
          </small>
        )}
        <div className="ac-actions">
          <button onClick={() => m.open('energy')}>
            Trace supply <ArrowUpRight size={14} />
          </button>
          <button onClick={() => m.open('collective')}>
            Explore the depot <ArrowUpRight size={14} />
          </button>
        </div>
      </section>
      <section>
        <div className="ac-tag">
          {page ? (page.source === 'guild' ? 'Guild offers' : 'Public offers') : 'Power market'}
          {page?.partial ? ' · Partial list' : ''}
        </div>
        <h3>
          {page === undefined
            ? 'Listening…'
            : !page
              ? 'I lost the market'
              : stale
                ? 'The reading has aged'
                : count(estimates.length, 'matching offer')}
        </h3>
        {page && !stale && (
          <p>
            Whole power increments, grouped by currency. Restricted offers need a seller’s permission. Route
            availability is unknown.
          </p>
        )}
        {page &&
          !stale &&
          !estimates.length &&
          offers?.slice(0, 3).map((o) => (
            <button
              className="ac-option"
              key={o.id}
              onClick={() => {
                const n = (o.min + o.step - 1n) / o.step || 1n
                ask(String((n * o.step) / 1000n || 1n))
                span(String(o.shortest || 1n))
              }}
            >
              Try {o.owner} · {decimal(o.min, 3)}–{decimal(o.max, 3)} W · {String(o.shortest)}–{String(o.longest)}{' '}
              cycles
            </button>
          ))}
        {!stale &&
          estimates.slice(0, limit).map((o) => {
            const delta = add(o.capacity)
            return (
              <div key={o.id} className="ac-line">
                <div>
                  <b>{label(o.currency, o.cost)}</b>
                  <small>
                    {decimal(o.capacity, 3)} W · {o.owner} · {o.restricted ? 'Restricted' : 'Open'}
                  </small>
                  {delta !== undefined && <small>If routed here · +{num(delta, 3)} W per hand</small>}
                </div>
                {playerId(o.owner) && o.owner !== a.own && (
                  <button onClick={() => a.select(o.owner)}>
                    Find seller <ArrowRight size={14} />
                  </button>
                )}
              </div>
            )
          })}
        <div className="ac-actions">
          {!stale && estimates.length > limit && <button onClick={() => more(limit + 8)}>More offers</button>}
          <button disabled={page === undefined} onClick={() => retry(nonce + 1)}>
            Read again
          </button>
        </div>
      </section>
    </div>
  )
}
