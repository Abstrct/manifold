import { useEffect, useRef } from 'react'
import { kinds, type Pulse } from './undertone-model'

const tint = ['111,244,223', '255,177,113']
const tau = Math.PI * 2
const noise = (x: number) => Math.sin(x * 364.9831 + 39.19) * 0.5 + 0.5

// Two cross sections through the same four tasks. Positions are fixed
// across readings. The curve is logarithmic so one hand remains visible.
function paint(c: CanvasRenderingContext2D, w: number, h: number, field: Pulse, t: number) {
  c.clearRect(0, 0, w, h)
  const mid = h / 2
  const samples = Math.max(96, Math.min(290, Math.ceil(w / 4)))
  const load = field.power?.capacity ? Math.min(1, field.power.load / field.power.capacity) : 0
  const beam = c.createLinearGradient(0, 0, w, 0)
  beam.addColorStop(0, '#83d7d900')
  beam.addColorStop(0.3, '#afeeea')
  beam.addColorStop(0.65, '#fad9c3')
  beam.addColorStop(1, '#fbab8200')
  c.globalCompositeOperation = 'lighter'
  c.fillStyle = beam
  c.globalAlpha = field.power ? 0.54 + 0.22 * Math.cos(t * 1.4) : 0.26
  c.fillRect(0, mid - 0.5, w, 1)
  // Keep the load visible even if both work lists fall out of reach.
  // The center can swell independently of the counted task lights.
  if (field.power && load > 0) {
    const span = mid * (0.14 + 0.44 * load)
    for (let i = 0; i < 15; i++) {
      const f = i / 14
      c.strokeStyle = beam
      c.lineWidth = i % 5 === 0 ? 1 : 0.65
      c.globalAlpha = 0.06 + (1 - f) * 0.08
      c.beginPath()
      for (let j = 0; j <= samples; j++) {
        const x = j / samples,
          a = Math.sin(Math.PI * x)
        const wind =
          0.48 * Math.cos(4 * Math.PI * x - t * 0.52 + 2.3 * f) + 0.42 * Math.sin(6 * Math.PI * x + t * 0.32)
        c.lineTo(w * x, mid + span * a * wind * Math.sin(3 * x + 4 * f))
      }
      c.stroke()
    }
  }
  for (let band = 0; band < 2; band++) {
    const sign = band ? -1 : 1
    const jobs = band ? field.beyond : field.within
    const color = tint[band]
    const values = kinds.map((k) => jobs?.[k] ?? 0)
    c.globalAlpha = 1
    const wash = c.createLinearGradient(0, mid, 0, mid + sign * mid)
    wash.addColorStop(0, 'rgba(' + color + ',' + (0.018 + (field.power ? 0.048 + 0.15 * load : 0)) + ')')
    wash.addColorStop(0.75, 'rgba(' + color + ',0)')
    c.fillStyle = wash
    c.fillRect(0, mid, w, sign * mid)
    for (let i = 0; i < 4; i++) {
      const x = ((i + 0.5) * w) / 4
      c.fillStyle = 'rgba(' + color + ',.32)'
      c.fillRect(x, mid, 0.85, sign * 9)
      if (!values[i]) continue
      const y = mid + sign * mid * (0.25 + (0.28 * Math.log1p(values[i])) / 5)
      const r = Math.min(w / 5, mid * 0.93)
      const glow = c.createRadialGradient(x, y, 0, x, y, r)
      glow.addColorStop(0, 'rgba(' + color + ',.13)')
      glow.addColorStop(1, 'rgba(' + color + ',0)')
      c.fillStyle = glow
      c.fillRect(x - r, y - r, r * 2, r * 2)
    }
    const envelope = new Float32Array(samples + 1)
    for (let i = 0; i <= samples; i++) {
      const x = i / samples
      let y = 0
      for (let j = 0; j < 4; j++) {
        if (!values[j]) continue
        const dx = x * 4 - j - 0.5 - 0.058 * Math.sin(t * 0.55 + j * 7.83 + band)
        y += (0.26 + Math.log1p(values[j]) * 0.081) * Math.exp(-dx * dx * 8.7)
      }
      envelope[i] = y
    }
    const strands = w < 660 ? 24 : 38
    // Fine silk is the substrate. Bright grains require an observed task.
    for (let j = 0; j < strands; j++) {
      const u = j / (strands - 1)
      const time = t * (band ? 0.53 : -0.74)
      const phase = u * 4.8 + time
      const y0 = (0.5 - u) * 0.055
      const a = 0.108 + Math.max(0, 1 - u) * 0.08
      c.strokeStyle = 'rgba(' + color + ',' + (jobs ? a : 0.085) + ')'
      c.lineWidth = j % 7 === 0 ? 1 : 0.55
      c.beginPath()
      for (let i = 0; i <= samples; i++) {
        const x = i / samples
        const texture = 0.072 * Math.sin(9 * x + phase) + 0.031 * Math.sin(21 * x - 0.7 * phase)
        const curve = (0.052 + 0.079 * u + texture) * Math.sin(Math.PI * x) * (jobs ? 1 : 1.55)
        const pulse =
          envelope[i] *
          (0.62 + 0.31 * Math.sin(u * 4.1 + x * 5.2 + time * 0.62) + 0.1 * Math.cos(43 * x + phase * 1.6))
        const y = mid + sign * mid * (curve + y0 + pulse)
        c.lineTo(x * w, y)
        if (envelope[i] > 0.12 && (j * 147 + i * 103 + band) % 47 === 0) {
          c.fillStyle =
            'rgba(' + color + ',' + Math.min(1, envelope[i] * (1.25 + Math.cos(phase + i * 0.64))) + ')'
          c.fillRect(x * w, y, 1.5 + noise(i), 1.4)
        }
      }
      c.stroke()
    }
    for (let j = 0; j < 4; j++) {
      if (!values[j]) continue
      const n = Math.min(100, values[j])
      for (let i = 0; i < n; i++) {
        const seed = j * 479 + band * 739 + i * 31
        const x = (j + 0.5 + (0.16 * Math.sin(seed + t * 0.46) + 0.33 * (noise(seed) - 0.5))) / 4
        const y = mid + sign * mid * (0.24 + 0.31 * noise(seed * 57) + 0.06 * Math.sin(t + seed))
        const r = i === 0 ? 2.75 : 1.25 + noise(seed)
        c.fillStyle = 'rgba(' + color + ',.09)'
        c.beginPath()
        c.arc(x * w, y, r * 3, 0, tau)
        c.fill()
        c.fillStyle = i === 0 ? '#dce7dd' : 'rgba(' + color + ',.7)'
        c.beginPath()
        c.arc(x * w, y, r, 0, tau)
        c.fill()
      }
    }
  }
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
}

