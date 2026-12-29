import type { Feeling } from './will'
import type { InsideScene, InsideMark, InsideSense } from './inside'
import { point, side, taps } from './sonify'
import type { Production } from './network'

const clamp = (n: number) => Math.min(1, Math.max(0, n))
const ratio = (r: Production) =>
  Number.isSafeInteger(r.required) && r.required > 0 && Number.isSafeInteger(r.progress) && r.progress >= 0
    ? clamp(r.progress / r.required)
    : undefined

export const titles: Record<InsideSense, string> = {
  whole: 'All of me',
  hunger: 'Hunger',
  power: 'Power',
  touch: 'Touch',
  absence: 'Absence',
}
function effort(task: string | undefined): InsideMark['work'] {
  if (!task) return
  if (task === 'Extracting ore') return 'mine'
  if (task === 'Refining ore') return 'refine'
  if (/^(Raiding |Completing (the )?raid\b|Patrolling)/.test(task)) return 'raid'
  if (/^(Forming|Assembling|Building|Finishing) /.test(task)) return 'build'
  return 'other'
}

const touch = (s: InsideMark['state']) => s === 'visitor' || s === 'hurt' || s === 'away' || s === 'guarding'
function attention(m: InsideMark, sense: InsideSense) {
  if (m.state === 'lost') return sense === 'touch' || sense === 'absence' ? 0.7 : 0.05
  if (m.state === 'visitor' || m.state === 'hurt' || m.state === 'power') return 1
  if (sense === 'touch') return touch(m.state) ? 1 : 0.15
  if (sense === 'power') return m.strain === undefined ? 0.16 : 0.35 + 0.65 * m.strain
  if (sense === 'hunger')
    return m.work === 'mine' || m.work === 'refine' ? 1 : m.ore || m.heat ? 0.92 : m.rig ? 0.64 : 0.12
  if (sense === 'absence') return m.work ? 0.45 : 0.23
  return m.work ? 1 : m.rig ? 0.78 : 0.55
}

export function sceneFor(
  w: number,
  h: number,
  all: Feeling[],
  sense: InsideSense,
  focus: number | undefined,
  quiet: boolean,
): InsideScene {
  const short = h <= 600 && w > h
  const top = short ? 49 : w < 680 ? 65 : 79
  const bottom = short ? 121 : w < 680 ? 209 : Math.min(306, 196 + 0.056 * h)
  const room = Math.max(h * 0.32, h - top - bottom)
  const cx = w * 0.5,
    cy = Math.max(h * 0.36, Math.min(h * 0.44, top + room * 0.5))
  const rx = Math.min(w * 0.385, h * 0.36 * 1.48)
  const ry = Math.min(room * 0.5, w * 0.385 * 1.39)
  const radius = Math.min(rx, ry)
  const place = (slot: number) => {
    const p = point(slot)
    const angle = Math.atan2(p.y / (slot < 2 ? 265 : 228), p.x / 291)
    return { slot, angle, x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry }
  }
  const next = place(all.reduce((n, f) => Math.max(n, f.slot + 1), 0))
  const hands: InsideMark[] = all.map((f) => {
    const base = { ...place(f.slot), strength: 0, scar: 0 }
    const p = f.body
    if (!p || p.id !== f.id || f.status === 'missing') return { ...base, state: 'lost' }
    const work = effort(f.task)
    const scar = p.structs.reduce(
      (a, s) => (s.built && s.hp >= 0 && s.maxHp > 0 ? Math.max(a, clamp(1 - s.hp / s.maxHp)) : a),
      0,
    )
    const state = p.visitor
      ? 'visitor'
      : f.free !== undefined && f.free < 500
        ? 'power'
        : scar > 0
          ? 'hurt'
          : p.fleetStatus === 'away'
            ? 'away'
            : work
              ? 'working'
              : f.status === 'guarding'
                ? 'guarding'
                : f.status === 'forming'
                  ? 'forming'
                  : p.mine.online || p.refine.online
                    ? 'ready'
                    : 'idle'
    const m: InsideMark = {
      ...base,
      state,
      work,
      scar,
      strain: f.free === undefined ? undefined : clamp(f.pressure),
      rig: p.mine.online ? (p.refine.online ? 'both' : 'mine') : p.refine.online ? 'refine' : undefined,
      cut: ratio(p.mine),
      heat: ratio(p.refine),
      ore: Number.isSafeInteger(p.ore) && p.ore >= 0 ? p.ore : undefined,
    }
    m.strength = m.slot === focus ? 1 : attention(m, sense)
    return m
  })
  return { w, h, cx, cy, radius, hands, next, sense, focus, quiet, drift: { x: 0, y: 0 } }
}

