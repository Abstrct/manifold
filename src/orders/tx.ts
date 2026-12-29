import { secp256k1 } from '@noble/curves/secp256k1'
import { sha256 } from '@noble/hashes/sha2'
import { base64, hex } from '@scure/base'
import { PubKey } from 'cosmjs-types/cosmos/crypto/secp256k1/keys'
import { AuthInfo, SignDoc, TxBody, TxRaw } from 'cosmjs-types/cosmos/tx/v1beta1/tx'
import { SignMode } from 'cosmjs-types/cosmos/tx/signing/v1beta1/signing'
import { CHAIN, delay, height, id, identify, lcd, uint, verifyNetwork, type Identity } from './protocol'
import { loadGuest, signLocal, type Device } from './keys'
import { checkPermission, fuelAmount, message, type Order } from './messages'
import { doWork, type Progress } from './work'
import { orderError } from './errors'
import { beforeMining, preserve } from './preservation'
import { type RelayIntent, authorizedMessage } from '../accord-term'
import { actor, markSent, markRejected } from '../accord-link'
import { verifyRecall } from '../accord-orbit'

export interface Receipt {
  status: 'pending' | 'confirmed' | 'rejected'
  hash: string
  height?: number
  message: string
}
interface Account {
  address: string
  account_number: string
  sequence: string
  pub_key?: { key: string }
}
interface Result {
  tx_response?: { txhash: string; code: number; height: string; raw_log: string; events?: unknown }
}
interface Pending {
  kind?: Order['kind']
  world?: string
  hash: string
  account: string
  sequence: string
  timeout: string
}

const GAS = 20_000_000n
const TX = '/cosmos/tx/v1beta1/txs'
const hashOf = (bytes: Uint8Array) => hex.encode(sha256(bytes)).toUpperCase()
const pending = (hash: string): Receipt => ({
  hash,
  status: 'pending',
  message: 'Waiting for a response. Do not repeat the order.',
})

async function accountOf(device: Device) {
  const { account } = await lcd<{ account: Account }>('/cosmos/auth/v1beta1/accounts/' + device.address)
  if (
    account.address !== device.address ||
    (account.pub_key && account.pub_key.key !== base64.encode(device.pubkey))
  ) {
    throw new Error('Signing identity mismatch.')
  }
  return account
}

export async function checkOrder(hash: string): Promise<Receipt> {
  return (await readOrder(hash)).receipt
}

// Commands that create objects need the result's events and the exact
// committed message. A remembered hash alone never identifies an object.
export async function readOrder(hash: string): Promise<{ receipt: Receipt; tx?: Uint8Array; events?: unknown }> {
  if (!/^[\da-f]{64}$/i.test(hash)) throw new Error('Invalid order reference.')
  hash = hash.toUpperCase()
  const waiting = { receipt: pending(hash) }
  try {
    const { tx_response: result } = await lcd<Result>(TX + '/' + hash)
    if (result?.txhash !== hash || !Number.isInteger(result.code) || result.code < 0 || !uint(result.height)) {
      return waiting
    }
    const { block } = await lcd<{
      block: { header: { chain_id: string; height: string }; data: { txs: string[] } }
    }>('/cosmos/base/tendermint/v1beta1/blocks/' + result.height)
    if (block.header.chain_id !== CHAIN || block.header.height !== result.height) return waiting
    const bytes = block.data.txs.find((data) => hashOf(base64.decode(data)) === hash)
    if (!bytes) return waiting
    return {
      receipt: {
        hash,
        height: Number(result.height),
        status: result.code ? 'rejected' : 'confirmed',
        message: result.code ? orderError(result.raw_log) : 'Order confirmed.',
      },
      tx: base64.decode(bytes),
      events: result.events,
    }
  } catch {
    return waiting
  }
}

// Preserve uncertain sends across a reload. Never retry a signed command.
// A new explicit order is safe once the old sequence is consumed or expired.
// Neither condition counts as evidence of success.
export async function reconcile(key: string, device: Device) {
  const last = localStorage.getItem(key)
  if (!last) return
  const previous: Pending = JSON.parse(last)
  const result = await checkOrder(previous.hash)
  if (result.status === 'pending') {
    const current = await accountOf(device)
    if (
      current.account_number !== previous.account ||
      (uint(current.sequence) <= uint(previous.sequence) && (await height()) <= uint(previous.timeout))
    ) {
      throw new Error('Pending order.')
    }
  }
  localStorage.removeItem(key)
  return {
    status: result.status === 'pending' ? ('unknown' as const) : result.status,
    kind: previous.kind,
    planetId: previous.world,
    height: result.height,
  }
}

