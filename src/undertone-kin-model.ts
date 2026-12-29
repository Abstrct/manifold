import { sha256 } from '@noble/hashes/sha2'
import type { Mind } from './model'
import { CHAIN } from './orders/protocol'
import { guildId, handId, kinds, recent, span, type Listen, type Queue, type Voice } from './undertone-model'

export const lifetime = 14 * 86400000
const limit = 3
const maxVoices = (limit + 1) * 100
export const maxBytes = 35000
export type Mark = { tag: string; tone: number; work: number[] }
export type Page = { at: number; watch: number; height: number; voices: Mark[] }
export type Archive = { v: 1; scope: string; salt: string; pages: Page[] }
export type Band = 'again' | 'unheard' | 'only'
export type Pair = { tone: number; band: Band; then?: Mark; now?: Mark }

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const stamp = (value: string) => hex(sha256(new TextEncoder().encode(value)).slice(0, 16))
const validTag = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{32}$/.test(s)
const whole = (n: number, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n > 0 && n <= max
const fields = (value: object, names: string) =>
  !!value && typeof value === 'object' && Object.keys(value).sort().join(' ') === names

// Scope follows this exact local root and source, even if the same public
// player later has a different controller. No address is saved in the book.
export function scope(m: Mind, voice?: Voice) {
  if (!voice || !m.own || m.preview || m.state.chainId !== CHAIN || !handId(voice.id) || !guildId(voice.guild))
    return
  const root = m.identities[0],
    source = m.identities.find((i) => i.playerId === voice.id)
  if (
    !source ||
    source.guildId !== voice.guild ||
    !root ||
    [root, source].some((i) => !handId(i.playerId) || i.wallet !== 'guest' || !i.address)
  )
    return
  return stamp(
    JSON.stringify([
      'Manifold.GuildMemory.1',
      CHAIN,
      root.playerId,
      root.address,
      voice.id,
      source.address,
      voice.guild,
    ]),
  )
}
export const storageKey = (scope: string) => 'echo.guild-memory.1.' + scope
export function empty(scope: string): Archive {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)))
  return { v: 1, scope, salt, pages: [] }
}
const token = (book: Archive, id: string) => stamp('voice/' + book.scope + '/' + book.salt + '/' + id)

export function restore(raw: string, scope: string, now: number): Archive | undefined {
  if (!raw || raw.length > maxBytes || !validTag(scope)) return
  let b: Archive
  try {
    b = JSON.parse(raw)
  } catch {
    return
  }
  if (
    !fields(b, 'pages salt scope v') ||
    b.v !== 1 ||
    b.scope !== scope ||
    !validTag(b.salt) ||
    !Array.isArray(b.pages) ||
    !whole(b.pages.length, limit)
  )
    return
  const tones = new Map<string, number>(),
    owners = new Map<number, string>()
  let at = 0,
    height = 0
  for (const p of b.pages) {
    if (
      !fields(p, 'at height voices watch') ||
      !whole(p.at, now) ||
      !whole(p.watch, p.at) ||
      p.watch <= at ||
      p.at - p.watch >= span ||
      !whole(p.height) ||
      p.height <= height ||
      !Array.isArray(p.voices) ||
      p.voices.length > 100
    )
      return
    const heard = new Set<string>()
    let jobs = 0
    for (const v of p.voices) {
      if (
        !fields(v, 'tag tone work') ||
        !validTag(v.tag) ||
        heard.has(v.tag) ||
        !whole(v.tone, maxVoices) ||
        (tones.has(v.tag) && tones.get(v.tag) !== v.tone) ||
        (owners.has(v.tone) && owners.get(v.tone) !== v.tag) ||
        !Array.isArray(v.work) ||
        v.work.length !== kinds.length ||
        !v.work.some(Boolean) ||
        !v.work.every((n) => n === 0 || whole(n, 100))
      )
        return
      heard.add(v.tag)
      tones.set(v.tag, v.tone)
      owners.set(v.tone, v.tag)
      jobs += v.work.reduce((a, n) => a + n, 0)
    }
    if (jobs > 100) return
    at = p.at
    height = p.height
  }
  return { ...b, pages: b.pages.filter((p) => now - p.at < lifetime) }
}

