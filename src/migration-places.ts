import { useEffect, useState } from 'react'
import { read, type Mind } from './model'
import type { Player } from './network'
import { CHAIN } from './orders/protocol'

// Place memories are observations only. They never feed a command, identify a
// route to an old planet or establish which action caused a change of worlds.
export type Relic = { type: number; ambit: string; position: number; awake: boolean }
export type Site = {
  id: string
  name: string
  sector: number
  height: number
  at: number
  buried: number
  stored: number
  alpha: number
  shield: number
  spare: number
  machines: Relic[]
  ships: number
  cut: number
  heat: number
}
export type Passage = { owner: string; guild: string; slot: number; from: Site; to?: Site }
export const atlasKey = 'echo.worlds.' + CHAIN + '.v1'
const changed = 'manifold-worlds'
const cap = 64
const natural = (n: number) => Number.isSafeInteger(n) && n >= 0
const bounded = (n: number) => Number.isFinite(n) && Math.abs(n) < Number.MAX_SAFE_INTEGER
const plain = (s: string) =>
  s
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim()
    .slice(0, 64)
const ambits = ['land', 'water', 'air', 'space']
const fields = (item: object, keys: string[]) => Object.keys(item).every((key) => keys.includes(key))
const placeFields = [
  'id',
  'name',
  'sector',
  'height',
  'at',
  'buried',
  'stored',
  'alpha',
  'shield',
  'spare',
  'machines',
  'ships',
  'cut',
  'heat',
]
function validSite(s: Site) {
  return (
    !!s &&
    fields(s, placeFields) &&
    typeof s.id === 'string' &&
    /^2-[1-9]\d{0,18}$/.test(s.id) &&
    typeof s.name === 'string' &&
    s.name.length > 0 &&
    s.name === plain(s.name) &&
    [s.sector, s.height, s.at, s.buried, s.stored, s.shield, s.ships, s.cut, s.heat].every(natural) &&
    s.at > 0 &&
    s.at < 8640000000000000 &&
    s.height > 0 &&
    s.ships <= 17 &&
    bounded(s.spare) &&
    bounded(s.alpha) &&
    s.alpha >= 0 &&
    Array.isArray(s.machines) &&
    s.machines.length <= 16 &&
    s.machines.every(
      (u) =>
        u &&
        fields(u, ['type', 'ambit', 'position', 'awake']) &&
        natural(u.type) &&
        u.type >= 14 &&
        u.type <= 255 &&
        natural(u.position) &&
        u.position < 4 &&
        ambits.includes(u.ambit) &&
        typeof u.awake === 'boolean',
    )
  )
}
function valid(v: Passage) {
  return (
    !!v &&
    fields(v, ['owner', 'guild', 'slot', 'from', 'to']) &&
    typeof v.owner === 'string' &&
    /^1-[1-9]\d{0,18}$/.test(v.owner) &&
    typeof v.guild === 'string' &&
    /^0-[1-9]\d{0,18}$/.test(v.guild) &&
    natural(v.slot) &&
    v.slot <= 65535 &&
    validSite(v.from) &&
    v.from.buried === 0 &&
    (v.to === undefined ||
      (validSite(v.to) && v.from.id !== v.to.id && v.to.height > v.from.height && v.to.at >= v.from.at))
  )
}
export function landscape(p: Player): Site | undefined {
  if (!p.inventoryVerified || !p.powerVerified || !p.observedAt || typeof p.planetName !== 'string') return
  const site: Site = {
    id: p.planetId,
    name: plain(p.planetName) || p.planetId,
    sector: p.sector,
    height: p.productionHeight ?? p.height,
    at: p.observedAt,
    buried: p.planetOre,
    stored: p.ore,
    alpha: p.alpha,
    shield: p.shield,
    spare: Math.round((p.capacity - p.load) * 1000) / 1000,
    machines: p.structs
      .filter((u) => u.locationId === p.planetId)
      .map((u) => ({ type: u.type, ambit: u.ambit, position: u.slot, awake: u.online })),
    ships: p.structs.filter((u) => u.locationId === p.fleetId).length,
    cut: p.mine.progress,
    heat: p.refine.progress,
  }
  return validSite(site) ? site : undefined
}
export const placeKey = (v: Passage) => [v.owner, v.guild, v.from.id].join('/')
export function decodeAtlas(raw: string | null): Passage[] {
  if (!raw || raw.length > 512_000) return []
  try {
    const data = JSON.parse(raw)
    if (!Array.isArray(data) || data.length > cap) return []
    const seen = new Set<string>()
    return data.filter((v: Passage) => {
      if (!valid(v) || seen.has(placeKey(v))) return false
      seen.add(placeKey(v))
      return true
    })
  } catch {
    return []
  }
}
const load = () => {
  try {
    return decodeAtlas(localStorage.getItem(atlasKey))
  } catch {
    return []
  }
}
function store(book: Passage[]) {
  try {
    if (!book.length) localStorage.removeItem(atlasKey)
    else localStorage.setItem(atlasKey, JSON.stringify(book.slice(0, cap)))
    window.dispatchEvent(new Event(changed))
    return true
  } catch {
    return false
  }
}
export function rememberPlace(entry: Passage) {
  if (!valid(entry) || entry.to) return false
  const book = load()
  return store([entry, ...book.filter((v) => placeKey(v) !== placeKey(entry))])
}
export function forgetPlace(entry?: Passage) {
  return store(entry ? load().filter((v) => placeKey(v) !== placeKey(entry)) : [])
}
type Source = Pick<Mind, 'identities' | 'preview' | 'state'>
function linked(m: Source) {
  return (
    !m.preview && m.state.chainId === CHAIN && m.identities.length > 0 && read<string>('active', '') === 'linked'
  )
}
function mine(m: Source, v: Passage) {
  return m.identities.some((i) => i.playerId === v.owner && i.guildId === v.guild)
}
export function arrivals(m: Source, book: Passage[], now = Date.now()) {
  let updated = false
  const age = now - Date.parse(m.state.time)
  if (!(age >= -5000 && age <= 20000) || !linked(m)) return book
  const next = book.map((v) => {
    if (v.to || !mine(m, v) || m.state.bodyStatus[v.owner] !== 'live') return v
    const p = m.state.bodies[v.owner]
    if (
      !p ||
      p.id !== v.owner ||
      p.guildId !== v.guild ||
      !p.planetId ||
      p.planetId === v.from.id ||
      !p.observedAt ||
      p.observedAt > now ||
      now - p.observedAt > 105000
    )
      return v
    const to = landscape(p)
    if (!to || !valid({ ...v, to })) return v
    updated = true
    return { ...v, to }
  })
  return updated ? next : book
}
export function usePlaces(m: Source) {
  const [book, show] = useState(load)
  useEffect(() => {
    const reload = () => show(load())
    const changedElsewhere = (e: StorageEvent) => {
      if (!e.key || e.key === atlasKey) reload()
    }
    window.addEventListener(changed, reload)
    window.addEventListener('storage', changedElsewhere)
    window.addEventListener('pageshow', reload)
    return () => {
      window.removeEventListener(changed, reload)
      window.removeEventListener('storage', changedElsewhere)
      window.removeEventListener('pageshow', reload)
    }
  }, [])
  useEffect(() => {
    if (!book.some((v) => !v.to && m.state.bodies[v.owner]?.planetId !== v.from.id)) return
    if (arrivals(m, book) === book) return
    // Re-read immediately before writing so another tab's removal wins.
    const live = load(),
      next = arrivals(m, live)
    if (next !== live && !store(next)) show(next)
  }, [book, m.state.bodies, m.state.bodyStatus, m.state.chainId, m.identities, m.preview])
  return book.length && linked(m) ? book.filter((v) => mine(m, v)) : []
}
