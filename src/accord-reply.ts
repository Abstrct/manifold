// A reply can only follow an observed edge from a particular ship. A receipt
// by itself never establishes what the other player did. No timer can move us.
import type { Mind } from './model'
import type { Receipt } from './orders'
import { dutyFor, verifiedPledges, reserveFor } from './collective'
import { outstanding } from './conductor'
import { dreamScope } from './dream-archive'
import { mainDrive, restoreWill } from './will'
import { fresh } from './contact'
import { introductions } from './accord-intro'
import { latestParcel } from './accord-inbox'
import type { Frame } from './accord-memory'
import {
  control,
  current,
  guildId,
  occupied,
  playerId,
  ready,
  shift,
  type Pair,
  type Side,
} from './accord-sensor'

export type Scene = {
  m: Mind
  own: string
  peer: string
  local: string[]
  frame: Frame | null
  enabled: boolean
  audible: boolean
}
export type Leg = 'water' | 'land'
export type Stage =
  'settling' | 'armed' | 'calling' | 'seeking' | 'together' | 'leaving' | 'folding' | 'returning' | 'complete'
const duration = 300_000,
  exchange = 180_000,
  legWindow = 15_000
const uncertain = 'I lost the thread between us.'
const changed = 'A voice, ship or home changed.'
const busy = 'This hand has other work.'
const muted = 'I am no longer listening.'
const expired = 'Our time to answer passed.'
const grounded = 'I need both ships at home on land.'
const interrupted = 'The rhythm changed. I let it go.'
const permission = 'I need a clear reading of my own hand.'
const stale = 'I need a new glimpse of both ships.'
const enough = 'I need my usual power reserve and both orbits clear.'

export class ReplyHeld extends Error {}
function requireIt(fact: unknown, reason: string): asserts fact {
  if (!fact) throw new ReplyHeld(reason)
}
export function knownCaller(own: string, peer: string) {
  return playerId(own) && playerId(peer) && own !== peer && introductions(own).voices.includes(peer)
}
function stored(key: string, other: string) {
  try {
    const list: unknown = JSON.parse(localStorage.getItem('echo.' + key) ?? '[]')
    return !Array.isArray(list) || !list.every(playerId) || list.includes(other)
  } catch {
    return true
  }
}
function quiet(m: Mind) {
  try {
    const scope = dreamScope(m)
    const saved = JSON.parse(localStorage.getItem('echo.will.v1.' + scope) ?? 'null')
    return !scope || mainDrive(restoreWill(saved).weights) === 'Silence'
  } catch {
    return true
  }
}

function clear(side: Side, pair: Pair, now: number) {
  const contact = side.contact
  return (
    playerId(side.id) &&
    guildId(side.guild) &&
    /^2-[1-9]\d{0,18}$/.test(side.world) &&
    /^9-[1-9]\d{0,18}$/.test(side.fleet) &&
    /^5-[1-9]\d{0,18}$/.test(side.ship) &&
    side.visitor === false &&
    side.fleetHome === true &&
    side.margin != null &&
    Number.isFinite(side.margin) &&
    side.margin >= 0 &&
    contact &&
    fresh(contact, now) &&
    contact.at === pair.at &&
    contact.height === pair.height &&
    contact.there === false &&
    contact.owner === side.id &&
    contact.fleet === side.fleet &&
    contact.ship === side.ship &&
    contact.position === side.world
  )
}
const pin = (side: Side) =>
  [side.id, side.guild, side.world, side.fleet, side.ship, side.station, side.name].join('/')
