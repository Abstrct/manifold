import { elapsed, thought, tint, type Nocturne } from './nocturne'
import { souvenir, position, seat } from './nocturne-art'
import { foldPlan, foldWav, type Stereo } from './nocturne-fold'
import { needle } from './fold-light'
import page from './afterglow.html?raw'

// Build from the decoded score alone, even for a file replay. No original
// markup, absolute times, browser state, names or routes into the game.
function data(bytes: ArrayBuffer) {
  const b = new Uint8Array(bytes)
  const parts: string[] = []
  for (let i = 0; i < b.length; i += 8192) parts.push(String.fromCharCode(...b.subarray(i, i + 8192)))
  return btoa(parts.join(''))
}
export function afterglow(n: Nocturne, pcm: Stereo, fromFile: boolean, quiet: boolean) {
  const plan = foldPlan(n)
  const heard = n.hands.filter((h) => h.state !== 'lost')
  const score = {
    quiet,
    join: plan.join,
    span: n.span,
    places: heard.map((h) => seat(h.slot)),
    // Sample the very same groove as the live turntable. The saved
    // player interpolates through it without a second game runtime.
    path: Array.from({ length: 1441 }, (_, i) => needle(1 + plan.sweep * (i / 1440), plan, n)),
    events: plan.events.map(({ at, note }) => ({
      at,
      point: position(note, n),
      side: note.slot < 0 ? null : seat(note.slot),
      tint: tint(note),
      power: note.kind === 'power' && note.state !== 'blocked',
      earned: note.kind === 'mine' || note.kind === 'refine',
      line: (note.slot < 0 ? '' : 'Hand ' + (note.slot + 1) + ' · ') + thought(note),
      when: elapsed(note.at),
    })),
  }
  const label = [
    fromFile ? 'File · unverified' : 'Recorded score',
    n.witness ? 'Public watch' : '',
    n.broken ? 'Interrupted' : '',
    n.missing ? n.missing + ' earlier changes missing' : '',
  ].filter(Boolean)
  const content = new Map([
    ['ART', data(new TextEncoder().encode(souvenir(n)).buffer)],
    ['MIX', data(foldWav(pcm))],
    ['LABEL', label.join(' · ')],
    ['HANDS', n.hands.length + (n.hands.length === 1 ? ' hand' : ' hands')],
    ['SPAN', elapsed(n.span)],
    ['NOTES', n.notes.length + (n.notes.length === 1 ? ' change' : ' changes')],
  ])
  return new Blob(
    [
      page
        .replace('MANIFOLD_AFTERGLOW_SCORE', () => JSON.stringify(score).replaceAll('<', '\\u003c'))
        .replace(/@@([A-Z]+)@@/g, (_, key) => content.get(key) ?? ''),
    ],
    { type: 'text/html;charset=utf-8' },
  )
}