export default function UndertoneField({ pulse, quiet }: { pulse: Pulse; quiet: boolean }) {
  const element = useRef<HTMLCanvasElement>(null)
  const latest = useRef(pulse)
  latest.current = pulse
  const stillKey = quiet ? JSON.stringify(pulse) : ''
  useEffect(() => {
    const canvas = element.current,
      c = canvas?.getContext('2d')
    if (!canvas || !c) return
    let frame = 0,
      last = -100,
      width = 0,
      height = 0,
      visible = true
    function draw(now: number) {
      if (!c || !visible || document.hidden) return
      if (width && height && now - last > 45) {
        paint(c, width, height, latest.current, quiet ? 0 : now / 1000)
        last = now
      }
      if (!quiet) frame = requestAnimationFrame(draw)
    }
    function restart() {
      cancelAnimationFrame(frame)
      last = -100
      draw(performance.now())
    }
    const resize = new ResizeObserver(() => {
      width = canvas.clientWidth
      height = canvas.clientHeight
      const ratio = Math.min(2, devicePixelRatio || 1)
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      c.setTransform(ratio, 0, 0, ratio, 0, 0)
      restart()
    })
    const sight = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      restart()
    })
    resize.observe(canvas)
    sight.observe(canvas)
    document.addEventListener('visibilitychange', restart)
    return () => {
      resize.disconnect()
      sight.disconnect()
      document.removeEventListener('visibilitychange', restart)
      cancelAnimationFrame(frame)
    }
  }, [quiet, stillKey])
  return <canvas aria-hidden="true" ref={element} />
}
