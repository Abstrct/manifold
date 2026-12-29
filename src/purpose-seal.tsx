import { useEffect, useRef } from 'react'
import { point } from './sonify'
import { verdicts, type Result } from './purpose-nights'

const turn = Math.PI * 2
// A night is a print in miniature. Its strands turn in the same direction
// as Reach. The rim stays at the hands' actual stereo bearings.
function render(c: CanvasRenderingContext2D, answer?: Result) {
  const ink = answer ? verdicts[answer.grade].ink : '#8494ae'
  const marks = answer?.night.marks || []
  let seed = 1701
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  c.clearRect(0, 0, 300, 300)
  c.save()
  c.translate(150, 150)
  c.globalCompositeOperation = 'lighter'
  function aura(x: number, y: number, r: number, hue: string, intensity: number) {
    const gradient = c.createRadialGradient(x, y, 0, x, y, r)
    gradient.addColorStop(0, hue)
    gradient.addColorStop(0.34, hue + '66')
    gradient.addColorStop(1, hue + '00')
    c.fillStyle = gradient
    c.globalAlpha = intensity
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  function ring(x: number, y: number, r: number, opacity: number, width: number, hue = ink) {
    c.globalAlpha = opacity
    c.strokeStyle = hue
    c.lineWidth = width
    c.beginPath()
    c.arc(x, y, r, 0, turn)
    c.stroke()
  }
  aura(0, 0, 146, ink, answer?.night.interruption ? 0.12 : answer ? 0.21 : 0.07)
  for (let i = 0; i < 310; i++) {
    const a = random() * turn,
      r = 37 + random() * 104
    c.fillStyle = ink
    c.globalAlpha = random() ** 2 * (answer ? 0.76 : 0.32)
    const s = 0.5 + random() * 1.95
    c.fillRect(Math.cos(a) * r, Math.sin(a) * r, s, s)
  }
  c.setLineDash([2, 7])
  ring(0, 0, 128, answer ? 0.56 : 0.33, 2)
  c.setLineDash([])
  ring(0, 0, 114, 0.35, 1.2)
  if (answer) {
    const strands = Math.min(96, Math.ceil(280 / marks.length))
    for (const m of marks) {
      const { x, y } = point(m.slot)
      const a = Math.atan2(y / (m.slot < 2 ? 265 : 228), x / 291)
      const working = m.mine + m.refine > 0
      const gap = m.gap || answer.night.interruption
      const color = gap ? '#b3a0eb' : m.refine ? '#ffbb75' : m.mine ? '#6ae5ff' : '#7faabb'
      const tip = working ? 114 : 88
      const px = Math.cos(a) * tip,
        py = Math.sin(a) * tip
      c.strokeStyle = color
      if (gap) c.setLineDash([4, 8])
      for (let j = 0; j < (gap ? 1 : strands); j++) {
        const bend = a - 0.9 - random() * 0.6
        const spread = 20 + random() * 120
        const approach = a - random() * 0.85
        c.globalAlpha = (j === 0 ? 0.8 : 0.32 * random()) * (working ? 1 : 0.47)
        c.lineWidth = j === 0 ? 2 : 0.8
        c.beginPath()
        c.moveTo(24 * Math.cos(bend - 0.4), 24 * Math.sin(bend - 0.4))
        c.bezierCurveTo(
          spread * Math.cos(bend),
          spread * Math.sin(bend),
          102 * Math.cos(approach),
          102 * Math.sin(approach),
          px,
          py,
        )
        c.stroke()
      }
      c.setLineDash([])
      if (!gap && working) aura(px, py, 24, color, 0.75)
      ring(px, py, working ? 7 : 4, 0.9, 2, color)
    }
    c.setLineDash(answer.grade === 'unknown' ? [5, 4] : [])
    ring(0, 0, 25, 0.95, 2)
    ring(0, 0, 33, 0.42, 1.3)
    c.setLineDash([])
    aura(0, 0, 28, ink, 0.86)
    ring(0, 0, 7, 1, 2)
  } else {
    c.setLineDash([6, 6])
    ring(0, 0, 24, 0.5, 2)
  }
  c.restore()
}
export function Seal({ answer }: { answer?: Result }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const key =
    answer &&
    [
      answer.grade,
      answer.night.interruption,
      ...answer.night.marks.map((m) => [m.slot, m.mine, m.refine, m.gap].join('/')),
    ].join(',')
  useEffect(() => {
    const c = ref.current?.getContext('2d')
    if (c) render(c, answer)
  }, [key])
  return <canvas ref={ref} aria-hidden="true" width={300} height={300} />
}
