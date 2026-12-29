// A perceptual projection. A mark has no link, name, message or action.
export const senses = ['whole', 'hunger', 'power', 'touch', 'absence'] as const
export type InsideSense = (typeof senses)[number]
export type InsideMark = {
  slot: number
  x: number // CSS coordinates of the fixed endpoint
  y: number
  angle: number // radians from +x, clockwise in screen space
  state: 'lost' | 'idle' | 'ready' | 'working' | 'forming' | 'guarding' | 'away' | 'power' | 'hurt' | 'visitor'
  work?: 'mine' | 'refine' | 'raid' | 'build' | 'other' // work witnessed in this mind
  rig?: 'mine' | 'refine' | 'both' // powered, might be quiet
  strain?: number // 0..1, 1 is a depleted or negative margin
  scar: number // 0..1, largest known fraction of damage
  ore?: number // stored
  cut?: number // 0..1, streak
  heat?: number // 0..1, streak
  strength: number // attention weight in this sense, 0..1
}
export type InsideScene = {
  w: number // CSS pixels, origin at top left
  h: number
  cx: number
  cy: number
  radius: number // minor radius of the ellipse
  hands: InsideMark[]
  next: Pick<InsideMark, 'slot' | 'x' | 'y' | 'angle'>
  sense: InsideSense
  focus?: number // slot under attention, may be next
  pulse?: number // 0..1 as an impulse travels from core to fingers
  quiet: boolean // reduce motion
  drift: { x: number; y: number } // -1..1 parallax
}
