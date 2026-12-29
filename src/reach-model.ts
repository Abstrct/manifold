import type { Mind } from './model'
import type { Player } from './network'
import { forecast, rig, wakeBlocked, type Rig } from './energy-path'
import { locations, jobTone } from './perception'
import { names } from './season'
import { extractionHold } from './last-ore'
import type { Hand, HandState, Projection, Scene, Verb } from './reach-types'

type Bearing = ReturnType<typeof locations>[number]
type Response = Pick<Hand, 'state' | 'detail' | 'steps'>
const answer = (state: HandState, detail: string, steps: number | null = null): Response => ({
  state,
  detail,
  steps,
})
const mw = (watts: number) => Math.round(watts * 1000)
const watts = (value: number) => (mw(value) / 1000).toLocaleString('en-US') + ' W'
const home = (p: Player) => p.fleetStatus === 'onStation' && p.fleetLocation === p.planetId
const commandShip = (p: Player) => p.structs.find((u) => u.type === 1 && u.locationId === p.fleetId)
const linked = (m: Mind, p: Player) => m.own && !m.preview && m.identities.some((i) => i.playerId === p.id)

function current(m: Mind, b: Bearing, now: number) {
  const p = b.player
  const age = now - Date.parse(m.state.time)
  return b.live &&
    p &&
    p.observedAt &&
    now >= p.observedAt &&
    now - p.observedAt < 105000 &&
    age >= -5000 &&
    age <= 20000 &&
    p.height >= m.state.height &&
    p.height <= m.state.height + 1
    ? p
    : undefined
}

// See the same occupied turns as the conductor, including jobs started
// independently. A booking by itself never proves someone is computing.
function turns(m: Mind) {
  const busy = new Set<string>()
  for (const duty of Object.values(m.duties.plans)) if (duty.enabled) busy.add(duty.id)
  for (const [id, task] of Object.entries(m.tasks))
    if (['mine', 'refine'].includes(jobTone(task.name))) busy.add(id)
  for (const row of m.conductor.rows) if (row.phase === 'mine' || row.phase === 'refine') busy.add(row.id)
  return busy
}

function sample(m: Mind, now: number) {
  const rows = new Map(m.conductor.rows.map((row) => [row.id, row]))
  const { reserve } = m.conductor.options
  return locations(m).map((b) => {
    const p = current(m, b, now)
    const row = rows.get(b.id)
    const duty = m.duties.plans[b.id]
    // The conductor buffer already includes local pledges. Count them once.
    const buffer = (row?.buffer ?? reserve) + (duty?.enabled ? Math.max(0, duty.reserve - reserve) : 0)
    const clear =
      p?.powerVerified && [p.capacity, p.load, p.charge, buffer].every((v) => Number.isFinite(v) && v >= 0)
    const margin = clear ? (mw(p.capacity) - mw(p.load) - mw(buffer)) / 1000 : undefined
    const anonymous = /^\d+-\d+$/.test(b.name) || (b.player && b.player.id !== b.id)
    return { b: anonymous ? { ...b, name: 'Hand ' + (b.slot + 1) } : b, p, row, margin }
  })
}
type Reading = ReturnType<typeof sample>[number]

