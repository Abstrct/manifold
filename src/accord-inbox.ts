// One transient envelope in this tab. A URL fragment never goes into a request.
// Capturing it performs no identity checks, API calls, signing or order changes.
const prefix = '#accord/'
const magic = 'Manifold.1.'
const ceiling = 1100
export type Parcel = Readonly<{ raw: string; serial: number; arrived: number }>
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
function receive(content: string) {
  let raw = ''
  try {
    if (!content.startsWith(magic) || content.length > ceiling) throw Error()
    const wire = content.slice(magic.length)
    if (!/^[a-zA-Z0-9_-]+$/.test(wire)) throw Error()
    const data = Uint8Array.from(atob(wire.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(data)
    if (encode(decoded) === wire) raw = decoded
  } catch {
    /* Keep the malformed text out of the page. */
  }
  const parcel = Object.freeze({ raw, serial: ++serial, arrived: Date.now() })
  window.clearTimeout(retire)
  retire = window.setTimeout(() => dismissParcel(parcel), 30 * 60000)
  incoming = parcel
  announce()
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
