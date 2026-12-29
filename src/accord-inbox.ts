// One transient envelope in this tab. A URL fragment never goes into a request.
// Capturing it performs no identity checks, API calls, signing or order changes.
const prefix = '#accord/'
const magic = 'Manifold.1.'
const ceiling = 1100
export type Parcel = Readonly<{ raw: string; serial: number; arrived: number; light?: boolean }>
let incoming: Parcel | null = null
let serial = 0
let retire = 0
const subscribers = new Set<() => void>()
const announce = () => subscribers.forEach((fn) => fn())
export const latestParcel = () => incoming
export function followParcels(fn: () => void) {
  subscribers.add(fn)
  return () => {
    subscribers.delete(fn)
  }
}
export function dismissParcel(p: Parcel) {
  if (incoming !== p) return
  window.clearTimeout(retire)
  incoming = null
  serial++
  announce()
}
function encode(text: string) {
  const data = new TextEncoder().encode(text)
  if (!data.length || data.length > 730) throw Error('Invalid mark.')
  return btoa(String.fromCharCode(...data))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}
export function readContents(content: string) {
  try {
    if (!content.startsWith(magic) || content.length > ceiling) throw Error()
    const wire = content.slice(magic.length)
    if (!/^[a-zA-Z0-9_-]+$/.test(wire)) throw Error()
    const data = Uint8Array.from(atob(wire.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(data)
    if (encode(decoded) === wire) return decoded
  } catch {
    /* Keep the malformed text out of the page. */
  }
  return ''
}
function receive(content: string, lightUntil?: number) {
  const parcel = Object.freeze({
    raw: readContents(content),
    serial: ++serial,
    arrived: Date.now(),
    light: !!lightUntil,
  })
  window.clearTimeout(retire)
  const limit = 30 * 60000
  retire = window.setTimeout(
    () => dismissParcel(parcel),
    lightUntil ? Math.min(limit, Math.max(0, lightUntil - parcel.arrived)) : limit,
  )
  incoming = parcel
  announce()
}
// A camera or image result always loses to a newer handoff, even if the
// intervening mark has already been dismissed. Nothing is staged on scan.
export const parcelVersion = () => serial
export function stageLight(content: string, version: number, until: number) {
  if (
    version !== serial ||
    incoming ||
    !readContents(content) ||
    !Number.isSafeInteger(until) ||
    Date.now() >= until
  )
    return false
  receive(content, until)
  return true
}
export async function importParcel(file: File) {
  const before = ++serial
  let text = ''
  try {
    if (file.size > 0 && file.size <= ceiling) text = await file.text()
  } catch {
    /* Show an unreadable mark. */
  }
  if (before === serial) receive(text)
}
export function fileContents(text: string) {
  return magic + encode(text)
}
export function linkFor(text: string) {
  if (location.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname))
    throw Error()
  return location.origin + location.pathname + prefix + fileContents(text)
}
function takeLink() {
  const fragment = location.hash
  if (!fragment.startsWith(prefix)) return
  history.replaceState(history.state, '', location.pathname + location.search + '#accord')
  receive(fragment.slice(prefix.length))
}
if (typeof window !== 'undefined') {
  takeLink()
  window.addEventListener('hashchange', takeLink)
}
