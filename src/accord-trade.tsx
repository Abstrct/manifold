import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { latestParcel } from './accord-inbox'
import { ArrowRight, ArrowUpRight, RefreshCw } from 'lucide-react'
import { useMind, type Mind } from './model'
import { conductRelay } from './orders'
import { reserveFor, usePledges } from './collective'
import { sound } from './hearing'
import { occupied, ready } from './accord-sensor'
import { decimal } from './accord-market'
import { journal, samePair, tradeKey, TradePause, type Route, type Step } from './accord-link'
import { inspect, type Meter } from './accord-term'

const words: Record<Step, [string, string]> = {
  reserve: [
    'Set aside 120 W',
    'Take 120 W from the giver’s own surplus until I return it. No power moves to another hand yet.',
  ],
  shape: ['Form an empty relay', 'Give this stream its own relay. No one will be moved onto it.'],
  offer: [
    'Offer 100 W',
    'Publish a restricted offer. Both hands and all terms are public. No other hand will receive an invitation.',
  ],
  invite: [
    'Invite the receiver',
    'Let only this receiver buy from the new offer. The invitation lasts until I seal it.',
  ],
  buy: [
    'Buy and connect · 0.0003 g',
    'Pay from the receiver’s refined Alpha for 300 cycles. Time starts at purchase, even if delivery is delayed. Stay here while I connect it.',
  ],
  deliver: [
    'Connect the paid stream',
    'Join the paid stream to the receiver’s original relay. This uses the remaining time and costs nothing extra.',
  ],
  stop: [
    'End the unused term',
    'Close this disconnected stream and return unused Alpha to the receiver. Cycles already spent are gone.',
  ],
  seal: [
    'Seal the invitation',
    'Stop new purchases from this offer. A paid stream will still run to its natural end.',
  ],
  settle: [
    'Close the offer',
    'End the empty offer and collect any earnings for the giving hand. I cannot reopen it.',
  ],
  recover: [
    'Collect remaining Alpha',
    'Some earnings did not reach the giving hand. Send the remainder to that same hand.',
  ],
  dissolve: [
    'Dissolve the empty relay',
    'Remove only the empty relay I made here. Its power remains set aside until I return it.',
  ],
  return: [
    'Return 120 W',
    'Release the unused stream back to the giving hand. Neither hand changes its home relay.',
  ],
}

const watts = (v: bigint | null) => (v == null ? 'Unknown' : decimal(v, 3) + ' W')
const pause = (e: unknown) => (e instanceof TradePause ? e.message : 'I lost the reading. Sense the path again.')
function saved() {
  try {
    return journal()
  } catch {
    return undefined
  }
}
function local(m: Mind, route: Route, now: number) {
  if (m.preview || !m.identity) return 'Link two of my own hands.'
  for (const id of [route.seller, route.buyer]) {
    if (occupied(m, id)) return 'Rest both hands from other duties before changing this path.'
    if (!ready(m, id, now)) return 'Both hands need a fresh reading.'
  }
  return ''
}

function Current({ meter, quiet }: { meter?: Meter; quiet: boolean }) {
  const active = meter?.verified
  const prepared = meter?.trail.source && !meter.trail.released
  const text = active ? 'Measured' : 'If connected'
  return (
    <div className="ac-channel" data-running={active && !quiet}>
      <svg viewBox="0 0 900 140" aria-hidden="true">
        <defs>
          <linearGradient id="act-line">
            <stop stopColor="#71e6d3" />
            <stop offset=".5" stopColor="#eef5d8" />
            <stop offset="1" stopColor="#ffa869" />
          </linearGradient>
        </defs>
        {Array.from({ length: 17 }, (_, i) => {
          const d = 7 * (i - 8),
            q = 70 + d
          const bend = 'M 92 70 C 235 ' + q + ' 220 ' + (70 - d) + ' 450 70 S 610 ' + q + ' 808 70'
          return <path key={i} d={bend} fill="none" stroke="url(#act-line)" opacity={active ? 0.39 : 0.17} />
        })}
        <path
          className="ac-moving"
          d="M 92 70 H 808"
          stroke="url(#act-line)"
          strokeWidth="2"
          strokeDasharray={active ? '7 25' : '1 11'}
        />
        {[92, 450, 808].map((x, i) => (
          <g key={x} transform={'translate(' + x + ',70)'} stroke={['#80e6d4', '#ede9d2', '#ffb47e'][i]}>
            {[62, 48, 30].map((r, j) => (
              <circle
                key={r}
                r={r}
                strokeWidth={j === 1 ? 5 : 1}
                fill="#091316"
                strokeDasharray={j === 1 ? '1 8' : undefined}
                opacity={j === 2 ? 0.95 : 0.44}
              />
            ))}
            <circle
              r={active || (i === 0 && prepared) ? 10 : 5}
              fill={active || (i === 0 && prepared) ? '#fff8e3' : 'none'}
            />
          </g>
        ))}
      </svg>
      <div>
        <span>
          {prepared ? 'Held back' : meter?.trail.released ? 'Returned' : 'Needed'}
          <b>120 W</b>
        </span>
        <span>
          Offer<b>100 W</b>
        </span>
        <span>
          {text}
          <b>{meter?.delta != null ? watts(meter.delta) : '≤ 90 W'}</b>
        </span>
      </div>
    </div>
  )
}

