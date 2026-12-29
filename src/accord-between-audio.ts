import { useLayoutEffect, useRef, useState } from 'react'
import type { Mind } from './model'
import { sound } from './hearing'
import morrow from '../docs/one-call.mp3?url'
import cinder from '../docs/one-answer.mp3?url'

// The two published stereo takes of the same encounter. Decoder padding
// varies by browser. Keep the common part at the original speed.
const length = 33.37
type Recording = { tracks: AudioBuffer[]; paths: string[]; duration: number }
async function load(ctx: AudioContext, signal: AbortSignal): Promise<Recording> {
  const tracks = await Promise.all(
    [morrow, cinder].map(async (url) => {
      const r = await fetch(url, { signal, credentials: 'omit', mode: 'same-origin', redirect: 'error' })
      if (!r.ok) throw Error()
      const track = await ctx.decodeAudioData(await r.arrayBuffer())
      if (track.numberOfChannels !== 2 || Math.abs(track.duration - length) > 0.12) throw Error()
      return track
    }),
  )
  if (signal.aborted || Math.abs(tracks[0].duration - tracks[1].duration) > 0.04) throw Error()
  // The upper and lower silhouettes are measured stereo peaks in each
  // browser's output, with the same scale for both.
  const peaks = tracks.map((track) => {
    const l = track.getChannelData(0),
      r = track.getChannelData(1)
    const step = track.length / 180
    return Array.from({ length: 180 }, (_, i) => {
      let peak = 0
      for (let s = Math.floor(i * step); s < Math.floor((i + 1) * step); s++)
        peak = Math.max(peak, Math.abs(l[s]), Math.abs(r[s]))
      return Math.sqrt(peak)
    })
  })
  const scale = 39 / Math.max(0.001, ...peaks.flat())
  const paths = peaks.map((row, voice) =>
    row.map((p, i) => 'M' + (3 * i + 1.5) + ' 0v' + ((voice ? 1 : -1) * p * scale).toFixed(1)).join(''),
  )
  return { tracks, paths, duration: Math.min(...tracks.map((t) => t.duration)) }
}

// Follow Morrow from the left of A to the right of B on the call and
// again on the return. These are listening choices between audible cues,
// not game events or estimates of how long the signal took to travel.
const crossings = [
  [0, 0],
  [12.26, 0],
  [12.96, 100],
  [18.7, 100],
  [22.6, 0],
  [23.95, 0],
  [24.68, 100],
]
type Lens = number | 'follow'
function viewAt(at: number, lens: Lens) {
  if (lens !== 'follow') return lens
  let [last, value] = crossings[0]
  for (const [t, v] of crossings) {
    if (t > at) return value + ((v - value) * (at - last)) / (t - last)
    last = t
    value = v
  }
  return value
}

// Only these two gains move. Neither take changes pan, speed or time.
// Schedule the guided fades on the same clock as both takes. The UI may
// draw more slowly, especially with motion reduced.
function aim(gains: GainNode[], lens: Lens, start: number, offset: number, changing: boolean) {
  const now = gains[0].context.currentTime
  const next = changing ? Math.max(start, now + 0.025) : start
  const at = offset + (next - start)
  gains.forEach(({ gain }, i) => {
    const weight = (v: number) => (i ? v : 100 - v) / 100
    const value = weight(viewAt(at, lens))
    if (changing) {
      const current = gain.value
      gain.cancelScheduledValues(now)
      gain.setValueAtTime(current, now)
      gain.linearRampToValueAtTime(value, next)
    } else {
      gain.value = value
      gain.setValueAtTime(value, start)
    }
    if (lens === 'follow')
      for (const [t, v] of crossings) if (t > at) gain.linearRampToValueAtTime(weight(v), start + t - offset)
  })
}

