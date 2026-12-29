import { memo, type CSSProperties } from 'react'
import { colorOf, voices, type SymbolName } from './continuity-weave'

const tau = Math.PI * 2
const origin = { x: 340, y: 282 }
const at = (a: number, radius = 0) => ({
  x: origin.x + (266 + radius) * Math.sin(a),
  y: origin.y - (204 + radius) * Math.cos(a),
})
const place = (i: number, n: number) => at(n < 2 ? 0 : -1.24 + (2.48 * i) / (n - 1))
const spot = (i: number) => ({ x: 340 + 183 * (i - 1), y: i === 1 ? 495 : 452 })
type Point = typeof origin
function ribbon(a: Point, b: Point, tilt: number) {
  const dx = a.x - b.x,
    dy = a.y - b.y
  return [
    a,
    { x: a.x + dx * 0.28 + dy * tilt, y: a.y - dy * 0.78 + dx * tilt },
    { x: b.x + dy * (0.16 - tilt), y: b.y + dy * 0.55 + dx * tilt },
    b,
  ]
}
const pair = (p: Point) => p.x.toFixed(1) + ' ' + p.y.toFixed(1)
const path = (points: Point[]) => 'M' + pair(points[0]) + 'C' + points.slice(1).map(pair).join(' ')
function along(points: Point[], t: number) {
  const u = 1 - t
  const weights = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
  const coord = (k: 'x' | 'y') => points.reduce((n, p, i) => n + p[k] * weights[i], 0)
  return { x: coord('x'), y: coord('y') }
}
function filaments(n: number, frame: (i: number, t: number) => Point[]) {
  const groups = Array<string>(5).fill('')
  const grain = Array<string>(4).fill('')
  // Sample the curves themselves so faint particles remain on the fibers
  // at every scale. The drawing never relies on a frame-by-frame timer.
  for (let i = 0; i < n; i++) {
    const line = frame(i, i / (n - 1))
    groups[i % 5] += path(line)
    for (let j = 0; j < 4; j++) {
      const bead = along(line, (i * 0.381966 + j * 0.717) % 1)
      grain[j] += 'M' + pair(bead) + 'h.01'
    }
  }
  return (
    <>
      {groups.map((d, i) => (
        <path
          key={i}
          d={d}
          fill="none"
          stroke="currentColor"
          strokeWidth={0.36 + i * 0.12}
          opacity={0.088 + i * 0.036}
        />
      ))}
      {grain.map((d, i) => (
        <path
          key={i}
          d={d}
          strokeLinecap="round"
          stroke="currentColor"
          strokeWidth={0.8 + i * 0.42}
          opacity={0.22 + i * 0.16}
        />
      ))}
    </>
  )
}
const Roots = memo(function Roots() {
  const sides = [-1, 1]
  return (
    <>
      <defs>
        <radialGradient id="co-bloom">
          <stop stopColor="#fff" stopOpacity=".92" />
          <stop offset=".08" stopColor="#d4fff9" stopOpacity=".72" />
          <stop offset=".37" stopColor="#93ffeb" stopOpacity=".23" />
          <stop offset="1" stopColor="#4fdfff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="co-edge">
          <stop stopColor="#ffbe82" stopOpacity="0" />
          <stop offset=".3" stopColor="#ffbe82" />
          <stop offset=".5" stopColor="#fff9ef" />
          <stop offset=".7" stopColor="#8affea" />
          <stop offset="1" stopColor="#8affea" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g className="co-past">
        {sides.map((side) => (
          <g key={side} color={side === 1 ? '#8fffe3' : '#feb174'}>
            {filaments(153, (i, t) => {
              const a = side * t * 1.26
              const p = at(a, -4 - 37 * (1 + Math.sin(i * 1.337)) * Math.sin(t * Math.PI))
              return ribbon(
                p,
                { x: 340 + 12 * Math.sin(i * 1.8), y: 282 + 4 * Math.sin(i * 1.12) },
                Math.cos(i * 0.032) * side * 0.13 + Math.sin(t * 8) * 0.08,
              )
            })}
          </g>
        ))}
        <g stroke="url(#co-edge)" fill="none">
          <path d="M64 251C82 -40 598 -40 616 251" opacity=".2" strokeDasharray="2 5" />
          <path d="M88.5 216C166 30 514 30 591.5 216" opacity=".5" strokeDasharray="1 5" />
        </g>
        <g stroke="#96dad6" opacity=".57">
          {Array.from({ length: 125 }, (_, i) => {
            const a = -1.24 + i * 0.02
            const p = at(a, 30),
              q = at(a, i % 10 ? 34 : 42)
            return <line key={i} x1={p.x} y1={p.y} x2={q.x} y2={q.y} />
          })}
        </g>
      </g>
      <g className="co-aperture">
        {Array.from({ length: 24 }, (_, i) => (
          <ellipse
            key={i}
            cx="340"
            cy="282"
            rx={75 + i * 9}
            ry={7 + i * i * 0.082}
            stroke="url(#co-edge)"
            strokeWidth={i === 0 ? 1 : 0.44}
            fill="none"
            opacity={i === 0 ? 0.85 : 0.18 + Math.sin(i * 1.7) * 0.1}
          />
        ))}
        <path d="M8 282H672" stroke="url(#co-edge)" opacity=".66" />
      </g>
    </>
  )
})

