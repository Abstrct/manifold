// A relief request is a single, non-delegating question. The only possible
// responses are a named observation about that visit or an early end.
import { hex } from '@scure/base'
import { secp256k1 } from '@noble/curves/secp256k1'
import { sha256 } from '@noble/hashes/sha2'
import { CHAIN, identify, type Identity } from './orders/protocol'
import { addressFor, loadGuest, signText } from './orders/keys'
import { control, playerId } from './accord-sensor'
import { recent, sameVisit, type Orbit } from './accord-orbit'

export type Call = {
  id: string
  host: string
  helper: string
  world: string
  front: string
  arrival: number
  created: number
  height: number
}
const names = ['ask', 'closed', 'waiting', 'open', 'unknown', 'clear', 'changed', 'end'] as const
export type Report = (typeof names)[number]
export type Note = Call & { by: string; kind: Report; at: number; cycle: number }
const prefix = 'MANIFOLD.RELIEF.1|' + CHAIN + '|'
export const watchKey = 'echo.accord.relief.' + CHAIN
export const expires = (c: Call) => c.created + 300000
export const present = (c: Call, now: number) => now >= c.created && now < expires(c)
export const other = (c: Call) => c.host + '|' + c.helper + '|' + c.id
const code = (c: Call) => [other(c), c.world, c.front, c.arrival, c.created, c.height].join('|')
const message = (c: Note) => prefix + [code(c), c.by, c.kind, c.at, c.cycle].join('|')
function must(check: unknown): asserts check {
  if (!check) throw Error('I cannot match this relief mark.')
}
function valid(c: Note, now: number) {
  must(playerId(c.host) && playerId(c.helper) && c.host !== c.helper && [c.host, c.helper].includes(c.by))
  must(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(c.id))
  must(
    /^2-[1-9]\d{0,18}$/.test(c.world) && /^9-[1-9]\d{0,18}$/.test(c.front) && c.front !== '9-' + c.host.slice(2),
  )
  must(
    names.includes(c.kind) &&
      [c.created, c.at, c.arrival, c.height, c.cycle].every(Number.isSafeInteger) &&
      /^\d{13}$/.test(String(c.created)) &&
      c.arrival > 0 &&
      c.arrival <= c.height &&
      c.cycle >= c.height &&
      c.at >= c.created &&
      c.at <= now &&
      present(c, now),
  )
  if (c.kind === 'ask') must(c.by === c.host && c.at === c.created && c.cycle === c.height)
  else if (c.kind !== 'end') must(c.by === c.helper)
}

async function sign(who: Identity, c: Note) {
  valid(c, Date.now())
  must(control(who) && who.playerId === c.by)
  const guest = await loadGuest(who.address)
  must(guest.playerId === c.by && addressFor(guest.pubkey) === who.address)
  const text = message(c) + '|' + hex.encode(guest.pubkey)
  const stamp = await signText(who.address, text)
  valid(c, Date.now())
  return { note: c, text: text + '|' + stamp }
}
export async function ask(who: Identity, helper: string, o: Orbit) {
  must(o.front && recent(o, Date.now()) && who.playerId === o.host && who.planetId === o.world)
  const mark = await sign(who, {
    host: o.host,
    helper,
    id: crypto.randomUUID(),
    world: o.world,
    front: o.front,
    arrival: o.arrival,
    created: o.at,
    height: o.height,
    cycle: o.height,
    at: o.at,
    kind: 'ask',
    by: o.host,
  })
  must(recent(o, Date.now()))
  return mark
}
export function report(c: Call, o: Orbit): Report {
  must(o.host === c.host && o.world === c.world && o.height >= c.height)
  if (!o.front && !o.count && !o.arrival && o.gate === 'clear') return 'clear'
  if (!sameVisit(c, o)) return 'changed'
  must(o.gate !== 'clear')
  return o.gate
}
export async function answer(who: Identity, c: Call, o: Orbit) {
  must(who.playerId === c.helper && recent(o, Date.now()))
  const mark = await sign(who, { ...c, by: c.helper, kind: report(c, o), at: o.at, cycle: o.height })
  must(recent(o, Date.now()))
  return mark
}
export const farewell = (who: Identity, c: Call) =>
  sign(who, { ...c, by: who.playerId, kind: 'end', at: Date.now(), cycle: c.height })

