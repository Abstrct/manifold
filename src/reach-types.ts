// Perception only. Neither a Hand nor a Projection can authorize an order.
export const verbs = ['Extract', 'Refine', 'Protect', 'Replicate'] as const
export type Verb = (typeof verbs)[number]
export type HandState =
  'working' | 'waiting' | 'ready' | 'credited' | 'power' | 'charge' | 'visitor' | 'blocked' | 'lost'
export type Hand = {
  id: string
  name: string
  slot: number
  state: HandState
  detail: string
  branch?: string
  // Change in supply independent of switching a rig on or off, in watts.
  drop?: number
  sense?: 'mine' | 'refine' | 'guard'
  // Shortest currently known intervention distance. Null when unknown.
  steps?: number | null
  watts?: number
}
export type Outcome = 'body' | 'turn' | 'supply' | 'unknown'
export type Projection = {
  outcome: Outcome
  title: string
  detail: string
  alternative: string
  affected: string[]
  drop?: number
}
export type ReachEvent =
  | 'handoff'
  | 'credit'
  | 'payout'
  | 'surprise'
  | 'late'
  | 'arrival'
  | 'lost'
  | 'visitor'
  | 'power'
  | 'charge'
  | 'recovery'
export type Scene =
  'live' | 'handoff' | 'payout' | 'late' | 'visitor' | 'lost' | 'power' | 'charge' | 'body' | 'turn' | 'supply'
