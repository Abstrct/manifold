import { useId, type CSSProperties } from 'react'
import { point, type Effect } from './sonify'
import { bodyColor } from './model'
export type Node = {
  id: string
  slot: number
  name: string
  cue: Effect
  live: boolean
  branch: string
  detail: string
  free: number | null
  load: number | null
}
const inks = ['#ff9757', '#6cdbce', '#b795ed', '#e7cd7c', '#92b8f9', '#afdb8d']
function direction(n: number) {
  const { x, y } = point(n)
  return Math.atan2(y / (n < 2 ? 265 : 228), x / 291)
}
function path(a: number, r: number, n = 0) {
  const xy = (t: number, d: number) => Math.cos(t) * d + ' ' + Math.sin(t) * d
  return 'M' + xy(a - 0.24, 68) + ' C' + xy(a - 0.7 + n, 119) + ' ' + xy(a + 0.24 + n, 128) + ' ' + xy(a, r)
}
export function Nerve({
  nodes,
  active,
  branch,
  select,
  heading,
  sub,
}: {
  nodes: Node[]
  active: string
  branch?: string
  select: (node: Node) => void
  heading: string
  sub: string
}) {
  const uniq = useId().replaceAll(':', '')
  const many = nodes.length > 8
  const radius = many ? 230 : 207
  const groups = [...new Set(nodes.map((n) => n.branch))]
  const color = (n: Node) =>
    n.id.startsWith('scene-') ? inks[groups.indexOf(n.branch) % inks.length] : bodyColor(n.id)
  return (
    <div className="nerve">
      <svg viewBox="-270 -270 540 540" fill="none" aria-hidden>
        <defs>
          <radialGradient id={uniq}>
            <stop stopColor="#ff9151" stopOpacity=".18" />
            <stop offset=".6" stopColor="#238488" stopOpacity=".06" />
            <stop offset="1" stopColor="#223138" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle r="268" fill={'url(#' + uniq + ')'} />
        {[86, 96, 136, 175, 207, 232, 252].map((r, i) => (
          <circle
            key={r}
            r={r}
            stroke="#88b8b8"
            opacity={i === 6 ? 0.54 : 0.19}
            strokeDasharray={i % 2 ? '3 7' : i === 6 ? '1 6' : ''}
            strokeWidth={i === 6 ? 7 : 1}
          />
        ))}
        {Array.from({ length: 48 }, (_, i) => (
          <path
            key={i}
            d={'M0 -247v' + (i % 3 ? 6 : 14)}
            stroke="#bed0d0"
            opacity={i % 3 ? 0.18 : 0.45}
            transform={'rotate(' + i * 7.5 + ')'}
          />
        ))}
        {groups.map((group, i) => {
          const peers = nodes.filter((n) => n.branch === group)
          if (peers.length < 2) return null
          const d = peers
            .map((v, j) => {
              const a = direction(v.slot)
              return (j ? 'Q 0 0 ' : 'M') + Math.cos(a) * radius + ' ' + Math.sin(a) * radius
            })
            .join(' ')
          return (
            <path
              key={group}
              d={d}
              stroke={inks[i % 6]}
              opacity={group === branch ? 0.36 : 0.08}
              strokeDasharray="2 6"
            />
          )
        })}
        {nodes.map((n) => {
          const a = direction(n.slot),
            sel = n.id === active,
            thin = n.free !== null && n.free < 0
          const ink = !n.live ? '#9ca3ae' : thin ? '#ff7364' : color(n)
          const intens = sel || branch === n.branch
          return (
            <g stroke={ink} key={n.id} opacity={intens ? 1 : branch ? 0.18 : many ? 0.42 : 0.72}>
              {[-0.12, 0, 0.09].map((bend) => (
                <path
                  key={bend}
                  d={path(a, radius, bend)}
                  opacity={bend ? 0.45 : 0.74}
                  strokeDasharray={n.live ? undefined : '4 8'}
                  strokeWidth={bend || !intens ? 0.8 : 2}
                />
              ))}
              {n.live && (!many || sel || (intens && n.slot % 3 === 0)) && (
                <path
                  d={path(a, radius)}
                  className="nerve-rush"
                  strokeWidth={sel ? 4 : 2}
                  pathLength="100"
                  strokeDasharray="3 97"
                  style={{ animationDelay: -n.slot * 0.57 + 's' }}
                />
              )}
              <g transform={'rotate(' + (a * 180) / Math.PI + ') translate(' + radius + ' 0)'}>
                <circle
                  r={many ? 17 : 36}
                  opacity=".34"
                  fill="#050c10"
                  strokeDasharray={!n.live ? '6 5' : '1 3'}
                />
                <circle
                  r={many ? 18 : 39}
                  pathLength={100}
                  strokeWidth={sel ? 2 : 1.2}
                  strokeDasharray={
                    (n.live
                      ? Math.max(
                          5,
                          Math.min(100, (100 * (n.load || 0)) / Math.max(1, (n.free || 0) + (n.load || 0))),
                        )
                      : 0) + ' 100'
                  }
                />
                {n.cue === 'visitor' && <circle r={many ? 13 : 30} cx="11" stroke="#ffe88b" strokeWidth="2" />}
              </g>
            </g>
          )
        })}
        <circle r="66" stroke="var(--hot)" strokeDasharray="48 11 3 8" strokeWidth="2" />
        <circle r="72" stroke="var(--hot)" strokeDasharray="1 3" strokeWidth="3" opacity=".6" />
        <circle r="61" stroke="#b5b7b9" opacity=".25" />
      </svg>
      <div className="nerve-core">
        <strong>{heading}</strong>
        <small>{sub}</small>
      </div>
      {nodes.map((n) => {
        const a = direction(n.slot),
          pressed = active === n.id
        const size = many ? 6.4 : 12
        const ink = !n.live ? '#b4bdc8' : n.free !== null && n.free < 0 ? '#ff7d73' : color(n)
        return (
          <button
            key={n.id}
            className={'nerve-node' + (!n.live ? ' severed' : '')}
            aria-pressed={pressed}
            onClick={() => select(n)}
            title={n.name + ' · ' + n.detail}
            aria-label={'Feel ' + n.name + ' · ' + n.detail}
            style={
              {
                '--ink': ink,
                width: size + '%',
                left: 50 + (Math.cos(a) * radius) / 5.4 + '%',
                top: 50 + (Math.sin(a) * radius) / 5.4 + '%',
                opacity: branch && branch !== n.branch && !pressed ? 0.52 : 1,
              } as CSSProperties
            }
          >
            <span className={'nucleus form-' + (n.slot % 4)}>
              {n.live ? String(n.slot + 1).padStart(2, '0') : '×'}
            </span>
            {!many && <small>{n.name}</small>}
          </button>
        )
      })}
    </div>
  )
}
