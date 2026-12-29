import { useSyncExternalStore } from 'react'

export const roles = ['Stabilize power', 'Watch the flank', 'Keep a route open', 'One relief window'] as const
export type Pledge = {
  id: string
  playerId: string
  guildId: string
  target: string
  role: (typeof roles)[number]
  watts: number
  createdAt: number
  expiresAt: number
  endedAt?: number
  rehearsal: boolean
}
const key = 'echo.collective.pledges'
const player = /^1-[1-9]\d{0,18}$/
const guild = /^0-[1-9]\d{0,18}$/
const integer = (n: number) => Number.isSafeInteger(n) && n >= 0
export function active(p: Pledge, now = Date.now()) {
  return !p.endedAt && p.createdAt <= now && p.expiresAt > now
}
export function reserveFor(pledges: readonly Pledge[], playerId: string, now = Date.now()) {
  return pledges.reduce(
    (w, p) => w + (!p.rehearsal && p.playerId === playerId && active(p, now) ? p.watts : 0),
    0,
  )
}
export function dutyFor(pledges: readonly Pledge[], playerId: string, now = Date.now()) {
  return pledges.find((p) => !p.rehearsal && p.playerId === playerId && !p.watts && active(p, now))
}
function valid(p: Pledge) {
  return (
    p &&
    typeof p.id === 'string' &&
    player.test(p.playerId) &&
    guild.test(p.guildId) &&
    typeof p.rehearsal === 'boolean' &&
    roles.includes(p.role) &&
    integer(p.watts) &&
    p.watts > 0 === (p.role === roles[0]) &&
    integer(p.createdAt) &&
    integer(p.expiresAt) &&
    p.expiresAt > p.createdAt &&
    p.expiresAt - p.createdAt <= 3600000 &&
    (p.endedAt === undefined || integer(p.endedAt)) &&
    typeof p.target === 'string' &&
    p.target.length > 0 &&
    p.target.length <= 100
  )
}
export function permit(pledges: Pledge[], proposal: Pledge, spare: number, now = Date.now()) {
  if (!valid(proposal) || !active(proposal, now) || !Number.isFinite(spare)) return 'The reading has changed.'
  const current = pledges.filter(
    (p) => p.playerId === proposal.playerId && p.rehearsal === proposal.rehearsal && active(p, now),
  )
  if (!proposal.watts && current.some((p) => !p.watts)) return 'My fleet already has a duty in this window.'
  if (proposal.watts && current.reduce((w, p) => w + p.watts, proposal.watts) > spare)
    return 'I cannot keep that much power in reserve.'
  if (current.some((p) => p.target === proposal.target && p.role === proposal.role))
    return 'I already promised this.'
  return ''
}

function load(): Pledge[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(raw) ? raw.filter(valid) : []
  } catch {
    return []
  }
}

// An irreversible departure cannot treat inaccessible or partial records
// as an empty list of obligations.
export function verifiedPledges(): Pledge[] | undefined {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (Array.isArray(raw) && raw.every(valid)) return raw
  } catch {
    /* The home must wait. */
  }
}
let entries = load()
const subscribers = new Set<() => void>()
let timer: number | undefined
function schedule() {
  window.clearTimeout(timer)
  const now = Date.now()
  const next = Math.min(...entries.filter((p) => active(p, now)).map((p) => p.expiresAt))
  if (Number.isFinite(next) && subscribers.size) timer = window.setTimeout(sync, next - now + 5)
}
function sync() {
  entries = load()
  schedule()
  for (const f of subscribers) f()
}
function onStorage(e: StorageEvent) {
  if (e.key === key || e.key === null) sync()
}
function subscribe(fn: () => void) {
  subscribers.add(fn)
  if (subscribers.size === 1) {
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', sync)
    sync()
  }
  return () => {
    subscribers.delete(fn)
    if (!subscribers.size) {
      window.clearTimeout(timer)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', sync)
    }
  }
}
export function usePledges() {
  return useSyncExternalStore(subscribe, () => entries)
}
function store(next: Pledge[]) {
  const now = Date.now()
  let past = 0
  try {
    localStorage.setItem(key, JSON.stringify(next.filter((p) => active(p, now) || ++past <= 80)))
    sync()
    return true
  } catch {
    return false
  }
}
export function releasePledge(id: string) {
  const now = Date.now()
  return store(load().map((p) => (p.id === id && active(p, now) ? { ...p, endedAt: now } : p)))
}
export function pledge(p: Pledge, spare: number) {
  const previous = load()
  return permit(previous, p, spare) || (store([p, ...previous]) ? '' : 'This device could not keep the pledge.')
}

