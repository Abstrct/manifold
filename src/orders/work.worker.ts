// Isolated game worker. Receives the public chain challenge only. A new build
// limit may arrive while running, so return to the event loop between batches.
import { sha256 } from '@noble/hashes/sha2'
import { hex } from '@scure/base'

let limit = 0n
self.onmessage = ({ data }) => {
  limit = data.limit
  if (!data.challenge) return

  const input = new Uint8Array(40)
  input.set(data.challenge)
  const view = new DataView(input.buffer)
  let nonce: number = data.offset
  function batch() {
    const start = performance.now()
    let attempts = 0
    do {
      view.setBigUint64(32, BigInt(nonce))
      const hash = sha256(input)
      attempts++
      if (new DataView(hash.buffer, hash.byteOffset, 8).getBigUint64(0) <= limit) {
        self.postMessage({ attempts, proof: hex.encode(hash), nonce: String(nonce) })
        return
      }
      nonce += data.stride
    } while (attempts % 4096 || performance.now() - start < 180)
    self.postMessage({ attempts })
    setTimeout(batch, 0)
  }
  batch()
}
