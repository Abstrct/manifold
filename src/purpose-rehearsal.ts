import type { Mark, Night } from './purpose-nights'

const dawn = (mine: number, refine: number, low: number): Mark => ({ slot: 0, name: 'Dawn', mine, refine, low })
const dusk = (mine: number, refine: number, low: number): Mark => ({ slot: 1, name: 'Dusk', mine, refine, low })
type Scene = { question: string; choices: [string, string]; results: [Mark[], Mark[]] }
export const scenes: Scene[] = [
  {
    question: 'Both hands have room. Dusk also has ore in store. How would I spend two turns?',
    choices: ['Two cuts', 'A cut and a refining step'],
    results: [
      [dawn(1, 0, 620), dusk(1, 0, 570)],
      [dawn(1, 0, 620), dusk(0, 1, 570)],
    ],
  },
  {
    question: 'Dawn is cutting. Dusk has 680 W spare. Starting the refinery would take 500 W.',
    choices: ['Let Dusk refine', 'Rest the refinery'],
    results: [
      [dawn(1, 0, 620), dusk(0, 1, 180)],
      [dawn(1, 0, 620), dusk(0, 0, 680)],
    ],
  },
  {
    question: 'Only Dawn has a turn left. Starting the extractor would leave 280 W.',
    choices: ['One last cut', 'Leave the seam alone'],
    results: [
      [dawn(1, 0, 280), dusk(0, 0, 620)],
      [dawn(0, 0, 780), dusk(0, 0, 620)],
    ],
  },
]
export type Path = (0 | 1)[]
// No fabricated timestamps, player IDs, DreamLog or saved outcomes.
export function rehearse(path: Path): Night[] {
  return scenes.map((s, i) => ({
    origin: 'rehearsal',
    started: 0,
    interruption: false,
    marks: s.results[path[i]],
  }))
}