const Future = memo(function Future({ i }: { i: number }) {
  const start = spot(i)
  return filaments(48, (j, t) => {
    const shift = Math.sin(t * tau)
    const end = { x: start.x + shift * 6, y: start.y + Math.cos(t * tau) * 6 }
    return [
      origin,
      { x: 340 + (i - 1) * 24 + 24 * Math.sin(t * tau), y: 372 + 19 * shift },
      { x: start.x + 56 * shift, y: start.y - 48 + 22 * Math.cos(j * 0.7) },
      end,
    ]
  })
})
type Props = {
  names: readonly SymbolName[]
  chosen: readonly SymbolName[]
  focus: number
  lit: number
  stage: 'life' | 'cross' | 'dark' | 'wake' | 'recall'
  quiet: boolean
  select: (i: number) => void
}
export default function ContinuityField({ names, chosen, focus, lit, stage, quiet, select }: Props) {
  const alive = stage === 'life'
  const centerColor = alive ? colorOf(names[focus]) : lit >= 0 ? colorOf(chosen[lit]) : '#acffef'
  return (
    <div className="co-field" data-stage={stage} data-still={quiet}>
      <svg viewBox="0 0 680 555" aria-hidden="true">
        <Roots />
        <g className="co-past co-marks">
          {names.map((name, i) => {
            const point = place(i, names.length)
            const chosenIndex = chosen.indexOf(name)
            const color = colorOf(name)
            const hot = i === focus
            const light = hot || chosenIndex >= 0
            return (
              <g key={name} fill={color}>
                <path
                  stroke={color}
                  d={path(ribbon(point, origin, 0.08))}
                  fill="none"
                  strokeWidth={light ? 2 : 0.8}
                  opacity={light ? 0.95 : 0.42}
                />
                {light && (
                  <circle cx={point.x} cy={point.y} r="34" fill="url(#co-bloom)" opacity={hot ? 1 : 0.57} />
                )}
                <circle cx={point.x} cy={point.y} r={light ? 9 : 5} stroke={color} fill="#061723" />
                <circle cx={point.x} cy={point.y} r={light ? 4 : 2.4} />
                {chosenIndex >= 0 && (
                  <text x={point.x} y={point.y - 17} fontSize="14" textAnchor="middle">
                    {chosenIndex + 1}
                  </text>
                )}
                {hot && (
                  <circle cx={point.x} cy={point.y} r="15" stroke={color} fill="none" strokeDasharray="3 3" />
                )}
              </g>
            )
          })}
        </g>
        <g className="co-future">
          {[0, 1, 2].map((i) => {
            const step = chosen[i]
            const p = spot(i)
            const active = lit === i
            const tint = step ? colorOf(step) : '#879da8'
            const route = 'M340 282Q340 358 ' + (340 + (i - 1) * 100) + ' 382T' + pair(p)
            return (
              <g key={i} color={tint} opacity={active ? 1 : stage === 'recall' ? 0.19 : step ? 0.86 : 0.32}>
                {step ? <Future i={i} /> : <path d={route} stroke={tint} fill="none" strokeDasharray="3 6" />}
                {step && <circle cx={p.x} cy={p.y} r={active ? 68 : 37} fill="url(#co-bloom)" />}
                <g stroke={tint} fill="none">
                  <circle cx={p.x} cy={p.y} r="17" strokeDasharray="1 4" strokeWidth="2" />
                  <circle cx={p.x} cy={p.y} r="11" fill="#05131d" strokeWidth="1.5" />
                  {active && <circle className="co-wave" cx={p.x} cy={p.y} r="27" strokeWidth="2" />}
                </g>
                <text x={p.x} y={p.y + 5} fill={tint} fontSize="14" textAnchor="middle">
                  {i + 1}
                </text>
                {step && stage !== 'recall' && (
                  <text x={p.x} y={p.y + 41} textAnchor="middle" fontSize="17" letterSpacing="1" fill={tint}>
                    {voices[step].title}
                  </text>
                )}
              </g>
            )
          })}
        </g>
        <g className="co-core" style={{ '--co-tone': centerColor } as CSSProperties}>
          <circle cx="340" cy="282" r="85" fill="url(#co-bloom)" opacity=".42" />
          <circle cx="340" cy="282" r="14" stroke={centerColor} fill="#04141f" />
          <circle cx="340" cy="282" r="7" fill={centerColor} />
          <circle cx="340" cy="282" r="3" fill="#fff" />
        </g>
      </svg>
      {alive &&
        names.map((name, i) => {
          const p = place(i, names.length)
          return (
            <button
              type="button"
              key={name}
              tabIndex={-1}
              aria-label={'Recall ' + voices[name].title}
              aria-pressed={i === focus}
              onClick={() => select(i)}
              title={voices[name].title}
              style={{ left: p.x / 6.8 + '%', top: p.y / 5.55 + '%' }}
            />
          )
        })}
    </div>
  )
}
