import { memo, useMemo } from 'react'

// One section through tilted, folded strata. Successive contours share
// the large faults, but small ridges drift with depth.
function strata() {
  let seed = 442
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const points = 260
  const unit = Array.from({ length: points }, (_, i) => {
    const t = (2 * Math.PI * i) / points
    return {
      t,
      x: Math.cos(t),
      y: Math.sin(t),
      slope:
        0.08 * Math.sin(3 * t) +
        0.086 * Math.sin(5 * t - 1) +
        0.035 * Math.cos(13 * t) +
        0.009 * Math.sin(36 * t + 1) +
        random() * 0.015,
    }
  })
  const paths = []
  for (let i = 0; i < 80; i++) {
    const r = 98 + i * 4.6 + 0.035 * i * i
    const d =
      unit
        .map(({ t, x, y, slope }, j) => {
          const v =
            r * (1 + slope + 0.062 * Math.sin(6 * t + r / 99) + 0.025 * Math.sin(21 * t + r / 80)) + random() * 3
          return (
            (j ? 'L' : 'M') +
            (x * v * (1 + i / 130) + y * v * 0.23).toFixed(1) +
            ',' +
            (y * v * 1.04 - x * v * 0.18).toFixed(1)
          )
        })
        .join('') + 'Z'
    paths.push(d)
  }
  const dust = Array.from({ length: 230 }, () => {
    const t = random() * Math.PI * 2,
      r = 93 + random() ** 1.8 * 290
    return {
      cx: Math.cos(t) * r * 1.22,
      cy: Math.sin(t) * r,
      r: random() ** 2 * 1.8 + 0.3,
      opacity: random() * 0.87,
    }
  })
  return { paths, dust }
}
const Stone = memo(function Stone() {
  const { paths, dust } = useMemo(strata, [])
  return (
    <>
      <g fill="none">
        {paths.map((d, i) => (
          <path
            key={i}
            d={d}
            stroke={i % 7 === 0 ? 'url(#lo-ore)' : 'url(#lo-slate)'}
            opacity={i % 7 === 0 ? 0.57 : i % 3 === 0 ? 0.36 : 0.22}
            strokeWidth={i % 9 === 0 ? 4.3 : 1.15}
          />
        ))}
        {paths.slice(0, 38).map((d, i) => (
          <path
            key={i}
            d={d}
            stroke={i % 3 ? '#ffcd87' : '#a0dfd2'}
            strokeDasharray="1 210 3 40 1 17 7 60 23 194 2 9"
            strokeDashoffset={i * 12}
            opacity={0.66 - i / 77}
            strokeWidth={i % 2 ? 1.8 : 0.8}
          />
        ))}
      </g>
      <g fill="#fff2bb">
        {dust.map((p, i) => (
          <circle key={i} {...p} />
        ))}
      </g>
    </>
  )
})
export function Vein({ kept, empty, pulse }: { kept: boolean; empty: boolean; pulse: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="-420 -300 840 600"
      className={'lo-vein' + (empty ? ' empty' : '') + (kept ? ' kept' : '')}
    >
      <defs>
        <radialGradient id="lo-slate">
          <stop stopColor="#304848" />
          <stop offset="0.55" stopColor="#285862" />
          <stop offset="1" stopColor="#9ad9c4" />
        </radialGradient>
        <linearGradient id="lo-ore" x1="0" x2="0.83" y1="0" y2="1">
          <stop stopColor="#753927" />
          <stop offset="0.5" stopColor="#ffce7d" />
          <stop offset="0.61" stopColor="#fffce3" />
          <stop offset="1" stopColor="#e65518" />
        </linearGradient>
        <radialGradient id="lo-fire">
          <stop stopColor="#ffe485" />
          <stop offset="0.29" stopColor="#ff8812" stopOpacity=".65" />
          <stop offset="0.57" stopColor="#ee5710" stopOpacity=".14" />
          <stop offset="1" stopColor="#ff5716" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="lo-ice">
          <stop stopColor="#a1ffd9" stopOpacity=".48" />
          <stop offset="1" stopColor="#49e3d9" stopOpacity="0" />
        </radialGradient>
      </defs>
      <Stone />
      <g className="lo-seal" fill="none" stroke="#adffe5">
        <circle r="141" strokeWidth="3" strokeDasharray="1 8" opacity=".59" />
        <circle r="129" strokeDasharray="73 8 2 8 7 8" />
        <circle r="132" opacity=".57" />
        <circle r="219" fill="url(#lo-ice)" stroke="none" />
      </g>
      {pulse > 0 && (
        <circle
          key={pulse}
          className="lo-wave"
          r="92"
          fill="none"
          stroke={kept ? '#9ff7dd' : '#ffdc88'}
          strokeWidth="2"
        />
      )}
      <g className="lo-ember">
        <circle r="239" fill="url(#lo-fire)" />
        <g className="lo-core" stroke="#ffe6aa" strokeOpacity=".74" strokeWidth=".9" strokeLinejoin="round">
          <path d="M-59 -32 -22 -77 13 -91 44 -43 60 11 36 54 -6 90 -49 37Z" fill="url(#lo-ore)" />
          <path d="M-59 -32 -22 -77 -14 -25 -49 37Z" fill="#a74317" />
          <path d="M13 -91 -22 -77 -14 -25Z" fill="#ffe7a1" />
          <path d="M13 -91 -14 -25 30 -11 44 -43Z" fill="#fb9d21" />
          <path d="M-14 -25 -49 37 5 46Z" fill="#ff7c0d" />
          <path d="M-14 -25 30 -11 5 46Z" fill="#fffacd" />
          <path d="M44 -43 30 -11 60 11Z" fill="#c7520b" />
          <path d="M30 -11 5 46 36 54 60 11Z" fill="url(#lo-ore)" />
          <path d="M5 46 -6 90 36 54Z" fill="#d85613" />
          <path d="M-49 37 -6 90 5 46Z" fill="#8d370c" />
          <path
            d="M-22 -77 5 46 60 11 -14 -25 -6 90 M13 -91 -49 37 30 -11 -6 90 M-59 -32 30 -11"
            fill="none"
            opacity=".6"
          />
          <path d="M-75 -16 -69 -32 -63 -21 -69 1Z M50 48 64 37 56 59Z M26 -80 39 -72 38 -61Z" fill="#ffd581" />
        </g>
      </g>
      <g fill="none" stroke="#fff7d1" strokeWidth="1.2" opacity=".74">
        <path d="M-122 -122 H-90 M-122 -122 V-90 M-122 122 H-90 M-122 122 V90 M122 -122 H90 M122 -122 V-90 M122 122 H90 M122 122 V90" />
        <path d="M0 -249V-161 M0 161V249 M-263 0H-172 M172 0H263" strokeDasharray="3 8" />
        <circle r="4" cy="-159" />
        <circle r="4" cy="159" />
      </g>
    </svg>
  )
}