// Price one extra connection on this particular branch. Profiles arrive at
// different instants. Do not mix two divisions of a changing supply. The
// resident set is limited to this mind, never the entire population.
function split(readings: Reading[], p: Player) {
  const count = p.supplyCount,
    share = p.supplyShare
  if (
    !p.substationId ||
    !count ||
    !Number.isSafeInteger(count) ||
    count < 1 ||
    share == null ||
    !Number.isSafeInteger(mw(share)) ||
    share < 0
  )
    return
  const siblings = readings.filter((r) => r.b.player?.substationId === p.substationId)
  if (
    siblings.length > count ||
    siblings.some(
      (r) =>
        !r.p ||
        r.margin == null ||
        r.p.supplyCount !== count ||
        r.p.supplyShare !== share ||
        mw(r.p.capacity) < mw(share),
    )
  )
    return
  // A capped share and undistributed remainders can only increase the
  // lower bound. If the station is fully visible, use its cap and losses.
  let projected: number | undefined
  for (const r of siblings) {
    const station = r.p?.supplyLimits
    if (!station) continue
    const node = { ...station, count }
    if (forecast(node, 0) !== share) return
    const candidate = forecast(node, 1)
    if (projected != null && projected !== candidate) return
    projected = candidate
  }
  const next = projected ?? Number((BigInt(mw(share)) * BigInt(count)) / (BigInt(count) + 1n)) / 1000
  const loss = (mw(share) - mw(next)) / 1000
  const affected = siblings.filter((r) => mw(r.margin!) < mw(loss)).map((r) => r.b.id)
  return { next, loss, affected, exact: projected != null, share, count }
}

function protect(m: Mind, p: Player): Response {
  const ship = commandShip(p)
  if (!ship || ship.hp <= 0) return answer('blocked', 'I need a Command Ship.')
  if (!ship.built) return answer('blocked', 'Finish my Command Ship.', 1)
  if (!ship.online) return answer('blocked', 'Wake my Command Ship.', 1)
  if (!home(p))
    return p.fleetStatus === 'away'
      ? answer('waiting', 'My fleet is away. Recall it to cover home.', 1)
      : answer('blocked', 'My fleet has yet to reach home.')
  if (linked(m, p) && m.campaign.fleets[p.id]?.enabled)
    return answer('working', 'My fleet is home on patrol duty.', 0)
  if (p.mine.online || p.refine.online) return answer('ready', 'My fleet is home with a powered rig.', 0)
  return answer('ready', 'My Command Ship is home.', 0)
}

function produce(m: Mind, r: Reading, p: Player, key: Rig, now: number, full: boolean): Response {
  const unit = rig(p, key),
    slot = p[key]
  const name = key === 'mine' ? 'extractor' : 'refinery'
  const vow = key === 'mine' && linked(m, p) && extractionHold(p)
  if (vow) return answer('blocked', vow)
  if (!p.deadline || !p.windowSeconds || p.deadline * 1000 <= now || slot.required <= 0)
    return answer('blocked', 'I need a new reading for this window.')
  const progress = slot.progress + '/' + slot.required
  if (slot.solvedToday)
    return answer(
      'credited',
      slot.progress ? 'Step credited · ' + progress + '.' : 'Step credited. Check my stores for a payout.',
      0,
    )
  if (!unit || unit.hp <= 0) return answer('blocked', 'Build my ' + name + '.')
  if (!unit.built) return answer('blocked', 'Finish my ' + name + ' first.')
  if (slot.online !== unit.online || (slot.online && slot.structId !== unit.id))
    return answer('blocked', 'I cannot match this booking to my ' + name + '.')
  if ((key === 'mine' ? p.planetOre : p.ore) <= 0)
    return answer(
      'blocked',
      key === 'mine' ? 'The vein is empty. Find a new world.' : 'I need stored ore. Extract or seize one.',
    )
  const own = linked(m, p)
  const task = own && m.tasks[p.id]
  if (task && jobTone(task.name) === key && slot.online)
    return answer('working', (key === 'mine' ? 'Cutting ore' : 'Refining ore') + ' · ' + progress + '.', 0)
  if (p.deadline * 1000 - now <= 30000) return answer('blocked', 'Too little time remains in this window.')
  if (!home(p)) return answer('blocked', 'Bring my fleet home to resume the watch.')
  if (!slot.online && r.margin! < 500)
    return answer('power', 'I need ' + watts(500 - r.margin!) + ' more to wake my ' + name + '.')
  if (!slot.online && p.charge < 2)
    return answer('charge', 'I have ' + p.charge + ' of 2 cycles to wake my ' + name + '.')
  if (slot.online ? slot.submissionBlocker : wakeBlocked(slot, unit.id))
    return answer('blocked', 'My ' + name + ' cannot take a step yet.')
  if (!own)
    return slot.online
      ? answer('waiting', 'Powered · ' + progress + '. I cannot sense its turn.')
      : answer('blocked', 'I can see this idle ' + name + ' but cannot direct it.')
  if (task || m.campaign.fleets[p.id]?.enabled) return answer('blocked', 'Another duty holds this hand.')
  const duty = m.duties.plans[p.id]
  if (duty?.enabled && !duty.slots.some((s) => s.key === key && s.id === unit.id))
    return answer('blocked', 'Another rig has this turn.')
  if (duty?.enabled || r.row?.phase === key)
    return answer('waiting', 'A turn is assigned. Waiting for the next movement.')
  if (!r.row?.fresh) return answer('blocked', 'I need a fresh reading of this duty.')
  if (r.row.phase !== 'ready' || r.row.owned)
    return answer('blocked', r.row.reason || 'Another duty holds this hand.')
  if (r.row.eligible !== key)
    return answer('blocked', r.row.eligible ? 'Another rig has priority.' : 'I need a clear duty for this hand.')
  const steps = slot.online ? 1 : 2
  if (full)
    return answer('waiting', (slot.online ? 'Powered.' : 'Ready to wake.') + ' I need a free turn.', steps)
  if (slot.online) return answer('waiting', 'Powered · ' + progress + '. Give me a turn.', steps)
  return answer('ready', 'Wake my ' + name + ' for 500 W, then take a step.', steps)
}

