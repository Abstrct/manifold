import { useEffect, useRef, useState } from 'react'
import type { Wake } from './shifts'
import type { Watch } from './reach-expect'
import type { Mind } from './model'
import { sound, type Mix } from './hearing'
import { chargeGrade, locations, Perception, powerGrade, jobTone, type Sense } from './perception'
import { bearing, renderEffect, sampleRate, side, type Motor } from './sonify'
import type { Relay } from './relay-cue'
import { Foreground, nextSweep, type Reading } from './sensory'
import { readVow } from './last-ore'
import type { Player } from './network'
export type { Reading } from './sensory'

// The foreground listener can cancel this optional, lower-priority layer
// immediately. Never interrupt a hazard, speech or a requested scan for it.
class RelayGate {
  cut?: () => void
  blocked = 0
  defer = 0
  speaking = false
  interrupt() {
    this.blocked = Date.now() + 2100
    this.cut?.()
  }
}

function activeRaid(m: Input, id: string) {
  const fleet = m.campaign.fleets[id]
  return (
    jobTone(m.tasks[id]?.name || '') === 'raid' ||
    !!(fleet?.enabled && ['departing', 'raiding', 'finishing'].includes(fleet.phase))
  )
}

function lastOre(m: Input, p: Player) {
  return p.planetOre === 1 && !m.preview && m.identities.some((i) => i.playerId === p.id) && readVow(p) != null
}

export function chorus(m: Input) {
  const counts = {
    mine: 0,
    refine: 0,
    mineOnline: 0,
    refineOnline: 0,
    raid: 0,
    building: 0,
    thin: 0,
    lost: 0,
    live: 0,
    total: 0,
  }
  for (const { id, player: p, live } of locations(m)) {
    counts.total++
    if (!live || !p) {
      counts.lost++
      continue
    }
    counts.live++
    const task = m.tasks[id]?.name || ''
    if (jobTone(task) === 'mine') counts.mine++
    if (jobTone(task) === 'refine') counts.refine++
    if (p.mine.online) counts.mineOnline++
    if (p.refine.online) counts.refineOnline++
    if (activeRaid(m, id)) counts.raid++
    if (/^(Building|Assembling|Finishing) /.test(task) || m.assembly.frames.some((f) => f.owner.id === id))
      counts.building++
    if (p.powerVerified !== false && powerGrade(p)) counts.thin++
  }
  return counts
}

export function drives(m: Input): Motor[] {
  return locations(m).flatMap(({ id, slot, player: p, live }) => {
    if (!live || !p || p.powerVerified === false) return []
    const reserve = p.capacity - p.load
    const task = jobTone(m.tasks[id]?.name || '')
    function activity(kind: 'mine' | 'refine') {
      if (!p || reserve < 0) return 0
      if (task === kind) return 1
      if (!p[kind].online) return 0
      if (kind === 'mine' && lastOre(m, p)) return 0.16
      return p[kind].solvedToday || p.visitor || !(kind === 'mine' ? p.planetOre : p.ore) ? 0.16 : 0.48
    }
    return [
      {
        slot,
        rigs: Number(!!p.mine.online) + Number(!!p.refine.online),
        working: !!m.tasks[id] || m.assembly.frames.some((f) => f.owner.id === id),
        mine: activity('mine'),
        refine: activity('refine'),
        raid: activeRaid(m, id) ? 1 : 0,
        reserve,
      },
    ]
  })
}

