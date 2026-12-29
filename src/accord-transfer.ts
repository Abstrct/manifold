import { previewDuel } from './duel'
import { previewPromise } from './accord-seal'
import { previewRelief, expires } from './accord-call'
import { previewHello, type Hello } from './accord-intro'
import { signedMark, visibleMark } from './accord-envelope'

export type Letter = {
  room: 'Promises' | 'Relief'
  mine: string
  peer: string
  until: number
  text: string
  serial: number
}
export type Preview = {
  room: Letter['room'] | 'Hunt' | 'Meet'
  from: string
  to: string
  title: string
  until: number
  hello?: Hello
}
// Strict shape, domain, time and signature checks only. These facts do
// not establish who controls a supposed sender. No live checks here.
export function inspect(raw: string): Preview {
  if (raw.startsWith('Duel·')) {
    const c = previewDuel(raw)
    return { room: 'Hunt', from: c.host, to: c.guest, title: 'Duel over an empty world', until: c.until }
  }
  if (raw.startsWith('MANIFOLD.HELLO.1|')) {
    const { c } = previewHello(raw)
    return {
      room: 'Meet',
      from: c.from,
      to: c.to,
      until: c.until,
      hello: c,
      title: c.to === '-' ? 'A voice reaches out.' : 'An answer to my call.',
    }
  }
  const full = signedMark(raw)
  if (visibleMark(full) !== raw) throw Error()
  if (raw.startsWith('MANIFOLD.RELIEF.1|')) {
    const { c } = previewRelief(full)
    return {
      room: 'Relief',
      from: c.by,
      to: c.by === c.host ? c.helper : c.host,
      until: expires(c),
      title:
        c.kind === 'ask' ? 'A request for a witness.' : c.kind === 'end' ? 'A farewell.' : 'News of a visitor.',
    }
  }
  const { c } = previewPromise(full)
  return {
    room: 'Promises',
    from: c.from,
    to: c.to,
    until: c.expires,
    title: c.ended
      ? 'A promise released.'
      : c.kind === 'reserve'
        ? c.watts + ' W held in reserve.'
        : c.kind === 'guard'
          ? 'A fleet held at home.'
          : c.kind === 'visitor'
            ? 'A visitor in orbit.'
            : 'A warning of strain.',
  }
}