function status(m: Meter) {
  const t = m.trail
  return t.released
    ? 'The stream has returned.'
    : t.stopped
      ? 'The unused term has ended.'
      : m.active
        ? m.verified
          ? 'I feel both ends.'
          : 'Time is passing without a verified flow.'
        : t.deal
          ? 'The term has ended.'
          : t.sealed || t.settled || t.dissolved
            ? 'I draw my power back.'
            : t.invited
              ? 'Only one hand can answer.'
              : t.offer
                ? 'The offer is waiting.'
                : t.relay
                  ? 'My giving relay is empty.'
                  : t.source
                    ? 'I hold 120 W apart.'
                    : m.stops.length
                      ? 'What would it take?'
                      : 'I have room to give.'
}

export default function Trade({
  own,
  quiet,
  now,
  foreground,
}: {
  own: string
  quiet: boolean
  now: number
  foreground: boolean
}) {
  const m = useMind()
  const promises = usePledges()
  const [record, remember] = useState(saved)
  const [giver, give] = useState(own),
    [taker, take] = useState('')
  const hands = !m.preview && m.identity ? m.identities : []
  const seller = hands.find((p) => p.playerId === (record?.seller ?? giver))
  const options = hands.filter((p) => p.playerId !== seller?.playerId && p.guildId === seller?.guildId)
  const buyer = options.find((p) => p.playerId === (record?.buyer ?? taker)) ?? (record ? undefined : options[0])
  const route: Route = {
    seller: seller?.playerId || '',
    buyer: buyer?.playerId || '',
    guild: seller?.guildId || '',
    destination: record?.destination ?? m.state.bodies[buyer?.playerId ?? '']?.substationId ?? '',
  }
  const buffer = Math.ceil(Math.max(25, m.conductor.options.reserve) + reserveFor(promises, route.seller, now))
  const [meter, read] = useState<Meter>()
  const [problem, fail] = useState('')
  const [notice, say] = useState('')
  const [busy, setBusy] = useState<Step>()
  const [nonce, retry] = useState(0)
  const running = useRef<AbortController | null>(null)
  const alive = useRef(false)
  const latest = useRef({ m, route, buffer, foreground })
  latest.current = { m, route, buffer, foreground }
  useLayoutEffect(() => {
    if (!foreground) running.current?.abort()
    return () => running.current?.abort()
  }, [foreground])
  const key = [
    route.seller,
    route.buyer,
    route.destination,
    route.guild,
    buffer,
    record?.steps.at(-1)?.hash,
  ].join('/')
  const linked = !!(seller && buyer && record !== undefined)
  const data = meter && samePair(meter.route, route) && meter.buffer === buffer ? meter : undefined
  const lock = local(m, route, now)
  const old = data && !(now >= data.at - 1000 && now - data.at < 35000)
  function refresh() {
    remember(saved())
    retry((n) => n + 1)
  }
  useEffect(() => {
    alive.current = true
    const stop = () => running.current?.abort()
    const changed = (e: StorageEvent) => {
      if (e.key && e.key !== tradeKey) return
      stop()
      refresh()
    }
    const hide = () => {
      if (document.hidden) stop()
      else refresh()
    }
    window.addEventListener('storage', changed)
    window.addEventListener('manifold-rest', stop)
    document.addEventListener('visibilitychange', hide)
    return () => {
      alive.current = false
      stop()
      window.removeEventListener('storage', changed)
      window.removeEventListener('manifold-rest', stop)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  useEffect(() => {
    const cancel = new AbortController()
    fail('')
    read(undefined)
    if (!linked || !foreground || document.hidden) return
    void inspect(seller!, buyer!, route, buffer, cancel.signal)
      .then((value) => {
        if (!cancel.signal.aborted) read(value)
      })
      .catch((error) => {
        if (!cancel.signal.aborted) fail(pause(error))
      })
    return () => cancel.abort()
  }, [key, nonce, linked, foreground])
  useEffect(() => {
    if (!data?.active || busy || !foreground || document.hidden) return
    const tick = window.setTimeout(refresh, 25000)
    return () => window.clearTimeout(tick)
  }, [data, busy, foreground])

  async function act(step: Step) {
    if (
      !foreground ||
      latestParcel() ||
      !data ||
      !data.actions.includes(step) ||
      !seller ||
      !buyer ||
      lock ||
      running.current ||
      document.hidden
    )
      return
    const begin = Date.now()
    if (begin < data.at || begin - data.at >= 35000) return refresh()
    const stop = new AbortController()
    const session = AbortSignal.any([stop.signal, AbortSignal.timeout(65000)])
    running.current = stop
    setBusy(step)
    say('')
    try {
      const original = localStorage.getItem('echo.collective.pledges')
      const permit = () => {
        const present = latest.current,
          when = Date.now()
        return (
          alive.current &&
          present.foreground &&
          !latestParcel() &&
          !session.aborted &&
          !document.hidden &&
          when >= begin &&
          when - begin < 65000 &&
          samePair(route, present.route) &&
          present.buffer === buffer &&
          !local(present.m, route, when) &&
          localStorage.getItem('echo.collective.pledges') === original
        )
      }
      const go = (step: Step, head: string) => conductRelay({ ...route, step, head, buffer }, session, permit)
      let result = await go(step, data.trail.head)
      // The button names both actions. This is one foreground continuation
      // only. Never follow a lost response, a different purchase or a reload.
      if (step === 'buy' && result.status === 'confirmed' && permit()) {
        const paid = await inspect(seller, buyer, route, buffer, session)
        if (paid.trail.head === result.hash && paid.actions.includes('deliver') && permit()) {
          setBusy('deliver')
          result = await go('deliver', result.hash)
        }
      }
      if (!alive.current) return
      if (result.status === 'confirmed') {
        const mind = latest.current.m
        if (
          !session.aborted &&
          !document.hidden &&
          mind.hearing.active &&
          (mind.hearing.caption?.priority ?? 0) < 70
        )
          sound.play(
            'steady',
            Math.max(
              0,
              mind.bodies.findIndex((p) => p.id === route.buyer),
            ),
            false,
            0.55,
          )
        mind.refresh(route.seller)
        mind.refresh(route.buyer)
      } else {
        say(
          result.status === 'pending'
            ? 'I am still listening. I will not repeat the action.'
            : 'The change was refused. Read the path again.',
        )
      }
    } catch (e) {
      if (alive.current)
        say(
          session.aborted
            ? 'I stopped. Changes already sent can still arrive.'
            : e instanceof TradePause
              ? e.message
              : 'The path paused. Check both hands and read again.',
        )
    } finally {
      running.current = null
      if (alive.current) {
        setBusy(undefined)
        refresh()
      }
    }
  }
  const name = (id: string) => m.state.bodies[id]?.name || id
  const describe = (id: string) => (name(id) === id ? id : name(id) + ' · ' + id)
  const choices = !old && !busy ? (data?.actions ?? []) : []
  const primary = choices[0]
  return (
    <div className="ac-trade">
      <Current meter={old || busy ? undefined : data} quiet={quiet} />
      <div className="ac-split">
        <section>
          <div className="ac-tag">Between my hands</div>
          <h3>I can lend myself a pulse.</h3>
          {hands.length > 0 && (
            <div className="ac-inputs">
              <label>
                Giver
                <select
                  disabled={!!busy || record !== null}
                  value={route.seller}
                  onChange={(e) => {
                    give(e.target.value)
                    take('')
                    say('')
                  }}
                >
                  {hands.map((i) => (
                    <option key={i.playerId} value={i.playerId}>
                      {describe(i.playerId)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Receiver
                <select
                  disabled={!!busy || record !== null || !options.length}
                  value={route.buyer}
                  onChange={(e) => {
                    take(e.target.value)
                    say('')
                  }}
                >
                  {!options.length && <option value="">No second hand</option>}
                  {options.map((i) => (
                    <option key={i.playerId} value={i.playerId}>
                      {describe(i.playerId)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <p>
            For 300 cycles, one hand can buy 100 W from another for 0.0003 g of Alpha. Of the 120 W I set aside,
            108 W survives the first relay. I sell 100 W and the last relay can deliver 90 W.
          </p>
          <small>
            I use a new relay with no customers. I can trade once here. After the term ends, return here to close
            the offer and reclaim the 120 W. The route and terms are visible to others.
          </small>
          <div className="ac-actions">
            <button onClick={() => m.open('energy')} disabled={!!busy}>
              Trace supply <ArrowUpRight size={14} />
            </button>
            {!linked && (
              <button onClick={() => m.open(hands.length ? 'replicate' : 'identity')}>
                {hands.length ? 'Find another hand' : 'Link my hands'} <ArrowRight size={14} />
              </button>
            )}
          </div>
        </section>
        <section aria-live="polite" aria-busy={!!busy}>
          <div className="ac-tag">
            {!linked ? 'What if' : busy ? 'In motion' : data && !old ? 'Live reading' : 'Listening'}
          </div>
          <h3>
            {record === undefined
              ? 'This trade’s memory is out of reach.'
              : !linked
                ? record
                  ? 'I need the original pair.'
                  : 'What would it take?'
                : busy
                  ? busy === 'deliver'
                    ? 'Connecting the paid stream…'
                    : 'Waiting for the world to answer…'
                  : problem
                    ? 'I cannot verify the path.'
                    : !data
                      ? 'Sensing both hands…'
                      : old
                        ? 'My reading has aged.'
                        : status(data)}
          </h3>
          {!linked && (
            <p>
              {record
                ? 'Link ' + record.seller + ' and ' + record.buyer + ' from the original guild.'
                : 'Choose two free hands in one guild. The giver needs spare power of its own. The receiver needs a relay it owns alone and refined Alpha.'}
            </p>
          )}
          {data && !busy && !old && (
            <>
              <div className="ac-line">
                <div>
                  <small>Self-made power</small>
                  <b>{watts(data.primary)}</b>
                </div>
                <div>
                  <small>Receiver’s Alpha</small>
                  <b>{data.funds == null ? 'Unknown' : decimal(data.funds, 6) + ' g'}</b>
                </div>
              </div>
              <small>
                {data.trail.source && !data.trail.released
                  ? '120 W set aside'
                  : data.deficit
                    ? watts(data.deficit) + ' more needed'
                    : watts(data.free) + ' free'}{' '}
                · {buffer} W reserved for work and promises
              </small>
              {data.receiving !== null && (
                <p>
                  {data.count?.toString()} on the receiving relay · {watts(data.receiving)} each now.{' '}
                  {data.verified ? 'This stream contributes ' : 'If connected, each could gain '}
                  {watts(data.delta)}.
                </p>
              )}
              {data.active && data.trail.deal && <b>{String(data.trail.deal.end - data.height)} cycles left</b>}
              {data.stops.map((s) => (
                <small className="ac-hold" key={s}>
                  {s}
                </small>
              ))}
              {lock && !data.trail.released && <small>{lock}</small>}
            </>
          )}
          {problem && <p>{problem}</p>}
          {notice && <p>{notice}</p>}
          {primary && <p>{words[primary][1]}</p>}
          <div className="ac-actions">
            {choices.map((s, i) => (
              <button
                key={s}
                disabled={!!lock}
                title={words[s][1]}
                className={i === 0 ? 'ac-primary' : ''}
                onClick={() => act(s)}
              >
                {words[s][0]} {i === 0 && <ArrowRight size={14} />}
              </button>
            ))}
            {busy ? (
              <button onClick={() => running.current?.abort()}>Stop unsent work</button>
            ) : (
              linked &&
              (problem || data) && (
                <button
                  onClick={() => {
                    m.refresh(route.seller)
                    m.refresh(route.buyer)
                    say('')
                    refresh()
                  }}
                >
                  <RefreshCw size={14} /> Read path
                </button>
              )
            )}
          </div>
          {choices.slice(1).map((s) => (
            <small key={s}>{words[s][1]}</small>
          ))}
          {!!data?.active && (
            <small>Time keeps passing if I leave. No further action will start on its own.</small>
          )}
        </section>
      </div>
    </div>
  )
}
