import { secp256k1 } from '@noble/curves/secp256k1'
import { sha256 } from '@noble/hashes/sha2'
import { base64, hex } from '@scure/base'
import { PubKey } from 'cosmjs-types/cosmos/crypto/secp256k1/keys'
import { AuthInfo, SignDoc, TxBody, TxRaw } from 'cosmjs-types/cosmos/tx/v1beta1/tx'
import { SignMode } from 'cosmjs-types/cosmos/tx/signing/v1beta1/signing'
import { CHAIN, delay, height, id, identify, lcd, uint, verifyNetwork, type Identity } from './protocol'
import { signLocal, type Device } from './keys'
import { checkPermission, fuelAmount, message, type Order } from './messages'
import { doWork, type Progress } from './work'
import { orderError } from './errors'
import { beforeMining, preserve } from './preservation'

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
  tx_response?: { txhash: string; code: number; height: string; raw_log: string }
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
  if (!/^[\da-f]{64}$/i.test(hash)) throw new Error('Invalid order reference.')
  hash = hash.toUpperCase()
  try {
    const { tx_response: result } = await lcd<Result>(TX + '/' + hash)
    if (result?.txhash !== hash || !Number.isInteger(result.code) || result.code < 0 || !uint(result.height)) {
      return pending(hash)
    }
    const { block } = await lcd<{
      block: { header: { chain_id: string; height: string }; data: { txs: string[] } }
    }>('/cosmos/base/tendermint/v1beta1/blocks/' + result.height)
    if (
      block.header.chain_id !== CHAIN ||
      block.header.height !== result.height ||
      !block.data.txs.some((data) => hashOf(base64.decode(data)) === hash)
    )
      return pending(hash)
    return {
      hash,
      height: Number(result.height),
      status: result.code ? 'rejected' : 'confirmed',
      message: result.code ? orderError(result.raw_log) : 'Order confirmed.',
    }
  } catch {
    return pending(hash)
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

async function sendOnce(key: string, journal: Pending, encoded: string): Promise<Receipt> {
  const { hash } = journal
  // If private mode or quota prevents recording the reference, do not send.
  localStorage.setItem(key, JSON.stringify(journal))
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
) {
  signal.throwIfAborted()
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
  // Fresh sequence and a bounded validity window after potentially long work.
  const [account, latest] = await Promise.all([accountOf(device), height()])
  const timeoutHeight = latest + 60n
  const body = TxBody.fromPartial({ messages: [message(owner, order, work)], timeoutHeight })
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
  signal.throwIfAborted()
  const signature = await signLocal(device.address, doc)
  if (!secp256k1.verify(signature, sha256(doc), device.pubkey, { prehash: false })) {
    throw new Error('Signing identity mismatch.')
  }
  const tx = TxRaw.encode({ bodyBytes, authInfoBytes, signatures: [signature] }).finish()
  const encoded = base64.encode(tx)
  signal.throwIfAborted()
  const simulation = await lcd<{ gas_info: { gas_used: string } }>('/cosmos/tx/v1beta1/simulate', {
    tx_bytes: encoded,
  })
  if (!simulation.gas_info || uint(simulation.gas_info.gas_used) > GAS) throw new Error('Order too complex.')
  const [current, now] = await Promise.all([authority(device, owner, order), height()])
  if (now < latest || now >= timeoutHeight) throw new Error('Order expired.')
  if (owner.planetId !== current.planetId || owner.fleetId !== current.fleetId) throw new Error('Target changed.')
  signal.throwIfAborted()
  return preserve(current, order, signal, () =>
    sendOnce(
      key,
      {
        kind: order.kind,
        world: 'planetId' in order ? order.planetId : owner.planetId,
        hash: hashOf(tx),
        account: account.account_number,
        sequence: account.sequence,
        timeout: String(timeoutHeight),
      },
      encoded,
    ),
  )
}
