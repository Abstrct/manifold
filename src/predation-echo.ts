import { sound, type Mix } from './hearing'
import type { Mind } from './model'
import { bearing, renderEffect, sampleRate } from './sonify'
import type { Pack } from './predation-pack'

export type Pulse = { slot: number; kind: 'ready' | 'steady' | 'yes' | 'no' | 'bearing' }
export type Breath = { text: string; pulses: Pulse[] }
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)
export function ensemble(before: Pack, after: Pack, slot: number, cut: boolean): Breath[] {
  const changes = before.lines.filter(
    (line) => !after.lines.some((l) => l.hand.id === line.hand.id && l.world.id === line.world.id),
  )
  const prior = before.lines.map((l) => ({ kind: 'bearing' as const, slot: l.hand.slot }))
  const next = after.lines.map((l) => ({ kind: 'ready' as const, slot: l.hand.slot }))
  const missing = changes.map((l) => ({ kind: 'steady' as const, slot: l.hand.slot }))
  return [
    {
      text:
        (cut ? 'Before the change' : 'Choosing one at a time') +
        ' · ' +
        prior.length +
        plural(prior.length, ' route', ' routes') +
        '. ' +
        before.seen +
        ' ore in sight.',
      pulses: prior,
    },
    {
      text: missing.length
        ? changes
            .slice(0, 2)
            .map((l) => l.hand.name + ' lets go of ' + l.world.name)
            .join('. ') +
          '.' +
          (missing.length > 2 ? ' ' + (missing.length - 2) + ' more lines change.' : '')
        : 'Every chosen route still fits.',
      pulses: missing,
    },
    {
      text:
        next.length +
        ' possible ' +
        plural(next.length, 'route', 'routes') +
        '. ' +
        after.seen +
        ' ore in sight. ' +
        after.exposed +
        ' exposed at home.',
      pulses: next,
    },
    {
      text:
        after.waits.size + plural(after.waits.size, ' hand stays', ' hands stay') + ' home. Nothing has moved.',
      pulses: [{ kind: 'steady', slot }],
    },
  ]
}
// A single stereo effect, even when twelve hands lift together. Positions
// match the ordinary sweep. Very close onsets stay distinguishable in mono.
export function renderPack(pulses: Pulse[], mix: Pick<Mix, 'mono' | 'width'>) {
  const voices = pulses.slice(0, 12)
  const channels = [new Float32Array(sampleRate * 2), new Float32Array(sampleRate * 2)] as const
  for (const [index, p] of voices.entries()) {
    const samples = renderEffect(p.kind, p.slot)
    const start = Math.round(index * sampleRate * 0.064)
    const pan = mix.mono ? 0 : Math.min(1, Math.max(-1, bearing(p.slot) * mix.width))
    const level = 0.76 / Math.sqrt(voices.length)
    for (let c = 0; c < 2; c++) {
      const gain = Math.sqrt((1 + (c ? pan : -pan)) / 2) * level
      for (let i = 0; i < samples.length && i + start < channels[c].length; i++)
        channels[c][i + start] += samples[i] * gain
    }
  }
  for (const channel of channels)
    for (let i = 0; i < channel.length; i++) channel[i] = 0.58 * Math.tanh(channel[i] / 0.58)
  return channels
}
export function hearable(m: Mind) {
  const h = m.hearing
  return (
    h.active &&
    h.mix?.level > 0 &&
    !h.mix.still &&
    !h.scanning &&
    !h.relayGate?.speaking &&
    Date.now() >= (h.relayGate?.blocked ?? 0) &&
    (h.caption?.priority ?? 0) < 70 &&
    !m.conductor.dreaming &&
    !m.conductor.shift?.active &&
    !document.hidden &&
    !sound.isolated &&
    !!sound.outer &&
    sound.ctx?.state === 'running'
  )
}
export function breathe(m: Mind, pulses: Pulse[]) {
  const ctx = sound.ctx,
    dest = sound.outer
  if (!ctx || !dest || !pulses.length || !hearable(m)) return
  const mix = m.hearing.mix
  const frames = renderPack(pulses, mix)
  const data = ctx.createBuffer(2, frames[0].length, sampleRate)
  frames.forEach((samples, i) => data.getChannelData(i).set(samples))
  const source = ctx.createBufferSource()
  source.buffer = data
  source.playbackRate.value = Math.max(0.8, Math.min(1.3, mix.pitch))
  source.connect(dest)
  let ended = false
  const release = () => {
    if (ended) return
    ended = true
    source.onended = null
    if (ctx.state !== 'closed') source.stop()
    source.disconnect()
  }
  source.onended = release
  source.start()
  if (mix.haptics && navigator.vibrate)
    navigator.vibrate(pulses[0].kind === 'steady' || pulses[0].kind === 'no' ? [40, 35, 35] : [72])
  return release
}

// One owner for the stereo strip and optional local narration. A newer
// warning may take over the speaker without being canceled by this release.
export function tell(m: Mind, phrase: Breath) {
  if (!hearable(m)) return
  const cancel = breathe(m, phrase.pulses)
  let end: (() => void) | undefined
  try {
    if (m.hearing.mix.voice) end = sound.readThought?.(phrase.text.replaceAll(' · ', '. ').slice(0, 170))
  } catch {
    /* Keep the tactile and captioned reading. */
  }
  return {
    spoken: !!end,
    stop: () => {
      cancel?.()
      end?.()
    },
  }
}