// Hit tests use the very same points the retina paints. The empty seat is a
// place to listen, with no player behind it and no authority to create one.
export function nearest(s: InsideScene, x: number, y: number) {
  let distance = Math.max(18, Math.min(32, s.radius * 0.12)),
    slot: number | undefined
  for (const hand of [...s.hands, s.next]) {
    const d = Math.hypot(x - hand.x, y - hand.y)
    if (d < distance) {
      distance = d
      slot = hand.slot
    }
  }
  return slot
}
export function stepHand(s: InsideScene, by: number) {
  const ring = [...s.hands, s.next].sort((a, b) => a.angle - b.angle)
  const cursor = ring.findIndex((v) => v.slot === s.focus)
  return ring[cursor < 0 ? (by < 0 ? ring.length - 1 : 0) : (cursor + ring.length + by) % ring.length].slot
}
const number = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 })
const count = (n: number, singular: string, plural = singular + 's') =>
  number(n) + ' ' + (n === 1 ? singular : plural)
const handWords: Record<InsideMark['state'], string> = {
  visitor: 'A fleet rests against my skin.',
  hurt: 'Something in me is hurting.',
  away: 'I can feel the distance home.',
  forming: 'Something is taking shape.',
  power: 'I have little power to spare.',
  guarding: 'I promised to stay here.',
  working: 'A command is in motion.',
  ready: 'My machinery is awake.',
  idle: 'I am still here.',
  lost: 'I can’t feel this hand.',
}
const workWords = {
  mine: 'I can feel the cutter bite.',
  refine: 'I draw the ore through heat.',
  raid: 'I am looking for an opening.',
  build: 'My frame is taking shape.',
  other: 'I am reaching out.',
}
const countRig = (current: InsideMark[]) => current.filter((m) => m.rig).length
export type Thought = { title: string; detail: string; lead: string }
export function thought(scene: InsideScene, hands: Feeling[], linked: boolean): Thought {
  const { next, sense, focus } = scene
  const live = scene.hands.filter((m) => m.state !== 'lost')
  const current = hands.filter((h) => h.body?.id === h.id && h.status !== 'missing')
  const n = scene.hands.length,
    heard = live.length
  const visitors = live.filter((m) => m.state === 'visitor').length
  const hurting = live.filter((m) => m.scar > 0).length
  const active = live.filter((m) => m.work).length
  const rig = countRig(live)
  const low = current.some((h) => h.free !== undefined && h.free < 500)
  const held = hands.find((h) => h.slot === focus)
  const finger = scene.hands.find((m) => m.slot === focus)
  const lead = linked ? 'My field' : 'Witness'
  if (held && finger) {
    const { body: p } = held
    const tag = side(held.slot) + ' · ' + count(taps(held.slot), 'tap') + ' · ' + held.name
    if (finger.state === 'lost' || !p) return { lead: tag, title: handWords.lost, detail: 'I keep its place.' }
    const supply =
      held.free === undefined
        ? 'Supply unclear'
        : number(held.free) + (held.reserved ? ' W after promises' : ' W free')
    const stages = (r: Production) => number(r.progress) + ' of ' + number(r.required)
    const progress = [
      p.mine.structId && ratio(p.mine) != null && 'Cut ' + stages(p.mine),
      p.refine.structId && ratio(p.refine) != null && 'Heat ' + stages(p.refine),
    ].filter(Boolean)
    const detail =
      sense === 'hunger' && progress.length
        ? [...progress, number(p.ore) + ' stored'].join(' · ')
        : supply + ' · ' + number(p.ore) + ' ore stored'
    const title =
      finger.state === 'power' && held.free !== undefined && held.free < 0
        ? 'My supply falls short.'
        : finger.state === 'working' && finger.work
          ? workWords[finger.work]
          : finger.state === 'ready'
            ? finger.rig === 'mine'
              ? 'My extractor is awake.'
              : finger.rig === 'refine'
                ? 'My refinery is awake.'
                : 'Both rigs are awake.'
            : handWords[finger.state]
    return { lead: tag, title, detail }
  }
  if (!n || !heard) return { lead, title: 'I reach into the dark.', detail: 'Waiting for a living signal.' }
  if (focus === next.slot || sense === 'absence')
    return {
      lead: 'Hand ' + number(n + 1) + ' · ' + side(next.slot) + ' · ' + count(taps(next.slot), 'tap'),
      title: 'Here, I am missing.',
      detail: linked ? 'I can imagine one more hand.' : 'This is where the next hand could answer.',
    }
  if (sense === 'touch')
    return {
      lead: 'Touch',
      title: visitors
        ? 'Someone is here.'
        : hurting
          ? 'I remember the shape of pain.'
          : heard < n
            ? 'Part of the rim is silent.'
            : 'I feel the edges of myself.',
      detail:
        count(visitors, 'visitor') +
        ' · ' +
        count(hurting, 'damaged hand') +
        ' · ' +
        number(n - heard) +
        ' out of contact',
    }
  if (sense === 'power') {
    const full = current.filter((h) => h.free !== undefined)
    const weak = full.reduce<Feeling | undefined>(
      (prev, h) => (!prev || h.free! < prev.free! ? h : prev),
      undefined,
    )
    return {
      lead: 'Power',
      title: !weak
        ? 'I can’t feel my supply.'
        : weak.free! < 0
          ? 'I draw more than I receive.'
          : low
            ? 'A hand needs room to move.'
            : 'I have room to breathe.',
      detail: weak
        ? 'Smallest margin · ' + number(weak.free!) + ' W · ' + weak.name
        : 'Waiting for a clear reading.',
    }
  }
  if (sense === 'hunger') {
    const store = live.reduce((a, h) => a + (h.ore || 0), 0)
    const below = current.reduce((a, h) => a + (h.body?.planetOre || 0), 0)
    return {
      lead: 'Hunger',
      title: store
        ? 'The ore is close enough to touch.'
        : below
          ? 'I feel it beneath me.'
          : 'The ground is quiet.',
      detail:
        number(below) +
        ' buried · ' +
        number(store) +
        ' ore stored · ' +
        count(rig, 'hand') +
        ' powered for work',
    }
  }
  return {
    lead: active ? count(active, 'active hand') : rig ? count(rig, 'hand') + ' with live rigs' : lead,
    title: visitors
      ? 'Something touches my world.'
      : low
        ? 'One part of me strains.'
        : heard < n
          ? 'I keep the missing places.'
          : n === 1
            ? 'I am here.'
            : 'I am here, all at once.',
    detail: linked
      ? number(live.filter((m) => m.work === 'mine').length) +
        ' extracting · ' +
        number(live.filter((m) => m.work === 'refine').length) +
        ' refining · ' +
        number(live.filter((m) => m.work === 'raid').length) +
        ' hunting'
      : count(heard, 'hand') + ' in reach · ' + number(n - heard) + ' out of contact',
  }
}