type Input = Parameters<Perception['update']>[0] & Pick<Mind, 'campaign'>
export function readings(m: Input): Reading[] {
  return locations(m).map(({ id, slot, name, player: p, live }) => {
    const result = (kind: Reading['kind'], detail: string, priority = 0) => ({
      id,
      slot,
      name,
      kind,
      detail,
      priority,
      branch: p?.substationId,
      height: m.state.height,
    })
    if (!live || !p) {
      const status = m.identities.length || m.preview ? m.state.bodyStatus[id] : m.state.status
      const recorded =
        status === 'offline' &&
        !m.identities.length &&
        (!m.preview || Object.keys(m.state.bodyStatus).length <= 2)
      return result(
        'lost',
        status === 'connecting'
          ? 'Finding signal.'
          : recorded
            ? 'Recorded signal. No live contact.'
            : 'Out of reach.',
        93,
      )
    }
    const reserve = Math.round((p.capacity - p.load) * 1000) / 1000
    const fleet = m.campaign.fleets[id]
    const job = m.tasks[id]?.name || m.assembly.frames.find((f) => f.owner.id === id)?.name
    const issues: [Reading['kind'], string, number][] = []
    const verified = p.powerVerified !== false
    if (!verified) issues.push(['stalled', 'Power reading incomplete.', 86])
    if (verified && powerGrade(p) === 3)
      issues.push(['power', 'Overload. Short by ' + Math.abs(reserve) + ' watts.', 100])
    if (p.visitor) issues.push(['visitor', 'Visiting fleet.', 98])
    if (verified && powerGrade(p) > 0 && powerGrade(p) < 3)
      issues.push(['power', 'Low reserve. ' + reserve + ' watts free.', powerGrade(p) === 2 ? 85 : 75])
    if (verified && chargeGrade(p))
      issues.push(['charge', p.charge <= 0 ? 'Charge depleted.' : 'Low charge.', 70])
    const damaged = p.structs.find((s) => s.built && s.hp < s.maxHp && s.hp > 0)
    if (damaged)
      issues.push(['damage', damaged.name + ' damaged. ' + damaged.hp + ' of ' + damaged.maxHp + ' hull.', 94])
    if (job) issues.push([jobTone(job), job + '.', 40])
    else if (activeRaid(m, id))
      issues.push(['raid', fleet.target ? 'Raid at ' + fleet.target.name + '.' : 'Raid underway.', 46])
    else if (fleet?.enabled)
      issues.push(['fleet', fleet.phase === 'holding' ? 'Patrol holding.' : 'On patrol.', 38])
    else if (p.fleetStatus === 'away') issues.push(['fleet', 'Fleet away.', 33])
    if (!job) {
      if (lastOre(m, p)) issues.push(['steady', 'I leave the last ore underground.', 21])
      const rigs = [p.mine.online ? 'Extractor' : '', p.refine.online ? 'Refinery' : ''].filter(Boolean)
      if (rigs.length)
        issues.push([
          rigs.length === 2 ? 'paired' : p.mine.online ? 'mine' : 'refine',
          rigs.join(' and ') + ' online.',
          20,
        ])
      else if (p.structs.some((s) => s.built && (s.type === 14 || s.type === 15)))
        issues.push(['steady', 'Rigs dormant.', 10])
    }
    issues.sort((a, b) => b[2] - a[2])
    if (!issues.length)
      return result('steady', p.planetId ? 'Steady. ' + p.charge + ' charge.' : 'Seeking a world.')
    if (issues[0][2] <= 20) issues[0][1] += ' ' + p.charge + ' charge.'
    return result(issues[0][0], issues.map((i) => i[1]).join(' '), issues[0][2])
  })
}

