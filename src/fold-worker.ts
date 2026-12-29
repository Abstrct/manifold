import { foldSound } from './nocturne-fold'
import type { Nocturne } from './nocturne'

self.onmessage = (e: MessageEvent<{ n: Nocturne; pitch: number; width: number }>) => {
  const { n, pitch, width } = e.data
  const pcm = foldSound(n, pitch, width)
  self.postMessage(pcm, { transfer: [pcm.left.buffer, pcm.right.buffer] })
}
