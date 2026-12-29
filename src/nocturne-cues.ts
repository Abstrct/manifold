import type { Beat } from './nocturne'
import type { Effect } from './sonify'
export function tool(e: Beat): Effect | undefined {
  if (e.slot < 0 || e.kind === 'chord') return
  switch (e.kind) {
    case 'mine':
      return 'mined'
    case 'refine':
      return 'refined'
    case 'start':
      return e.state === 'mine'
        ? 'mine'
        : e.state === 'refine'
          ? 'refine'
          : e.state === 'build'
            ? 'work'
            : 'ready'
    case 'build':
      return 'done'
    case 'gap':
      return 'lost'
    case 'return':
      return 'recovery'
    case 'fleet':
      return e.state === 'rest' ? 'arrival' : 'fleet'
    case 'world':
      return 'arrival'
    case 'visitor':
    case 'signal':
      return 'visitor'
    case 'raid':
      return 'raid'
    case 'stores':
      return 'paired'
    case 'interruption':
    case 'hold':
    case 'expiry':
      return 'stalled'
    case 'damage':
    case 'loss':
      return 'damage'
  }
}