function respond(
  m: Mind,
  r: Reading,
  verb: Verb,
  now: number,
  full: boolean,
  branch?: ReturnType<typeof split>,
): Hand {
  const {
    b: { id, name, slot },
    p,
    margin,
  } = r
  const hand = { id, name, slot, branch: p?.substationId, watts: margin }
  const finish = (response: Response): Hand => ({ ...hand, ...response })
  if (!p) return finish(answer('lost', 'I have no fresh signal from this hand.'))
  if (p.visitor)
    return finish(
      answer(
        'visitor',
        home(p) ? 'A fleet is visiting. My fleet is home.' : 'A fleet is visiting while mine is away.',
      ),
    )
  if (margin == null) return finish(answer('lost', 'I cannot verify my power and charge.'))
  if (margin < 0) return finish(answer('power', 'I need ' + watts(-margin) + ' more to hold my reserve.'))
  if (verb === 'Replicate') {
    if (!branch) return finish(answer('blocked', 'I cannot tell how this supply would divide.'))
    const projected = (mw(margin) - mw(branch.loss)) / 1000
    hand.watts = projected
    const target = 1075 + m.conductor.options.reserve
    const estimate = (branch.exact ? '' : 'At least ') + watts(branch.next) + ' per link.'
    if (!branch.exact && (branch.next < target || branch.affected.length))
      return finish(answer('blocked', estimate + ' I cannot tell whether every rig still fits.'))
    if (projected < 0) return finish(answer('power', estimate + ' My reserve is at risk.'))
    if (branch.next < target)
      return finish(answer('power', estimate + ' A new ship and both rigs need ' + watts(target) + '.'))
    if (branch.affected.length)
      return finish(answer('waiting', estimate + ' Another hand could lose its reserve.'))
    return finish(answer('ready', estimate + ' A ship and two rigs fit.', 1))
  }
  if (!p.planetId) return finish(answer('blocked', 'I need a world.'))
  if (verb === 'Protect') return finish(protect(m, p))
  return finish(produce(m, r, p, verb === 'Extract' ? 'mine' : 'refine', now, full))
}

export function liveHands(m: Mind, verb: Verb, now: number): Hand[] {
  const all = sample(m, now)
  const full = turns(m).size >= m.conductor.options.workers
  // A branch has one projected share, regardless of how many hands feel it.
  const branches = new Map<string, ReturnType<typeof split>>()
  return all.map((r) => {
    const id = r.p?.substationId
    if (verb === 'Replicate' && id && r.p && !branches.has(id)) branches.set(id, split(all, r.p))
    return respond(m, r, verb, now, full, id ? branches.get(id) : undefined)
  })
}

