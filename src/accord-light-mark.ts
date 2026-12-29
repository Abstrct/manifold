import { sha256 } from '@noble/hashes/sha2'
import { visibleMark } from './accord-envelope'
import { readContents, fileContents } from './accord-inbox'
import { inspect, type Preview } from './accord-transfer'

export type Glow = { text: string; until: number; available?: () => boolean }
export type Light = { wire: string; preview: Preview; syllables: number[]; call: string }
export const exposure = 60_000
// A short sensory comparison, never proof of identity. Repeated words
// intentionally remain repeated. The normalized mark alone is encoded.
const lexicon = [
  'Ash',
  'Bay',
  'Birch',
  'Bloom',
  'Brook',
  'Clay',
  'Cliff',
  'Cloud',
  'Coal',
  'Cove',
  'Dawn',
  'Dew',
  'Dune',
  'Earth',
  'Elm',
  'Fern',
  'Field',
  'Flame',
  'Flint',
  'Foam',
  'Fog',
  'Frost',
  'Gale',
  'Glen',
  'Gold',
  'Grove',
  'Hail',
  'Hill',
  'Ice',
  'Lake',
  'Leaf',
  'Lime',
  'Marsh',
  'Mist',
  'Moon',
  'Moss',
  'Oak',
  'Pearl',
  'Pine',
  'Plume',
  'Pond',
  'Rain',
  'Reed',
  'Ridge',
  'Rose',
  'Sand',
  'Shell',
  'Sky',
  'Slate',
  'Snow',
  'Spring',
  'Star',
  'Steam',
  'Stone',
  'Storm',
  'Sun',
  'Thorn',
  'Tide',
  'Vale',
  'Vine',
  'Wave',
  'Wind',
  'Wood',
  'Wren',
] as const

export function words(text: string) {
  const bytes = sha256(new TextEncoder().encode('Manifold.Light.1|' + visibleMark(text)))
  const syllables = [bytes[0] & 63, bytes[1] & 63, bytes[2] & 63]
  return { syllables, call: syllables.map((i) => lexicon[i]).join(' · ') }
}

export function glimpse(wire: string): Light {
  const text = readContents(wire)
  if (!text || text !== visibleMark(text)) throw Error()
  const preview = inspect(text)
  if (preview.until <= Date.now()) throw Error()
  return { preview, wire, ...words(text) }
}
export function reveal(out: Glow): Light {
  if (out.until <= Date.now() || (out.available && !out.available())) throw Error()
  const light = glimpse(fileContents(visibleMark(out.text)))
  if (light.preview.until !== out.until) throw Error()
  return light
}

export async function matrix(light: Light) {
  const { default: qr } = await import('qrcode-generator')
  if (light.preview.until <= Date.now()) throw Error()
  const code = qr(0, 'M')
  code.addData(light.wire, 'Byte')
  code.make()
  return code
}

export function paint(canvas: HTMLCanvasElement, code: Awaited<ReturnType<typeof matrix>>, width: number) {
  const c = canvas.getContext('2d', { alpha: false })
  if (!c) throw Error()
  const pixels = Math.max(1, Math.min(4, window.devicePixelRatio || 1))
  const edge = code.getModuleCount(),
    total = edge + 8
  const cell = Math.max(1, Math.floor((width * pixels) / total))
  canvas.width = canvas.height = total * cell
  canvas.style.width = (total * cell) / pixels + 'px'
  c.fillStyle = '#fff'
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.fillStyle = '#020d0e'
  for (let y = 0; y < edge; y++)
    for (let x = 0; x < edge; x++) {
      if (code.isDark(y, x)) c.fillRect((x + 4) * cell, (y + 4) * cell, cell, cell)
    }
}
