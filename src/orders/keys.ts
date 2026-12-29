import { secp256k1 } from '@noble/curves/secp256k1'
import { ripemd160 } from '@noble/hashes/legacy'
import { sha256 } from '@noble/hashes/sha2'
import { bech32, hex } from '@scure/base'
import type { WalletName } from './protocol'

export interface Device {
  wallet: WalletName
  address: string
  pubkey: Uint8Array
}

export function addressFor(pubkey: Uint8Array) {
  return bech32.encode('structs', bech32.toWords(ripemd160(sha256(pubkey))))
}

// Public inventory and encrypted testnet keys live only in this browser origin.
// Any script trusted by this origin can still use a guest key. Never import a
// personal wallet here. The non-exportable AES key stays in IndexedDB.
export interface Guest {
  name: string
  guildId: string
  address: string
  playerId: string
}

interface GuestRecord extends Guest {
  created: number
  sent?: number
  // The key can be reused with corrected signup details until a request
  // might have reached a guild. An uncertain response never sets this flag.
  unclaimed?: boolean
  pubkey: Uint8Array
  wrap: CryptoKey
  encrypted: ArrayBuffer
  iv: Uint8Array<ArrayBuffer>
}

function store<T>(mode: IDBTransactionMode, operation: (table: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('structs.echo.guest', 1)
    open.onerror = () => reject(new Error('Enable browser storage to use a guest.'))
    open.onupgradeneeded = () => open.result.createObjectStore('devices', { keyPath: 'address' })
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('devices', mode)
        const task = operation(tx.objectStore('devices'))
        tx.oncomplete = () => resolve(task.result)
        tx.onabort = () => reject(tx.error || new Error('Guest storage unavailable.'))
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

export async function listGuests(): Promise<Guest[]> {
  if (!globalThis.indexedDB) return []
  const records: GuestRecord[] = await store('readonly', (table) => table.getAll())
  return records
    .filter((record) => !record.unclaimed)
    .sort((a, b) => a.created - b.created)
    .map(({ address, playerId, guildId, name }) => ({ address, playerId, guildId, name }))
}

export async function getGuest(): Promise<Guest | null> {
  return (await listGuests())[0] ?? null
}

export async function loadGuest(address: string): Promise<GuestRecord> {
  const account = await store('readonly', (table) => table.get(address))
  if (!account || account.address !== address || addressFor(account.pubkey) !== address) {
    throw new Error('Guest key missing. Use the browser and origin where this guest was created.')
  }
  return account
}

export async function createGuest(name: string, guildId: string) {
  const records: GuestRecord[] = await store('readonly', (table) => table.getAll())
  const spare = records.find((record) => record.unclaimed && !record.playerId && !record.sent)
  if (spare) {
    await store('readwrite', (table) => table.put({ ...spare, name, guildId, created: Date.now() }))
    return loadGuest(spare.address)
  }
  const { secretKey, publicKey: pubkey } = secp256k1.keygen()
  try {
    const address = addressFor(pubkey)
    const wrap = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrap, new Uint8Array(secretKey))
    const record: GuestRecord = {
      name,
      guildId,
      address,
      playerId: '',
      unclaimed: true,
      created: Date.now(),
      pubkey,
      wrap,
      iv,
      encrypted,
    }
    await store('readwrite', (table) => table.add(record))
    return await loadGuest(address)
  } finally {
    secretKey.fill(0)
  }
}

export async function updateGuest(
  record: GuestRecord,
  changes: Partial<Pick<GuestRecord, 'sent' | 'playerId' | 'unclaimed'>>,
) {
  await store('readwrite', (table) => table.put({ ...record, ...changes }))
  Object.assign(record, changes)
}

export async function signLocal(address: string, data: Uint8Array) {
  const { iv, encrypted, wrap } = await loadGuest(address)
  const secret = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, wrap, encrypted))
  try {
    const signature = secp256k1.sign(sha256(data), secret, { prehash: false, lowS: true })
    return signature.toCompactRawBytes()
  } finally {
    secret.fill(0)
  }
}

export async function signText(address: string, text: string) {
  return hex.encode(await signLocal(address, new TextEncoder().encode(text)))
}
