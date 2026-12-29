// Frames are handled by this bundled worker. An unrecognized symbol
// never gets sent back to the page as a URL, text or other instruction.
import jsQR from 'jsqr'

const port = self as unknown as DedicatedWorkerGlobalScope
port.onmessage = (event: MessageEvent<ImageData>) => {
  const { width, height, data } = event.data
  try {
    const qr = jsQR(data, width, height, { inversionAttempts: 'dontInvert' })
    if (!qr) port.postMessage(null)
    else if (
      qr.data.length <= 1100 &&
      /^Manifold\.1\.[A-Za-z0-9_-]+$/.test(qr.data) &&
      qr.data.length === qr.binaryData.length &&
      qr.binaryData.every((byte, i) => byte === qr.data.charCodeAt(i))
    )
      port.postMessage(qr.data)
    else port.postMessage('')
  } catch {
    port.postMessage(null)
  } finally {
    data.fill(0)
  }
}
