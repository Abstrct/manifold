// A scheduler observation. The second hand has accepted work, and its
// result is still unknown. Nothing on this channel grants a turn.
export type Relay = Readonly<{
  id: number
  at: number
  creditedAt: number
  from: string
  to: string
  credit: 'mine' | 'refine'
  next: 'mine' | 'refine' | 'assembly' | 'frame' | 'rest'
}>