async function sendOnce(key: string, journal: Pending, encoded: string, remember?: () => void): Promise<Receipt> {
  const { hash } = journal
  // If private mode or quota prevents recording the reference, do not send.
  localStorage.setItem(key, JSON.stringify(journal))
  try {
    remember?.()
  } catch (error) {
    localStorage.removeItem(key)
    throw error
  }
  try {
    const { tx_response: check } = await lcd<Result>(TX, { tx_bytes: encoded, mode: 'BROADCAST_MODE_SYNC' })
    if (check?.txhash === hash && Number.isInteger(check.code) && check.code > 0) {
      localStorage.removeItem(key)
      return { hash, status: 'rejected', message: orderError(check.raw_log) }
    }
  } catch {
    /* The request could still have arrived. Look up the local hash. */
  }
  for (let i = 0; i < 9; i++) {
    await delay(1_600)
    const receipt = await checkOrder(hash)
    if (receipt.status !== 'pending') {
      try {
        localStorage.removeItem(key)
      } catch {
        /* reconciled on next order */
      }
      return receipt
    }
  }
  return pending(hash)
}

async function authority(device: Device, previous: Identity, order: Order) {
  const owner = await identify(device.wallet, device.address)
  if (!owner || owner.playerId !== previous.playerId) throw new Error('Signing identity mismatch.')
  checkPermission(owner, order)
  if (order.kind === 'move' && order.relief) await verifyRecall(owner, order.planetId, order.relief)
  return owner
}

// Fuel is irreversible. Restrict it to the acting player's own working
// generator and refined Alpha already in their vault. No transfers or top-ups.
async function verifyFuel(owner: Identity, order: Extract<Order, { kind: 'infuse' }>) {
  const amount = fuelAmount(order.microAlpha)
  const structId = id(order.structId, 5)
  const planetId = id(owner.planetId, 2)
  const [{ Struct: s, structAttributes: a }, { Planet: world }, { Player: player, playerInventory }] =
    await Promise.all([
      lcd<{
        Struct: { id: string; owner: string; locationType: string; locationId: string; type: string }
        structAttributes: { isBuilt: boolean; isDestroyed: boolean; isOnline: boolean }
      }>('/structs/struct/' + structId),
      lcd<{ Planet: { id: string; owner: string; status: string } }>('/structs/planet/' + planetId),
      lcd<{
        Player: { id: string; planetId: string }
        playerInventory: { rocks?: { amount: string; denom: string } }
      }>('/structs/player/' + owner.playerId),
    ])
  if (
    s.id !== structId ||
    s.owner !== owner.playerId ||
    s.locationType !== 'planet' ||
    s.locationId !== planetId ||
    world.id !== planetId ||
    world.owner !== owner.playerId ||
    world.status !== 'active' ||
    player.id !== owner.playerId ||
    player.planetId !== planetId
  )
    throw new Error('Generator location changed.')
  const rate = s.type === '20' ? 2n : s.type === '21' ? 5n : s.type === '22' ? 10n : 0n
  if (!rate || a.isBuilt !== true || a.isDestroyed !== false || a.isOnline !== true) {
    throw new Error('Generator unavailable.')
  }
  if (amount * rate >= 1n << 64n) throw new Error('Invalid Alpha amount.')
  const coin = playerInventory?.rocks
  if (!coin || coin.denom !== 'ualpha' || uint(coin.amount) < amount)
    throw new Error('Insufficient refined Alpha.')
}

export async function submit(
  device: Device,
  previous: Identity,
  order: Order,
  signal: AbortSignal,
  progress?: Progress['onProgress'],
  stillAuthorized?: Progress['stillAuthorized'],
  recheckPosition?: Progress['recheckPosition'],
) {
  function check() {
    signal.throwIfAborted()
    if (stillAuthorized !== undefined && stillAuthorized() !== true) throw Error('Automatic order expired.')
  }
  async function renew(stage: 'afterWork' | 'afterSimulation') {
    signal.throwIfAborted()
    if (!stillAuthorized || !recheckPosition || (await recheckPosition(stage)) !== true)
      throw Error('Position changed.')
    check()
  }
  check()
  const key = 'structs.echo.pending.' + device.address
  const [owner] = await Promise.all([authority(device, previous, order), verifyNetwork(), reconcile(key, device)])
  signal.throwIfAborted()
  if (order.kind === 'infuse') await verifyFuel(owner, order)
  if (order.kind === 'mine') await beforeMining(owner)
  signal.throwIfAborted()
  const work =
    order.kind === 'completeBuild' ||
    order.kind === 'mine' ||
    order.kind === 'refine' ||
    order.kind === 'completeRaid'
      ? await doWork(order, owner, signal, progress)
      : undefined
  signal.throwIfAborted()
  if (work && recheckPosition) await renew('afterWork')
  const { latest, timeoutHeight, journal, encoded } = await prepare(device, message(owner, order, work), check)
  if (recheckPosition) await renew('afterSimulation')
  const [current, now] = await Promise.all([authority(device, owner, order), height()])
  if (now < latest || now >= timeoutHeight) throw new Error('Order expired.')
  if (owner.planetId !== current.planetId || owner.fleetId !== current.fleetId) throw new Error('Target changed.')
  signal.throwIfAborted()
  return preserve(current, order, signal, () => {
    // A response can resume before an overdue stop timer. This must run
    // inside the last-ore lock, before a journal entry or an outbound send.
    check()
    return sendOnce(
      key,
      {
        kind: order.kind,
        world: 'planetId' in order ? order.planetId : owner.planetId,
        ...journal,
      },
      encoded,
    )
  })
}

