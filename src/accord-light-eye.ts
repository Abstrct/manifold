// All image paths end in a temporary local worker. No image, message,
// device label or stream handle leaves the page. Never request a microphone.
export class EyeError extends Error {}
export const unavailable = 'My lens is out of reach here. Use a private link or a mark file instead.'
export const faded = 'I can’t recognize a current light. Try one clear code with its whole white border.'
const imageOnly = 'Choose a PNG, JPEG or WebP image up to 12 MB and 24 megapixels.'
const supported = () =>
  typeof window.Worker === 'function' && typeof window.AbortSignal?.prototype.throwIfAborted === 'function'
export const canWatch = () =>
  supported() && window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === 'function'
export const canChoose = () => supported() && typeof window.createImageBitmap === 'function'
export function eyeMessage(e: unknown, camera: boolean) {
  if (e instanceof EyeError) return e.message
  if (!camera) return faded
  if (e instanceof DOMException) {
    if (e.name === 'NotAllowedError' || e.name === 'SecurityError')
      return 'The camera stayed closed. Choose an image or use a private link.'
    if (e.name === 'NotFoundError' || e.name === 'OverconstrainedError')
      return 'I found no camera here. Choose an image instead.'
    if (e.name === 'NotReadableError')
      return 'I cannot open this camera. It may be busy. A saved image works too.'
  }
  return 'The camera did not answer. Try an image or a private link.'
}

// Check raster signatures and dimensions before asking for decoded pixels.
// A file name or declared MIME type cannot turn active content into a photo.
export function dimensions(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (i: number) => String.fromCharCode(...bytes.subarray(i, i + 4))
  const check = (type: string, w: number, h: number) => {
    if (!w || !h || w > 8192 || h > 8192 || w * h > 24_000_000) throw new EyeError(imageOnly)
    return type
  }
  if (bytes.length < 30) throw new EyeError(imageOnly)
  if (
    v.getUint32(0) === 0x89504e47 &&
    v.getUint32(4) === 0x0d0a1a0a &&
    v.getUint32(8) === 13 &&
    tag(12) === 'IHDR'
  ) {
    return check('image/png', v.getUint32(16), v.getUint32(20))
  }
  if (v.getUint16(0) === 0xffd8) {
    let i = 2
    while (i + 10 <= bytes.length && bytes[i++] === 0xff) {
      while (bytes[i] === 0xff) i++
      if (i + 9 >= bytes.length) break
      const kind = bytes[i++],
        length = v.getUint16(i)
      if (length < 2 || i + length > bytes.length || kind === 0xda || kind === 0xd9) break
      if ((kind === 0xc0 || kind === 0xc1 || kind === 0xc2) && length >= 8)
        return check('image/jpeg', v.getUint16(i + 5), v.getUint16(i + 3))
      i += length
    }
  }
  if (tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    const kind = tag(12)
    if (kind === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 1 && bytes[25] === 0x2a)
      return check('image/webp', v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff)
    if (kind === 'VP8L' && bytes[20] === 0x2f) {
      const info = v.getUint32(21, true)
      return check('image/webp', (info & 0x3fff) + 1, ((info >>> 14) & 0x3fff) + 1)
    }
    if (kind === 'VP8X' && !(bytes[20] & 2)) {
      const wide = (i: number) => 1 + bytes[i] + 256 * bytes[i + 1] + 65536 * bytes[i + 2]
      return check('image/webp', wide(24), wide(27))
    }
  }
  throw new EyeError(imageOnly)
}