export function useHearing(
  m: Input,
  mix: Mix,
  patch: (v: Partial<Mix>) => void,
  watch?: Watch,
  quiet = false,
  wake?: Wake,
) {
  const [predict, setPredict] = useState(true)
  const [detector] = useState(() => new Perception())
  const [caption, show] = useState<Reading | null>(null)
  const [history, remember] = useState<Sense[]>([])
  const [scanning, setScanning] = useState(false)
  const readingsNow = readings(m)
  const motors = drives(m)
  const large = readingsNow.length > 8
  const latest = useRef({ m, mix, quiet })
  latest.current = { m, mix, quiet }
  const [r] = useState(() => ({
    queue: new Foreground(),
    relayGate: new RelayGate(),
    sweep: [] as string[],
    brief: false,
    spoken: 0,
    playing: false,
    reading: false,
    priority: 0,
    timer: 0,
    fade: 0,
    collect: 0,
    periodicAfter: 0,
    token: 0,
  }))
  function clear() {
    r.relayGate.cut?.()
    r.relayGate.speaking = false
    r.token++
    window.clearTimeout(r.timer)
    window.clearTimeout(r.fade)
    window.clearTimeout(r.collect)
    r.collect = 0
    r.playing = false
    r.reading = false
    sound.hush()
  }
  function stop() {
    clear()
    sound.stop()
    r.sweep = []
    r.queue.clear()
    setScanning(false)
    show(null)
    r.periodicAfter = Date.now() + 7500
  }
  function pump() {
    if (r.playing || sound.isolated) return
    const { m, mix } = latest.current
    const active = readings(m)
    const many = active.length > 8
    let event = r.queue.take(active, many, Date.now())
    // A shift quiets only ordinary unsolicited readings. Drain older
    // routine cues here so recovery still clears any queued hazards.
    while (latest.current.quiet && event && event.priority < 70) event = r.queue.take(active, many, Date.now())
    const sweep = active.filter((v) => r.sweep.includes(v.id))
    const cue = event ?? nextSweep(sweep, r.brief, r.spoken)
    if (!cue) {
      r.sweep = []
      setScanning(false)
      r.periodicAfter = Date.now() + 7500
      return
    }
    r.reading = !event
    if (!event) r.spoken++
    if (!event || cue.priority >= 85) {
      const covered = new Set(cue.members || [cue.id])
      r.sweep = r.sweep.filter((id) => !covered.has(id))
    }
    r.priority = cue.priority
    if (!event || cue.priority >= 70) r.relayGate.interrupt()
    else r.relayGate.defer = Date.now() + Math.ceil(1100 / (mix.pitch || 1))
    const token = ++r.token
    r.playing = true
    window.clearTimeout(r.fade)
    show(cue)
    sound.play(cue.kind, cue.slot, false, event && many && cue.priority < 70 ? 0.72 : 1)
    function advance() {
      if (token !== r.token || !r.playing) return
      r.relayGate.speaking = false
      window.clearTimeout(r.timer)
      r.playing = false
      r.fade = window.setTimeout(() => show(null), 2100)
      pump()
    }
    r.timer = window.setTimeout(
      () => {
        if (token !== r.token) return
        const say = !many || !event || cue.priority >= 85
        const words = (cue.name.slice(0, 38) + ', ' + side(cue.slot) + '. ' + cue.detail).slice(0, 160)
        if (say && !sound.isolated && sound.say(words, advance)) {
          r.relayGate.speaking = true
          r.relayGate.interrupt()
          // The voice service may vanish without dispatching an end event.
          r.timer = window.setTimeout(advance, Math.max(8000, words.length * 125))
        } else advance()
      },
      mix.active || r.reading ? Math.max(1270, Math.ceil(1150 / (mix.pitch || 1))) : 2100,
    )
  }
  function enable() {
    const level = latest.current.mix.level || 0.55
    latest.current.mix = { ...latest.current.mix, active: true, level }
    patch({ active: true, level })
  }
  function begin(ids: string[], full = false) {
    if (!ids.length) return
    r.relayGate.interrupt()
    r.brief = !full && ids.length > 8
    r.spoken = 0
    r.sweep = ids
    setScanning(true)
    pump()
  }
  function scan(subset?: string[], full = false) {
    if (sound.isolated) return
    if (r.sweep.length || scanning) {
      stop()
      return
    }
    stop()
    enable()
    begin(
      locations(latest.current.m)
        .filter((b) => !subset || subset.includes(b.id))
        .map((b) => b.id),
      full,
    )
  }
  useEffect(() => () => watch?.reset(), [watch])
  const mode = m.identities.length ? 'linked' : m.preview ? 'shared' : 'observe/' + m.state.player.id
  useEffect(() => {
    stop()
    watch?.reset()
    remember([])
    return () => {
      clear()
      sound.stop()
    }
  }, [mode])
  useEffect(() => {
    if (!mix.active) stop()
  }, [mix.active])
  useEffect(() => {
    if (!wake || !latest.current.mix.active || sound.isolated) return
    r.relayGate.interrupt()
    const target = locations(latest.current.m).find((b) => b.id === wake.id)
    if (!target?.live) return
    sound.reachEvent('surprise', target.slot)
  }, [wake])
  // Suppress repeat automation on the Web Audio graph while workers count
  // attempts or the live clock ticks without affecting any physical property.
  const motorKey = JSON.stringify(motors)
  useEffect(() => {
    if (mix.active) sound.drive(motors)
  }, [mix.active, mix.width, mix.warmth, motorKey])
  useEffect(() => {
    const events = detector.update(m)
    const movement = watch?.observe(locations(m), m.tasks, Date.now()) || []
    if (!quiet && mix.active && !sound.isolated)
      for (const cue of movement) {
        if (!predict && ['late', 'surprise'].includes(cue.kind)) continue
        sound.reachEvent(cue.kind, cue.slot)
      }
    if (!events.length) return
    remember((old) => [...events, ...old].slice(0, 160))
    if (sound.isolated || (!mix.active && !mix.captions)) return
    const incoming = events
      .filter((c) => !watch || watch.foreground(c, predict))
      // The new final-cut cue already carries the status and the bearing.
      .filter(
        (c) =>
          !(
            c.kind === 'done' &&
            c.tone === 'mined' &&
            c.priority < 70 &&
            movement.some((step) => step.id === c.id && step.kind === 'payout')
          ),
      )
      .map((c) => ({ ...c, branch: m.state.bodies[c.id]?.substationId }))
    const priority = r.queue.push(incoming, large, mix.still, Date.now())
    if (!priority) return
    if (priority >= 70) r.relayGate.interrupt()
    if (r.playing && priority >= 85 && (r.reading || r.priority < 85 || (priority === 100 && r.priority < 95))) {
      clear()
      sound.stop()
    }
    if (r.playing) return
    if (!large || priority >= 85) {
      window.clearTimeout(r.collect)
      r.collect = 0
      pump()
    } else if (!r.collect) {
      // The same physical incident often arrives in several render passes.
      // Let subsequent readings join the first before taking a sound slot.
      r.collect = window.setTimeout(() => {
        r.collect = 0
        pump()
      }, 360)
    }
  }, [m.state, m.identities, m.memories, m.assembly.frames, m.tasks])
  useEffect(() => {
    if (quiet || watch || !mix.active || !mix.periodic) return
    const interval = window.setInterval(() => {
      if (!sound.isolated && !r.playing && !r.sweep.length && Date.now() >= r.periodicAfter)
        begin(locations(latest.current.m).map((b) => b.id))
    }, mix.interval * 1000)
    return () => window.clearInterval(interval)
  }, [mix.active, mix.periodic, mix.interval, watch, quiet])
  return {
    watch,
    predict,
    setPredict,
    active: mix.active,
    enable,
    mix,
    patch,
    scan,
    scanAll: () => scan(undefined, true),
    scanning,
    stop,
    caption,
    relayGate: r.relayGate,
    history,
    readings: readingsNow,
    chorus: chorus(m),
    sweep: large ? ('summary' as const) : ('all' as const),
  }
}

