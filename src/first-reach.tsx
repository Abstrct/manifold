import { useRef, useState } from 'react'
import type { Being } from './being'
import { directive, useDesigns } from './formation'
import { firstImpulse } from './first-life'
import { growthReserve, type Nursery } from './invitation'
import { CHAIN } from './orders/protocol'
import { nextStep } from './foundry'
import { rootOffer } from './rooting'
import { num } from './model'
import { sound } from './hearing'
import { openingFor, type Opening } from './next-hand'
import { sense } from './first-gram-track'
import type { Reading } from './first-gram-model'

export type Reach = {
  title: string
  detail: string
  button: string
  act: () => void
  id: string
  disabled?: boolean
  live?: boolean
}

// The current window can date a new opening. A balance on its own cannot
// tell us which cut made it into storage, or whether a gram was earned.
function progress(r: Reading) {
  const next =
    new Date((r.day + 1) * r.seconds * 1000).toLocaleString([], {
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
    }) + ' local.'
  if (r.ore) {
    const held = num(r.ore) + ' stored'
    const heat = 'heat ' + r.refine.step + ' of 6'
    const detail =
      r.refine.last === r.day
        ? held + ' · ' + (r.refine.step ? heat : 'heat credited') + ' · next opening ' + next
        : !r.refine.unit
          ? held + ' · I need a refinery.'
          : !r.refine.ready
            ? held + ' · My refinery is still.'
            : held + ' · ' + heat + '.'
    return { title: 'Ore is here.', detail }
  }
  if (!r.buried) return { title: 'This world is empty.', detail: 'No ore in store or below me.' }
  if (r.kept && r.buried === 1)
    return { title: 'I’m keeping the last ore.', detail: 'My promise holds this seam.' }
  const step = r.mine.step
  const count = 'Cut ' + step + ' of 3'
  const detail =
    r.mine.last === r.day
      ? (step ? count : 'Cut credited') + ' · next opening ' + next
      : step
        ? count + ' · ' + num(r.buried) + ' buried.'
        : num(r.buried) + ' buried · none in store.'
  return { title: step === 2 ? 'One cut to storage.' : 'I can feel the seam.', detail }
}

