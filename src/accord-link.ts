// One fixed, two-hand term. No arbitrary coin, recipient, permission,
// price, duration or object identifier can be supplied by the player.
import { BinaryWriter } from 'cosmjs-types/binary'
import { TxBody, TxRaw } from 'cosmjs-types/cosmos/tx/v1beta1/tx'
import { CHAIN, uint, type Identity } from './orders/protocol'
import { readOrder } from './orders/tx'

export const term = Object.freeze({ source: 120000n, power: 100000n, cycles: 300n, cost: 300n })
export const tradeKey = 'echo.accord.trade.' + CHAIN + '.1'
const verbs = [
  'reserve',
  'shape',
  'offer',
  'invite',
  'buy',
  'deliver',
  'stop',
  'seal',
  'settle',
  'recover',
  'dissolve',
  'return',
] as const
export type Step = (typeof verbs)[number]
export type Route = { seller: string; buyer: string; guild: string; destination: string }
export type RelayIntent = Route & { step: Step; head: string; buffer: number }
type Stamp = { step: Step; hash: string }
type Log = Route & { steps: Stamp[] }
export interface Trail {
  head: string
  source?: string
  relay?: string
  offer?: string
  invited?: true
  deal?: { id: string; start: bigint; end: bigint; supply: string }
  delivered?: true
  stopped?: true
  sealed?: true
  settled?: true
  recovery: number
  dissolved?: true
  released?: true
}
export const actor = (step: Step) =>
  step === 'buy' || step === 'deliver' || step === 'stop' ? 'buyer' : 'seller'

export class TradePause extends Error {}
export const hold = 'I lost part of this exchange. I will keep its place without repeating it.'
export function requireFact(check: unknown, message = hold): asserts check {
  if (!check) throw new TradePause(message)
}
export function object(id: unknown, type: 0 | 1 | 4 | 6 | 10 | 11): string {
  requireFact(typeof id === 'string' && id.startsWith(type + '-') && /^\d{1,2}-[1-9]\d{0,18}$/.test(id))
  return id
}
function route(r: Route): Route {
  requireFact(r && r.seller !== r.buyer)
  return {
    seller: object(r.seller, 1),
    buyer: object(r.buyer, 1),
    guild: object(r.guild, 0),
    destination: object(r.destination, 4),
  }
}
export function samePair(a: Route, b: Route) {
  return a.seller === b.seller && a.buyer === b.buyer && a.guild === b.guild && a.destination === b.destination
}
const validHash = (value: unknown) => typeof value === 'string' && /^[0-9A-F]{64}$/.test(value)
export function journal(): Log | null {
  try {
    const data = localStorage.getItem(tradeKey)
    if (data === null) return null
    requireFact(data.length <= 4096)
    const value: Log = JSON.parse(data)
    const steps = value.steps
    requireFact(Array.isArray(steps) && steps.length > 0 && steps.length <= 20)
    requireFact(steps.every((s) => validHash(s.hash) && verbs.includes(s.step)))
    requireFact(new Set(steps.map((s) => s.hash)).size === steps.length)
    return { ...route(value), steps }
  } catch {
    throw new TradePause('I cannot read the record of this trade. Keep this browser’s memory intact.')
  }
}
const newest = (log: Log | null) => log?.steps.at(-1)?.hash ?? ''
function store(log: Log) {
  const data = JSON.stringify(log)
  requireFact(log.steps.length <= 20)
  localStorage.setItem(tradeKey, data)
  requireFact(localStorage.getItem(tradeKey) === data)
}
// This is written synchronously at the actual send boundary inside
// the same lock as the ordinary pending-order journal.
export function markSent(intent: RelayIntent, hash: string) {
  const previous = journal()
  requireFact(validHash(hash) && verbs.includes(intent.step) && newest(previous) === intent.head)
  requireFact(previous ? samePair(previous, intent) : intent.step === 'reserve')
  store({ ...route(intent), steps: [...(previous?.steps ?? []), { step: intent.step, hash }] })
}
export function markRejected(hash: string) {
  const log = journal()
  if (log && newest(log) === hash) {
    log.steps.pop()
    if (log.steps.length) store(log)
    else localStorage.removeItem(tradeKey)
  }
}