function sample(p: Pair): Pair {
  const copy = (s: Side) => ({ ...s, contact: s.contact && { ...s.contact } })
  return { ...p, near: copy(p.near), far: copy(p.far) }
}
const positions = (p: Pair) => [p.near.contact!.layer, p.far.contact!.layer].join('/')
const same = (p: Pair, q: Pair) => pin(p.near) === pin(q.near) && pin(p.far) === pin(q.far)
const sameBeat = (a: Pair, b: Pair) => a.height === b.height && positions(a) === positions(b)
function intact(scene: Scene, pair: Pair, now: number, buffer = 25) {
  const { m, own, peer, local } = scene
  const a = pair.near,
    b = pair.far
  requireIt(!document.hidden && scene.enabled && !latestParcel(), muted)
  requireIt(
    a.id === own &&
      b.id === peer &&
      own !== peer &&
      a.world !== b.world &&
      a.ship !== b.ship &&
      a.fleet !== b.fleet,
    changed,
  )
  requireIt(
    !local.includes(peer) &&
      !m.identities.some((i) => i.playerId === peer) &&
      !stored('bodyBearings', peer) &&
      !stored('voices.' + own + '.' + a.guild + '.muted', peer) &&
      knownCaller(own, peer),
    muted,
  )
  requireIt(current(pair, now) && clear(a, pair, now) && clear(b, pair, now), uncertain)
  const actor = m.identities.find((i) => i.playerId === own)
  const home = ready(m, own, now)
  requireIt(
    home &&
      actor &&
      control(actor) &&
      actor.address &&
      actor.planetId === a.world &&
      actor.fleetId === a.fleet &&
      actor.guildId === a.guild &&
      home.planetId === a.world &&
      home.fleetId === a.fleet &&
      home.fleetLocation === a.world &&
      home.fleetStatus === 'onStation' &&
      home.visitor === '',
    permission,
  )
  const ships = home.structs.filter((s) => s.type === 1 && s.locationId === a.fleet)
  const ship = ships[0]
  requireIt(
    ships.length === 1 &&
      ship.id === a.ship &&
      ship.online === true &&
      ship.built === true &&
      Number.isSafeInteger(ship.hp) &&
      ship.hp > 0 &&
      (ship.ambit === 'land' || ship.ambit === 'water'),
    permission,
  )
  const pledges = verifiedPledges()
  requireIt(pledges, 'I cannot read my promises.')
  requireIt(!quiet(m) && !m.hearing.mix.still, 'My need for silence keeps this hand still.')
  requireIt(
    !occupied(m, own) &&
      !m.afterTurn?.active &&
      !m.campaign.war?.active &&
      !m.campaign.catching &&
      !dutyFor(pledges, own, now),
    busy,
  )
  const reserve = Math.max(buffer, m.conductor.options.reserve ?? 25),
    need = reserve + reserveFor(pledges, own, now)
  requireIt(Number.isFinite(need) && a.margin! >= need && home.capacity - home.load >= need, enough)
  return { address: actor.address, layer: ship.ambit, reserve }
}
function opening(scene: Scene, now: number) {
  const pair = scene.frame?.pair
  requireIt(pair, stale)
  const local = intact(scene, pair, now)
  requireIt(
    scene.m.chronicle && !outstanding(scene.m, { id: scene.own, address: local.address }),
    'An earlier order needs review.',
  )
  requireIt(
    positions(pair) === 'land/land' &&
      local.layer === 'land' &&
      !scene.frame?.caller &&
      shift(scene.m, scene.own, scene.peer, pair, now)?.ambit === 'air',
    grounded,
  )
  return { pair, local }
}
export function readiness(scene: Scene, now: number) {
  try {
    opening(scene, now)
    if (!navigator.locks) return 'I need a browser that can keep one reply at a time.'
    return ''
  } catch (e) {
    return e instanceof ReplyHeld ? e.message : uncertain
  }
}

type Seen = { at: number; height: number }
const seen = (pair: Pair): Seen => ({ at: pair.at, height: pair.height })
function only(f: Frame, side: 'near' | 'far', kind: 'answer' | 'call' | 'clear') {
  return f.pulses.length === 1 && f.pulses[0].side === side && f.pulses[0].kind === kind
}

// One instance belongs to one button press. A new arm always starts from
// scratch. It has no serialization, replay or repeating branch.
export class Reply {
  readonly started = Date.now()
  private readonly tick = performance.now()
  private readonly anchor: Pair
  private readonly address: string
  private readonly reserve: number
  private last: Pair
  private call?: Seen
  private together?: Seen
  private closure?: Seen
  private rest?: Seen
  private waterHeight = 0
  private landHeight = 0
  private flight?: Leg
  stage: Stage = 'settling'
  constructor(scene: Scene) {
    const { pair, local } = opening(scene, this.started)
    this.anchor = this.last = sample(pair)
    this.address = local.address
    this.reserve = local.reserve
  }
  get own() {
    return this.anchor.near.id
  }
  get peer() {
    return this.anchor.far.id
  }
  get name() {
    return this.anchor.far.name
  }
  get end() {
    return Math.min(this.started + duration, this.call ? this.call.at + exchange : Infinity)
  }
  get risk() {
    return !!this.call && !this.landHeight
  }
  get aboard() {
    return this.landHeight > 0
  }

  private verify(scene: Scene, pair: Pair, now: number) {
    const span = now - this.started
    const monotonic = performance.now() - this.tick
    requireIt(
      span >= 0 && monotonic >= 0 && monotonic < duration && Math.abs(span - monotonic) < 5000 && now < this.end,
      expired,
    )
    requireIt(scene.audible && scene.m.hearing.active && scene.m.hearing.mix.level > 0, muted)
    requireIt(same(this.anchor, pair), changed)
    const local = intact(scene, pair, now, this.reserve)
    requireIt(local.address === this.address, permission)
    return local.layer
  }
  private trigger(leg: Leg) {
    requireIt(!this.flight && !(leg === 'water' ? this.waterHeight : this.landHeight), interrupted)
    this.flight = leg
    this.stage = leg === 'water' ? 'calling' : 'folding'
    return leg
  }

