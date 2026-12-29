import { sound } from './hearing'
import type { Mind } from './model'
import { bearing, renderEffect, sampleRate, type Effect } from './sonify'
import type { Passage, Site } from './migration-places'

type Mark = { to: boolean; line: string; cue?: 'surface' | Effect }
const sights = (site: Site) => {
  const n = site.machines.length
  return n ? n + (n === 1 ? ' machine' : ' machines') + ' on the surface.' : 'No machines on the surface.'
}
export function passageScore(v: Passage): Mark[] {
  const f = v.from,
    t = v.to
  const score: Mark[] = [
    { to: false, cue: 'bearing', line: f.name + '. My last look at sector ' + f.sector + '.' },
    { to: false, cue: 'surface', line: 'The old ground. ' + sights(f) + ' No ore below.' },
    {
      to: false,
      cue: 'fleet',
      line: f.ships + (f.ships === 1 ? ' hull' : ' hulls') + ' in orbit. ' + f.stored + ' ore in storage.',
    },
  ]
  if (t)
    score.push(
      { to: false, line: 'The ground falls silent.' },
      { to: true, cue: 'bearing', line: 'The same hand. Another sky.' },
      { to: true, cue: 'surface', line: t.name + '. Sector ' + t.sector + '. ' + t.buried + ' ore below.' },
      { to: true, cue: 'arrival', line: sights(t) + ' ' + t.spare + ' W free at first sight.' },
    )
  return score
}

// An aperiodic contact microphone. A short scrape through the sector's
// grain, a relay click at each occupied berth, then a wash of buried ore.
export function surface(site: Site) {
  let x = (site.sector ^ Number(site.id.slice(2)) ^ 0x47aa7351) >>> 0
  const noise = () => {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0
    return x / 2147483648 - 1
  }
  const strip = new Float32Array(sampleRate)
  const taps = site.machines.map(
    (m) => 0.12 + 0.17 * m.position + 0.031 * ['land', 'air', 'water', 'space'].indexOf(m.ambit),
  )
  const grain = 0.025 + (site.sector % 83) / 300
  const depth = Math.min(1, Math.log2(1 + site.buried) / 5)
  let grainy = 0,
    dark = 0
  for (let i = 0; i < strip.length; i++) {
    const t = i / sampleRate
    const n = noise()
    grainy += grain * (n - grainy)
    dark += 0.024 * (grainy - dark)
    const envelope = Math.min(1, t * 26, (1 - t) * 7)
    let b = 0
    for (const at of taps) if (t >= at && t - at < 0.08) b += Math.exp((at - t) * 76)
    const drag = 0.16 + 0.62 * (1 - t)
    strip[i] = Math.max(-0.66, Math.min(0.66, envelope * (drag * grainy + 0.33 * n * b + dark * depth * t * 5)))
  }
  return strip
}
type Sense = Pick<Mind, 'hearing' | 'conductor'>
export function audible(m: Sense) {
  const { active, scanning, mix, relayGate, caption } = m.hearing
  return (
    active &&
    mix.level > 0 &&
    !mix.still &&
    !scanning &&
    !relayGate.speaking &&
    (caption?.priority ?? 0) < 70 &&
    Date.now() >= relayGate.blocked &&
    !document.hidden &&
    !m.conductor.shift.active &&
    !m.conductor.dreaming &&
    !sound.isolated &&
    !!sound.outer &&
    sound.ctx?.state === 'running'
  )
}
export function mark(m: Sense, book: Passage, beat: Mark) {
  const ctx = sound.ctx,
    dest = sound.outer
  if (!ctx || !dest || !beat.cue || !audible(m)) return
  const site = beat.to ? book.to! : book.from
  const { mix } = m.hearing
  const samples = beat.cue === 'surface' ? surface(site) : renderEffect(beat.cue, book.slot)
  const data = ctx.createBuffer(1, samples.length, sampleRate)
  data.getChannelData(0).set(samples)
  const src = ctx.createBufferSource(),
    pan = ctx.createStereoPanner(),
    gain = ctx.createGain()
  src.buffer = data
  const direct = bearing(book.slot)
  const sweep = beat.cue === 'surface' && book.to ? (beat.to ? 0.6 : -0.6) : 0
  pan.pan.value = mix.mono ? 0 : (sweep ? direct * 0.35 + sweep : direct) * mix.width
  gain.gain.value = beat.cue === 'surface' ? 0.31 : 0.18
  src.playbackRate.value = Math.max(0.77, Math.min(1.28, mix.pitch))
  src.connect(pan).connect(gain).connect(dest)
  let stopped = false
  const stop = () => {
    if (stopped) return
    stopped = true
    if (ctx.state !== 'closed') src.stop()
    src.disconnect()
    pan.disconnect()
    gain.disconnect()
  }
  src.onended = stop
  src.start()
  if (mix.haptics && navigator.vibrate && beat.cue === 'surface') navigator.vibrate(beat.to ? [28, 45, 32] : [75])
  return stop
}