function lens(signal: AbortSignal) {
  signal.throwIfAborted()
  let worker: Worker
  try {
    worker = new Worker(new URL('./accord-light-scan.ts', import.meta.url), { type: 'module' })
  } catch {
    throw new EyeError(unavailable)
  }
  let failed = false
  const canvas = document.createElement('canvas')
  const c = canvas.getContext('2d', { willReadFrequently: true, alpha: false })
  const clear = () => {
    canvas.width = canvas.height = 0
    worker.terminate()
  }
  if (!c) {
    clear()
    throw new EyeError(unavailable)
  }
  signal.addEventListener('abort', clear, { once: true })
  worker.onerror = (e) => {
    e.preventDefault()
    failed = true
  }
  return async (source: CanvasImageSource, w: number, h: number, square: boolean) => {
    signal.throwIfAborted()
    if (failed) throw new EyeError(unavailable)
    const short = Math.min(w, h)
    const width = square ? short : w,
      height = square ? short : h
    const k = short < 480 ? Math.min(4, Math.ceil(570 / short)) : 1
    const scale = Math.min(k, Math.sqrt(1_900_000 / (width * height)), 2700 / Math.max(width, height))
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    c.imageSmoothingEnabled = scale < 1
    c.fillStyle = '#fff'
    c.fillRect(0, 0, canvas.width, canvas.height)
    c.drawImage(source, (w - width) / 2, (h - height) / 2, width, height, 0, 0, canvas.width, canvas.height)
    const pixels = c.getImageData(0, 0, canvas.width, canvas.height)
    c.clearRect(0, 0, canvas.width, canvas.height)
    return new Promise<string | null>((resolve, reject) => {
      const clear = () => {
        signal.removeEventListener('abort', stop)
        worker.onmessage = null
        worker.onerror = null
        window.clearTimeout(timer)
      }
      const stop = () => {
        clear()
        reject(new EyeError(unavailable))
      }
      const timer = window.setTimeout(stop, 10000)
      signal.addEventListener('abort', stop, { once: true })
      worker.onerror = (e) => {
        e.preventDefault()
        stop()
      }
      worker.onmessage = (e) => {
        clear()
        resolve(typeof e.data === 'string' ? e.data : null)
      }
      worker.postMessage(pixels, [pixels.data.buffer])
    })
  }
}

export async function lookAtImage(file: File, signal: AbortSignal) {
  if (!canChoose()) throw new EyeError(unavailable)
  if (!file.size || file.size > 12_000_000) throw new EyeError(imageOnly)
  const bytes = new Uint8Array(await file.slice(0, 1_048_576).arrayBuffer())
  let type: string
  try {
    signal.throwIfAborted()
    type = dimensions(bytes)
  } finally {
    bytes.fill(0)
  }
  const bitmap = await createImageBitmap(file.slice(0, file.size, type))
  try {
    signal.throwIfAborted()
    if (bitmap.width * bitmap.height > 24_000_000) throw new EyeError(imageOnly)
    const code = await lens(signal)(bitmap, bitmap.width, bitmap.height, false)
    if (!code) throw new EyeError(faded)
    return code
  } finally {
    bitmap.close()
  }
}

function pause(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer)
      reject(new EyeError(unavailable))
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, 340)
    signal.addEventListener('abort', stop, { once: true })
  })
}

export async function lookThrough(video: HTMLVideoElement, signal: AbortSignal) {
  signal.throwIfAborted()
  if (!canWatch())
    throw new EyeError('The camera needs a supported browser and a secure page. Choose an image instead.')
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1440 }, height: { ideal: 1080 } },
    audio: false,
  })
  const clear = () => {
    for (const track of stream.getTracks()) track.stop()
    if (video.srcObject === stream) {
      video.pause()
      video.srcObject = null
    }
  }
  try {
    // Closing the dialog cannot dismiss a system permission sheet. A late
    // grant is stopped immediately, before attaching it to any element.
    signal.throwIfAborted()
    signal.addEventListener('abort', clear, { once: true })
    const decode = lens(signal)
    video.muted = true
    video.srcObject = stream
    await video.play()
    for (;;) {
      signal.throwIfAborted()
      if (!stream.active || !stream.getVideoTracks().some((t) => t.readyState === 'live'))
        throw new EyeError('The camera closed. Try an image instead.')
      if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
        const data = await decode(video, video.videoWidth, video.videoHeight, true)
        signal.throwIfAborted()
        if (data !== null) {
          if (!data) throw new EyeError(faded)
          return data
        }
      }
      await pause(signal)
    }
  } finally {
    signal.removeEventListener('abort', clear)
    clear()
  }
}