  // An observation, dispatch and later receipt can reach React in any order.
  // Latch the first water/air sighting, then require our own receipt to be
  // no later than it before considering a return. Never infer a missed edge.
  next(scene: Scene): Leg | undefined {
    const now = Date.now(),
      f = scene.frame
    requireIt(f, uncertain)
    const p = f.pair,
      old = this.last
    const layer = this.verify(scene, p, now)
    requireIt(
      p.at >= old.at &&
        current(old, p.at) &&
        p.height >= old.height &&
        (p.at !== old.at || sameBeat(old, p)) &&
        (p.height !== old.height || sameBeat(old, p)),
      uncertain,
    )
    const shape = positions(p)
    this.last = sample(p)
    if (!this.call) {
      requireIt(layer === 'land', interrupted)
      if (shape === 'land/land') {
        requireIt(!f.caller, interrupted)
        if (p.at > this.started && p.height > this.anchor.height) this.stage = 'armed'
        return
      }
      requireIt(
        this.stage === 'armed' &&
          shape === 'land/air' &&
          positions(old) === 'land/land' &&
          p.height > old.height &&
          p.at > old.at &&
          f.caller === 'far' &&
          f.began === p.at &&
          !f.answered &&
          only(f, 'far', 'call'),
        'Their call came before we were ready.',
      )
      requireIt(now + legWindow < this.end, expired)
      this.call = seen(p)
      return this.trigger('water')
    }
    if (!this.rest && shape === 'land/land') {
      requireIt(
        this.closure &&
          (this.flight === 'land' || this.landHeight > 0) &&
          f.done &&
          p.height > this.closure.height &&
          positions(old) === 'water/land' &&
          only(f, 'near', 'clear'),
        interrupted,
      )
      this.rest = seen(p)
    }
    if (this.rest) {
      requireIt(shape === 'land/land' && !f.caller, interrupted)
      if (this.landHeight) {
        requireIt(this.rest.height >= this.landHeight, uncertain)
        this.stage = 'complete'
      }
      return
    }
    requireIt(f.caller === 'far' && f.began === this.call.at, interrupted)
    if (!this.together) {
      if (shape === 'land/air') {
        requireIt(!f.answered && now - this.call.at < 30_000, uncertain)
        return
      }
      requireIt(
        shape === 'water/air' && p.height > this.call.height && f.answered && only(f, 'near', 'answer'),
        interrupted,
      )
      this.together = seen(p)
    }
    requireIt(f.answered && this.together.height >= this.waterHeight, uncertain)
    if (!this.closure) {
      if (shape === 'water/air') {
        if (this.waterHeight) this.stage = 'together'
        return
      }
      requireIt(
        shape === 'water/land' &&
          positions(old) === 'water/air' &&
          p.height > this.together.height &&
          only(f, 'far', 'clear'),
        interrupted,
      )
      this.closure = seen(p)
      this.stage = 'leaving'
    }
    requireIt(shape === 'water/land', interrupted)
    if (!this.flight && !this.landHeight) {
      requireIt(now - this.closure.at < legWindow, expired)
      if (this.waterHeight && layer === 'water') return this.trigger('land')
    } else requireIt(now - this.closure.at < 30_000, uncertain)
  }

  order(leg: Leg) {
    return { kind: 'shift' as const, structId: this.anchor.near.ship, ambit: leg }
  }
  permit(scene: Scene, leg: Leg, extra?: Pair) {
    try {
      const f = scene.frame,
        now = Date.now()
      if (!f || !this.call || this.flight !== leg || this.rest || f.caller !== 'far' || f.began !== this.call.at)
        return false
      const branch = leg === 'water'
      if (
        branch
          ? !!f.answered || !!this.together || !!this.closure || !!this.waterHeight
          : !f.answered ||
            !this.together ||
            !this.closure ||
            !this.waterHeight ||
            this.together.height < this.waterHeight ||
            !!this.landHeight
      )
        return false
      const edge = branch ? this.call : this.closure!
      if (now < edge.at || now - edge.at >= legWindow) return false
      const healthy = (pair: Pair) => {
        this.verify(scene, pair, now)
        if (
          pair.at < this.last.at ||
          pair.height < this.last.height ||
          positions(pair) !== (branch ? 'land/air' : 'water/land')
        )
          return false
        const move = shift(scene.m, this.own, this.peer, pair, now)
        return move?.structId === this.anchor.near.ship && move.ambit === leg
      }
      if (!healthy(f.pair) || outstanding(scene.m, { id: this.own, address: this.address })) return false
      if (extra) {
        // The extra reading can precede a newer identical normal refresh.
        if (
          extra.at < edge.at ||
          extra.height < edge.height ||
          now - extra.at >= 9000 ||
          positions(extra) !== positions(f.pair)
        )
          return false
        this.verify(scene, extra, now)
        if (extra.at >= f.pair.at ? extra.height < f.pair.height : extra.height > f.pair.height) return false
      }
      return true
    } catch {
      return false
    }
  }
  confirm(leg: Leg, receipt: Receipt) {
    requireIt(this.flight === leg && !!this.call, interrupted)
    requireIt(receipt.status !== 'rejected', 'My ship refused the movement.')
    const edge = leg === 'water' ? this.call : this.closure!
    const height = receipt.height
    requireIt(
      receipt.status === 'confirmed' && !!height && Number.isSafeInteger(height) && height >= edge.height,
      'My movement is uncertain. I won’t repeat it.',
    )
    this.flight = undefined
    if (leg === 'water') {
      this.waterHeight = height
      this.stage = 'seeking'
    } else {
      this.landHeight = height
      this.stage = 'returning'
    }
  }
}
