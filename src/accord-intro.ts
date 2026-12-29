// A ten-minute introduction, then one answer tied to the original nonce.
// It grants no role, protection, quest credit or right to issue an order.
import { hex } from '@scure/base'
import { secp256k1 } from '@noble/curves/secp256k1'
import { sha256 } from '@noble/hashes/sha2'
import { CHAIN, identify, type Identity } from './orders/protocol'
import { loadGuest, addressFor, signText } from './orders/keys'
import { control, guildId, playerId } from './accord-sensor'

const prefix = 'MANIFOLD.HELLO.1|'
const period = 600000
const uuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s)
const origin = (mine: string) => 'echo.accord.hello.1.' + CHAIN + '.' + mine
type Invitation = Readonly<{ id: string; until: number }>
export type Hello = Invitation & Readonly<{ from: string; guild: string; to: string }>
type Circle = { voices: string[]; open?: Invitation }
const verified = new WeakMap<Hello, string>()
function check(condition: unknown): asserts condition {
  if (!condition) throw Error('I cannot recognize this introduction.')
}
const valid = (h: Hello, now: number) =>
  uuid(h.id) &&
  playerId(h.from) &&
  guildId(h.guild) &&
  (h.to === '-' || (playerId(h.to) && h.to !== h.from)) &&
  Number.isSafeInteger(h.until) &&
  /^\d{13}$/.test(String(h.until)) &&
  h.until - period <= now &&
  now < h.until
const words = (h: Hello, pub: string) => prefix + [h.id, h.from, h.guild, h.to, h.until, pub].join('|')
const domain = (message: string) => prefix + CHAIN + '|' + message.slice(prefix.length)

export function previewHello(raw: string) {
  check(raw.startsWith(prefix) && raw.length <= 460)
  const [id, from, guild, to, end, pub, sig] = raw.slice(prefix.length).split('|')
  const c = Object.freeze({ id, from, guild, to, until: Number(end) })
  const message = words(c, pub)
  check(
    valid(c, Date.now()) &&
      message + '|' + sig === raw &&
      /^(02|03)[a-f0-9]{64}$/.test(pub) &&
      /^[a-f0-9]{128}$/.test(sig),
  )
  const key = hex.decode(pub)
  check(
    secp256k1.verify(hex.decode(sig), sha256(new TextEncoder().encode(domain(message))), key, {
      lowS: true,
      prehash: false,
    }),
  )
  return { c, key }
}
function read(mine: string): Circle {
  check(playerId(mine))
  const book: Circle = JSON.parse(localStorage.getItem(origin(mine)) ?? '{"voices":[]}')
  check(
    Array.isArray(book?.voices) &&
      book.voices.length <= 64 &&
      book.voices.every((id) => playerId(id) && mine !== id),
  )
  if (book.open) {
    const { until, id } = book.open
    check(typeof id === 'string' && uuid(id) && Number.isSafeInteger(until))
    if (until <= Date.now()) delete book.open
  }
  return book
}
export function introductions(mine: string): Circle {
  try {
    return read(mine)
  } catch {
    return { voices: [] }
  }
}
function write(mine: string, b: Circle) {
  const data = JSON.stringify({ voices: b.voices, open: b.open && { id: b.open.id, until: b.open.until } })
  localStorage.setItem(origin(mine), data)
  check(localStorage.getItem(origin(mine)) === data)
}
export function forgetIntro(mine: string, id: string) {
  const b = read(mine)
  b.voices = b.voices.filter((v) => v !== id)
  write(mine, b)
}
export function closeIntro(mine: string, id: string) {
  const b = read(mine)
  check(b.open?.id === id)
  delete b.open
  write(mine, b)
}
export function awaiting(mine: string, offer: Invitation) {
  const known = introductions(mine).open
  return !!known && known.id === offer.id && known.until === offer.until && Date.now() < known.until
}
export async function introduce(owner: Identity, here: () => boolean, source?: Hello) {
  check(here() && control(owner))
  const from = owner.playerId,
    guild = owner.guildId
  if (source)
    check(
      verified.get(source) === owner.address &&
        valid(source, Date.now()) &&
        source.to === '-' &&
        read(from).voices.includes(source.from),
    )
  else check(!read(from).open)
  const c: Hello = Object.freeze({
    id: source?.id ?? crypto.randomUUID(),
    from,
    guild,
    to: source?.from ?? '-',
    until: source?.until ?? Date.now() + period,
  })
  check(valid(c, Date.now()))
  const guest = await loadGuest(owner.address)
  check(here() && guest.playerId === from && addressFor(guest.pubkey) === owner.address)
  const message = words(c, hex.encode(guest.pubkey))
  const text = message + '|' + (await signText(owner.address, domain(message)))
  check(here() && valid(c, Date.now()))
  previewHello(text)
  const b = read(from)
  if (!source) {
    check(!b.open)
    b.open = { id: c.id, until: c.until }
    write(from, b)
  } else check(b.voices.includes(source.from))
  return { text, c }
}
export async function meet(raw: string, owner: Identity, allowed: (id: string) => boolean) {
  const { c, key } = previewHello(raw)
  const mine = owner.playerId
  const eligible = () =>
    control(owner) &&
    playerId(mine) &&
    mine !== c.from &&
    allowed(c.from) &&
    (c.to === '-' || (c.to === mine && awaiting(mine, c))) &&
    valid(c, Date.now())
  check(eligible())
  const actor = await identify('guest', addressFor(key))
  check(actor && control(actor) && actor.playerId === c.from && actor.guildId === c.guild && eligible())
  const b = read(mine)
  if (c.to !== '-') {
    check(b.open?.id === c.id && b.open.until === c.until)
    delete b.open
  }
  b.voices = [c.from, ...b.voices.filter((v) => v !== c.from)].slice(0, 64)
  write(mine, b)
  if (c.to === '-') verified.set(c, owner.address)
  return c
}