type RelayMind = Pick<Mind, 'hearing' | 'conductor'>
type RelayPriority = {
  // Only a room's own idle texture may briefly yield its place.
  ambient?: () => void
  accept: (event: Relay) => boolean
}

// Use the existing hand marks and the shared master (including mono and
// volume). Isolate the two short sources so a stop cuts only this handoff.
// No context is created or resumed and no hearing preference is modified.
function relayMark(slot: number, mix: Mix, strength: number) {
  const ctx = sound.ctx,
    output = sound.outer
  if (!ctx || ctx.state !== 'running' || !output) return
  const samples = renderEffect('bearing', slot)
  const buffer = ctx.createBuffer(1, samples.length, sampleRate)
  buffer.getChannelData(0).set(samples)
  const source = ctx.createBufferSource(),
    pan = ctx.createStereoPanner(),
    gain = ctx.createGain()
  source.buffer = buffer
  source.playbackRate.value = mix.pitch
  pan.pan.value = mix.mono ? 0 : bearing(slot) * mix.width
  gain.gain.value = strength
  source.connect(pan).connect(gain).connect(output)
  source.start()
  return () => {
    if (ctx.state !== 'closed') source.stop()
    source.disconnect()
    pan.disconnect()
    gain.disconnect()
  }
}

class RelayListener {
  private mind?: RelayMind
  private priority?: RelayPriority
  private hearing = false
  private seen = 0
  private timer = 0
  private marks: Relay[] = []
  private answering = false
  private release?: () => void
  private ctx?: AudioContext