// Private to the two allowlists. Never expose a caller-supplied envelope.
async function prepare(device: Device, command: ReturnType<typeof message>, check: () => void) {
  const [account, latest] = await Promise.all([accountOf(device), height()])
  const timeoutHeight = latest + 60n
  const body = TxBody.fromPartial({ messages: [command], timeoutHeight })
  const auth = AuthInfo.fromPartial({
    signerInfos: [
      {
        publicKey: {
          typeUrl: '/cosmos.crypto.secp256k1.PubKey',
          value: PubKey.encode({ key: device.pubkey }).finish(),
        },
        modeInfo: { single: { mode: SignMode.SIGN_MODE_DIRECT } },
        sequence: uint(account.sequence),
      },
    ],
    fee: { amount: [{ denom: 'ualpha', amount: '0' }], gasLimit: GAS },
  })
  const bodyBytes = TxBody.encode(body).finish()
  const authInfoBytes = AuthInfo.encode(auth).finish()
  const doc = SignDoc.encode({
    bodyBytes,
    authInfoBytes,
    chainId: CHAIN,
    accountNumber: uint(account.account_number),
  }).finish()
  check()
  const signature = await signLocal(device.address, doc)
  if (!secp256k1.verify(signature, sha256(doc), device.pubkey, { prehash: false })) {
    throw new Error('Signing identity mismatch.')
  }
  const tx = TxRaw.encode({ bodyBytes, authInfoBytes, signatures: [signature] }).finish()
  const encoded = base64.encode(tx)
  check()
  const simulation = await lcd<{ gas_info: { gas_used: string } }>('/cosmos/tx/v1beta1/simulate', {
    tx_bytes: encoded,
  })
  if (!simulation.gas_info || uint(simulation.gas_info.gas_used) > GAS) throw new Error('Order too complex.')
  return {
    latest,
    timeoutHeight,
    encoded,
    journal: {
      hash: hashOf(tx),
      account: account.account_number,
      sequence: account.sequence,
      timeout: String(timeoutHeight),
    },
  }
}

type Local = { identity: Identity; device: Device }

// Separate from ordinary automation. Both linked hands remain locked throughout
// the fresh quote, simulation and second inspection of the exact same route.
export async function submitRelay(
  seller: Local,
  buyer: Local,
  choice: RelayIntent,
  signal: AbortSignal,
  stillAuthorized: () => boolean,
) {
  const check = () => {
    signal.throwIfAborted()
    if (stillAuthorized() !== true || document.hidden) throw Error('Trade paused.')
  }
  check()
  const { device } = actor(choice.step) === 'seller' ? seller : buyer
  const key = 'structs.echo.pending.' + device.address
  if ([seller, buyer].some((s) => s.identity.address !== s.device.address || s.device.wallet !== 'guest'))
    throw Error('Signing identity mismatch.')
  for (const hand of [seller, buyer]) {
    const guest = await loadGuest(hand.device.address)
    if (guest.unclaimed || guest.playerId !== hand.identity.playerId || !equal(guest.pubkey, hand.device.pubkey))
      throw Error('Signing identity mismatch.')
  }
  check()
  await Promise.all([
    verifyNetwork(),
    reconcile('structs.echo.pending.' + seller.device.address, seller.device),
    reconcile('structs.echo.pending.' + buyer.device.address, buyer.device),
  ])
  const inspect = () => authorizedMessage(seller.identity, buyer.identity, choice, signal)
  check()
  const { command } = await inspect()
  check()
  const { journal, latest, timeoutHeight, encoded } = await prepare(device, command, check)
  check()
  const current = await inspect()
  if (
    current.height < latest ||
    current.height >= timeoutHeight ||
    current.command.typeUrl !== command.typeUrl ||
    !equal(command.value, current.command.value)
  )
    throw Error('Trade changed.')
  check()
  const result = await sendOnce(key, journal, encoded, () => markSent(choice, journal.hash))
  if (result.status === 'rejected') markRejected(journal.hash)
  return result
}

const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i])
