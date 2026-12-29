import { memo, useId, type CSSProperties } from 'react'
import type { Dilemma, Lesson } from './continuity-lesson'
import { principles, type Value } from './purpose-nights'

export const glow: Record<Value, string> = { breath: '#85f5de', heat: '#ffbc80', together: '#c4aaff' }
const tau = 2 * Math.PI
const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const hub = (i: number) => (i === 0 ? 177 : 503)
const side = (i: number) => (i === 0 ? -1 : 1)
const round = (n: number) => Math.round(n * 10) / 10

// A pair of independent irises. Their bearings don't move on reveal.
const Iris = memo(function Iris({ name, index, id }: { name: Value; index: number; id: string }) {
  const seed = name === 'heat' ? 9 : name === 'breath' ? 4 : 7
  return (
    <g transform={'translate(' + hub(index) + ' 248)'} color={glow[name]}>
      <defs>
        <radialGradient id={id}>
          <stop offset="0" stopColor="currentColor" stopOpacity="0.52" />
          <stop offset=".22" stopColor="currentColor" stopOpacity=".16" />
          <stop offset=".7" stopColor="currentColor" stopOpacity=".078" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle r="173" fill={'url(#' + id + ')'} />
      <g className="cl-petals" stroke="currentColor" fill="none">
        {range(96).map((i) => {
          const a = (tau * i) / 96
          const d = round(104 + Math.sin(a * seed) * 12 + Math.cos(a * 5) * 6)
          return (
            <g key={i} transform={'rotate(' + round((a * 360) / tau) + ')'}>
              <path
                d={'M 31 -9 Q ' + d + ' ' + round(44 + Math.sin(3 * a) * 10) + ' 134 0 Q ' + d + ' -32 45 12'}
                strokeOpacity={0.12 + (0.21 * (1 + Math.sin(a * 3))) / 2}
                strokeWidth={i % 7 ? 0.8 : 1.1}
              />
              <path d={'M 139 0 H ' + (i % 8 ? 143 : 151)} strokeOpacity={i % 8 ? 0.3 : 0.75} />
              {i % 5 === 0 && <circle cx={d} r={i % 10 ? 1 : 1.5} fill="currentColor" opacity="0.52" />}
            </g>
          )
        })}
      </g>
      <circle r="158" fill="none" stroke="currentColor" strokeDasharray="1 7" strokeOpacity=".34" />
      <circle r="39" fill="#080f19" stroke="currentColor" strokeOpacity=".45" />
      <circle r="31" fill={'url(#' + id + ')'} stroke="currentColor" strokeDasharray="1 3" />
      <circle className="cl-eye" r="9" fill="currentColor" />
      <circle r="3.6" fill="#fff" />
      <g fill="currentColor" transform="translate(0 21)">
        {index === 0 ? (
          <circle r="1.7" />
        ) : (
          <>
            <circle cx="-3.5" r="1.7" />
            <circle cx="3.5" r="1.7" />
          </>
        )}
      </g>
    </g>
  )
})

// The first answer approaches from above. My own grows from below.
// Leave an unchosen branch dark until an answer actually belongs to it.
function Thread({
  question,
  value,
  above,
  shift = 0,
}: {
  question: Dilemma
  value: Value
  above: boolean
  shift?: number
}) {
  const i = Number(question.other === value)
  const x = 340 + shift
  const y = above ? 34 : 464
  const sign = above ? 1 : -1
  return (
    <g color={glow[value]}>
      {range(18).map((j) => {
        const v = (j - 8.5) / 8.5
        const path = [
          'M',
          x,
          y,
          'C',
          x + side(i) * (42 + v * 70),
          y + sign * (125 - v * 30),
          hub(i) - side(i) * (138 + v * 42),
          248 - sign * (16 + 45 * v),
          hub(i),
          248,
        ].join(' ')
        return (
          <g key={j} fill="none">
            <path
              d={path}
              stroke="currentColor"
              opacity={j === 9 ? 0.84 : 0.14}
              strokeWidth={j === 9 ? 1.8 : 0.75}
            />
            {j === 9 && (
              <path
                className="cl-strand"
                d={path}
                pathLength="100"
                stroke="#fff"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray="2 98"
                strokeDashoffset="-52"
              />
            )}
          </g>
        )
      })}
      <circle cx={x} cy={y} r="11" fill="none" stroke="currentColor" opacity=".62" />
      <circle cx={x} cy={y} r="4.5" fill="currentColor" className="cl-eye" />
    </g>
  )
}
type Props = {
  question: Dilemma
  incoming?: Lesson
  answer?: Value
  lit?: Value
  quiet: boolean
  choose: (v: Value) => void
}
export default function Fork({ question: q, incoming, answer, lit, quiet, choose }: Props) {
  const id = useId()
  const sides = [q.kept, q.other]
  return (
    <div className="cl-field" data-quiet={quiet}>
      <svg viewBox="0 0 680 500" aria-hidden="true">
        <path d="M 340 32 V 464" stroke="#a1b5cc" opacity=".35" strokeDasharray="1 7" />
        <circle cx="340" cy="34" r="14" fill="none" stroke="#bfd1dc" strokeDasharray="1 4" opacity=".7" />
        <circle cx="340" cy="464" r="14" fill="none" stroke="#bfd1dc" strokeDasharray="1 4" opacity=".7" />
        {sides.map((value, i) => (
          <g key={value} data-lit={lit === value} data-chosen={answer === value} className="cl-iris">
            <Iris name={value} index={i} id={id + i} />
          </g>
        ))}
        {answer && incoming && (
          <Thread question={q} value={incoming.first} above shift={incoming.latest ? -17 : 0} />
        )}
        {answer && incoming?.latest && <Thread question={q} value={incoming.latest} above shift={17} />}
        {answer && <Thread question={q} value={answer} above={false} />}
      </svg>
      {sides.map((v, i) => (
        <button
          key={v}
          type="button"
          aria-pressed={answer === v}
          style={{ left: hub(i) / 6.8 + '%', '--voice': glow[v] } as CSSProperties}
          onClick={() => choose(v)}
          aria-label={'Choose ' + principles[v].name + ' from the field'}
          aria-describedby={'cl-grade-' + i + ' cl-reason-' + i}
        >
          <span>
            {'0' + (i + 1)} · {principles[v].name}
          </span>
        </button>
      ))}
    </div>
  )
}