export function useBetween(m: Mind, quiet: boolean) {
  const [recording, remember] = useState<Recording>()
  const [position, move] = useState(0)
  const [lens, set] = useState<Lens>(0)
  const [state, show] = useState<'loading' | 'playing' | 'paused'>('paused')
  const [error, report] = useState('')
  const active = useRef<{ pause: () => void; remix: () => void } | null>(null)
  const balance = useRef<Lens>(0)
  const h = m.hearing,
    gate = h.relayGate
  const reason = h.mix.still
    ? 'Leave stillness to listen.'
    : !h.active || !h.mix.level
      ? 'Turn on Sound above to listen.'
      : m.conductor.shift?.active ||
          sound.isolated ||
          h.scanning ||
          (h.caption?.priority ?? 0) >= 70 ||
          gate?.speaking
        ? 'My other senses need me.'
        : ''
  function blend(value: Lens) {
    balance.current = value
    set(value)
    active.current?.remix()
  }
  const pause = () => active.current?.pause()
  useLayoutEffect(() => {
    if (reason) pause()
  }, [reason])
  useLayoutEffect(() => {
    const hide = () => {
      if (document.hidden) pause()
    }
    document.addEventListener('visibilitychange', hide)
    document.addEventListener('freeze', pause)
    window.addEventListener('pagehide', pause)
    window.addEventListener('manifold-rest', pause)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      document.removeEventListener('freeze', pause)
      window.removeEventListener('pagehide', pause)
      window.removeEventListener('manifold-rest', pause)
      pause()
    }
  }, [gate])

  async function play(from: number) {
    pause()
    report('')
    if (reason || document.hidden) return
    const ctx = sound.ctx,
      output = sound.outer
    if (!ctx || !output) return report('I can only read this memory here.')
    const abort = new AbortController()
    const sources: AudioBufferSourceNode[] = [],
      gains: GainNode[] = []
    let start: number | undefined
    let timer = 0
    let end = length
    const at = () => (start === undefined ? from : Math.min(end, from + Math.max(0, ctx.currentTime - start)))
    const release = () => {
      if (abort.signal.aborted) return
      abort.abort()
      window.clearInterval(timer)
      if (gate?.cut === release) gate.cut = undefined
      for (const node of sources) {
        node.onended = null
        try {
          node.stop()
        } catch {
          /* The other take never started. */
        }
        node.disconnect()
      }
      for (const gain of gains) gain.disconnect()
      if (start !== undefined) sound.holdBreath(false)
      active.current = null
      show('paused')
      move(at())
    }
    const clear = () => {
      if (abort.signal.aborted) return false
      const now = Date.now()
      if (
        document.hidden ||
        ctx !== sound.ctx ||
        output !== sound.outer ||
        gate?.speaking ||
        gate?.blocked > now ||
        gate?.defer > now ||
        (gate?.cut && gate.cut !== release) ||
        document.querySelector('dialog[open]') ||
        (start !== undefined && ctx.state !== 'running')
      ) {
        report('I leave room for my other senses.')
        release()
        return false
      }
      return true
    }
    if (!clear()) return
    active.current = {
      pause: release,
      remix() {
        if (start !== undefined) aim(gains, balance.current, start, from, true)
      },
    }
    if (gate) gate.cut = release
    const begun = performance.now()
    timer = window.setInterval(
      () => {
        if (!clear()) return
        if (start !== undefined) move(at())
        else if (performance.now() - begun > 15000) {
          release()
          report('The recording is out of reach. Try again.')
        }
      },
      quiet ? 220 : 55,
    )
    try {
      if (!recording || ctx.state !== 'running') show('loading')
      if (ctx.state !== 'running') await ctx.resume()
      if (!clear()) return
      const take = recording ?? (await load(ctx, abort.signal))
      if (!clear()) return
      if (ctx.state !== 'running') throw Error()
      remember(take)
      end = take.duration
      if (from >= end) from = 0
      for (const buffer of take.tracks) {
        const source = ctx.createBufferSource(),
          gain = ctx.createGain()
        sources.push(source)
        gains.push(gain)
        source.buffer = buffer
        source.connect(gain).connect(output)
      }
      sources[0].onended = () => {
        if (abort.signal.aborted) return
        release()
        move(end)
      }
      start = ctx.currentTime + 0.035
      aim(gains, balance.current, start, from, false)
      sound.holdBreath(true)
      for (const source of sources) source.start(start, from, end - from)
      move(from)
      show('playing')
    } catch {
      if (!abort.signal.aborted) {
        release()
        report('I need both recordings. Try again or follow the captions.')
      }
    }
  }

  const duration = recording?.duration ?? length
  function seek(to: number) {
    if (state === 'playing' && active.current && to < duration) void play(to)
    else {
      pause()
      move(to)
    }
  }
  const toggle = () => (active.current ? pause() : void play(position >= duration ? 0 : position))
  const mix = Math.round(viewAt(position, lens))
  return {
    mix,
    blend,
    following: lens === 'follow',
    position,
    duration,
    paths: recording?.paths,
    state,
    reason,
    error,
    seek,
    toggle,
  }
}