export function useFirstReach(b: Being, nursery: Nursery, offer: (o: Opening) => void) {
  const { hands, linked, m, choice } = b
  const c = m.conductor
  const local =
    linked &&
    m.own &&
    !m.preview &&
    !choice.observeOnly &&
    m.state.chainId === CHAIN &&
    m.identities.length === hands.length &&
    hands.length > 0 &&
    (hands.length <= 2 || hands.some((h) => h.body && !h.body.planetId))
  const { types, retry } = useDesigns(local)
  const [begun, begin] = useState(false)
  const issuing = useRef(false)
  const [sent, remember] = useState('')
  if (
    !local ||
    hands.some(
      (h) =>
        !h.body ||
        !h.body.powerVerified ||
        h.body.visitor ||
        h.body.load > h.body.capacity ||
        m.state.bodyStatus[h.id] !== 'live',
    )
  )
    return
  const only = hands.length === 1
  const id = m.identities[0].playerId
  const me = hands.find((h) => h.id === id)
  if (!me?.body) return
  const p = me.body
  const result = (
    title: string,
    detail: string,
    button: string,
    act: () => void,
    disabled = false,
    live = false,
  ): Reach => ({ id, title, detail, button, act, disabled, live })
  const step = only && !c.active && firstImpulse(m, types, retry)
  const instinct = () => m.open('autonomy')
  const feel = () => m.open('metabolism')
  if (!only) {
    const waiting = hands.filter((h) => h.id !== id && !h.body?.planetId)
    if (waiting.length !== 1) return
    const other = waiting[0]
    const together = hands.length === 2 ? 'I have two hands.' : other.name + ' is here.'
    const baby = other?.body
    if (!other || !baby || !!baby.planetId || baby.fleetId || baby.structs.length || !p.planetId) return
    const reserve = growthReserve(b)
    const departure = directive(m, baby.id, { kind: 'explore' }, types, undefined, {
      minimum: reserve,
      preserve: true,
      firstRig: true,
    })
    const order = nextStep(baby, '', '', reserve)
    if (m.tasks[baby.id] || sent === baby.id)
      return result(
        'I am reaching further.',
        hands.length === 2 ? 'A second sky is coming into focus.' : 'Another sky is coming into focus.',
        'Listen again',
        () => m.refresh(baby.id),
      )
    if (departure.disabled || !('order' in order) || order.order.kind !== 'explore')
      return result(together, departure.detail || 'I need a clear reading.', 'Listen again', () => {
        m.refresh(baby.id)
        if (types === null) retry()
      })
    return result(
      together,
      hands.length === 2
        ? 'One has ground. ' + other.name + ' is still in the dark.'
        : 'I can send this hand to find ground.',
      'Find the next world',
      () => {
        if (issuing.current || document.hidden) return
        issuing.current = true
        remember(baby.id)
        departure.issue('Find my first world', (status) => {
          issuing.current = false
          if (status === 'busy' || status === 'rejected') remember('')
        })
      },
      false,
      true,
    )
  }
  if (!p.planetId) {
    if (m.tasks[id])
      return result('I reach for ground.', 'I will know my world when it answers.', 'Reaching…', () => {}, true)
    if (step && step.title === 'Find my world')
      return result(
        'There is nothing beneath me.',
        'I have ' + num(p.capacity - p.load, 0) + ' W. I can send my ship to find ground.',
        step.title,
        step.act,
        false,
        true,
      )
    if (step && step.waiting) return result('I reach for ground.', step.thought, step.title, step.act)
    return result('I reach for ground.', 'I am listening for my ship.', 'Listen again', () => m.refresh(id))
  }
  const root = rootOffer(b)
  if (root) {
    const { reserve, minutes } = root.plan
    return result(
      'I feel ' + num(p.planetOre) + ' ore beneath me.',
      root.detail + ' One worker · ' + minutes + ' min · keep ' + num(reserve) + ' W free · fleet home.',
      begun ? 'Taking root…' : 'Take root',
      async () => {
        if (issuing.current || document.hidden || rootOffer(b)?.key !== root.key) return
        issuing.current = true
        begin(true)
        try {
          if (await c.startInstinct(root.plan)) sound.play('ready', me.slot)
          else m.notify('The opening closed. I need every hand at rest.')
        } finally {
          issuing.current = false
          begin(false)
        }
      },
      begun,
      true,
    )
  }
  const mine = p.mine
  const opportunity = openingFor(b, id)
  const opening = !nursery.rule && !nursery.answer && opportunity
  function imagine(o: Opening) {
    return () => {
      nursery.pick(o.guild)
      offer(o)
    }
  }
  if (
    p.ore ||
    !p.planetOre ||
    p.refine.structId ||
    p.refine.progress ||
    p.refine.solvedToday ||
    p.structs.some((u) => u.type === 15 && u.locationId === p.planetId) ||
    mine.progress > 1 ||
    (mine.solvedToday && !mine.progress)
  ) {
    const reading = m.state.bodies[id] === p && sense(m, id)
    if (!reading)
      return result(
        'I feel for my next turn.',
        'I need a fresh reading of my rigs and stores.',
        'Listen again',
        () => m.refresh(id),
      )
    const { title, detail } = progress(reading)
    const canCut = reading.mine.ready && reading.buried > 0 && !(reading.kept && reading.buried === 1)
    if (opening && (opening.when === 'power' || canCut))
      return result(title, detail + ' In Hunger I can trace a gram.', 'Imagine a second hand', imagine(opening))
    const waiting = nursery.rule ? ' Waiting for ' + nursery.rule.name + '.' : ''
    return result(title, detail + waiting, 'Find a gram', feel)
  }
  const row = c.rows.find((r) => r.id === id)
  const building = p.structs.some((u) => u.type === 14 && !u.built && u.locationId === p.planetId)
  const paid = mine.solvedToday === true && mine.progress > 0
  const booked = mine.online && mine.solvedToday === false && !!mine.structId
  const cutting = opportunity?.when === 'mine'
  const title = paid
    ? 'My first cut is here.'
    : cutting
      ? 'I can feel my teeth.'
      : booked
        ? 'My cutter has power.'
        : building
          ? 'My hand is taking shape.'
          : 'I feel for the ground.'
  const part = paid
    ? 'Cut ' + mine.progress + ' of ' + mine.required + ' · ' + num(p.ore) + ' stored.'
    : booked
      ? 'My extractor holds 500 W.'
      : row?.forming?.[0] || m.tasks[id]?.name || row?.reason || 'I am listening for my next step.'
  if (nursery.rule)
    return result(
      title,
      part + ' One place is waiting for ' + nursery.rule.name + '.',
      'Feel the next turn',
      feel,
    )
  if (opening && (paid || cutting)) {
    return result(
      title,
      part + (paid ? ' I can reach for another world.' : ' When this cut comes, another hand could answer.'),
      'Imagine a second hand',
      imagine(opening),
    )
  }
  if (c.active || m.assembly.frames.length || m.tasks[id] || m.duties.plans[id]?.enabled)
    return result(title, part, c.active ? 'Feel instinct' : 'Feel the next turn', c.active ? instinct : feel)
  if (step && !step.waiting)
    return result(booked ? title : 'I have found ground.', step.thought, step.title, step.act, false, true)
  if (step && step.waiting && step.title !== 'Grow a second hand')
    return result('I have found ground.', step.thought, step.title, step.act)
  if (booked && !cutting) return result(title, part + ' I can look for my next cut.', 'Find a gram', feel)
}