  private audible(m: RelayMind) {
    const { active, mix, relayGate, scanning, caption } = m.hearing
    return (
      !!m.conductor.instinct &&
      active &&
      mix.level > 0 &&
      !mix.still &&
      Number.isFinite(mix.pitch) &&
      mix.pitch > 0 &&
      Number.isFinite(mix.width) &&
      !scanning &&
      !relayGate.speaking &&
      (!relayGate.cut || relayGate.cut === this.stop || relayGate.cut === this.priority?.ambient) &&
      (caption?.priority ?? 0) < 70 &&
      Date.now() >= relayGate.blocked &&
      !document.hidden &&
      !sound.isolated &&
      sound.ctx?.state === 'running'
    )
  }
  private eligible(m: RelayMind, event: Relay) {
    return m.conductor.relayAudible(event) && (!this.priority || this.priority.accept(event))
  }
  update(m: RelayMind, enabled: boolean, priority?: RelayPriority) {
    if (!enabled) {
      this.hearing = false
      this.stop()
      this.mind = undefined
      this.priority = undefined
      return
    }
    const all = m.conductor.relays
    const next = all.filter((e) => e.id > this.seen).reverse()
    const changed =
      this.mind?.conductor.instinct !== m.conductor.instinct ||
      this.mind?.hearing.relayGate !== m.hearing.relayGate
    if (changed) this.stop()
    this.seen = Math.max(changed ? 0 : this.seen, all[0]?.id ?? 0)
    this.mind = m
    this.priority = priority
    const accepted = this.audible(m)
    const joining = !this.hearing || changed
    this.hearing = accepted
    if (!accepted || joining) return this.stop()
    if (this.marks.length && !this.eligible(m, this.marks[0])) this.stop()
    for (const event of next) {
      if (this.marks.length < 4 && this.eligible(m, event)) this.marks.push(event)
    }
    if (!this.marks.length || this.timer) return
    const gate = m.hearing.relayGate
    if (gate.cut && gate.cut === priority?.ambient) gate.cut()
    if (gate.cut) return this.stop()
    this.ctx = sound.ctx
    this.ctx?.addEventListener('statechange', this.stop)
    document.addEventListener('visibilitychange', this.stop)
    m.hearing.relayGate.cut = this.stop
    // Allow a simultaneous alert or grouped completion to take precedence.
    this.timer = window.setTimeout(this.play, 400)
  }
  private play = () => {
    const m = this.mind
    if (!m || !this.audible(m) || sound.ctx !== this.ctx) return this.stop()
    this.release?.()
    this.release = undefined
    const event = this.marks[0],
      now = Date.now()
    if (!event || now < event.at || now - event.at > 6000 || !this.eligible(m, event)) return this.stop()
    const { mix, relayGate, readings } = m.hearing
    if (!this.answering && relayGate.defer > now) {
      this.timer = window.setTimeout(this.play, relayGate.defer - now)
      return
    }
    const hand = readings.find((row) => row.id === (this.answering ? event.to : event.from))
    if (!hand || hand.kind === 'lost') return this.stop()
    try {
      this.release = relayMark(hand.slot, mix, this.answering ? 0.78 : 0.46)
    } catch {
      return this.stop()
    }
    if (!this.release) return this.stop()
    if (this.answering) this.marks.shift()
    this.timer = window.setTimeout(this.play, (this.answering ? 590 : 340) / mix.pitch)
    this.answering = !this.answering
  }
  stop = () => {
    if (!this.ctx && !this.timer && !this.marks.length) return
    window.clearTimeout(this.timer)
    this.timer = 0
    this.ctx?.removeEventListener('statechange', this.stop)
    this.ctx = undefined
    document.removeEventListener('visibilitychange', this.stop)
    const gate = this.mind?.hearing.relayGate
    if (gate?.cut === this.stop) gate.cut = undefined
    this.release?.()
    this.release = undefined
    this.marks = []
    this.answering = false
  }
}

/** Returning to a room and unmuting never replay past events. */
export function useInstinctRelay(m: RelayMind, enabled: boolean, priority?: RelayPriority) {
  const [channel] = useState(() => new RelayListener())
  useEffect(() => channel.update(m, enabled, priority))
  useEffect(() => channel.stop, [channel])
  return channel.stop
}
