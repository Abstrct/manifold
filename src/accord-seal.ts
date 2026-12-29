// This is not a chat transport. Only a fixed public promise, its early end,
// or a specific freshly observed warning can be prepared on this device.
// Imported text never enters the signer or becomes an order.
import { hex } from '@scure/base'
import { secp256k1 } from '@noble/curves/secp256k1'
import { sha256 } from '@noble/hashes/sha2'
import { CHAIN, identify, type Identity } from './orders/protocol'
import { addressFor, loadGuest, signText } from './orders/keys'
import { readPledges, roles, type Pledge } from './collective'
import { current, control, guildId, playerId, siteId, type Pair } from './accord-sensor'

const prefix = 'MANIFOLD.ACCORD.1|' + CHAIN + '|'
export type Kind = 'reserve' | 'guard' | 'strain' | 'visitor'
export type Claim = {
  id: string
  kind: Kind
  from: string
  to: string
  guild: string
  created: number
  expires: number
  ended: number
  watts: number
  site: string
}
export const forPeer = (id: string) => 'Accord · ' + id
export const recipient = (p: Pledge) => {
  const id = p.target.slice(forPeer('').length)
  return playerId(id) && p.target === forPeer(id) && !p.rehearsal ? id : ''
}
export const terms = [5, 15, 30]
export const promise = (c: Claim) => c.kind === 'reserve' || c.kind === 'guard'
export const alive = (c: Claim, now: number) => !c.ended && c.created <= now && now < c.expires

function plain(c: Claim) {
  return prefix + [c.kind, c.id, c.from, c.to, c.guild, c.created, c.expires, c.ended, c.watts, c.site].join('|')
}
export function valid(c: Claim): boolean {
  if (
    !c ||
    !playerId(c.from) ||
    !playerId(c.to) ||
    c.from === c.to ||
    !guildId(c.guild) ||
    typeof c.id !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(c.id) ||
    ![c.created, c.expires, c.ended, c.watts].every(Number.isSafeInteger) ||
    !/^\d{13}$/.test(String(c.created)) ||
    !terms.includes((c.expires - c.created) / 60000) ||
    (c.ended !== 0 && (c.ended < c.created || c.ended >= c.expires))
  )
    return false
  if (promise(c))
    return c.site === '-' && (c.kind === 'reserve' ? c.watts > 0 && c.watts <= 1000000 : c.watts === 0)
  return (
    c.watts === 0 &&
    c.ended === 0 &&
    c.expires - c.created === 300000 &&
    siteId(c.site) &&
    ((c.kind === 'strain' && c.site[0] === '4') || (c.kind === 'visitor' && c.site[0] === '2'))
  )
}
export function warning(kind: 'strain' | 'visitor', pair: Pair, now: number) {
  if (!current(pair, now)) return false
  const p = pair.near
  return kind === 'strain' ? !!p.station && p.margin !== null && p.margin < 0 : !!p.world && p.visitor === true
}

function usable(c: Claim, now: number) {
  return valid(c) && c.created <= now && c.ended <= now && c.expires > now
}
function check(t: boolean): asserts t {
  if (!t) throw Error('This mark is unclear.')
}
async function seal(owner: Identity, c: Claim) {
  check(usable(c, Date.now()) && owner.playerId === c.from && owner.guildId === c.guild && control(owner))
  const g = await loadGuest(owner.address)
  check(g.playerId === c.from && addressFor(g.pubkey) === owner.address)
  const pub = hex.encode(g.pubkey)
  check(/^(02|03)[a-f0-9]{64}$/.test(pub))
  const text = plain(c) + '|' + pub
  const mark = await signText(owner.address, text)
  check(usable(c, Date.now()))
  return text + '|' + mark
}
function ownPromise(id: string): Claim {
  const p = readPledges().find((p) => p.id === id)
  check(!!p && !!recipient(p) && (p.role === roles[0] || p.role === roles[1]))
  return {
    id: p.id,
    kind: p.watts ? 'reserve' : 'guard',
    from: p.playerId,
    to: recipient(p),
    guild: p.guildId,
    created: p.createdAt,
    expires: p.expiresAt,
    ended: p.endedAt ?? 0,
    watts: p.watts,
    site: '-',
  }
}
export async function sealPromise(owner: Identity, id: string, to: string) {
  const c = ownPromise(id)
  check(c.to === to)
  const text = await seal(owner, c)
  // A release in another tab can happen while the key is being opened.
  check(plain(ownPromise(id)) === plain(c))
  return { text, c }
}
export async function sealWarning(owner: Identity, pair: Pair, kind: 'strain' | 'visitor') {
  const now = Date.now(),
    p = pair.near
  check(warning(kind, pair, now))
  const c: Claim = {
    kind,
    id: crypto.randomUUID(),
    from: p.id,
    to: pair.far.id,
    guild: p.guild,
    created: pair.at,
    expires: pair.at + 300000,
    ended: 0,
    watts: 0,
    site: kind === 'strain' ? p.station : p.world,
  }
  const text = await seal(owner, c)
  check(current(pair, Date.now()))
  return { text, c }
}

export function previewPromise(text: string) {
  check(text.length <= 520)
  const input = text.trim()
  check(input.startsWith(prefix))
  const [kind, id, from, to, guild, start, end, stop, power, site, pub, sig] = input
    .slice(prefix.length)
    .split('|')
  const c: Claim = {
    kind: kind as Kind,
    id,
    from,
    to,
    guild,
    created: Number(start),
    expires: Number(end),
    ended: Number(stop),
    watts: Number(power),
    site,
  }
  const message = plain(c) + '|' + pub
  check(
    usable(c, Date.now()) &&
      input === message + '|' + sig &&
      /^(02|03)[a-f0-9]{64}$/.test(pub) &&
      /^[a-f0-9]{128}$/.test(sig),
  )
  const key = hex.decode(pub)
  check(
    secp256k1.verify(hex.decode(sig), sha256(new TextEncoder().encode(message)), key, {
      prehash: false,
      lowS: true,
    }),
  )
  return { c, key }
}
export async function verify(text: string, receiver: string, peer: string, exclude: string[]) {
  check(playerId(receiver) && playerId(peer) && !exclude.includes(peer))
  const { c, key } = previewPromise(text)
  check(c.to === receiver && c.from === peer)
  // Only a valid mark can trigger this public authority read. No message,
  // invitation, proof or receiver ID goes into the request.
  const owner = await identify('guest', addressFor(key))
  check(
    !!owner && control(owner) && owner.playerId === peer && owner.guildId === c.guild && usable(c, Date.now()),
  )
  return c
}