export function previewRelief(raw: string) {
  const text = raw.trim()
  must(text.startsWith(prefix) && raw.length <= 600)
  const [host, helper, id, world, front, arrival, created, height, by, kind, at, cycle, pub, sig] = text
    .slice(prefix.length)
    .split('|')
  const c: Note = {
    host,
    helper,
    id,
    world,
    front,
    arrival: Number(arrival),
    created: Number(created),
    height: Number(height),
    by,
    kind: kind as Report,
    at: Number(at),
    cycle: Number(cycle),
  }
  valid(c, Date.now())
  const plain = message(c) + '|' + pub
  must(text === plain + '|' + sig && /^(02|03)[a-f0-9]{64}$/.test(pub) && /^[0-9a-f]{128}$/.test(sig))
  const key = hex.decode(pub)
  must(
    secp256k1.verify(hex.decode(sig), sha256(new TextEncoder().encode(plain)), key, {
      lowS: true,
      prehash: false,
    }),
  )
  return { c, key }
}
export async function readMark(raw: string, own: string, peer: string, local: string[], current?: Call) {
  must(!local.includes(peer) && peer !== own)
  const { c, key } = previewRelief(raw)
  const { by, host, helper, world } = c
  must(
    by === peer &&
      [host, helper].includes(own) &&
      (current
        ? code(current) === code(c) && c.kind !== 'ask'
        : c.kind === 'ask' || c.kind === 'end' || (own === host && continuing(c, Date.now()))),
  )
  const signer = await identify('guest', addressFor(key))
  must(signer && control(signer) && signer.playerId === by && (by !== host || signer.planetId === world))
  valid(c, Date.now())
  return c
}

// Ignore expired slots and prune them on the next write. No proof, key,
// mark, fleet or world is stored. An early farewell closes the request.
type Slot = { tag: string; until: number; at: number; done: boolean; match?: string }
const match = (c: Call) => hex.encode(sha256(new TextEncoder().encode(code(c))))
function slots(now: number): Slot[] {
  const list = JSON.parse(localStorage.getItem(watchKey) ?? '[]')
  must(
    Array.isArray(list) &&
      list.length <= 128 &&
      list.every(
        (s) =>
          s &&
          typeof s.tag === 'string' &&
          Number.isSafeInteger(s.until) &&
          Number.isSafeInteger(s.at) &&
          typeof s.done === 'boolean',
      ),
  )
  return list.filter((s) => s.until > now)
}
export function continuing(c: Call, now: number) {
  try {
    return (
      present(c, now) &&
      slots(now).some((s) => s.tag === other(c) && s.match === match(c) && s.until === expires(c) && !s.done)
    )
  } catch {
    return false
  }
}
export function note(c: Note) {
  const now = Date.now()
  valid(c, now)
  const entries = slots(now),
    tag = other(c)
  const prior = entries.find((s) => s.tag === tag)
  must(!prior?.done && (!prior || (prior.until === expires(c) && prior.match === match(c))))
  if (c.kind === 'ask') must(!prior)
  else if (c.kind !== 'end') must(prior && prior.at < c.at)
  const rest = entries.filter((s) => s.tag !== tag)
  must(rest.length < 128)
  const data = JSON.stringify([
    { tag, match: match(c), until: expires(c), at: c.at, done: c.kind === 'end' },
    ...rest,
  ])
  localStorage.setItem(watchKey, data)
  must(localStorage.getItem(watchKey) === data)
}