function projection(
  outcome: Projection['outcome'],
  title: string,
  detail: string,
  alternative: string,
  affected: string[] = [],
): Projection {
  return { outcome, title, detail, alternative, affected }
}

export function project(m: Mind, verb: Verb, slot: number, now: number): Projection {
  const all = sample(m, now)
  const selected = all.find((r) => r.b.slot === slot)
  if (!selected?.p || selected.margin == null)
    return projection(
      'unknown',
      'I cannot feel this branch',
      'The reading is missing or too old.',
      'Try a hand in contact. I will keep this place open.',
    )
  const { p, b } = selected
  const busy = turns(m)
  const full = busy.size >= m.conductor.options.workers
  const branch = split(all, p)
  const hand = respond(m, selected, verb, now, full, branch)
  const production = verb === 'Extract' || verb === 'Refine'
  const queued = production && full && !busy.has(b.id) && hand.state === 'waiting' && hand.steps != null
  const estimate = branch
    ? `${b.name} · ${branch.count} → ${branch.count + 1} links. ${watts(branch.share)} → ${branch.exact ? '' : 'at least '}${watts(branch.next)} each if supply holds. `
    : 'The new share is uncertain. '
  // Growing cannot free a local turn. We know that even before the
  // branch report arrives, and even if a further link would be costly.
  if (queued)
    return projection(
      'turn',
      'I need a turn here',
      estimate + 'My occupied turns stay occupied.',
      'Give ' + b.name + ' the next turn. A new body cannot do this work for me.',
      [b.id],
    )
  if (!branch)
    return projection(
      'unknown',
      'The split is uncertain',
      'I need matching shares and a count of connections.',
      'Trace the supply or explore another branch before I grow.',
    )
  const { next, exact, affected } = branch
  const target = m.conductor.options.reserve + (verb === 'Protect' ? 75 : verb === 'Replicate' ? 1075 : 575)
  if (affected.length || next < target) {
    const detail = affected.length
      ? affected.length +
        (affected.length === 1 ? ' hand could fall' : ' hands could fall') +
        ' short of reserve.'
      : 'My new duty would need ' + watts(target) + ' with reserve.'
    return projection(
      exact ? 'supply' : 'unknown',
      exact ? 'I would thin the branch' : 'I can only see the lower bound',
      estimate + detail,
      'Let a rig rest or grow supply first. A free turn adds no power.',
      affected,
    )
  }
  const room = estimate + 'My known reserves hold. '
  if (verb === 'Replicate')
    return {
      ...projection(
        'body',
        'Room for a future body',
        room + 'A ship and both rigs fit after assembly.',
        'I can rotate my existing rigs instead. A new body could join another branch.',
      ),
      drop: branch.exact ? branch.loss : undefined,
    }
  if (verb === 'Protect') {
    if (!m.conductor.options.patrols)
      return projection(
        'unknown',
        'My patrols are paused',
        room + 'Another fleet would wait too.',
        'Allow a patrol in the watch before adding a ship.',
      )
    const free = all.find(
      (r) => r.row?.raid && r.row.fresh && r.p && !r.p.visitor && home(r.p) && r.margin != null && r.margin >= 0,
    )
    if (free)
      return projection(
        'unknown',
        'I have a fleet in reach',
        room + 'A new patrol could fit after assembly.',
        'Consider ' + free.b.name + ' first. Its fleet can already patrol.',
      )
    if (m.preview || !m.identities.length || all.some((r) => !r.p || r.margin == null || !r.row?.fresh))
      return projection(
        'unknown',
        'A future patrol could fit',
        room + 'I cannot see every fleet duty.',
        'Check which fleet can leave home first.',
      )
    return projection(
      'body',
      'One more possible patrol',
      room + 'No fleet shows as free for patrol.',
      'Change a home duty or equip a new ship. It needs time and its own patrol place.',
    )
  }
  if (hand.state === 'power')
    return projection(
      'supply',
      'I need power here',
      estimate + hand.detail,
      'Release a load here or restore supply. A new body cannot power this rig.',
      [b.id],
    )
  if (verb === 'Refine')
    return projection(
      'unknown',
      'My ore stays here',
      room + 'A new refinery needs its own ore.',
      b.name + ' · ' + hand.detail,
    )
  if (p.planetOre === 0 && !p.visitor && !full)
    return projection(
      'body',
      'A new vein could help',
      room + 'This world is empty.',
      'I can also move this hand to another world. Either path needs a new extractor.',
    )
  return projection(
    'unknown',
    'Another extractor could fit',
    room + 'A new mine also needs ore and a turn.',
    b.name + ' · ' + hand.detail,
  )
}