// Apply today's family and mutes to both sides of the comparison. A newly
// muted person cannot leak through the older half of a replay.
export function visible(book: Archive, hidden: ReadonlySet<string>) {
  const skip = new Set([...hidden].map((id) => token(book, id)))
  return { ...book, pages: book.pages.map((p) => ({ ...p, voices: p.voices.filter((v) => !skip.has(v.tag)) })) }
}

export function fresh(rule: Listen, voice: Voice, group: Queue, now: number) {
  return (
    rule.guild === voice.guild &&
    rule.hand === voice.id &&
    whole(rule.at, now) &&
    now - rule.at < span &&
    whole(group.height) &&
    whole(group.at, now) &&
    group.at >= rule.at &&
    !!recent(group, now) &&
    group.jobs.length <= 100 &&
    group.jobs.every((j) => handId(j.player) && kinds.includes(j.kind))
  )
}

// Only a deliberate Keep constructs a new book. A local alias and five-tap
// signature stay fixed while their voice appears on any of the kept pages.
export function impression(book: Archive, group: Queue, watch: number, hidden: ReadonlySet<string>): Page {
  const aliases = new Map<string, number>()
  for (const page of book.pages) for (const v of page.voices) aliases.set(v.tag, v.tone)
  const occupied = new Set(aliases.values())
  const callers = new Map<string, Mark>()
  for (const job of group.jobs) {
    if (hidden.has(job.player)) continue
    let voice = callers.get(job.player)
    if (!voice) {
      const tag = token(book, job.player)
      let tone = aliases.get(tag)
      if (!tone) {
        tone = 1 + (parseInt(tag.slice(0, 4), 16) % maxVoices)
        while (occupied.has(tone)) tone = (tone % maxVoices) + 1
        occupied.add(tone)
      }
      voice = { tag, tone, work: kinds.map(() => 0) }
      callers.set(job.player, voice)
    }
    voice.work[kinds.indexOf(job.kind)]++
  }
  return { at: group.at, height: group.height, watch, voices: [...callers.values()] }
}

export function keep(book: Archive, next: Page) {
  const last = book.pages.at(-1)
  if (last && (last.at >= next.watch || last.height >= next.height)) return
  if (!last && !next.voices.length) return
  const saved = { ...book, pages: [...book.pages, next].slice(-limit) }
  if (restore(JSON.stringify(saved), book.scope, next.at)) return saved
}

// Pages have their own clocks. Never use a repeated or earlier cycle, or a
// second round in the same watch, as evidence of a later encounter.
export function compare(then: Page, now: Page): Pair[] | undefined {
  if (now.watch <= then.at || now.height <= then.height || now.at < now.watch) return
  const previous = new Map(then.voices.map((v) => [v.tag, v]))
  const current = new Map(now.voices.map((v) => [v.tag, v]))
  const result: Pair[] = []
  for (const v of previous.values()) {
    const after = current.get(v.tag)
    result.push({ tone: v.tone, then: v, now: after, band: after ? 'again' : 'unheard' })
  }
  for (const v of current.values()) if (!previous.has(v.tag)) result.push({ tone: v.tone, now: v, band: 'only' })
  return result.sort((a, b) => a.tone - b.tone)
}
export const totals = (p: Page) => kinds.map((_, i) => p.voices.reduce((sum, v) => sum + v.work[i], 0))

const colors =
  'Pale Blue Amber Silver Copper White Golden Cool Hollow Distant Deep Soft Clear Quiet Tidal Glass Grey Still Warm Dark'.split(
    ' ',
  )
const sounds =
  'Rain Bell Chime Stone Ember Dawn Lake Arc Shore Thread Flame Shell Mist Current Leaf Wind Cloud Wing Drum Tide'.split(
    ' ',
  )
export const alias = (tone: number) =>
  colors[Math.floor((tone - 1) / sounds.length)] + ' ' + sounds[(tone - 1) % sounds.length]
