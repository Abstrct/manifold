import { CHAIN } from './orders/protocol'

// The signer always binds the full, fixed domain. The transferable text
// omits this implementation detail. Earlier complete marks still verify.
const formats = ['MANIFOLD.ACCORD.1|', 'MANIFOLD.RELIEF.1|']
export function visibleMark(text: string) {
  const prefix = formats.find((p) => text.startsWith(p + CHAIN + '|'))
  return prefix ? prefix + text.slice(prefix.length + CHAIN.length + 1) : text
}
export function signedMark(input: string) {
  const text = input.trim()
  const prefix = formats.find((p) => text.startsWith(p))
  return !prefix || text.startsWith(prefix + CHAIN + '|')
    ? text
    : prefix + CHAIN + '|' + text.slice(prefix.length)
}