// The watch notes are snapshots, not a clocked capture. Interpolate only
// these landmarks, never use a player ID or make the rehearsal commandable.
const memory = (slot: number) => 'memory-' + slot
type Practice = Exclude<Scene, 'live'>
const obstacle = {
  visitor: {
    slot: 5,
    response: answer('visitor', 'An unfamiliar fleet rests over my world.'),
    advice: 'Keep my fleet home.',
  },
  lost: {
    slot: 7,
    response: answer('lost', 'I cannot hear this hand. Its place stays open.'),
    advice: 'Restore contact.',
  },
  power: {
    slot: 9,
    response: answer('power', 'I need another 120 W to hold my reserve.'),
    advice: 'Release a load.',
  },
  charge: {
    slot: 11,
    response: answer('charge', 'One cycle of charge. I need two to wake the rig.'),
    advice: 'Let one cycle pass.',
  },
}

function trial(scene: Practice, t: number): Projection {
  if (scene === 'body')
    return projection(
      'body',
      'One free fleet',
      'All 32 must stay home. After assembly a new ship on independent power could cover the route.',
      'More production turns leave every fleet at home. A new patrol needs its own place beyond the 32.',
    )
  if (scene === 'supply')
    return projection(
      'supply',
      'Sixteen hands lose their grip',
      '17,600 W shared 17 ways leaves about 1,035 W each. Each ship and two rigs need 1,075 W plus 25 W in reserve.',
      'Raise shared supply to 18,700 W first. All 17 would have 1,100 W each.',
      names.flatMap((_, i) => (i % 2 ? [] : [memory(i)])),
    )
  if (scene === 'turn' || (scene === 'handoff' && t < 3))
    return projection(
      'turn',
      'Mira still waits',
      'Two miners hold both turns. A new body cannot refine the ore I won here.',
      'Make room for a third turn. Mira can begin without interrupting either miner.',
      [memory(2)],
    )
  if (scene === 'handoff')
    return projection(
      'turn',
      t < 6 ? 'Four turns in motion' : t < 7 ? 'A turn opens' : 'Leto has the turn',
      'Mira refines beside the miners. A new hand adds no turns.',
      t < 6 ? 'Pass the next free turn to Leto.' : 'Ember earned one step. No ore arrived.',
      [memory(4)],
    )
  if (scene === 'payout')
    return projection(
      'unknown',
      t < 6 ? 'One step from ore' : 'One ore in store',
      'This imagined third step pays out at Ember. A new body cannot take it.',
      'Use a free turn to refine the ore here.',
      [memory(3)],
    )
  if (scene === 'late')
    return projection(
      'unknown',
      t < 6 ? 'I expect Sable' : t < 10 ? 'An empty beat' : 'Sable is home',
      'A new ship cannot shorten the flight home.',
      'Wait for the return before changing this patrol.',
      [memory(6)],
    )
  const hazard = obstacle[scene]
  return projection(
    t < 9 && scene === 'power' ? 'supply' : 'unknown',
    t < 9 ? 'One interrupted hand' : 'Contact restored',
    t < 9 ? names[hazard.slot] + ' · ' + hazard.response.detail : 'The hand is clear again.',
    t < 9 ? hazard.advice : 'I can resume here without another body.',
    t < 9 ? [memory(hazard.slot)] : [],
  )
}