// Deliberately narrow, untrusted reports. No free text, instructions, addresses,
// or links can enter a report or turn into a request. Clock is local wall time.
export const causes = ['Supply loss', 'Incoming raid'] as const
export type Report = { guildId: string; from: string; cause: (typeof causes)[number]; site: string; at: number }
export const life = 15 * 60 * 1000
export function encodeReport(r: Report) {
  return ['ECHO1', r.guildId, r.from, r.cause, r.site, r.at].join('|')
}
export function readReport(text: string, guildId: string, allowed: string[], now = Date.now()): Report | null {
  const [version, id, from, kind, site, time, ...extra] = text.trim().split('|')
  const at = Number(time),
    cause = causes.find((c) => c === kind)
  if (
    version !== 'ECHO1' ||
    extra.length ||
    id !== guildId ||
    !guild.test(id) ||
    !player.test(from) ||
    !allowed.includes(from) ||
    !cause ||
    !integer(at) ||
    at > now ||
    now - at >= life ||
    !/^\d{13}$/.test(time) ||
    !/^([24])-[1-9]\d{0,18}$/.test(site) ||
    (site[0] === '4') !== (cause === causes[0])
  )
    return null
  return { guildId: id, from, cause, site, at }
}
export function incidents(records: Report[], guildId: string, allowed: string[], now = Date.now()) {
  const seen = new Map<string, Report[]>()
  for (const r of records) {
    if (r.guildId !== guildId || !allowed.includes(r.from) || r.at > now || now - r.at >= life) continue
    const key = r.cause + ' · ' + r.site
    const current = seen.get(key) || []
    if (!current.some((p) => p.from === r.from)) seen.set(key, [...current, r])
  }
  return [...seen.entries()]
}

export type Win = { world: string; member: string; eligible: boolean; success: boolean }
// Feed chronological results for just the scoring window. The membership
// set is current, while eligibility is a fact captured at the win.
export function coverage(raids: Win[], members: readonly string[]) {
  const covered = new Set<string>()
  const held = new Map<string, string>()
  for (const event of raids) {
    if (!event.success) continue
    if (event.eligible && members.includes(event.member)) {
      covered.add(event.world)
      held.set(event.world, event.member)
    } else held.delete(event.world)
  }
  return { covered, held, points: 100 * covered.size + 200 * held.size }
}

export const ships = [
  ['Battleship', 'space', 135, 765],
  ['Starfighter', 'space', 100, 250],
  ['Frigate', 'space', 75, 450],
  ['Pursuit Fighter', 'air', 60, 215],
  ['Stealth Bomber', 'air', 125, 455],
  ['High Altitude Interceptor', 'air', 125, 460],
  ['Mobile Artillery', 'land', 75, 305],
  ['Tank', 'land', 75, 220],
  ['SAM Launcher', 'land', 75, 450],
  ['Cruiser', 'water', 110, 515],
  ['Destroyer', 'water', 100, 600],
  ['Submersible', 'water', 125, 455],
] as const
export function units(value: unknown) {
  if (typeof value === 'number' && integer(value)) return BigInt(value)
  return typeof value === 'string' && /^\d{1,80}$/.test(value) ? BigInt(value) : null
}
export function assess(cost: unknown, balance: unknown, limit: unknown, blocked?: string) {
  if (blocked) return 'Held · ' + blocked.replaceAll('_', ' ')
  const price = units(cost),
    available = units(balance),
    ceiling = units(limit)
  if (price === null || !price) return 'No open price'
  if (ceiling === null || price > ceiling) return 'Over my spending limit'
  if (available === null) return 'Spendable balance unknown'
  if (price > available) return 'Insufficient spendable funds'
  return 'Within budget · ' + (available - price).toLocaleString('en-US') + ' would remain'
}
export const readPledges = load