// The only two non-zero constants on the wire besides duration and power
// are the dynamic/restricted enum value and the single provider-open grant.
// v0.24.0 structs/structs/tx.proto. Coin is nested, penalty is a decimal string.
export function wire(seller: Identity, buyer: Identity, r: Route, t: Trail, step: Step) {
  route(r)
  requireFact(seller.playerId === r.seller && buyer.playerId === r.buyer && seller.address !== buyer.address)
  const address = actor(step) === 'buyer' ? buyer.address : seller.address
  const w = BinaryWriter.create().uint32(10).string(address)
  const finish = (name: string) => ({ typeUrl: '/structs.structs.Msg' + name, value: w.finish() })
  const provider = () => w.uint32(18).string(object(t.offer, 10))
  switch (step) {
    case 'reserve':
      requireFact(!t.head)
      w.uint32(18)
        .string(r.seller)
        .uint32(26)
        .string(r.seller)
        .uint32(32)
        .uint32(1)
        .uint32(40)
        .uint64(term.source)
      return finish('AllocationCreate')
    case 'shape':
      requireFact(!t.relay && !t.released)
      w.uint32(18).string(r.seller).uint32(26).string(object(t.source, 6))
      return finish('SubstationCreate')
    case 'offer': {
      requireFact(!t.offer && !t.dissolved)
      const price = BinaryWriter.create().uint32(10).string('ualpha').uint32(18).string('1').finish()
      w.uint32(18).string(object(t.relay, 4)).uint32(26).bytes(price).uint32(32).uint32(1)
      w.uint32(42).string('0').uint32(50).string('0')
      w.uint32(56).uint64(term.power).uint32(64).uint64(term.power)
      w.uint32(72).uint64(term.cycles).uint32(80).uint64(term.cycles).uint32(96).uint64(term.power)
      return finish('ProviderCreate')
    }
    case 'invite':
      requireFact(!t.invited && !t.settled && !t.sealed)
      provider().uint32(26).string(r.buyer).uint32(32).uint64(262144n)
      return finish('PermissionGrantOnObject')
    case 'buy':
      requireFact(t.invited && !t.deal && !t.settled && !t.sealed)
      provider().uint32(24).uint64(term.cycles).uint32(32).uint64(term.power)
      return finish('AgreementOpen')
    case 'deliver':
      requireFact(!t.delivered && !t.stopped && !t.settled)
      w.uint32(18).string(object(t.deal?.supply, 6)).uint32(26).string(r.destination)
      return finish('SubstationAllocationConnect')
    case 'stop':
      requireFact(!t.delivered && !t.stopped && !t.settled)
      w.uint32(18).string(object(t.deal?.id, 11))
      return finish('AgreementClose')
    case 'seal':
      requireFact(t.invited && !t.sealed && !t.settled)
      provider().uint32(24).uint32(2)
      return finish('ProviderUpdateAccessPolicy')
    case 'settle':
      requireFact(!t.settled && (!t.invited || t.sealed))
      provider().uint32(24).uint32(1)
      return finish('ProviderDelete')
    case 'recover':
      requireFact(t.settled && !t.dissolved && t.recovery < 8)
      provider()
      return finish('ProviderRecoverBalance')
    case 'dissolve':
      requireFact(!t.dissolved && (!t.offer || t.settled))
      w.uint32(18).string(object(t.relay, 4))
      return finish('SubstationDelete')
    case 'return':
      requireFact(!t.released && (!t.relay || t.dissolved))
      w.uint32(18).string(object(t.source, 6))
      return finish('AllocationDelete')
    default:
      throw new TradePause(hold)
  }
}

function created(events: unknown, name: string) {
  requireFact(Array.isArray(events))
  const values: Record<string, string>[] = []
  for (const e of events) {
    if (e.type !== 'structs.structs.Event' + name || !Array.isArray(e.attributes)) continue
    for (const field of e.attributes) {
      if (field.key === name.toLowerCase() && typeof field.value === 'string')
        values.push(JSON.parse(field.value))
    }
  }
  const first = values[0]
  requireFact(first && values.every((v) => v.id === first.id))
  return first
}

type Proof = { typeUrl: string; value: Uint8Array; events: unknown; height: bigint }
const seen = new Map<string, Proof>()
async function evidence(hash: string): Promise<Proof> {
  const found = seen.get(hash)
  if (found) return found
  const { receipt, tx, events } = await readOrder(hash)
  if (receipt.status === 'rejected') {
    markRejected(hash)
    throw new TradePause('This change was refused. Read the path again before choosing what to do.')
  }
  requireFact(
    receipt.status === 'confirmed' && tx && receipt.height && Number.isSafeInteger(receipt.height),
    'I am still listening for a result. Read again to recover it. I will never repeat the action.',
  )
  const { messages } = TxBody.decode(TxRaw.decode(tx).bodyBytes)
  requireFact(messages.length === 1)
  return { ...messages[0], events, height: BigInt(receipt.height) }
}

// Reconstruct every object link from committed commands, including on reload.
// Persisted identifiers alone are never enough to grant, pay, connect or delete.
export async function recall(seller: Identity, buyer: Identity, log: Log | null, signal: AbortSignal) {
  const t: Trail = { head: '', recovery: 0 }
  if (!log) return t
  let previous = 0n
  for (const { hash, step } of log.steps) {
    signal.throwIfAborted()
    const expected = wire(seller, buyer, log, t, step)
    const proof = await evidence(hash)
    requireFact(
      proof.typeUrl === expected.typeUrl &&
        proof.value.length === expected.value.length &&
        expected.value.every((v, i) => proof.value[i] === v) &&
        proof.height >= previous,
    )
    previous = proof.height
    switch (step) {
      case 'reserve':
        t.source = object(created(proof.events, 'Allocation').id, 6)
        break
      case 'shape':
        t.relay = object(created(proof.events, 'Substation').id, 4)
        break
      case 'offer':
        t.offer = object(created(proof.events, 'Provider').id, 10)
        break
      case 'invite':
        t.invited = true
        break
      case 'buy': {
        const opened = created(proof.events, 'Agreement')
        const start = uint(opened.startBlock),
          end = uint(opened.endBlock)
        requireFact(
          start === proof.height &&
            end === start + term.cycles &&
            uint(opened.capacity) === term.power &&
            opened.owner === buyer.playerId &&
            opened.providerId === t.offer,
        )
        t.deal = { id: object(opened.id, 11), supply: object(opened.allocationId, 6), start, end }
        break
      }
      case 'deliver':
        t.delivered = true
        break
      case 'stop':
        t.stopped = true
        break
      case 'seal':
        t.sealed = true
        break
      case 'settle':
        t.settled = true
        break
      case 'recover':
        t.recovery++
        break
      case 'dissolve':
        t.dissolved = true
        break
      case 'return':
        t.released = true
        break
    }
    if (seen.size >= 24) seen.clear()
    seen.set(hash, proof)
    t.head = hash
  }
  requireFact(newest(journal()) === t.head)
  return t
}