export function rehearse(
  scene: Practice,
  verb: Verb,
  seconds: number,
): { hands: Hand[]; projection: Projection } {
  const t = Number.isFinite(seconds) ? Math.max(0, seconds) % 15 : 0
  const handoff = scene === 'handoff'
  const paid = scene === 'payout' && t >= 6
  const credit = handoff && t >= 6
  const two = scene === 'turn' || (handoff && t < 3)
  const hazard = scene in obstacle ? obstacle[scene as keyof typeof obstacle] : undefined
  const hands = names.map((name, slot): Hand => {
    const branch = slot % 2 ? 'Boreal' : 'Aster'
    const mira = slot === 2,
      ember = slot === 3
    const credited = ember && (paid || credit)
    const returning = slot === 6 && scene === 'late'
    const danger = hazard?.slot === slot && t < 9
    const patrol = slot >= 28 || returning
    const charging = slot === 11 && scene === 'charge'
    const mining = !mira && !patrol && !credited && !charging
    const load = slot < 2 ? 1075 : mira ? (two ? 150 : 650) : mining ? 575 : 75
    const shared = scene === 'supply' && slot % 2 === 0
    const margin = shared ? 0 : (slot % 2 ? 8463.582 : 7336.606) - load - 25
    const finish = (response: Response): Hand => ({
      id: memory(slot),
      slot,
      name,
      branch,
      ...response,
      watts: danger && scene === 'lost' ? undefined : danger && scene === 'power' ? -120 : mw(margin) / 1000,
    })
    if (danger) return finish(hazard.response)
    if (returning && t < 10)
      return finish(
        answer(
          'waiting',
          t < 6 ? 'My fleet is due home at six seconds.' : 'My fleet is overdue. I am listening.',
          1,
        ),
      )
    if (verb === 'Protect') {
      if (scene === 'body') return finish(answer('blocked', 'Stay home. I cannot take the new patrol.'))
      if (patrol && !returning) return finish(answer('working', 'Searching from home on patrol.', 0))
      return finish(answer('ready', returning ? 'My fleet has returned.' : 'My ship is home.', 0))
    }
    if (verb === 'Replicate')
      return finish(
        shared
          ? answer('waiting', 'My rigs and ship leave exactly the promised 25 W.')
          : answer('blocked', 'I can feel this share. The next split is unknown.'),
      )
    if (shared) return finish(answer('waiting', 'Both rigs are powered. My reserve is exactly 25 W.', 1))
    if (verb === 'Refine') {
      if (mira)
        return finish(
          two
            ? answer('waiting', 'One seized ore. My refinery is ready. Both turns are taken.', 2)
            : answer('working', 'Refining one seized ore · 0/6.', 0),
        )
      if (ember && paid) return finish(answer('ready', 'One new ore. Wake my refinery.', 2))
      if (slot < 2) return finish(answer('blocked', 'My refinery is still forming.'))
      return finish(answer('blocked', 'I need stored ore.'))
    }
    if (credited)
      return finish(
        answer(
          'credited',
          paid ? 'Third step complete. One new ore in store.' : 'Step credited · 1/3. No ore yet.',
          0,
        ),
      )
    if (slot < 2 || (!two && (ember || (slot === 4 && handoff && t >= 7))))
      return finish(
        answer(
          'working',
          'Cutting ore · ' + (slot === 0 ? '1/3 carried.' : ember && scene === 'payout' ? '2/3.' : '0/3.'),
          0,
        ),
      )
    if (mira)
      return finish(answer('blocked', two ? 'I am holding ore for refining.' : 'My refinery has the turn.'))
    if (charging) return finish(answer('ready', 'I have two cycles. Wake my extractor.', 2))
    if (patrol) return finish(answer('blocked', 'Release my patrol to give me a turn.'))
    return finish(answer('waiting', 'My extractor is powered. I need a turn.', 1))
  })
  return { hands, projection: trial(scene, t) }
}
