import { useId, type ReactNode } from 'react'
import { Ear, Square } from 'lucide-react'
import { useMind } from './model'
import { position, posture, useCouncilSound, type Answer } from './accord-council-sound'
import { enough, type Seat } from './accord-council-mark'
import type { Face } from './accord-council-common'
import { publicName } from './accord-council-observe'

export type Desk = Seat & Answer & { at?: number; note?: string }
export const localTime = (at: number) => new Date(at).toLocaleTimeString()
export const left = (t: number) => {
  const d = Math.max(0, Math.ceil(t / 1000))
  return Math.floor(d / 60) + ':' + String(d % 60).padStart(2, '0')
}
const radii = [103, 111, 127, 152, 177, 205, 220]
const strands = Array.from({ length: 15 }, (_, i) => i - 7)
const ticks = Array.from({ length: 72 }, (_, i) => i * 5)
const point = (n: number, size: number) => {
  const x = position(n, size)
  return { x: 340 + 266 * x, y: 263 - 192 * Math.sqrt(Math.max(0, 1 - x * x)) }
}
type Props = {
  desks: Desk[]
  mine: string
  active: boolean
  quiet: boolean
  draft: boolean
  closed: boolean
  time?: number
  shared?: ReactNode
  face?: Face
}
export default function Chamber({ desks, mine, active, quiet, draft, closed, time, shared, face }: Props) {
  const { hearing, state } = useMind()
  const id = useId().replaceAll(':', '')
  const count = desks.length,
    quorum = enough(count),
    support = desks.filter((d) => d.stance === 'support').length
  const { now, play, stop, tip } = useCouncilSound(
    hearing,
    active && !draft && !face?.occupied,
    desks.map(({ n, stance, holding, ended }) => ({ n, stance, holding, ended })),
  )
  const mute = draft || hearing.mix.still || !active || !!face?.occupied
  const name = (v: Desk) =>
    face?.names?.[v.n - 1] || (v.id === mine && publicName(state.bodies[mine]?.name)) || v.id
  const known = (v: Desk) => face?.names?.[v.n - 1] || publicName(name(v)) || 'Seat ' + v.n
  const duty = (v: Desk) =>
    v.holding
      ? v.id === mine
        ? ' · I hold'
        : ' · Reports hold'
      : v.ended === 'released'
        ? ' · Released'
        : v.ended === 'elapsed'
          ? ' · Term ended'
          : ''
  const focus = now ? desks[now - 1] : undefined
  const majority = support >= quorum && !closed && !draft
  const lit = (v: Answer) => 'cc-' + v.stance + (now === v.n || face?.lit?.includes(v.n - 1) ? ' cc-lit' : '')
  return (
    <div className={'cc-chamber' + (quiet ? ' cc-quiet' : '')}>
      <div className={'cc-arch' + ((face?.lit?.length || 0) >= quorum ? ' cb-together' : '')}>
        <svg viewBox="0 0 680 392" aria-hidden="true" fill="none">
          <defs>
            <radialGradient id={id + '-sky'}>
              <stop stopColor={majority ? '#56e1cc' : '#88a7be'} stopOpacity=".25" />
              <stop offset="1" stopColor="#071921" stopOpacity="0" />
            </radialGradient>
          </defs>
          <ellipse cx={340} cy={239} rx={330} ry={217} fill={'url(#' + id + '-sky)'} />
          <g opacity=".21" stroke="#74b1b6">
            {radii.map((r, i) => (
              <path
                key={r}
                d={`M${340 - r * 1.37} 263 A${r * 1.37} ${r} 0 0 1 ${340 + r * 1.37} 263`}
                strokeDasharray={i % 2 ? '2 7' : 'none'}
              />
            ))}
            <path d="M24 263H656M340 23V363" strokeDasharray="2 6" />
          </g>
          <g transform="translate(340 263)" stroke="#84b7c2" opacity=".33">
            {ticks.slice(0, 37).map((angle, k) => (
              <path
                key={angle}
                d={'M316 0H' + (k % 6 === 0 ? 328 : 320)}
                transform={'scale(1 .72) rotate(' + -angle + ')'}
                strokeWidth={k % 6 === 0 ? 2 : 1}
              />
            ))}
          </g>
          {desks.map((v) => {
            const { x, y } = point(v.n, count),
              dx = 340 - x,
              dy = 263 - y
            const phi = Math.atan2(-dy, -dx)
            const live = v.stance === 'support' || v.stance === 'oppose'
            const bend = v.stance === 'oppose' ? -0.19 : v.stance === 'support' ? 0.13 : 0
            return (
              <g key={v.n} className={lit(v)} stroke="currentColor">
                {strands.map((i) => {
                  const f = phi + i * 0.042 + bend
                  const r = 87 + Math.abs(i) * 0.9
                  const curve = `M${x} ${y} C${x + dx * 0.26 - dy * (i * 0.025 + bend)} ${y + dy * 0.26 + dx * (i * 0.025 + bend)}, ${x + dx * 0.68 + dy * (i * 0.037 + bend)} ${y + dy * 0.68 - dx * (i * 0.037 + bend)}, ${340 + r * Math.cos(f)} ${263 + r * Math.sin(f)}`
                  return (
                    <path
                      key={i}
                      d={curve}
                      opacity={i === 0 ? 0.85 : (live ? 0.16 : 0.08) + 0.2 * Math.cos(i * 1.5) ** 2}
                      strokeWidth={i === 0 ? 1.4 : 0.94}
                      strokeDasharray={v.stance === 'missing' ? '2 6' : undefined}
                      className={i === 0 ? 'cc-strand' : live && (i === -4 || i === 4) ? 'cc-flow' : ''}
                    />
                  )
                })}
                <circle cx={x} cy={y} r="45" opacity=".42" strokeDasharray="2 5" />
                <circle
                  cx={x}
                  cy={y}
                  r={v.holding ? 39 : 31}
                  strokeOpacity=".68"
                  strokeWidth={v.holding ? 3 : 1}
                />
              </g>
            )
          })}
          <g
            stroke={majority ? '#8eead6' : '#82abbb'}
            transform="translate(340 263)"
            opacity={closed ? 0.32 : 0.9}
          >
            <circle fill="#081318" r="81" strokeOpacity=".7" />
            <circle r="89" opacity=".48" />
            <circle r="100" strokeOpacity=".17" />
            {time !== undefined && (
              <circle
                transform="rotate(-90)"
                r="105"
                pathLength="100"
                strokeWidth="2.8"
                strokeDasharray={Math.min(100, Math.max(0, time * 100)) + ' 100'}
              />
            )}
            {ticks.map((angle, k) => (
              <path
                key={angle}
                d={'M0 87V' + (k % 6 === 0 ? 102 : 93)}
                transform={'rotate(' + angle + ')'}
                strokeWidth={k % 6 === 0 ? 2 : 1}
                opacity={k % 6 === 0 ? 1 : 0.56}
              />
            ))}
          </g>
        </svg>
        {desks.map((v) => {
          const p = point(v.n, count)
          return (
            <button
              key={v.n}
              className={'cc-seat ' + lit(v)}
              disabled={mute}
              onClick={() => play(v.n)}
              aria-label={'Hear ' + known(v) + ' · ' + posture[v.stance] + duty(v)}
              style={{ left: (100 * p.x) / 680 + '%', top: (100 * p.y) / 392 + '%' }}
            >
              {v.n}
            </button>
          )
        })}
        <div className={'cc-tally' + (majority ? ' cc-passed' : '')}>
          <strong>{draft ? count : support + ' / ' + count}</strong>
          <span>{draft ? 'Seats' : closed ? 'Closed' : majority ? 'Majority' : 'Support'}</span>
        </div>
      </div>
      {!draft && (
        <div className="cc-hear">
          <button disabled={mute} onClick={() => (now ? stop() : play())}>
            {now ? <Square size={15} /> : <Ear size={16} />}
            {now ? 'Stop listening' : 'Hear all seats'}
          </button>
          <small aria-live="polite">
            {focus
              ? known(focus) + ' · ' + posture[focus.stance] + duty(focus)
              : face?.occupied
                ? 'I leave room for the common breath.'
                : tip ||
                  (!active
                    ? 'Council paused.'
                    : mute
                      ? 'Stillness is on.'
                      : desks.some((d) => d.ended)
                        ? 'After support, a rattle means a hold, a double knock release, air an elapsed term. Air alone means withdrawal or closure.'
                        : 'Count seat taps. A rise supports, a fall dissents. Air marks withdrawal or close. A rattle follows a hold. Silence means no answer.')}
          </small>
        </div>
      )}
      {shared}
      <ol className="cc-list" aria-label="Council seats">
        {desks.map((v) => (
          <li key={v.n} className={lit(v)}>
            <span className="cc-number">{v.n}</span>
            <div>
              <b title={v.id}>{name(v) || 'Open seat'}</b>
              {v.id === mine && ' · Me'}
              {v.n === 1 && ' · Chair'}
              {v.guild && <small>Guild {v.guild}</small>}
            </div>
            <div>
              {draft ? (v.id ? 'Named' : 'Waiting') : posture[v.stance]}
              {!!v.at && <small>{localTime(v.at)}</small>}
              {v.note && <small className="cc-note">{v.note}</small>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
